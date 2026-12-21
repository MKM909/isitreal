"use client";

import { type FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, CircleAlert, Copy, Mail, UserPlus } from "lucide-react";
import { toast } from "sonner";

import { Button, buttonVariants } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";
import { sitePath } from "@/lib/site-config";

const OPTIONS = [
  { key: "alertHighRisk", label: "High-risk results", hint: "When Ava finds something dangerous in a message I check." },
  { key: "alertReportedInteractions", label: "When I report clicking, sharing details or paying", hint: "So they can help quickly." },
  { key: "shareContactEmail", label: "Show them my email", hint: "So they can check in with me." },
] as const;

type OptionKey = (typeof OPTIONS)[number]["key"];

export function TrustedContactInvitationForm() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [inviteUrl, setInviteUrl] = useState("");
  const [copied, setCopied] = useState(false);
  const [options, setOptions] = useState<Record<OptionKey, boolean>>({ alertHighRisk: true, alertReportedInteractions: true, shareContactEmail: false });

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const formElement = event.currentTarget;
    if (!formElement.reportValidity()) return;
    const form = new FormData(formElement);
    setBusy(true);
    setError("");
    setInviteUrl("");
    setCopied(false);
    try {
      const response = await fetch(sitePath("/api/trusted-contact-invitations"), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          displayName: String(form.get("displayName") ?? ""),
          email: String(form.get("email") ?? ""),
          phone: String(form.get("phone") ?? ""),
          ...options,
        }),
      });
      const body = await response.json().catch(() => null) as { inviteUrl?: unknown; error?: { message?: unknown } } | null;
      if (!response.ok || typeof body?.inviteUrl !== "string") {
        throw new Error(typeof body?.error?.message === "string" ? body.error.message : "The invitation could not be created.");
      }
      setInviteUrl(body.inviteUrl);
      formElement.reset();
      toast.success("Invitation link ready");
      router.refresh();
    } catch (caught) {
      setError(caught instanceof TypeError ? "You seem to be offline. Try again." : caught instanceof Error ? caught.message : "The invitation could not be created.");
    } finally {
      setBusy(false);
    }
  }

  async function copyInvite() {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
      toast.success("Link copied");
    } catch {
      toast.error("Copy failed. Select the link and copy it.");
    }
  }

  return (
    <div className="space-y-4">
      <form onSubmit={submit} className="space-y-5">
        <FieldGroup className="gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor="contact-name">Their name</FieldLabel>
              <Input id="contact-name" name="displayName" required maxLength={80} disabled={busy} placeholder="Mum" className="h-10 bg-white" />
            </Field>
            <Field>
              <FieldLabel htmlFor="contact-email">Their email</FieldLabel>
              <Input id="contact-email" name="email" type="email" required maxLength={254} disabled={busy} placeholder="name@example.com" className="h-10 bg-white" />
            </Field>
          </div>
          <Field>
            <FieldLabel htmlFor="contact-phone">Phone <span className="font-normal text-muted-foreground">(optional)</span></FieldLabel>
            <Input id="contact-phone" name="phone" type="tel" inputMode="tel" placeholder="+234…" maxLength={24} disabled={busy} className="h-10 bg-white sm:max-w-xs" />
            <FieldDescription>Saved for WhatsApp alerts later. Not used yet.</FieldDescription>
          </Field>
        </FieldGroup>

        <fieldset className="space-y-3 rounded-xl border bg-muted/30 p-4">
          <legend className="px-1 text-sm font-medium">What they’ll be told about</legend>
          {OPTIONS.map((option) => (
            <label key={option.key} className="flex cursor-pointer items-start gap-3">
              <Checkbox
                checked={options[option.key]}
                onCheckedChange={(checked) => setOptions((current) => ({ ...current, [option.key]: checked === true }))}
                disabled={busy}
                className="mt-0.5"
              />
              <span className="text-sm leading-5">
                <span className="block font-medium">{option.label}</span>
                <span className="block text-muted-foreground">{option.hint}</span>
              </span>
            </label>
          ))}
        </fieldset>

        {error && <p role="alert" className="flex items-center gap-2 text-sm text-destructive"><CircleAlert className="size-4 shrink-0" />{error}</p>}

        <Button type="submit" disabled={busy} aria-busy={busy} className="h-10 w-full rounded-full px-5 sm:w-auto">
          {busy ? <><Spinner /> Creating invitation…</> : <><UserPlus /> Create invitation link</>}
        </Button>
      </form>

      {inviteUrl && (
        <div role="status" className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-950">
          <div>
            <p className="text-sm font-semibold">Invitation ready. Send it to them yourself</p>
            <p className="mt-1 text-xs leading-5 text-emerald-900/80">It works once, expires in 7 days, and only the invited email can accept it. Nothing is shared until they accept.</p>
          </div>
          <p className="break-all rounded-lg bg-white/70 px-3 py-2 font-mono text-xs">{inviteUrl}</p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" onClick={copyInvite} className="h-9 rounded-full px-4">{copied ? <><Check /> Copied</> : <><Copy /> Copy link</>}</Button>
            <a
              href={`https://wa.me/?text=${encodeURIComponent(`I've added you as a trusted contact on Is It Real. Accept here: ${inviteUrl}`)}`}
              target="_blank"
              rel="noreferrer noopener"
              className={cn(buttonVariants({ variant: "outline", size: "sm" }), "h-9 rounded-full bg-white px-4")}
            >
              Share on WhatsApp
            </a>
            <a
              href={`mailto:?subject=${encodeURIComponent("Is It Real trusted contact invitation")}&body=${encodeURIComponent(`Please accept my Is It Real invitation: ${inviteUrl}`)}`}
              className={cn(buttonVariants({ variant: "outline", size: "sm" }), "h-9 rounded-full bg-white px-4")}
            >
              <Mail /> Email
            </a>
          </div>
        </div>
      )}
    </div>
  );
}
