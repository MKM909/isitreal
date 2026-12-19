import { chmod, mkdir, rename, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

import { Boom } from "@hapi/boom";
import makeWASocket, { DisconnectReason, fetchLatestWaWebVersion, useMultiFileAuthState, type WASocket, type WAMessage } from "@whiskeysockets/baileys";
import { loadEnvConfig } from "@next/env";
import pino from "pino";

import type { InvestigationResponse } from "@/agent/contracts";
import { collectHttpUrls, formatInvestigationReply, parseWhatsAppMessageContent } from "./message-utils";
import { waitForConnectionClose } from "./connection-lifecycle";
import { createProgressMessageSelector, INITIAL_INVESTIGATION_ACKNOWLEDGEMENT } from "./progress-messages";
import { createWhatsAppQrPage, createWhatsAppQrStatusPage } from "./qr-html";
import { selectWhatsAppWebVersion } from "./wa-version";

const MAX_QUEUED_MESSAGES = 20;
const MIN_OUTBOUND_INTERVAL_MS = 2_500;

interface ServerSentEvent {
  name: string;
  data: unknown;
}

export async function startLocalWhatsAppWorker(): Promise<void> {
  loadEnvConfig(process.cwd());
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
  let queueTail: Promise<void> = Promise.resolve();
  let sendTail: Promise<void> = Promise.resolve();
  let lastSentAt = 0;
  const seenMessageIds = new Set<string>();
  const updateQrPage = (html: string) => {
    qrPageWriteTail = qrPageWriteTail
      .then(() => writePrivateHtml(qrPagePath, html))
      .catch(() => console.warn("The local WhatsApp QR page could not be updated."));
  };

  const sendText = (socket: WASocket, jid: string, text: string): Promise<void> => {
    const sendTask = sendTail.then(async () => {
      const waitMs = Math.max(0, MIN_OUTBOUND_INTERVAL_MS - (Date.now() - lastSentAt));
      if (waitMs) await delay(waitMs);
      await socket.sendMessage(jid, { text });
      lastSentAt = Date.now();
    });
    sendTail = sendTask.catch(() => undefined);
    return sendTask;
  };

  const processMessage = async (socket: WASocket, message: WAMessage): Promise<void> => {
    const jid = message.key.remoteJid;
    if (!jid || message.key.fromMe || jid.endsWith("@g.us") || jid.endsWith("@broadcast") || jid === "status@broadcast") return;
    const messageId = message.key.id;
    if (messageId && seenMessageIds.has(messageId)) return;
    if (messageId) {
      seenMessageIds.add(messageId);
      if (seenMessageIds.size > 5_000) seenMessageIds.delete(seenMessageIds.values().next().value as string);
    }

    const parsed = parseWhatsAppMessageContent(message.message);
    console.info(`Received a direct WhatsApp message (${parsed.isImage ? "image" : parsed.text ? "text" : "unsupported content"}).`);
    if (!parsed.text) {
      if (parsed.isImage) {
        await sendText(socket, jid, "I can check screenshots in the Is It Real portal right now. WhatsApp image download and OCR are not enabled in this local connection test.");
        console.info("Sent WhatsApp screenshot guidance.");
      }
      return;
    }

    if (queueDepth >= MAX_QUEUED_MESSAGES) {
      console.warn("WhatsApp inbox queue is full; incoming request left unprocessed.");
      return;
    }
    queueDepth += 1;
    queueTail = queueTail
      .then(async () => {
        try {
          const answer = await answerStableProductQuestion(apiUrl, apiToken, parsed.text!);
          if (answer) {
            await sendText(socket, jid, answer);
            console.info("Sent a WhatsApp product answer.");
            return;
          }
          await sendText(socket, jid, INITIAL_INVESTIGATION_ACKNOWLEDGEMENT);
          const nextProgressMessage = createProgressMessageSelector();
          const result = await runInvestigation(apiUrl, apiToken, parsed.text!, (event) => {
            const update = nextProgressMessage(event.stage);
            if (!update) return;
            void sendText(socket, jid, update).catch(() => undefined);
          });
          await sendTail;
          for (const reply of formatInvestigationReply(result)) {
            await sendText(socket, jid, reply);
          }
          console.info("Sent the final WhatsApp investigation response.");
        } catch {
          await sendText(socket, jid, "I couldn’t complete the check just now. Please try again shortly, or use the Is It Real portal to submit the message.");
          console.info("Sent a WhatsApp fallback response.");
        }
      })
      .catch(() => undefined)
      .finally(() => { queueDepth = Math.max(0, queueDepth - 1); });
  };

  const stop = () => {
    stopping = true;
    activeSocket?.end(undefined);
  };
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);

  let reconnectDelay = 1_000;
  while (!stopping) {
    const { state, saveCreds } = await useMultiFileAuthState(authDirectory);
    const lookup = await fetchLatestWaWebVersion({ timeout: 10_000 });
    const { version, source } = selectWhatsAppWebVersion(lookup);
    if (source === "live") {
      console.log(`Using live WhatsApp Web protocol revision ${version[2]}.`);
    } else {
      console.warn(`Live protocol lookup failed; using Baileys' bundled revision ${version[2]}. A 405 may continue until the lookup succeeds.`);
    }
    const socket = makeWASocket({
      auth: state,
      version,
      logger: pino({ level: "silent" }),
      markOnlineOnConnect: false,
      syncFullHistory: false,
      getMessage: async () => undefined,
    });
    activeSocket = socket;
    socket.ev.on("creds.update", saveCreds);
    socket.ev.on("connection.update", (update) => {
      if (update.qr) {
        if (!qrPageNoticePrinted) {
          console.log(`Current WhatsApp QR is available at ${qrPagePath}; open that local HTML file in your browser.`);
          qrPageNoticePrinted = true;
        }
        updateQrPage(createWhatsAppQrPage(update.qr));
      }
      if (update.connection === "open") {
        reconnectDelay = 1_000;
        updateQrPage(createWhatsAppQrStatusPage("WhatsApp is connected. The pairing QR has been removed."));
        console.log("WhatsApp connected. Direct messages are enabled; group messages are ignored.");
      }
      if (update.connection === "close") {
        const disconnectError = update.lastDisconnect?.error as Boom | undefined;
        const statusCode = disconnectError?.output?.statusCode;
        const detail = disconnectError?.message;
        updateQrPage(createWhatsAppQrStatusPage("WhatsApp disconnected. Waiting for a fresh pairing QR."));
        console.warn(`WhatsApp connection closed (status ${statusCode ?? "unknown"}${detail ? `, ${detail}` : ""}).`);
        if (statusCode === DisconnectReason.loggedOut) {
          stopping = true;
          console.error("WhatsApp session logged out. Remove the local auth directory and scan a new QR to reconnect.");
        }
      }
    });
    socket.ev.on("messages.upsert", ({ type, messages }) => {
      if (type !== "notify") return;
      for (const message of messages) void processMessage(socket, message);
    });

    await waitForConnectionClose((onConnection) => {
      socket.ev.on("connection.update", (update) => onConnection(update.connection));
    });
    if (stopping) break;
    socket.end(undefined);
    activeSocket = undefined;
    console.warn(`WhatsApp disconnected; reconnecting in ${Math.ceil(reconnectDelay / 1_000)} second(s).`);
    await delay(reconnectDelay);
    reconnectDelay = Math.min(reconnectDelay * 2, 30_000);
  }

  activeSocket?.end(undefined);
  await queueTail.catch(() => undefined);
  await sendTail.catch(() => undefined);
  process.removeListener("SIGINT", stop);
  process.removeListener("SIGTERM", stop);
  updateQrPage(createWhatsAppQrStatusPage("The local WhatsApp worker stopped. Restart it to generate a new QR."));
  await qrPageWriteTail;
  console.log("Local WhatsApp worker stopped.");
}

