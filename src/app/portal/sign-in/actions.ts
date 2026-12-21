"use server";

import { redirect } from "next/navigation";
import { z } from "zod";

import { createSupabaseServerClient } from "@/lib/supabase/server";
import { checkPasswordStrength } from "@/lib/password-strength";
import { getSafeNextPath } from "@/lib/trusted-contact-invitations";
import { sitePath, siteConfig } from "@/lib/site-config";

const credentialsSchema = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(8).max(128),
});

export type AuthFormState = { error: string | null; field?: "email" | "password" };

type AuthError = { status?: number; code?: string; message: string };

function friendlyAuthError(error: AuthError, mode: "signin" | "signup"): AuthFormState {
  switch (error.code) {
    case "user_already_exists":
    case "email_exists":
      return { error: "An account with this email already exists. Sign in instead.", field: "email" };
    case "invalid_credentials":
      return { error: "Wrong email or password.", field: "password" };
    case "email_not_confirmed":
      return { error: "Confirm your email address first, then sign in.", field: "email" };
    case "email_address_invalid":
      return { error: "That email address can't be used. Try a different one.", field: "email" };
    case "weak_password":
      return { error: "That password is too weak. Make it longer, and mix letters, numbers and symbols.", field: "password" };
    case "over_email_send_rate_limit":
    case "over_request_rate_limit":
      return { error: "Too many attempts. Wait a minute and try again." };
    case "signup_disabled":
      return { error: "New sign-ups are turned off right now." };
  }
  return { error: mode === "signup" ? "We couldn't create your account. Please try again." : "We couldn't sign you in. Please try again." };
}

export async function authenticate(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const mode = formData.get("intent") === "signup" ? "signup" : "signin";
  const next = getSafeNextPath(String(formData.get("next") ?? ""));
  const parsed = credentialsSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!parsed.success) {
    const emailBad = parsed.error.issues.some((issue) => issue.path[0] === "email");
    return emailBad
      ? { error: "Enter a valid email address.", field: "email" }
      : { error: "Your password needs at least 8 characters.", field: "password" };
  }

  const supabase = await createSupabaseServerClient();

  if (mode === "signin") {
    const { error } = await supabase.auth.signInWithPassword(parsed.data);
    if (error) {
      console.error("[portal] signIn failed:", error.status, error.code, error.message);
      return friendlyAuthError(error, "signin");
    }
    redirect(sitePath(next));
  }

  if (!checkPasswordStrength(parsed.data.password).acceptable) {
    return { error: "That password is too weak. Make it longer, and mix letters, numbers and symbols.", field: "password" };
  }

  const appUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim() || siteConfig.url;
  const confirmationUrl = new URL(sitePath("/auth/confirm"), new URL(appUrl).origin);
  confirmationUrl.searchParams.set("next", next);
  const { data, error } = await supabase.auth.signUp({
    ...parsed.data,
    options: { emailRedirectTo: confirmationUrl.toString() },
  });
  if (error) {
    console.error("[portal] signUp failed:", error.status, error.code, error.message);
    return friendlyAuthError(error, "signup");
  }
  // With email confirmation on, Supabase hides duplicates by returning a user with no identities.
  if (data.user && data.user.identities?.length === 0) {
    return friendlyAuthError({ code: "user_already_exists", message: "" }, "signup");
  }
  // With email confirmation off, Supabase returns a session right away: go straight in.
  if (data.session) redirect(sitePath(next));
  redirect(sitePath(`/portal/sign-in?check_email=1&next=${encodeURIComponent(next)}`));
}

export async function signOut(): Promise<void> {
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut();
  redirect(sitePath("/portal/sign-in"));
}
