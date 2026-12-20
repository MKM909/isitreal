import assert from "node:assert/strict";
import test from "node:test";

import { collectHttpUrls, formatInvestigationReply, parseWhatsAppMessageContent, quoteSourceMessage } from "./message-utils";

test("extracts plain, extended, captioned, and ephemeral message text", () => {
  assert.deepEqual(parseWhatsAppMessageContent({ conversation: " hello " }), { text: "hello", isImage: false });
  assert.deepEqual(parseWhatsAppMessageContent({ extendedTextMessage: { text: "Is this true?" } }), { text: "Is this true?", isImage: false });
  assert.deepEqual(parseWhatsAppMessageContent({ imageMessage: { caption: "Check this screenshot" } }), { text: "Check this screenshot", isImage: true });
  assert.deepEqual(parseWhatsAppMessageContent({ ephemeralMessage: { message: { conversation: "wrapped" } } }), { text: "wrapped", isImage: false });
});

test("extracts only distinct HTTP(S) URLs and removes trailing punctuation", () => {
  assert.deepEqual(collectHttpUrls("Check https://example.com/path, and https://example.com/path!"), ["https://example.com/path"]);
});

test("quotes the exact inbound message but not a synthetic recovery prompt", () => {
  const incoming = { key: { id: "wamid-1" }, message: { conversation: "Check this" } };
  const recovery = { key: { id: "catchup-1" }, message: { conversation: "Earlier message" } };

  assert.equal(quoteSourceMessage(incoming), incoming);
  assert.equal(quoteSourceMessage(recovery), undefined);
});

test("sends a natural finding, advice, and limitations separately without repeating the claim or score", () => {
  const replies = formatInvestigationReply({
    summary: "I could not confirm the offer.",
    claims: [{ claim: "A grant is open", finding: "unverified", explanation: "No official confirmation was found.", confidence: { level: "low", score: 0.34 } }],
    links: [{ url: "https://example.com", risk: "suspicious", summary: "The page requests banking details." }],
    sources: [
      { title: "Official source", url: "https://services.gov.ng/news/grants", domain: "services.gov.ng" },
      { title: "Trusted newsroom", url: "https://punchng.com/article", domain: "punchng.com" },
    ],
    advice: ["Do not enter your BVN."],
    limitations: ["This cannot rule out every threat."],
  });

  assert.ok(Array.isArray(replies));
  assert.equal(replies.length, 4);
  assert.match(replies[3]!, /^Have you already opened that link/); // asked in its own message
  assert.match(replies[0]!, /couldn't verify|could not confirm/i);
  assert.match(replies[0]!, /services\.gov\.ng/);
  assert.match(replies[0]!, /punchng\.com/);
  assert.doesNotMatch(replies[0]!, /A grant is open|34%|Is It Real check|Claim:|confidence/i);
  assert.match(replies[1]!, /Do not enter your BVN/);
  assert.doesNotMatch(replies[1]!, /cannot rule out/i);
  assert.match(replies[2]!, /cannot rule out every threat/i);
  assert.ok(replies.every((reply) => reply.length <= 3_000));
});

test("fallback reply drops repeated sentences and internal jargon", () => {
  const [first, , last] = formatInvestigationReply({
    summary: "I could not verify this claim from the checks I completed.",
    claims: [1, 2, 3].map(() => ({ claim: "x", finding: "unverified", explanation: "I could not complete a reliable synthesis of the sources checked.", confidence: { level: "low" } })),
    links: [{ url: "https://gifmi.site", risk: "suspicious", summary: "Warning signs found." }],
    sources: [],
    advice: ["Do not share your BVN."],
    limitations: ["The lead investigator returned an incomplete result."],
  });
  assert.equal((first!.match(/couldn’t verify this from the sources I checked/g) ?? []).length, 1);
  assert.doesNotMatch(first!, /synthesis/);
  assert.match(first!, /gifmi\.site has warning signs/);
  assert.match(last!, /^Have you already opened that link/); // the click question comes on its own
});
