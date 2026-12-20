import { z } from "zod";

import type { InvestigationResponse } from "@/agent/contracts";
import { createModelClient } from "@/agent/model-client";
import { HttpBodyError, readJsonLimited } from "@/lib/http-body";
import { isValidServiceBearer, serviceApiError } from "@/lib/service-bearer";
import { WhatsAppChatMemory } from "@/memory/whatsapp-memory";
import { writeResultReply } from "@/whatsapp/conversation";

const requestSchema = z.object({
  chatId: z.string().trim().min(3).max(200),
  /** The person's other WhatsApp ids, so group and DM memory connect. */
  aliases: z.array(z.string().trim().min(3).max(200)).max(4).default([]),
  message: z.string().trim().min(1).max(8_000),
  submission: z.string().trim().min(1).max(8_000),
  urls: z.array(z.string().url().max(2_048)).max(3).default([]),
  response: z.object({ caseId: z.string().uuid(), claims: z.array(z.unknown()), links: z.array(z.unknown()) }).passthrough(),
}).strict();

export const runtime = "nodejs";
export const maxDuration = 45;

/** Writes the plain-language reply for a finished WhatsApp check and saves the case and reply to memory. */
export async function POST(request: Request): Promise<Response> {
  if (!isValidServiceBearer(request)) return serviceApiError("UNAUTHORIZED", "A valid service token is required.", 401);
  let body: unknown;
  try { body = await readJsonLimited(request, 400_000); }
  catch (caught) {
    const error = caught instanceof HttpBodyError ? caught : new HttpBodyError(400, "Send a valid JSON request.");
    return serviceApiError("INVALID_BODY", error.message, error.status);
  }
  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) return serviceApiError("VALIDATION_ERROR", "Send chatId, message, submission and the investigation response.", 422);
  const result = parsed.data.response as unknown as InvestigationResponse;

  let memory: WhatsAppChatMemory;
  try { memory = await WhatsAppChatMemory.open(parsed.data.chatId, parsed.data.aliases); }
  catch { return serviceApiError("MEMORY_UNAVAILABLE", "WhatsApp chat memory is not available.", 503); }

  try {
    const context = await memory.loadContext(parsed.data.message);
    const messages = await writeResultReply(createModelClient({ timeoutMs: 30_000 }), context, parsed.data.message, result, request.signal, { group: parsed.data.chatId.endsWith("@g.us") });
    void memory.saveInvestigation(parsed.data.submission, parsed.data.urls, result)
      .then(() => Promise.all([
        memory.addTurns([{ role: "assistant", text: messages.join("\n") }]),
        // High-risk result: alert trusted contacts of the linked account (summary only; both sides opted in).
        parsed.data.chatId.endsWith("@g.us") ? 0 : memory.notifyFamily("none", result),
      ]))
      .catch((error: unknown) => console.error("WhatsApp case save failed:", error instanceof Error ? error.message : "unknown"));
    return Response.json({ messages }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    console.error("WhatsApp result reply failed:", error instanceof Error ? `${error.name}: ${error.message}`.slice(0, 300) : "unknown error");
    return serviceApiError("REPLY_FAILED", "The reply could not be written.", 502);
  }
}
