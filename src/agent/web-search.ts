import { findElements, getAttribute, getText, hasClass, parseHtml } from "./html";

export type SearchProvider = "brave" | "groq" | "bing" | "duckduckgo" | "site" | "news" | "wikipedia";

export interface WebSearchHit {
  title: string;
  url: string;
  description: string;
  provider: SearchProvider;
}

export interface WebSearchOptions {
  maxResults?: number;
  signal?: AbortSignal;
  /** Also use Groq's hosted search. Its daily allowance is small, so only for questions a person asked. */
  hosted?: boolean;
}

/** Each model has its own daily allowance, so the second takes over when the first runs out. */
const GROQ_SEARCH_MODELS = ["openai/gpt-oss-20b", "openai/gpt-oss-120b"];

export class WebSearchError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "WebSearchError";
  }
}

interface CachedSearch {
  createdAt: number;
  results: WebSearchHit[];
}

export class WebSearchService {
  private readonly cache = new Map<string, CachedSearch>();
  private readonly inFlight = new Map<string, Promise<WebSearchHit[]>>();
  private ddgQueue: Promise<void> = Promise.resolve();
  private nextDdgRequestAt = 0;
  // Circuit breaker: DuckDuckGo often stalls or blocks data-centre IPs. After repeated failures,
  // fail fast for a while so an investigation finishes on time instead of queueing 15s timeouts.
  private ddgFailures = 0;
  private ddgUnavailableUntil = 0;
  private bingFailures = 0;
  private bingUnavailableUntil = 0;
  private braveNext = 0;
  private readonly groqRestUntil = new Map<string, number>();

  constructor(
    private readonly options: {
      braveApiKey?: string;
      groqApiKey?: string;
      fetchImpl?: typeof fetch;
      now?: () => number;
      sleep?: (milliseconds: number) => Promise<void>;
      duckDuckGoMinIntervalMs?: number;
      cacheTtlMs?: number;
      timeoutMs?: number;
      maxResponseBytes?: number;
      /** Tests turn the free extra providers (Bing, news, Wikipedia, sites) off to exercise DuckDuckGo. */
      disableBing?: boolean;
    } = {},
  ) {}

  async search(query: string, options: WebSearchOptions = {}): Promise<WebSearchHit[]> {
    throwIfAborted(options.signal);
    const normalizedQuery = normalizeQuery(query);
    const maxResults = Math.min(10, Math.max(1, Math.floor(options.maxResults ?? 10)));
    const key = `${normalizedQuery}\u0000${maxResults}${options.hosted ? "\u0000hosted" : ""}`;
    const now = this.options.now ?? Date.now;
    const cached = this.cache.get(key);
    if (cached && now() - cached.createdAt <= (this.options.cacheTtlMs ?? 1_800_000)) {
      return cached.results;
    }

    // An investigation's cancellation must not abort a coalesced request for another caller.
    if (options.signal) {
      const results = await this.searchUncached(normalizedQuery, maxResults, options.signal, options.hosted);
      this.cache.set(key, { results, createdAt: now() });
      return results;
    }

    const pending = this.inFlight.get(key);
    if (pending) return pending;

    const search = this.searchUncached(normalizedQuery, maxResults, undefined, options.hosted)
      .then((results) => {
        this.cache.set(key, { results, createdAt: now() });
        return results;
      })
      .finally(() => this.inFlight.delete(key));
    this.inFlight.set(key, search);
    return search;
  }

