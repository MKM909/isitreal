"use client";

import { type DragEvent, type FormEvent, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Check, CircleAlert, ExternalLink, ImagePlus, RotateCcw, X } from "lucide-react";
import { toast } from "sonner";

import type { InvestigationResponse } from "@/agent/contracts";
import { CaseStatusBadge, FindingBadge, LinkRiskBadge, ToneBadge } from "@/components/portal/StatusBadge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { sitePath } from "@/lib/site-config";

type CaseEvent =
  | { type: "progress"; message: string }
  | { type: "result"; result: InvestigationResponse }
  | { type: "error"; message: string };

const MAX_TEXT = 8_000;
const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"];

export const REPORTED_ACTIONS = [
  { value: "none", label: "Nothing reported" },
  { value: "clicked_link", label: "They clicked or opened the link" },
  { value: "entered_personal_info", label: "They entered personal or bank details" },
  { value: "shared_code", label: "They shared a verification code" },
  { value: "paid_money", label: "They sent money" },
];

function formatBytes(bytes: number) {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function InvestigationComposer({ language, region }: { language: string; region: string }) {
  const router = useRouter();
  const fileInput = useRef<HTMLInputElement>(null);
  const [text, setText] = useState("");
  const [screenshot, setScreenshot] = useState<File | null>(null);
  const [reportedAction, setReportedAction] = useState("none");
  const [fieldError, setFieldError] = useState("");
  const [dragging, setDragging] = useState(false);

  const [busy, setBusy] = useState(false);
  const [steps, setSteps] = useState<string[]>([]);
  const [startedAt, setStartedAt] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState("");
  const [result, setResult] = useState<InvestigationResponse | null>(null);

  useEffect(() => {
    if (!busy) return;
    const timer = setInterval(() => setElapsed(Math.floor((Date.now() - startedAt) / 1000)), 1000);
    return () => clearInterval(timer);
  }, [busy, startedAt]);

  function pickFile(file: File | undefined) {
    setFieldError("");
    if (!file) return;
    if (!IMAGE_TYPES.includes(file.type)) {
      setFieldError("Screenshots must be PNG, JPEG or WebP.");
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setFieldError(`That image is ${formatBytes(file.size)}. The limit is 4 MB.`);
      return;
    }
    setScreenshot(file);
  }

  function onDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    if (!busy) pickFile(event.dataTransfer.files?.[0]);
  }

  function addStep(message: string) {
    setSteps((current) => (current.at(-1) === message ? current : [...current, message]));
  }

  async function submit(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    if (busy) return;
    if (!text.trim() && !screenshot) {
      setFieldError("Paste a message or link, or add a screenshot.");
      return;
    }
    setFieldError("");
    setBusy(true);
    setError("");
    setResult(null);
    setStartedAt(Date.now());
    setElapsed(0);
    setSteps([screenshot ? "Reading and privately storing your screenshot" : "Starting your check"]);

    const form = new FormData();
    form.set("text", text);
    if (screenshot) form.set("screenshot", screenshot);
    form.set("reportedAction", reportedAction);
    form.set("language", language);
    form.set("region", region);

    try {
      const response = await fetch(sitePath("/api/cases"), { method: "POST", body: form });
      if (!response.ok) {
        const body = await response.json().catch(() => null) as { error?: { message?: string } } | null;
        throw new Error(body?.error?.message ?? "The check could not be started.");
      }
      if (!response.body) throw new Error("The check did not return any progress.");

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let pending = "";
      let completed = false;
      while (true) {
        const { done, value } = await reader.read();
        pending += decoder.decode(value, { stream: !done });
        const frames = pending.split("\n\n");
        pending = frames.pop() ?? "";
        for (const frame of frames) {
          const parsed = parseEventFrame(frame);
          if (!parsed) continue;
          if (parsed.type === "progress") addStep(parsed.message.replace(/…$/, ""));
          if (parsed.type === "result") {
            setResult(parsed.result);
            completed = true;
          }
          if (parsed.type === "error") throw new Error(parsed.message);
        }
        if (done) break;
      }
      if (!completed) throw new Error("The check ended before a result was saved.");
      setText("");
      setScreenshot(null);
      setReportedAction("none");
      toast.success("Check complete", { description: "Saved to your cases." });
      router.refresh();
    } catch (caught) {
      const message = caught instanceof TypeError
        ? "You seem to be offline. Check your connection and try again."
        : caught instanceof Error ? caught.message : "The check could not be completed.";
      setError(message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <Card className="gap-0 overflow-hidden py-0">
        <form onSubmit={submit} noValidate>
          <CardContent className="space-y-4 p-4 sm:p-6">
            <Field data-invalid={Boolean(fieldError) || undefined}>
              <FieldLabel htmlFor="investigation-text" className="sr-only">Message, claim or link</FieldLabel>
              <Textarea
                id="investigation-text"
                value={text}
                onChange={(event) => { setText(event.target.value); setFieldError(""); }}
                maxLength={MAX_TEXT}
                rows={5}
                disabled={busy}
                autoFocus
                placeholder="Paste the message, claim or link you want checked…"
                className="min-h-32 resize-y rounded-xl bg-white text-[15px] leading-6 md:text-[15px]"
              />
              <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
                <span>Remove private details that the check doesn’t need.</span>
                <span className={cn("tabular-nums", text.length > MAX_TEXT * 0.9 && "text-amber-700")}>{text.length.toLocaleString()}/{MAX_TEXT.toLocaleString()}</span>
              </div>
            </Field>

            <div
              onDragOver={(event) => { event.preventDefault(); if (!busy) setDragging(true); }}
              onDragLeave={() => setDragging(false)}
              onDrop={onDrop}
              className={cn(
                "rounded-xl border border-dashed border-input transition-colors",
                dragging && "border-emerald-500 bg-emerald-50/60",
              )}
            >
              <input
                ref={fileInput}
                type="file"
                accept={IMAGE_TYPES.join(",")}
                className="sr-only"
                tabIndex={-1}
                aria-hidden
                onChange={(event) => { pickFile(event.target.files?.[0]); event.target.value = ""; }}
              />
              {screenshot ? (
                <div className="flex items-center gap-3 p-3">
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-muted"><ImagePlus className="size-4 text-muted-foreground" /></span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{screenshot.name}</p>
                    <p className="text-xs text-muted-foreground">{formatBytes(screenshot.size)} · stored privately, its text is read to check it</p>
                  </div>
                  <Button type="button" variant="ghost" size="icon" disabled={busy} onClick={() => setScreenshot(null)} aria-label="Remove screenshot">
                    <X />
                  </Button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => fileInput.current?.click()}
                  className="flex w-full items-center gap-3 rounded-xl p-3 text-left outline-none transition-colors hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50"
                >
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-muted"><ImagePlus className="size-4 text-muted-foreground" /></span>
                  <span className="min-w-0">
                    <span className="block text-sm font-medium">Add a screenshot <span className="font-normal text-muted-foreground">(optional)</span></span>
                    <span className="block text-xs text-muted-foreground">Tap to choose, or drop it here. PNG, JPEG or WebP, up to 4 MB.</span>
                  </span>
                </button>
              )}
            </div>

            <Field>
              <FieldLabel htmlFor="reported-action">Has the person who got it already done anything?</FieldLabel>
              <Select items={REPORTED_ACTIONS} value={reportedAction} onValueChange={(value) => setReportedAction(String(value ?? "none"))} disabled={busy}>
                <SelectTrigger id="reported-action" className="h-10 w-full bg-white sm:max-w-sm">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {REPORTED_ACTIONS.map((item) => <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}
                </SelectContent>
              </Select>
              <FieldDescription>Only what they told you directly. This helps Ava give the right next steps.</FieldDescription>
            </Field>

            {fieldError && (
              <p role="alert" className="flex items-center gap-2 text-sm text-destructive"><CircleAlert className="size-4 shrink-0" />{fieldError}</p>
            )}
          </CardContent>

          <div className="flex flex-col-reverse gap-3 border-t bg-muted/40 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <p className="text-xs text-muted-foreground">Answers in {language}, with sources from {region || "your region"}.</p>
            <Button type="submit" size="lg" disabled={busy} aria-busy={busy} className="h-11 w-full rounded-full px-6 sm:h-10 sm:w-auto">
              {busy ? <><Spinner /> Checking…</> : <>Check it <ArrowRight /></>}
            </Button>
          </div>
        </form>
      </Card>

      {busy && <ProgressCard steps={steps} elapsed={elapsed} />}

      {error && (
        <div role="alert" className="flex flex-col gap-3 rounded-xl border border-red-200 bg-red-50 p-4 sm:flex-row sm:items-center">
          <CircleAlert className="size-5 shrink-0 text-red-600" />
          <div className="flex-1">
            <p className="text-sm font-medium text-red-900">The check didn’t finish</p>
            <p className="text-sm text-red-800">{error}</p>
          </div>
          <Button variant="outline" onClick={() => submit()} className="bg-white"><RotateCcw /> Try again</Button>
        </div>
      )}

      {result && <InvestigationResultView result={result} showOpenCase />}
    </div>
  );
}

function ProgressCard({ steps, elapsed }: { steps: string[]; elapsed: number }) {
  return (
    <Card className="py-4" aria-live="polite">
      <CardContent className="px-4 sm:px-6">
        <div className="mb-3 flex items-center justify-between">
          <p className="text-sm font-medium">Ava is checking</p>
          <span className="text-xs tabular-nums text-muted-foreground">{elapsed}s</span>
        </div>
        <ol className="space-y-2.5">
          {steps.map((step, index) => {
            const current = index === steps.length - 1;
            return (
              <li key={`${index}-${step}`} className="flex items-start gap-2.5 text-sm">
                {current ? <Spinner className="mt-0.5 text-emerald-600" /> : <Check className="mt-0.5 size-4 shrink-0 text-emerald-600" />}
                <span className={current ? "text-foreground" : "text-muted-foreground"}>{step}</span>
              </li>
            );
          })}
        </ol>
        {elapsed > 25 && <p className="mt-3 text-xs text-muted-foreground">Thorough checks can take up to a minute. You can keep this page open.</p>}
      </CardContent>
    </Card>
  );
}

export function InvestigationResultView({ result, showOpenCase = false }: { result: InvestigationResponse; showOpenCase?: boolean }) {
  return (
    <Card className="gap-0 py-0">
      <CardContent className="space-y-5 p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold">What Ava found</h2>
          <div className="flex items-center gap-2">
            <ToneBadge tone="neutral">{result.confidence.level.charAt(0).toUpperCase() + result.confidence.level.slice(1)} confidence</ToneBadge>
            <CaseStatusBadge status={result.status} />
          </div>
        </div>
        <p className="text-[15px] leading-7 text-foreground">{result.summary}</p>
        {result.confidence.rationale && <p className="text-xs leading-5 text-muted-foreground">{result.confidence.rationale}</p>}

        {(result.claims.length > 0 || result.links.length > 0) && (
          <ul className="divide-y rounded-xl border">
            {result.claims.map((claim, index) => (
              <li key={`${claim.claim}-${index}`} className="space-y-1.5 p-3.5 sm:p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <p className="min-w-0 flex-1 text-sm font-medium">{claim.claim}</p>
                  <FindingBadge finding={claim.finding} />
                </div>
                <p className="text-sm leading-6 text-muted-foreground">{claim.explanation}</p>
              </li>
            ))}
            {result.links.map((link) => (
              <li key={link.url} className="space-y-1.5 p-3.5 sm:p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <p className="min-w-0 flex-1 break-all font-mono text-xs leading-5 text-foreground">{link.url}</p>
                  <LinkRiskBadge risk={link.risk} />
                </div>
                <p className="text-sm leading-6 text-muted-foreground">{link.summary}</p>
              </li>
            ))}
          </ul>
        )}

        {result.advice.length > 0 && (
          <div className="rounded-xl bg-emerald-50/70 p-4">
            <h3 className="text-sm font-semibold text-emerald-950">What you can do</h3>
            <ul className="mt-2 space-y-1.5 text-sm leading-6 text-emerald-950/85">
              {result.advice.map((advice) => <li key={advice} className="flex gap-2"><Check className="mt-1 size-4 shrink-0 text-emerald-600" />{advice}</li>)}
            </ul>
          </div>
        )}

        {result.sources.length > 0 && (
          <div>
            <h3 className="text-sm font-semibold">Sources checked</h3>
            <ul className="mt-2 space-y-3">
              {result.sources.map((source, index) => (
                <li key={`${source.url}-${index}`} className="text-sm">
                  <a href={source.url} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 font-medium text-emerald-800 underline decoration-emerald-300 underline-offset-2 hover:text-emerald-950">
                    {source.title || source.domain || source.url} <ExternalLink className="size-3" />
                  </a>
                  <p className="mt-0.5 text-xs leading-5 text-muted-foreground">{source.evidenceSummary}</p>
                </li>
              ))}
            </ul>
          </div>
        )}

        {showOpenCase && result.caseId && (
          <Link href={`/portal/cases/${result.caseId}`} className={cn(buttonVariants({ variant: "outline" }), "h-10 w-full rounded-full sm:w-auto")}>
            Open case and ask follow-ups <ArrowRight />
          </Link>
        )}
      </CardContent>
    </Card>
  );
}

function parseEventFrame(frame: string): CaseEvent | null {
  const eventName = frame.split("\n").find((line) => line.startsWith("event: "))?.slice(7);
  const dataText = frame.split("\n").find((line) => line.startsWith("data: "))?.slice(6);
  if (!eventName || !dataText) return null;
  try {
    const data = JSON.parse(dataText) as Record<string, unknown>;
    if (eventName === "progress" && typeof data.message === "string") return { type: "progress", message: data.message };
    if (eventName === "result" && typeof data.caseId === "string") return { type: "result", result: data as unknown as InvestigationResponse };
    if (eventName === "error") {
      const nested = data.error as { message?: unknown } | undefined;
      return { type: "error", message: typeof nested?.message === "string" ? nested.message : "The check failed." };
    }
    return null;
  } catch {
    return null;
  }
}
