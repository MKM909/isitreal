"use client";

import { type FormEvent, useState } from "react";
import { useRouter } from "next/navigation";

import type { InvestigationResponse } from "@/agent/contracts";

type CaseEvent =
  | { type: "progress"; message: string }
  | { type: "result"; result: InvestigationResponse }
  | { type: "error"; message: string };

export function InvestigationComposer({ language, region }: { language: string; region: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<string>("");
  const [error, setError] = useState<string>("");
  const [result, setResult] = useState<InvestigationResponse | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const formElement = event.currentTarget;
    setBusy(true);
    setError("");
    setResult(null);
    const form = new FormData(formElement);
    const screenshot = form.get("screenshot");
    form.set("language", language);
    form.set("region", region);
    setProgress(screenshot instanceof File && screenshot.size > 0 ? "Reading and privately storing your screenshot…" : "Starting your investigation…");
    try {
      const response = await fetch("/api/cases", {
        method: "POST",
        body: form,
      });
      if (!response.ok) {
        const body = await response.json().catch(() => null) as { error?: { message?: string } } | null;
        throw new Error(body?.error?.message ?? "The investigation could not be started.");
      }
      if (!response.body) throw new Error("The investigation did not return a progress stream.");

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
          const event = parseEventFrame(frame);
          if (!event) continue;
          if (event.type === "progress") setProgress(event.message);
          if (event.type === "result") {
            setResult(event.result);
            setProgress("Saved to your private case history.");
            completed = true;
            router.refresh();
          }
          if (event.type === "error") throw new Error(event.message);
        }
        if (done) break;
      }
      if (!completed) throw new Error("The investigation ended before a result was saved.");
      formElement.reset();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The investigation could not be completed.");
      setProgress("");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-3xl bg-[#f4f4f5] p-5 sm:p-7">
      <div className="max-w-2xl">
        <h2 className="text-2xl font-semibold tracking-tight text-black">Check something</h2>
        <p className="mt-2 text-sm leading-6 text-neutral-600">Paste a message, claim, or link. Remove private details that are not needed for the check.</p>
      </div>
      <form onSubmit={submit} className="mt-5 space-y-3">
        <label className="sr-only" htmlFor="investigation-text">Message, claim, or link</label>
        <textarea id="investigation-text" name="text" maxLength={8_000} rows={5} disabled={busy}
          placeholder="Paste the message, claim, or link you want checked…"
          className="w-full resize-y rounded-2xl border border-neutral-300 bg-white p-4 text-sm leading-6 text-neutral-900 outline-none focus:border-emerald-700 disabled:opacity-70" />
        <label className="block text-sm font-medium text-neutral-800">
          Add a screenshot (PNG, JPEG, or WebP; up to 4 MB)
          <input name="screenshot" type="file" accept="image/png,image/jpeg,image/webp" disabled={busy}
            className="mt-2 block w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm file:mr-3 file:rounded-full file:border-0 file:bg-neutral-100 file:px-4 file:py-2" />
          <span className="mt-1 block text-xs font-normal leading-5 text-neutral-500">Stored as a private Cloudinary asset. Its visible text is sent to DeepSeek for reading.</span>
        </label>
        <label className="block text-sm font-medium text-neutral-800">
          Has the person who received it told you they already did anything?
          <select name="reportedAction" disabled={busy} defaultValue="none" className="mt-1.5 w-full rounded-xl border border-neutral-300 bg-white px-3 py-2.5">
            <option value="none">Nothing reported</option>
            <option value="clicked_link">They said they clicked or opened the link</option>
            <option value="entered_personal_info">They said they entered personal or bank information</option>
            <option value="shared_code">They said they shared a verification code</option>
            <option value="paid_money">They said they sent money</option>
          </select>
          <span className="mt-1 block text-xs font-normal leading-5 text-neutral-500">This is separate from the forwarded message. Only report what they told you directly.</span>
        </label>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-neutral-500">Remove personal details that are not needed for the check.</p>
          <button type="submit" disabled={busy} className="rounded-full bg-black px-6 py-3 text-sm font-semibold text-white transition hover:bg-neutral-800 disabled:cursor-wait disabled:opacity-60">
            {busy ? "Checking…" : "Check it"}
          </button>
        </div>
      </form>
      {progress && <p role="status" className="mt-4 rounded-xl border border-emerald-200 bg-white px-4 py-3 text-sm text-emerald-900">{progress}</p>}
      {error && <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-white px-4 py-3 text-sm text-red-800">{error}</p>}
      {result && <InvestigationResultView result={result} />}
    </section>
  );
}

export function InvestigationResultView({ result }: { result: InvestigationResponse }) {
  return (
    <div className="mt-6 rounded-2xl border border-neutral-200 bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold text-black">What I found</h3>
        <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium capitalize text-emerald-900">{result.status.replaceAll("_", " ")}</span>
      </div>
      <p className="mt-3 text-sm leading-6 text-neutral-800">{result.summary}</p>
      <p className="mt-3 text-xs text-neutral-500">Confidence: {result.confidence.level}. {result.confidence.rationale}</p>
      {result.claims.map((claim, index) => (
        <div key={`${claim.claim}-${index}`} className="mt-4 border-t border-neutral-100 pt-4">
          <p className="text-sm font-semibold text-black">{claim.finding.replaceAll("_", " ")}: {claim.claim}</p>
          <p className="mt-1 text-sm leading-6 text-neutral-700">{claim.explanation}</p>
        </div>
      ))}
      {result.links.map((link) => (
        <div key={link.url} className="mt-4 border-t border-neutral-100 pt-4">
          <p className="break-all text-sm font-semibold text-black">Link check: {link.risk.replaceAll("_", " ")}</p>
          <p className="mt-1 text-sm leading-6 text-neutral-700">{link.summary}</p>
        </div>
      ))}
      {result.sources.length > 0 && (
        <div className="mt-5 border-t border-neutral-100 pt-4">
          <h4 className="text-sm font-semibold text-black">Sources checked</h4>
          <ul className="mt-2 space-y-2">
            {result.sources.map((source, index) => (
              <li key={`${source.url}-${index}`} className="text-sm">
                <a href={source.url} target="_blank" rel="noreferrer noopener" className="font-medium text-emerald-800 underline decoration-emerald-300 underline-offset-2 hover:text-emerald-950">
                  {source.title || source.domain || source.url}
                </a>
                <span className="ml-2 text-xs text-neutral-500">checked {new Date(source.checkedAt).toLocaleString("en-NG")}</span>
                <p className="mt-1 text-xs leading-5 text-neutral-600">{source.evidenceSummary}</p>
              </li>
            ))}
          </ul>
        </div>
      )}
      {result.advice.length > 0 && <div className="mt-5 border-t border-neutral-100 pt-4"><h4 className="text-sm font-semibold text-black">What you can do</h4><ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-neutral-700">{result.advice.map((advice) => <li key={advice}>{advice}</li>)}</ul></div>}
    </div>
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
      return { type: "error", message: typeof nested?.message === "string" ? nested.message : "The investigation failed." };
    }
    return null;
  } catch {
    return null;
  }
}
