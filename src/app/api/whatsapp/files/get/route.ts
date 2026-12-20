import { z } from "zod";

import { CloudinaryFileStore } from "@/lib/cloudinary-files";
import { serviceApiError } from "@/lib/service-bearer";
import { parseServiceRequest } from "@/lib/service-route";
import { ProactiveStore } from "@/memory/proactive-store";
import { WhatsAppChatMemory } from "@/memory/whatsapp-memory";

const requestSchema = z.object({
  chatId: z.string().trim().min(3).max(200),
  aliases: z.array(z.string().trim().min(3).max(200)).max(4).default([]),
  id: z.string().uuid(),
  /** Old workers still proxy base64; current workers fetch the private signed URL directly. */
  delivery: z.enum(["base64", "signed-url"]).default("base64"),
}).strict();

export const runtime = "nodejs";
export const maxDuration = 90;

/** Returns one of the person's own saved files, so the bot can send it back to them. */
export async function POST(request: Request): Promise<Response> {
  const data = await parseServiceRequest(request, requestSchema, 2_000);
  if (data instanceof Response) return data;
  try {
    const memory = await WhatsAppChatMemory.open(data.chatId, data.aliases);
    // Only files this person saved: the lookup is scoped to their own identity.
    const file = (await new ProactiveStore().listFiles(memory.userId)).find((entry) => entry.id === data.id);
    if (!file) return serviceApiError("NOT_FOUND", "That file was not found.", 404);
    const cloudinary = new CloudinaryFileStore();
    if (data.delivery === "base64") {
      const bytes = await cloudinary.download(file);
      return Response.json({
        label: file.label, kind: file.kind, mimeType: file.mimeType, fileName: file.fileName, dataBase64: Buffer.from(bytes).toString("base64"),
      }, { headers: { "cache-control": "no-store" } });
    }
    return Response.json({
      label: file.label, kind: file.kind, mimeType: file.mimeType, fileName: file.fileName,
      downloadUrl: cloudinary.downloadUrl(file),
    }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    console.error("Fetching a saved file failed:", error instanceof Error ? error.message.slice(0, 200) : "unknown");
    return serviceApiError("GET_FAILED", "The file could not be fetched.", 502);
  }
}
