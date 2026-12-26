import { chmod, mkdir, rename, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

import { Boom } from "@hapi/boom";
import makeWASocket, { DisconnectReason, generateMessageIDV2, downloadMediaMessage, fetchLatestWaWebVersion, jidEncode, jidNormalizedUser, useMultiFileAuthState, type AnyMessageContent, type WASocket, type WAMessage } from "@whiskeysockets/baileys";
import { loadEnvConfig } from "@next/env";
import pino from "pino";

import type { InvestigationResponse } from "@/agent/contracts";
import { avaLikeFirstName, createGroupLoopGuard, isGroupFollowUp, mistypesAvaName, nameMatchScore, collectHttpUrls, findAudioMessage, findContacts, findMediaMessage, findStickerMessage, formatInvestigationReply, hasUserContent, limitWhatsAppText, mentionsAvaByName, parseWhatsAppMessageContent, quoteSourceMessage, splitBubbles, transcriptMessages, TRANSCRIPT_REQUEST } from "./message-utils";
import { waitForConnectionClose } from "./connection-lifecycle";
import { createStanzaGuard, type GuardedSocket } from "./stanza-guard";
import { createProgressMessageSelector, INITIAL_INVESTIGATION_ACKNOWLEDGEMENT, plainProgressStage } from "./progress-messages";
import { createWhatsAppQrPage, createWhatsAppQrStatusPage } from "./qr-html";
import qrcodeTerminal from "qrcode-terminal";
import {
  formatGroupLinkWarning, isOwnSiteUrl, linkWasRequested, GROUP_ACTIVATION_NOTICE, GROUP_ADMIN_ONLY_NOTICE, GROUP_DEACTIVATION_NOTICE,
  displayNameForModel, fileGroupPersistence, personIds, getMessageContext, IntervalScanQueue, isBotAddressed, mentionTag, stripBotMentions, isAdminParticipant, isGroupJid, LinkVerdictCache, MonitoredGroupStore, parseGroupCommand,
} from "./group-monitor";
import { FORGET_COMMAND, isStatusNudge } from "./conversation";
import { BotPeers, botSignals } from "./bot-peers";
import { REFERS_TO_PICTURE } from "@/agent/image-look";
import { candidateChatIds, findBroadcast } from "./broadcast";
import { RateLimiter } from "@/lib/rate-limit";
import { stickerPreview } from "@/agent/sticker-frames";
import { postStatusByLid } from "@/whatsapp/status-relay";
import { createStatusAckWaiter, StatusAckError } from "@/whatsapp/status-ack";
import { avaVcard, bareUser, ContactBook, dueForIntro, dueForNudge, introMessage, needsSaving, nudgeMessage, type ContactRecord } from "./contact-book";
import { isQuietHours } from "./proactive";
import { currentContacts, planContactRestore, readContactHistory } from "./contact-history";
import { createSessionStoreClient, SessionKeyValueStore, SessionLease, useSupabaseAuthState } from "./supabase-auth-state";
import { randomUUID } from "node:crypto";
import { selectWhatsAppWebVersion } from "./wa-version";
import { KeyedWorkQueue } from "./keyed-work-queue";
import { ActiveDmInboxWork, DurableDmInbox } from "./dm-inbox";
import { ActiveConversationTurns } from "./conversation-turns";
import { DmActivityLedger, UNATTENDED_DM_SCAN_INTERVAL_MS, dmActivityMessageKey, planUnattendedDmRecovery } from "./dm-activity";
import { ChatTaskRegistry } from "./chat-task-registry";
import { fileSaveDisposition, FileSaveTracker, isClearSavedFileRequest, isExplicitFileResend, isExplicitFileSaveRequest, needsFileClarification, RecentFileDeliveryTracker, shouldPauseAfterBackgroundWork, staleSaveReply } from "./file-delivery";
import { MAX_DOCUMENT_BYTES } from "@/agent/document-limits";
import { ActiveDocumentReads, PendingDocumentChoices, detectDocumentIntent, documentChoiceKey, isDocumentChoiceAcknowledgement, isDocumentChoiceDecline, isDocumentSender, type DocumentIntent } from "./document-intent";
import { siteConfig, sitePath } from "@/lib/site-config";

const MIN_OUTBOUND_INTERVAL_MS = 2_500;

const WELCOME_CAPABILITIES = [
  "By the way, since it's your first time here, here's how I can help 😊",
  "• Forward me any message, link, picture or voice note you're not sure about, and I'll tell you if it's real or a scam",
  "• Ask me anything, and I'll look it up if I need to",
  "• Send me photos or documents to keep, and ask for them back anytime",
  "• Tell me about people and things in your life and I'll remember",
  "• Save my number so my Status shows up for you: I post the latest scams going round there",
  "Or we can just gist 😄",
].join("\n");

/** A WhatsApp error, for logs: its code, the server's error node and the Baileys step, never ids or text. */
function describeWaError(error: unknown): string {
  if (!(error instanceof Error)) return "unknown";
  const boom = error as Error & { output?: { statusCode?: number }; data?: unknown };
  const data = boom.data as { tag?: string; attrs?: Record<string, string>; content?: Array<{ tag?: string; attrs?: Record<string, string> }> } | undefined;
  const node = data && typeof data === "object" && "tag" in data
    ? ` node=${data.tag}${data.attrs?.type ? `/${data.attrs.type}` : ""} ${JSON.stringify((Array.isArray(data.content) ? data.content : []).filter((child) => child?.tag === "error").map((child) => child.attrs)).slice(0, 160)}`
    : "";
  const step = (error.stack ?? "").split("\n").slice(1).map((line) => line.trim().match(/at (?:async )?([\w.<>]+)/)?.[1]).filter((name) => name && !/^(Object|Promise|process|new|async)/.test(name!)).slice(0, 5).join(" < ");
  return `${error.message.slice(0, 120)} (status ${boom.output?.statusCode ?? "?"})${node} via ${step || "?"}`;
}

/** "adimola, friend, uni" -> ["adimola", "friend", "uni"] */
function splitTags(raw: string): string[] {
  return [...new Set(raw.split(/[,;#]+/).map((tag) => tag.trim().toLowerCase().slice(0, 40)).filter(Boolean))].slice(0, 10);
}

/** How long ago a message was sent (0 when WhatsApp gives no time). */
function ageMs(message: WAMessage): number {
  const seconds = Number(message.messageTimestamp ?? 0);
  return seconds > 0 ? Math.max(0, Date.now() - seconds * 1_000) : 0;
}

function isPotentialDocument(media: ReturnType<typeof findMediaMessage>): media is NonNullable<ReturnType<typeof findMediaMessage>> & { kind: "document" } {
  if (!media || media.kind !== "document") return false;
  const name = media.fileName?.toLowerCase() ?? "";
  const mime = media.mimeType.toLowerCase();
  return name.endsWith(".pdf") || name.endsWith(".docx")
    || mime === "application/pdf"
    || mime === "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
}
const DEFAULT_SCAN_INTERVAL_MS = 15_000;
const MAX_PENDING_SCAN_ITEMS = 200;
const LINK_VERDICT_TTL_MS = 6 * 60 * 60 * 1_000;

type LinkVerdict = InvestigationResponse["links"][number];

interface GroupDirectContext {
  sender?: string;
  senderAliases?: string[];
  name: string;
  text: string;
  fileRequestText?: string;
  image?: WAMessage;
  document?: WAMessage;
  documentSender?: string;
  audio?: WAMessage;
  tagged?: Array<{ name: string; jid: string }>;
  addressed?: boolean;
  sticker?: boolean;
  /** The message is a swipe-reply to someone else: answering it is Ava chiming in. */
  aimedElsewhere?: boolean;
}

interface ServerSentEvent {
  name: string;
  data: unknown;
}

export type WhatsAppBotState = "starting" | "awaiting_qr_scan" | "connected" | "reconnecting" | "logged_out" | "stopped";

export interface WhatsAppBotStatus {
  state: WhatsAppBotState;
  scanIntervalSeconds: number;
  pendingMessages: number;
  lastScanAt: string | null;
  connectedSince: string | null;
}

export interface WhatsAppBotOptions {
  /** Receives every status change, so the web server can expose it on its health endpoint. */
  onStatus?: (status: WhatsAppBotStatus) => void;
  /** Lets the caller own process signals (the web service shuts the HTTP server and bot down together). */
  handleSignals?: boolean;
  /** Receives a function that stops the bot cleanly. */
  registerStop?: (stop: () => void) => void;
  /** Test harness only: supplies a simulated WhatsApp connection instead of a real one. */
  createSocket?: (config: Parameters<typeof makeWASocket>[0]) => WASocket;
}

export async function startWhatsAppBot(options: WhatsAppBotOptions = {}): Promise<void> {
  loadEnvConfig(process.cwd());
  const MAX_QUEUED_MESSAGES = boundedInteger(process.env.WHATSAPP_MAX_QUEUED_MESSAGES, 500, 100, 1_000);
  const MAX_CONCURRENT_CHATS = boundedInteger(process.env.WHATSAPP_MAX_CONCURRENT_CHATS, 50, 1, 50);
  const apiUrl = getApiUrl();
  const apiToken = process.env.INVESTIGATION_API_TOKEN?.trim();
  const authDirectory = resolve(process.env.BAILEYS_AUTH_DIR?.trim() || ".baileys_auth");
  const qrPagePath = resolve(authDirectory, "whatsapp-qr.html");
  await mkdir(authDirectory, { recursive: true, mode: 0o700 });
  await chmod(authDirectory, 0o700);
  await writePrivateHtml(qrPagePath, createWhatsAppQrStatusPage("Waiting for the WhatsApp linking QR…"));

  let stopping = false;
  let activeSocket: WASocket | undefined;
  let qrPageWriteTail: Promise<void> = Promise.resolve();
  let qrPageNoticePrinted = false;
  let queueDepth = 0;
  // One queue per chat: messages from the same person stay in order, different people run in parallel.
  const chatTails = new Map<string, Promise<void>>();
  const activeConversationTurns = new ActiveConversationTurns();
  const inboxTurnsWithConversationContext = new Set<string>();
  // Admission happens before sticker review, image preparation or any other async preprocessing.
  const directWorkQueue = new KeyedWorkQueue(MAX_QUEUED_MESSAGES, MAX_CONCURRENT_CHATS);
  // Checks run in their own lane per chat, so the conversation lane stays free for follow-ups.
  const checkTails = new Map<string, Promise<void>>();
  const activeChecks = new Map<string, Array<{ claim: string; startedAt: number; stage: string }>>();
  const CHECK_ACKS = new Set<string>([INITIAL_INVESTIGATION_ACKNOWLEDGEMENT]);
  const SEARCH_ACK = "Ok, let me look it up.";
  const QUEUED_CHECK_ACK = "Got it. I'm still finishing your earlier check, so I'll look at this one right after.";
  CHECK_ACKS.add(QUEUED_CHECK_ACK);
  CHECK_ACKS.add(SEARCH_ACK);
  let sendTail: Promise<void> = Promise.resolve();
  let lastSentAt = 0;
  // Pacing: a person-like gap between bubbles in the same chat, but different chats don't wait for
  // each other, so several people get answered at the same time.
  const lastSentIn = new Map<string, number>();
  const chatSendTails = new Map<string, Promise<void>>();
  const paced = <T>(jid: string, send: () => Promise<T>): Promise<T> => {
    const task = (chatSendTails.get(jid) ?? Promise.resolve()).then(async () => {
      const waitMs = Math.max(0, MIN_OUTBOUND_INTERVAL_MS - (Date.now() - (lastSentIn.get(jid) ?? 0)));
      if (waitMs) await delay(waitMs);
      // A short gap across all chats, so the account never fires a burst.
      const slot = sendTail.then(async () => {
        const gap = Math.max(0, 300 - (Date.now() - lastSentAt));
        if (gap) await delay(gap);
        lastSentAt = Date.now();
      });
      sendTail = slot.catch(() => undefined);
      await slot;
      const result = await send();
      lastSentIn.set(jid, Date.now());
      if (lastSentIn.size > 2_000) lastSentIn.delete(lastSentIn.keys().next().value as string);
      return result;
    });
    const tail = task.then(() => undefined, () => undefined);
    chatSendTails.set(jid, tail);
    void tail.then(() => { if (chatSendTails.get(jid) === tail) chatSendTails.delete(jid); });
    return task;
  };
  const seenMessageIds = new Set<string>();
  // Every DM is persisted before queue admission. Per-chat tails preserve arrival order while
  // distinct chats are processed concurrently. In-flight keys prevent the recovery scan duplicating work.
  let dmInbox: DurableDmInbox<WAMessage> | undefined;
  let dmActivity: DmActivityLedger<WAMessage> | undefined;
  const activeInboxWork = new ActiveDmInboxWork();
  const admissionTails = new Map<string, Promise<void>>();
  // Abuse limits: one person (or one busy group) can't run up the model quota for everyone else.
  // Generous for real people; the overall cap is set from WHATSAPP_MAX_MESSAGES_PER_HOUR.
  const perPerson = new RateLimiter([{ max: 12, windowMs: 60_000 }, { max: 80, windowMs: 60 * 60_000 }, { max: 300, windowMs: 24 * 60 * 60_000 }]);
  const perGroup = new RateLimiter([{ max: 40, windowMs: 60_000 }, { max: 500, windowMs: 60 * 60_000 }]);
  const overall = new RateLimiter([{ max: Math.max(50, Number(process.env.WHATSAPP_MAX_MESSAGES_PER_HOUR) || 600), windowMs: 60 * 60_000 }]);
  const caughtUp = new Set<string>();
  let recoveryBusy = false;
  let lastUnansweredScanAt = 0;
  const catchUp = async (socket: WASocket): Promise<void> => {
    if (!sessionStore || !dmInbox || recoveryBusy) return;
    recoveryBusy = true;
    let count = 0;
    try {
      // Scan every unfinished DM, not just one latest pending message per chat. This also
      // recovers messages already seen by Baileys whose first processing attempt was skipped.
      const pending = await dmInbox.listPending();
      const pendingJids = new Set(pending.map((entry) => entry.jid));
      const due = pending.filter((entry) => entry.nextAttemptAt <= Date.now()).slice(0, MAX_QUEUED_MESSAGES * 10);
      for (const entry of due) {
        await dmActivity?.recordInbound(entry.jid, entry.id, entry.stored, entry.receivedAt).catch(() => undefined);
        if (activeInboxWork.has(entry.key)) continue;
        if (queueDepth >= MAX_QUEUED_MESSAGES || directWorkQueue.pending >= MAX_QUEUED_MESSAGES) continue;
        if (!perPerson.take(entry.jid) || !overall.take("all")) continue;
        if (queueDirectMessage(socket, entry.jid, entry.stored, undefined, entry.key)) count += 1;
      }

      // Older releases sometimes lost the pending item after memory had recorded the user's turn.
      // Keep the memory-based fallback as a slower second recovery path for those historical cases.
      if (Date.now() - lastUnansweredScanAt >= 60_000) {
        lastUnansweredScanAt = Date.now();
        const candidates = [...new Set(candidateChatIds(await sessionStore.keysWithPrefix("session-").catch(() => [] as string[])))].filter((id) => !isGroupJid(id));
        const owed = candidates.length
          ? await callServiceApi<{ chats: Array<{ jid: string; at: string; text: string }> }>(apiUrl, apiToken, "/api/whatsapp/unanswered", { jids: candidates.slice(0, 5_000) }, 60_000).catch(() => null)
          : null;
        for (const chat of owed?.chats ?? []) {
          if (caughtUp.has(`${chat.jid}@${chat.at}`) || pendingJids.has(chat.jid) || activeInboxWork.hasForChat(chat.jid)
            || await dmInbox.hasPendingForChat(chat.jid) || directWorkQueue.has(chat.jid)) continue;
          const id = `catchup-${Date.now()}-${count}`;
          const recovered = {
            key: { remoteJid: chat.jid, id, fromMe: false },
            message: { conversation: chat.text || "[Your earlier reply to their last message(s) above never got sent. Answer what they last asked now.]" },
            messageTimestamp: Math.floor(Date.parse(chat.at) / 1_000),
          } as WAMessage;
          const inboxItem = await dmInbox.save(chat.jid, id, recovered, Date.parse(chat.at)).catch(() => null);
          if (!inboxItem) continue;
          // A real DM could have arrived while the older memory lookup was running. Keep the real
          // stored message and discard this synthetic fallback if that happened.
          if (await dmInbox.hasPendingForChat(chat.jid, id)) {
            await dmInbox.complete(inboxItem.key).catch(() => undefined);
            continue;
          }
          caughtUp.add(`${chat.jid}@${chat.at}`);
          setTimeout(() => caughtUp.delete(`${chat.jid}@${chat.at}`), 10 * 60_000);
          if (queueDepth < MAX_QUEUED_MESSAGES && directWorkQueue.pending < MAX_QUEUED_MESSAGES
            && perPerson.take(chat.jid) && overall.take("all")
            && queueDirectMessage(socket, chat.jid, recovered, undefined, inboxItem.key)) count += 1;
        }
      }
      if (count) console.info(`Recovered ${count} unfinished WhatsApp DM message(s).`);
    } catch (error) {
      console.warn(`The unfinished WhatsApp DM scan failed: ${error instanceof Error ? error.message.slice(0, 160) : "unknown error"}`);
    } finally {
      recoveryBusy = false;
    }
  };
  let unattendedRecoveryBusy = false;
  const scanUnattendedDms = async (socket: WASocket): Promise<void> => {
    if (!sessionStore || !dmInbox || !dmActivity || unattendedRecoveryBusy) return;
    unattendedRecoveryBusy = true;
    try {
      const [chats, pending] = await Promise.all([dmActivity.listActive(), dmInbox.listPending()]);
      const pendingMessageKeys = new Set(pending.map((entry) => dmActivityMessageKey(entry.jid, entry.id)));
      const recovery = planUnattendedDmRecovery(chats, pendingMessageKeys);
      let recovered = 0;
      for (const task of recovery) {
        if (queueDepth >= MAX_QUEUED_MESSAGES || directWorkQueue.pending >= MAX_QUEUED_MESSAGES) break;
        if (chatWork.get(task.jid)) continue;
        if (!perPerson.take(task.jid) || !overall.take("all")) continue;
        const inbox = await dmInbox.save(task.jid, task.id, task.message, task.receivedAt).catch(() => null);
        if (!inbox || activeInboxWork.has(inbox.key)) continue;
        if (queueDirectMessage(socket, task.jid, task.message, undefined, inbox.key)) {
          pendingMessageKeys.add(dmActivityMessageKey(task.jid, task.id));
          recovered += 1;
        }
      }
      if (chats.length) {
        const messagesRead = chats.reduce((sum, chat) => sum + chat.messages.length, 0);
        console.info(`Unattended DM sweep checked ${chats.length} active private chat(s), read ${messagesRead} recent message(s), and recovered ${recovered} unanswered message(s).`);
      }
    } catch (error) {
      console.warn(`The unattended WhatsApp DM sweep failed: ${error instanceof Error ? error.message.slice(0, 160) : "unknown error"}`);
    } finally {
      unattendedRecoveryBusy = false;
    }
  };
  const limitNoticeSent = new RateLimiter([{ max: 1, windowMs: 60 * 60_000 }]);
  // Messages the bot sent, kept so WhatsApp can ask for a re-send when a phone couldn't decrypt one.
  // Without this, people see "Waiting for this message" forever and think the bot never answered.
  const sentMessages = new Map<string, NonNullable<WAMessage["message"]>>();
  const rememberSent = (sent: WAMessage | undefined) => {
    if (!sent?.key.id || !sent.message) return;
    sentMessages.set(sent.key.id, sent.message);
    if (sentMessages.size > 2_000) sentMessages.delete(sentMessages.keys().next().value as string);
  };
  // Shared across reconnects so WhatsApp's decrypt-retry counters survive the ~50 min reconnects.
  const retryCounts = new Map<string, { value: unknown; until: number }>();
  const msgRetryCounterCache = {
    get: <T>(key: string) => { const hit = retryCounts.get(key); if (!hit || hit.until < Date.now()) { retryCounts.delete(key); return undefined; } return hit.value as T; },
    set: <T>(key: string, value: T) => { retryCounts.set(key, { value, until: Date.now() + 60 * 60_000 }); if (retryCounts.size > 5_000) retryCounts.delete(retryCounts.keys().next().value as string); },
    del: (key: string) => { retryCounts.delete(key); },
    flushAll: () => { retryCounts.clear(); },
  };
  const scanIntervalMs = Math.max(5_000, Number(process.env.WHATSAPP_SCAN_INTERVAL_MS) || DEFAULT_SCAN_INTERVAL_MS);
  const printQrToLogs = process.env.WHATSAPP_QR_IN_LOGS === "true" || Boolean(process.env.RENDER);
  // On Render the filesystem is wiped on every restart, so the session and group list live in Supabase.
  const useSupabaseSession = process.env.WHATSAPP_SESSION_STORE?.trim() === "supabase";
  let sessionStore: SessionKeyValueStore | undefined;
  if (useSupabaseSession) {
    const client = createSessionStoreClient();
    if (!client) throw new Error("WHATSAPP_SESSION_STORE=supabase needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY.");
    sessionStore = new SessionKeyValueStore(client, process.env.WHATSAPP_SESSION_ID?.trim() || "default");
    console.log("WhatsApp session is stored in Supabase.");
  }
  if (sessionStore) {
    dmInbox = new DurableDmInbox<WAMessage>(sessionStore);
    dmActivity = new DmActivityLedger<WAMessage>(sessionStore);
  }
  // Ava's own address book: who talks to her, whose number she saved, who has seen her Status.
  const contactBook = new ContactBook(sessionStore);
  const groups = new MonitoredGroupStore(sessionStore
    ? { load: () => sessionStore!.read("monitored-groups"), save: (list) => sessionStore!.writeMany([["monitored-groups", list]]) }
    : fileGroupPersistence(resolve(authDirectory, "monitored-groups.json")));
  await groups.load();
  const linkVerdicts = new LinkVerdictCache<LinkVerdict>(LINK_VERDICT_TTL_MS);
  // Links already handled in a chat (auto-checked, warned about, or checked when someone asked), so
  // the same link isn't checked or warned about twice in one conversation.
  const handledLinks = new Map<string, number>();
  // Other bots in groups: asked once, told once, then left alone (see bot-peers.ts).
  const botPeers = new BotPeers();
  const peerLoaded = new Set<string>();
  const lastAvaGroupSendAt = new Map<string, number>();
  const linkHandled = (chat: string, url: string, withinMs: number) => (handledLinks.get(`${chat}|${normalizeLinkKey(url)}`) ?? 0) > Date.now() - withinMs;
  const markLinkHandled = (chat: string, url: string) => {
    handledLinks.set(`${chat}|${normalizeLinkKey(url)}`, Date.now());
    if (handledLinks.size > 5_000) handledLinks.delete(handledLinks.keys().next().value as string);
  };
  const status: WhatsAppBotStatus = {
    state: "starting", scanIntervalSeconds: Math.round(scanIntervalMs / 1_000), pendingMessages: 0, lastScanAt: null, connectedSince: null,
  };
  const reportStatus = (change: Partial<WhatsAppBotStatus> = {}) => {
    Object.assign(status, change);
    options.onStatus?.({ ...status });
  };
  reportStatus();
  const updateQrPage = (html: string) => {
    qrPageWriteTail = qrPageWriteTail
      .then(() => writePrivateHtml(qrPagePath, html))
      .catch(() => console.warn("The local WhatsApp QR page could not be updated."));
  };

  const sendText = (socket: WASocket, jid: string, text: string, quoted?: WAMessage, mentions?: string[]): Promise<void> => {
    return paced(jid, async () => {
      const sent = await socket.sendMessage(jid, mentions?.length ? { text, mentions } : { text }, quoted ? { quoted } : undefined);
      rememberSent(sent);
      if (sent?.key.id && !isGroupJid(jid)) {
        void dmActivity?.recordOutbound(jid, sent.key.id, quoted?.key.id ?? undefined)
          .catch(() => console.warn("A private WhatsApp reply could not be added to the recovery ledger."));
      }
    });
  };

  /**
   * The first message to someone Ava has never chatted with. WhatsApp has to set up encryption with
   * each of their devices first, and that step has been failing with "bad-request" for new people.
   * On that failure she works out which device WhatsApp refuses (logged masked, so it can be fixed
   * for good) and tries again on the person's other WhatsApp id (their LID, or their number).
   * Returns the id the message went to.
   */
  const sendFirstMessage = async (socket: WASocket, to: string, text: string, otherId?: string): Promise<string> => {
    try {
      await sendText(socket, to, text);
      return to;
    } catch (error) {
      const reason = describeWaError(error);
      if (!/bad-request/i.test(reason)) throw error;
      await diagnoseSessionFailure(socket, to).catch(() => undefined);
      const alternative = otherId && otherId !== to ? otherId
        : to.endsWith("@s.whatsapp.net") ? await socket.onWhatsApp(to).then((found) => {
          const lid = found?.[0]?.lid;
          return typeof lid === "string" && lid ? jidNormalizedUser(lid.includes("@") ? lid : `${lid}@lid`) : undefined;
        }).catch(() => undefined) : undefined;
      if (!alternative) throw error;
      try {
        await sendText(socket, alternative, text);
        console.info(`A first message went through on the person's ${alternative.endsWith("@lid") ? "LID" : "phone-number"} id after the ${to.endsWith("@lid") ? "LID" : "phone-number"} id failed.`);
        return alternative;
      } catch (retryError) {
        console.warn(`The retry on the person's other id failed too: ${describeWaError(retryError)}`);
        throw error;
      }
    }
  };
  /** Sets up encryption one device at a time to find which device WhatsApp refuses (masked log). */
  const diagnoseSessionFailure = async (socket: WASocket, to: string): Promise<void> => {
    const me = socket.user?.id;
    if (!me) return;
    const meUser = jidNormalizedUser(me).split("@")[0];
    const isLid = to.endsWith("@lid");
    const devices = await socket.getUSyncDevices([me, to], false, true);
    const all = [{ user: to.split("@")[0]!, device: 0 }, { user: meUser!, device: 0 }, ...devices];
    const seen = new Set<string>();
    const results: string[] = [];
    for (const { user, device } of all) {
      const mine = user === meUser;
      const jid = jidEncode(mine && isLid ? (socket.user?.lid?.split(":")[0]?.split("@")[0] ?? user) : user, isLid ? "lid" : "s.whatsapp.net", device);
      if (seen.has(jid)) continue;
      seen.add(jid);
      const ok = await socket.assertSessions([jid], false).then(() => true).catch(() => false);
      results.push(`${mine ? "Ava" : "them"}:${device ?? 0}${ok ? "" : "✗"}`);
    }
    console.warn(`First-message encryption setup on a ${isLid ? "LID" : "phone-number"} id, per device (✗ = refused): ${results.join(" ")}`);
  };

  /** Sends a photo or file back, through the same paced outbound queue as text. */
  const sendMedia = (socket: WASocket, jid: string, content: AnyMessageContent, quoted?: WAMessage): Promise<WAMessage | undefined> => {
    return paced(jid, async () => {
      const sent = await socket.sendMessage(jid, content, quoted ? { quoted } : undefined);
      rememberSent(sent);
      if (sent?.key.id && !isGroupJid(jid)) {
        void dmActivity?.recordOutbound(jid, sent.key.id, quoted?.key.id ?? undefined)
          .catch(() => console.warn("A private WhatsApp reply could not be added to the recovery ledger."));
      }
      return sent;
    });
  };
  // The latest photo or file each person sent privately, so "save that" a moment later works.
  type RecentMedia = NonNullable<ReturnType<typeof findMediaMessage>> & { message: WAMessage; at: number; sourceSender?: string; seen?: { base64: string; mimeType: "image/jpeg" | "image/png" | "image/webp" } };
  type PendingDocument = { media: RecentMedia; source: WAMessage; sender?: string };
  const recentMedia = new Map<string, RecentMedia>();
  const pendingDocumentChoices = new PendingDocumentChoices<PendingDocument>();
  const activeDocumentReads = new ActiveDocumentReads();
  const recentlySavedMedia = new Map<string, { label: string; at: number }>();
  const RECENT_MEDIA_MS = 30 * 60_000;
  const MAX_SAVE_BYTES = 15 * 1024 * 1024;
  const fileDeliveries = new RecentFileDeliveryTracker<WAMessage>();
  const fileSaveTasks = new FileSaveTracker();
  const pendingChatTasks = new ChatTaskRegistry();
  const scheduledWelcomes = new Map<string, Set<AbortController>>();
  const activeFileWork = new Map<string, number>();
  const recentStickerIds = new Map<string, string[]>();

  // Loop breaker: two bots (or one very chatty person) can keep a group thread going forever.
  // A lively conversation can pass four turns quickly; only 12 replies to one person in 3m
  // is treated as a likely loop. Separate people and groups keep separate histories.
  const groupReplyLoop = createGroupLoopGuard(12, 3 * 60_000);

  const groupNames = new Map<string, string>();
  const groupName = async (socket: WASocket, jid: string): Promise<string> => {
    const known = groupNames.get(jid);
    if (known) return known;
    const subject = (await socket.groupMetadata(jid).catch(() => undefined))?.subject?.trim() || "a WhatsApp group";
    groupNames.set(jid, subject);
    return subject;
  };
  /** Copies a person's own exchange with the bot in a group into their private memory, for DM follow-ups. */
  const noteForPerson = (socket: WASocket, groupJid: string, message: WAMessage, note: string): Promise<void> => {
    const ids = personIds(message.key as Parameters<typeof personIds>[0], message.participant);
    if (ids.length === 0) return Promise.resolve();
    const task = groupName(socket, groupJid)
      .then((group) => callServiceApi(apiUrl, apiToken, "/api/whatsapp/person-note", { personId: ids[0], aliases: ids.slice(1), group, note }))
      .then(() => undefined)
      .catch(() => { console.warn("A group note could not be saved for DM follow-ups."); });
    pendingChatTasks.track(ids, task);
    return task;
  };

  const processGroupMessage = async (socket: WASocket, jid: string, message: WAMessage): Promise<void> => {
    const parsed = parseWhatsAppMessageContent(message.message);
    const command = parseGroupCommand(parsed.text);
    if (command) {
      const sender = message.key.participant;
      const metadata = await socket.groupMetadata(jid).catch(() => undefined);
      if (command === "status") {
        await sendText(socket, jid, groups.has(jid) ? "Is It Real? link checks are ON for this group." : "Is It Real? link checks are OFF for this group. A group admin can send \"!isitreal on\".");
        return;
      }
      if (!sender || !metadata || !isAdminParticipant(metadata.participants, sender)) {
        await sendText(socket, jid, GROUP_ADMIN_ONLY_NOTICE);
        return;
      }
      await groups.set(jid, command === "on");
      await sendText(socket, jid, command === "on" ? GROUP_ACTIVATION_NOTICE : GROUP_DEACTIVATION_NOTICE);
      console.info(`Group link checks turned ${command} by an admin.`);
      return;
    }
    if (!groups.has(jid) || !parsed.text) return;
    // Context first: not Ava's own site, and not a link this conversation already dealt with.
    const urls = collectHttpUrls(parsed.text).filter((url) => !isOwnSiteUrl(url) && !linkHandled(jid, url, 24 * 60 * 60_000));
    if (urls.length === 0) return;
    const requested = linkWasRequested(groupRecent.get(jid) ?? []);
    const linkSender = message.key.participant || message.participant;
    if (linkSender && botPeers.get(`${jid}|${bareUserId(linkSender)}`).verdict === "bot") return;

    const verdicts: LinkVerdict[] = [];
    const unchecked = urls.filter((url) => {
      const cached = linkVerdicts.get(url);
      if (cached) verdicts.push(cached);
      return !cached;
    });
    if (unchecked.length > 0) {
      try {
        const result = await runInvestigation(apiUrl, apiToken, unchecked.join("\n"), () => undefined);
        for (const link of result.links) {
          linkVerdicts.set(link.url, link);
          verdicts.push(link);
        }
      } catch {
        console.warn("A group link check could not be completed; no warning was posted.");
        return;
      }
    }
    for (const url of urls) markLinkHandled(jid, url);
    const sender = message.key.participant || message.participant || undefined;
    // A link someone asked for gets a warning only if it is actually malicious.
    const warning = formatGroupLinkWarning(requested ? verdicts.filter((link) => link.risk === "malicious") : verdicts, sender ? mentionTag(sender) : "");
    if (!warning) {
      console.info("Checked a group link; no warning signs, nothing posted.");
      return;
    }
    await sendText(socket, jid, warning, message, sender ? [sender] : undefined);
    await noteForPerson(socket, jid, message, `They shared ${verdicts.filter((link) => link.risk === "malicious" || link.risk === "suspicious").map((link) => link.url).join(", ")} and you warned the group it looks risky: ${verdicts.map((link) => link.summary).join(" ").slice(0, 600)}`);
    console.info("Posted a group link warning.");
  };

  const scanQueue = new IntervalScanQueue<{ socket: WASocket; message: WAMessage }>(scanIntervalMs, MAX_PENDING_SCAN_ITEMS, async (batch) => {
    console.info(`Scanning ${batch.length} new WhatsApp message(s).`);
    reportStatus({ lastScanAt: new Date().toISOString(), pendingMessages: 0 });
    for (const { socket, message } of batch) {
      const jid = message.key.remoteJid!;
      try {
        if (isGroupJid(jid)) await processGroupMessage(socket, jid, message);
        else queueDirectMessage(socket, jid, message);
      } catch {
        console.warn("A WhatsApp message could not be processed.");
      }
    }
  });

  const admitDirectMessage = (socket: WASocket, jid: string, message: WAMessage, enqueueNow: boolean): void => {
    const id = message.key.id;
    const admission = (admissionTails.get(jid) ?? Promise.resolve()).then(async () => {
      const receivedAt = Date.now() - ageMs(message);
      if (dmInbox?.isForgottenMessage(jid, receivedAt) || dmActivity?.isForgottenMessage(jid, receivedAt)) return;
      let inboxKey: string | undefined;
      if (dmInbox && id && !id.startsWith("catchup-")) {
        try {
          const stored = { ...message, messageTimestamp: Number(message.messageTimestamp) || Math.floor(Date.now() / 1_000) } as WAMessage;
          await dmActivity?.recordInbound(jid, id, stored, receivedAt).catch(() => {
            console.warn("A private WhatsApp message could not be added to the recovery ledger.");
          });
          const saved = await dmInbox.save(jid, id, stored, receivedAt);
          if (!saved) return;
          inboxKey = saved.key;
        } catch (error) {
          console.warn(`WhatsApp DM could not be durably stored; processing it in memory: ${error instanceof Error ? error.message.slice(0, 140) : "unknown error"}`);
        }
      } else if (dmActivity && id && !id.startsWith("catchup-")) {
        await dmActivity.recordInbound(jid, id, message, receivedAt).catch(() => {
          console.warn("A private WhatsApp message could not be added to the recovery ledger.");
        });
      }
      if (enqueueNow && !queueDirectMessage(socket, jid, message, undefined, inboxKey) && inboxKey) {
        console.warn("WhatsApp DM is safely stored for the next recovery scan because the work queue is full.");
      }
    });
    const tail = admission.catch((error: unknown) => {
      console.warn(`WhatsApp DM could not be durably admitted: ${error instanceof Error ? error.message.slice(0, 160) : "unknown error"}`);
    }).finally(() => {
      if (admissionTails.get(jid) === tail) admissionTails.delete(jid);
    });
    admissionTails.set(jid, tail);
  };

  const enqueueMessage = (socket: WASocket, message: WAMessage, offline = false): void => {
    const jid = message.key.remoteJid;
    if (!jid || message.key.fromMe || jid.endsWith("@broadcast") || jid.endsWith("@newsletter")) return;
    const messageId = message.key.id;
    if (messageId && seenMessageIds.has(messageId)) return;
    if (messageId) {
      seenMessageIds.add(messageId);
      if (seenMessageIds.size > 5_000) seenMessageIds.delete(seenMessageIds.values().next().value as string);
    }
    if (isGroupJid(jid) ? !perGroup.take(jid) : !perPerson.take(jid) || !overall.take("all")) {
      console.warn(isGroupJid(jid) ? "Skipped a group message: the group is over its message limit." : "Skipped a message: over the message limit.");
      if (!isGroupJid(jid)) {
        if (hasUserContent(message.message)) {
          if (dmInbox) admitDirectMessage(socket, jid, message, false);
          else void queueDirectMessage(socket, jid, message);
        }
        if (limitNoticeSent.take(jid)) {
          void sendText(socket, jid, "You've sent me a lot of messages in a short time, so I'm slowing this chat down a little 🙏 I'll reply as soon as I can.").catch(() => undefined);
        }
      }
      return;
    }
    // DMs are answered the moment they arrive; group messages are batched on the scan interval.
    if (!isGroupJid(jid)) {
      // Reactions, edits, deletes and receipts aren't new messages: they must not cancel a reply.
      if (!hasUserContent(message.message)) return;
      contactBook.noteDm(personIds(message.key as Parameters<typeof personIds>[0]), message.pushName ?? undefined, Date.now() - ageMs(message));
      dmInboundAt.set(jid, Date.now());
      admitDirectMessage(socket, jid, message, true);
      return;
    }
    // In groups, an @mention of the bot (or a reply to one of its messages) is a direct question: answer now.
    const botIds = [socket.user?.id ?? "", socket.user?.lid ?? ""];
    const context = getMessageContext(message.message);
    // Some group messages carry the author outside the key; fall back so a mention is never dropped.
    const sender = message.key.participant || message.participant || undefined;
    // Untagged messages meant for her, found with plain text rules (no model, no tokens):
    // her name in any common spelling, or a follow-up from someone she just answered.
    const ownText = parseWhatsAppMessageContent(message.message).text;
    const senderUser = sender ? bareUserId(sender) : "";
    if (sender && !offline) {
      const name = displayNameForModel(message.pushName) || "Someone";
      void loadMembers(jid);
      const members = groupMembers.get(jid) ?? new Map<string, { name: string; jid: string; at?: number }>();
      if (message.pushName) { members.set(senderUser, { name, jid: jidNormalizedUser(sender), at: Date.now() }); membersDirty.add(jid); }
      if (members.size > 300) members.delete(members.keys().next().value as string);
      groupMembers.set(jid, members);
      if (groupMembers.size > 2_000) groupMembers.delete(groupMembers.keys().next().value as string);
      const media = findMediaMessage(message.message);
      const shown = ownText ? ownText.slice(0, 240) : media ? `[sent a ${media.kind}]` : "";
      if (shown) {
        const quotedInfo = describeQuoted(jid, context, botIds);
        const thread = [...(groupRecent.get(jid) ?? []), { user: senderUser, name, text: shown, at: Date.now(), id: message.key.id ?? undefined, participant: sender, replyTo: quotedInfo?.desc.replace(/^your /, "your (Ava's) ") }].slice(-14);
        groupRecent.set(jid, thread);
        if (groupRecent.size > 2_000) groupRecent.delete(groupRecent.keys().next().value as string);
      }
      // Their latest photo or file here, so "Ava keep that" can save it (for them, privately).
      if (media && !media.voiceNote) {
        recentMedia.set(`${jid}|${senderUser}`, { ...media, message, at: Date.now(), sourceSender: sender });
        if (recentMedia.size > 500) recentMedia.delete(recentMedia.keys().next().value as string);
      }
    }
    const namesHere = groupAvaNames.get(jid) ?? new Set<string>();
    const memberName = avaLikeFirstName(message.pushName);
    if (memberName && !namesHere.has(memberName)) { namesHere.add(memberName); groupAvaNames.set(jid, namesHere); if (groupAvaNames.size > 2_000) groupAvaNames.delete(groupAvaNames.keys().next().value as string); }
    const followKey = sender ? `${jid}|${sender.split("@")[0]!.split(":")[0]}` : "";
    const tagsSomeoneElse = context.mentionedJids.some((mentioned) => !botIds.filter(Boolean).some((id) => mentioned.split("@")[0]!.split(":")[0] === id.split("@")[0]!.split(":")[0]));
    // Mid-conversation with her: their next messages go to her (with the thread) without her name,
    // and she decides if each one is for her. Outside the window nothing reaches the model.
    const followingUp = Boolean(followKey && isGroupFollowUp({
      windowOpen: (groupFollowUps.get(followKey) ?? 0) > Date.now(),
      hasContent: Boolean(ownText?.trim() || parseWhatsAppMessageContent(message.message).isImage || findStickerMessage(message.message)),
      quotedMessage: Boolean(context.quotedMessage),
      repliedToBot: Boolean(context.quotedMessage && isBotAddressedQuote(context, botIds)),
      text: ownText,
    }));
    // A mistyped name ("Eav", "avs") gets a quick check, not a full reply: no model, no tokens.
    if (followKey && !tagsSomeoneElse && !offline && namesHere.size === 0 && !mentionsAvaByName(ownText, namesHere) && !isBotAddressed(context, botIds) && mistypesAvaName(ownText)
      && (typoAskedAt.get(followKey) ?? 0) < Date.now() - 30 * 60_000 && (typoAskedAt.get(jid) ?? 0) < Date.now() - 5 * 60_000) {
      typoAskedAt.set(followKey, Date.now());
      typoAskedAt.set(jid, Date.now());
      if (typoAskedAt.size > 5_000) typoAskedAt.delete(typoAskedAt.keys().next().value as string);
      groupFollowUps.set(followKey, Date.now() + GROUP_FOLLOW_UP_MS);
      void socket.sendMessage(jid, { text: "Were you talking to me? 👀" }, { quoted: message }).then(rememberSent, () => undefined);
      return;
    }
    // Who the message is for: a swipe-reply to another member is said to them, even with "you" in it.
    const atAva = isBotAddressed(context, botIds);
    const namesAva = mentionsAvaByName(ownText, namesHere);
    const aimedAt = atAva ? null : describeQuoted(jid, context, botIds);
    const betweenOthers = Boolean(aimedAt && !aimedAt.toAva && context.quotedAuthor && sender && bareUserId(context.quotedAuthor) !== senderUser);
    // Joining other people's back-and-forth is kept rare; past that, it never reaches the model.
    if (betweenOthers && !namesAva && followingUp && Date.now() - (lastChimeAt.get(jid) ?? 0) < CHIME_EVERY_MS) {
      console.info("Not replying in a group: a reply between other people.");
      return;
    }
    if (isBotAddressed(context, botIds) || mentionsAvaByName(ownText, namesHere) || followingUp) {
      // Calling her opens the window; a follow-up she ignores doesn't keep it open (only her replies do).
      if (followKey && !(followingUp && !isBotAddressed(context, botIds) && !mentionsAvaByName(ownText, namesHere))) {
        groupFollowUps.set(followKey, Date.now() + GROUP_FOLLOW_UP_MS);
        if (groupFollowUps.size > 5_000) groupFollowUps.delete(groupFollowUps.keys().next().value as string);
      }
      const own = parseWhatsAppMessageContent(message.message).text ?? "";
      const quoted = context.quotedMessage ? parseWhatsAppMessageContent(context.quotedMessage).text : null;
      const asked = stripBotMentions(own, botIds);
      const ownIsImage = parseWhatsAppMessageContent(message.message).isImage;
      // A voice note can't carry an @mention, so in groups it is checked when someone quotes it and tags the bot.
      const quotedAudioInfo = context.quotedMessage ? findAudioMessage(context.quotedMessage) : null;
      const quotedAudio = quotedAudioInfo?.voiceNote ? { key: { ...message.key, id: undefined }, message: context.quotedMessage } as WAMessage : undefined;
      const quotedIsImage = Boolean(context.quotedMessage && parseWhatsAppMessageContent(context.quotedMessage).isImage);
      const ownDocumentInfo = findMediaMessage(message.message);
      const quotedDocumentInfo = context.quotedMessage ? findMediaMessage(context.quotedMessage) : null;
      const quotedDocument = quotedDocumentInfo?.kind === "document" ? {
        key: { ...message.key, id: context.quotedId ?? undefined, participant: context.quotedAuthor },
        message: context.quotedMessage,
      } as WAMessage : undefined;
      const document = ownDocumentInfo?.kind === "document" ? message : quotedDocument;
      const documentSender = ownDocumentInfo?.kind === "document" ? sender : quotedDocument ? context.quotedAuthor : undefined;
      // People they tag read as names, so "this is who I meant @Tunde" makes sense to her.
      const members = groupMembers.get(jid);
      const tagged = context.mentionedJids
        .filter((mentioned) => !botIds.filter(Boolean).some((id) => bareUserId(mentioned) === bareUserId(id)))
        .map((mentioned) => ({ name: members?.get(bareUserId(mentioned))?.name || contactBook.find(jidNormalizedUser(mentioned))?.name || contactBook.find(jidNormalizedUser(mentioned))?.savedName || UNNAMED_TAG, jid: jidNormalizedUser(mentioned), tag: `@${bareUserId(mentioned)}` }));
      let said = asked;
      for (const person of tagged) said = said.split(person.tag).join(`@${person.name}`);
      const taggedNote = tagged.length ? `\n[They tagged: ${tagged.map((person) => person.name).join(", ")} (in this group)]` : "";
      const windowNote = betweenOthers
        ? `[Aimed at ${aimedAt!.name}, not you: ${(message.pushName ?? "they").split(/\s+/)[0]} swiped to reply to ${aimedAt!.desc}, so any "you" in it means ${aimedAt!.name}${namesAva ? ", and they're talking ABOUT you to them" : ""}. This isn't your conversation: ACTION ignore, unless you have something genuinely funny or useful to add as a bystander.]\n`
        : followingUp && !atAva && !namesAva
          ? "[You're mid-conversation with them in this group and they didn't tag you this time. If this isn't meant for you or about your chat, ignore it.]\n" : "";
      const body = quoted && atAva && !isBotAddressedQuote(context, botIds)
        ? `${said || "Is this real?"}\n\nThe message they are asking about:\n"${quoted.slice(0, 3_000)}"`
        : quoted && aimedAt && !aimedAt.toAva
          ? `${said}\n\n[The message they swiped to reply to, from ${aimedAt.name}: "${quoted.slice(0, 1_500)}"]`
        : said || (ownIsImage || quotedIsImage ? "" : quotedAudio ? "Is this real?" : "Hi");
      // The note sits right by the message it describes, after the thread.
      const text = `${recentThread(jid, message.key.id)}${windowNote}${body}${taggedNote}`.slice(0, 6_000);
      // Swiping to reply on a photo with "keep this" saves that photo, whoever sent it.
      const quotedMedia = context.quotedMessage ? findMediaMessage(context.quotedMessage) : null;
      if (quotedMedia && !quotedMedia.voiceNote && senderUser) recentMedia.set(`${jid}|${senderUser}`, { ...quotedMedia, message: { key: { ...message.key, id: context.quotedId ?? undefined, participant: context.quotedAuthor }, message: context.quotedMessage } as WAMessage, at: Date.now(), sourceSender: context.quotedAuthor });
      const image = ownIsImage ? message
        : quotedIsImage ? { key: { ...message.key, id: undefined }, message: context.quotedMessage } as WAMessage
        : undefined;
      // Spoken to directly (tag, reply to her, her name): she never goes silent, at worst she reacts.
      // (Talking about her to someone else isn't talking to her.)
      const addressed = atAva || (namesAva && !betweenOthers);
      // Talking to her directly counts toward "vibing": after a few, she saves their number and says hi in DM.
      // (Counted after the bot check below: only people get saved and a hello in DM.)
      // Another bot? Ask once (the model, in her words), tell it once, then leave it be.
      if (followKey && !peerLoaded.has(followKey) && sessionStore) {
        peerLoaded.add(followKey);
        // Loaded in the background (this path isn't async); it applies from their next message.
        void sessionStore.read(`peer-${followKey}`).then((saved) => botPeers.restore(followKey, saved as never)).catch(() => undefined);
      }
      const sinceAva = lastAvaGroupSendAt.get(jid);
      const peer = followKey ? botPeers.decide(followKey, { name: message.pushName ?? undefined, text: own, msSinceAva: sinceAva ? Date.now() - sinceAva : undefined, addressedDirectly: addressed }) : { kind: "normal" as const };
      if (followKey && sessionStore) {
        const snapshot = botPeers.snapshot(followKey);
        if (snapshot) void sessionStore.writeMany([[`peer-${followKey}`, snapshot]]).catch(() => undefined);
      }
      if (peer.kind === "silent") {
        console.info(`Not replying in a group: ${peer.why}.`);
        return;
      }
      const peerNote = peer.kind === "normal" ? "" : `${peer.note}\n`;
      if (addressed && sender && !offline && peer.kind === "normal" && !botPeers.get(followKey).reasons.length) {
        contactBook.noteGroupTalk(personIds(message.key as Parameters<typeof personIds>[0], sender), message.pushName ?? undefined, jid);
      }
      // Sticker review runs inside the ordered chat lane; a slow review cannot let a later reply pass it.
      const groupSticker = Boolean(findStickerMessage(message.message) && !own.trim());
      const finalText = groupSticker ? `${peerNote}${recentThread(jid, message.key.id)}${windowNote}[They sent a sticker: a sticker]` : `${peerNote}${text}`;
      const dispatch = () => void queueDirectMessage(socket, jid, message, { sender, senderAliases: personIds(message.key as Parameters<typeof personIds>[0], sender), name: displayNameForModel(message.pushName), text: finalText, fileRequestText: said, image, document, documentSender, audio: quotedAudio, tagged: tagged.map(({ name, jid: taggedJid }) => ({ name, jid: taggedJid })), addressed: addressed && peer.kind !== "explicit" && peer.kind !== "tell", sticker: groupSticker, aimedElsewhere: betweenOthers });
      if (!groupSticker) { lastGroupTextAt.set(followKey, Date.now()); if (lastGroupTextAt.size > 5_000) lastGroupTextAt.delete(lastGroupTextAt.keys().next().value as string); dispatch(); return; }
      // A sticker sent with a message ("Ava how far" + 😂) gets one answer, not two: wait a moment,
      // and if they also typed something, just react to the sticker.
      const stickerAt = Date.now();
      setTimeout(() => {
        if ((lastGroupTextAt.get(followKey) ?? 0) >= stickerAt - 8_000) {
          void socket.sendMessage(jid, { react: { text: "😂", key: message.key } }).catch(() => undefined);
          return;
        }
        dispatch();
      }, 3_000);
      return;
    }
    // Stickers in groups grow Ava's library (reviewed first); they never get a reply on their own.
    if (!offline && findStickerMessage(message.message)) { void learnSticker(socket, message).catch(() => undefined); return; }
    // Old group chatter from while she was offline isn't worth scanning now.
    if (offline) return;
    if (!scanQueue.push({ socket, message })) console.warn("WhatsApp scan queue is full; a message was skipped.");
    reportStatus({ pendingMessages: scanQueue.size });
  };

  /**
   * Downloads a WhatsApp picture and looks at it: what it shows and the text in it. The picture itself
   * also goes to the chat model, so the bot can answer "what's in it?" or "is it AI?" from what it sees.
   */
  const lookAtImage = async (socket: WASocket, imageMessage: WAMessage, caption: string, quoted: boolean): Promise<{ message: string; description: string; base64: string; mimeType: "image/jpeg" | "image/png" | "image/webp" }> => {
    const bytes = await downloadMediaMessage(imageMessage, "buffer", {}, {
      logger: pino({ level: "silent" }),
      reuploadRequest: socket.updateMediaMessage,
    });
    if (bytes.byteLength > 4 * 1024 * 1024) throw new Error("Picture too large.");
    const base64 = bytes.toString("base64");
    const result = await callServiceApi<{ message: string; description: string }>(apiUrl, apiToken, "/api/whatsapp/look", { imageBase64: base64, caption, quoted }, 60_000);
    const mimeType = bytes[0] === 0x89 ? "image/png" as const : bytes[0] === 0x52 ? "image/webp" as const : "image/jpeg" as const;
    return { message: result.message, description: result.description, base64, mimeType };
  };

  /** Downloads a WhatsApp voice note and returns what was said ("" if nothing). */
  const transcribeVoiceNote = async (socket: WASocket, audioMessage: WAMessage): Promise<string> => {
    const info = findAudioMessage(audioMessage.message);
    if (info && info.seconds > 600) throw new Error("too long");
    const bytes = await downloadMediaMessage(audioMessage, "buffer", {}, {
      logger: pino({ level: "silent" }),
      reuploadRequest: socket.updateMediaMessage,
    });
    if (bytes.byteLength > 16 * 1024 * 1024) throw new Error("too long");
    const result = await callServiceApi<{ text: string }>(apiUrl, apiToken, "/api/whatsapp/voice", {
      audioBase64: bytes.toString("base64"),
      mimeType: (info?.mimeType ?? "audio/ogg").slice(0, 80),
    }, 75_000);
    return result.text ?? "";
  };

  /** Keeps the person's latest photo or file in private storage under the name they gave it. */
  const saveRecentFile = async (socket: WASocket, jid: string, aliases: string[], label: string, say: (text: string) => Promise<void>, tags: string[] = [], mediaKey = jid, selectedMedia?: RecentMedia): Promise<void> => {
    const media = selectedMedia ?? recentMedia.get(mediaKey);
    if (!media || Date.now() - media.at > RECENT_MEDIA_MS) {
      await say("Send me the photo or file first, then tell me to keep it.");
      return;
    }
    const bytes = await downloadMediaMessage(media.message, "buffer", {}, { logger: pino({ level: "silent" }), reuploadRequest: socket.updateMediaMessage }).catch(() => null);
    if (!bytes) { await say("Sorry, I couldn't download that one. Could you send it again?"); return; }
    if (bytes.byteLength > MAX_SAVE_BYTES) { await say("That file is too big for me to keep (15 MB is the limit). Could you send a smaller one?"); return; }
    let saved: { label: string } | null = null;
    try {
      const fileName = media.fileName || label;
      const ticket = await callServiceApi<{
        uploadUrl: string; resourceType: "image" | "video" | "raw"; publicId: string; fields: Record<string, string>;
      }>(apiUrl, apiToken, "/api/whatsapp/files/upload-ticket", {
        chatId: jid, aliases, label: label.slice(0, 120), mimeType: media.mimeType, fileName,
      });
      const uploadUrl = new URL(ticket.uploadUrl);
      if (uploadUrl.protocol !== "https:" || uploadUrl.hostname !== "api.cloudinary.com") throw new Error("The private upload address was invalid.");
      const form = new FormData();
      form.append("file", new Blob([Uint8Array.from(bytes)], { type: media.mimeType }), fileName);
      for (const [key, value] of Object.entries(ticket.fields)) form.append(key, value);
      const uploadResponse = await fetch(uploadUrl, { method: "POST", body: form, signal: AbortSignal.timeout(60_000) });
      const uploadBody = await uploadResponse.json().catch(() => ({})) as Record<string, unknown>;
      if (!uploadResponse.ok || uploadBody.type !== "authenticated" || uploadBody.public_id !== ticket.publicId
        || uploadBody.resource_type !== ticket.resourceType || typeof uploadBody.bytes !== "number") {
        throw new Error("Cloudinary did not confirm the private file upload.");
      }
      saved = await callServiceApi<{ label: string }>(apiUrl, apiToken, "/api/whatsapp/files/save", {
        chatId: jid, aliases, label: label.slice(0, 120), tags, mimeType: media.mimeType, fileName, caption: media.caption,
        upload: {
          publicId: ticket.publicId, resourceType: ticket.resourceType,
          format: typeof uploadBody.format === "string" ? uploadBody.format : "", bytes: uploadBody.bytes,
        },
      }, 120_000);
    } catch (error) {
      console.warn(`A WhatsApp file could not be saved: ${error instanceof Error ? error.message.slice(0, 160) : "unknown error"}`);
    }
    if (!saved) { await say("Sorry, I couldn't save it just now. Try again in a minute?"); return; }
    if (recentMedia.get(mediaKey) === media) recentMedia.delete(mediaKey);
    recentlySavedMedia.set(mediaKey, { label: saved.label, at: Date.now() });
    if (recentlySavedMedia.size > 500) recentlySavedMedia.delete(recentlySavedMedia.keys().next().value as string);
    await say(`Kept it as "${saved.label}". Just ask me for it whenever you need it.`);
    console.info(`Saved a WhatsApp ${media.kind} for someone.`);
  };

  type FoundFiles = { total: number; listing: boolean; files: Array<{ id: string; label: string; kind: string; savedAt: string }> };
  const findFiles = (owner: string, aliases: string[], query: string): Promise<FoundFiles | null> =>
    callServiceApi<FoundFiles>(apiUrl, apiToken, "/api/whatsapp/files/find", { chatId: owner, aliases, query: query.slice(0, 300) }).catch(() => null);

  /** Renames / re-tags ("which => new name | tags") or deletes one of the person's own saved files. */
  const manageSavedFile = async (owner: string, aliases: string[], op: "rename" | "delete", claim: string, say: (text: string) => Promise<void>): Promise<void> => {
    const [which, change = ""] = op === "rename" ? claim.split(/\s*=>\s*/, 2) : [claim];
    const found = await findFiles(owner, aliases, which || "all");
    if (!found) { await say("Sorry, I can't reach your saved files right now. Try again in a minute?"); return; }
    if (found.total === 0) { await say("You don't have any saved files with me yet."); return; }
    const list = (files: FoundFiles["files"]) => files.map((file) => `• ${file.label} (${file.kind}, ${file.savedAt})`).join("\n");
    if (found.files.length !== 1 || found.listing) {
      await say(found.files.length ? `Which one do you mean?\n${list(found.files)}` : `I couldn't find that one. Here's what I've kept for you:\n${list((await findFiles(owner, aliases, "all"))?.files ?? [])}`);
      return;
    }
    const file = found.files[0]!;
    if (op === "delete") {
      const done = await callServiceApi<{ deleted: string }>(apiUrl, apiToken, "/api/whatsapp/files/manage", { op: "delete", chatId: owner, aliases, id: file.id }).catch(() => null);
      await say(done ? `Done, I've deleted "${file.label}".` : "Sorry, I couldn't delete it just now. Try again in a minute?");
      return;
    }
    const [label, tags = ""] = change.split(/\s*\|\s*/, 2);
    if (!label?.trim()) { await say(`What should I call "${file.label}" instead?`); return; }
    const done = await callServiceApi<{ renamed: string }>(apiUrl, apiToken, "/api/whatsapp/files/manage", {
      op: "rename", chatId: owner, aliases, id: file.id, label: label.trim().slice(0, 120), tags: splitTags(tags),
    }).catch(() => null);
    await say(done ? `Renamed it to "${done.renamed}".` : "Sorry, I couldn't rename it just now. Try again in a minute?");
  };

  // Messages to someone's saved contact wait for their "yes" (they see the exact text first).
  type Outbound = { to: string; name: string; text: string; at: number; inGroup?: boolean };
  const pendingOutbound = new Map<string, Outbound[]>();
  // Messaging people who never wrote to Ava is what gets numbers banned: kept rare.
  const outboundPerOwner = new RateLimiter([{ max: 5, windowMs: 24 * 60 * 60_000 }]);
  const outboundOverall = new RateLimiter([{ max: 1, windowMs: 20_000 }, { max: 25, windowMs: 24 * 60 * 60_000 }]);
  const MAX_RECIPIENTS = 5;
  /** "Tunde, Chioma and my mum" → ["Tunde", "Chioma", "my mum"]. */
  const splitRecipients = (who: string): string[] => [...new Set(who.split(/\s*(?:,|;|&|\+|\band\b|\bplus\b)\s*/i).map((name) => name.replace(/^@/, "").trim()).filter(Boolean))];
  /**
   * Drafts a message for one or more people (saved contacts, or in a group someone tagged or named
   * there). Nothing is sent until the person who asked says yes; they see the exact text first.
   */
  const prepareContactMessage = async (jid: string, aliases: string[], claim: string, senderName: string, say: (text: string) => Promise<void>, fromGroup?: { group: string; tagged: Array<{ name: string; jid: string }>; key: string }): Promise<void> => {
    const [who = "", body = ""] = claim.split(/\s*=>\s*/, 2);
    if (!body.trim()) { await say("What would you like me to tell them?"); return; }
    const wanted = splitRecipients(who);
    if (fromGroup) await loadMembers(fromGroup.group);
    if (wanted.length > MAX_RECIPIENTS) { await say(`I can message up to ${MAX_RECIPIENTS} people at a time. Who should I start with?`); return; }
    const from = senderName.trim() ? senderName.trim().slice(0, 40) : fromGroup ? "someone in your group" : "a friend";
    const found: Array<{ name: string; to: string; inGroup?: boolean }> = [];
    const missing: string[] = [];
    const unclear: Array<{ name: string; options: string[] }> = [];
    // Someone tagged in this message counts as the most recent (they're who was meant).
    const members: Array<{ name: string; jid: string; at?: number }> = fromGroup ? [...fromGroup.tagged.map((person) => ({ ...person, at: Date.now() + 1 })), ...(groupMembers.get(fromGroup.group)?.values() ?? [])].filter((member, index, all) => all.findIndex((other) => other.jid === member.jid) === index) : [];
    // In a group, everyone tagged counts even if they weren't named in words.
    const names = fromGroup && fromGroup.tagged.length && (wanted.every((name) => /^(them|him|her|both|all|everyone|these people|this person|the person( (they|i|you) tagged)?)$/i.test(name) || !name)
      // One person tagged and a name that fits nobody here: the tag is who they mean.
      || (fromGroup.tagged.length === 1 && wanted.length === 1 && !members.some((member) => nameMatchScore(wanted[0]!.toLowerCase(), member.name) > 1))) ? fromGroup.tagged.map((person) => person.name) : wanted.length ? wanted : fromGroup?.tagged.map((person) => person.name) ?? [];
    for (const name of names.slice(0, MAX_RECIPIENTS)) {
      const lower = name.toLowerCase();
      if (fromGroup) {
        // Best match wins (whole name > first name > a typo like "tubnde"); a tie goes to whoever
        // spoke most recently, and a real tie is asked about.
        const scored = members.map((member) => ({ member, score: nameMatchScore(lower, member.name) })).filter((entry) => entry.score > 0);
        const best = Math.max(0, ...scored.map((entry) => entry.score));
        const top = scored.filter((entry) => entry.score === best).sort((a, b) => (b.member.at ?? 0) - (a.member.at ?? 0));
        const typoOnly = best === 1;
        if (top.length === 1 || (top.length > 1 && !typoOnly && top[0]!.member.name.toLowerCase() !== top[1]!.member.name.toLowerCase() && (top[0]!.member.at ?? 0) - (top[1]!.member.at ?? 0) > 30 * 60_000)) {
          found.push({ name: top[0]!.member.name, to: top[0]!.member.jid, inGroup: true });
          continue;
        }
        if (top.length > 1) { unclear.push({ name, options: top.slice(0, 5).map((entry) => entry.member.name) }); continue; }
      }
      const result = await callServiceApi<{ contacts: Array<{ name: string; phone: string }> }>(apiUrl, apiToken, "/api/whatsapp/contacts", { op: "find", chatId: jid, aliases, query: name.slice(0, 120) }).catch(() => null);
      if (!result) { await say("Sorry, I can't reach your contacts right now. Try again in a minute?"); return; }
      if (result.contacts.length === 1) found.push({ name: result.contacts[0]!.name, to: `${result.contacts[0]!.phone}@s.whatsapp.net` });
      else if (result.contacts.length > 1) unclear.push({ name, options: result.contacts.map((contact) => contact.name) });
      else missing.push(name);
    }
    const people = found.filter((person, index) => found.findIndex((other) => other.to === person.to) === index);
    if (unclear.length) { await say(`Which ${unclear[0]!.name} do you mean?\n${unclear[0]!.options.map((option) => `• ${option}`).join("\n")}`); return; }
    if (!people.length) {
      await say(fromGroup ? "Who should I message? Tag them, or share their contact with me in a DM." : `I don't have ${missing.join(", ") || "that person"} in your saved contacts yet. Share their contact card with me first (tap 📎 → Contact).`);
      return;
    }
    const drafts = people.map((person) => ({ to: person.to, name: person.name, inGroup: person.inGroup, at: Date.now(),
      // Honest about who is writing: Ava passes the message on; she never pretends to be the person.
      text: `${person.name === UNNAMED_TAG ? "Hi" : `Hi ${person.name.split(/\s+/)[0]}`}, it's Ava (an assistant on WhatsApp) with a message from ${from}:\n\n${body.trim().slice(0, 1_000)}` }));
    pendingOutbound.set(fromGroup?.key ?? jid, drafts);
    const list = people.map((person) => person.name === UNNAMED_TAG ? "the person you tagged" : person.name).join(", ");
    const note = missing.length ? `\n\n(I don't have ${missing.join(", ")} saved, so they're left out. Share their contact with me to add them.)` : "";
    await say(people.length === 1
      ? `I'll ${fromGroup ? "DM" : "send this to"} ${list}${fromGroup ? " this" : ""}:\n\n"${drafts[0]!.text}"${note}\n\nReply *yes* to send it, or tell me what to change.`
      : `I'll send each of them (${list}) their own private message:\n\n"${drafts[0]!.text.replace(people[0]!.name.split(/\s+/)[0]!, "<name>")}"${note}\n\nReply *yes* to send them, or tell me what to change.`);
  };
  const deliverToContacts = async (socket: WASocket, jid: string, aliases: string[], drafts: Outbound[], say: (text: string) => Promise<void>): Promise<void> => {
    const sent: string[] = [];
    const failed: string[] = [];
    let held = 0;
    for (const draft of drafts) {
      if (!outboundPerOwner.take(jid)) { held = drafts.length - sent.length - failed.length; break; }
      // One message every 20 seconds across all of Ava, so several at once never look like spam.
      let waited = 0;
      while (!outboundOverall.take("all") && waited < 60_000) { await new Promise((resolve) => setTimeout(resolve, 5_000)); waited += 5_000; }
      if (waited >= 60_000) { held = drafts.length - sent.length - failed.length; break; }
      // Someone from a group is on WhatsApp already; a saved number is checked first.
      const exists = draft.inGroup ? [{ exists: true, jid: draft.to, lid: undefined as unknown }] : await activeSocket?.onWhatsApp(draft.to).catch(() => undefined);
      if (!exists?.[0]?.exists) { failed.push(`${draft.name} (not on WhatsApp)`); continue; }
      const lid = typeof exists[0].lid === "string" && exists[0].lid ? jidNormalizedUser(exists[0].lid.includes("@") ? exists[0].lid : `${exists[0].lid}@lid`) : undefined;
      try {
        await sendFirstMessage(socket, exists[0].jid, draft.text, lid);
        sent.push(draft.name === UNNAMED_TAG ? "the person you tagged" : draft.name);
      } catch (error) {
        console.warn(`Could not pass a message on to someone's contact: ${describeWaError(error)}`);
        failed.push(draft.name === UNNAMED_TAG ? "the person you tagged" : draft.name);
      }
    }
    const parts = [
      sent.length ? `Sent to ${sent.join(", ")} ✅` : "",
      failed.length ? `Couldn't send to ${failed.join(", ")}.` : "",
      held ? `I've sent quite a few messages for you today, so I'm holding the other ${held}. Try again tomorrow 🙏` : "",
    ].filter(Boolean);
    await say(parts.join("\n") || "Sorry, I couldn't send it just now.");
    if (sent.length) {
      pendingChatTasks.track([jid, ...aliases], callServiceApi(apiUrl, apiToken, "/api/whatsapp/turn", { chatId: jid, aliases, text: "-", recordReply: `(Sent a message to ${sent.join(", ")} for them.)`, skipUser: true }).then(() => undefined).catch(() => undefined));
      console.info(`Sent a message to ${sent.length} contact(s) on someone's request.`);
    }
  };

  /** Sends one of Ava's approved stickers for a mood (quietly does nothing if there isn't one). */
  const sendSticker = async (socket: WASocket, jid: string, mood: string, quoted?: WAMessage): Promise<boolean> => {
    const recent = recentStickerIds.get(jid) ?? [];
    const picked = await callServiceApi<{ sticker: { id: string; mood: string; dataBase64: string } | null }>(apiUrl, apiToken, "/api/whatsapp/stickers/pick", {
      mood: mood.slice(0, 60), recentlyUsedIds: recent,
    }).catch(() => null);
    if (!picked?.sticker) { console.info(`No sticker in the library for "${mood.slice(0, 30)}".`); return false; }
    await sendMedia(socket, jid, { sticker: Buffer.from(picked.sticker.dataBase64, "base64") }, quoted);
    recentStickerIds.set(jid, [...recent.filter((id) => id !== picked.sticker!.id), picked.sticker.id].slice(-5));
    if (recentStickerIds.size > 2_000) recentStickerIds.delete(recentStickerIds.keys().next().value as string);
    console.info(`Sent a sticker (${picked.sticker.mood}).`);
    return true;
  };

  /** Reviews a sticker someone sent (once per sticker); returns what it shows, or null. */
  // Group members whose first name is one of Ava's spellings, and who she is mid-conversation with.
  const groupAvaNames = new Map<string, Set<string>>();
  const groupFollowUps = new Map<string, number>();
  // How many messages each chat has in hand right now (queued or being answered).
  const chatWork = new Map<string, number>();
  // The last few messages in each group (memory only, never stored), so Ava has the thread when
  // someone talks to her, and the people seen there, so a tag reads as a name and she can DM them.
  type ThreadLine = { user: string; name: string; text: string; at: number; id?: string; participant?: string; replyTo?: string; mine?: boolean };
  const groupRecent = new Map<string, ThreadLine[]>();
  // When Ava last joined a conversation between other people in each group (kept rare).
  const lastChimeAt = new Map<string, number>();
  const CHIME_EVERY_MS = 15 * 60_000;
  /** What a swipe-reply points at, for the thread: "Tunde's sticker", "your message "…"". */
  const describeQuoted = (jid: string, context: ReturnType<typeof getMessageContext>, botIds: string[]): { name: string; desc: string; toAva: boolean } | null => {
    if (!context.quotedMessage) return null;
    const toAva = isBotAddressedQuote(context, botIds);
    const name = toAva ? "you (Ava)" : (context.quotedAuthor && groupMembers.get(jid)?.get(bareUserId(context.quotedAuthor))?.name) || "someone";
    const quotedText = parseWhatsAppMessageContent(context.quotedMessage).text?.replace(/\s+/g, " ").trim();
    const media = findStickerMessage(context.quotedMessage) ? "sticker" : findMediaMessage(context.quotedMessage)?.kind;
    const what = quotedText ? `message "${quotedText.slice(0, 80)}"` : media ?? "message";
    return { name, desc: `${toAva ? "your" : `${name}'s`} ${what}`, toAva };
  };
  const groupMembers = new Map<string, Map<string, { name: string; jid: string; at?: number }>>();
  // Members are kept (names and ids only, service-only store) so a restart doesn't forget who is who.
  const membersLoaded = new Map<string, Promise<void>>();
  const membersDirty = new Set<string>();
  const loadMembers = (jid: string): Promise<void> => {
    let loading = membersLoaded.get(jid);
    if (!loading) {
      loading = (async () => {
        const saved = sessionStore ? await sessionStore.read(`members-${jid}`).catch(() => null) as Array<{ user: string; name: string; jid: string; at?: number }> | null : null;
        const members = groupMembers.get(jid) ?? new Map<string, { name: string; jid: string; at?: number }>();
        for (const entry of Array.isArray(saved) ? saved : []) if (entry?.user && !members.has(entry.user)) members.set(entry.user, { name: entry.name, jid: entry.jid, at: entry.at });
        groupMembers.set(jid, members);
      })();
      membersLoaded.set(jid, loading);
      if (membersLoaded.size > 2_000) membersLoaded.delete(membersLoaded.keys().next().value as string);
    }
    return loading;
  };
  setInterval(() => {
    if (!sessionStore || !membersDirty.size) return;
    const writes = [...membersDirty].map((jid) => [`members-${jid}`, [...(groupMembers.get(jid)?.entries() ?? [])]
      .sort((a, b) => (b[1].at ?? 0) - (a[1].at ?? 0)).slice(0, 300).map(([user, member]) => ({ user, ...member }))] as [string, unknown]);
    membersDirty.clear();
    void sessionStore.writeMany(writes).catch(() => undefined);
  }, 60_000).unref?.();
  const recentThread = (jid: string, currentId?: string | null): string => {
    const lines = (groupRecent.get(jid) ?? []).filter((entry) => Date.now() - entry.at < 30 * 60_000 && (!currentId || entry.id !== currentId)).slice(-10);
    return lines.length ? `[The last messages in the group before this one, oldest first:\n${lines.map((entry) => `${entry.name}${entry.replyTo ? ` (replying to ${entry.replyTo})` : ""}: ${entry.text}`).join("\n")}]\n\n` : "";
  };
  const noteOwnGroupLine = (jid: string, text: string): void => {
    const thread = [...(groupRecent.get(jid) ?? []), { user: "ava", name: "You (Ava)", text: text.replace(/\s+/g, " ").slice(0, 240), at: Date.now(), mine: true }].slice(-14);
    groupRecent.set(jid, thread);
  };
  const typoAskedAt = new Map<string, number>();
  const learnedStickers = new Map<string, string | null>();
  const lastStickerImage = new Map<string, string>();
  const learnSticker = async (socket: WASocket, message: WAMessage): Promise<string | null> => {
    const info = findStickerMessage(message.message);
    if (!info) return null;
    const cacheKey = info.fileSha256 ?? message.key.id ?? "";
    const bytes = await downloadMediaMessage(message, "buffer", {}, { logger: pino({ level: "silent" }), reuploadRequest: socket.updateMediaMessage }).catch(() => null);
    if (!bytes || bytes.byteLength > 1_000_000) return cacheKey ? learnedStickers.get(cacheKey) ?? null : null;
    // Kept briefly so the chat model can see the sticker itself, not just its description.
    if (message.key.id) { lastStickerImage.set(message.key.id, bytes.toString("base64")); if (lastStickerImage.size > 50) lastStickerImage.delete(lastStickerImage.keys().next().value as string); }
    if (cacheKey && learnedStickers.has(cacheKey)) return learnedStickers.get(cacheKey) ?? null;
    const review = await callServiceApi<{ approved: boolean; mood: string; description: string }>(apiUrl, apiToken, "/api/whatsapp/stickers/learn", { dataBase64: bytes.toString("base64") }, 60_000).catch(() => null);
    const note = review ? `${review.description || "a sticker"}${review.mood ? ` (${review.mood})` : ""}${review.approved ? "" : ", not one you'd use yourself"}` : null;
    if (cacheKey) { learnedStickers.set(cacheKey, note); if (learnedStickers.size > 2_000) learnedStickers.delete(learnedStickers.keys().next().value as string); }
    return note;
  };

  const recordAssistantTurn = (owner: string, aliases: string[], reply: string): void => {
    pendingChatTasks.track([owner, ...aliases], callServiceApi(apiUrl, apiToken, "/api/whatsapp/turn", {
      chatId: owner, aliases, text: "-", recordReply: reply.slice(0, 4_000), skipUser: true,
    }).then(() => undefined).catch(() => undefined));
  };

  const notifySavedFileInChat = (socket: WASocket, sendTo: string, text: string, quoted: WAMessage | undefined, mentionTarget?: string): Promise<void> => {
    const reply = mentionTarget ? `${mentionTag(mentionTarget)} ${text}` : text;
    return sendText(socket, sendTo, reply, quoted, mentionTarget ? [mentionTarget] : undefined);
  };

  /** Finds and sends a saved file. The caller runs this outside the ordered conversation queue. */
  const sendSavedFiles = async (
    socket: WASocket,
    jid: string,
    aliases: string[],
    query: string,
    say: (text: string) => Promise<void>,
    sendTo = jid,
    quoted?: WAMessage,
    mentionTarget?: string,
    knownFound?: FoundFiles,
    explicitResend = false,
  ): Promise<void> => {
    const found = knownFound ?? await findFiles(jid, aliases, query);
    if (!found) { await say("Sorry, I can't reach your saved files right now. Try again in a minute?"); return; }
    if (found.total === 0) { await say("You haven't asked me to keep anything yet. Send me a photo or file and say \"keep this\"."); return; }
    const list = (files: typeof found.files) => files.map((file) => `• ${file.label} (${file.kind}, ${file.savedAt})`).join("\n");
    if (found.files.length === 0) {
      const all = await findFiles(jid, aliases, "all");
      await say(`I couldn't find that one. Here's what I've kept for you:\n${list(all?.files ?? [])}`);
      return;
    }
    if (found.listing || found.files.length > 3 || needsFileClarification(query, found.files.length)) {
      await say(`Here's what I've kept for you:\n${list(found.files)}\n\nTell me which one you want.`);
      return;
    }
    let sentCount = 0;
    for (const file of found.files) {
      const deliveryKey = `${jid}|${sendTo}|${file.id}`;
      const started = fileDeliveries.begin(deliveryKey, explicitResend);
      if (started.state === "pending") {
        await notifySavedFileInChat(socket, sendTo, "I'm already getting that one for you; it's on the way.", quoted, mentionTarget);
        continue;
      }
      if (started.state === "recent") {
        await notifySavedFileInChat(socket, sendTo, "I sent that just above.", started.value, mentionTarget);
        recordAssistantTurn(jid, aliases, `(They asked about the saved file "${file.label}" again; I pointed them to the one I had just sent instead of sending a duplicate.)`);
        if (sendTo !== jid) recordAssistantTurn(sendTo, [], `They asked about their saved file "${file.label}" again; I pointed them to the file already sent in this group.`);
        continue;
      }
      try {
        const data = await callServiceApi<{ label: string; kind: string; mimeType: string; fileName: string; downloadUrl: string }>(
          apiUrl, apiToken, "/api/whatsapp/files/get", { chatId: jid, aliases, id: file.id, delivery: "signed-url" }, 120_000,
        ).catch(() => null);
        if (!data) { fileDeliveries.fail(deliveryKey); await say(`Sorry, I couldn't fetch "${file.label}" just now.`); continue; }
        const downloadUrl = new URL(data.downloadUrl);
        if (downloadUrl.protocol !== "https:" || downloadUrl.hostname !== "api.cloudinary.com") throw new Error("The private download address was invalid.");
        const downloadResponse = await fetch(downloadUrl, { signal: AbortSignal.timeout(60_000) });
        if (!downloadResponse.ok) throw new Error(`Cloudinary file download returned HTTP ${downloadResponse.status}.`);
        const contentLength = Number(downloadResponse.headers.get("content-length") ?? 0);
        if (contentLength > MAX_SAVE_BYTES) throw new Error("The saved file is too large to send.");
        const buffer = Buffer.from(await downloadResponse.arrayBuffer());
        if (buffer.byteLength > MAX_SAVE_BYTES) throw new Error("The saved file is too large to send.");
        const sent = await sendMedia(socket, sendTo, data.kind === "image" ? { image: buffer, caption: data.label }
          : data.kind === "video" ? { video: buffer, caption: data.label }
          : data.kind === "audio" ? { audio: buffer, mimetype: data.mimeType }
          : { document: buffer, mimetype: data.mimeType, fileName: data.fileName, caption: data.label }, quoted);
        if (!sent) { fileDeliveries.fail(deliveryKey); continue; }
        fileDeliveries.complete(deliveryKey, sent);
        sentCount += 1;
        if (mentionTarget) {
          await notifySavedFileInChat(socket, sendTo, "Here it is.", sent, mentionTarget)
            .catch(() => console.warn("The group mention after a saved file did not send."));
        }
        recordAssistantTurn(jid, aliases, `(I sent their saved file "${data.label}" to this chat.)`);
        if (sendTo !== jid) recordAssistantTurn(sendTo, [], `I sent the saved file "${data.label}" in this group.`);
      } catch (error) {
        fileDeliveries.fail(deliveryKey);
        console.warn(`A saved WhatsApp file could not be sent: ${error instanceof Error ? error.message.slice(0, 160) : "unknown error"}`);
        await say(`Sorry, I couldn't send "${file.label}" just now.`);
      }
    }
    if (sentCount) console.info(`Sent ${sentCount} saved file(s) back.`);
  };

  const runFileTask = (
    socket: WASocket,
    chatJid: string,
    work: () => Promise<void>,
    onError: (error: unknown) => Promise<void>,
    identityKeys: string[] = [],
  ): void => {
    activeFileWork.set(chatJid, (activeFileWork.get(chatJid) ?? 0) + 1);
    const showTyping = () => { void socket.sendPresenceUpdate("composing", chatJid).catch(() => undefined); };
    showTyping();
    const typingTimer = setInterval(showTyping, 8_000);
    const task = Promise.resolve().then(work).catch(async (error) => {
      try { await onError(error); }
      catch { console.warn("A WhatsApp background task could not send its fallback reply."); }
    })
      .finally(() => {
        clearInterval(typingTimer);
        const count = (activeFileWork.get(chatJid) ?? 1) - 1;
        if (count > 0) activeFileWork.set(chatJid, count);
        else {
          activeFileWork.delete(chatJid);
          if (shouldPauseAfterBackgroundWork(chatWork.get(chatJid) ?? 0, activeChecks.get(chatJid)?.length ?? 0, 0)) {
            void socket.sendPresenceUpdate("paused", chatJid).catch(() => undefined);
          }
        }
        void socket.sendPresenceUpdate("available").catch(() => undefined);
      });
    pendingChatTasks.track([chatJid, ...identityKeys], task);
  };

  const startSavedFileRetrieval = (
    socket: WASocket,
    owner: string,
    aliases: string[],
    query: string,
    say: (text: string) => Promise<void>,
    sendTo: string,
    quoted: WAMessage,
    mentionTarget?: string,
    knownFound?: FoundFiles,
    explicitResend = false,
  ): void => runFileTask(socket, sendTo,
    () => sendSavedFiles(socket, owner, aliases, query, say, sendTo, quoted, mentionTarget, knownFound, explicitResend),
    async (error) => {
      console.warn(`Saved WhatsApp file retrieval failed: ${error instanceof Error ? error.message.slice(0, 160) : "unknown error"}`);
      await say("Sorry, I couldn't get that file just now. Try again in a minute?");
    }, [owner, ...aliases]);

  const startSavedFileUpload = (
    socket: WASocket,
    owner: string,
    aliases: string[],
    label: string,
    say: (text: string) => Promise<void>,
    tags: string[],
    mediaKey: string,
    chatJid: string,
    selectedMedia: RecentMedia,
    saveKey: string,
  ): void => runFileTask(socket, chatJid,
    () => saveRecentFile(socket, owner, aliases, label, say, tags, mediaKey, selectedMedia)
      .finally(() => fileSaveTasks.complete(saveKey)),
    async (error) => {
      console.warn(`Saved WhatsApp file upload failed: ${error instanceof Error ? error.message.slice(0, 160) : "unknown error"}`);
      await say("Sorry, I couldn't save that file just now. Try again in a minute?");
    }, [owner, ...aliases]);

  const startDocumentReadTask = (
    socket: WASocket,
    chatJid: string,
    requestMessage: WAMessage,
    source: WAMessage,
    media: RecentMedia,
    intent: DocumentIntent,
    question: string,
    taskKey: string,
    owner: string,
    aliases: string[],
    group?: GroupDirectContext,
  ): void => {
    const mode = intent.kind === "summary" || intent.kind === "summary_and_save" ? "summary"
      : intent.kind === "question" || intent.kind === "question_and_save" ? "question" : "walkthrough";
    const sendResult = async (text: string): Promise<void> => {
      const mention = group?.sender;
      const reply = mention ? `${mentionTag(mention)} ${text}` : text;
      await sendText(socket, chatJid, reply, quoteSourceMessage(source), mention ? [mention] : undefined);
    };
    runFileTask(socket, chatJid, async () => {
      try {
        const bytes = await downloadMediaMessage(source, "buffer", {}, {
          logger: pino({ level: "silent" }),
          reuploadRequest: socket.updateMediaMessage,
        });
        if (bytes.byteLength > MAX_DOCUMENT_BYTES) throw new Error("That document is larger than the 15 MB reading limit.");
        const result = await callServiceApi<{ answer: string; notice?: string }>(apiUrl, apiToken, "/api/whatsapp/document", {
          fileBase64: bytes.toString("base64"),
          fileName: media.fileName || "shared document",
          mimeType: media.mimeType,
          mode,
          question: question.slice(0, 2_000),
        }, 300_000);
        const bubbles = splitBubbles([result.answer, result.notice].filter(Boolean).join("\n\n"));
        for (const bubble of bubbles) await sendResult(bubble);
        const memoryQuestion = `[Asked me to ${mode === "question" ? `answer a question about` : mode === "summary" ? "summarize" : "go through"} ${media.fileName || "a document"}: ${question.slice(0, 800)}]`;
        const compactAnswer = result.answer.replace(/\s+/g, " ").trim().slice(0, 3_500);
        if (group) {
          await callServiceApi(apiUrl, apiToken, "/api/whatsapp/turn", {
            chatId: chatJid, aliases: [], text: `${group.name}: ${memoryQuestion}`, recordReply: compactAnswer,
          }).catch(() => console.warn("A WhatsApp document answer could not be saved to group memory."));
          if (owner) await noteForPerson(socket, chatJid, requestMessage, `They asked me to ${mode === "summary" ? "summarize" : mode === "question" ? "answer a question about" : "go through"} ${media.fileName || "a document"}. I replied: "${compactAnswer}"`);
        } else {
          await callServiceApi(apiUrl, apiToken, "/api/whatsapp/turn", {
            chatId: owner, aliases, text: memoryQuestion, recordReply: compactAnswer,
          }).catch(() => console.warn("A WhatsApp document answer could not be saved to memory."));
        }
      } finally {
        activeDocumentReads.finish(taskKey);
      }
    }, async (error) => {
      activeDocumentReads.finish(taskKey);
      const detail = error instanceof Error && error.message.startsWith("That document is larger")
        ? error.message : "Sorry, I couldn't read that document just now. Could you try sending it again?";
      await sendResult(detail);
    }, [owner, ...aliases]);
  };

  const processDirectMessage = async (
    socket: WASocket,
    jid: string,
    message: WAMessage,
    group?: GroupDirectContext,
    inboxKey?: string,
    conversationGeneration?: number,
  ): Promise<"complete" | "checking" | "retry"> => {
    let conversationController: AbortController | undefined;
    const parsed = group ? { text: group.text, isImage: false } : parseWhatsAppMessageContent(message.message);
    const ownAudio = group ? null : findAudioMessage(message.message);
    console.info(group ? "The bot was mentioned in a group." : `Received a direct WhatsApp message (${parsed.isImage ? "image" : ownAudio?.voiceNote ? "voice note" : ownAudio ? "audio file" : parsed.text ? "text" : findStickerMessage(message.message) ? "sticker" : findContacts(message.message).length ? "contact" : "other content"}).`);
    // In a group every reply quotes the person's message.
    // Tagging is by WhatsApp id, so it works for unsaved numbers and any display name.
    // Every id this person is known by, so their group and DM memories connect.
    const aliases = group ? [] : personIds(message.key as Parameters<typeof personIds>[0]).filter((id) => id !== jid);
    const answered: string[] = [];
    let directHandled = false;
    // In a group she can address her reply to someone else in the thread (TO): it quotes them.
    let replyQuote: WAMessage | undefined;
    const say = async (reply: string) => {
      await sayRaw(reply);
      answered.push(reply);
      if (!group) directHandled = true;
    };
    // In a group the reply quotes their message, which already shows who it's for: no @tag, so people
    // aren't pinged for chatter. (Link warnings, which do concern them, still tag the sender.)
    const sayRaw = (reply: string) => {
      if (!group) {
        return sendText(socket, jid, reply, dmQuote(jid, message));
      }
      // Each reply in a group keeps the conversation with this person open a little longer.
      if (group.sender) groupFollowUps.set(`${jid}|${bareUserId(group.sender)}`, Date.now() + GROUP_FOLLOW_UP_MS);
      if (group.sender) botPeers.noteReply(`${jid}|${bareUserId(group.sender)}`);
      lastAvaGroupSendAt.set(jid, Date.now());
      if (lastAvaGroupSendAt.size > 2_000) lastAvaGroupSendAt.delete(lastAvaGroupSendAt.keys().next().value as string);
      if (group.aimedElsewhere || replyQuote) lastChimeAt.set(jid, Date.now());
      noteOwnGroupLine(jid, reply);
      return sendText(socket, jid, reply, replyQuote ?? message);
    };
    const imageSource = group ? group.image : (parsed.isImage ? message : undefined);
    const replyContext = group ? null : getMessageContext(message.message);
    // A forwarded voice note can arrive marked as plain audio, so any audio is listened to. Replying to
    // an earlier voice note ("transcribe this") brings that one along.
    const quotedAudio = !group && !ownAudio && parsed.text && replyContext?.quotedMessage && findAudioMessage(replyContext.quotedMessage)
      ? { key: { ...message.key, id: replyContext.quotedId ?? undefined }, message: replyContext.quotedMessage } as WAMessage : undefined;
    const audioSource = group ? group.audio : (ownAudio ? message : quotedAudio);
    const ownMedia = group ? (group.document ? findMediaMessage(group.document.message) : null) : findMediaMessage(message.message);
    if (ownMedia && !ownMedia.voiceNote) {
      const mediaMessage = group?.document ?? message;
      recentMedia.set(group ? `${jid}|${bareUserId(group.sender ?? "")}` : jid, { ...ownMedia, message: mediaMessage, at: Date.now(), sourceSender: group?.documentSender });
      if (recentMedia.size > 500) recentMedia.delete(recentMedia.keys().next().value as string);
    }
    const fileOnly = Boolean(ownMedia && !ownMedia.voiceNote && ownMedia.kind !== "image" && (ownMedia.kind !== "audio" || !audioSource));
    // A sticker they sent: reviewed once (Ava may reuse safe ones), and she reacts to what it shows.
    // (Even if the review fails, a sticker is still answered: it's a reaction, not nothing.)
    const stickerNote = findStickerMessage(message.message) && (!group || group.sticker)
      ? (await learnSticker(socket, message).catch(() => null)) ?? "a sticker" : null;
    const contactCards = !group ? findContacts(message.message) : [];
    if (!parsed.text && !imageSource && !audioSource && !fileOnly && !stickerNote && !contactCards.length) {
      if (!group) await say("I couldn't read that message on my side. Could you send it again as text, a picture, or a file?");
      return directHandled ? "complete" : "retry";
    }
    const speakerIds = group ? personIds(message.key as Parameters<typeof personIds>[0], group.sender ?? message.participant) : [];
    // A reply to one of the bot's WhatsApp Status posts (scam alert or tip) carries that post.
    const statusReply = replyContext?.quotedRemoteJid === "status@broadcast"
      ? { messageId: replyContext.quotedId, quoted: (replyContext.quotedMessage ? parseWhatsAppMessageContent(replyContext.quotedMessage).text : null) ?? undefined }
      : undefined;
    // Which message they swiped to reply to (WhatsApp "reply"), so a bare "nope" makes sense.
    const quotedText = !group && !statusReply && replyContext?.quotedMessage ? parseWhatsAppMessageContent(replyContext.quotedMessage).text : null;
    const quotedFromBot = Boolean(quotedText && isBotAddressedQuote(replyContext!, [socket.user?.id ?? "", socket.user?.lid ?? ""]));
    // Keep the full parser allowance so later items in a forwarded list still reach the checker.
    let text = (group?.sticker ? group.text.replace("[They sent a sticker: a sticker]", `[They sent a sticker: ${stickerNote ?? "a sticker"}]`)
      : parsed.text ?? (stickerNote ? `[They sent a sticker: ${stickerNote}]` : ""));
    text = limitWhatsAppText(text);
    let checkStarted = false;
    let turnImage: { base64: string; mimeType: "image/jpeg" | "image/png" | "image/webp" } | undefined;
    // A sticker: Ava sees it (first and last frame for animated ones), so she can react in context.
    const stickerBytes = stickerNote && message.key.id ? lastStickerImage.get(message.key.id) : undefined;
    if (stickerBytes) turnImage = await stickerPreview(new Uint8Array(Buffer.from(stickerBytes, "base64"))).catch(() => undefined);
    const finishExchange = async (startedAt: number): Promise<void> => {
      const finalAnswer = answered.filter((line) => !CHECK_ACKS.has(line)).join(" ");
      if (group && finalAnswer) await noteForPerson(socket, jid, message, `They asked: "${text.slice(0, 1_500)}". You replied: "${finalAnswer.slice(0, 1_500)}"`);
      // Another message in this chat may still be in hand: then "typing…" stays on.
      if (!activeChecks.get(jid)?.length && (chatWork.get(jid) ?? 0) <= 1 && !activeFileWork.has(jid)) void socket.sendPresenceUpdate("paused", jid).catch(() => undefined);
      void socket.sendPresenceUpdate("available").catch(() => undefined);
      console.info(`Answered a WhatsApp ${group ? "group mention" : "DM"} in ${Math.round((Date.now() - startedAt) / 1_000)}s.`);
    };
    const showTypingIn = () => { void socket.sendPresenceUpdate("composing", jid).catch(() => undefined); };
    /** Runs a check in this chat's check lane; the conversation lane is released straight away. */
    let checkSettings: { region?: string; language?: string } | undefined;
    const startCheck = (claimToCheck: string, kind: "check" | "search" = "check"): void => {
      // The same link, already being checked or checked minutes ago in this chat: don't run it twice
      // (a follow-up like "check for safety??" once started a second check of the same site).
      const claimUrls = kind === "check" ? collectHttpUrls(claimToCheck) : [];
      const onlyLinks = claimUrls.length > 0 && claimToCheck.replace(/https?:\/\/\S+/g, "").replace(/[^a-z]/gi, "").length < 60;
      const running = (activeChecks.get(jid) ?? []).map((check) => check.claim).join(" ");
      if (onlyLinks && claimUrls.every((url) => linkHandled(jid, url, 10 * 60_000) && running.includes(normalizeLinkKey(url).split("/")[0]!))) {
        console.info("Skipped a repeat check of a link that is still being checked in this chat.");
        if (message.key.id) void socket.sendMessage(jid, { react: { text: "👀", key: message.key } }).catch(() => undefined);
        return;
      }
      for (const url of claimUrls) markLinkHandled(jid, url);
      checkStarted = true;
      const busy = (activeChecks.get(jid)?.length ?? 0) > 0;
      const entry = { claim: kind === "search" ? `Looking up: ${claimToCheck}` : claimToCheck, startedAt: Date.now(), stage: kind === "search" ? "search" : "understanding" };
      activeChecks.set(jid, [...(activeChecks.get(jid) ?? []), entry]);
      queueDepth += 1;
      const acknowledged = say(busy ? QUEUED_CHECK_ACK : kind === "search" ? SEARCH_ACK : INITIAL_INVESTIGATION_ACKNOWLEDGEMENT).catch(() => undefined);
      const checkTail = (checkTails.get(jid) ?? Promise.resolve())
        .then(async () => {
          await acknowledged;
          const startedAt = Date.now();
          const showTyping = showTypingIn;
          showTyping();
          const typingTimer = setInterval(showTyping, 8_000);
          let checkCompleted = false;
          try {
            if (kind === "search") {
              // Research sub-agent: looks it up and answers; no scam verdict.
              const found = await callServiceApi<{ messages: string[] }>(apiUrl, apiToken, "/api/whatsapp/research", {
                chatId: jid, aliases, question: claimToCheck, message: group ? `${group.name}: ${text}` : text,
              });
              const replies = found.messages?.length ? found.messages : ["I couldn't find enough reliable information to answer that confidently. Could you share a little more detail?"];
              for (const [index, reply] of replies.entries()) {
                if (index === 0) await say(reply);
                else { showTyping(); await say(reply); }
              }
              checkCompleted = true;
              console.info("Sent a WhatsApp search answer.");
              return;
            }
              const nextProgressMessage = createProgressMessageSelector();
              const result = await runInvestigation(apiUrl, apiToken, claimToCheck, (event) => {
                entry.stage = event.stage;
                const update = nextProgressMessage(event.stage);
                if (!update || group) return; // keep groups quiet: no step-by-step updates
                void sendText(socket, jid, update, dmQuote(jid, message)).then(showTyping, () => undefined);
              }, checkSettings);
              await (chatSendTails.get(jid) ?? Promise.resolve());
              // The model writes a short, plain reply for this person; the template is only a fallback.
              const written = await callServiceApi<{ messages: string[] }>(apiUrl, apiToken, "/api/whatsapp/reply", {
                chatId: jid, aliases, message: group ? `${group.name}: ${text}` : text, submission: claimToCheck.slice(0, 8_000), urls: collectHttpUrls(claimToCheck), response: result,
              }).catch(() => null);
              const replies = written?.messages?.length ? written.messages : formatInvestigationReply(result);
              for (const [index, reply] of replies.entries()) {
                if (index === 0) await say(reply);
                else await say(reply);
              }
              if (!written) {
                await callServiceApi(apiUrl, apiToken, "/api/whatsapp/cases", {
                  chatId: jid, submission: claimToCheck.slice(0, 8_000), urls: collectHttpUrls(claimToCheck), replyText: replies.join("\n"), response: result,
                }).catch(() => console.warn("The WhatsApp case could not be saved to memory."));
              }
              checkCompleted = true;
            console.info("Sent the final WhatsApp investigation response.");
          } catch (error) {
            console.warn(`WhatsApp check failed after ${Math.round((Date.now() - startedAt) / 1_000)}s: ${error instanceof Error ? error.message.slice(0, 200) : "unknown error"}`);
            await say(`Sorry, the check stopped while I was ${plainProgressStage(entry.stage)}. I didn't get a complete result, so I can't say which offers are confirmed yet. Please send the list again and I'll retry it.`);
          } finally {
            clearInterval(typingTimer);
            activeChecks.set(jid, (activeChecks.get(jid) ?? []).filter((check) => check !== entry));
            if (!activeChecks.get(jid)?.length) activeChecks.delete(jid);
            await finishExchange(entry.startedAt);
            if (inboxKey && dmInbox) {
              try {
                if (checkCompleted) {
                  await dmInbox.complete(inboxKey);
                  if (message.key.id) await dmActivity?.markHandled(jid, message.key.id);
                  if (inboxTurnsWithConversationContext.delete(inboxKey)) {
                    for (const older of activeConversationTurns.takeSuperseded(jid)) {
                      if (older.inboxKey) await dmInbox.complete(older.inboxKey);
                      if (older.messageId) await dmActivity?.markHandled(jid, older.messageId);
                    }
                  }
                } else await dmInbox.reschedule(inboxKey);
              } catch (error) {
                console.warn(`WhatsApp DM recovery state could not be updated: ${error instanceof Error ? error.message.slice(0, 140) : "unknown error"}`);
              }
              activeInboxWork.release(inboxKey);
            }
          }
        })
        .catch(() => undefined)
        .finally(() => {
          queueDepth = Math.max(0, queueDepth - 1);
          if (checkTails.get(jid) === checkTail) checkTails.delete(jid);
        });
      checkTails.set(jid, checkTail);
      pendingChatTasks.track([jid, ...aliases], checkTail);
    };
    const chatTail = (chatTails.get(jid) ?? Promise.resolve())
      .then(async () => {
        const startedAt = Date.now();
        // Show "typing…" straight away so the person knows the message landed.
        const showTyping = () => { void socket.sendPresenceUpdate("composing", jid).catch(() => undefined); };
        void socket.readMessages([message.key]).catch(() => undefined);
        showTyping();
        const typingTimer = setInterval(showTyping, 8_000);
        try {
          if (contactCards.length) {
            // A contact card: kept privately for this person, so they can later ask Ava to message them.
            const saved = await callServiceApi<{ saved: string[] }>(apiUrl, apiToken, "/api/whatsapp/contacts", { op: "save", chatId: jid, aliases, contacts: contactCards }).catch(() => null);
            const names = contactCards.map((contact) => contact.name).join(", ");
            const reply = !saved ? "Sorry, I couldn't save that contact just now. Try again in a minute?"
              : `Saved ${names} 👍 Just tell me if you want me to send ${contactCards.length > 1 ? "any of them" : "them"} a message.`;
            await say(reply);
            pendingChatTasks.track([jid, ...aliases], callServiceApi(apiUrl, apiToken, "/api/whatsapp/turn", { chatId: jid, aliases, text: `[Shared contact card: ${names}]`, recordReply: reply }).then(() => undefined).catch(() => undefined));
            return;
          }
          // Waiting for a yes/no on a message to one of their contacts?
          const outboundKey = group ? `${jid}|${bareUserId(group.sender ?? "")}` : jid;
          const outbound = pendingOutbound.get(outboundKey);
          // In a group, "text" carries the thread around it; the answer is only what they said.
          const answer = group ? (group.fileRequestText ?? "").replace(/@\S+/g, "").trim() : text ?? "";
          if (outbound && answer) {
            pendingOutbound.delete(outboundKey);
            if (Date.now() - (outbound[0]?.at ?? 0) < 15 * 60_000 && /^\s*(yes|yeah|yep|yup|ok(ay)?|sure|send( it)?|go ahead|do it)\b[\s.!👍]*$/i.test(answer)) {
              await deliverToContacts(socket, group ? (speakerIds[0] ?? jid) : jid, group ? speakerIds.slice(1) : aliases, outbound, say);
              return;
            }
            if (/^\s*(no|nope|don'?t|cancel|stop|wait)\b/i.test(answer)) {
              await say("Okay, I won't send it.");
              return;
            }
          }
          const mediaKey = group ? `${jid}|${bareUserId(group.sender ?? "")}` : jid;
          const choiceKey = documentChoiceKey(jid, group?.senderAliases ?? group?.sender);
          const pendingDocument = pendingDocumentChoices.get(choiceKey);
          const currentDocumentSource = group?.document
            ?? (!group && ownMedia?.kind === "document" ? message : undefined)
            ?? (!group && replyContext?.quotedMessage && findMediaMessage(replyContext.quotedMessage)?.kind === "document"
              ? { key: { ...message.key, id: replyContext.quotedId ?? undefined }, message: replyContext.quotedMessage } as WAMessage
              : undefined);
          const recentDocument = recentMedia.get(mediaKey);
          const recentDocumentChoice = recentDocument && isPotentialDocument(recentDocument)
            && Date.now() - recentDocument.at < RECENT_MEDIA_MS
            ? { media: recentDocument, source: recentDocument.message, sender: recentDocument.sourceSender }
            : undefined;
          const requestText = group ? group.fileRequestText ?? "" : parsed.text ?? "";
          const documentIntent = detectDocumentIntent(requestText);
          const currentDocumentMedia = currentDocumentSource ? findMediaMessage(currentDocumentSource.message) : null;
          const currentFile = currentDocumentMedia?.kind === "document" && currentDocumentSource
            ? { media: { ...currentDocumentMedia, message: currentDocumentSource, at: Date.now(), sourceSender: group?.documentSender }, source: currentDocumentSource, sender: group?.documentSender }
            : undefined;
          const currentDocument = currentFile && isPotentialDocument(currentDocumentMedia)
            ? currentFile
            : undefined;
          const selectedDocument = currentFile ?? pendingDocument ?? recentDocumentChoice;
          const documentOwner = currentFile?.sender ?? pendingDocument?.sender ?? recentDocumentChoice?.sender;
          if (group && selectedDocument && !isDocumentSender(group.senderAliases ?? group.sender, documentOwner)) {
            if (documentIntent) {
              if (documentOwner) {
                const ownerMention = mentionTag(documentOwner);
                await sendText(socket, jid, `${ownerMention} I can only read or save this for the person who sent it. Please ask me yourself if you want me to go through it, summarize it, or keep it.`, message, [documentOwner]);
              } else await say("I can only read that after the person who sent it asks me directly.");
            }
            return;
          }
          if (selectedDocument && !documentIntent && isDocumentChoiceAcknowledgement(requestText) && pendingDocument) {
            await say("Which would you like: a summary, a walkthrough, or just to save it for later?");
            return;
          }
          if (pendingDocument && !documentIntent && isDocumentChoiceDecline(requestText)) {
            pendingDocumentChoices.delete(choiceKey);
            await say("No worries. If you change your mind, just tell me to summarize it, go through it, or save it.");
            return;
          }
          if (currentDocument && !documentIntent) {
            pendingDocumentChoices.set(choiceKey, currentDocument);
            const prompt = "I got the file. Want me to go through it, summarize it, or just save it for later?";
            if (group?.sender) {
              await sendText(socket, jid, `${mentionTag(group.sender)} ${prompt}`, currentDocument.source, [group.sender]);
              groupFollowUps.set(`${jid}|${bareUserId(group.sender)}`, Date.now() + GROUP_FOLLOW_UP_MS);
            } else await say(prompt);
            return;
          }
          if (documentIntent && selectedDocument) {
            const supported = isPotentialDocument(findMediaMessage(selectedDocument.source.message));
            pendingDocumentChoices.take(choiceKey);
            const shouldSave = documentIntent.kind === "save" || documentIntent.kind === "summary_and_save" || documentIntent.kind === "walkthrough_and_save" || documentIntent.kind === "question_and_save";
            const shouldRead = documentIntent.kind !== "save";
            const ownerIds = group ? speakerIds : [jid, ...aliases];
            if (shouldRead && !supported && !shouldSave) {
              await say("I can read PDF and Word DOCX files. This file type isn't supported for reading yet.");
              return;
            }
            if (shouldSave && !ownerIds.length) {
              await say("I couldn't match this chat to your saved files, so I can't safely keep that attachment yet.");
              return;
            }
            if (shouldSave && ownerIds.length) {
              const saveKey = `${mediaKey}|${selectedDocument.source.key.id ?? selectedDocument.media.at}`;
              if (fileSaveTasks.begin(saveKey)) {
                const [label, tags = ""] = (selectedDocument.media.fileName || "document").split(/\s*\|\s*/, 2);
                const saveSay = group?.sender
                  ? async (reply: string) => sendText(socket, jid, `${mentionTag(group.sender!)} ${reply}`, message, [group.sender!])
                  : say;
                startSavedFileUpload(socket, ownerIds[0]!, ownerIds.slice(1), label || "document", saveSay,
                  splitTags(tags), mediaKey, jid, selectedDocument.media, saveKey);
              } else if (!shouldRead) {
                await say("I'm already keeping that document for you.");
                return;
              }
            }
            if (shouldRead && !supported) {
              await say("I'll keep that file for you. I can read PDF and Word DOCX files if you want me to go through one.");
              return;
            }
            if (shouldRead) {
              const ack = documentIntent.kind === "summary" || documentIntent.kind === "summary_and_save"
                ? "Lemme read through it and pull out the main points for you."
                : documentIntent.kind === "question" || documentIntent.kind === "question_and_save" ? "Lemme check the document and find that for you."
                  : "Lemme go through it for you.";
              const readOwner = ownerIds[0] ?? jid;
              const taskKey = `${readOwner}|${selectedDocument.source.key.id ?? selectedDocument.media.at}|${documentIntent.kind}|${requestText.trim().toLowerCase().replace(/\s+/g, " ").slice(0, 500)}`;
              if (!activeDocumentReads.begin(taskKey)) {
                await say("I'm already reading that document for you; I'll send the answer as soon as I'm done.");
                return;
              }
              try { await say(ack); }
              catch (error) { activeDocumentReads.finish(taskKey); throw error; }
              if (!group) directHandled = true;
              startDocumentReadTask(socket, jid, message, selectedDocument.source, selectedDocument.media,
                documentIntent, requestText, taskKey, readOwner, ownerIds.slice(1), group);
              return;
            }
            await say("I'll keep that document for you.");
            return;
          }
          if (fileOnly && !text) {
            // A file with no message: it may be something to keep, not something to check.
            const reply = "Got it. Want me to keep this for you? Then you can ask me for it anytime.";
            await say(reply);
            pendingChatTasks.track([jid, ...aliases], callServiceApi(apiUrl, apiToken, "/api/whatsapp/turn", { chatId: jid, aliases, text: `[Sent a ${ownMedia!.kind}${ownMedia!.fileName ? `: ${ownMedia!.fileName}` : ""}]`, recordReply: reply }).then(() => undefined).catch(() => undefined));
            return;
          }
          if (imageSource) {
            // Look at the picture (what it shows + its text); the picture itself goes to the chat model too.
            const seen = await lookAtImage(socket, imageSource, text, Boolean(group && imageSource !== message)).catch(() => null);
            if (!seen) {
              await say("Sorry, that picture didn't open on my side. Could you send it again?");
              return;
            }
            text = seen.message;
            turnImage = { base64: seen.base64, mimeType: seen.mimeType };
            const recent = !group ? recentMedia.get(jid) : undefined;
            if (recent && recent.message === message) recent.seen = turnImage;
          } else if (!group && !imageSource && text) {
            // A follow-up about a picture they sent a little earlier ("is it AI?"): show it to the model again.
            const recent = recentMedia.get(jid);
            if (recent?.seen && Date.now() - recent.at < RECENT_MEDIA_MS && REFERS_TO_PICTURE.test(text)) turnImage = recent.seen;
          }
          if (audioSource) {
            // Voice note: transcribe it (Groq Whisper, like the Forge harness's dictation), then
            // handle it like a typed message. In a group, it is the quoted note being asked about.
            const transcript = await transcribeVoiceNote(socket, audioSource).catch((error: unknown) => error instanceof Error ? error : new Error("failed"));
            if (transcript instanceof Error) console.warn(`A WhatsApp voice note could not be transcribed: ${transcript.message.slice(0, 160)}`);
            const askedForWords = TRANSCRIPT_REQUEST.test(parsed.text ?? "");
            const plainAudio = Boolean(ownAudio && !ownAudio.voiceNote);
            if (quotedAudio && !askedForWords && (!transcript || transcript instanceof Error)) {
              // They only replied to an old voice note: their own words still deserve an answer.
            } else if (plainAudio && (!transcript || transcript instanceof Error)) {
              // A song or a long recording: offer to keep it, as for any other file.
              await say(transcript instanceof Error && transcript.message !== "too long"
                ? "Sorry, I couldn't listen to that audio just now. Could you send it again? I can also keep it for you if you want."
                : transcript ? "That one is too long for me to write out. Want me to keep it for you?"
                  : "I couldn't hear any words in that audio. Want me to keep it for you?");
              return;
            } else if (transcript instanceof Error) {
              await say(transcript.message === "too long"
                ? "That voice note is a bit too long for me. Could you send a shorter one, or type it out?"
                : "Sorry, I couldn't make out that voice note. Could you send it again, or type it out?");
              return;
            } else if (!transcript) {
              await say("I couldn't hear any words in that voice note. Could you try again, or type it?");
              return;
            }
            if (typeof transcript === "string" && transcript) {
              // Someone else's words (forwarded), or they asked for them: send the transcript itself,
              // then let the conversation add the gist or a scam warning.
              const sendWords = !group && (quotedAudio ? askedForWords : Boolean(ownAudio?.forwarded) || plainAudio);
              if (sendWords) for (const part of transcriptMessages(transcript)) await say(part);
              const sentNote = sendWords ? " You have already sent them the full transcript, so don't repeat it: add only the gist, anything they need to do, and any scam warning." : "";
              text = group
                ? `${text}\n\nThe voice note they are asking about says:\n"${transcript.slice(0, 3_000)}"`.slice(0, 8_000)
                : quotedAudio
                  ? `${text}\n\n[The voice note they are replying to, transcribed.${sentNote}]\n"${transcript}"`.slice(0, 8_000)
                  : `[${sendWords ? "Voice note they forwarded" : "Voice note they sent"}, transcribed.${sentNote}]\n${transcript}`.slice(0, 8_000);
            }
          }
          const lateMinutes = Math.floor(ageMs(message) / 60_000);
          if (lateMinutes >= 3 && text) text = `[Sent ${lateMinutes >= 120 ? `about ${Math.round(lateMinutes / 60)} hours` : `${lateMinutes} minutes`} ago, while you were offline. Start with a short, natural sorry for the late reply, then help.]\n${text}`;
          if (quotedText && text) text = `[Replying to ${quotedFromBot ? "your message" : "this message"}: "${quotedText.replace(/\s+/g, " ").slice(0, 400)}"]\n${text}`;
          if (statusReply) text = `[They replied to your WhatsApp Status post${statusReply.quoted ? `: "${statusReply.quoted.slice(0, 600)}"` : ""}]\n${text}`;
          if (!group && FORGET_COMMAND.test(text)) {
            try {
              for (const welcome of scheduledWelcomes.get(jid) ?? []) welcome.abort();
              await pendingChatTasks.waitFor([jid, ...aliases]);
              await callServiceApi(apiUrl, apiToken, "/api/whatsapp/forget", { chatId: jid });
              await Promise.all([dmActivity?.forgetChat(jid), dmInbox?.forgetChat(jid)]);
              recentMedia.delete(jid);
              await say("Done. I've deleted everything I remembered about this chat, including any files you asked me to keep.");
            } catch (error) {
              console.warn(`WhatsApp forget could not finish: ${error instanceof Error ? error.message.slice(0, 140) : "unknown error"}`);
              await say("I couldn't finish deleting your chat data just now. Please try again shortly.");
            }
            return;
          }
          const linkCode = !group && !imageSource ? text.match(/^\s*!?link\s*(\d{3})\s*-?\s*(\d{3})\s*$/i) : null;
          if (linkCode) {
            const linked = await callServiceApi<{ linked: boolean; name: string | null; limited?: boolean }>(
              apiUrl, apiToken, "/api/whatsapp/link", { chatId: jid, aliases, code: `${linkCode[1]}${linkCode[2]}` },
            ).catch(() => null);
            await say(!linked ? "Sorry, I couldn't link your account just now. Please try again in a minute."
              : linked.linked ? `Done${linked.name && linked.name !== "your account" ? `, ${linked.name}` : ""}! This chat is now linked to your Is It Real account. I'll use your settings, your checks will show in the portal, and your trusted contacts will get the alerts you chose.`
              : linked.limited ? `Too many codes that didn't work, so I've paused linking for a bit. Please wait 15 minutes, get a fresh code from ${siteConfig.url} and send it then.`
              : `That code didn't work. It may have expired. Please get a new code from ${siteConfig.url} and send it again.`);
            return;
          }
          // "???" / "any update?" while their check runs: answer at once from what the bot knows,
          // no model and no API round trip, and never restart the check.
          const runningChecks = activeChecks.get(jid) ?? [];
          if (runningChecks.length && !imageSource && !audioSource && isStatusNudge(parsed.text ?? "")) {
            const check = runningChecks[0]!;
            const seconds = Math.round((Date.now() - check.startedAt) / 1_000);
            const line = seconds < 25
              ? `Still on it 🙏 I'm ${plainProgressStage(check.stage)}. I'll send the answer here as soon as it's ready.`
              : `Still on it, sorry it's taking a while 🙏 I'm ${plainProgressStage(check.stage)}. When I'm done I'll tell you what I could confirm and what I couldn't.`;
            await say(line);
            void callServiceApi(apiUrl, apiToken, "/api/whatsapp/turn", { chatId: jid, aliases, text: (parsed.text ?? "").slice(0, 500) || "?", recordReply: line }).catch(() => undefined);
            return;
          }
          // Long-term memory lives in the Supabase graph store, behind the app's own API.
          let claimToCheck: string;
          const media = recentMedia.get(group ? `${jid}|${bareUserId(group.sender ?? "")}` : jid);
          const attachment = media && Date.now() - media.at < RECENT_MEDIA_MS
            ? { kind: media.kind, fileName: media.fileName, caption: media.caption, minutesAgo: Math.floor((Date.now() - media.at) / 60_000) }
            : undefined;
          if (group && groupReplyLoop(jid, group.sender)) {
            console.info("Skipped a group message: replied to the same person too often just now.");
            return;
          }
          type TurnResult = { action: "reply" | "investigate" | "search" | "save_file" | "get_file" | "rename_file" | "delete_file" | "message_contact" | "ignore"; reply: string; claimToCheck: string; sticker?: string; react?: string; to?: string; firstContact?: boolean; settings?: { region: string; language: string } };
          let fastFileMatch: FoundFiles | undefined;
          let turn: TurnResult | null = null;
          let conversationDecisionReturned = false;
          // Clear retrieval requests use a scoped file search first rather than waiting for a full chat-model turn.
          // Ambiguous requests still go through the model and its conversation context.
          const currentUserText = group ? group.fileRequestText ?? "" : parsed.text ?? "";
          if (isClearSavedFileRequest(currentUserText)) {
            const ownerIds = group ? speakerIds : [jid, ...aliases];
            if (ownerIds.length) {
              const found = await findFiles(ownerIds[0]!, ownerIds.slice(1), currentUserText);
              if (found && !found.listing && found.files.length === 1) {
                fastFileMatch = found;
                turn = { action: "get_file", reply: "", claimToCheck: currentUserText };
              }
            }
          }
          if (!turn) {
            if (!group) {
              conversationController = activeConversationTurns.begin(jid, conversationGeneration ?? activeConversationTurns.reserve(jid), {
                inboxKey, messageId: message.key.id ?? undefined,
              });
              if (conversationController.signal.aborted && !activeConversationTurns.isBusy(jid)) {
                // It was overtaken, but the newer message has already been answered: answer this
                // one now rather than dropping it.
                conversationController = activeConversationTurns.restart(jid, { inboxKey, messageId: message.key.id ?? undefined });
              } else if (conversationController.signal.aborted) {
                // The next message arrived while this one was being read or transcribed. The newer
                // turn answers both together: it carries this text in its prompt.
                activeConversationTurns.holdUnanswered(jid, [text]);
                await callServiceApi(apiUrl, apiToken, "/api/whatsapp/turn", {
                  chatId: jid, aliases, text, recordOnly: true,
                }).catch(() => undefined);
                return;
              }
            }
            const ownText = text;
            const earlier = group ? [] : activeConversationTurns.takeUnanswered(jid);
            if (earlier.length) {
              text = `[They sent these just before and you haven't answered them yet. Answer them together with the newest message, and don't skip any:]\n${earlier.map((line) => `- ${line.slice(0, 1_500)}`).join("\n")}\n[Newest message:]\n${text}`.slice(0, 8_000);
            }
            turn = await callServiceApi<TurnResult>(apiUrl, apiToken, "/api/whatsapp/turn", {
              chatId: jid,
              aliases,
              text: group ? `${group.name}: ${text}` : text,
              inProgress: (activeChecks.get(jid) ?? []).map((check) => ({ claim: check.claim.slice(0, 400), seconds: Math.round((Date.now() - check.startedAt) / 1_000) })),
              ...(attachment && !group ? { attachment } : {}),
              ...(statusReply ? { statusReply } : {}),
              ...(turnImage ? { image: turnImage } : {}),
              // Private chats: the server notes their message now and the bot records only what it really sends.
              ...(!group ? { deferReply: true } : {}),
              // Groups: who is speaking, so their own memory and files can help them (and only them).
              ...(group && speakerIds.length ? { speaker: { id: speakerIds[0], aliases: speakerIds.slice(1, 5) } } : {}),
              ...(group?.addressed ? { addressed: true } : {}),
            }, turnImage ? 75_000 : undefined, conversationController?.signal).catch(() => null);
            if (conversationController?.signal.aborted) {
              // Overtaken mid-answer: the next reply picks these up.
              activeConversationTurns.holdUnanswered(jid, [...earlier, ownText]);
              return;
            }
            conversationDecisionReturned = turn !== null;
          }
          if (conversationDecisionReturned && !group && inboxKey) inboxTurnsWithConversationContext.add(inboxKey);
          if (turn) {
            checkSettings = turn.settings;
            // First time they message Ava: after her answer (or once a check finishes), say what she can do.
            if (turn.firstContact && !group) {
              const controller = new AbortController();
              const controllers = scheduledWelcomes.get(jid) ?? new Set<AbortController>();
              controllers.add(controller);
              scheduledWelcomes.set(jid, controllers);
              const welcomeTask = (async () => {
                try {
                  if (!await delayUnlessAborted(4_000, controller.signal)) return;
                  await sendText(socket, jid, WELCOME_CAPABILITIES);
                  if (!controller.signal.aborted) await callServiceApi(apiUrl, apiToken, "/api/whatsapp/turn", { chatId: jid, aliases, text: "-", recordReply: WELCOME_CAPABILITIES, skipUser: true }).catch(() => undefined);
                } catch { /* onboarding is optional; the user's message has already been handled */ }
                finally {
                  controllers.delete(controller);
                  if (controllers.size === 0) scheduledWelcomes.delete(jid);
                }
              })();
              pendingChatTasks.track([jid, ...aliases], welcomeTask);
            }
            // An emoji reaction on their message, the way a friend taps 😂 (with or instead of a reply).
            if (turn.react && message.key.id) {
              try {
                await socket.sendMessage(jid, { react: { text: turn.react, key: message.key } });
                if (!group) directHandled = true;
              } catch { /* the text/sticker reply can still be delivered */ }
              if (!turn.reply && !turn.sticker) console.info("Reacted to a WhatsApp message.");
            }
            // No words needed, but a sticker fits (a laugh at a joke): just the sticker.
            if (turn.action === "ignore" && turn.sticker) {
              const sent = await sendSticker(socket, jid, turn.sticker, message);
              if (!sent && !group) await say("😄");
              if (sent) {
                if (!group) directHandled = true;
                pendingChatTasks.track([jid, ...aliases], callServiceApi(apiUrl, apiToken, "/api/whatsapp/turn", {
                  chatId: jid, aliases, text: "-", recordReply: `[Sent a ${turn.sticker} sticker]`, skipUser: true,
                }).then(() => undefined).catch(() => undefined));
              }
              return;
            }
            if (turn.action === "ignore" || (turn.action === "reply" && !turn.reply && !turn.sticker)) {
              if (group) {
                if (!turn.react) console.info("Group message needed no reply.");
              } else if (!directHandled) {
                await say("Got it 😊");
              }
              return;
            }
            if (turn.action === "reply" && group && turn.to) {
              const wanted = turn.to.toLowerCase();
              const target = [...(groupRecent.get(jid) ?? [])].reverse().find((entry) => !entry.mine && entry.id && entry.participant
                && entry.user !== bareUserId(group.sender ?? "") && nameMatchScore(wanted, entry.name) > 1);
              if (target) replyQuote = { key: { remoteJid: jid, fromMe: false, id: target.id, participant: target.participant }, message: { conversation: target.text } } as WAMessage;
            }
            if (turn.action === "reply") {
              // Short separate bubbles, the way people text. (The server turns a reply about an unchecked link into a check.)
              const bubbles = splitBubbles(turn.reply);
              const sent: string[] = [];
              for (const [index, bubble] of bubbles.entries()) {
                if (conversationController?.signal.aborted) return;
                if (index > 0) showTypingIn();
                await say(bubble);
                sent.push(bubble);
              }
              if (!group && sent.length && !conversationController?.signal.aborted) {
                await callServiceApi(apiUrl, apiToken, "/api/whatsapp/turn", {
                  chatId: jid, aliases, text: "-", recordReply: `${sent.join("\n")}${turn.sticker ? `\n[Sent a ${turn.sticker} sticker]` : ""}`, skipUser: true,
                }).catch(() => undefined);
              }
              if (turn.sticker && sent.length === bubbles.length) {
                const stickerSent = await sendSticker(socket, jid, turn.sticker, message).catch(() => false);
                if (!group) directHandled = true;
                else if (stickerSent) recordAssistantTurn(jid, [], `[Sent a ${turn.sticker} sticker]`);
              }
              console.info(sent.length === bubbles.length ? "Sent a conversational WhatsApp reply." : `Cut a reply short (${sent.length}/${bubbles.length}): they sent something new.`);
              return;
            }
            if (turn.action === "save_file") {
              const mediaKey = group ? `${jid}|${bareUserId(group.sender ?? "")}` : jid;
              const saveMedia = media && Date.now() - media.at < RECENT_MEDIA_MS ? media : undefined;
              const savedBefore = recentlySavedMedia.get(mediaKey);
              const recentlySavedLabel = savedBefore && Date.now() - savedBefore.at < RECENT_MEDIA_MS ? savedBefore.label : undefined;
              const saveDisposition = fileSaveDisposition(
                isExplicitFileSaveRequest(currentUserText), Boolean(saveMedia), recentlySavedLabel,
              );
              if (saveDisposition === "ignore") {
                // Recent group context can contain an old save request. Never act on it again.
                if (turn.reply) await say(turn.reply);
                else if (currentUserText.trim() || saveMedia) await say(staleSaveReply(currentUserText, Boolean(saveMedia)));
                else console.info("Ignored a stale save-file action that the current message did not request.");
                return;
              }
              if (saveDisposition === "already-saved") {
                await say(`I already kept "${recentlySavedLabel}" for you. Ask me to send it whenever you need it, or send another photo if you meant a different one.`);
                return;
              }
              if (saveDisposition === "needs-file" || !saveMedia) {
                await say("I don't see a recent photo or file attached here. Send it in this chat and tell me to keep it.");
                return;
              }
              if (group && !speakerIds.length) {
                await say("I couldn't tell who asked me to keep that file. Please tag me again with the photo.");
                return;
              }
              const saveKey = `${mediaKey}|${saveMedia.message.key.id ?? saveMedia.at}`;
              if (!fileSaveTasks.begin(saveKey)) {
                await say("I'm already keeping that one for you.");
                return;
              }
              const [label, tags = ""] = (turn.claimToCheck || media?.caption || "file").split(/\s*\|\s*/, 2);
              // In a group the file is kept for the person who asked, in their own private files.
              try {
                await say("I'll keep that for you.");
              } catch (error) {
                fileSaveTasks.complete(saveKey);
                throw error;
              }
              if (!group) directHandled = true;
              startSavedFileUpload(socket, group ? speakerIds[0]! : jid, group ? speakerIds.slice(1) : aliases, label || "file", say,
                splitTags(tags), mediaKey, jid, saveMedia, saveKey);
              return;
            }
            if (turn.action === "get_file") {
              // In a group: only the speaker's own files, sent there because they asked just now.
              const ownerIds = group ? speakerIds : [jid, ...aliases];
              if (!ownerIds.length) { await say("I couldn't match this chat to saved files."); return; }
              await say("Lemme pull that up for you.");
              if (!group) directHandled = true;
              if (fastFileMatch) {
                pendingChatTasks.track([jid, ...aliases], callServiceApi(apiUrl, apiToken, "/api/whatsapp/turn", {
                  chatId: jid, aliases, text: group ? `${group.name}: ${text}` : text, recordReply: "Lemme pull that up for you.",
                }).then(() => undefined).catch(() => undefined));
              } else {
                recordAssistantTurn(ownerIds[0]!, ownerIds.slice(1), "Lemme pull that up for you.");
                recordAssistantTurn(jid, [], "Lemme pull that up for you.");
              }
              startSavedFileRetrieval(socket, ownerIds[0]!, ownerIds.slice(1), turn.claimToCheck || "all", say, jid, message,
                group ? ownerIds[0] : undefined, fastFileMatch, isExplicitFileResend(currentUserText));
              return;
            }
            if (turn.action === "message_contact") {
              if (group) await prepareContactMessage(speakerIds[0] ?? jid, speakerIds.slice(1), turn.claimToCheck, message.pushName ?? "", say, { group: jid, tagged: group.tagged ?? [], key: `${jid}|${bareUserId(group.sender ?? "")}` });
              else await prepareContactMessage(jid, aliases, turn.claimToCheck, message.pushName ?? "", say);
              return;
            }
            if (turn.action === "rename_file" || turn.action === "delete_file") {
              const owner = group ? speakerIds : [jid, ...aliases];
              if (owner.length) await manageSavedFile(owner[0]!, owner.slice(1), turn.action === "rename_file" ? "rename" : "delete", turn.claimToCheck, say);
              return;
            }
            if (turn.action === "search") {
              startCheck(turn.claimToCheck || text, "search");
              return;
            }
            claimToCheck = turn.action === "investigate" && turn.claimToCheck ? turn.claimToCheck : text;
            if (collectHttpUrls(text).length > 0 && collectHttpUrls(claimToCheck).length === 0) claimToCheck = `${claimToCheck}\n${collectHttpUrls(text).join("\n")}`;
          } else {
            console.warn("Conversation memory unavailable; using the fixed reply paths.");
            const stillChecking = activeChecks.get(jid) ?? [];
            if (stillChecking.length && !looksCheckable(text)) {
              await say(`I'm still ${plainProgressStage(stillChecking[0]!.stage)} for you 🙏 I'll send the answer here as soon as it's ready.`);
              return;
            }
            // Without the model we can't tell chat from a claim, so only check what clearly looks checkable.
            if (stickerNote && !parsed.text) {
              // A sticker is a reaction, never something to fact-check.
              const mood = stickerNote.match(/\(([a-z\- ]{2,30})\)/i)?.[1];
              if (mood) {
                try {
                  const sent = await sendSticker(socket, jid, mood, message);
                  if (sent && !group) directHandled = true;
                  else if (!sent && !group) await say("😄");
                }
                catch { await say("😄"); }
              }
              else await say("😄");
              return;
            }
            // In a group, "text" carries notes and the thread: only what they said counts, and chatter
            // gets silence, not a "say it again".
            const ownWords = group ? (group.fileRequestText ?? "").trim() : text;
            if (!looksCheckable(ownWords)) {
              if (group) { console.info("Group message skipped: the chat model is unavailable and it isn't something to check."); return; }
              await say("Sorry, I didn't quite catch that. Could you say it again? If it's a message or link you want me to check, just send it over.");
              return;
            }
            claimToCheck = ownWords;
          }

          startCheck(claimToCheck);
        } catch (error) {
          if (conversationController?.signal.aborted) {
            console.info("Recalibrating a WhatsApp reply around a newer message in the same chat.");
            return;
          }
          console.warn(`WhatsApp message failed after ${Math.round((Date.now() - startedAt) / 1_000)}s: ${error instanceof Error ? error.message.slice(0, 200) : "unknown error"}`);
          await say(`I couldn’t complete the check just now. Please try again shortly, or check it on ${siteConfig.url}.`);
          console.info("Sent a WhatsApp fallback response.");
        } finally {
          if (conversationController) activeConversationTurns.finish(jid, conversationController);
          clearInterval(typingTimer);
          if (!checkStarted) await finishExchange(startedAt);
        }
      })
      .catch(() => undefined)
      .finally(() => {
        if (chatTails.get(jid) === chatTail) chatTails.delete(jid);
      });
    chatTails.set(jid, chatTail);
    // Keep the outer arrival-order lane occupied until this chat's message is actually handled.
    await chatTail;
    return checkStarted ? "checking" : directHandled ? "complete" : "retry";
  };

  const queueDirectMessage = (
    socket: WASocket,
    jid: string,
    message: WAMessage,
    group?: GroupDirectContext,
    inboxKey?: string,
  ): boolean => {
    if (inboxKey && activeInboxWork.has(inboxKey)) return true;
    if (queueDepth >= MAX_QUEUED_MESSAGES) {
      console.warn("WhatsApp inbox queue is full; incoming request left unprocessed.");
      if (!group && limitNoticeSent.take(jid)) {
        void sendText(socket, jid, "I've got a few chats to catch up on, so I may be a little slow. I'll reply as soon as I can 🙏").catch(() => undefined);
      }
      return false;
    }
    if (inboxKey && !activeInboxWork.claim(inboxKey)) return true;
    const queued = directWorkQueue.enqueue(jid, async () => {
      if (!group && dmInbox?.isForgottenMessage(jid, Date.now() - ageMs(message))) return "complete" as const;
      if (inboxKey && dmInbox) await dmInbox.noteAttempt(inboxKey).catch((error: unknown) => {
        console.warn(`WhatsApp DM recovery attempt could not be recorded: ${error instanceof Error ? error.message.slice(0, 140) : "unknown error"}`);
      });
      // Sticker review can involve a media download and a vision call. Let later group messages
      // use the conversation lane while Ava keeps showing typing for this quoted sticker reply.
      if (group?.sticker && !inboxKey) {
        runFileTask(socket, jid,
          async () => { await processDirectMessage(socket, jid, message, group); },
          async (error) => {
            console.warn(`A WhatsApp group sticker reply failed: ${error instanceof Error ? error.message.slice(0, 160) : "unknown error"}`);
            await sendText(socket, jid, "I saw that sticker 😄", message).catch(() => undefined);
          });
        return "complete" as const;
      }
      try {
        return await processDirectMessage(socket, jid, message, group, inboxKey, conversationGeneration);
      } catch (error) {
        console.warn(`WhatsApp DM processing failed: ${error instanceof Error ? error.message.slice(0, 160) : "unknown error"}`);
        return "retry" as const;
      }
    });
    if (!queued.accepted) {
      if (inboxKey) activeInboxWork.release(inboxKey);
      console.warn("WhatsApp inbox queue is full; incoming request left unprocessed.");
      return false;
    }
    // Reserve arrival order before any media/preprocessing wait; a newer DM can replace an
    // unfinished draft even if that draft has not reached its model call yet.
    const conversationGeneration = !group
      ? activeConversationTurns.reserve(jid, { inboxKey, messageId: message.key.id ?? undefined })
      : undefined;
    queueDepth += 1;
    chatWork.set(jid, (chatWork.get(jid) ?? 0) + 1);
    // Typing starts on arrival, including while an earlier item is still being prepared.
    void socket.sendPresenceUpdate("composing", jid).catch(() => undefined);
    void queued.done
      .then(async (outcome) => {
        if (!inboxKey || !dmInbox || outcome === "checking") return;
        try {
          if (outcome === "complete") {
            await dmInbox.complete(inboxKey);
            if (message.key.id) await dmActivity?.markHandled(jid, message.key.id);
            if (inboxTurnsWithConversationContext.delete(inboxKey)) {
              for (const older of activeConversationTurns.takeSuperseded(jid)) {
                if (older.inboxKey) await dmInbox.complete(older.inboxKey);
                if (older.messageId) await dmActivity?.markHandled(jid, older.messageId);
              }
            }
          }
          else await dmInbox.reschedule(inboxKey);
        } catch (error) {
          console.warn(`WhatsApp DM recovery state could not be updated: ${error instanceof Error ? error.message.slice(0, 140) : "unknown error"}`);
        }
        activeInboxWork.release(inboxKey);
      })
      .catch(() => {
        if (inboxKey) activeInboxWork.release(inboxKey);
        console.warn(group ? "A WhatsApp group mention could not be processed." : "A WhatsApp message could not be processed.");
      })
      .finally(() => {
        if (conversationGeneration !== undefined) activeConversationTurns.releaseReservation(jid, conversationGeneration);
        queueDepth = Math.max(0, queueDepth - 1);
        const work = (chatWork.get(jid) ?? 1) - 1;
        if (work > 0) chatWork.set(jid, work);
        else {
          chatWork.delete(jid);
          if (!activeChecks.get(jid)?.length && !activeFileWork.has(jid)) void socket.sendPresenceUpdate("paused", jid).catch(() => undefined);
        }
      });
    return true;
  };

  const stop = () => {
    if (stopping) return;
    stopping = true;
    scanQueue.stop();
    activeSocket?.end(undefined);
  };
  const handleSignals = options.handleSignals ?? true;
  options.registerStop?.(stop);
  if (handleSignals) {
    process.once("SIGINT", stop);
    process.once("SIGTERM", stop);
  }

  scanQueue.start();
  console.log(`WhatsApp chat work is limited to ${MAX_CONCURRENT_CHATS} simultaneous chats with up to ${MAX_QUEUED_MESSAGES} queued messages.`);
  console.log(`Scanning new WhatsApp messages every ${Math.round(scanIntervalMs / 1_000)} seconds.`);
  let presenceTimer: NodeJS.Timeout | undefined;
  let proactiveTimer: NodeJS.Timeout | undefined;
  let contactTimer: NodeJS.Timeout | undefined;
  // In a DM, quote the message being answered once, not on every bubble: quote again only when the
  // answer moves to another message or they've sent something since, so it's clear what it answers.
  const dmQuoted = new Map<string, { id: string; at: number }>();
  const dmInboundAt = new Map<string, number>();
  const dmQuote = <T extends { key: { id?: string | null } }>(chat: string, source: T): T | undefined => {
    const id = source.key.id ?? "";
    const last = dmQuoted.get(chat);
    if (id && last && last.id === id && (dmInboundAt.get(chat) ?? 0) <= last.at) return undefined;
    dmQuoted.set(chat, { id, at: Date.now() });
    if (dmQuoted.size > 5_000) dmQuoted.delete(dmQuoted.keys().next().value as string);
    if (dmInboundAt.size > 5_000) dmInboundAt.delete(dmInboundAt.keys().next().value as string);
    return quoteSourceMessage(source);
  };
  // When each person last typed to Ava in a group, to pair a sticker with the message sent beside it.
  const lastGroupTextAt = new Map<string, number>();
  const unreadable = new Map<string, number>();
  let unreadableTimer: NodeJS.Timeout | undefined;
  let recoveryTimer: NodeJS.Timeout | undefined;
  let initialRecoveryTimer: NodeJS.Timeout | undefined;
  let unattendedRecoveryTimer: NodeJS.Timeout | undefined;
  let initialUnattendedRecoveryTimer: NodeJS.Timeout | undefined;
  let proactiveBusy = false;
  let lastStatusLookAt = 0;
  let lastQuietLookAt = 0;
  const followUpsEnabled = process.env.WHATSAPP_FOLLOWUPS?.trim() !== "off";
  const statusPostsEnabled = process.env.WHATSAPP_STATUS_POSTS?.trim() !== "off";
  // One-off announcement (WHATSAPP_BROADCAST=<id>), sent once per chat Ava has talked to.
  const broadcast = findBroadcast(process.env.WHATSAPP_BROADCAST);
  let broadcastRunning = false;
  const runBroadcast = async (socket: WASocket): Promise<void> => {
    if (!broadcast || !sessionStore || broadcastRunning) return;
    broadcastRunning = true;
    try {
      const progressKey = `broadcast-${broadcast.id}`;
      const done = new Set(((await sessionStore.read(progressKey)) as string[] | null) ?? []);
      const groupIds = Object.keys(await socket.groupFetchAllParticipating().catch(() => ({})));
      const candidates = [...new Set([...candidateChatIds(await sessionStore.keysWithPrefix("session-")), ...candidateChatIds(await sessionStore.keysWithPrefix("sender-key-")), ...groupIds])];
      const { jids } = await callServiceApi<{ jids: string[] }>(apiUrl, apiToken, "/api/whatsapp/broadcast/targets", { jids: candidates }, 60_000);
      const pending = jids.filter((jid) => !done.has(jid));
      console.info(`Broadcast "${broadcast.id}": ${jids.length} chats, ${pending.length} still to send.`);
      for (const jid of pending) {
        if (stopping || status.state !== "connected") break;
        try {
          for (const text of broadcast.messages) {
            void socket.sendPresenceUpdate("composing", jid).catch(() => undefined);
            await delay(2_000);
            await sendText(socket, jid, text);
          }
          done.add(jid);
          await sessionStore.writeMany([[progressKey, [...done]]]);
        } catch {
          console.warn("A broadcast message could not be sent.");
        }
        await delay(4_000 + Math.floor(Math.random() * 4_000)); // spread out, so it doesn't look like spam
      }
      console.info(`Broadcast "${broadcast.id}" finished: sent to ${done.size} chats.`);
    } catch (error) {
      console.warn(`Broadcast failed: ${error instanceof Error ? error.message.slice(0, 200) : "unknown"}`);
    } finally {
      broadcastRunning = false;
    }
  };

  /** Being proactive: send check-ins that are due, and post scam alerts / daily tips to Status. */
  const proactiveTick = async (socket: WASocket): Promise<void> => {
    if (proactiveBusy || stopping || status.state !== "connected") return;
    proactiveBusy = true;
    try {
      // Every few hours: plan a check-in for people who went quiet a day or two after a real chat.
      if (followUpsEnabled && sessionStore && Date.now() - lastQuietLookAt > 3 * 60 * 60_000) {
        lastQuietLookAt = Date.now();
        const candidates = [...new Set(candidateChatIds(await sessionStore.keysWithPrefix("session-").catch(() => [] as string[])))].filter((id) => !isGroupJid(id));
        const planned = candidates.length
          ? await callServiceApi<{ planned: number }>(apiUrl, apiToken, "/api/whatsapp/followups/quiet", { jids: candidates.slice(0, 5_000) }, 60_000).catch(() => null)
          : null;
        if (planned?.planned) console.info(`Planned ${planned.planned} check-in(s) for chats that went quiet.`);
      }
      if (followUpsEnabled) {
        const due = await callServiceApi<{ items: Array<{ id: string; jid: string; isGroup: boolean; messages: string[] }> }>(
          apiUrl, apiToken, "/api/whatsapp/followups/due", { limit: 5 }, 90_000,
        ).catch(() => ({ items: [] }));
        for (const item of due.items) {
          let sent = false;
          try {
            for (const text of item.messages) {
              void socket.sendPresenceUpdate("composing", item.jid).catch(() => undefined);
              await delay(1_500);
              await sendText(socket, item.jid, text);
            }
            sent = true;
            console.info(`Sent a proactive check-in to a ${item.isGroup ? "group" : "private chat"}.`);
          } catch {
            console.warn("A proactive check-in could not be sent.");
          } finally {
            void socket.sendPresenceUpdate("paused", item.jid).catch(() => undefined);
          }
          await callServiceApi(apiUrl, apiToken, "/api/whatsapp/followups/done", { id: item.id, jid: item.jid, sent, messages: item.messages }).catch(() => undefined);
        }
      }
      if (statusPostsEnabled && Date.now() - lastStatusLookAt > 15 * 60_000) {
        lastStatusLookAt = Date.now();
        const next = await callServiceApi<{ post: { id: string; kind: string; caption: string; imageBase64: string } | null; audience?: string[] }>(
          apiUrl, apiToken, "/api/whatsapp/status/next", {}, 120_000,
        ).catch(() => null);
        if (next?.post) await postToStatus(socket, next.post, next.audience ?? []);
      }
    } finally {
      proactiveBusy = false;
    }
  };
  const postToStatus = async (socket: WASocket, post: { id: string; kind: string; caption: string; imageBase64: string }, audience: string[]): Promise<void> => {
    // Status goes to the people who have messaged Ava (and her own devices), addressed by LID.
    const viewers = [...new Set(audience.filter((jid) => /^\d{7,16}@(s\.whatsapp\.net|lid)$/.test(jid)))].slice(0, 500);
    if (viewers.length === 0) { console.info("Status post skipped: no viewers yet."); return; }
    let messageId: string | null = null;
    const attempt = async (content: AnyMessageContent, label: string): Promise<"posted" | "rejected" | "unknown"> => {
      try {
        const sent = await postStatusByLid(socket, content, viewers);
        messageId = sent.id;
        console.info(`Posted a ${post.kind === "alert" ? "scam alert" : "safety tip"} (${label}) to WhatsApp Status for ${sent.viewers} people (${sent.devices} devices).`);
        return "posted";
      } catch (error) {
        console.warn(`WhatsApp Status post (${label}) failed: ${describeWaError(error)}`);
        return error instanceof StatusAckError && error.outcome === "unknown" ? "unknown" : "rejected";
      }
    };
    // Baileys' own Status send (phone-number ids), confirmed by WhatsApp's acknowledgement: the backup route.
    const nativeAttempt = async (content: AnyMessageContent, label: string): Promise<"posted" | "rejected" | "unknown"> => {
      const id = generateMessageIDV2(socket.user?.id);
      const waiter = createStatusAckWaiter(socket.ws, id);
      try {
        const me = jidNormalizedUser(socket.user!.id);
        await socket.sendMessage("status@broadcast", content, { statusJidList: [...new Set([...viewers.filter((jid) => jid.endsWith("@s.whatsapp.net")), me])], messageId: id });
        await waiter.promise;
        messageId = id;
        console.info(`Posted a ${post.kind === "alert" ? "scam alert" : "safety tip"} (${label}, standard route) to WhatsApp Status.`);
        return "posted";
      } catch (error) {
        waiter.cancel();
        console.warn(`WhatsApp Status post (${label}, standard route) failed: ${describeWaError(error)}`);
        return error instanceof StatusAckError && error.outcome === "unknown" ? "unknown" : "rejected";
      }
    };
    const photoLid = await attempt({ image: Buffer.from(post.imageBase64, "base64"), caption: post.caption }, "photo");
    const photo = photoLid === "rejected" ? await nativeAttempt({ image: Buffer.from(post.imageBase64, "base64"), caption: post.caption }, "photo") : photoLid;
    // If WhatsApp explicitly refuses the photo, a text Status still gets the tip out. A missing
    // acknowledgement is unknown; retrying then could create a duplicate if WhatsApp accepted it.
    const result = photo === "posted" ? "posted"
      : photo === "unknown" ? "unknown"
        : await attempt({ text: post.caption.slice(0, 650), backgroundColor: "#0B3D2E", font: 1 } as AnyMessageContent, "text");
    const ok = result === "posted";
    if (result === "unknown") console.warn("WhatsApp did not confirm the Status post; it will not be recorded as posted or retried immediately.");
    await callServiceApi(apiUrl, apiToken, "/api/whatsapp/status/posted", { id: post.id, messageId, ok }).catch(() => undefined);
  };

  // After a deploy that changes how Status is sent, one private test post (only Ava's own phone gets it)
  // tells us at once whether WhatsApp accepts the format, instead of waiting for the next daily tip.
  const STATUS_SELF_TEST_VERSION = "lid-media-noaddr-1";
  const statusSelfTest = async (socket: WASocket): Promise<void> => {
    if (!sessionStore || !statusPostsEnabled) return;
    if ((await sessionStore.read("status-self-test").catch(() => null)) === STATUS_SELF_TEST_VERSION) return;
    await sessionStore.writeMany([["status-self-test", STATUS_SELF_TEST_VERSION]]).catch(() => undefined);
    try {
      const sent = await postStatusByLid(socket, { text: "✅ Status check: Ava can post here. Only this phone received this one; you can delete it.", backgroundColor: "#0B3D2E", font: 1 } as AnyMessageContent, [], { selfOnly: true });
      console.info(`Status self-test accepted by WhatsApp (${sent.devices} own devices).`);
      // The real posts failed until this fix, so post today's tip now rather than waiting for tomorrow.
      const next = await callServiceApi<{ post: { id: string; kind: string; caption: string; imageBase64: string } | null; audience?: string[] }>(
        apiUrl, apiToken, "/api/whatsapp/status/next", { force: "tip" }, 120_000,
      ).catch(() => null);
      if (next?.post) await postToStatus(socket, next.post, next.audience ?? []);
    } catch (error) {
      console.warn(`Status self-test failed: ${describeWaError(error)}`);
    }
  };

  // On 21 Dec a blind save renamed contacts already in Ava's address book. This reads WhatsApp's own
  // contact history and works out each contact's name from before that save. CONTACT_RESTORE_APPLY
  // decides whether it only reports (counts, no names) or also puts the names back.
  const CONTACT_RESTORE_VERSION = "2026-12-21-v1";
  const CONTACT_RESTORE_APPLY = true;
  const CONTACT_RESTORE_CUTOFF = Date.parse("2026-12-21T21:04:00Z");
  const contactRestore = async (socket: WASocket): Promise<void> => {
    if (!sessionStore) return;
    const doneKey = `contact-restore-${CONTACT_RESTORE_APPLY ? "apply" : "dry"}`;
    if ((await sessionStore.read(doneKey).catch(() => null)) === CONTACT_RESTORE_VERSION) { contactRestoreDone = true; return; }
    await sessionStore.writeMany([[doneKey, CONTACT_RESTORE_VERSION]]).catch(() => undefined);
    try {
      await contactBook.load();
      const touched = contactBook.all().filter((record) => record.pn && (record.savedAt ?? 0) >= CONTACT_RESTORE_CUTOFF).map((record) => record.pn!);
      const history = await readContactHistory(socket);
      const before = history.changes.filter((change) => change.at > 0 && change.at < CONTACT_RESTORE_CUTOFF).length;
      const plan = planContactRestore(history.changes, touched, CONTACT_RESTORE_CUTOFF, history.snapshotVersion, (name) => /^Is It Real user \d{4}$/.test(name));
      console.info(`Contact restore ${CONTACT_RESTORE_APPLY ? "run" : "dry run"}: ${touched.length} contacts Ava saved; history has ${history.changes.length} changes (${before} from before the save, snapshot v${history.snapshotVersion ?? "none"}, latest v${history.latestVersion}). Old name found for ${plan.restore.length}, Ava-made placeholder contacts ${plan.remove.length}, real-name new contacts ${plan.keep}, unknown ${plan.unknown}.`);
      if (!CONTACT_RESTORE_APPLY) return;
      let restored = 0;
      let removed = 0;
      for (const item of plan.restore) {
        await socket.addOrEditContact(item.jid, item.action).then(() => { restored += 1; }, (error) => console.warn(`A contact name could not be restored: ${describeWaError(error)}`));
        await delay(1_500);
      }
      for (const jid of plan.remove) {
        await socket.removeContact(jid).then(() => {
          removed += 1;
          // They can be saved again later, properly, under their own name.
          const record = contactBook.find(jid);
          if (record) contactBook.update(record, { savedAt: undefined, savedName: undefined });
        }, (error) => console.warn(`A placeholder contact could not be removed: ${describeWaError(error)}`));
        await delay(1_500);
      }
      await contactBook.flush().catch(() => undefined);
      console.info(`Contact restore finished: ${restored} names put back, ${removed} placeholder contacts removed.`);
    } catch (error) {
      console.warn(`Contact restore failed: ${describeWaError(error)}`);
    } finally {
      contactRestoreDone = true;
      addressBookAt = 0;
    }
  };

  // Saving numbers, the one-time group intro and the weekly "save my number" ask run on their own
  // timer so a slow, spaced-out batch never delays reminders.
  let contactBusy = false;
  let contactSavingBroken = false;
  let contactRestoreDone = false;
  // Who is already in Ava's address book (phone or LID digits), from WhatsApp's own contact sync.
  let addressBook: Set<string> | null = null;
  let addressBookAt = 0;
  let lastOutreachAt = 0;
  let backfilledAudience = false;
  let learnedDmNames = false;
  // One-off messages queued by the team (e.g. an apology after a fix), in the session store under
  // "outbox-once". Each entry names the memory owner of its one chat; the server resolves that to a
  // chat the bot can see and has Ava's model write the text. An entry is taken off the queue before
  // sending, so it goes out at most once.
  let outboxBusy = false;
  const sendOutbox = async (socket: WASocket): Promise<void> => {
    if (!sessionStore || outboxBusy || isQuietHours()) return;
    outboxBusy = true;
    try {
      const queue = await sessionStore.read("outbox-once").catch(() => null) as Array<{ id: string; ownerUserId?: string; chatJid?: string; brief: string; text?: string; createdAt: string; groupOnly?: boolean; attempts?: number }> | null;
      if (!Array.isArray(queue) || !queue.length) return;
      const [entry, ...rest] = queue;
      await sessionStore.writeMany([["outbox-once", rest.length ? rest : null]]);
      if ((!entry?.ownerUserId && !entry?.chatJid) || !entry.brief || Date.now() - Date.parse(entry.createdAt) > 24 * 60 * 60_000) {
        console.warn("Dropped an expired or malformed one-off message.");
        return;
      }
      const chats = Object.keys(await socket.groupFetchAllParticipating().catch(() => ({})));
      if (!entry.groupOnly) chats.push(...(await sessionStore.keysWithPrefix("session-").catch(() => [] as string[])).map((key) => key.slice("session-".length)).filter((id) => id.includes("@")));
      let composed: { jid: string; text: string };
      try {
        composed = await callServiceApi<{ jid: string; text: string }>(apiUrl, apiToken, "/api/whatsapp/outbox", { ...(entry.ownerUserId ? { ownerUserId: entry.ownerUserId } : {}), ...(entry.chatJid ? { chatJid: entry.chatJid } : {}), brief: entry.brief, ...(entry.text ? { text: entry.text } : {}), jids: [...new Set(chats)].slice(0, 5_000) }, 90_000);
      } catch (error) {
        // Nothing was sent: put it back for another try, at most three in all.
        const attempts = (entry.attempts ?? 0) + 1;
        if (attempts < 3) await sessionStore.writeMany([["outbox-once", [...rest, { ...entry, attempts }]]]);
        console.warn(`A one-off message could not be prepared (attempt ${attempts}): ${error instanceof Error ? error.message.slice(0, 120) : "unknown error"}`);
        return;
      }
      if (entry.groupOnly && !isGroupJid(composed.jid)) { console.warn("A group-only one-off message resolved to a private chat; not sent."); return; }
      await sendText(socket, composed.jid, composed.text);
      await sessionStore.writeMany([[`outbox-sent-${entry.id}`, { at: new Date().toISOString(), group: isGroupJid(composed.jid), text: composed.text }]]);
      console.info(`Sent a one-off message (${entry.id}) to the ${isGroupJid(composed.jid) ? "group" : "chat"} it was queued for.`);
    } catch (error) {
      console.warn(`One-off message failed: ${error instanceof Error ? error.message.slice(0, 120) : "unknown error"}`);
    } finally {
      outboxBusy = false;
    }
  };

  const contactWork = async (socket: WASocket): Promise<void> => {
    if (contactBusy || stopping || status.state !== "connected") return;
    contactBusy = true;
    try {
      await contactBook.load();
      if (!backfilledAudience) {
        const known = await callServiceApi<{ people: Array<{ jid: string; lastSeenAt: number }> }>(apiUrl, apiToken, "/api/whatsapp/status/audience", {}).catch(() => null);
        if (known) {
          backfilledAudience = true;
          for (const person of known.people) contactBook.noteKnown(person.jid, person.lastSeenAt);
        }
      }
      // Names for people known only by number: the WhatsApp display name on their recent DMs.
      if (!learnedDmNames && sessionStore) {
        learnedDmNames = true;
        let learned = 0;
        const keys = await sessionStore.keysWithPrefix("dm-activity-").catch(() => [] as string[]);
        for (let index = 0; index < keys.length; index += 100) {
          const values = await sessionStore.readMany(keys.slice(index, index + 100)).catch(() => new Map<string, unknown>());
          for (const value of values.values()) {
            const messages = (value as { messages?: Array<{ direction?: string; message?: WAMessage }> } | null)?.messages ?? [];
            const latest = [...messages].reverse().find((item) => item.direction === "inbound" && item.message?.pushName && item.message.key);
            if (!latest?.message) continue;
            const ids = personIds(latest.message.key as Parameters<typeof personIds>[0]);
            if (contactBook.learnName(ids, latest.message.pushName ?? undefined)) learned += 1;
          }
        }
        if (learned) console.info(`Learned the WhatsApp names of ${learned} people from their recent messages.`);
      }
      const now = Date.now();
      // Never save blind: refresh the address book first, and never touch a contact that is already there.
      if (!contactSavingBroken && contactRestoreDone && now - addressBookAt > 6 * 60 * 60_000) {
        try {
          addressBook = currentContacts((await readContactHistory(socket)).changes);
          addressBookAt = now;
        } catch (error) {
          addressBook = null;
          console.warn(`Could not read Ava's address book: ${describeWaError(error)}`);
        }
      }
      const book = addressBook;
      if (!contactSavingBroken && book) {
        const inBook = (pn: string) => book.has(bareUser(pn));
        for (const record of contactBook.all().filter((item) => needsSaving(item, inBook, now)).slice(0, 5)) {
          const name = record.name!;
          try {
            await socket.addOrEditContact(record.pn!, { fullName: name, firstName: name.split(" ")[0], saveOnPrimaryAddressbook: true, pnJid: record.pn, ...(record.lid ? { lidJid: record.lid } : {}) });
            contactBook.update(record, { savedAt: Date.now(), savedName: name, saveFailedAt: undefined });
            book.add(bareUser(record.pn!));
            console.info("Saved a contact to Ava's address book.");
          } catch (error) {
            contactBook.update(record, { saveFailedAt: Date.now() });
            const reason = describeWaError(error);
            console.warn(`Could not save a contact: ${reason}`);
            if (/app state key/i.test(reason)) { contactSavingBroken = true; console.warn("Contact saving is off until the next restart: this linked device has no app-state key yet."); break; }
          }
          await delay(2_000);
        }
      }
      // Intros and weekly asks: daytime only, a few at a time, spaced out so it never looks like a blast.
      if (!isQuietHours() && now - lastOutreachAt > 20 * 60_000) {
        lastOutreachAt = now;
        const me = socket.user?.id ? bareUser(socket.user.id) : "";
        const due: Array<{ record: ContactRecord; kind: "intro" | "nudge" }> = [];
        for (const record of contactBook.all()) {
          // Never a hello or a "save my number" to another bot (one was already counted as a friend).
          if (record.name && botSignals({ name: record.name, text: "" }).length) continue;
          if (dueForIntro(record, now)) due.push({ record, kind: "intro" });
          else if (dueForNudge(record, now)) due.push({ record, kind: "nudge" });
        }
        for (const { record, kind } of due.slice(0, 6)) {
          if (stopping || status.state !== "connected") break;
          const to = record.pn ?? record.lid;
          if (!to) continue;
          const text = kind === "intro"
            ? introMessage(record.name, record.groupJid ? await groupName(socket, record.groupJid).catch(() => undefined) : undefined)
            : nudgeMessage(record.name);
          try {
            void socket.sendPresenceUpdate("composing", to).catch(() => undefined);
            await delay(2_000);
            const sentTo = await sendFirstMessage(socket, to, text, record.pn && record.lid ? (to === record.pn ? record.lid : record.pn) : undefined);
            if (me) await socket.sendMessage(sentTo, { contacts: { displayName: "Ava - Is It Real", contacts: [{ vcard: avaVcard(me) }] } });
            contactBook.update(record, kind === "intro" ? { introAt: Date.now() } : { nudges: [...record.nudges, Date.now()] });
            recordAssistantTurn(to, [record.pn, record.lid].filter((id): id is string => Boolean(id) && id !== to), kind === "intro"
              ? `(I messaged them privately for the first time after we chatted in a group.)\n${text}`
              : `(Weekly reminder I sent, asking them to save my number so they can see my Status.)\n${text}`);
            console.info(kind === "intro" ? "Sent a one-time intro DM to someone from a group." : "Asked someone to save Ava's number.");
          } catch (error) {
            console.warn(`Could not send a ${kind}: ${describeWaError(error)}`);
            if (kind === "intro") contactBook.update(record, { introFailures: (record.introFailures ?? 0) + 1 });
          } finally {
            void socket.sendPresenceUpdate("paused", to).catch(() => undefined);
          }
          await delay(25_000 + Math.floor(Math.random() * 20_000));
        }
      }
    } catch (error) {
      console.warn(`Contact book work failed: ${describeWaError(error)}`);
    } finally {
      await contactBook.flush().catch(() => undefined);
      contactBusy = false;
    }
  };

  const lease = sessionStore ? new SessionLease(sessionStore, `${process.env.RENDER_INSTANCE_ID || "local"}-${randomUUID()}`) : undefined;
  if (lease) {
    const acquired = await lease.acquire(() => stopping, (line) => console.log(line));
    if (acquired) console.log("This instance now owns the WhatsApp session.");
  }
  // Heartbeat: how many messages came in, every 30 minutes, so a silent outage shows in the logs.
  const inboundTally = new Map<string, number>();
  const stanzaGuard = createStanzaGuard(msgRetryCounterCache);
  setInterval(() => {
    const total = [...inboundTally.values()].reduce((sum, count) => sum + count, 0);
    console.info(total
      ? `Inbound in the last 30 minutes: ${[...inboundTally].map(([kind, count]) => `${count} ${kind}`).join(", ")}.`
      : "Inbound in the last 30 minutes: none.");
    inboundTally.clear();
    const { statusAcks, failedAcks } = stanzaGuard.takeStats();
    if (statusAcks || failedAcks) console.info(`Acknowledged ${statusAcks} Status post(s) so WhatsApp keeps delivering${failedAcks ? `; ${failedAcks} acknowledgement(s) could not be sent` : ""}.`);
  }, 30 * 60_000).unref?.();
  let reconnectDelay = 1_000;
  while (!stopping) {
    const { state, saveCreds } = sessionStore ? await useSupabaseAuthState(sessionStore) : await useMultiFileAuthState(authDirectory);
    const lookup = options.createSocket ? { version: [2, 3000, 0] as [number, number, number], isLatest: false } : await fetchLatestWaWebVersion({ timeout: 10_000 });
    const { version, source } = selectWhatsAppWebVersion(lookup);
    if (source === "live") {
      console.log(`Using live WhatsApp Web protocol revision ${version[2]}.`);
    } else {
      console.warn(`Live protocol lookup failed; using Baileys' bundled revision ${version[2]}. A 405 may continue until the lookup succeeds.`);
    }
    const socket = (options.createSocket ?? makeWASocket)({
      auth: state,
      version,
      logger: pino({ level: "silent" }),
      markOnlineOnConnect: true,
      syncFullHistory: false,
      // Ava never uses WhatsApp's history sync. With it on, Baileys holds every incoming event until an
      // app-state sync finishes, and when that sync fails (this device's app-state key is missing)
      // nothing is ever released: she looks connected but receives no messages at all.
      shouldSyncHistoryMessage: () => false,
      getMessage: async (key) => (key.id ? sentMessages.get(key.id) : undefined),
      msgRetryCounterCache: stanzaGuard.retryCache,
    });
    stanzaGuard.attach(socket as unknown as GuardedSocket);
    activeSocket = socket;
    socket.ev.on("creds.update", saveCreds);
    // Safety net: incoming events held back for over a minute are released by force, so a stuck
    // sync can never again swallow messages silently.
    let bufferedChecks = 0;
    const bufferWatch = setInterval(() => {
      if (activeSocket !== socket) { clearInterval(bufferWatch); return; }
      const buffering = (socket.ev as { isBuffering?: () => boolean }).isBuffering?.() ?? false;
      bufferedChecks = buffering ? bufferedChecks + 1 : 0;
      if (bufferedChecks >= 2) {
        console.warn("WhatsApp events were held back for over a minute; releasing them now.");
        socket.ev.flush();
        bufferedChecks = 0;
      }
    }, 30_000);
    bufferWatch.unref?.();
    socket.ev.on("connection.update", (update) => {
      if (update.qr) {
        if (!qrPageNoticePrinted) {
          console.log(`Current WhatsApp QR is available at ${qrPagePath}; open that local HTML file in your browser.`);
          qrPageNoticePrinted = true;
        }
        updateQrPage(createWhatsAppQrPage(update.qr));
        reportStatus({ state: "awaiting_qr_scan" });
        if (printQrToLogs) {
          console.log("Scan this QR from WhatsApp > Linked devices (keep these logs private):");
          qrcodeTerminal.generate(update.qr, { small: true }, (value) => console.log(value));
        }
      }
      if (update.connection === "open") {
        reconnectDelay = 1_000;
        reportStatus({ state: "connected", connectedSince: new Date().toISOString() });
        // Stay "online" so the account shows as active instead of a stale "last seen".
        void socket.sendPresenceUpdate("available").catch(() => undefined);
        clearInterval(presenceTimer);
        presenceTimer = setInterval(() => { void socket.sendPresenceUpdate("available").catch(() => undefined); }, 4 * 60_000);
        clearInterval(proactiveTimer);
        proactiveTimer = setInterval(() => { void proactiveTick(socket).catch(() => undefined); }, 60_000);
        clearInterval(contactTimer);
        contactTimer = setInterval(() => { void contactWork(socket); void sendOutbox(socket); }, 60_000);
        setTimeout(() => { void statusSelfTest(socket); }, 45_000);
        setTimeout(() => { void contactRestore(socket); }, 75_000);
        if (broadcast) setTimeout(() => { void runBroadcast(socket); }, 30_000);
        // Catch up after Baileys has replayed offline messages, then keep scanning unfinished DMs.
        clearTimeout(initialRecoveryTimer);
        clearInterval(recoveryTimer);
        initialRecoveryTimer = setTimeout(() => { void catchUp(socket); }, 20_000);
        recoveryTimer = setInterval(() => { void catchUp(socket); }, scanIntervalMs);
        clearTimeout(initialUnattendedRecoveryTimer);
        clearInterval(unattendedRecoveryTimer);
        initialUnattendedRecoveryTimer = setTimeout(() => { void scanUnattendedDms(socket); }, 60_000);
        unattendedRecoveryTimer = setInterval(() => { void scanUnattendedDms(socket); }, UNATTENDED_DM_SCAN_INTERVAL_MS);
        console.log("Scanning recent activity in all private DMs every 15 minutes (last ten messages per chat, seven-day activity window).");
        updateQrPage(createWhatsAppQrStatusPage("WhatsApp is connected. The pairing QR has been removed."));
        console.log("WhatsApp connected. Direct messages are enabled; groups are checked after an admin sends \"!isitreal on\".");
      }
      if (update.connection === "close") {
        clearTimeout(initialRecoveryTimer);
        clearInterval(recoveryTimer);
        clearTimeout(initialUnattendedRecoveryTimer);
        clearInterval(unattendedRecoveryTimer);
        const disconnectError = update.lastDisconnect?.error as Boom | undefined;
        const statusCode = disconnectError?.output?.statusCode;
        const detail = disconnectError?.message;
        updateQrPage(createWhatsAppQrStatusPage("WhatsApp disconnected. Waiting for a fresh pairing QR."));
        console.warn(`WhatsApp connection closed (status ${statusCode ?? "unknown"}${detail ? `, ${detail}` : ""}).`);
        if (statusCode === DisconnectReason.loggedOut) {
          stopping = true;
          reportStatus({ state: "logged_out", connectedSince: null });
          console.error("WhatsApp session logged out. Remove the local auth directory and scan a new QR to reconnect.");
        }
      }
    });
    // A view receipt on one of her Status posts means they have her number saved: stop asking them.
    socket.ev.on("message-receipt.update", (updates) => {
      let viewed = 0;
      for (const { key, receipt } of updates) {
        if (key.remoteJid !== "status@broadcast" || !receipt.readTimestamp || !receipt.userJid) continue;
        if (contactBook.markViewedStatus(receipt.userJid)) viewed += 1;
      }
      if (viewed) console.info(`${viewed} new ${viewed === 1 ? "person has" : "people have"} seen Ava's Status.`);
    });
    socket.ev.on("messages.upsert", ({ type, messages }) => {
      for (const message of messages) if (message.key.fromMe) rememberSent(message);
      for (const message of messages) {
        if (message.key.fromMe) continue;
        const from = message.key.remoteJid ?? "";
        const kind = from === "status@broadcast" ? "status" : isGroupJid(from) ? "group" : "DM";
        inboundTally.set(kind, (inboundTally.get(kind) ?? 0) + 1);
      }
      // Messages WhatsApp delivered but Ava could not decrypt: count them by kind (never by number),
      // so lost DMs show up in the logs instead of silently vanishing.
      for (const message of messages) {
        if (message.messageStubType !== 2 /* CIPHERTEXT */) continue;
        const from = message.key.remoteJid ?? "";
        const kind = from === "status@broadcast" ? "status" : isGroupJid(from) ? "group"
          : bareUserId(from) === bareUserId(socket.user?.id ?? "-") || bareUserId(from) === bareUserId(socket.user?.lid ?? "-") ? "own phone" : "DM";
        unreadable.set(kind, (unreadable.get(kind) ?? 0) + 1);
        if (!unreadableTimer) unreadableTimer = setTimeout(() => {
          unreadableTimer = undefined;
          console.warn(`Could not decrypt ${[...unreadable].map(([name, count]) => `${count} ${name}`).join(", ")} message(s); WhatsApp will ask the sender's phone to resend them.`);
          unreadable.clear();
        }, 30_000);
      }
      // "append" carries messages that arrived while the bot was offline or reconnecting: answer those
      // too (up to a day old), instead of leaving people unanswered.
      if (type !== "notify" && type !== "append") return;
      for (const message of messages) {
        // Keep every offline DM for the durable inbox, even when the outage lasted more than a day.
        // Very old group chatter is still ignored to avoid reviving stale group conversations.
        if (type === "append" && (message.key.fromMe || (isGroupJid(message.key.remoteJid ?? "") && ageMs(message) > 24 * 60 * 60_000))) continue;
        enqueueMessage(socket, message, type === "append");
      }
    });

    await waitForConnectionClose((onConnection) => {
      socket.ev.on("connection.update", (update) => onConnection(update.connection));
    });
    if (stopping) break;
    socket.end(undefined);
    activeSocket = undefined;
    clearInterval(presenceTimer);
    clearInterval(proactiveTimer);
    clearInterval(contactTimer);
    reportStatus({ state: "reconnecting", connectedSince: null });
    console.warn(`WhatsApp disconnected; reconnecting in ${Math.ceil(reconnectDelay / 1_000)} second(s).`);
    await delay(reconnectDelay);
    reconnectDelay = Math.min(reconnectDelay * 2, 30_000);
  }

  clearInterval(presenceTimer);
  clearInterval(proactiveTimer);
  clearTimeout(initialRecoveryTimer);
  clearInterval(recoveryTimer);
  clearTimeout(initialUnattendedRecoveryTimer);
  clearInterval(unattendedRecoveryTimer);
  activeSocket?.end(undefined);
  await lease?.release();
  await Promise.allSettled([...chatTails.values(), ...checkTails.values()]);
  await Promise.allSettled([sendTail, ...chatSendTails.values()]);
  process.removeListener("SIGINT", stop);
  process.removeListener("SIGTERM", stop);
  if (status.state !== "logged_out") reportStatus({ state: "stopped", connectedSince: null });
  updateQrPage(createWhatsAppQrStatusPage("The WhatsApp bot stopped. Restart it to generate a new QR."));
  await qrPageWriteTail;
  console.log("WhatsApp bot stopped.");
}

async function writePrivateHtml(path: string, html: string): Promise<void> {
  const temporaryPath = `${path}.tmp`;
  await writeFile(temporaryPath, html, { encoding: "utf8", mode: 0o600 });
  await chmod(temporaryPath, 0o600);
  await rename(temporaryPath, path);
  await chmod(path, 0o600);
}

async function callServiceApi<T = unknown>(apiUrl: string, token: string | undefined, path: string, body: unknown, timeoutMs = 45_000, signal?: AbortSignal): Promise<T> {
  if (!token) throw new Error("INVESTIGATION_API_TOKEN is required for WhatsApp memory.");
  const response = await fetch(new URL(sitePath(path), apiUrl), {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]) : AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) throw new Error(`${path} returned HTTP ${response.status}.`);
  return await response.json() as T;
}

async function answerStableProductQuestion(apiUrl: string, token: string | undefined, text: string): Promise<string | null> {
  if (!token || !isProductQuestionCandidate(text)) return null;
  const response = await fetch(new URL(sitePath("/api/assistant/answers"), apiUrl), {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({ question: text }),
    signal: AbortSignal.timeout(25_000),
  });
  if (response.status === 422) return null;
  if (!response.ok) throw new Error("The product answer service is unavailable.");
  const body = await response.json() as { answer?: unknown };
  if (typeof body.answer !== "string") throw new Error("The product answer service returned an invalid response.");
  return body.answer.slice(0, 6_500);
}

async function runInvestigation(
  apiUrl: string,
  token: string | undefined,
  text: string,
  onProgress: (event: { stage: string; message: string }) => void,
  settings?: { region?: string; language?: string },
): Promise<InvestigationResponse> {
  const headers = new Headers({ "content-type": "application/json", accept: "text/event-stream" });
  if (token) headers.set("authorization", `Bearer ${token}`);
  const response = await fetch(new URL(sitePath("/api/investigations"), apiUrl), {
    method: "POST",
    headers,
    body: JSON.stringify({ text, urls: collectHttpUrls(text), language: settings?.language?.slice(0, 40) || "English", region: settings?.region?.slice(0, 80) || "Nigeria" }),
    signal: AbortSignal.timeout(180_000),
  });
  if (!response.ok || !response.body) throw new Error("The investigation service is unavailable.");

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffered = "";
  let result: InvestigationResponse | undefined;
  let failure = false;
  while (true) {
    const { done, value } = await reader.read();
    buffered += decoder.decode(value, { stream: !done });
    const frames = buffered.split("\n\n");
    buffered = frames.pop() ?? "";
    for (const frame of frames) {
      const event = parseEventFrame(frame);
      if (!event) continue;
      if (event.name === "progress" && isProgressEvent(event.data)) onProgress(event.data);
      if (event.name === "result" && isInvestigationResponse(event.data)) result = event.data;
      if (event.name === "error") failure = true;
    }
    if (done) break;
  }
  if (!result || failure) throw new Error("The investigation did not return a complete result.");
  return result;
}

function parseEventFrame(frame: string): ServerSentEvent | null {
  const name = frame.split("\n").find((line) => line.startsWith("event: "))?.slice(7);
  const data = frame.split("\n").find((line) => line.startsWith("data: "))?.slice(6);
  if (!name || !data) return null;
  try { return { name, data: JSON.parse(data) as unknown }; } catch { return null; }
}

function isProgressEvent(value: unknown): value is { stage: string; message: string } {
  return isRecord(value) && typeof value.stage === "string" && typeof value.message === "string";
}

function isInvestigationResponse(value: unknown): value is InvestigationResponse {
  return isRecord(value) && typeof value.caseId === "string" && Array.isArray(value.claims)
    && Array.isArray(value.links) && Array.isArray(value.sources) && Array.isArray(value.advice);
}

/** How long after Ava answers someone in a group their next untagged question still goes to her. */
const GROUP_FOLLOW_UP_MS = 4 * 60_000;

function bareUserId(id: string): string {
  return id.split("@")[0]!.split(":")[0]!;
}

function isBotAddressedQuote(context: { quotedAuthor?: string }, botIds: string[]): boolean {
  return Boolean(context.quotedAuthor && botIds.filter(Boolean).some((id) => id.split("@")[0]!.split(":")[0] === context.quotedAuthor!.split("@")[0]!.split(":")[0]));
}

function looksCheckable(text: string): boolean {
  return collectHttpUrls(text).length > 0 || text.trim().split(/\s+/).length >= 12;
}

function isProductQuestionCandidate(text: string): boolean {
  return /^(?:hi|hello|hey|howdy|good morning|good afternoon|good evening|how are you)(?: there)?[!.?]*$/i.test(text.trim())
    || /\b(what can you do|how does this work|what does is it real do|what sources do you check|how do you check claims|how do you handle privacy)\b/i.test(text);
}

function boundedInteger(raw: string | undefined, fallback: number, minimum: number, maximum: number): number {
  const value = Number(raw);
  if (!Number.isFinite(value) || value === 0) return fallback;
  return Math.min(maximum, Math.max(minimum, Math.floor(value)));
}

function getApiUrl(): string {
  const value = process.env.INVESTIGATION_API_URL?.trim() || "http://localhost:3000";
  const url = new URL(value);
  const local = ["localhost", "127.0.0.1", "::1"].includes(url.hostname);
  if (!local && url.protocol !== "https:") throw new Error("The deployed investigation API must use HTTPS.");
  if (url.username || url.password || url.search || url.hash) throw new Error("Configure the API base URL without credentials or query parameters.");
  return url.origin;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function delay(milliseconds: number): Promise<void> {
  return new Promise((resolveDelay) => setTimeout(resolveDelay, milliseconds));
}

function delayUnlessAborted(milliseconds: number, signal: AbortSignal): Promise<boolean> {
  if (signal.aborted) return Promise.resolve(false);
  return new Promise((resolveDelay) => {
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", abort);
      resolveDelay(true);
    }, milliseconds);
    const abort = () => {
      clearTimeout(timer);
      resolveDelay(false);
    };
    signal.addEventListener("abort", abort, { once: true });
  });
}

function normalizeLinkKey(url: string): string {
  try { const parsed = new URL(url); return `${parsed.hostname.replace(/^www\./, "").toLowerCase()}${parsed.pathname.replace(/\/$/, "")}`; } catch { return url.trim().toLowerCase(); }
}

/** What a tagged group member is called when Ava has no name for them yet. */
const UNNAMED_TAG = "the person they tagged";
