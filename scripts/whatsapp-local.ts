import { startLocalWhatsAppWorker } from "../src/whatsapp/local-worker";

void startLocalWhatsAppWorker().catch(() => {
  console.error("The local WhatsApp worker could not start. Check the Node runtime and local configuration.");
  process.exitCode = 1;
});
