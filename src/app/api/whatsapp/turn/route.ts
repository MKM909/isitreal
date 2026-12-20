import { after } from "next/server";
import { z } from "zod";

import { DeepSeekClient } from "@/agent/model";
import { HttpBodyError, readJsonLimited } from "@/lib/http-body";
import { isValidServiceBearer, serviceApiError } from "@/lib/service-bearer";
import { ProactiveStore } from "@/memory/proactive-store";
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
  /** A photo or file the person sent recently, which they may ask the bot to keep. */
  attachment: z.object({ kind: z.string().max(20), fileName: z.string().max(200).optional(), caption: z.string().max(1_000).optional(), minutesAgo: z.number().int().min(0).max(1_440) }).optional(),
  /** They replied to one of the bot's Status posts. */
  statusReply: z.object({ messageId: z.string().max(200).optional(), quoted: z.string().max(2_000).optional() }).optional(),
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
    const proactive = new ProactiveStore();
    const statusReply = parsed.data.statusReply;
    const [loaded, style, savedFiles, pendingFollowUps, statusPost] = await Promise.all([
      memory.loadContext(text),
      styleGuidanceFor(text).catch(() => undefined),
      proactive.listFiles(memory.userId, 30).catch(() => []),
      proactive.pendingTopics(chatId).catch(() => []),
      statusReply ? (statusReply.messageId ? proactive.postByMessageId(statusReply.messageId) : Promise.resolve(null)).then((post) => post ?? (statusReply.quoted ? null : proactive.latestPost())).catch(() => null) : Promise.resolve(null),
    ]);
    const context = {
      ...loaded, inProgress: parsed.data.inProgress, style,
      attachment: parsed.data.attachment,
      savedFiles: savedFiles.map((file) => `${file.label} (${file.kind}, ${file.createdAt.slice(0, 10)})`),
      pendingFollowUps,
      statusPost: statusPost || statusReply?.quoted
        ? { kind: statusPost?.kind ?? "post", caption: statusPost?.caption ?? statusReply?.quoted ?? "", details: statusPost ? JSON.stringify(statusPost.details).slice(0, 800) : undefined }
        : undefined,
    };
    const decision = await decideConversationTurn(new DeepSeekClient({ timeoutMs: 35_000 }), context, text, request.signal);
    // Save after the response so the reply isn't held up by memory writes.
    after(() => Promise.all([
      memory.addTurns(decision.action === "reply" ? [{ role: "user", text }, { role: "assistant", text: decision.reply.replace(/^\s*-{3,}\s*$/gm, "").replace(/\n{2,}/g, "\n").trim() }] : [{ role: "user", text }]),
      // A person's private profile facts must not become shared group memory.
      chatId.endsWith("@g.us") ? Promise.resolve() : memory.remember(decision.remember),
      // Proactive check-ins: plan one when they mention something a friend would follow up on.
      decision.followUp === "cancel" ? proactive.cancelFollowUps(chatId)
        : decision.followUp ? proactive.scheduleFollowUp(memory.userId, chatId, decision.followUp).then(() => undefined)
        : Promise.resolve(),
      // People who message the bot privately see its Status (scam alerts and tips).
      chatId.endsWith("@g.us") ? Promise.resolve() : proactive.touchAudience(chatId).catch(() => undefined),
      // The person told the bot in their own private chat that they clicked, paid, etc.:
      // alert their trusted contacts about that, as the portal does (only if both sides opted in).
      !chatId.endsWith("@g.us") && decision.reported !== "none"
        ? memory.latestCase().then((latest) => latest ? memory.notifyFamily(decision.reported, latest, false) : 0)
        : Promise.resolve(0),
    ]).then(() => undefined, (error: unknown) => console.error("WhatsApp turn save failed:", error instanceof Error ? error.message : "unknown")));
    return Response.json(
      {
        action: decision.action, reply: decision.reply, claimToCheck: decision.claimToCheck,
        // So the bot runs checks with the person's own region and language from the dashboard.
        settings: { region: memory.account?.region || "Nigeria", language: memory.account?.language || "English" },
      },
      { headers: { "cache-control": "no-store" } },
    );
  } catch (error) {
    console.error("WhatsApp turn failed:", error instanceof Error ? `${error.name}: ${error.message}`.slice(0, 300) : "unknown error");
    return serviceApiError("TURN_FAILED", "The conversation reply could not be generated.", 502);
  }
}
