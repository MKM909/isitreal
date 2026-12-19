"use client";

import { useState, type FormEvent } from "react";

export function TrustedContactInvitationForm() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [inviteUrl, setInviteUrl] = useState("");
  const [copied, setCopied] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    setBusy(true);
    setError("");
    setInviteUrl("");
    try {
      const response = await fetch("/api/trusted-contact-invitations", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          displayName: String(form.get("displayName") ?? ""),
          email: String(form.get("email") ?? ""),
          phone: String(form.get("phone") ?? ""),
          alertHighRisk: form.get("alertHighRisk") === "on",
          alertReportedInteractions: form.get("alertReportedInteractions") === "on",
          shareContactEmail: form.get("shareContactEmail") === "on",
        }),
      });
      const body = await response.json().catch(() => null) as { inviteUrl?: unknown; error?: { message?: unknown } } | null;
      if (!response.ok || typeof body?.inviteUrl !== "string") {
        throw new Error(typeof body?.error?.message === "string" ? body.error.message : "The invitation could not be created.");
      }
      setInviteUrl(body.inviteUrl);
      formElement.reset();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The invitation could not be created.");
    } finally {
      setBusy(false);
    }
  }

  async function copyInvite() {
    if (!inviteUrl) return;
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
    } catch {
      setError("Copy failed. Select and copy the invitation link below.");
    }
  }

  return (
    <>
      <form onSubmit={submit} className="mt-5 space-y-3">
        <label className="block text-sm font-medium text-neutral-800">Contact name
          <input name="displayName" required maxLength={80} className="mt-1.5 w-full rounded-xl border border-neutral-300 px-3 py-2.5" />
        </label>
        <label className="block text-sm font-medium text-neutral-800">Contact email
          <input name="email" type="email" required maxLength={254} className="mt-1.5 w-full rounded-xl border border-neutral-300 px-3 py-2.5" />
        </label>
        <label className="block text-sm font-medium text-neutral-800">Phone, for a later WhatsApp alert option
          <input name="phone" type="tel" inputMode="tel" placeholder="+234…" maxLength={24} className="mt-1.5 w-full rounded-xl border border-neutral-300 px-3 py-2.5" />
        </label>
        <div className="space-y-2 border-t border-neutral-100 pt-4">
          <p className="text-sm font-medium text-neutral-800">Alert types to request</p>
          <Check name="alertHighRisk" label="High-risk findings" />
          <Check name="alertReportedInteractions" label="Reported clicks, information sharing, or payments" />
          <Check name="shareContactEmail" label="Let this contact see my email so they can check in with me" />
        </div>
        <button type="submit" disabled={busy} className="rounded-full border border-neutral-300 px-5 py-3 text-sm font-semibold text-black hover:bg-neutral-50 disabled:opacity-60">
          {busy ? "Creating invitation…" : "Create invitation link"}
        </button>
      </form>
      {inviteUrl && <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-950">
        <p className="font-semibold">Invitation ready</p>
        <p className="mt-1 text-xs leading-5">Send this one-time link to the contact yourself. It expires in 7 days and only the invited email can accept it. Alert access starts only after they accept.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" onClick={copyInvite} className="rounded-full bg-black px-4 py-2 text-xs font-semibold text-white">{copied ? "Copied" : "Copy invite link"}</button>
          <a href={`mailto:?subject=${encodeURIComponent("Is It Real trusted contact invitation")}&body=${encodeURIComponent(`Please review this Is It Real invitation: ${inviteUrl}`)}`} className="rounded-full border border-emerald-300 px-4 py-2 text-xs font-semibold text-emerald-950">Open email draft</a>
        </div>
        <p className="mt-3 break-all text-xs text-emerald-900">{inviteUrl}</p>
      </div>}
      {error && <p role="alert" className="mt-3 text-sm text-red-800">{error}</p>}
    </>
  );
}

function Check({ name, label }: { name: string; label: string }) {
  return <label className="flex items-start gap-2 text-sm leading-5 text-neutral-700"><input type="checkbox" name={name} className="mt-1 accent-emerald-700" /><span>{label}</span></label>;
}
