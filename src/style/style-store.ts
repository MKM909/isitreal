import "server-only";

import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { describeStyleProfile, type StyleExample, type StyleProfile } from "./pipeline";
import { banterExamples } from "./banter";
import { formatStyleExamples, StyleRetriever } from "./retriever";

interface LoadedStyle { retriever: StyleRetriever; profile: StyleProfile | null }

let cached: { at: number; value: LoadedStyle | null } | null = null;
let loading: Promise<LoadedStyle | null> | null = null;

/** Loads the style corpus once and keeps it in memory for 30 minutes. Null when there is none. */
async function loadStyle(): Promise<LoadedStyle | null> {
  if (cached && Date.now() - cached.at < 30 * 60_000) return cached.value;
  loading ??= (async () => {
    try {
      const db = createSupabaseAdminClient();
      const [examples, profile] = await Promise.all([
        db.from("style_examples").select("intent,context,reply,features").limit(8_000),
        db.from("style_profile").select("profile").eq("id", "default").maybeSingle(),
      ]);
      const rows = (examples.data ?? []) as StyleExample[];
      const value = rows.length ? { retriever: new StyleRetriever(rows), profile: (profile.data?.profile as StyleProfile | undefined) ?? null } : null;
      cached = { at: Date.now(), value };
      return value;
    } catch {
      cached = { at: Date.now(), value: null };
      return null;
    } finally {
      loading = null;
    }
  })();
  return loading;
}

/** Tone guidance for one incoming message: measured style plus a few real exchanges like it. */
export async function styleGuidanceFor(message: string): Promise<{ profile: string; examples: string } | undefined> {
  const style = await loadStyle();
  const said = message.replace(/^[^:]{1,60}:\s*/, "");
  // Real exchanges for rhythm, plus (only when the chat is light) a couple of Ava's playful ones.
  const examples = [...(style?.retriever.retrieve(said, 3) ?? []), ...banterExamples(said, 2)];
  if (!style && !examples.length) return undefined;
  return {
    profile: style?.profile ? describeStyleProfile(style.profile) : "",
    examples: formatStyleExamples(examples),
  };
}
