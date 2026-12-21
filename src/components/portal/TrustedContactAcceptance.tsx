"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { sitePath } from "@/lib/site-config";

export function TrustedContactAcceptance(props: {
  token: string;
  ownerName: string;
  contactName: string;
  acceptHighRisk: boolean;
  acceptReportedInteractions: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      const response = await fetch(sitePath("/api/trusted-contact-invitations/accept"), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          token: props.token,
          acceptHighRisk: form.get("acceptHighRisk") === "on",
          acceptReportedInteractions: form.get("acceptReportedInteractions") === "on",
        }),
      });
      const body = await response.json().catch(() => null) as { error?: { message?: unknown } } | null;
      if (!response.ok) throw new Error(typeof body?.error?.message === "string" ? body.error.message : "The invitation could not be accepted.");
      router.replace("/portal");
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The invitation could not be accepted.");
    } finally {
      setBusy(false);
    }
  }

  return <section className="mx-auto w-full max-w-lg flex-1 px-5 py-16">
    <p className="text-xs font-semibold uppercase tracking-[0.18em] text-emerald-800">Trusted contact invitation</p>
    <h1 className="mt-3 text-4xl font-semibold tracking-tight text-black">Support {props.ownerName || "someone who trusts you"}?</h1>
    <p className="mt-3 text-neutral-600">{props.ownerName || "This person"} invited you to receive limited safety updates about {props.contactName || "their checks"}. You’ll see a summary, what was checked, sources, and advice. The original message and screenshots stay private.</p>
    <form onSubmit={submit} className="mt-7 space-y-4 rounded-2xl border border-neutral-200 p-6">
      <p className="text-sm font-semibold text-neutral-900">Choose which alerts you agree to receive</p>
      <label className="flex items-start gap-3 text-sm leading-5 text-neutral-700"><input name="acceptHighRisk" type="checkbox" defaultChecked={props.acceptHighRisk} className="mt-1 accent-emerald-700" /><span>High-risk findings</span></label>
      <label className="flex items-start gap-3 text-sm leading-5 text-neutral-700"><input name="acceptReportedInteractions" type="checkbox" defaultChecked={props.acceptReportedInteractions} className="mt-1 accent-emerald-700" /><span>When the person reports clicking a link, sharing information, or sending money</span></label>
      <p className="text-xs leading-5 text-neutral-500">You can decline either alert type. The inviter’s preferences must also allow an alert before anything is shared.</p>
      {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      <button type="submit" disabled={busy} className="w-full rounded-full bg-black px-5 py-3 font-semibold text-white disabled:opacity-60">{busy ? "Saving consent…" : "Accept invitation"}</button>
    </form>
  </section>;
}
