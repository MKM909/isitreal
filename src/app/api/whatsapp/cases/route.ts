import { z } from "zod";

import type { InvestigationResponse } from "@/agent/contracts";
import { HttpBodyError, readJsonLimited } from "@/lib/http-body";
import { isValidServiceBearer, serviceApiError } from "@/lib/service-bearer";
import { WhatsAppChatMemory } from "@/memory/whatsapp-memory";

const requestSchema = z.object({
  chatId: z.string().trim().min(3).max(200),
  submission: z.string().trim().min(1).max(8_000),
  urls: z.array(z.string().url().max(2_048)).max(3).default([]),
  replyText: z.string().max(10_000).default(""),
  response: z.object({ caseId: z.string().uuid(), claims: z.array(z.unknown()), links: z.array(z.unknown()) }).passthrough(),
}).strict();

export const runtime = "nodejs";
export const maxDuration = 30;

/** Saves a completed WhatsApp investigation into the chat's graph memory, plus the reply that was sent. */
export async function POST(request: Request): Promise<Response> {
  if (!isValidServiceBearer(request)) return serviceApiError("UNAUTHORIZED", "A valid service token is required.", 401);
  let body: unknown;
  try { body = await readJsonLimited(request, 400_000); }
  catch (caught) {
    const error = caught instanceof HttpBodyError ? caught : new HttpBodyError(400, "Send a valid JSON request.");
    return serviceApiError("INVALID_BODY", error.message, error.status);
  }
  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) return serviceApiError("VALIDATION_ERROR", "Send chatId, submission and the investigation response.", 422);

  try {
    const memory = await WhatsAppChatMemory.open(parsed.data.chatId);
    await memory.saveInvestigation(parsed.data.submission, parsed.data.urls, parsed.data.response as unknown as InvestigationResponse);
    if (parsed.data.replyText.trim()) await memory.addTurns([{ role: "assistant", text: parsed.data.replyText }]);
    return Response.json({ saved: true }, { headers: { "cache-control": "no-store" } });
  } catch {
    return serviceApiError("SAVE_FAILED", "The WhatsApp case could not be saved to memory.", 502);
  }
}
