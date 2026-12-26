import assert from "node:assert/strict";
import test from "node:test";

import { parseBingHtml, parseGoogleNewsRss, parseGroqSearch, relevantHits, WebSearchService } from "./web-search";

test("uses Brave when configured and discards malformed or duplicate results", async () => {
  const requests: URL[] = [];
  const search = new WebSearchService({
    disableBing: true,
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

test("rotates through multiple Brave keys when one key is rate limited", async () => {
  const usedKeys: string[] = [];
  const search = new WebSearchService({
    disableBing: true,
    braveApiKey: "first-test-key,second-test-key",
    fetchImpl: async (_input, init) => {
      const key = new Headers(init?.headers).get("x-subscription-token") ?? "";
      usedKeys.push(key);
      if (key === "first-test-key") return new Response("rate limited", { status: 429 });
      return new Response(JSON.stringify({ web: { results: [{ title: "The source", url: "https://example.org/source", description: "Evidence" }] } }), { status: 200 });
    },
  });

  const results = await search.search("a public claim");

  assert.deepEqual(usedKeys, ["first-test-key", "second-test-key"]);
  assert.equal(results[0]?.provider, "brave");
});

test("falls back to Bing when Brave returns an empty result list", async () => {
  const rss = "<rss><channel><item><title>NERSI official announcement</title><link>https://services.gov.ng/news/nersi</link><description>Official notice</description></item></channel></rss>";
  const search = new WebSearchService({
    braveApiKey: "test-brave-key",
    fetchImpl: async (input) => {
      const url = new URL(String(input));
      if (url.hostname === "api.search.brave.com") return new Response(JSON.stringify({ web: { results: [] } }), { status: 200 });
      if (url.hostname === "www.bing.com" && url.searchParams.has("format")) return new Response(rss, { status: 200 });
      if (url.hostname === "news.google.com") return new Response("<rss><channel></channel></rss>", { status: 200 });
      if (url.hostname === "en.wikipedia.org") return new Response(JSON.stringify({ pages: [] }), { status: 200 });
      return new Response("<html></html>", { status: 200 });
    },
  });

  const results = await search.search("NERSI official announcement");
  assert.equal(results[0]?.provider, "bing");
  assert.match(results[0]?.url ?? "", /services\.gov\.ng/);
});

test("uses the DuckDuckGo HTML fallback when Brave is not configured", async () => {
  let requestHost = "";
  const search = new WebSearchService({
    disableBing: true,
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
    disableBing: true,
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
    disableBing: true,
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
    disableBing: true,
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

test("uses the free Bing RSS feed first and parses its results", async () => {
  const xml = `<?xml version="1.0"?><rss><channel><item><title>NERSI: FAQ on the &#8358;50,000 Relief</title><link>https://fmhapr.gov.ng/news/nersi-faq/</link><description>The Federal Ministry &amp; partners explain...</description></item><item><title>Dup</title><link>https://fmhapr.gov.ng/news/nersi-faq/</link><description>x</description></item></channel></rss>`;
  const urls: string[] = [];
  const service = new WebSearchService({
    fetchImpl: (async (input: string | URL) => {
      urls.push(String(input));
      return new Response(String(input).includes("format=rss") ? xml : "<html>blocked</html>", { status: 200 });
    }) as typeof fetch,
  });
  const results = await service.search("NERSI relief", { maxResults: 5 });
  assert.equal(results.length, 1);
  assert.equal(results[0]?.provider, "bing");
  assert.equal(results[0]?.title, "NERSI: FAQ on the ₦50,000 Relief");
  assert.equal(results[0]?.description, "The Federal Ministry & partners explain...");
  assert.ok(urls.some((url) => url.startsWith("https://www.bing.com/search?format=rss")));
});

test("parses Bing result pages, unwraps redirect links and drops unrelated filler", async () => {
  const real = Buffer.from("https://fmhapr.gov.ng/nersi/").toString("base64url");
  const html = `<li class="b_algo"><h2><a href="https://www.bing.com/ck/a?!&amp;p=x&amp;u=a1${real}&amp;ntb=1"><strong>NERSI</strong> relief support</a></h2><div class="b_caption"><p class="b_lineclamp2">The Federal Ministry &#8230; explains NERSI.</p></div></li>`
    + `<li class="b_algo"><h2><a href="https://music.youtube.com/">YouTube Music</a></h2><div class="b_caption"><p>Listen now</p></div></li>`;
  const parsed = parseBingHtml(html, 5);
  assert.equal(parsed[0]?.url, "https://fmhapr.gov.ng/nersi/");
  assert.equal(parsed[0]?.title, "NERSI relief support");
  assert.deepEqual(relevantHits("NERSI relief OPay", parsed).map((hit) => hit.url), ["https://fmhapr.gov.ng/nersi/"]);
});

test("parses Google News search results with the publisher and date", () => {
  const xml = `<rss><channel><item><title>CBN Governor Cardoso speaks - Premium Times</title><link>https://news.google.com/rss/articles/abc?oc=5</link><pubDate>Mon, 14 Dec 2026 09:00:00 GMT</pubDate></item><item><title></title><link>x</link></item></channel></rss>`;
  const hits = parseGoogleNewsRss(xml, 5);
  assert.equal(hits.length, 1);
  assert.equal(hits[0]?.title, "CBN Governor Cardoso speaks - Premium Times");
  assert.match(hits[0]?.description ?? "", /^Published 2026-12-14/);
  assert.equal(hits[0]?.provider, "news");
});

const hit = (title: string, url: string, description = "") => ({ title, url, description, provider: "bing" as const });

test("question words and 'legit' don't disqualify the right result", () => {
  const site = hit("Moniepoint Inc.", "https://moniepoint.com/");
  assert.equal(relevantHits("What is Moniepoint?", [site]).length, 1);
  assert.equal(relevantHits("Is Moniepoint legit?", [site]).length, 1);
  assert.equal(relevantHits("What is Moniepoint?", [hit("YouTube", "https://www.youtube.com/")]).length, 0);
});

test("a short name must start a word, so ILM does not match film", () => {
  const kept = relevantHits("What is ILM Nexus?", [
    hit("Star Trek Generations", "https://en.wikipedia.org/wiki/Star_Trek_Generations", "A film in which the Nexus appears"),
    hit("Ilm Nexus", "https://ilmnexus.tech/"),
  ]);
  assert.deepEqual(kept.map((entry) => entry.url), ["https://ilmnexus.tech/"]);
});

const groqReply = { choices: [{ message: { content: "ignored", executed_tools: [
  { type: "browser_search", search_results: { results: [{ title: "Ilm Nexus", url: "https://ilmnexus.tech/", content: "" }, { title: "Bad", url: "javascript:alert(1)", content: "" }] } },
  { type: "browser.open", output: "L0: \nL1: URL: https://ilmnexus.tech/\nL2: ILM Nexus teaches digital skills." },
] } }] };

test("reads Groq's result list and opened page, not the model's own answer", () => {
  assert.deepEqual(parseGroqSearch(groqReply, 6), [{ title: "Ilm Nexus", url: "https://ilmnexus.tech/", description: "ILM Nexus teaches digital skills.", provider: "groq" }]);
  assert.deepEqual(parseGroqSearch({ error: "x" }, 6), []);
});

test("hosted search is opt-in and moves to the next model when one is rate limited", async () => {
  const models: string[] = [];
  const service = new WebSearchService({
    disableBing: true, braveApiKey: "", groqApiKey: "test-groq-key", duckDuckGoMinIntervalMs: 0,
    fetchImpl: async (input, init) => {
      if (new URL(String(input)).hostname !== "api.groq.com") return new Response("", { status: 403 });
      const model = (JSON.parse(String(init?.body)) as { model: string }).model;
      models.push(model);
      return model === "openai/gpt-oss-20b" ? new Response("{}", { status: 429, headers: { "retry-after": "600" } }) : new Response(JSON.stringify(groqReply));
    },
  });
  const quiet = console.warn; console.warn = () => undefined;
  try {
    assert.equal((await service.search("ILM Nexus", { hosted: true }))[0]?.provider, "groq");
    await service.search("ILM Nexus Academy", { hosted: true });
    assert.deepEqual(models, ["openai/gpt-oss-20b", "openai/gpt-oss-120b", "openai/gpt-oss-120b"]);
    await assert.rejects(service.search("ILM Nexus"));
    assert.equal(models.length, 3, "ordinary searches must not spend the allowance");
  } finally { console.warn = quiet; }
});
