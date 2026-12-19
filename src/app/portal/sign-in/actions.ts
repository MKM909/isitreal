"use server";

import { redirect } from "next/navigation";
import { z } from "zod";

import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSafeNextPath } from "@/lib/trusted-contact-invitations";

const credentialsSchema = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(8).max(128),
});

export async function signIn(formData: FormData): Promise<void> {
  const next = getSafeNextPath(String(formData.get("next") ?? ""));
  const parsed = credentialsSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!parsed.success) redirect(`/portal/sign-in?error=Check%20your%20email%20and%20password.&next=${encodeURIComponent(next)}`);

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) redirect(`/portal/sign-in?error=Unable%20to%20sign%20in.&next=${encodeURIComponent(next)}`);
  redirect(next);
}

export async function signUp(formData: FormData): Promise<void> {
  const next = getSafeNextPath(String(formData.get("next") ?? ""));
  const parsed = credentialsSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!parsed.success) redirect(`/portal/sign-in?error=Use%20a%20valid%20email%20and%20a%20password%20with%20at%20least%208%20characters.&next=${encodeURIComponent(next)}`);

  const supabase = await createSupabaseServerClient();
  const appOrigin = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  const confirmationUrl = new URL("/auth/confirm", appOrigin || "http://localhost:3000");
  confirmationUrl.searchParams.set("next", next);
  const { error } = await supabase.auth.signUp({
    ...parsed.data,
    options: { emailRedirectTo: confirmationUrl.toString() },
  });
  if (error) redirect(`/portal/sign-in?error=Unable%20to%20create%20an%20account.&next=${encodeURIComponent(next)}`);
  redirect(`/portal/sign-in?check_email=1&next=${encodeURIComponent(next)}`);
}

export async function signOut(): Promise<void> {
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut();
  redirect("/portal/sign-in");
}