  private async searchUncached(query: string, maxResults: number, signal?: AbortSignal, hosted = false): Promise<WebSearchHit[]> {
    throwIfAborted(signal);
    if (this.options.disableBing) return this.searchEngines(query, maxResults, signal, hosted);
    // Several free sources at once, because each one alone gets throttled, especially from cloud
    // servers (Bing serves filler and DuckDuckGo blocks data-centre IPs): the search engines,
    // Google News' RSS feed and Wikipedia (neither blocks servers), and Nigerian fact-checkers'
    // own WordPress search APIs.
    const sites = directSearchSites(query);
    const [direct, engines, news, wiki] = await Promise.all([
      sites.length ? this.searchWordPressSites(sites, query, maxResults, signal).catch(() => [] as WebSearchHit[]) : Promise.resolve([] as WebSearchHit[]),
      this.searchEngines(query, maxResults, signal, hosted).catch((error: unknown) => error),
      this.searchGoogleNews(query, maxResults, signal).catch(() => [] as WebSearchHit[]),
      /\bsite:/i.test(query) ? Promise.resolve([] as WebSearchHit[]) : this.searchWikipedia(query, signal).then((hits) => relevantHits(query, hits)).catch(() => [] as WebSearchHit[]),
    ]);
    throwIfAborted(signal);
    const engineHits = Array.isArray(engines) ? engines : [];
    if (engineHits.length === 0) console.warn(`Search engines returned nothing (${engines instanceof Error ? engines.message : "no relevant results"}); using news, Wikipedia and fact-checker results.`);
    const combined = [...direct.slice(0, 3), ...engineHits.slice(0, 6), ...news.slice(0, 4), ...wiki.slice(0, 2)];
    if (combined.length === 0 && !Array.isArray(engines)) throw engines;
    const seen = new Set<string>();
    return combined.filter((hit) => !seen.has(hit.url) && seen.add(hit.url)).slice(0, maxResults);
  }

  /** Google News search feed: free, key-less, current, and served to cloud servers too. */
  private async searchGoogleNews(query: string, maxResults: number, signal?: AbortSignal): Promise<WebSearchHit[]> {
    const site = query.match(/\bsite:(\S+)/i)?.[1];
    const keywords = searchKeywords(query).slice(0, 6).join(" ");
    if (!keywords) return [];
    const url = new URL("https://news.google.com/rss/search");
    url.searchParams.set("q", site ? `${keywords} site:${site}` : keywords);
    url.searchParams.set("hl", "en-NG");
    url.searchParams.set("gl", "NG");
    url.searchParams.set("ceid", "NG:en");
    const xml = await this.getText(url, {
      "user-agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36",
      accept: "application/rss+xml, application/xml;q=0.9, */*;q=0.5",
    }, signal);
    return parseGoogleNewsRss(xml, maxResults);
  }

  /** Wikipedia's search API: background on organisations, people and programmes. */
  private async searchWikipedia(query: string, signal?: AbortSignal): Promise<WebSearchHit[]> {
    const keywords = searchKeywords(query).slice(0, 3).join(" ");
    if (!keywords) return [];
    const url = new URL("https://en.wikipedia.org/w/rest.php/v1/search/page");
    url.searchParams.set("q", keywords);
    url.searchParams.set("limit", "3");
    const body = JSON.parse(await this.getText(url, { "user-agent": "IsItReal/1.0 (fact-check assistant)", accept: "application/json" }, signal)) as {
      pages?: Array<{ key?: string; title?: string; excerpt?: string; description?: string }>;
    };
    return (body.pages ?? []).flatMap((page) => page.key && page.title ? [{
      title: `${page.title} - Wikipedia`,
      url: `https://en.wikipedia.org/wiki/${encodeURIComponent(page.key)}`,
      description: `${page.description ? `${page.description}. ` : ""}${decodeXml(page.excerpt ?? "")}`.slice(0, 600),
      provider: "wikipedia" as const,
    }] : []);
  }

