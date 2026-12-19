import assert from "node:assert/strict";
import test from "node:test";

import { WebSearchService } from "./web-search";

test("uses Brave when configured and discards malformed or duplicate results", async () => {
  const requests: URL[] = [];
  const search = new WebSearchService({
    braveApiKey: "test-brave-key",
    fetchImpl: async (input, init) => {
      requests.push(new URL(String(input)));
      assert.equal(new Headers(init?.headers).get("x-subscription-token"), "test-brave-key");
      return new Response(
        JSON.stringify({
          web: {
            results: [
              { title: "Official notice", url: "https://example.gov.ng/notice", description: "The notice." },
              { title: "Duplicate", url: "https://example.gov.ng/notice", description: "Repeated." },
              { title: "Bad URL", url: "javascript:alert(1)", description: "Ignore." },
            ],
          },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    },
  });

  const results = await search.search("grant announcement Nigeria");

  assert.equal(requests.length, 1);
  assert.equal(requests[0]?.hostname, "api.search.brave.com");
  assert.equal(results.length, 1);
  assert.equal(results[0]?.title, "Official notice");
  assert.equal(results[0]?.provider, "brave");
});

test("uses the DuckDuckGo HTML fallback when Brave is not configured", async () => {
  let requestHost = "";
  const search = new WebSearchService({
    braveApiKey: undefined,
    duckDuckGoMinIntervalMs: 0,
    fetchImpl: async (input) => {
      requestHost = new URL(String(input)).hostname;
      return new Response(
        `<div class="result"><h2 class="result__title"><a class="result__a" href="https://example.org/report">Report title</a></h2><a class="result__snippet">A source excerpt.</a></div>`,
        { status: 200, headers: { "content-type": "text/html" } },
      );
    },
  });

  const results = await search.search("a public claim");

  assert.equal(requestHost, "html.duckduckgo.com");
  assert.equal(results[0]?.url, "https://example.org/report");
  assert.equal(results[0]?.description, "A source excerpt.");
  assert.equal(results[0]?.provider, "duckduckgo");
});

test("aborts an in-flight search when the investigation is cancelled", async () => {
  const controller = new AbortController();
  const service = new WebSearchService({
    braveApiKey: "test-key",
    timeoutMs: 5_000,
    fetchImpl: async (_input, init) => new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener("abort", () => reject(init.signal?.reason ?? new Error("cancelled")), { once: true });
    }),
  });

  const pending = service.search("link reputation", { signal: controller.signal });
  controller.abort(new Error("Investigation cancelled."));

  await assert.rejects(pending, /cancelled/i);
});

test("a cancelled queued DuckDuckGo search does not let later work overtake the active request", async () => {
  let requestCount = 0;
  let signalFirstRequestStarted!: () => void;
  let finishFirstRequest!: (response: Response) => void;
  const firstRequestStarted = new Promise<void>((resolve) => { signalFirstRequestStarted = resolve; });
  const firstResponse = new Promise<Response>((resolve) => { finishFirstRequest = resolve; });
  const resultPage = (url: string, title: string) => new Response(
    `<div class="result"><div class="result__title"><a class="result__a" href="${url}">${title}</a></div><a class="result__snippet">A result snippet.</a></div>`,
    { headers: { "content-type": "text/html" } },
  );
  const service = new WebSearchService({
    duckDuckGoMinIntervalMs: 0,
    fetchImpl: async () => {
      requestCount += 1;
      if (requestCount === 1) {
        signalFirstRequestStarted();
        return firstResponse;
      }
      return resultPage("https://third.example/result", "Third result");
    },
  });

  const first = service.search("first queued query");
  await firstRequestStarted;
  const controller = new AbortController();
  const cancelled = service.search("cancelled queued query", { signal: controller.signal });
  const third = service.search("third queued query");
  controller.abort(new Error("queued search cancelled"));

  await assert.rejects(cancelled, /cancelled/i);
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.equal(requestCount, 1);

  finishFirstRequest(resultPage("https://first.example/result", "First result"));
  await first;
  assert.equal((await third)[0]?.title, "Third result");
  assert.equal(requestCount, 2);
});

test("pauses DuckDuckGo after repeated failures so later searches fail fast", async () => {
  let calls = 0;
  const search = new WebSearchService({
    braveApiKey: "",
    duckDuckGoMinIntervalMs: 0,
    fetchImpl: async () => { calls += 1; throw Object.assign(new Error("timeout"), { name: "TimeoutError" }); },
  });
  const quiet = console.warn; console.warn = () => undefined;
  try {
    await assert.rejects(search.search("first query"));
    await assert.rejects(search.search("second query"));
    const callsBefore = calls;
    await assert.rejects(search.search("third query"));
    assert.equal(calls, callsBefore, "the paused provider must not be called");
  } finally { console.warn = quiet; }
});
