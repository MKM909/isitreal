import { lookup as dnsLookup } from "node:dns/promises";
import { isIP } from "node:net";
import { request as httpsRequest, type RequestOptions } from "node:https";
import ipaddr from "ipaddr.js";
import { getDomain } from "tldts";

import { findElements, getAttribute, getText, parseHtml } from "./html";
import { findInjectionAttempt, HIDDEN_INJECTION_INDICATOR, removeInjectionAttempts, VISIBLE_INJECTION_INDICATOR } from "./prompt-injection";

export interface PinnedAddress {
  address: string;
  family: 4 | 6;
}

export function createPinnedAddressLookup(pinned: PinnedAddress): NonNullable<RequestOptions["lookup"]> {
  return ((_hostname, options, callback) => {
    if (options.all) {
      callback(null, [{ address: pinned.address, family: pinned.family }]);
      return;
    }
    callback(null, pinned.address, pinned.family);
  }) as NonNullable<RequestOptions["lookup"]>;
}

export interface RawFetchResponse {
  status: number;
  headers: Record<string, string | undefined>;
  body: string | Uint8Array;
}

export interface FetchedPage {
  url: string;
  status: number;
  contentType: string;
  title: string;
  text: string;
  redirects: string[];
  indicators: string[];
  /** Links on the page to other pages of the same site (for a short follow-up crawl). */
  links?: Array<{ url: string; text: string }>;
}

export class UnsafeUrlError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UnsafeUrlError";
  }
}

export class PageFetchError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PageFetchError";
  }
}

export class SafeWebFetcher {
  constructor(
    private readonly dependencies: {
      resolveHost?: (hostname: string) => Promise<PinnedAddress[]>;
      request?: (url: string, address: PinnedAddress, signal?: AbortSignal) => Promise<RawFetchResponse>;
      timeoutMs?: number;
      maxResponseBytes?: number;
      maxRedirects?: number;
    } = {},
  ) {}

  async fetch(rawUrl: string, signal?: AbortSignal): Promise<FetchedPage> {
    let currentUrl = normalizeFetchUrl(rawUrl);
    const redirects: string[] = [];
    const maxRedirects = this.dependencies.maxRedirects ?? 5;
    const timeoutSignal = AbortSignal.timeout(this.dependencies.timeoutMs ?? 12_000);
    const requestSignal = signal ? AbortSignal.any([signal, timeoutSignal]) : timeoutSignal;

    for (let redirectCount = 0; redirectCount <= maxRedirects; redirectCount += 1) {
      if (requestSignal.aborted) throw requestSignal.reason ?? new PageFetchError("The page check was cancelled.");
      const url = validateFetchUrl(currentUrl);
      const addresses = await (this.dependencies.resolveHost ?? resolvePublicHost)(url.hostname);
      if (requestSignal.aborted) throw requestSignal.reason ?? new PageFetchError("The page check was cancelled.");
      if (addresses.length === 0) throw new PageFetchError("The destination did not resolve to a public address.");
      if (addresses.some((address) => !isPublicAddress(address.address))) {
        throw new UnsafeUrlError(`Blocked ${url.hostname}: it resolves to a private or local network address.`);
      }

      const response = await (this.dependencies.request ?? requestPinnedHttps)(
        url.toString(),
        addresses[0]!,
        requestSignal,
      );
      const location = header(response.headers, "location");
      if ([301, 302, 303, 307, 308].includes(response.status) && location) {
        if (redirectCount >= maxRedirects) throw new PageFetchError("The page redirected too many times.");
        const redirectUrl = new URL(location, url);
        if (redirectUrl.protocol !== "https:") {
          throw new UnsafeUrlError("Blocked a redirect that leaves HTTPS.");
        }
        currentUrl = normalizeFetchUrl(redirectUrl.toString());
        redirects.push(currentUrl);
        continue;
      }

      const contentType = (header(response.headers, "content-type") ?? "application/octet-stream").toLowerCase();
      const rawBody = typeof response.body === "string"
        ? response.body
        : new TextDecoder("utf-8", { fatal: false }).decode(response.body);
      const indicators = getUrlIndicators(rawUrl);
      let title = "";
      let text = "";
      let links: Array<{ url: string; text: string }> = [];

      if (contentType.includes("text/html") || contentType.includes("application/xhtml+xml")) {
        const extracted = extractHtmlEvidence(rawBody);
        title = extracted.title;
        text = extracted.text;
        links = sameSiteLinks(extracted.links, url);
        indicators.push(...extracted.indicators);
      } else if (contentType.startsWith("text/") || contentType.includes("application/json")) {
        text = rawBody.replace(/\s+/g, " ").trim().slice(0, 20_000);
        if (findInjectionAttempt(text)) {
          indicators.push(VISIBLE_INJECTION_INDICATOR);
          text = removeInjectionAttempts(text);
        }
      } else {
        indicators.push("The destination returned a file type this text-only check could not inspect.");
      }

      // gust.com -> www.gust.com is the same site; only a hop to another site is worth flagging.
      const site = (value: string) => { const host = new URL(value).hostname.toLowerCase(); return getDomain(host, { allowPrivateDomains: true }) ?? host; };
      if (redirects.some((redirect) => site(redirect) !== site(rawUrl))) {
        indicators.push("The link redirects to a different website; the destination was rechecked before fetching.");
      }

      return {
        url: url.toString(),
        status: response.status,
        contentType,
        title,
        text,
        redirects,
        indicators: unique(indicators),
        links,
      };
    }

    throw new PageFetchError("The page redirected too many times.");
  }
}