  private async searchWordPressSites(sites: string[], query: string, maxResults: number, signal?: AbortSignal): Promise<WebSearchHit[]> {
    // WordPress search matches every word, so send only the most distinctive one or two.
    const words = searchKeywords(query);
    const anchors = words.filter(isAnchorTerm);
    const keywords = (anchors.length ? anchors.slice(0, 2) : words.slice(0, 2)).join(" ");
    if (!keywords) return [];
    const perSite = await Promise.all(sites.map(async (site) => {
      const url = new URL(`https://${site}/wp-json/wp/v2/posts`);
      url.searchParams.set("search", keywords);
      url.searchParams.set("per_page", "3");
      url.searchParams.set("_fields", "link,title,excerpt");
      try {
        const body = JSON.parse(await this.getText(url, { "user-agent": "Mozilla/5.0 (compatible; IsItReal/1.0; fact-check lookup)", accept: "application/json" }, signal)) as Array<{ link?: string; title?: { rendered?: string }; excerpt?: { rendered?: string } }>;
        return (Array.isArray(body) ? body : []).flatMap((post) => post.link && /^https?:\/\//.test(post.link) ? [{
          title: decodeXml(post.title?.rendered ?? "").slice(0, 300),
          url: post.link,
          description: decodeXml(post.excerpt?.rendered ?? "").replace(/\s+/g, " ").trim().slice(0, 600),
          provider: "site" as const,
        }] : []);
      } catch {
        return [];
      }
    }));
    return relevantHits(query, perSite.flat()).slice(0, maxResults);
  }

  private async searchEngines(query: string, maxResults: number, signal?: AbortSignal, hosted = false): Promise<WebSearchHit[]> {
    throwIfAborted(signal);
    const braveKeys = this.options.braveApiKey !== undefined
      ? parseBraveKeys(this.options.braveApiKey)
      : parseBraveKeys(`${process.env.BRAVE_SEARCH_API_KEYS ?? ""},${process.env.BRAVE_SEARCH_API_KEY ?? ""}`);
    if (braveKeys.length) {
      const start = this.braveNext % braveKeys.length;
      this.braveNext += 1;
      const rotated = [...braveKeys.slice(start), ...braveKeys.slice(0, start)];
      for (const key of rotated) {
        try {
          const results = await this.searchBrave(query, maxResults, key, signal);
          if (results.length) return results;
        } catch {
          throwIfAborted(signal);
          // Try another configured key before falling back to public search providers.
        }
      }
    }

    if (hosted) {
      const results = relevantHits(query, await this.searchGroq(query, maxResults, signal));
      if (results.length) return results;
    }

    if (!this.options.disableBing) {
      const now = this.options.now ?? Date.now;
      if (this.bingUnavailableUntil > now()) {
        if (this.ddgUnavailableUntil > now()) throw new WebSearchError("Web search is temporarily unavailable.");
      } else {
        try {
          let results = relevantHits(query, await this.searchBingHtml(query, maxResults, signal).catch(() => []));
          if (results.length === 0) results = relevantHits(query, await this.searchBingRss(query, maxResults, signal));
          this.bingFailures = 0;
          if (results.length) return results;
        } catch (error) {
          throwIfAborted(signal);
          this.bingFailures += 1;
          if (this.bingFailures >= 3) {
            this.bingUnavailableUntil = now() + 5 * 60_000;
            this.bingFailures = 0;
            console.warn(`Bing search failing (${error instanceof Error ? error.message : "unknown"}); using DuckDuckGo for 5 minutes.`);
          }
        }
      }
    }

    const now = this.options.now ?? Date.now;
    if (this.ddgUnavailableUntil > now()) throw new WebSearchError("Web search is temporarily unavailable.");
    try {
      const results = await this.searchDuckDuckGoFallbacks(query, maxResults, signal);
      this.ddgFailures = 0;
      return this.options.disableBing ? results : relevantHits(query, results);
    } catch (error) {
      throwIfAborted(signal);
      this.ddgFailures += 1;
      if (this.ddgFailures >= 2) {
        this.ddgUnavailableUntil = now() + 5 * 60_000;
        this.ddgFailures = 0;
        console.warn(`DuckDuckGo search failing (${error instanceof Error ? error.message : "unknown"}); pausing it for 5 minutes. Set BRAVE_SEARCH_API_KEY for reliable search.`);
      }
      throw error;
    }
  }

  private async searchDuckDuckGoFallbacks(query: string, maxResults: number, signal?: AbortSignal): Promise<WebSearchHit[]> {
    try {
      return await this.searchDuckDuckGoHtml(query, maxResults, signal);
    } catch (htmlError) {
      throwIfAborted(signal);
      if (isBlockedError(htmlError)) throw htmlError;
      try {
        return await this.searchDuckDuckGoLite(query, maxResults, signal);
      } catch (liteError) {
        throwIfAborted(signal);
        if (isBlockedError(liteError)) throw liteError;
        throw new WebSearchError("Web search is temporarily unavailable.");
      }
    }
  }

  private async searchBingHtml(query: string, maxResults: number, signal?: AbortSignal): Promise<WebSearchHit[]> {
    const url = new URL("https://www.bing.com/search");
    url.searchParams.set("q", query);
    url.searchParams.set("cc", "NG");
    url.searchParams.set("setlang", "en");
    const html = await this.getText(url, {
      "user-agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36",
      "accept-language": "en-NG,en;q=0.9",
      accept: "text/html,application/xhtml+xml",
    }, signal);
    return parseBingHtml(html, maxResults);
  }

  private async searchBingRss(query: string, maxResults: number, signal?: AbortSignal): Promise<WebSearchHit[]> {
    const url = new URL("https://www.bing.com/search");
    url.searchParams.set("format", "rss");
    url.searchParams.set("q", query);
    url.searchParams.set("cc", "NG");
    url.searchParams.set("setlang", "en");
    url.searchParams.set("count", String(Math.min(10, maxResults + 2)));
    const xml = await this.getText(url, {
      "user-agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36",
      accept: "application/rss+xml, application/xml;q=0.9, */*;q=0.5",
    }, signal);
    return parseBingRss(xml, maxResults);
  }

  private async searchBrave(query: string, maxResults: number, apiKey: string, signal?: AbortSignal): Promise<WebSearchHit[]> {
    const url = new URL("https://api.search.brave.com/res/v1/web/search");
    url.searchParams.set("q", query);
    url.searchParams.set("count", String(maxResults));
    const body = await this.getText(url, {
      accept: "application/json",
      "x-subscription-token": apiKey,
    }, signal);

    let data: unknown;
    try {
      data = JSON.parse(body) as unknown;
    } catch {
      throw new WebSearchError("Brave Search returned invalid JSON.");
    }

    const records = (data as { web?: { results?: unknown } })?.web?.results;
    if (!Array.isArray(records)) throw new WebSearchError("Brave Search returned no results.");

    return cleanResults(
      records.map((item) => {
        const result = isRecord(item) ? item : {};
        return {
          title: asString(result.title),
          url: asString(result.url),
          description: asString(result.description),
          provider: "brave" as const,
        };
      }),
      maxResults,
    );
  }

  /**
   * Groq's built-in browser search. Bing serves filler to scrapers and DuckDuckGo blocks cloud
   * servers, so this is what finds small, little-known organisations. Only the result list and the
   * page text are used, never the model's own answer. Returns nothing when it is unavailable.
   */
  private async searchGroq(query: string, maxResults: number, signal?: AbortSignal): Promise<WebSearchHit[]> {
    const apiKey = (this.options.groqApiKey ?? process.env.GROQ_API_KEY)?.trim();
    if (!apiKey) return [];
    const now = this.options.now ?? Date.now;
    for (const model of GROQ_SEARCH_MODELS) {
      if ((this.groqRestUntil.get(model) ?? 0) > now()) continue;
      try {
        const response = await this.fetchWithTimeout("https://api.groq.com/openai/v1/chat/completions", {
          method: "POST",
          headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json", accept: "application/json" },
          body: JSON.stringify({
            model,
            messages: [{ role: "user", content: `Search the web once for the query below, open the single best result, then reply only "done".\nQuery: ${query}` }],
            tools: [{ type: "browser_search" }],
            tool_choice: "required",
            reasoning_effort: "low",
            max_completion_tokens: 600,
          }),
        }, signal ? AbortSignal.any([signal, AbortSignal.timeout(6_000)]) : AbortSignal.timeout(6_000));
        if (!response.ok) {
          const retryAfter = Number(response.headers.get("retry-after"));
          const restMs = response.status === 429 && retryAfter > 0 ? retryAfter * 1_000 : 60_000;
          this.groqRestUntil.set(model, now() + Math.min(restMs, 60 * 60_000));
          console.warn(`Groq search (${model}) returned HTTP ${response.status}; resting it for a while.`);
          continue;
        }
        return parseGroqSearch(JSON.parse(await readTextLimited(response, this.options.maxResponseBytes ?? 2_000_000)), maxResults);
      } catch (error) {
        throwIfAborted(signal);
        console.warn(`Groq search failed (${error instanceof Error ? error.message : "unknown"}); using the other search engines.`);
        return [];
      }
    }
    return [];
  }

  private async searchDuckDuckGoHtml(query: string, maxResults: number, signal?: AbortSignal): Promise<WebSearchHit[]> {
    const body = await this.postDuckDuckGo(
      "https://html.duckduckgo.com/html/",
      query,
      signal,
    );
    return parseDuckDuckGoHtml(body, "html", maxResults);
  }

  private async searchDuckDuckGoLite(query: string, maxResults: number, signal?: AbortSignal): Promise<WebSearchHit[]> {
    const body = await this.postDuckDuckGo(
      "https://lite.duckduckgo.com/lite/",
      query,
      signal,
    );
    return parseDuckDuckGoHtml(body, "lite", maxResults);
  }

  private async postDuckDuckGo(endpoint: string, query: string, signal?: AbortSignal): Promise<string> {
    return this.queueDuckDuckGo(async () => {
      const response = await this.fetchWithTimeout(endpoint, {
        method: "POST",
        headers: {
          accept: "text/html,application/xhtml+xml",
          "accept-language": "en-US,en;q=0.9",
          "content-type": "application/x-www-form-urlencoded",
          "user-agent": "IsItReal WebSearch/1.0",
        },
        body: new URLSearchParams({ q: query }),
      }, signal);
      if (response.status === 403 || response.status === 429) {
        throw new WebSearchError("DuckDuckGo blocked or rate limited this request.");
      }
      if (response.status === 202 || response.status === 408 || response.status === 425 || response.status >= 500) {
        throw new WebSearchError("DuckDuckGo search is temporarily unavailable.");
      }
      if (!response.ok) throw new WebSearchError(`DuckDuckGo returned HTTP ${response.status}.`);

      const html = await readTextLimited(response, this.options.maxResponseBytes ?? 2_000_000);
      const normalized = html.toLowerCase();
      if (["captcha", "you have been blocked", "access denied", "unusual traffic"].some((signal) => normalized.includes(signal))) {
        throw new WebSearchError("DuckDuckGo blocked this request.");
      }
      return html;
    }, signal);
  }

  private async queueDuckDuckGo<T>(work: () => Promise<T>, signal?: AbortSignal): Promise<T> {
    throwIfAborted(signal);
    const previous = this.ddgQueue;
    let release!: () => void;
    this.ddgQueue = new Promise<void>((resolve) => { release = resolve; });
    let started = false;

    try {
      await waitForSignal(previous, signal);
      started = true;
      throwIfAborted(signal);
      const interval = this.options.duckDuckGoMinIntervalMs ?? 750;
      const now = this.options.now ?? Date.now;
      const waitMs = Math.max(0, this.nextDdgRequestAt - now());
      if (waitMs > 0) await sleepWithSignal(waitMs, signal, this.options.sleep ?? defaultSleep);
      throwIfAborted(signal);
      this.nextDdgRequestAt = now() + interval;
      return await work();
    } finally {
      if (!started && signal?.aborted) void previous.then(release, release);
      else release();
    }
  }

  private async getText(url: URL, headers: HeadersInit, signal?: AbortSignal): Promise<string> {
    const response = await this.fetchWithTimeout(url, { method: "GET", headers }, signal);
    if (!response.ok) throw new WebSearchError(`Search provider returned HTTP ${response.status}.`);
    return readTextLimited(response, this.options.maxResponseBytes ?? 2_000_000);
  }

  private async fetchWithTimeout(input: string | URL, init: RequestInit, signal?: AbortSignal): Promise<Response> {
    try {
      return await (this.options.fetchImpl ?? fetch)(input, {
        ...init,
        signal: signal
          ? AbortSignal.any([signal, AbortSignal.timeout(this.options.timeoutMs ?? 15_000)])
          : AbortSignal.timeout(this.options.timeoutMs ?? 15_000),
        redirect: "error",
      });
    } catch (error) {
      throwIfAborted(signal);
      if (error instanceof WebSearchError) throw error;
      throw new WebSearchError(error instanceof Error && error.name === "TimeoutError"
        ? "Web search timed out."
        : "No internet connection is available.");
    }
  }
}

