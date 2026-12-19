import Link from "next/link";
import { redirect } from "next/navigation";

import { signIn, signUp } from "./actions";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSafeNextPath } from "@/lib/trusted-contact-invitations";

export const dynamic = "force-dynamic";

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ error?: string; check_email?: string; next?: string }> }) {
  const params = await searchParams;
  const next = getSafeNextPath(params.next);
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (user) redirect(next);

  return (
    <section className="mx-auto flex w-full max-w-lg flex-1 flex-col justify-center px-5 py-16">
      <Link href="/" className="text-sm text-neutral-500 hover:text-black">← Back to home</Link>
      <h1 className="mt-8 text-4xl font-semibold tracking-tight text-black">Your private case history</h1>
      <p className="mt-3 text-neutral-600">Sign in to investigate messages, keep cases, and manage your memory and trusted contacts.</p>
      {params.error && <p role="alert" className="mt-5 rounded-xl bg-red-50 p-3 text-sm text-red-800">{params.error}</p>}
      {params.check_email && <p role="status" className="mt-5 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900">Check your email to confirm your account, then sign in.</p>}
      <form className="mt-8 space-y-4 rounded-2xl border border-neutral-200 p-6">
        <input type="hidden" name="next" value={next} />
        <label className="block text-sm font-medium text-neutral-800">
          Email
          <input name="email" type="email" autoComplete="email" required maxLength={254} className="mt-2 w-full rounded-xl border border-neutral-300 px-4 py-3 outline-none focus:border-emerald-700" />
        </label>
        <label className="block text-sm font-medium text-neutral-800">
          Password
          <input name="password" type="password" autoComplete="current-password" required minLength={8} maxLength={128} className="mt-2 w-full rounded-xl border border-neutral-300 px-4 py-3 outline-none focus:border-emerald-700" />
        </label>
        <button className="w-full rounded-full bg-black px-5 py-3 font-semibold text-white hover:bg-neutral-800" type="submit" formAction={signIn}>Sign in</button>
        <button className="w-full rounded-full border border-neutral-300 px-5 py-3 font-semibold text-black hover:bg-neutral-50" type="submit" formAction={signUp}>Create account</button>
      </form>
      <p className="mt-4 text-center text-sm text-neutral-500">Your email and password are handled by Supabase Auth.</p>
    </section>
  );
}
