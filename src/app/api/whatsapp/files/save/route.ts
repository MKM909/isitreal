import { randomUUID } from "node:crypto";

import { z } from "zod";

import { createModelClient } from "@/agent/model-client";
import { detectScreenshotMime } from "@/agent/screenshot";
import { CloudinaryFileStore, resourceTypeFor } from "@/lib/cloudinary-files";
import { serviceApiError } from "@/lib/service-bearer";
import { parseServiceRequest } from "@/lib/service-route";
import { ProactiveStore } from "@/memory/proactive-store";
import { WhatsAppChatMemory } from "@/memory/whatsapp-memory";
import { fileNameFor, kindFromMime } from "@/whatsapp/proactive";

const MAX_SAVED_FILE_BYTES = 15 * 1024 * 1024;

const requestSchema = z.object({
  chatId: z.string().trim().min(3).max(200),
  aliases: z.array(z.string().trim().min(3).max(200)).max(4).default([]),
  label: z.string().trim().min(1).max(120),
  mimeType: z.string().trim().min(3).max(120),
  fileName: z.string().trim().max(200).optional(),
  caption: z.string().trim().max(1_000).optional(),
  /** Search tags Ava chose from the conversation ("adimola", "friend", "uni"). */
  tags: z.array(z.string().trim().min(1).max(40)).max(10).default([]),
  /** Kept temporarily for older WhatsApp workers during rolling deploys. */
  dataBase64: z.string().min(8).max(Math.ceil(MAX_SAVED_FILE_BYTES * 1.4)).optional(),
  /** Metadata for an asset the trusted worker uploaded directly using a one-file Cloudinary ticket. */
  upload: z.object({
    publicId: z.string().trim().min(8).max(300),
    resourceType: z.enum(["image", "video", "raw"]),
    format: z.string().trim().max(30),
    bytes: z.number().int().positive().max(MAX_SAVED_FILE_BYTES),
  }).optional(),
}).strict();

export const runtime = "nodejs";
export const maxDuration = 90;

/** Keeps a photo or file someone asked the bot to save: private Cloudinary storage plus a searchable record. */
export async function POST(request: Request): Promise<Response> {
  const data = await parseServiceRequest(request, requestSchema, Math.ceil(MAX_SAVED_FILE_BYTES * 1.4) + 4_000);
  if (data instanceof Response) return data;
  if (Boolean(data.upload) === Boolean(data.dataBase64)) return serviceApiError("INVALID_FILE", "Send either file bytes or an uploaded Cloudinary asset.", 422);
  let bytes: Uint8Array<ArrayBufferLike> = data.dataBase64 ? new Uint8Array(Buffer.from(data.dataBase64, "base64")) : new Uint8Array();
  if (data.dataBase64 && (bytes.byteLength === 0 || bytes.byteLength > MAX_SAVED_FILE_BYTES)) return serviceApiError("FILE_TOO_LARGE", "Files must be 15 MB or smaller.", 413);
  if (data.dataBase64 && Buffer.from(bytes).toString("base64") !== data.dataBase64) return serviceApiError("INVALID_FILE", "The uploaded file could not be read.", 422);
  let cloudinary: CloudinaryFileStore | undefined;
  let uploaded: Awaited<ReturnType<CloudinaryFileStore["upload"]>> | undefined;
  try {
    const memory = await WhatsAppChatMemory.open(data.chatId, data.aliases);
    const kind = kindFromMime(data.mimeType);
    const fileName = fileNameFor(data.label, data.mimeType, data.fileName);
    const extension = /\.[a-z0-9]{1,5}$/i.exec(fileName)?.[0] ?? "";
    cloudinary = new CloudinaryFileStore();
    if (data.upload) {
      if (!data.upload.publicId.startsWith(`isitreal-files/${memory.userId}/`) || data.upload.publicId.includes("..")
        || data.upload.resourceType !== resourceTypeFor(data.mimeType)) {
        return serviceApiError("INVALID_FILE", "The uploaded file does not belong to this chat.", 422);
      }
      uploaded = data.upload;
      bytes = await cloudinary.download(uploaded, MAX_SAVED_FILE_BYTES);
      if (bytes.byteLength !== uploaded.bytes) throw new Error("Cloudinary's stored file size did not match the upload receipt.");
    } else {
      uploaded = await cloudinary.upload(bytes, data.mimeType, `isitreal-files/${memory.userId}/${randomUUID()}${kind === "document" ? extension : ""}`, fileName);
    }
    // A one-line description of photos, so "send me the picture of the receipt" finds it later.
    const imageMime = kind === "image" ? detectScreenshotMime(bytes) : null;
    const description = imageMime ? await createModelClient({ timeoutMs: 25_000 }).generateText({
      purpose: "describe_file",
      systemPrompt: "Describe this photo in one short line (under 25 words) so its owner can find it later: what it shows, and the document type if it is one (receipt, ID card, certificate, screenshot of a chat...). Never copy ID numbers, account or card numbers, phone numbers or addresses.",
      userPrompt: `The owner called it "${data.label}".`,
      image: { mimeType: imageMime, base64: Buffer.from(bytes).toString("base64") },
      maxTokens: 400,
    }).then((text) => text.trim().slice(0, 300)).catch(() => "") : "";
    const store = new ProactiveStore();
    const id = await store.saveFile(memory.userId, {
      label: data.label, description: [description, data.caption, data.tags.length ? `tags: ${data.tags.join(", ")}` : ""].filter(Boolean).join(" — ").slice(0, 600), kind, mimeType: data.mimeType,
      fileName, publicId: uploaded.publicId, resourceType: uploaded.resourceType, format: uploaded.format, bytes: uploaded.bytes,
    });
    uploaded = undefined;
    await memory.addTurns([{ role: "assistant", text: `(Saved their ${kind} as "${data.label}"${description ? `: ${description}` : ""}.)` }]).catch(() => undefined);
    // Into their graph memory too, so "that picture of Adimola" connects to this file from any chat.
    await memory.remember([`The user has a saved ${kind} called "${data.label}"${data.tags.length ? ` (${data.tags.join(", ")})` : ""}`]).catch(() => undefined);
    return Response.json({ id, label: data.label, kind, description }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    if (uploaded && cloudinary) await cloudinary.delete(uploaded).catch(() => undefined);
    console.error("Saving a WhatsApp file failed:", error instanceof Error ? error.message.slice(0, 200) : "unknown");
    return serviceApiError("SAVE_FAILED", "The file could not be saved.", 502);
  }
}