export function normalizeQuery(query: string): string {
  const normalized = query.trim().replace(/[\u0000-\u001f\u007f]/g, "");
  if (normalized.length < 2) throw new WebSearchError("The web search query is too short.");
  return normalized.slice(0, 450);
}

function parseDuckDuckGoHtml(html: string, route: "html" | "lite", maxResults: number): WebSearchHit[] {
  const document = parseHtml(html);
  const results: WebSearchHit[] = [];
  const rows = findElements(document, (element) => route === "html"
    ? hasClass(element, "result")
    : element.tagName === "tr");

  for (const row of rows) {
    if (results.length >= maxResults) break;
    const link = findElements(row, (element) => element.tagName === "a" &&
      (route === "html" ? hasClass(element, "result__a") : hasClass(element, "result-link")))[0];
    const title = link ? getText(link).trim() : "";
    const href = link ? getAttribute(link, "href") ?? "" : "";
    if (!title || !href) continue;

    const url = decodeDuckDuckGoUrl(href, route);
    if (!url) continue;
    const descriptionElement = findElements(row, (element) => hasClass(element, route === "html" ? "result__snippet" : "result-snippet"))[0];
    const description = descriptionElement ? getText(descriptionElement).trim() : "";
    results.push({ title, url, description, provider: "duckduckgo" });
  }

  const cleaned = cleanResults(results, maxResults);
  if (cleaned.length === 0) throw new WebSearchError("DuckDuckGo returned no usable results.");
  return cleaned;
}

