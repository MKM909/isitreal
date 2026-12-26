import assert from "node:assert/strict";
import test from "node:test";

import { collectHttpUrls, findAudioMessage, transcriptMessages, TRANSCRIPT_REQUEST, formatInvestigationReply, limitWhatsAppText, parseWhatsAppMessageContent, quoteSourceMessage, splitBubbles } from "./message-utils";

test("extracts plain, extended, captioned, and ephemeral message text", () => {
  assert.deepEqual(parseWhatsAppMessageContent({ conversation: " hello " }), { text: "hello", isImage: false });
  assert.deepEqual(parseWhatsAppMessageContent({ extendedTextMessage: { text: "Is this true?" } }), { text: "Is this true?", isImage: false });
  assert.deepEqual(parseWhatsAppMessageContent({ imageMessage: { caption: "Check this screenshot" } }), { text: "Check this screenshot", isImage: true });
  assert.deepEqual(parseWhatsAppMessageContent({ ephemeralMessage: { message: { conversation: "wrapped" } } }), { text: "wrapped", isImage: false });
});

test("extracts only distinct HTTP(S) URLs and removes trailing punctuation", () => {
  assert.deepEqual(collectHttpUrls("Check https://example.com/path, and https://example.com/path!"), ["https://example.com/path"]);
});

test("keeps the full eight-thousand-character WhatsApp input limit for long forwarded lists", () => {
  assert.equal(limitWhatsAppText("x".repeat(9_000)).length, 8_000);
});

test("splits a long conversational answer into complete, readable WhatsApp bubbles", () => {
  const sentences = Array.from({ length: 24 }, (_, index) => `Point ${index + 1}: here is a useful explanation with a practical next step.`);
  const reply = sentences.join(" ");

  const bubbles = splitBubbles(reply);

  assert.ok(bubbles.length > 3);
  assert.ok(bubbles.every((bubble) => bubble.length <= 360));
  assert.ok(bubbles.every((bubble) => bubble.split(/\s+/).length <= 45));
  assert.ok(bubbles.every((bubble) => (bubble.match(/[.!?](?:\s|$)/g) ?? []).length <= 3));
  assert.match(bubbles.join(" "), /Point 1:/);
  assert.match(bubbles.join(" "), /Point 24:/);
});

test("keeps Ava's explicit message breaks while splitting long bubbles further", () => {
  const bubbles = splitBubbles("First short thought.\n---\n" + "Second thought. ".repeat(50));

  assert.equal(bubbles[0], "First short thought.");
  assert.ok(bubbles.length > 2);
  assert.ok(bubbles.every((bubble) => bubble.length <= 360));
});

