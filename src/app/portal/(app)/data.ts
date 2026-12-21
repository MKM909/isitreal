import { redirect } from "next/navigation";
import { sitePath } from "@/lib/site-config";

import { normalizePresentationPreferences } from "@/agent/personalization";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export interface ProfileRow {
  display_name: string;
  language: string;
  region: string;
  explanation_detail: "brief" | "balanced" | "detailed";
  topics: string[];
  community_opt_in: boolean;
  alert_preferences: { highRiskFindings?: boolean; reportedInteractions?: boolean };
}

export function defaultProfile(): ProfileRow {
  return {
    display_name: "",
    language: "English",
    region: "Nigeria",
    explanation_detail: "balanced",
    topics: [],
    community_opt_in: false,
    alert_preferences: {},
  };
}

/** The signed-in user and their profile. */
export async function getPortalContext() {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect(sitePath("/portal/sign-in"));
  const { data } = await supabase.from("profiles")
    .select("display_name,language,region,explanation_detail,topics,community_opt_in,alert_preferences")
    .eq("id", user.id).maybeSingle();
  const profile = { ...defaultProfile(), ...((data as ProfileRow | null) ?? {}) };
  const presentation = normalizePresentationPreferences(profile.language, profile.explanation_detail);
  return { supabase, user, profile, presentation };
}
