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
