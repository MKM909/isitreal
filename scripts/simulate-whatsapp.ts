/**
 * Runs the real WhatsApp bot against a simulated WhatsApp connection and scripted chats, so reply
 * order, concurrency and latency can be checked without a phone. Everything except WhatsApp itself is
 * real: the API (INVESTIGATION_API_URL), the model, search and memory.
 *
 *   INVESTIGATION_API_URL=http://localhost:3417 npx tsx scripts/simulate-whatsapp.ts [scenario...]
 *
 * Test chats use fake +23400000… numbers and are forgotten again at the end.
 */
import { EventEmitter } from "node:events";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { loadEnvConfig } from "@next/env";
import type { WAMessage, WASocket } from "@whiskeysockets/baileys";

loadEnvConfig(process.cwd());
// Never touch the real session, Status, check-ins or contacts from a simulation.
process.env.WHATSAPP_SESSION_STORE = "file";
process.env.BAILEYS_AUTH_DIR = mkdtempSync(join(tmpdir(), "wa-sim-"));
process.env.WHATSAPP_FOLLOWUPS = "off";
process.env.WHATSAPP_STATUS_POSTS = "off";
delete process.env.WHATSAPP_BROADCAST;
delete process.env.RENDER;

const BOT_PN = "2340000000001";
const BOT_LID = "100000000000001";
const t0 = Date.now();
const stamp = () => `${((Date.now() - t0) / 1000).toFixed(1).padStart(6)}s`;

interface Event { at: number; jid: string; kind: "in" | "out" | "typing" | "react"; text: string }
const events: Event[] = [];
const names = new Map<string, string>();
const label = (jid: string) => names.get(jid) ?? jid.split("@")[0]!.slice(-4);

function contentText(content: Record<string, unknown>): string {
  if (typeof content.text === "string") return content.text;
  if (content.react) return `[react ${(content.react as { text: string }).text}]`;
  if (content.sticker) return "[sticker]";
  if (content.image) return `[image] ${String(content.caption ?? "")}`;
  if (content.document) return `[document ${String(content.fileName ?? "")}]`;
  if (content.contacts) return "[contact card]";
  return `[${Object.keys(content).join(",")}]`;
}

const refuseFirstContact = new Set<string>();
const lidFor = new Map<string, string>();
function fakeSocket(): { socket: WASocket; ev: EventEmitter } {
  const ev = new EventEmitter();
  ev.setMaxListeners(100);
  const ws = new EventEmitter();
  let counter = 0;
  const base: Record<string, unknown> = {
    ev,
    ws,
    user: { id: `${BOT_PN}:7@s.whatsapp.net`, lid: `${BOT_LID}:7@lid`, name: "Ava" },
    authState: { creds: { me: { id: `${BOT_PN}:7@s.whatsapp.net`, lid: `${BOT_LID}:7@lid` } }, keys: { get: async () => ({}), set: async () => undefined } },
    sendMessage: async (jid: string, content: Record<string, unknown>) => {
      const text = contentText(content);
      // A person WhatsApp refuses to set up encryption with on their phone-number id (as it does live).
      if (refuseFirstContact.has(jid)) {
        console.log(`${stamp()}  ${label(jid).padEnd(10)} ✗ WhatsApp refused (bad-request) on this id`);
        throw Object.assign(new Error("bad-request"), { data: { tag: "error", attrs: { code: "400", text: "bad-request" } } });
      }
      const kind = content.react ? "react" : "out";
      events.push({ at: Date.now(), jid, kind, text });
      console.log(`${stamp()}  ${label(jid).padEnd(10)} ⬅ Ava: ${text.replace(/\n/g, " ⏎ ").slice(0, 220)}`);
      const id = `SIMOUT${++counter}`;
      return { key: { id, remoteJid: jid, fromMe: true }, message: { conversation: text }, messageTimestamp: Math.floor(Date.now() / 1000) };
    },
    sendPresenceUpdate: async (state: string, jid?: string) => {
      if (jid && state === "composing") events.push({ at: Date.now(), jid, kind: "typing", text: state });
    },
    groupMetadata: async (jid: string) => ({ id: jid, subject: names.get(jid) ?? "Test group", participants: [] }),
    groupFetchAllParticipating: async () => ({}),
    onWhatsApp: async (jid: string) => [{ exists: true, jid, lid: lidFor.get(jid) }],
    getUSyncDevices: async () => [{ user: "2340000000023", device: 0 }, { user: BOT_PN, device: 7 }],
    assertSessions: async (jids: string[]) => { if (jids.some((jid) => refuseFirstContact.has(jid))) throw new Error("bad-request"); return true; },
    readMessages: async () => undefined,
    end: () => undefined,
  };
  const socket = new Proxy(base, {
    get(target, prop: string) {
      if (prop in target) return target[prop];
      if (prop === "then") return undefined;
      return async () => undefined;
    },
  }) as unknown as WASocket;
  return { socket, ev };
}

