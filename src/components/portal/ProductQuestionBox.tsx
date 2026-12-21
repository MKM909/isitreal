"use client";

import { type FormEvent, useState } from "react";
import { ArrowUp, CircleAlert } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { sitePath } from "@/lib/site-config";

const SUGGESTIONS = [
  "How does Ava decide how sure it is?",
  "What happens to screenshots I upload?",
  "Can I add Ava to my family WhatsApp group?",
];

export function ProductQuestionBox() {
  const [question, setQuestion] = useState("");
  const [asked, setAsked] = useState("");
  const [answer, setAnswer] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function ask(text: string) {
    const trimmed = text.trim();
    if (!trimmed || busy) return;
    setError("");
    setAnswer("");
    setAsked(trimmed);
    setBusy(true);
    try {
      const response = await fetch(sitePath("/api/assistant/answers"), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ question: trimmed }),
      });
      const body = await response.json() as { answer?: string; error?: { message?: string } };
      if (!response.ok) throw new Error(body.error?.message ?? "That question couldn’t be answered.");
      setAnswer(body.answer ?? "");
      setQuestion("");
    } catch (caught) {
      setError(caught instanceof TypeError ? "You seem to be offline. Try again." : caught instanceof Error ? caught.message : "That question couldn’t be answered.");
    } finally {
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void ask(question);
  }

  return (
    <div className="space-y-4">
      <form onSubmit={submit} className="relative">
        <label htmlFor="product-question" className="sr-only">Question about how Is It Real works</label>
        <Textarea
          id="product-question"
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
          maxLength={360}
          rows={2}
          disabled={busy}
          placeholder="Ask how Is It Real works…"
          className="min-h-20 resize-none rounded-xl bg-white pr-14 text-[15px] leading-6 md:text-[15px]"
        />
        <Button type="submit" size="icon" disabled={busy || !question.trim()} aria-label="Ask" className="absolute bottom-2.5 right-2.5 size-9 rounded-full">
          <ArrowUp />
        </Button>
      </form>

      {!asked && (
        <div className="flex flex-wrap gap-2">
          {SUGGESTIONS.map((suggestion) => (
            <button key={suggestion} type="button" onClick={() => { setQuestion(suggestion); void ask(suggestion); }} className="rounded-full border bg-white px-3 py-1.5 text-left text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground">
              {suggestion}
            </button>
          ))}
        </div>
      )}

      {asked && (busy || answer) && (
        <div role="status" aria-live="polite" className="space-y-2 rounded-xl border bg-white p-4">
          <p className="text-xs font-medium text-muted-foreground">{asked}</p>
          {busy
            ? <div className="space-y-2" aria-label="Answering"><div className="h-3 w-11/12 animate-pulse rounded bg-muted" /><div className="h-3 w-4/5 animate-pulse rounded bg-muted" /><div className="h-3 w-2/3 animate-pulse rounded bg-muted" /></div>
            : <p className="whitespace-pre-wrap text-sm leading-6">{answer}</p>}
        </div>
      )}

      {error && <p role="alert" className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800"><CircleAlert className="size-4 shrink-0" />{error}</p>}
    </div>
  );
}
