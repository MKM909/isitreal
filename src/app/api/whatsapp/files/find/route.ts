import { z } from "zod";

import { serviceApiError } from "@/lib/service-bearer";
import { parseServiceRequest } from "@/lib/service-route";
import { ProactiveStore } from "@/memory/proactive-store";
import { WhatsAppChatMemory } from "@/memory/whatsapp-memory";
import { matchSavedFiles } from "@/whatsapp/proactive";

const requestSchema = z.object({
  chatId: z.string().trim().min(3).max(200),
  aliases: z.array(z.string().trim().min(3).max(200)).max(4).default([]),
  query: z.string().trim().min(1).max(300),
}).strict();

export const runtime = "nodejs";

/** Finds the files someone saved that match what they asked for. */
export async function POST(request: Request): Promise<Response> {
  const data = await parseServiceRequest(request, requestSchema, 2_000);
  if (data instanceof Response) return data;
  try {
    const memory = await WhatsAppChatMemory.open(data.chatId, data.aliases);
    const files = await new ProactiveStore().listFiles(memory.userId);
    const listing = /^\s*(all|everything|list)\b/i.test(data.query);
    const matches = matchSavedFiles(files, data.query);
    return Response.json({
      total: files.length,
      listing,
      files: matches.map((file) => ({ id: file.id, label: file.label, kind: file.kind, fileName: file.fileName, savedAt: file.createdAt.slice(0, 10) })),
    }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    console.error("Finding saved files failed:", error instanceof Error ? error.message.slice(0, 200) : "unknown");
    return serviceApiError("FIND_FAILED", "Saved files could not be searched.", 502);
  }
}