function decodeDuckDuckGoUrl(value: string, route: "html" | "lite"): string | undefined {
  try {
    const parsed = new URL(value, route === "html"
      ? "https://html.duckduckgo.com"
      : "https://lite.duckduckgo.com");
    const unwrapped = parsed.searchParams.get("uddg");
    const candidate = unwrapped ?? parsed.toString();
    const url = new URL(candidate);
    if (url.protocol !== "http:" && url.protocol !== "https:") return undefined;
    url.hash = "";
    return url.toString();
  } catch {
    return undefined;
  }
}

function cleanResults(results: WebSearchHit[], maxResults: number): WebSearchHit[] {
  const seen = new Set<string>();
  const cleaned: WebSearchHit[] = [];
  for (const result of results) {
    const title = result.title.trim();
    let url: URL;
    try { url = new URL(result.url); } catch { continue; }
    if (!title || (url.protocol !== "http:" && url.protocol !== "https:") || !url.hostname || url.username || url.password) continue;
    url.hash = "";
    const normalizedUrl = url.toString();
    if (seen.has(normalizedUrl)) continue;
    seen.add(normalizedUrl);
    cleaned.push({
      title: title.slice(0, 500),
      url: normalizedUrl,
      description: result.description.trim().slice(0, 3000),
      provider: result.provider,
    });
    if (cleaned.length >= maxResults) break;
  }
  return cleaned;
}

