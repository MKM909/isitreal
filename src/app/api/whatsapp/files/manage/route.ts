import { z } from "zod";

import { serviceApiError } from "@/lib/service-bearer";
import { parseServiceRequest } from "@/lib/service-route";
import { ProactiveStore } from "@/memory/proactive-store";
import { WhatsAppChatMemory } from "@/memory/whatsapp-memory";

const requestSchema = z.discriminatedUnion("op", [
  z.object({
    op: z.literal("rename"),
    chatId: z.string().trim().min(3).max(200),
    aliases: z.array(z.string().trim().min(3).max(200)).max(4).default([]),
    id: z.string().uuid(),
    label: z.string().trim().min(1).max(120),
    tags: z.array(z.string().trim().min(1).max(40)).max(10).default([]),
  }).strict(),
  z.object({
    op: z.literal("delete"),
    chatId: z.string().trim().min(3).max(200),
    aliases: z.array(z.string().trim().min(3).max(200)).max(4).default([]),
    id: z.string().uuid(),
  }).strict(),
]);

export const runtime = "nodejs";

/** Renames / re-tags or deletes one of the person's own saved files (by id from files/find). */
export async function POST(request: Request): Promise<Response> {
  const data = await parseServiceRequest(request, requestSchema, 2_000);
  if (data instanceof Response) return data;
  try {
    const memory = await WhatsAppChatMemory.open(data.chatId, data.aliases);
    const store = new ProactiveStore();
    const file = (await store.listFiles(memory.userId)).find((entry) => entry.id === data.id);
    if (!file) return serviceApiError("NOT_FOUND", "No such saved file.", 404);
    if (data.op === "delete") {
      await store.deleteFile(memory.userId, file.id);
      await memory.addTurns([{ role: "assistant", text: `(Deleted their saved ${file.kind} "${file.label}".)` }]).catch(() => undefined);
      return Response.json({ deleted: file.label }, { headers: { "cache-control": "no-store" } });
    }
    const description = [file.description.replace(/\s*—?\s*tags:.*$/i, "").trim(), data.tags.length ? `tags: ${data.tags.join(", ")}` : ""].filter(Boolean).join(" — ").slice(0, 600);
    await store.updateFile(memory.userId, file.id, { label: data.label, description });
    await memory.remember([`The user's saved ${file.kind} "${file.label}" is now called "${data.label}"${data.tags.length ? ` (${data.tags.join(", ")})` : ""}`]).catch(() => undefined);
    return Response.json({ renamed: data.label, from: file.label }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    console.error("Managing a saved file failed:", error instanceof Error ? error.message.slice(0, 200) : "unknown");
    return serviceApiError("MANAGE_FAILED", "The saved file could not be changed.", 502);
  }
}
