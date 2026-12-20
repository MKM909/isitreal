import { z } from "zod";

import { describeSentImage, LOOK_SYSTEM_PROMPT, parseImageLook } from "@/agent/image-look";
import { createModelClient } from "@/agent/model-client";
import { detectScreenshotMime, MAX_SCREENSHOT_BYTES } from "@/agent/screenshot";
import { serviceApiError } from "@/lib/service-bearer";
import { parseServiceRequest } from "@/lib/service-route";

const requestSchema = z.object({
  imageBase64: z.string().min(16).max(Math.ceil(MAX_SCREENSHOT_BYTES * 1.4)),
  caption: z.string().max(4_000).default(""),
  quoted: z.boolean().default(false),
}).strict();

export const runtime = "nodejs";
export const maxDuration = 60;

/** Looks at a photo the WhatsApp bot received: what it shows and the text in it. */
export async function POST(request: Request): Promise<Response> {
  const body = await parseServiceRequest(request, requestSchema, Math.ceil(MAX_SCREENSHOT_BYTES * 1.4) + 6_000);
  if (body instanceof Response) return body;
  const bytes = new Uint8Array(Buffer.from(body.imageBase64, "base64"));
  const mimeType = detectScreenshotMime(bytes);
  if (!mimeType) return serviceApiError("UNSUPPORTED_IMAGE", "Use a PNG, JPEG, or WebP image.", 415);
  try {
    const raw = await createModelClient({ timeoutMs: 45_000 }).generateText({
      purpose: "describe_image",
      systemPrompt: LOOK_SYSTEM_PROMPT,
      userPrompt: "Look at this picture and answer in the format.",
      image: { mimeType, base64: body.imageBase64 },
      maxTokens: 1_800,
      temperature: 0.1,
    });
    const look = parseImageLook(raw);
    if (!look.description && !look.text) throw new Error("empty look");
    return Response.json({ ...look, message: describeSentImage(look, body.caption, { quoted: body.quoted }) }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    console.error("WhatsApp image look failed:", error instanceof Error ? error.message.slice(0, 200) : "unknown");
    return serviceApiError("IMAGE_LOOK_FAILED", "The picture could not be read.", 502);
  }
}