async function readTextLimited(response: Response, maxBytes: number): Promise<string> {
  const declaredSize = Number(response.headers.get("content-length"));
  if (Number.isFinite(declaredSize) && declaredSize > maxBytes) {
    throw new WebSearchError("Search provider returned an oversized response.");
  }
  if (!response.body) return "";

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      throw new WebSearchError("Search provider returned an oversized response.");
    }
    chunks.push(value);
  }
  const joined = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { joined.set(chunk, offset); offset += chunk.byteLength; }
  return new TextDecoder().decode(joined);
}

function isBlockedError(error: unknown): boolean {
  return error instanceof WebSearchError && /blocked|rate limited/i.test(error.message);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function defaultSleep(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw signal.reason ?? new Error("The search was cancelled.");
}

function waitForSignal<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise;
  throwIfAborted(signal);
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(signal.reason ?? new Error("The search was cancelled."));
    signal.addEventListener("abort", onAbort, { once: true });
    promise.then(resolve, reject).finally(() => signal.removeEventListener("abort", onAbort));
  });
}

function sleepWithSignal(
  milliseconds: number,
  signal: AbortSignal | undefined,
  sleep: (duration: number) => Promise<void>,
): Promise<void> {
  return waitForSignal(sleep(milliseconds), signal);
}

