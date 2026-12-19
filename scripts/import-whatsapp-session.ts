import { readdir, readFile } from "node:fs/promises";
import { join, resolve } from "node:path";

import { loadEnvConfig } from "@next/env";

import { createSessionStoreClient, SessionKeyValueStore } from "../src/whatsapp/supabase-auth-state";

// One-time copy of the local linked WhatsApp session (.baileys_auth) into Supabase,
// so the Render web service reuses it without a new QR scan.
// Stop the local bot first and never run both at once: one session, one owner.
async function main(): Promise<void> {
  loadEnvConfig(process.cwd());
  const directory = resolve(process.env.BAILEYS_AUTH_DIR?.trim() || ".baileys_auth");
  const client = createSessionStoreClient();
  if (!client) throw new Error("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY in .env.local first.");
  const sessionId = process.env.WHATSAPP_SESSION_ID?.trim() || "default";
  const files = (await readdir(directory)).filter((file) => file.endsWith(".json") && !file.endsWith(".tmp"));
  if (!files.includes("creds.json")) throw new Error("No creds.json found; link the account locally first.");
  const rows = await Promise.all(files.map(async (file) => {
    const value = await readFile(join(directory, file), "utf8");
    JSON.parse(value);
    return { key: file.replace(/\.json$/, ""), value };
  }));
  await new SessionKeyValueStore(client, sessionId).importRaw(rows);
  console.log(`Imported ${rows.length} WhatsApp session entries into Supabase (session "${sessionId}").`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Import failed.");
  process.exitCode = 1;
});
