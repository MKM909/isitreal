import { loadEnvConfig } from "@next/env";
import { createClient } from "@supabase/supabase-js";

import { createModelClient } from "@/agent/model-client";
import { needsRicherStickerDescription, parseStickerDescription, STICKER_DESCRIPTION_PROMPT, stickerPreview } from "@/agent/sticker-frames";
import { CloudinaryFileStore } from "@/lib/cloudinary-files";

async function main(): Promise<void> {
  loadEnvConfig(process.cwd());
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const supabaseSecret = (process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY)?.trim();
  if (!supabaseUrl || !supabaseSecret) throw new Error("Supabase server credentials are not configured.");
  const stickers = createClient(supabaseUrl, supabaseSecret, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
  const cloudinary = new CloudinaryFileStore();
  const { data, error } = await stickers.from("whatsapp_stickers")
    .select("sha256,mood,description,use_when,public_id,format")
    .eq("status", "approved").not("public_id", "is", null).limit(300);
  if (error) throw new Error("The approved sticker library could not be read.");
  const approved = (data ?? []).map((row) => ({
    sha256: String(row.sha256), mood: String(row.mood ?? ""), description: String(row.description ?? ""),
    useWhen: String(row.use_when ?? ""), publicId: String(row.public_id ?? ""), format: String(row.format ?? "webp"),
  })).filter((row) => row.sha256 && row.publicId);
  const needingRefresh = approved.filter((sticker) => needsRicherStickerDescription(sticker.description, sticker.useWhen));
  let refreshed = 0;
  let skipped = 0;
  let failed = 0;

  for (const sticker of needingRefresh) {
    try {
      const bytes = await cloudinary.download({ publicId: sticker.publicId, resourceType: "image", format: sticker.format }, 1_500_000);
      const preview = await stickerPreview(bytes);
      const description = parseStickerDescription(await createModelClient({ timeoutMs: 40_000 }).generateText({
        purpose: "describe_image",
        systemPrompt: STICKER_DESCRIPTION_PROMPT,
        userPrompt: preview.animated ? "Describe this approved animated sticker (first frame left, last frame right)." : "Describe this approved sticker.",
        image: { mimeType: preview.mimeType, base64: preview.base64 },
        maxTokens: 1_000,
        temperature: 0,
      }));
      if (!description) { skipped += 1; continue; }
      const { error } = await stickers.from("whatsapp_stickers").update({
        mood: description.mood, description: description.description, use_when: description.useWhen,
      }).eq("sha256", sticker.sha256).eq("status", "approved");
      if (error) throw new Error("Supabase did not update the description.");
      refreshed += 1;
    } catch (error) {
      failed += 1;
      console.warn(`One approved sticker description could not be refreshed: ${error instanceof Error ? error.message.slice(0, 120) : "unknown error"}`);
    }
  }

  console.info(`Sticker description refresh: ${refreshed} updated, ${skipped} skipped, ${failed} failed; ${approved.length - needingRefresh.length} already had detailed descriptions.`);
  if (failed) process.exitCode = 1;
}

void main().catch((error: unknown) => {
  console.error(`Sticker description refresh stopped: ${error instanceof Error ? error.message.slice(0, 180) : "unknown error"}`);
  process.exitCode = 1;
});
