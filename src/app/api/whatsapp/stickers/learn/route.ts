import { createHash } from "node:crypto";
import { z } from "zod";
import { after } from "next/server";

import { createModelClient } from "@/agent/model-client";
import { needsRicherStickerDescription, parseStickerDescription, parseStickerReview, STICKER_DESCRIPTION_PROMPT, STICKER_REVIEW_PROMPT, stickerPreview } from "@/agent/sticker-frames";
import { CloudinaryFileStore } from "@/lib/cloudinary-files";
import { serviceApiError } from "@/lib/service-bearer";
import { parseServiceRequest } from "@/lib/service-route";
import { StickerStore } from "@/memory/sticker-store";

const MAX_STICKER_BYTES = 1_000_000;
const requestSchema = z.object({ dataBase64: z.string().min(16).max(Math.ceil(MAX_STICKER_BYTES * 1.4)) }).strict();

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * A sticker someone sent Ava: reviewed once (first and last frame) for anything explicit, hateful or
 * otherwise unfit for a professional assistant. Safe ones are stored privately and tagged by mood.
 * Returns what it shows, so Ava can react to it.
 */
export async function POST(request: Request): Promise<Response> {
  const body = await parseServiceRequest(request, requestSchema, Math.ceil(MAX_STICKER_BYTES * 1.4) + 2_000);
  if (body instanceof Response) return body;
  const bytes = new Uint8Array(Buffer.from(body.dataBase64, "base64"));
  if (bytes.length < 12 || Buffer.from(bytes.subarray(8, 12)).toString("ascii") !== "WEBP") return serviceApiError("UNSUPPORTED", "Stickers must be WebP.", 415);
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  try {
    const store = new StickerStore();
    const known = await store.byHash(sha256);
    if (known) {
      // Keep all existing assets and their safety decisions. Only rewrite approved legacy metadata
      // in the background when the current notes are too vague to choose by meaning.
      if (known.status === "approved" && needsRicherStickerDescription(known.description, known.useWhen)) {
        after(async () => {
          try {
            const preview = await stickerPreview(bytes);
            const review = parseStickerDescription(await createModelClient({ timeoutMs: 40_000 }).generateText({
              purpose: "describe_image", systemPrompt: STICKER_DESCRIPTION_PROMPT,
              userPrompt: preview.animated ? "Improve the description of this already-approved animated sticker (first frame left, last frame right). Do not reassess safety." : "Improve the description of this already-approved sticker. Do not reassess safety.",
              image: { mimeType: preview.mimeType, base64: preview.base64 }, maxTokens: 1_000, temperature: 0,
            }));
            if (review) await store.updateDescription(sha256, review);
          } catch {
            // The saved sticker remains usable with its existing description if refresh fails.
          }
        });
      }
      return Response.json({ known: true, approved: known.status === "approved", mood: known.mood, description: known.description }, { headers: { "cache-control": "no-store" } });
    }
    const preview = await stickerPreview(bytes);
    const review = parseStickerReview(await createModelClient({ timeoutMs: 40_000 }).generateText({
      purpose: "describe_image", systemPrompt: STICKER_REVIEW_PROMPT,
      userPrompt: preview.animated ? "Review this animated sticker (first frame left, last frame right)." : "Review this sticker.",
      image: { mimeType: preview.mimeType, base64: preview.base64 }, maxTokens: 1_000, temperature: 0,
    }));
    if (await store.canLearn()) {
      let publicId: string | null = null;
      if (review.approved) {
        publicId = (await new CloudinaryFileStore().upload(bytes, "image/webp", `isitreal-stickers/${sha256.slice(0, 32)}`, "sticker.webp")).publicId;
      }
      await store.add({ sha256, status: review.approved ? "approved" : "rejected", mood: review.mood, description: review.description, useWhen: review.useWhen, animated: preview.animated, publicId, format: "webp" });
      console.info(review.approved ? `Learned a sticker (${review.mood}).` : "Declined a sticker for the library.");
    }
    return Response.json({ known: false, approved: review.approved, mood: review.mood, description: review.description }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    console.error("Sticker review failed:", error instanceof Error ? error.message.slice(0, 200) : "unknown");
    return serviceApiError("STICKER_FAILED", "The sticker could not be reviewed.", 502);
  }
}