export function isPublicAddress(value: string): boolean {
  try {
    let address = ipaddr.parse(stripIpv6Brackets(value));
    if (address.kind() === "ipv6") {
      const ipv6Address = address as ipaddr.IPv6;
      if (ipv6Address.isIPv4MappedAddress()) address = ipv6Address.toIPv4Address();
    }
    return address.range() === "unicast";
  } catch {
    return false;
  }
}

export function getUrlIndicators(rawUrl: string): string[] {
  const indicators: string[] = [];
  try {
    const url = new URL(rawUrl);
    const hostname = stripIpv6Brackets(url.hostname).toLowerCase();
    if (isIP(hostname)) indicators.push("The link uses an IP address instead of a named website.");
    if (hostname.startsWith("xn--") || hostname.split(".").some((part) => part.startsWith("xn--"))) {
      indicators.push("The hostname uses punycode, which can be used for look-alike domains.");
    }
    if (url.username || url.password) indicators.push("The URL contains user-info credentials before the hostname.");
    if (url.port && url.port !== "443") indicators.push("The link uses a nonstandard HTTPS port.");
    if (SHORTENERS.has(hostname)) indicators.push("The link uses a URL shortener, so its destination is hidden until checked.");
  } catch {
    indicators.push("The supplied link is not a valid HTTP or HTTPS URL.");
  }
  return indicators;
}

export function normalizeFetchUrl(rawUrl: string): string {
  if (rawUrl.length > 2_000) throw new UnsafeUrlError("The URL is too long to check safely.");
  let url: URL;
  try { url = new URL(rawUrl); } catch { throw new UnsafeUrlError("The supplied URL is invalid."); }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new UnsafeUrlError("Only HTTP and HTTPS links can be checked.");
  }
  if (url.username || url.password) throw new UnsafeUrlError("The URL contains credentials and was not fetched.");
  if (url.protocol === "http:") url.protocol = "https:";
  url.hash = "";
  return url.toString();
}

function validateFetchUrl(value: string): URL {
  let url: URL;
  try { url = new URL(value); } catch { throw new UnsafeUrlError("The supplied URL is invalid."); }
  if (url.protocol !== "https:") throw new UnsafeUrlError("Only HTTPS destinations are fetched.");
  if (url.username || url.password) throw new UnsafeUrlError("The URL contains credentials and was not fetched.");
  if (url.port && url.port !== "443") throw new UnsafeUrlError("Nonstandard HTTPS ports are not fetched.");

  const hostname = stripIpv6Brackets(url.hostname).toLowerCase().replace(/\.$/, "");
  if (
    !hostname ||
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local") ||
    hostname.endsWith(".internal") ||
    (!isIP(hostname) && hostname.split(".").length < 2)
  ) {
    throw new UnsafeUrlError("Local or internal destinations are not fetched.");
  }
  return url;
}

async function resolvePublicHost(hostname: string): Promise<PinnedAddress[]> {
  const normalized = stripIpv6Brackets(hostname);
  const family = isIP(normalized);
  if (family) return [{ address: normalized, family: family as 4 | 6 }];
  try {
    const records = await dnsLookup(normalized, { all: true, verbatim: true });
    return records.map((record) => ({ address: record.address, family: record.family as 4 | 6 }));
  } catch {
    throw new PageFetchError("The destination could not be resolved and was not fetched.");
  }
}

