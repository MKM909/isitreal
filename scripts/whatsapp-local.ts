import { startWhatsAppBot } from "../src/whatsapp/whatsapp-bot";

// Local development only: runs the bot against `npm run dev`. Production runs it inside the web service (scripts/web-service.ts).
void startWhatsAppBot().catch(() => {
  console.error("The WhatsApp bot could not start. Check the Node runtime and local configuration.");
  process.exitCode = 1;
});