test("keeps all eight links in a forwarded opportunity list", () => {
  const urls = Array.from({ length: 8 }, (_, index) => `https://program-${index + 1}.example/apply`);

  assert.deepEqual(collectHttpUrls(urls.join("\n")), urls);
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
  assert.equal(replies.length, 5);
  assert.match(replies.at(-1)!, /^Have you already opened that link/); // asked in its own message
  assert.match(replies[0]!, /couldn't verify|could not confirm/i);
  assert.match(replies.join(" "), /services\.gov\.ng/);
  assert.match(replies.join(" "), /punchng\.com/);
  assert.doesNotMatch(replies.join(" "), /A grant is open|34%|Is It Real check|Claim:|confidence/i);
  assert.match(replies[2]!, /Do not enter your BVN/);
  assert.doesNotMatch(replies[2]!, /cannot rule out/i);
  assert.match(replies[3]!, /cannot rule out every threat/i);
  assert.ok(replies.every((reply) => reply.length <= 3_000));
});

test("fallback reply drops repeated sentences and internal jargon", () => {
  const replies = formatInvestigationReply({
    summary: "I could not verify this claim from the checks I completed.",
    claims: [1, 2, 3].map(() => ({ claim: "x", finding: "unverified", explanation: "I could not complete a reliable synthesis of the sources checked.", confidence: { level: "low" } })),
    links: [{ url: "https://gifmi.site", risk: "suspicious", summary: "Warning signs found." }],
    sources: [],
    advice: ["Do not share your BVN."],
    limitations: ["The lead investigator returned an incomplete result."],
  });
  const combined = replies.join(" ");
  assert.equal((combined.match(/couldn’t verify this from the sources I checked/g) ?? []).length, 1);
  assert.doesNotMatch(combined, /synthesis/);
  assert.match(combined, /gifmi\.site has warning signs/);
  assert.match(replies.at(-1)!, /^Have you already opened that link/); // the click question comes on its own
});

test("fallback reply hides internal search and claim-separation errors", () => {
  const [finding] = formatInvestigationReply({
    summary: "The message could not be reliably separated into claims, so its text was checked directly.",
    claims: [], links: [], sources: [], advice: [],
    limitations: ["Web search and destination retrieval returned no usable evidence, so this claim could not be verified."],
  });

  assert.doesNotMatch(finding!, /web search|destination retrieval|separated into claims/i);
  assert.match(finding!, /couldn.t find enough information|couldn.t verify/i);
});

test("fallback reply includes each finding and link from a long opportunity list", () => {
  const claims = Array.from({ length: 8 }, (_, index) => ({
    claim: `Opportunity ${index + 1}`,
    finding: index === 3 ? "outdated" : "supported",
    explanation: `Opportunity ${index + 1} has a separate source-backed result.`,
    confidence: { level: "medium" },
  }));
  const links = Array.from({ length: 8 }, (_, index) => ({
    url: `https://program-${index + 1}.example/apply`,
    risk: "no_known_warning_signs",
    summary: `The destination for opportunity ${index + 1} has no known warning signs in these checks.`,
  }));

  const replies = formatInvestigationReply({
    summary: "I checked the opportunities one by one.", claims, links, sources: [], advice: [], limitations: [],
  });

  const combined = replies.join(" ");
  assert.match(combined, /Opportunity 8 has a separate source-backed result/);
  assert.match(combined, /program-8\.example/);
  assert.match(combined, /out of date/i);
  assert.ok(replies.every((reply) => reply.length <= 360), "long findings should be split into readable WhatsApp bubbles");
  assert.ok(replies.every((reply) => reply.split(/\s+/).length <= 45));
  assert.ok(replies.every((reply) => (reply.match(/[.!?](?:\s|$)/g) ?? []).length <= 3));
});

test("fallback explains first-party domain and page error without calling it a scam", () => {
  const replies = formatInvestigationReply({
    summary: "The exact application page returned HTTP 404. That alone does not show the website is unsafe.",
    claims: [],
    links: [{ url: "https://deploy.nosana.com/campaigns/perks", risk: "not_checked",
      summary: "The exact page returned HTTP 404, so I could not check what it contains. That alone does not show the website is unsafe.",
      destinationStatus: 404, officialOrganization: "Nosana" }],
    sources: [], advice: [], limitations: [],
  });

  const combined = replies.join(" ");
  assert.match(combined, /official Nosana website/i);
  assert.match(combined, /HTTP 404/i);
  assert.doesNotMatch(combined, /appears malicious|has warning signs/i);
});

test("the fallback verdict quotes each claim instead of stating it", () => {
  const replies = formatInvestigationReply({
    summary: "I couldn’t verify this list from the sources I could access.",
    claims: [
      { claim: "The Shell Nigeria graduate trainee 2027 recruitment programme is open.", finding: "unverified", explanation: "", confidence: { level: "low" } },
      { claim: "The application website for the Shell Nigeria graduate trainee 2027 recruitment programme is shell-ng-careers.xyz.", finding: "unverified", explanation: "", confidence: { level: "low" } },
    ],
    links: [], sources: [], advice: [], limitations: [],
  }).join(" ");
  assert.doesNotMatch(replies, /(?:^|\. )The Shell Nigeria graduate trainee 2027 recruitment programme is open\./);
  assert.match(replies, /On “The Shell Nigeria graduate trainee 2027 recruitment programme is open”:/);
  assert.doesNotMatch(replies, /is shell-n\./);
});

test("the fallback says what an ordinary site is instead of 'not confirmed'", () => {
  const replies = formatInvestigationReply({
    summary: "",
    claims: [],
    links: [{ url: "https://micahokoh.cv", risk: "no_known_warning_signs", summary: "I checked the destination and found no known warning signs.", sitePage: { title: "Micah Okoh | Full-Stack Software Engineer & AI Systems Builder", opening: "Hey, I'm Micah" } }],
    sources: [], advice: [], limitations: [],
  }).join(" ");
  assert.match(replies, /micahokoh\.cv is a site that calls itself “Micah Okoh \| Full-Stack Software Engineer & AI Systems Builder”/);
  assert.match(replies, /didn’t find known warning signs/);
  assert.doesNotMatch(replies, /not confirmed|couldn’t verify/i);
});

test("recognises forwarded voice notes, with or without the voice-note mark", () => {
  const plain = findAudioMessage({ ephemeralMessage: { message: { audioMessage: { mimetype: "audio/mp4", seconds: 12, contextInfo: { isForwarded: true, forwardingScore: 1 } } } } });
  assert.deepEqual(plain, { mimeType: "audio/mp4", seconds: 12, voiceNote: false, forwarded: true });
  assert.equal(findAudioMessage({ audioMessage: { ptt: true } })?.forwarded, false);
});

test("spots a request for the words of a voice note", () => {
  for (const text of ["transcribe this", "Transcript please", "what is she saying?", "wetin he talk", "summarise it", "write it out"]) assert.ok(TRANSCRIPT_REQUEST.test(text), text);
  for (const text of ["ok thanks", "lol", "I'm on my way"]) assert.ok(!TRANSCRIPT_REQUEST.test(text), text);
});

test("sends a long transcript in full, split at sentences", () => {
  assert.deepEqual(transcriptMessages("Hello there."), ["Here's what it says:\n\nHello there."]);
  const long = "This is one sentence. ".repeat(400).trim();
  const parts = transcriptMessages(long);
  assert.ok(parts.length > 1 && parts.every((part) => part.length < 3_100 && part.endsWith(".")));
  assert.equal(parts.join(" ").replace("Here's what it says:\n\n", ""), long);
});
