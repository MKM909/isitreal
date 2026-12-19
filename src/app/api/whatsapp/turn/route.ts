import { after } from "next/server";
import { z } from "zod";

import { DeepSeekClient } from "@/agent/model";
import { HttpBodyError, readJsonLimited } from "@/lib/http-body";
import { isValidServiceBearer, serviceApiError } from "@/lib/service-bearer";
import { WhatsAppChatMemory } from "@/memory/whatsapp-memory";
import { styleGuidanceFor } from "@/style/style-store";
import { decideConversationTurn } from "@/whatsapp/conversation";

const requestSchema = z.object({
  chatId: z.string().trim().min(3).max(200),
  /** The person's other WhatsApp ids, so group and DM memory connect. */
  aliases: z.array(z.string().trim().min(3).max(200)).max(4).default([]),
  text: z.string().trim().min(1).max(8_000),
  /** Checks the bot is still running in this chat, so follow-ups can be answered meanwhile. */
  inProgress: z.array(z.object({ claim: z.string().max(500), seconds: z.number().int().min(0).max(3_600) })).max(5).default([]),
  /** A reply the bot already sent without the model (instant greeting): just record both turns. */
  recordReply: z.string().trim().min(1).max(4_000).optional(),
}).strict();

export const runtime = "nodejs";
export const maxDuration = 45;

/** Decides how to answer one WhatsApp DM using the chat's long-term graph memory, and records the turn. */
export async function POST(request: Request): Promise<Response> {
  if (!isValidServiceBearer(request)) return serviceApiError("UNAUTHORIZED", "A valid service token is required.", 401);
  let body: unknown;
  try { body = await readJsonLimited(request, 12_000); }
  catch (caught) {
    const error = caught instanceof HttpBodyError ? caught : new HttpBodyError(400, "Send a valid JSON request.");
    return serviceApiError("INVALID_BODY", error.message, error.status);
  }
  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) return serviceApiError("VALIDATION_ERROR", "Send chatId and text.", 422);
  const { chatId, text } = parsed.data;

  let memory: WhatsAppChatMemory;
  try { memory = await WhatsAppChatMemory.open(chatId, parsed.data.aliases); }
  catch { return serviceApiError("MEMORY_UNAVAILABLE", "WhatsApp chat memory is not available.", 503); }

  try {
    if (parsed.data.recordReply) {
      await memory.addTurns([{ role: "user", text }, { role: "assistant", text: parsed.data.recordReply }]);
      return Response.json({ recorded: true }, { headers: { "cache-control": "no-store" } });
    }
    const [loaded, style] = await Promise.all([memory.loadContext(text), styleGuidanceFor(text).catch(() => undefined)]);
    const context = { ...loaded, inProgress: parsed.data.inProgress, style };
    const decision = await decideConversationTurn(new DeepSeekClient({ timeoutMs: 35_000 }), context, text, request.signal);
    // Save after the response so the reply isn't held up by memory writes.
    after(() => Promise.all([
      memory.addTurns(decision.action === "reply" ? [{ role: "user", text }, { role: "assistant", text: decision.reply.replace(/^\s*-{3,}\s*$/gm, "").replace(/\n{2,}/g, "\n").trim() }] : [{ role: "user", text }]),
      memory.remember(decision.remember),
      // The person told the bot in their own private chat that they clicked, paid, etc.:
      // alert their trusted contacts about that, as the portal does (only if both sides opted in).
      !chatId.endsWith("@g.us") && decision.reported !== "none"
        ? memory.latestCase().then((latest) => latest ? memory.notifyFamily(decision.reported, latest, false) : 0)
        : Promise.resolve(0),
    ]).then(() => undefined, (error: unknown) => console.error("WhatsApp turn save failed:", error instanceof Error ? error.message : "unknown")));
    return Response.json(
      { action: decision.action, reply: decision.reply, claimToCheck: decision.claimToCheck },
      { headers: { "cache-control": "no-store" } },
    );
  } catch (error) {
    console.error("WhatsApp turn failed:", error instanceof Error ? `${error.name}: ${error.message}`.slice(0, 300) : "unknown error");
    return serviceApiError("TURN_FAILED", "The conversation reply could not be generated.", 502);
  }
}
