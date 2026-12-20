import { randomUUID } from "node:crypto";

import { z } from "zod";

import { CloudinaryFileStore } from "@/lib/cloudinary-files";
import { serviceApiError } from "@/lib/service-bearer";
import { parseServiceRequest } from "@/lib/service-route";
import { WhatsAppChatMemory } from "@/memory/whatsapp-memory";
import { fileNameFor, kindFromMime } from "@/whatsapp/proactive";

const requestSchema = z.object({
  chatId: z.string().trim().min(3).max(200),
  aliases: z.array(z.string().trim().min(3).max(200)).max(4).default([]),
  label: z.string().trim().min(1).max(120),
  mimeType: z.string().trim().min(3).max(120),
  fileName: z.string().trim().max(200).optional(),
}).strict();

export const runtime = "nodejs";

/** Issues an exact-asset, authenticated Cloudinary upload signature to the trusted WhatsApp worker. */
export async function POST(request: Request): Promise<Response> {
  const data = await parseServiceRequest(request, requestSchema, 2_000);
  if (data instanceof Response) return data;
  try {
    const memory = await WhatsAppChatMemory.open(data.chatId, data.aliases);
    const fileName = fileNameFor(data.label, data.mimeType, data.fileName);
    const extension = /\.[a-z0-9]{1,5}$/i.exec(fileName)?.[0] ?? "";
    const kind = kindFromMime(data.mimeType);
    const publicId = `isitreal-files/${memory.userId}/${randomUUID()}${kind === "document" ? extension : ""}`;
    const ticket = new CloudinaryFileStore().signedUpload(publicId, data.mimeType);
    return Response.json({ ...ticket, publicId }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    console.error("Creating a Cloudinary upload ticket failed:", error instanceof Error ? error.message.slice(0, 180) : "unknown error");
    return serviceApiError("UPLOAD_TICKET_FAILED", "The file upload could not be authorized.", 502);
  }
}