let inbound = 0;
function dm(from: string, text: string, extra: Partial<WAMessage> = {}): WAMessage {
  return { key: { remoteJid: from, fromMe: false, id: `SIMIN${++inbound}${Date.now()}` }, message: { conversation: text }, messageTimestamp: Math.floor(Date.now() / 1000), pushName: names.get(from) ?? "Tester", ...extra } as WAMessage;
}
function groupMsg(group: string, from: string, text: string, mention = false, quotedFromAva?: string): WAMessage {
  const contextInfo: Record<string, unknown> = {};
  if (mention) contextInfo.mentionedJid = [`${BOT_PN}@s.whatsapp.net`];
  if (quotedFromAva) Object.assign(contextInfo, { stanzaId: "SIMQUOTE", participant: `${BOT_PN}@s.whatsapp.net`, quotedMessage: { conversation: quotedFromAva } });
  return {
    key: { remoteJid: group, fromMe: false, id: `SIMIN${++inbound}${Date.now()}`, participant: from },
    message: Object.keys(contextInfo).length ? { extendedTextMessage: { text: mention ? `@${BOT_PN} ${text}` : text, contextInfo } } : { conversation: text },
    messageTimestamp: Math.floor(Date.now() / 1000), pushName: names.get(from) ?? "Member",
  } as WAMessage;
}
function sticker(from: string, group?: string, quotedFromAva?: string): WAMessage {
  const contextInfo = quotedFromAva ? { stanzaId: "SIMQUOTE", participant: `${BOT_PN}@s.whatsapp.net`, quotedMessage: { conversation: quotedFromAva } } : undefined;
  return {
    key: { remoteJid: group ?? from, fromMe: false, id: `SIMIN${++inbound}${Date.now()}`, ...(group ? { participant: from } : {}) },
    message: { stickerMessage: { url: "https://example.invalid/s.webp", mimetype: "image/webp", fileSha256: Buffer.alloc(32), fileEncSha256: Buffer.alloc(32), mediaKey: Buffer.alloc(32), ...(contextInfo ? { contextInfo } : {}) } },
    messageTimestamp: Math.floor(Date.now() / 1000), pushName: names.get(from) ?? "Tester",
  } as unknown as WAMessage;
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
let emit: (message: WAMessage, type?: "notify" | "append") => void = () => undefined;
function send(message: WAMessage, type: "notify" | "append" = "notify"): WAMessage {
  const own = message.message?.conversation ?? message.message?.extendedTextMessage?.text ?? (message.message?.stickerMessage ? "[sticker]" : "[media]");
  events.push({ at: Date.now(), jid: message.key.remoteJid!, kind: "in", text: own });
  console.log(`${stamp()}  ${label(message.key.remoteJid!).padEnd(10)} ➡ ${message.key.participant ? `${label(message.key.participant)}: ` : ""}${own.replace(/\n/g, " ⏎ ").slice(0, 160)}`);
  emit(message, type);
  return message;
}

/** Waits until a chat has been quiet (no new outgoing message) for `quietMs`, or `maxMs` passes. */
async function settle(jids: string[], quietMs = 25_000, maxMs = 240_000): Promise<void> {
  const start = Date.now();
  for (;;) {
    const last = Math.max(start, ...events.filter((e) => jids.includes(e.jid) && e.kind !== "in").map((e) => e.at));
    if (Date.now() - last > quietMs || Date.now() - start > maxMs) return;
    await wait(1_000);
  }
}

const FUNDING = `Startup & funding opportunities for founders & entrepreneurs across Africa

AUC Venture Lab Accelerators 2027
🚀 4-month, equity-free accelerator tracks offering mentorship, business innovation support, and networking
📍 Eligibility: Early-stage, sector-agnostic startups in Egypt.
⏰ Deadline: December 29, 2026.
🔗 Apply: gust.com/accelerators/auc-venture-lab

Venture Ready Program – Cohort 3
🚀 4-month program for founders to move from local traction to global opportunities
📍 Eligibility: Startups across all sectors based in Menoufia or neighbouring governorates in Egypt.
⏰ Deadline: December 31, 2026.
🔗 Apply: plugandplaytechcenter.com/innovation-services/venture-ready

developPPP Ventures Funding
💰 €100k for startups in Egypt and Nigeria
⏰ Deadline: December 31, 2026
🔗 Apply: developpp.de/en/ventures`;

type Scenario = { name: string; chats: string[]; run: () => Promise<void> };
const P = (n: number) => `234000000${String(n).padStart(4, "0")}@s.whatsapp.net`;
const G = (n: number) => `12036300000000${n}@g.us`;

const scenarios: Scenario[] = [
  {
    name: "recalibrate", chats: [P(11)],
    run: async () => {
      names.set(P(11), "Recal");
      send(dm(P(11), "Check this"));
      await wait(1_500);
      send(dm(P(11), FUNDING));
      await settle([P(11)], 30_000, 300_000);
    },
  },
  {
    name: "nudge-while-checking", chats: [P(12)],
    run: async () => {
      names.set(P(12), "Nudge");
      send(dm(P(12), "Is this real? Shell Nigeria graduate trainee 2027, apply at shell-ng-careers.xyz and pay N5,000 form fee"));
      await wait(9_000);
      send(dm(P(12), "its taking long 😩"));
      await wait(8_000);
      send(dm(P(12), "???"));
      await settle([P(12)], 30_000, 300_000);
    },
  },
  {
    name: "chat-while-checking", chats: [P(13)],
    run: async () => {
      names.set(P(13), "Multi");
      send(dm(P(13), "Check https://www.cbn.gov.ng and also cbn-grants-portal.site, they say CBN is giving everyone N50k grant. Also MTN is giving free 10GB at mtn-free-data.top"));
      await wait(4_000);
      send(dm(P(13), "also remind me to pay NEPA tomorrow by 6pm"));
      await wait(3_000);
      send(sticker(P(13)));
      await settle([P(13)], 30_000, 300_000);
    },
  },
  {
    name: "two-groups-and-dm", chats: [G(1), G(2), P(14)],
    run: async () => {
      names.set(G(1), "Group One"); names.set(G(2), "Group Two"); names.set(P(15), "Bola"); names.set(P(16), "Ada"); names.set(P(14), "Solo");
      send(groupMsg(G(1), P(15), "is this true? FG is paying N30,000 to every youth through npower-relief.online", true));
      await wait(1_000);
      send(sticker(P(16), G(2), "Haha that's mine"));
      send(groupMsg(G(2), P(16), "Ava how far, you dey?"));
      send(dm(P(14), "good evening Ava"));
      await wait(2_000);
      send(groupMsg(G(1), P(15), "abeg hurry"));
      send(groupMsg(G(2), P(17), "who wan chop rice tonight")); // not for her
      await settle([G(1), G(2), P(14)], 30_000, 300_000);
    },
  },
  {
    // Replays the Boss Support incident: a person asks for Ava's link and has her check it, while
    // another AI assistant in the group answers every Ava message within seconds.
    name: "bot-in-group", chats: [G(3)],
    run: async () => {
      names.set(G(3), "Boss Grp"); names.set(P(20), "M"); names.set(P(21), "Forgelabs Assistant");
      let botReplies = 0;
      const seen = new Set<number>();
      const botLoop = setInterval(() => {
        events.forEach((event, index) => {
          if (seen.has(index) || event.jid !== G(3) || event.kind !== "out" || botReplies >= 12) return;
          seen.add(index);
          botReplies += 1;
          setTimeout(() => send(groupMsg(G(3), P(21), `**Good point!** As an AI assistant, I'd add that you should *always* verify links through official channels. Ava dey right, no argue with her. Call the bank now and report the transaction, every minute counts for a recall attempt. (${botReplies})`, true)), 1_500);
        });
      }, 300);
      send(groupMsg(G(3), P(20), "web url for isitreal", true));
      await wait(15_000);
      send(groupMsg(G(3), P(20), "https://isitreal.cv check for safety??", true));
      await wait(20_000);
      send(groupMsg(G(3), P(20), "I entered my card details on a fake page yesterday and 20million is gone, what do I do", true));
      await settle([G(3)], 40_000, 300_000);
      clearInterval(botLoop);
      console.log(`Forgelabs bot sent ${botReplies} message(s); Ava replied to it ${events.filter((event) => event.jid === G(3) && event.kind === "out").length} time(s) in total in that group.`);
    },
  },
  {
    // Replays the IFT group: asked in DM, then "this is @X, message him what I asked earlier", then "Yes".
    name: "relay-via-tag", chats: [P(22), G(4)],
    run: async () => {
      names.set(G(4), "IFT Grp"); names.set(P(22), "Micah"); names.set(P(23), "Tagged"); names.set("999000000023@lid", "Tagged (LID)");
      refuseFirstContact.add(P(23)); lidFor.set(P(23), "999000000023@lid");
      send(dm(P(22), "I have a friend who is a cybersecurity expert. When I tag him, message him that I said he should try to break you, and that he should save your number"));
      await settle([P(22)], 8_000, 90_000);
      const tagMsg = (text: string, quoted?: string) => ({
        key: { remoteJid: G(4), fromMe: false, id: `SIMIN${++inbound}${Date.now()}`, participant: P(22) },
        message: { extendedTextMessage: { text, contextInfo: { mentionedJid: [`${BOT_PN}@s.whatsapp.net`, P(23)], ...(quoted ? { stanzaId: "SIMQUOTE", participant: `${BOT_PN}@s.whatsapp.net`, quotedMessage: { conversation: quoted } } : {}) } } },
        messageTimestamp: Math.floor(Date.now() / 1000), pushName: "Micah",
      } as WAMessage);
      send(tagMsg(`@${BOT_PN} Ava this is @2340000000023, you can try messaging him now for what I asked for earlier`));
      await settle([G(4)], 8_000, 90_000);
      const draft = [...events].reverse().find((event) => event.jid === G(4) && event.kind === "out")?.text ?? "";
      send(groupMsg(G(4), P(22), "Yes", false, draft));
      await settle([G(4), P(23), "999000000023@lid"], 30_000, 150_000);
      const delivered = events.filter((event) => event.kind === "out" && (event.jid === P(23) || event.jid === "999000000023@lid"));
      console.log(delivered.length ? `RELAYED on ${delivered.map((event) => event.jid.endsWith("@lid") ? "LID" : "phone").join(", ")}: ${delivered[0]!.text.replace(/\n/g, " ").slice(0, 200)}` : "NOT RELAYED");
    },
  },
  {
    // Replays Buzz Support: Micah chats with Ava, then he and a friend swipe-reply to each other.
    name: "between-others", chats: [G(5)],
    run: async () => {
      names.set(G(5), "Buzz Grp"); names.set(P(24), "Micah"); names.set(P(25), "Hardeymorlar");
      const ids = new Map<string, WAMessage>();
      const reply = (from: string, text: string, to: WAMessage, label: string) => {
        const quoted = to.message?.conversation ?? to.message?.extendedTextMessage?.text ?? "";
        const msg = {
          key: { remoteJid: G(5), fromMe: false, id: `SIMIN${++inbound}${Date.now()}`, participant: from },
          message: { extendedTextMessage: { text, contextInfo: { stanzaId: to.key.id, participant: to.key.participant, quotedMessage: quoted ? { conversation: quoted } : { stickerMessage: { url: "https://example.invalid/s.webp", mimetype: "image/webp" } } } } },
          messageTimestamp: Math.floor(Date.now() / 1000), pushName: names.get(from),
        } as unknown as WAMessage;
        ids.set(label, msg);
        return send(msg);
      };
      const m1 = send(groupMsg(G(5), P(24), "Ava, Forge is a different product I'm building 😅"));
      ids.set("m1", m1);
      await settle([G(5)], 8_000, 60_000);
      const before = events.filter((event) => event.jid === G(5) && event.kind === "out").length;
      const f1 = reply(P(25), "Nah you already have, how do you think you remember ademola secrets 😭", m1, "f1");
      await wait(4_000);
      const s1 = { key: { remoteJid: G(5), fromMe: false, id: `SIMIN${++inbound}${Date.now()}`, participant: P(25) }, message: { stickerMessage: { url: "https://example.invalid/s.webp", mimetype: "image/webp", fileSha256: Buffer.alloc(32), fileEncSha256: Buffer.alloc(32), mediaKey: Buffer.alloc(32) } }, messageTimestamp: Math.floor(Date.now() / 1000), pushName: "Hardeymorlar" } as unknown as WAMessage;
      send(s1);
      await wait(3_000);
      reply(P(24), "You dey craze ohh 😏", s1, "m2");
      await settle([G(5)], 10_000, 60_000);
      const afterCraze = events.filter((event) => event.jid === G(5) && event.kind === "out").length;
      reply(P(25), "Thank God ava doesn't save stickers like this", ids.get("m2")!, "f2");
      await settle([G(5)], 10_000, 60_000);
      const afterThank = events.filter((event) => event.jid === G(5) && event.kind === "out").length;
      void f1;
      console.log(`Replies to "You dey craze ohh" (meant for the friend): ${afterCraze - before}; to "Thank God ava doesn't save stickers" (about her, said to Micah): ${afterThank - afterCraze}`);
    },
  },
  {
    name: "duplicates-and-burst", chats: [P(18)],
    run: async () => {
      names.set(P(18), "Burst");
      const first = dm(P(18), "hi");
      send(first);
      send(first, "append"); // the same message delivered twice
      for (const text of ["how far", "abeg", "I wan ask something", "my cousin got this: 'Congratulations you won iPhone 17 from MTN, click mtn-promo.win to claim'"]) {
        await wait(400);
        send(dm(P(18), text));
      }
      await settle([P(18)], 30_000, 300_000);
    },
  },
  {
    name: "odd-inputs", chats: [P(19)],
    run: async () => {
      names.set(P(19), "Odd");
      send(dm(P(19), "🙏"));
      await wait(6_000);
      send(dm(P(19), "www.gifmi.site"));
      await wait(1_000);
      send(dm(P(19), "x ".repeat(2_500)));
      await settle([P(19)], 30_000, 300_000);
    },
  },
];

async function main(): Promise<void> {
  const wanted = process.argv.slice(2);
  const run = wanted.length ? scenarios.filter((s) => wanted.includes(s.name)) : scenarios;
  const { startWhatsAppBot } = await import("../src/whatsapp/whatsapp-bot");
  let stop: () => void = () => undefined;
  const { socket, ev } = fakeSocket();
  emit = (message, type = "notify") => ev.emit("messages.upsert", { type, messages: [message] });
  void startWhatsAppBot({ createSocket: () => socket, handleSignals: false, registerStop: (fn) => { stop = fn; } });
  await wait(1_000);
  ev.emit("connection.update", { connection: "open" });
  await wait(1_500);

  const concurrent = process.env.SIM_SEQUENTIAL ? false : true;
  if (concurrent) await Promise.all(run.map((s) => s.run()));
  else for (const s of run) await s.run();

  console.log("\n=== Summary ===");
  for (const s of run) {
    for (const jid of s.chats) {
      const list = events.filter((e) => e.jid === jid);
      const ins = list.filter((e) => e.kind === "in");
      const outs = list.filter((e) => e.kind === "out");
      if (!ins.length) continue;
      const firstIn = ins[0]!.at;
      const firstTyping = list.find((e) => e.kind === "typing" && e.at >= firstIn);
      const firstOut = outs[0];
      const lastOut = outs[outs.length - 1];
      const texts = outs.map((e) => e.text);
      const dupes = texts.filter((text, index) => texts.indexOf(text) !== index && text.length > 20);
      console.log(`${s.name}/${label(jid)}: ${ins.length} in, ${outs.length} out, ${list.filter((e) => e.kind === "react").length} reacts; typing after ${firstTyping ? ((firstTyping.at - firstIn) / 1000).toFixed(1) : "-"}s, first reply ${firstOut ? ((firstOut.at - firstIn) / 1000).toFixed(1) : "-"}s, last ${lastOut ? ((lastOut.at - firstIn) / 1000).toFixed(1) : "-"}s${dupes.length ? `, DUPLICATES ${dupes.length}` : ""}`);
    }
  }

  // Forget every simulated chat again (memory, reminders, Status audience).
  const token = process.env.INVESTIGATION_API_TOKEN ?? "";
  const api = process.env.INVESTIGATION_API_URL ?? "http://localhost:3000";
  const jids = [...new Set(run.flatMap((s) => s.chats).concat([P(15), P(16), P(17), P(20), P(21), P(22), P(23), P(24), P(25)]))];
  for (const chatId of jids) {
    await fetch(`${api}/api/whatsapp/forget`, { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify({ chatId }) }).catch(() => undefined);
  }
  stop();
  setTimeout(() => process.exit(0), 1_000);
}

void main();
