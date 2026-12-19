"use client";

import { useEffect, useState, useTransition } from "react";
import { CircleCheck, Copy, ExternalLink, KeyRound } from "lucide-react";
import { toast } from "sonner";

import { createWhatsAppLinkCode, unlinkWhatsApp } from "@/app/portal/actions";
import { ConfirmAction } from "@/components/portal/ActionControls";
import { Button, buttonVariants } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";

const CODE_TTL_MS = 10 * 60_000;

export function WhatsAppLinkCard({ linked, whatsappNumber }: { linked: boolean; whatsappNumber?: string }) {
  const [code, setCode] = useState("");
  const [expiresAt, setExpiresAt] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [pending, startTransition] = useTransition();
  const chatUrl = whatsappNumber && code ? `https://wa.me/${whatsappNumber.replace(/\D/g, "")}?text=${encodeURIComponent(`LINK ${code}`)}` : "";
  const remaining = Math.max(0, expiresAt - now);
  const expired = Boolean(code) && remaining === 0;

  useEffect(() => {
    if (!code) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [code]);

  function getCode() {
    startTransition(async () => {
      const result = await createWhatsAppLinkCode().catch(() => ({ error: "A code could not be created. Check your connection." }));
      if ("code" in result) {
        setCode(result.code);
        setExpiresAt(Date.now() + CODE_TTL_MS);
        setNow(Date.now());
      } else {
        toast.error(result.error);
      }
    });
  }

  const minutes = Math.floor(remaining / 60_000);
  const seconds = Math.floor((remaining % 60_000) / 1000).toString().padStart(2, "0");

  return (
    <div className="space-y-4">
      {linked && (
        <p className="flex items-center gap-2 text-sm font-medium text-emerald-800"><CircleCheck className="size-4" /> Your WhatsApp chat is linked</p>
      )}
      <p className="text-sm leading-6 text-muted-foreground">
        {linked
          ? "Ava uses your settings on WhatsApp, your WhatsApp checks show in your cases, and your trusted contacts get the alerts you chose."
          : "Link your chat with Ava so it uses your settings, your WhatsApp checks show up in your cases, and your trusted contacts get the alerts you chose."}
      </p>

      {code && !expired ? (
        <div className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
          <p className="text-sm text-emerald-950">Send this to Ava on WhatsApp:</p>
          <div className="flex flex-wrap items-center gap-3">
            <p className="font-mono text-2xl font-semibold tracking-[0.2em] text-emerald-950">LINK {code}</p>
            <Button type="button" variant="outline" size="sm" className="bg-white" onClick={() => navigator.clipboard.writeText(`LINK ${code}`).then(() => toast.success("Copied"), () => toast.error("Copy failed"))}>
              <Copy /> Copy
            </Button>
          </div>
          <p className="text-xs tabular-nums text-emerald-900/80">Expires in {minutes}:{seconds}</p>
          {chatUrl && (
            <a href={chatUrl} target="_blank" rel="noreferrer noopener" className={cn(buttonVariants(), "h-10 w-full rounded-full bg-emerald-700 px-5 hover:bg-emerald-800 sm:w-auto")}>
              Open WhatsApp <ExternalLink />
            </a>
          )}
        </div>
      ) : (
        <div className="space-y-2">
          {expired && <p className="text-sm text-amber-800">That code expired. Get a new one.</p>}
          <Button type="button" onClick={getCode} disabled={pending} aria-busy={pending} variant={linked ? "outline" : "default"} className="h-10 rounded-full px-5">
            {pending ? <><Spinner /> Getting a code…</> : <><KeyRound /> {linked ? "Link another number" : "Get a link code"}</>}
          </Button>
        </div>
      )}

      {linked && (
        <ConfirmAction
          action={unlinkWhatsApp}
          title="Unlink WhatsApp?"
          description="Ava will stop using your portal settings on WhatsApp and new WhatsApp checks won’t show in your cases. Past cases stay."
          confirmLabel="Unlink"
          pendingLabel="Unlinking…"
          className="-ml-2 text-muted-foreground hover:text-destructive"
        >
          Unlink WhatsApp
        </ConfirmAction>
      )}
    </div>
  );
}
