"use client";

import { type FormEvent, useState } from "react";

import type { CaseConversationMessage } from "@/memory/supabase-store";

interface FollowUpResult {
  answer: string;
  citationNodeIds: string[];
  sources: Array<{ id: string; label: string; url: string | null }>;
  messages?: CaseConversationMessage[];
  freshnessNotice: boolean;
  familyAlertsCreated?: number;
}

export function CaseFollowUp({ caseId, initialMessages }: { caseId: string; initialMessages: CaseConversationMessage[] }) {
  const [messages, setMessages] = useState(initialMessages);
  const [pendingMessage, setPendingMessage] = useState("");
  const [reportedAction, setReportedAction] = useState("none");
  const [answer, setAnswer] = useState<FollowUpResult | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !pendingMessage.trim()) return;
    setBusy(true);
    setError("");
    setAnswer(null);
    try {
      const response = await fetch(`/api/cases/${caseId}/messages`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ message: pendingMessage, reportedAction }),
      });
      const payload = await response.json() as FollowUpResult | { error?: { message?: string } };
      if (!response.ok) throw new Error((payload as { error?: { message?: string } }).error?.message ?? "The follow-up could not be saved.");
      const result = payload as FollowUpResult;
      setAnswer(result.freshnessNotice ? result : { ...result, answer: "" });
      if (result.messages) setMessages(result.messages);
      setPendingMessage("");
      setReportedAction("none");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The follow-up could not be completed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-3xl border border-neutral-200 p-5 sm:p-7" aria-labelledby="follow-up-heading">
      <h2 id="follow-up-heading" className="text-2xl font-semibold tracking-tight text-black">Continue this case</h2>
      <p className="mt-2 text-sm leading-6 text-neutral-600">Ask what the saved check found. Current or changing claims need a fresh investigation.</p>
      {messages.length > 0 && (
        <ol className="mt-5 space-y-3">
          {messages.map((message) => (
            <li key={message.id} className={`rounded-2xl p-4 ${message.role === "user" ? "ml-4 bg-neutral-100 sm:ml-12" : "mr-4 border border-neutral-200 bg-white sm:mr-12"}`}>
              <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-neutral-500">{message.role === "user" ? "You" : "Is It Real"}</p>
              <p className="whitespace-pre-wrap text-sm leading-6 text-neutral-800">{message.content}</p>
            </li>
          ))}
        </ol>
      )}
      {answer && (
        <div role="status" className={`mt-4 rounded-2xl p-4 ${answer.freshnessNotice ? "border border-amber-200 bg-amber-50" : "border border-emerald-200 bg-emerald-50"}`}>
          {answer.answer && <p className="whitespace-pre-wrap text-sm leading-6 text-neutral-900">{answer.answer}</p>}
          {answer.familyAlertsCreated ? <p className="mt-3 text-sm font-medium text-emerald-900">A separate follow-up alert was delivered to {answer.familyAlertsCreated} trusted contact{answer.familyAlertsCreated === 1 ? "" : "s"} who opted in.</p> : null}
          {answer.sources.length > 0 && <ul className="mt-3 space-y-1 text-sm">{answer.sources.map((source) => <li key={source.id}>{source.url ? <a className="text-emerald-900 underline" href={source.url} rel="noreferrer noopener" target="_blank">{source.label}</a> : source.label}</li>)}</ul>}
        </div>
      )}
      {error && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      <form onSubmit={submit} className="mt-5 space-y-3">
        <label htmlFor="follow-up-message" className="sr-only">Ask a follow-up question about this case</label>
        <textarea id="follow-up-message" value={pendingMessage} onChange={(event) => setPendingMessage(event.target.value)} maxLength={2_000} rows={3} disabled={busy}
          placeholder="What did the official source confirm? What should I do next?"
          className="w-full resize-y rounded-2xl border border-neutral-300 p-4 text-sm leading-6 outline-none focus:border-emerald-700 disabled:opacity-70" />
        <label className="block text-sm font-medium text-neutral-800">Did the person directly report an action?
          <select value={reportedAction} onChange={(event) => setReportedAction(event.target.value)} disabled={busy} className="mt-1.5 w-full rounded-xl border border-neutral-300 bg-white px-3 py-2.5">
            <option value="none">Nothing reported</option>
            <option value="clicked_link">They said they clicked or opened the link</option>
            <option value="entered_personal_info">They said they entered personal or bank information</option>
            <option value="shared_code">They said they shared a verification code</option>
            <option value="paid_money">They said they sent money</option>
          </select>
          <span className="mt-1 block text-xs font-normal leading-5 text-neutral-500">Only choose an action they told you about directly. Quoted or forwarded text does not count as a report.</span>
        </label>
        <div className="flex justify-end">
          <button type="submit" disabled={busy || !pendingMessage.trim()} className="rounded-full bg-black px-5 py-3 text-sm font-semibold text-white hover:bg-neutral-800 disabled:opacity-50">{busy ? "Looking through this case…" : "Ask about this case"}</button>
        </div>
      </form>
    </section>
  );
}