async function requestPinnedHttps(urlValue: string, pinned: PinnedAddress, signal?: AbortSignal): Promise<RawFetchResponse> {
  const url = new URL(urlValue);

  return new Promise((resolve, reject) => {
    const request = httpsRequest(url, {
      method: "GET",
      agent: false,
      lookup: createPinnedAddressLookup(pinned),
      servername: stripIpv6Brackets(url.hostname),
      signal,
      headers: {
        accept: "text/html,application/xhtml+xml,text/plain,application/json;q=0.9",
        "accept-encoding": "identity",
        "user-agent": "IsItReal LinkCheck/1.0",
      },
    }, (response) => {
      const chunks: Buffer[] = [];
      let byteCount = 0;
      const maxBytes = 2_000_000;
      response.on("data", (chunk: Buffer | Uint8Array | string) => {
        const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        byteCount += buffer.byteLength;
        if (byteCount > maxBytes) {
          request.destroy(new PageFetchError("The destination response was too large to inspect."));
          return;
        }
        chunks.push(buffer);
      });
      response.on("end", () => {
        resolve({
          status: response.statusCode ?? 0,
          headers: response.headers as Record<string, string | undefined>,
          body: Buffer.concat(chunks),
        });
      });
      response.on("error", (error) => reject(safeRequestError(error)));
    });
    request.setTimeout(10_000, () => request.destroy(new PageFetchError("The destination timed out.")));
    request.on("error", (error) => reject(safeRequestError(error)));
    request.end();
  });
}

function safeRequestError(error: Error): Error {
  if (error instanceof PageFetchError || error instanceof UnsafeUrlError) return error;
  if (error.name === "AbortError" || error.name === "TimeoutError") {
    return new PageFetchError("The destination timed out or the check was cancelled.");
  }
  return new PageFetchError("The destination could not be fetched.");
}

