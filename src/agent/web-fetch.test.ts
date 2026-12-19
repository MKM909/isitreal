import assert from "node:assert/strict";
import test from "node:test";

import { createPinnedAddressLookup, SafeWebFetcher } from "./web-fetch";

test("returns the pinned address in the shape Node requests with auto family selection", () => {
  const lookup = createPinnedAddressLookup({ address: "93.184.216.34", family: 4 });
  let result: { error: NodeJS.ErrnoException | null; address: string | Array<{ address: string; family: number }>; family?: number } | undefined;

  lookup("example.org", { all: true }, (error, address, family) => {
    result = { error, address, family };
  });

  assert.deepEqual(result, {
    error: null,
    address: [{ address: "93.184.216.34", family: 4 }],
    family: undefined,
  });
});

test("blocks a public-looking hostname that resolves to a private address", async () => {
  let requestCount = 0;
  const fetcher = new SafeWebFetcher({
    resolveHost: async () => [{ address: "10.0.0.8", family: 4 }],
    request: async () => {
      requestCount += 1;
      return { status: 200, headers: {}, body: "should not be reached" };
    },
  });

  await assert.rejects(fetcher.fetch("https://example.org/page"), /private|local/i);
  assert.equal(requestCount, 0);
});

test("revalidates a redirect target before making the next request", async () => {
  let requestCount = 0;
  const fetcher = new SafeWebFetcher({
    resolveHost: async (hostname) =>
      hostname === "example.org"
        ? [{ address: "93.184.216.34", family: 4 }]
        : [{ address: "127.0.0.1", family: 4 }],
    request: async () => {
      requestCount += 1;
      return {
        status: 302,
        headers: { location: "https://internal.example/admin" },
        body: "",
      };
    },
  });

  await assert.rejects(fetcher.fetch("https://example.org/start"), /private|local/i);
  assert.equal(requestCount, 1);
});

test("detects sensitive-data forms without mistaking safety warnings for requests", async () => {
  let html = "";
  const fetcher = new SafeWebFetcher({
    resolveHost: async () => [{ address: "93.184.216.34", family: 4 }],
    request: async () => ({ status: 200, headers: { "content-type": "text/html" }, body: html }),
  });

  html = "<html><title>Grant form</title><main><form><input name='bvn'><input autocomplete='one-time-code'></form><p>Submit details to continue.</p></main></html>";
  const suspiciousPage = await fetcher.fetch("https://example.org/claim");
  assert.ok(suspiciousPage.indicators.some((indicator) => /sensitive identity/i.test(indicator)));

  html = "<html><title>Safety advice</title><main><p>Never share your BVN or OTP with anyone who contacts you.</p></main></html>";
  const advicePage = await fetcher.fetch("https://example.org/security");
  assert.ok(!advicePage.indicators.some((indicator) => /sensitive identity/i.test(indicator)));

  html = "<html><body><main><p>Enter your BVN to get the grant payment.</p></main></body></html>";
  const requestPage = await fetcher.fetch("https://example.org/enter-details");
  assert.ok(requestPage.indicators.some((indicator) => /sensitive identity/i.test(indicator)));
  assert.match(requestPage.text, /Enter your BVN/i);
});
