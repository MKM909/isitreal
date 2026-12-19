import { z } from "zod";

import { HttpBodyError, readJsonLimited } from "@/lib/http-body";
import { isValidServiceBearer, serviceApiError } from "@/lib/service-bearer";
import { WhatsAppChatMemory } from "@/memory/whatsapp-memory";

const requestSchema = z.object({
  chatId: z.string().trim().min(3).max(200),
  aliases: z.array(z.string().trim().min(3).max(200)).max(4).default([]),
  code: z.string().trim().regex(/^\d{6}$/),
}).strict();

export const runtime = "nodejs";

/** Links a private WhatsApp chat to the portal account that issued the one-time code. */
export async function POST(request: Request): Promise<Response> {
  if (!isValidServiceBearer(request)) return serviceApiError("UNAUTHORIZED", "A valid service token is required.", 401);
  let body: unknown;
  try { body = await readJsonLimited(request, 2_000); }
  catch (caught) {
    const error = caught instanceof HttpBodyError ? caught : new HttpBodyError(400, "Send a valid JSON request.");
    return serviceApiError("INVALID_BODY", error.message, error.status);
  }
  const parsed = requestSchema.safeParse(body);
  if (!parsed.success || parsed.data.chatId.endsWith("@g.us")) return serviceApiError("VALIDATION_ERROR", "Send chatId and a 6-digit code.", 422);
  try {
    const memory = await WhatsAppChatMemory.open(parsed.data.chatId, parsed.data.aliases);
    const name = await memory.linkWithCode(parsed.data.code);
    return Response.json({ linked: Boolean(name), name }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    console.error("WhatsApp account link failed:", error instanceof Error ? error.message : "unknown");
    return serviceApiError("LINK_FAILED", "The account could not be linked.", 502);
  }
}
