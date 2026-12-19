"use client";

import { type FormEvent, useState } from "react";

export function ProductQuestionBox() {
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [cacheHit, setCacheHit] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setAnswer("");
    setBusy(true);
    try {
      const response = await fetch("/api/assistant/answers", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ question }),
      });
      const body = await response.json() as { answer?: string; cache?: { status?: string }; error?: { message?: string } };
      if (!response.ok) throw new Error(body.error?.message ?? "The product question could not be answered.");
      setAnswer(body.answer ?? "");
      setCacheHit(body.cache?.status === "semantic_context_hit");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The product question could not be answered.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-3xl border border-neutral-200 p-5 sm:p-7" aria-labelledby="product-question-heading">
      <h2 id="product-question-heading" className="text-2xl font-semibold tracking-tight text-black">Ask how the service works</h2>
      <p className="mt-2 text-sm leading-6 text-neutral-600">For stable product questions only. Claim checks, link safety, personal advice, and current information always use a case investigation.</p>
      <form onSubmit={submit} className="mt-4 space-y-3">
        <label htmlFor="product-question" className="sr-only">General question about Is It Real</label>
        <textarea id="product-question" value={question} onChange={(event) => setQuestion(event.target.value)} maxLength={360} rows={2} disabled={busy}
          placeholder="How do you decide how sure a result is?"
          className="w-full resize-y rounded-2xl border border-neutral-300 p-4 text-sm leading-6 outline-none focus:border-emerald-700 disabled:opacity-70" />
        <div className="flex justify-end"><button disabled={busy || !question.trim()} className="rounded-full border border-neutral-300 px-5 py-2.5 text-sm font-semibold text-neutral-900 hover:bg-neutral-50 disabled:opacity-50">{busy ? "Answering…" : "Ask a product question"}</button></div>
      </form>
      {answer && <div role="status" className="mt-4 rounded-2xl bg-neutral-50 p-4"><p className="text-sm leading-6 text-neutral-800">{answer}</p><p className="mt-2 text-xs text-neutral-500">{cacheHit ? "Used cached product facts to write a fresh answer for your question." : "Answered from the current product guide."}</p></div>}
      {error && <p role="alert" className="mt-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{error}</p>}
    </section>
  );
}
