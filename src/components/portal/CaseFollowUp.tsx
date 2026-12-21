"use client";

import { type FormEvent, type KeyboardEvent, useState } from "react";
import { ArrowUp, CircleAlert, ExternalLink } from "lucide-react";
import { toast } from "sonner";

import { REPORTED_ACTIONS } from "@/components/portal/InvestigationComposer";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import type { CaseConversationMessage } from "@/memory/supabase-store";
import { sitePath } from "@/lib/site-config";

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
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState("");
  const [reportedAction, setReportedAction] = useState("none");
  const [notice, setNotice] = useState<FollowUpResult | null>(null);
  const [error, setError] = useState("");
  const busy = Boolean(sending);

  async function submit(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    const message = draft.trim();
    if (busy || !message) return;
    setSending(message);
    setDraft("");
    setError("");
    setNotice(null);
    try {
      const response = await fetch(sitePath(`/api/cases/${caseId}/messages`), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ message, reportedAction }),
      });
      const payload = await response.json() as FollowUpResult | { error?: { message?: string } };
      if (!response.ok) throw new Error((payload as { error?: { message?: string } }).error?.message ?? "Your question couldn’t be answered.");
      const result = payload as FollowUpResult;
      if (result.messages) setMessages(result.messages);
      setNotice(result.freshnessNotice || result.familyAlertsCreated ? result : null);
      if (result.familyAlertsCreated) toast.success(`Alert sent to ${result.familyAlertsCreated} trusted contact${result.familyAlertsCreated === 1 ? "" : "s"}`);
      setReportedAction("none");
    } catch (caught) {
      setDraft(message);
      setError(caught instanceof TypeError ? "You seem to be offline. Your question is still in the box." : caught instanceof Error ? caught.message : "Your question couldn’t be answered.");
    } finally {
      setSending("");
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      void submit();
    }
  }

  return (
    <Card className="gap-4">
      <CardHeader className="px-4 sm:px-6">
        <CardTitle className="text-base">Ask about this case</CardTitle>
        <CardDescription>Ava answers from what this check found. For anything new or changing, run a fresh check.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 px-4 sm:px-6">
        {(messages.length > 0 || sending) && (
          <ol className="space-y-3" aria-live="polite">
            {messages.map((message) => <Bubble key={message.id} role={message.role}>{message.content}</Bubble>)}
            {sending && (
              <>
                <Bubble role="user">{sending}</Bubble>
                <li className="mr-10 flex w-fit items-center gap-1 rounded-2xl rounded-bl-md border bg-white px-4 py-3" aria-label="Ava is replying">
                  {[0, 150, 300].map((delay) => <span key={delay} className="size-1.5 animate-bounce rounded-full bg-muted-foreground/60" style={{ animationDelay: `${delay}ms` }} />)}
                </li>
              </>
            )}
          </ol>
        )}

        {notice && (
          <div role="status" className={cn("rounded-xl border p-3.5 text-sm", notice.freshnessNotice ? "border-amber-200 bg-amber-50 text-amber-950" : "border-emerald-200 bg-emerald-50 text-emerald-950")}>
            {notice.freshnessNotice && notice.answer && <p className="whitespace-pre-wrap leading-6">{notice.answer}</p>}
            {notice.sources.length > 0 && (
              <ul className="mt-2 space-y-1">
                {notice.sources.map((source) => (
                  <li key={source.id}>{source.url ? <a className="inline-flex items-center gap-1 underline" href={source.url} rel="noreferrer noopener" target="_blank">{source.label} <ExternalLink className="size-3" /></a> : source.label}</li>
                ))}
              </ul>
            )}
          </div>
        )}

        {error && <p role="alert" className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800"><CircleAlert className="size-4 shrink-0" />{error}</p>}

        <form onSubmit={submit} className="space-y-3">
          <div className="relative">
            <label htmlFor="follow-up-message" className="sr-only">Ask a follow-up question about this case</label>
            <Textarea
              id="follow-up-message"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={onKeyDown}
              maxLength={2_000}
              rows={2}
              disabled={busy}
              placeholder="What did the official source say? What should I do next?"
              className="min-h-20 resize-none rounded-xl bg-white pr-14 text-[15px] leading-6 md:text-[15px]"
            />
            <Button type="submit" size="icon" disabled={busy || !draft.trim()} aria-label="Send question" className="absolute bottom-2.5 right-2.5 size-9 rounded-full">
              <ArrowUp />
            </Button>
          </div>
          <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-3">
            <label htmlFor="follow-up-action" className="text-xs text-muted-foreground">Did they tell you they did something?</label>
            <Select items={REPORTED_ACTIONS} value={reportedAction} onValueChange={(value) => setReportedAction(String(value ?? "none"))} disabled={busy}>
              <SelectTrigger id="follow-up-action" size="sm" className="w-full bg-white sm:w-auto">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {REPORTED_ACTIONS.map((item) => <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

function Bubble({ role, children }: { role: "user" | "assistant"; children: React.ReactNode }) {
  const mine = role === "user";
  return (
    <li className={cn("w-fit max-w-[88%] rounded-2xl px-4 py-2.5 text-sm leading-6", mine ? "ml-auto rounded-br-md bg-[#2f2d2d] text-white" : "rounded-bl-md border bg-white text-foreground")}>
      <span className="sr-only">{mine ? "You: " : "Ava: "}</span>
      <span className="whitespace-pre-wrap">{children}</span>
    </li>
  );
}
