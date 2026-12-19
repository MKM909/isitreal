"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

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

export async function updatePreferences(formData: FormData): Promise<void> {
  const parsed = preferencesSchema.safeParse({
    displayName: formData.get("displayName"),
    language: formData.get("language"),
    region: formData.get("region"),
    explanationDetail: formData.get("explanationDetail"),
    topics: String(formData.get("topics") ?? "").split(",").map((topic) => topic.trim()).filter(Boolean),
    communityOptIn: formData.get("communityOptIn") === "on",
    highRiskAlerts: formData.get("highRiskAlerts") === "on",
    reportedInteractionAlerts: formData.get("reportedInteractionAlerts") === "on",
  });
  if (!parsed.success) return;

  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return;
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
  if (error) throw new Error("Your preferences could not be saved.");
  revalidatePath("/portal");
}

export async function removeTrustedContact(formData: FormData): Promise<void> {
  const contactId = z.string().uuid().safeParse(formData.get("contactId"));
  if (!contactId.success) return;
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return;
  const { error } = await supabase.from("trusted_contacts").delete()
    .eq("id", contactId.data)
    .eq("owner_user_id", user.id);
  if (error) throw new Error("The trusted contact could not be removed.");
  revalidatePath("/portal");
}

export async function markFamilyAlertRead(formData: FormData): Promise<void> {
  const alertId = z.string().uuid().safeParse(formData.get("alertId"));
  if (!alertId.success) return;
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return;
  const { error } = await supabase.from("family_alerts").update({ read_at: new Date().toISOString() })
    .eq("id", alertId.data)
    .eq("recipient_user_id", user.id)
    .is("read_at", null);
  if (error) throw new Error("This alert could not be marked as read.");
  revalidatePath("/portal");
}

export async function revokeTrustedContactConsent(formData: FormData): Promise<void> {
  const contactId = z.string().uuid().safeParse(formData.get("contactId"));
  if (!contactId.success) return;
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return;
  const { error } = await supabase.from("trusted_contacts").delete()
    .eq("id", contactId.data)
    .eq("accepted_user_id", user.id);
  if (error) throw new Error("Your trusted-contact connection could not be revoked.");
  revalidatePath("/portal");
}

export async function deleteCase(formData: FormData): Promise<void> {
  const caseId = z.string().uuid().safeParse(formData.get("caseId"));
  if (!caseId.success) return;
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return;
  await new SupabaseMemoryStore(supabase).deleteCase(user.id, caseId.data);
  revalidatePath("/portal");
  redirect("/portal");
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

export async function unlinkWhatsApp(): Promise<void> {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/portal/sign-in");
  const { createSupabaseAdminClient } = await import("@/lib/supabase/admin");
  await createSupabaseAdminClient().from("whatsapp_identities").update({ linked_user_id: null }).eq("linked_user_id", user.id);
  revalidatePath("/portal");
}
