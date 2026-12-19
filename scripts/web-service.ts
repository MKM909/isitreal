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

main().catch((error: unknown) => {
  console.error("The web service could not start:", error instanceof Error ? error.message : "unknown error");
  process.exit(1);
});