function extractHtmlEvidence(html: string): { title: string; text: string; indicators: string[]; links: Array<{ href: string; text: string }> } {
  const document = parseHtml(html);
  const titleElement = findElements(document, (element) => element.tagName === "title")[0]
    ?? findElements(document, (element) => element.tagName === "h1")[0];
  const title = (titleElement ? getText(titleElement).trim() : "").slice(0, 300);
  const indicators: string[] = [];
  const formMarkers: string[] = [];
  const forms = findElements(document, (element) => element.tagName === "form");
  for (const form of forms) {
    const fields = findElements(form, (element) => ["input", "select", "textarea"].includes(element.tagName));
    for (const field of fields) {
    formMarkers.push([
        getAttribute(field, "name"),
        getAttribute(field, "type"),
        getAttribute(field, "autocomplete"),
        getAttribute(field, "placeholder"),
        getAttribute(field, "aria-label"),
    ].filter(Boolean).join(" "));
    }
  }
  const visibleMarkupText = getText(document, NON_CONTENT_TAGS);
  if (pageRequestsSensitiveData(visibleMarkupText, formMarkers)) {
    indicators.push("The page text or form fields appear to request sensitive identity, banking, or sign-in information.");
  }

  const candidates = findElements(document, (element) =>
    ["article", "main"].includes(element.tagName) || getAttribute(element, "role") === "main");
  let readableText = "";
  let bestScore = -Infinity;
  for (const candidate of candidates) {
    const text = getText(candidate, NON_CONTENT_TAGS).replace(/\s+/g, " ").trim();
    const linkText = findElements(candidate, (element) => element.tagName === "a")
      .reduce((length, link) => length + getText(link, NON_CONTENT_TAGS).trim().length, 0);
    const paragraphCount = findElements(candidate, (element) => element.tagName === "p").length;
    const score = text.length + paragraphCount * 120 - (text.length === 0 ? 0 : (linkText / text.length) * text.length * 1.5);
    if (score > bestScore) { bestScore = score; readableText = text; }
  }
  if (!readableText) readableText = getText(document, NON_CONTENT_TAGS).replace(/\s+/g, " ").trim();
  const links = findElements(document, (element) => element.tagName === "a")
    .map((anchor) => ({ href: getAttribute(anchor, "href") ?? "", text: getText(anchor, NON_CONTENT_TAGS).replace(/\s+/g, " ").trim().slice(0, 80) }))
    .filter((link) => link.href && !/^(#|javascript:|mailto:|tel:)/i.test(link.href))
    .slice(0, 300);
  // Instructions planted for AI checkers: hidden ones show intent; visible ones are cut out so the
  // model never reads them as instructions. Either is reported as a warning sign.
  const visibleAttempt = findInjectionAttempt(`${title} ${readableText}`);
  const anywhereAttempt = visibleAttempt ?? findInjectionAttempt(markupText(html));
  if (anywhereAttempt) indicators.push(visibleAttempt ? VISIBLE_INJECTION_INDICATOR : HIDDEN_INJECTION_INDICATOR);
  const cleanText = visibleAttempt ? removeInjectionAttempts(readableText) : readableText;
  const cleanTitle = findInjectionAttempt(title) ? "" : title;
  return { title: cleanTitle, text: cleanText.slice(0, 20_000), indicators, links };
}

function pageRequestsSensitiveData(visibleText: string, formMarkers: string[]): boolean {
  if (formMarkers.some((marker) => SENSITIVE_REQUEST.test(marker))) return true;

  // Warnings ("Don't open it or share your PIN", "we will never ask for your OTP") are advice, not requests.
  const nonNegatedText = visibleText.replace(/[\u2018\u2019\u02bc]/g, "'").replace(
    /\b(?:never|don't|do not|dont|shouldn't|should not|avoid|won't|will not|no one should)\b[^.!?]{0,60}?\b(?:enter|provide|submit|share|send|verify|confirm|input|upload|type|give|ask)\b[^.!?]{0,180}[.!?]?/gi,
    " ",
  );
  const action = "(?:enter|provide|submit|share|send|verify|confirm|input|upload|type|give(?:\\s+us)?)";
  const sensitiveTerm = "(?:bvn|nin|otp|one[- ]time (?:password|code)|password|passcode|pin|cvv|security code|card number|bank account|account number|seed phrase|recovery phrase)";
  const actionBeforeTerm = new RegExp(`\\b${action}\\b[^.!?]{0,100}\\b${sensitiveTerm}\\b`, "i");
  const termBeforeAction = new RegExp(`\\b${sensitiveTerm}\\b[^.!?]{0,100}\\b${action}\\b`, "i");
  return actionBeforeTerm.test(nonNegatedText) || termBeforeAction.test(nonNegatedText);
}

function header(headers: Record<string, string | undefined>, name: string): string | undefined {
  const match = Object.entries(headers).find(([key]) => key.toLowerCase() === name);
  const value = match?.[1];
  return Array.isArray(value) ? value.join(",") : value;
}

function stripIpv6Brackets(value: string): string {
  return value.startsWith("[") && value.endsWith("]") ? value.slice(1, -1) : value;
}

function unique(values: string[]): string[] {
  return [...new Set(values.filter(Boolean))];
}

const SHORTENERS = new Set([
  "bit.ly", "t.co", "tinyurl.com", "is.gd", "cutt.ly", "rb.gy", "shorturl.at", "ow.ly",
]);
const SENSITIVE_REQUEST = /\b(bvn|nin|otp|one[- ]time (password|code)|password|passcode|pin|cvv|security code|card number|bank account|account number|seed phrase|recovery phrase)\b/i;
const NON_CONTENT_TAGS = new Set(["script", "style", "noscript", "nav", "footer", "aside", "iframe", "svg", "canvas", "button", "form"]);

/** Links that stay on the same site (same host, or www./bare variant), HTTPS, de-duplicated. */
function sameSiteLinks(links: Array<{ href: string; text: string }>, base: URL): Array<{ url: string; text: string }> {
  const bare = (host: string) => host.toLowerCase().replace(/^www\./, "");
  const seen = new Set<string>([base.toString().replace(/#.*$/, "")]);
  const result: Array<{ url: string; text: string }> = [];
  for (const link of links) {
    let target: URL;
    try { target = new URL(link.href, base); } catch { continue; }
    if (!/^https?:$/.test(target.protocol) || bare(target.hostname) !== bare(base.hostname)) continue;
    target.hash = "";
    target.protocol = "https:";
    const key = target.toString();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push({ url: key, text: link.text });
    if (result.length >= 60) break;
  }
  return result;
}

const POLICY_LINK = /privacy|terms|policy|legal|contact|about|support|help|faq|company|imprint|refund|disclaimer/i;

/** Up to `limit` same-site pages that show who runs a site and how it treats people (privacy, terms, contact, about). */
export function pickTrustPages(page: Pick<FetchedPage, "links" | "url">, limit = 3): string[] {
  return (page.links ?? [])
    .filter((link) => POLICY_LINK.test(`${link.text} ${new URL(link.url).pathname}`) && !/\.(pdf|zip|png|jpe?g|webp|svg|txt|xml)$/i.test(new URL(link.url).pathname))
    .map((link) => link.url)
    .slice(0, limit);
}

/** All text in the markup, hidden parts, comments and meta/alt/title attributes included (scripts and styles aside). */
function markupText(html: string): string {
  return html.slice(0, 1_000_000)
    .replace(/<script\b(?![^>]*application\/ld\+json)[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[\s\S]*?<\/style>/gi, " ")
    .replace(/<!--|-->/g, " ")
    .replace(/\b(?:content|alt|title|aria-label|data-[\w-]+)\s*=\s*"([^"]*)"/gi, " $1 ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, "\"").replace(/&#39;|&apos;/g, "'")
    .replace(/\s+/g, " ");
}
