"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import type { ActionResult } from "@/lib/action-result";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { SupabaseMemoryStore } from "@/memory/supabase-store";

const preferencesSchema = z.object({
  displayName: z.string().trim().max(80).default(""),
  language: z.enum(["English", "Nigerian Pidgin"]),
  region: z.string().trim().min(2).max(80),
  explanationDetail: z.enum(["brief", "balanced", "detailed"]),
  topics: z.array(z.string().trim().min(1).max(50)).max(12),
  communityOptIn: z.boolean(),
  highRiskAlerts: z.boolean(),
  reportedInteractionAlerts: z.boolean(),
});

const signedOut: ActionResult = { ok: false, error: "Your session ended. Sign in again." };

async function currentUser() {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  return { supabase, user };
}

export async function updatePreferences(formData: FormData): Promise<ActionResult> {
  const parsed = preferencesSchema.safeParse({
    displayName: formData.get("displayName") ?? "",
    language: formData.get("language"),
    region: formData.get("region"),
    explanationDetail: formData.get("explanationDetail"),
    topics: String(formData.get("topics") ?? "").split(",").map((topic) => topic.trim()).filter(Boolean),
    communityOptIn: formData.get("communityOptIn") === "on",
    highRiskAlerts: formData.get("highRiskAlerts") === "on",
    reportedInteractionAlerts: formData.get("reportedInteractionAlerts") === "on",
  });
  if (!parsed.success) {
    const field = parsed.error.issues[0]?.path[0];
    if (field === "region") return { ok: false, error: "Enter your region (at least 2 characters)." };
    if (field === "topics") return { ok: false, error: "Keep topics to 12 or fewer, each under 50 characters." };
    return { ok: false, error: "Some settings were not valid. Check them and try again." };
  }

  const { supabase, user } = await currentUser();
  if (!user) return signedOut;
  const { error } = await supabase.from("profiles").update({
    display_name: parsed.data.displayName,
    language: parsed.data.language,
    region: parsed.data.region,
    explanation_detail: parsed.data.explanationDetail,
    topics: [...new Set(parsed.data.topics)],
    community_opt_in: parsed.data.communityOptIn,
    alert_preferences: {
      highRiskFindings: parsed.data.highRiskAlerts,
      reportedInteractions: parsed.data.reportedInteractionAlerts,
    },
  }).eq("id", user.id);
  if (error) return { ok: false, error: "Your settings could not be saved. Try again." };
  revalidatePath("/portal", "layout");
  return { ok: true, message: "Settings saved" };
}

export async function removeTrustedContact(contactId: string): Promise<ActionResult> {
  const id = z.string().uuid().safeParse(contactId);
  if (!id.success) return { ok: false, error: "That contact could not be found." };
  const { supabase, user } = await currentUser();
  if (!user) return signedOut;
  const { error } = await supabase.from("trusted_contacts").delete()
    .eq("id", id.data)
    .eq("owner_user_id", user.id);
  if (error) return { ok: false, error: "The trusted contact could not be removed." };
  revalidatePath("/portal", "layout");
  return { ok: true, message: "Trusted contact removed" };
}

export async function markFamilyAlertRead(alertId: string): Promise<ActionResult> {
  const id = z.string().uuid().safeParse(alertId);
  if (!id.success) return { ok: false, error: "That alert could not be found." };
  const { supabase, user } = await currentUser();
  if (!user) return signedOut;
  const { error } = await supabase.from("family_alerts").update({ read_at: new Date().toISOString() })
    .eq("id", id.data)
    .eq("recipient_user_id", user.id)
    .is("read_at", null);
  if (error) return { ok: false, error: "This alert could not be marked as read." };
  revalidatePath("/portal", "layout");
  return { ok: true, message: "Marked as read" };
}

export async function revokeTrustedContactConsent(contactId: string): Promise<ActionResult> {
  const id = z.string().uuid().safeParse(contactId);
  if (!id.success) return { ok: false, error: "That connection could not be found." };
  const { supabase, user } = await currentUser();
  if (!user) return signedOut;
  const { error } = await supabase.from("trusted_contacts").delete()
    .eq("id", id.data)
    .eq("accepted_user_id", user.id);
  if (error) return { ok: false, error: "Your trusted-contact connection could not be removed." };
  revalidatePath("/portal", "layout");
  return { ok: true, message: "You will no longer get these alerts" };
}

export async function deleteCase(caseId: string): Promise<ActionResult> {
  const id = z.string().uuid().safeParse(caseId);
  if (!id.success) return { ok: false, error: "That case could not be found." };
  const { supabase, user } = await currentUser();
  if (!user) return signedOut;
  try {
    await new SupabaseMemoryStore(supabase).deleteCase(user.id, id.data);
  } catch {
    return { ok: false, error: "The case could not be deleted. Try again." };
  }
  revalidatePath("/portal", "layout");
  return { ok: true, message: "Case deleted" };
}

/** Issues a one-time 6-digit code (10 minutes) that links the person's WhatsApp chat with the bot to this account. */
export async function createWhatsAppLinkCode(): Promise<{ code: string } | { error: string }> {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Sign in first." };
  const { randomInt } = await import("node:crypto");
  const { createSupabaseAdminClient } = await import("@/lib/supabase/admin");
  const { linkCodeHash } = await import("@/memory/whatsapp-memory");
  const admin = createSupabaseAdminClient();
  await admin.from("whatsapp_link_codes").delete().eq("user_id", user.id);
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const { error } = await admin.from("whatsapp_link_codes").insert({
    code_hash: linkCodeHash(code),
    user_id: user.id,
    expires_at: new Date(Date.now() + 10 * 60_000).toISOString(),
  });
  return error ? { error: "A code could not be created. Try again shortly." } : { code };
}

export async function unlinkWhatsApp(): Promise<ActionResult> {
  const { user } = await currentUser();
  if (!user) return signedOut;
  const { createSupabaseAdminClient } = await import("@/lib/supabase/admin");
  const { error } = await createSupabaseAdminClient().from("whatsapp_identities").update({ linked_user_id: null }).eq("linked_user_id", user.id);
  if (error) return { ok: false, error: "WhatsApp could not be unlinked. Try again." };
  revalidatePath("/portal", "layout");
  return { ok: true, message: "WhatsApp unlinked" };
}
