"use client";

import { useState } from "react";

import { createWhatsAppLinkCode, unlinkWhatsApp } from "@/app/portal/actions";

export function WhatsAppLinkCard({ linked, whatsappNumber }: { linked: boolean; whatsappNumber?: string }) {
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const chatUrl = whatsappNumber && code ? `https://wa.me/${whatsappNumber.replace(/\D/g, "")}?text=${encodeURIComponent(`LINK ${code}`)}` : "";

  async function getCode() {
    setBusy(true);
    setError("");
    const result = await createWhatsAppLinkCode().catch(() => ({ error: "A code could not be created." }));
    setBusy(false);
    if ("code" in result) setCode(result.code); else setError(result.error);
  }

  return (
    <div>
      <p className="mt-2 text-sm leading-6 text-neutral-600">
        {linked
          ? "Your WhatsApp chat with Is It Real is linked. It uses your settings here, your WhatsApp checks show in your cases, and your trusted contacts get the alerts you chose."
          : "Link your WhatsApp chat so the bot uses your settings, your WhatsApp checks show here, and your trusted contacts get the alerts you chose."}
      </p>
      {code ? (
        <div className="mt-4 rounded-2xl bg-emerald-50 p-4">
          <p className="text-sm text-neutral-700">Send this message to the Is It Real WhatsApp bot within 10 minutes:</p>
          <p className="mt-2 font-mono text-2xl font-semibold tracking-widest text-black">LINK {code}</p>
          {chatUrl && <a href={chatUrl} target="_blank" rel="noreferrer" className="mt-3 inline-block rounded-full bg-emerald-700 px-4 py-2 text-sm font-semibold text-white">Open WhatsApp</a>}
        </div>
      ) : (
        <button type="button" onClick={getCode} disabled={busy} className="mt-4 rounded-full bg-black px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">
          {busy ? "Getting a code…" : linked ? "Link another WhatsApp number" : "Get a link code"}
        </button>
      )}
      {error && <p className="mt-2 text-sm text-red-700" role="alert">{error}</p>}
      {linked && (
        <form action={unlinkWhatsApp} className="mt-3">
          <button type="submit" className="rounded-full px-3 py-2 text-sm text-red-700 hover:bg-red-50">Unlink WhatsApp</button>
        </form>
      )}
    </div>
  );
}
