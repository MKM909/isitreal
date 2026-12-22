import { after } from "next/server";
import { z } from "zod";

import { createModelClient } from "@/agent/model-client";
import { HttpBodyError, readJsonLimited } from "@/lib/http-body";
import { isValidServiceBearer, serviceApiError } from "@/lib/service-bearer";
import { ProactiveStore } from "@/memory/proactive-store";
import { StickerStore } from "@/memory/sticker-store";
import { describeTone, updateTone } from "@/style/tone";
import { parseReminder } from "@/whatsapp/proactive";
import { WhatsAppChatMemory } from "@/memory/whatsapp-memory";
import { styleGuidanceFor } from "@/style/style-store";
import { currentGroupMessage, decideConversationTurn, groupAcknowledgement } from "@/whatsapp/conversation";
import { isOwnSiteUrl } from "@/whatsapp/group-monitor";
import { isLinkOnly } from "@/agent/investigation";
import { collectHttpUrls } from "@/whatsapp/message-utils";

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
  /** The picture in this message (or one they're asking about), so the model can actually see it. */
  image: z.object({ mimeType: z.enum(["image/jpeg", "image/png", "image/webp"]), base64: z.string().min(16).max(6_000_000) }).optional(),
  /** A reply the bot already sent without the model (instant greeting): just record both turns. */
  recordReply: z.string().trim().min(1).max(4_000).optional(),
  /** With recordReply: record only the reply (their message was already recorded). */
  skipUser: z.boolean().optional(),
  /** Only note their message (a newer message arrived, so they'll be answered together). */
  recordOnly: z.boolean().optional(),
  /** Note their message now; the bot records the reply itself once it has actually sent it. */
  deferReply: z.boolean().optional(),
  /** In a group: they tagged her, replied to her or said her name, so she never stays silent. */
  addressed: z.boolean().optional(),
  /** In a group: who is speaking, so their own private memory and files can help them (and only them). */
  speaker: z.object({ id: z.string().trim().min(3).max(200), aliases: z.array(z.string().trim().min(3).max(200)).max(4).default([]) }).optional(),
}).strict();

export const runtime = "nodejs";
export const maxDuration = 75;

