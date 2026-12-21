import Link from "next/link";
import { redirect } from "next/navigation";

import { AuthForm } from "@/components/portal/AuthForm";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { sitePath } from "@/lib/site-config";
import { getSafeNextPath } from "@/lib/trusted-contact-invitations";

export const dynamic = "force-dynamic";

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ error?: string; check_email?: string; next?: string }> }) {
  const params = await searchParams;
  const next = getSafeNextPath(params.next);
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (user) redirect(sitePath(next));

  return (
    <section className="mx-auto flex w-full max-w-lg flex-1 flex-col justify-center px-5 py-16">
      <Link href="/" className="text-sm text-neutral-500 hover:text-black">← Back to home</Link>
      <h1 className="mt-8 text-4xl font-semibold tracking-tight text-black">Your private case history</h1>
      <p className="mt-3 text-neutral-600">Sign in to investigate messages, keep cases, and manage your memory and trusted contacts.</p>
      {params.error && <p role="alert" className="mt-5 rounded-xl bg-red-50 p-3 text-sm text-red-800">{params.error}</p>}
      {params.check_email && <p role="status" className="mt-5 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900">Check your email to confirm your account, then sign in.</p>}
      <AuthForm next={next} />
      <p className="mt-4 text-center text-sm text-neutral-500">Your email and password are handled by Supabase Auth. See our <Link href="/privacy" className="underline underline-offset-2 hover:text-black">privacy policy</Link>.</p>
    </section>
  );
}
