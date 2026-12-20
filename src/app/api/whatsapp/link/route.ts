import { z } from "zod";

import { RateLimiter } from "@/lib/rate-limit";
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
// Wrong guesses: a code is 6 digits, so these keep guessing hopeless (and a guess at someone
// else's code would join this chat to their account).
const wrongPerChat = new RateLimiter([{ max: 5, windowMs: 15 * 60_000 }, { max: 12, windowMs: 24 * 60 * 60_000 }]);
const wrongOverall = new RateLimiter([{ max: 40, windowMs: 10 * 60_000 }]);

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
  const chatKey = [parsed.data.chatId, ...parsed.data.aliases].sort()[0]!;
  if (wrongPerChat.blocked(chatKey) || wrongOverall.blocked("all")) {
    console.warn("Blocked a link code: too many wrong codes.");
    return Response.json({ linked: false, name: null, limited: true }, { headers: { "cache-control": "no-store" } });
  }
  try {
    const memory = await WhatsAppChatMemory.open(parsed.data.chatId, parsed.data.aliases);
    const name = await memory.linkWithCode(parsed.data.code);
    if (!name) { wrongPerChat.take(chatKey); wrongOverall.take("all"); }
    return Response.json({ linked: Boolean(name), name }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    console.error("WhatsApp account link failed:", error instanceof Error ? error.message : "unknown");
    return serviceApiError("LINK_FAILED", "The account could not be linked.", 502);
  }
}