/** Decides how to answer one WhatsApp DM using the chat's long-term graph memory, and records the turn. */
export async function POST(request: Request): Promise<Response> {
  if (!isValidServiceBearer(request)) return serviceApiError("UNAUTHORIZED", "A valid service token is required.", 401);
  let body: unknown;
  try { body = await readJsonLimited(request, 6_100_000); }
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
      await memory.addTurns(parsed.data.skipUser ? [{ role: "assistant", text: parsed.data.recordReply }] : [{ role: "user", text }, { role: "assistant", text: parsed.data.recordReply }]);
      return Response.json({ recorded: true }, { headers: { "cache-control": "no-store" } });
    }
    if (parsed.data.recordOnly) {
      await memory.addTurns([{ role: "user", text }]);
      return Response.json({ recorded: true }, { headers: { "cache-control": "no-store" } });
    }
    // In a group, a bare "ok" / "noted" / "👍" needs no answer: real people don't reply to those.
    const newest = text.replace(/^\[[^\]]*\]\s*/g, "").replace(/^[^:\n]{1,60}:\s*/, "");
    const acknowledgement = chatId.endsWith("@g.us") ? groupAcknowledgement(newest, parsed.data.addressed === true) : null;
    if (acknowledgement) {
      after(() => memory.addTurns([{ role: "user", text }]).catch(() => undefined));
      return Response.json(acknowledgement, { headers: { "cache-control": "no-store" } });
    }
    const proactive = new ProactiveStore();
    const statusReply = parsed.data.statusReply;
    const isGroupChat = chatId.endsWith("@g.us");
    const speakerMemory = isGroupChat && parsed.data.speaker
      ? await WhatsAppChatMemory.open(parsed.data.speaker.id, parsed.data.speaker.aliases).catch(() => null)
      : null;
    const [loaded, style, savedFiles, pendingFollowUps, statusPost, speakerRecall, speakerFiles, stickerOptions] = await Promise.all([
      memory.loadContext(text),
      styleGuidanceFor(text).catch(() => undefined),
      proactive.listFiles(memory.userId, 30).catch(() => []),
      proactive.pendingTopics(chatId).catch(() => []),
      statusReply ? (statusReply.messageId ? proactive.postByMessageId(statusReply.messageId) : Promise.resolve(null)).then((post) => post ?? (statusReply.quoted ? null : proactive.latestPost())).catch(() => null) : Promise.resolve(null),
      speakerMemory ? speakerMemory.recall(text).catch(() => null) : Promise.resolve(null),
      speakerMemory ? proactive.listFiles(speakerMemory.userId, 30).catch(() => []) : Promise.resolve([]),
      new StickerStore().catalog().catch(() => [] as Array<{ mood: string; description: string; useWhen: string }>),
    ]);
    // Their texting style, learned a little more with every message (DMs, or the speaker in a group).
    const toneOwner = isGroupChat ? speakerMemory : memory;
    const lastReply = [...loaded.turns].reverse().find((turn) => turn.role === "assistant")?.text;
    const tone = toneOwner && !parsed.data.recordReply ? updateTone(await toneOwner.loadTone().catch(() => null), text, lastReply) : null;
    if (tone && toneOwner) void toneOwner.saveTone(tone).catch(() => undefined);
    // Noted before answering, so a message they send while this one is being answered sees it.
    if (parsed.data.deferReply) await memory.addTurns([{ role: "user", text }]);
    const context = {
      ...loaded, inProgress: parsed.data.inProgress, style,
      attachment: parsed.data.attachment,
      savedFiles: savedFiles.map((file) => `${file.label} (${file.kind}, ${file.createdAt.slice(0, 10)})`),
      pendingFollowUps,
      stickerOptions,
      tone: describeTone(tone) || undefined,
      speaker: speakerRecall ? { ...speakerRecall, files: speakerFiles.map((file) => `${file.label} (${file.kind})`) } : undefined,
      statusPost: statusPost || statusReply?.quoted
        ? { kind: statusPost?.kind ?? "post", caption: statusPost?.caption ?? statusReply?.quoted ?? "", details: statusPost ? JSON.stringify(statusPost.details).slice(0, 800) : undefined }
        : undefined,
    };
    const isGroup = chatId.endsWith("@g.us");
    const decision = await decideConversationTurn(
      createModelClient({ timeoutMs: parsed.data.image ? 60_000 : 35_000 }), context, text, request.signal,
      { image: parsed.data.image, group: isGroup, addressed: parsed.data.addressed },
    );
    // Just a link (no claim): check exactly the link, not a rephrased question about it.
    const ownText = isGroup ? text.replace(/^[^:\n]{1,60}:\s*/, "") : text;
    if (decision.action === "investigate" && isLinkOnly(ownText)) decision.claimToCheck = ownText.trim();
    // A reply about a link that was never checked here would be a guess: check it instead.
    // (Links already checked in this chat can be answered from the stored findings.)
    // Only links in what this person just said (not the group thread around it), and never Ava's own site.
    if (decision.action === "reply") {
      const checked = context.cases.flatMap((entry) => [entry.submission, ...entry.links.map((link) => link.url)]).join("\n").toLowerCase();
      const spoken = isGroup ? currentGroupMessage(text) : text;
      const unchecked = collectHttpUrls(spoken).filter((url) => !isOwnSiteUrl(url) && !checked.includes(url.toLowerCase().replace(/\/$/, "")));
      if (unchecked.length > 0) {
        decision.action = "investigate";
        decision.claimToCheck = text;
        decision.reply = "";
      }
    }
    // Save after the response so the reply isn't held up by memory writes.
    after(() => Promise.all([
      parsed.data.deferReply ? Promise.resolve() : memory.addTurns(decision.action === "reply" && decision.reply ? [{ role: "user", text }, { role: "assistant", text: decision.reply.replace(/^\s*-{3,}\s*$/gm, "").replace(/\n{2,}/g, "\n").trim() }] : [{ role: "user", text }]),
      // A person's private facts go to their OWN memory, never to the shared group memory.
      !isGroupChat ? memory.remember(decision.remember) : speakerMemory ? speakerMemory.remember(decision.remember) : Promise.resolve(),
      // Proactive check-ins: plan one when they mention something a friend would follow up on.
      decision.followUp === "cancel" ? proactive.cancelFollowUps(chatId)
        : decision.followUp ? proactive.scheduleFollowUp(memory.userId, chatId, decision.followUp).then(() => undefined)
        : Promise.resolve(),
      // Reminders they asked for (in a group they still come to the group, where they asked).
      remindAction(decision.remind, proactive, memory.userId, chatId),
      // People who message the bot privately see its Status (scam alerts and tips).
      chatId.endsWith("@g.us") ? Promise.resolve() : proactive.touchAudience([chatId, ...parsed.data.aliases].find((id) => id.endsWith("@s.whatsapp.net")) ?? chatId).catch(() => undefined),
      // The person told the bot in their own private chat that they clicked, paid, etc.:
      // alert their trusted contacts about that, as the portal does (only if both sides opted in).
      !chatId.endsWith("@g.us") && decision.reported !== "none"
        ? memory.latestCase().then((latest) => latest ? memory.notifyFamily(decision.reported, latest, false) : 0)
        : Promise.resolve(0),
    ]).then(() => undefined, (error: unknown) => console.error("WhatsApp turn save failed:", error instanceof Error ? error.message : "unknown")));
    return Response.json(
      {
        action: decision.action, reply: decision.reply, claimToCheck: decision.claimToCheck, sticker: decision.sticker || undefined, react: decision.react || undefined,
        to: isGroupChat && decision.to ? decision.to : undefined,
        // Their very first message to Ava: the bot follows the answer with what she can do.
        firstContact: !isGroupChat && loaded.turns.length === 0 && loaded.cases.length === 0 || undefined,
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

async function remindAction(value: string, proactive: ProactiveStore, ownerId: string, chatId: string): Promise<void> {
  const reminder = parseReminder(value);
  if (!reminder) return;
  if ("cancel" in reminder) await proactive.cancelReminders(chatId, reminder.cancel);
  else await proactive.scheduleReminder(ownerId, chatId, reminder);
}