export function parseBingRss(xml: string, maxResults: number): WebSearchHit[] {
  const results: WebSearchHit[] = [];
  const seen = new Set<string>();
  for (const item of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const field = (name: string) => decodeXml(item[1]!.match(new RegExp(`<${name}>([\\s\\S]*?)<\\/${name}>`))?.[1] ?? "").trim();
    const url = field("link");
    if (!/^https?:\/\//i.test(url) || seen.has(url)) continue;
    seen.add(url);
    results.push({ title: field("title").slice(0, 300), url, description: field("description").slice(0, 600), provider: "bing" });
    if (results.length >= maxResults) break;
  }
  return results;
}

function decodeXml(value: string): string {
  return value
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_match, code: string) => String.fromCodePoint(Number(code)))
    .replace(/&amp;/g, "&")
    .replace(/<[^>]+>/g, "");
}

/** Parses Bing's results page; links are Bing redirects with the real address base64url-encoded in "u". */
export function parseBingHtml(html: string, maxResults: number): WebSearchHit[] {
  const results: WebSearchHit[] = [];
  const seen = new Set<string>();
  for (const block of html.split(/<li class="b_algo"/).slice(1)) {
    const body = block.slice(0, block.indexOf("</li>") > 0 ? block.indexOf("</li>") : undefined);
    const anchor = body.match(/<h2[^>]*>\s*<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/);
    if (!anchor) continue;
    const url = unwrapBingUrl(decodeXml(anchor[1]!));
    if (!url || seen.has(url)) continue;
    seen.add(url);
    const snippet = body.match(/<div class="b_caption"[^>]*>[\s\S]*?<p[^>]*>([\s\S]*?)<\/p>/)?.[1] ?? "";
    results.push({
      title: decodeXml(anchor[2]!).replace(/\s+/g, " ").trim().slice(0, 300),
      url,
      description: decodeXml(snippet).replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim().slice(0, 600),
      provider: "bing",
    });
    if (results.length >= maxResults) break;
  }
  return results;
}

