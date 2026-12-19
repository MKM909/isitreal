import assert from "node:assert/strict";
import test from "node:test";

import { checkThreatIntel } from "./threat-intel";

const NOW = Date.parse("2026-12-19T00:00:00Z");
function fakeFetch(rdap: { status: number; registered?: string }, safeBrowsing?: unknown): typeof fetch {
  return (async (input: string | URL) => {
    const url = String(input);
    if (url === "https://data.iana.org/rdap/dns.json") {
      return new Response(JSON.stringify({ services: [[["site", "example"], ["https://rdap.test/"]], [["ng"], ["https://rdap.ng.test/"]]] }), { status: 200 });
    }
    if (url.startsWith("https://rdap.")) {
      return new Response(JSON.stringify(rdap.registered ? { events: [{ eventAction: "registration", eventDate: rdap.registered }] } : {}), { status: rdap.status });
    }
    return new Response(JSON.stringify(safeBrowsing ?? {}), { status: 200 });
  }) as typeof fetch;
}

test("flags brand-new and unregistered domains and brand impersonation", async () => {
  delete process.env.GOOGLE_SAFE_BROWSING_API_KEY;
  const fresh = await checkThreatIntel("https://cbn-relief-ng.site/claim", { fetchImpl: fakeFetch({ status: 200, registered: "2026-12-10T00:00:00Z" }), now: () => NOW });
  assert.ok(fresh.warnings.some((w) => /created only 9 day/.test(w)));
  assert.ok(fresh.warnings.some((w) => /not that organisation's official website/.test(w)));
  const missing = await checkThreatIntel("https://nothing-here.site", { fetchImpl: fakeFetch({ status: 404 }), now: () => NOW });
  assert.ok(missing.warnings.some((w) => /not registered/.test(w)));
});

test("reports clean checks for an old official domain, and Safe Browsing hits as blocklisted", async () => {
  process.env.GOOGLE_SAFE_BROWSING_API_KEY = "test";
  const clean = await checkThreatIntel("https://www.cbn.gov.ng/news", { fetchImpl: fakeFetch({ status: 200, registered: "2003-01-01T00:00:00Z" }), now: () => NOW });
  assert.deepEqual(clean.warnings, []);
  assert.equal(clean.cleanChecks.length, 3);
  const listed = await checkThreatIntel("https://evil.example", { fetchImpl: fakeFetch({ status: 200, registered: "2020-01-01T00:00:00Z" }, { matches: [{ threatType: "SOCIAL_ENGINEERING" }] }), now: () => NOW });
  assert.ok(listed.blocklisted);
  delete process.env.GOOGLE_SAFE_BROWSING_API_KEY;
});
