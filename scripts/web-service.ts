import { createServer } from "node:http";

import next from "next";

import { startWhatsAppBot, type WhatsAppBotStatus } from "../src/whatsapp/whatsapp-bot";

// Render Web Service entrypoint. One Node process, one HTTP port:
//   - Next.js (site, portal and API) is served on $PORT,
//   - GET /healthz reports both the web server and the WhatsApp bot,
//   - the WhatsApp bot runs in this same process and scans new DMs and
//     group messages on a fixed interval, calling the API over loopback.
// There is no separate background worker.

const port = Number.parseInt(process.env.PORT?.trim() || "3000", 10);
const hostname = process.env.HOST?.trim() || "0.0.0.0";
const botEnabled = process.env.WHATSAPP_BOT_ENABLED !== "false";
process.env.INVESTIGATION_API_URL ||= `http://127.0.0.1:${port}`;

const startedAt = new Date().toISOString();
let botStatus: WhatsAppBotStatus | { state: "disabled" | "not_started" | "crashed" } = { state: botEnabled ? "not_started" : "disabled" };
let stopBot: (() => void) | undefined;
let botDone: Promise<void> = Promise.resolve();

async function main(): Promise<void> {
  const app = next({ dev: false, hostname, port });
  const handle = app.getRequestHandler();
  await app.prepare();

  const server = createServer((req, res) => {
    if (req.url === "/healthz" && (req.method === "GET" || req.method === "HEAD")) {
      // The web server answering is what makes the service healthy; the bot state is
      // informational so a pending QR scan or WhatsApp outage doesn't restart the site.
      const body = JSON.stringify({ web: "ok", startedAt, whatsapp: botStatus });
      res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" });
      res.end(req.method === "HEAD" ? undefined : body);
      return;
    }
    void handle(req, res);
  });

  await new Promise<void>((resolveListen, rejectListen) => {
    server.once("error", rejectListen);
    server.listen(port, hostname, () => resolveListen());
  });
  console.log(`Web service listening on http://${hostname}:${port} (health: /healthz).`);

  let shuttingDown = false;
  const shutdown = (signal: NodeJS.Signals) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`Received ${signal}; stopping the WhatsApp bot and web server.`);
    stopBot?.();
    const forceExit = setTimeout(() => process.exit(0), 10_000);
    forceExit.unref();
    void botDone.finally(() => server.close(() => process.exit(0)));
  };
  process.once("SIGTERM", () => shutdown("SIGTERM"));
  process.once("SIGINT", () => shutdown("SIGINT"));

  startKeepAlive();

  if (!botEnabled) {
    console.log("WhatsApp bot disabled (WHATSAPP_BOT_ENABLED=false); serving the website only.");
    return;
  }
  botDone = startWhatsAppBot({
    handleSignals: false,
    registerStop: (stop) => { stopBot = stop; },
    onStatus: (status) => { botStatus = status; },
  }).catch(() => {
    botStatus = { state: "crashed" };
    console.error("The WhatsApp bot stopped with an error; the website keeps running.");
  });
}

/**
 * Render's free plan sleeps a web service after 15 minutes without inbound traffic, which would
 * drop the WhatsApp connection. Ping our own public URL (through Render's proxy, like a visitor)
 * every 10 minutes. RENDER_EXTERNAL_URL is set by Render; KEEP_ALIVE_URL overrides it.
 */
function startKeepAlive(): void {
  const base = (process.env.KEEP_ALIVE_URL || process.env.RENDER_EXTERNAL_URL || "").trim().replace(/\/$/, "");
  if (!base || process.env.KEEP_ALIVE === "false") return;
  const intervalMs = Math.max(60_000, Number(process.env.KEEP_ALIVE_INTERVAL_MS) || 10 * 60_000);
  const ping = async () => {
    try {
      const response = await fetch(`${base}/healthz`, { signal: AbortSignal.timeout(30_000), headers: { "user-agent": "isitreal-keep-alive" } });
      console.log(`Keep-alive ping: HTTP ${response.status}.`);
    } catch {
      console.warn("Keep-alive ping failed.");
    }
  };
  setInterval(() => { void ping(); }, intervalMs).unref();
  setTimeout(() => { void ping(); }, 30_000).unref();
  console.log(`Keep-alive: pinging ${base}/healthz every ${Math.round(intervalMs / 60_000)} minutes.`);
}

main().catch((error: unknown) => {
  console.error("The web service could not start:", error instanceof Error ? error.message : "unknown error");
  process.exit(1);
});