async function writePrivateHtml(path: string, html: string): Promise<void> {
  const temporaryPath = `${path}.tmp`;
  await writeFile(temporaryPath, html, { encoding: "utf8", mode: 0o600 });
  await chmod(temporaryPath, 0o600);
  await rename(temporaryPath, path);
  await chmod(path, 0o600);
}

async function answerStableProductQuestion(apiUrl: string, token: string | undefined, text: string): Promise<string | null> {
  if (!token || !isProductQuestionCandidate(text)) return null;
  const response = await fetch(new URL("/api/assistant/answers", apiUrl), {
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
): Promise<InvestigationResponse> {
  const headers = new Headers({ "content-type": "application/json", accept: "text/event-stream" });
  if (token) headers.set("authorization", `Bearer ${token}`);
  const response = await fetch(new URL("/api/investigations", apiUrl), {
    method: "POST",
    headers,
    body: JSON.stringify({ text, urls: collectHttpUrls(text), language: "English", region: "Nigeria" }),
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

function isProductQuestionCandidate(text: string): boolean {
  return /^(?:hi|hello|hey|howdy|good morning|good afternoon|good evening|how are you)(?: there)?[!.?]*$/i.test(text.trim())
    || /\b(what can you do|how does this work|what does is it real do|what sources do you check|how do you check claims|how do you handle privacy)\b/i.test(text);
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