function unwrapBingUrl(href: string): string | null {
  if (/^https?:\/\//i.test(href) && !/^https?:\/\/(?:www\.)?bing\.com\/ck\//i.test(href)) return href;
  try {
    const encoded = new URL(href, "https://www.bing.com").searchParams.get("u");
    if (!encoded?.startsWith("a1")) return null;
    const decoded = Buffer.from(encoded.slice(2).replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8");
    return /^https?:\/\//i.test(decoded) ? decoded : null;
  } catch {
    return null;
  }
}

const STOP_WORDS = new Set(["the", "and", "for", "with", "that", "this", "from", "are", "was", "has", "have", "will", "your", "you", "not", "but", "its", "it's", "into", "about", "official", "news", "check", "fact", "source", "nigeria", "nigerian",
  "what", "what's", "who", "whom", "whose", "when", "where", "which", "why", "how", "does", "did", "can", "could", "would", "should", "tell", "know", "there", "any"]);
/** "Is X legit?": a page about X answers that without using the word, so these are never required. */
const JUDGEMENT_WORDS = new Set(["legit", "legitimate", "real", "genuine", "fake", "scam", "trustworthy"]);

/** Short words must start a word: "ILM" is in "ilmnexus.tech", not in "film". */
function mentions(haystack: string, term: string): boolean {
  return term.length > 4 ? haystack.includes(term) : new RegExp(`(?<![\\p{L}\\p{N}])${term}`, "u").test(haystack);
}

function parseBraveKeys(raw: string): string[] {
  return [...new Set(raw.split(/[\s,;]+/).map((key) => key.trim()).filter(Boolean))];
}

/** Keeps hits that share at least one meaningful query word; drops unrelated filler. */
export function relevantHits(query: string, hits: WebSearchHit[]): WebSearchHit[] {
  const words = query.toLowerCase()
    .replace(/\bsite:\S+/g, " ").replace(/\bOR\b/gi, " ")
    .split(/[^\p{L}\p{N}]+/u)
    .filter((term) => term.length >= 3 && !STOP_WORDS.has(term));
  const subject = words.filter((word) => !JUDGEMENT_WORDS.has(word));
  const terms = [...new Set(subject.length ? subject : words)];
  if (terms.length === 0) return hits;
  // When the query names something specific, a result must mention it.
  const anchors = query.replace(/\bsite:\S+/gi, " ").split(/[^\p{L}\p{N}]+/u).filter((word) => word.length >= 3 && isAnchorTerm(word)).map((word) => word.toLowerCase());
  return hits.filter((hit) => {
    const haystack = `${hit.title} ${hit.description} ${hit.url}`.toLowerCase();
    const matches = terms.filter((term) => mentions(haystack, term)).length;
    const anchorsMet = anchors.length === 0 || anchors.some((anchor) => mentions(haystack, anchor));
    // A strong overlap also counts: "CBN" results often spell out "Central Bank of Nigeria".
    return (anchorsMet && matches >= Math.min(2, terms.length)) || matches >= Math.min(3, terms.length + 1);
  });
}

const DIRECT_SEARCH_GROUPS: Array<{ domains: string[]; sites: string[] }> = [
  { domains: ["dubawa.org", "factcheckhub.com", "africacheck.org"], sites: ["dubawa.org", "factcheckhub.com"] },
  { domains: ["premiumtimesng.com", "channelstv.com", "guardian.ng", "punchng.com", "thecable.ng", "vanguardngr.com"], sites: ["www.premiumtimesng.com"] },
];

function directSearchSites(query: string): string[] {
  const sites = [...query.matchAll(/\bsite:(\S+)/gi)].map((match) => match[1]!.toLowerCase().replace(/^www\./, ""));
  return [...new Set(DIRECT_SEARCH_GROUPS.filter((group) => sites.some((site) => group.domains.includes(site))).flatMap((group) => group.sites))];
}

/** Distinctive words first (acronyms, names, numbers), then the rest. */
function searchKeywords(query: string): string[] {
  const words = query.replace(/\bsite:\S+/gi, " ").replace(/\b(?:OR|AND|NOT)\b/g, " ").split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word.length >= 3 && !STOP_WORDS.has(word.toLowerCase()));
  const anchors = words.filter(isAnchorTerm);
  return [...new Set([...anchors, ...words])];
}

/** NERSI, OPay, N50000, CBN: words that name something specific. */
function isAnchorTerm(word: string): boolean {
  return /\d/.test(word) || /^[A-Z]{2,}$/.test(word) || /^[A-Z][a-z]*[A-Z]/.test(word);
}

/** Reads the result list (and the text of any page opened) from a Groq browser-search reply. */
export function parseGroqSearch(body: unknown, maxResults: number): WebSearchHit[] {
  const choices = isRecord(body) && Array.isArray(body.choices) ? body.choices : [];
  const message = isRecord(choices[0]) && isRecord(choices[0].message) ? choices[0].message : {};
  const tools = (Array.isArray(message.executed_tools) ? message.executed_tools : []).filter(isRecord);
  const opened = new Map<string, string>();
  for (const tool of tools) {
    if (tool.type !== "browser.open") continue;
    const text = asString(tool.output).replace(/^L\d+: ?/gm, "");
    const url = text.match(/^URL: (\S+)/m)?.[1];
    if (url) opened.set(url, text.replace(/^URL: .*$/m, "").replace(/\s+/g, " ").trim());
  }
  return cleanResults(tools.flatMap((tool) => {
    const results = isRecord(tool.search_results) && Array.isArray(tool.search_results.results) ? tool.search_results.results : [];
    return results.filter(isRecord).map((result) => ({
      title: asString(result.title),
      url: asString(result.url),
      description: opened.get(asString(result.url)) || asString(result.content),
      provider: "groq" as const,
    }));
  }), maxResults);
}

/** Parses Google News' RSS search feed; the publisher's name is kept in the title. */
export function parseGoogleNewsRss(xml: string, maxResults: number): WebSearchHit[] {
  const hits: WebSearchHit[] = [];
  for (const item of xml.match(/<item>[\s\S]*?<\/item>/g) ?? []) {
    const tag = (name: string) => decodeXml(item.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)<\\/${name}>`))?.[1] ?? "").trim();
    const link = tag("link");
    const title = tag("title");
    if (!/^https?:\/\//.test(link) || !title) continue;
    const published = tag("pubDate");
    const date = published ? new Date(published) : null;
    hits.push({
      title: title.slice(0, 300),
      url: link,
      description: `${date && !Number.isNaN(date.getTime()) ? `Published ${date.toISOString().slice(0, 10)}. ` : ""}${title}`.slice(0, 400),
      provider: "news",
    });
    if (hits.length >= maxResults) break;
  }
  return hits;
}
