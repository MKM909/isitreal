import { z } from "zod";

import { CloudinaryFileStore } from "@/lib/cloudinary-files";
import { serviceApiError } from "@/lib/service-bearer";
import { parseServiceRequest } from "@/lib/service-route";
import { StickerStore } from "@/memory/sticker-store";

const requestSchema = z.object({
  mood: z.string().trim().min(2).max(60),
  recentlyUsedIds: z.array(z.string().uuid()).max(5).default([]),
}).strict();

export const runtime = "nodejs";

/** An approved sticker for a mood, as WebP bytes, or { sticker: null }. */
export async function POST(request: Request): Promise<Response> {
  const body = await parseServiceRequest(request, requestSchema);
  if (body instanceof Response) return body;
  try {
    const chosen = await new StickerStore().pick(body.mood, body.recentlyUsedIds);
    if (!chosen?.publicId) return Response.json({ sticker: null }, { headers: { "cache-control": "no-store" } });
    const bytes = await new CloudinaryFileStore().download({ publicId: chosen.publicId, resourceType: "image", format: chosen.format }, 1_500_000);
    return Response.json({ sticker: { id: chosen.id, mood: chosen.mood, dataBase64: Buffer.from(bytes).toString("base64") } }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    console.error("Sticker pick failed:", error instanceof Error ? error.message.slice(0, 200) : "unknown");
    return serviceApiError("STICKER_FAILED", "No sticker could be fetched.", 502);
  }
}
