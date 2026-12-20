/**
 * Builds the conversation-style corpus from exported WhatsApp chats.
 *
 *   npm run style:build -- "<chat.zip or chat.txt>" [more files...]          # report only
 *   npm run style:build -- "<chat.zip>" --upload                              # report + replace corpus
 *   npm run style:build -- "<chat.zip>" --dialogues "<dialogues_text.txt>"    # add a public casual-English dataset
 *
 * --dialogues takes a public everyday-conversation dataset (DailyDialog format: one dialogue per line,
 * turns split by "__eou__"). Its easiest, shortest exchanges are added as extra examples (capped by
 * --dialogue-limit, default 4000); the measured style profile still comes from the WhatsApp chats.
 *
 * Only scrubbed, short exchanges and aggregate statistics are stored (in Supabase, service-role
 * only). The raw export never leaves this machine and nothing is written to the repository.
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

import { loadEnvConfig } from "@next/env";
import { createClient } from "@supabase/supabase-js";

import { buildExamples, buildStyleProfile, describeStyleProfile, parseDialogueLines, parseWhatsAppExport, pickCasualExamples, type StyleExample } from "../src/style/pipeline";
import { StyleRetriever } from "../src/style/retriever";

loadEnvConfig(process.cwd(), false, { info() {}, error() {} });

function readExport(path: string): string {
  if (!path.toLowerCase().endsWith(".zip")) return readFileSync(path, "utf8");
  const listing = execFileSync("unzip", ["-Z1", path], { encoding: "utf8" }).split("\n").filter((name) => name.toLowerCase().endsWith(".txt"));
  if (listing.length === 0) throw new Error(`No chat .txt inside ${path}`);
  // Only the chat text is read; contact cards (.vcf) and media in the archive are ignored.
  return listing.map((name) => execFileSync("unzip", ["-p", path, name], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 })).join("\n");
}

async function main() {
  const args = process.argv.slice(2);
  const upload = args.includes("--upload");
  const optionValue = (name: string) => { const index = args.indexOf(name); return index >= 0 ? args[index + 1] : undefined; };
  const dialogueFiles = args.flatMap((arg, index) => args[index - 1] === "--dialogues" ? [arg] : []);
  const dialogueLimit = Number(optionValue("--dialogue-limit")) || 4_000;
  const files = args.filter((arg, index) => !arg.startsWith("--") && !["--dialogues", "--dialogue-limit"].includes(args[index - 1] ?? ""));
  if (files.length === 0 && dialogueFiles.length === 0) throw new Error("Pass at least one exported chat (.zip or .txt) or --dialogues <file>.");

  const examples: StyleExample[] = [];
  let messageCount = 0;
  for (const file of files) {
    const messages = parseWhatsAppExport(readExport(file));
    messageCount += messages.length;
    examples.push(...buildExamples(messages));
  }
  // The measured profile (length, emoji, rhythm) comes from real WhatsApp chats when there are any.
  const profile = buildStyleProfile(examples.length ? examples : []);
  for (const file of dialogueFiles) {
    const extra = pickCasualExamples(buildExamples(parseDialogueLines(readFileSync(file, "utf8"))), dialogueLimit);
    console.log(`Added ${extra.length} casual everyday exchanges from ${file}.`);
    examples.push(...extra);
  }
  if (!profile.examples) Object.assign(profile, buildStyleProfile(examples));

  console.log(`Parsed ${messageCount} messages from ${files.length} chat(s) → ${examples.length} usable exchanges.`);
  console.log("Moments:", JSON.stringify(profile.intents));
  console.log("Style profile:", describeStyleProfile(profile));

  // Sanity check: on held-out exchanges, how often does retrieval return the same kind of moment?
  const shuffled = [...examples].sort(() => Math.random() - 0.5);
  const holdOut = shuffled.slice(0, Math.min(300, Math.floor(shuffled.length * 0.1)));
  const retriever = new StyleRetriever(shuffled.slice(holdOut.length));
  const sameMoment = holdOut.filter((example) => retriever.retrieve(example.context, 1)[0]?.intent === example.intent).length;
  console.log(`Held-out check: top example matches the moment ${Math.round((sameMoment / Math.max(1, holdOut.length)) * 100)}% of the time (${holdOut.length} tested).`);

  console.log("\nSample retrievals:");
  for (const probe of ["hello, good afternoon", "thank you so much", "I'm worried, I think I clicked it", "?", "lol ok", "I don't understand"]) {
    const top = retriever.retrieve(probe, 2);
    console.log(`  "${probe}" → ${top.map((example) => JSON.stringify(example.reply.join(" / "))).join(" | ") || "(none)"}`);
  }

  if (!upload) {
    console.log("\nReport only. Re-run with --upload to replace the stored corpus.");
    return;
  }
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, (process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY)!, { auth: { persistSession: false } });
  const { error: clearError } = await db.from("style_examples").delete().neq("id", 0);
  if (clearError) throw new Error(`Could not clear style_examples: ${clearError.message} (run the style migration first)`);
  for (let index = 0; index < examples.length; index += 500) {
    const { error } = await db.from("style_examples").insert(examples.slice(index, index + 500).map((example) => ({
      intent: example.intent, context: example.context, reply: example.reply, features: example.features,
    })));
    if (error) throw new Error(`Upload failed: ${error.message}`);
  }
  const { error: profileError } = await db.from("style_profile").upsert({ id: "default", profile, updated_at: new Date().toISOString() });
  if (profileError) throw new Error(`Profile upload failed: ${profileError.message}`);
  console.log(`\nUploaded ${examples.length} exchanges and the style profile.`);
}

main().catch((error) => { console.error(error instanceof Error ? error.message : error); process.exit(1); });
