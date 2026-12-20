import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";

import { CloudinaryFileStore, resourceTypeFor } from "../lib/cloudinary-files";
import { findMediaMessage, SAVE_REQUEST } from "./message-utils";
import { describeSettings, parseTurnText } from "./conversation";
import { fileNameFor, filterOptedInRiskPatterns, isQuietHours, isRecentTrustedReport, isRepeatTopic, matchSavedFiles, outOfQuietHours, parseFollowUp, parseStatusDraft, repeatedRiskPatterns } from "./proactive";

test("reads the chat model's follow-up plan", () => {
  assert.deepEqual(parseFollowUp("24 | ask if the bank blocked the card"), { hours: 24, topic: "ask if the bank blocked the card" });
  assert.deepEqual(parseFollowUp("2 days | ask how the interview went"), { hours: 48, topic: "ask how the interview went" });
  assert.equal(parseFollowUp("9999 | too far")?.valueOf() && (parseFollowUp("9999 | too far") as { hours: number }).hours, 336);
  assert.equal(parseFollowUp("none"), null);
  assert.equal(parseFollowUp("cancel"), "cancel");
  assert.equal(parseTurnText("ACTION: reply\nCLAIM: none\nREPORTED: none\nREMEMBER: none\nFOLLOWUP: 12 | ask if they reported it\nREPLY: ok").followUp?.valueOf() !== null, true);
  assert.equal(parseTurnText("ACTION: save_file\nCLAIM: my NIN slip\nREPORTED: none\nREMEMBER: none\nFOLLOWUP: none\nREPLY:").action, "save_file");
  assert.equal(parseTurnText("ACTION: get_file\nCLAIM: all\nREPORTED: none\nREMEMBER: none\nFOLLOWUP: none\nREPLY:").action, "get_file");
});

test("never messages people unprompted at night (Lagos time)", () => {
  assert.equal(isQuietHours(new Date("2026-12-19T22:30:00Z")), true); // 11:30pm Lagos
  assert.equal(isQuietHours(new Date("2026-12-19T10:00:00Z")), false); // 11am Lagos
  assert.equal(outOfQuietHours(new Date("2026-12-19T22:30:00Z")).toISOString(), "2026-12-20T08:00:00.000Z"); // 9am Lagos
});

test("finds the saved file people ask for", () => {
  const files = [
    { id: "1", label: "NIN slip", description: "photo of an ID slip", fileName: "nin.jpg", kind: "image", createdAt: "2026-12-01" },
    { id: "2", label: "wedding photo", description: "couple at a reception", fileName: "", kind: "image", createdAt: "2026-12-02" },
    { id: "3", label: "rent receipt March", description: "", fileName: "receipt.pdf", kind: "document", createdAt: "2026-12-03" },
  ];
  assert.deepEqual(matchSavedFiles(files, "send me my NIN slip").map((file) => file.id), ["1"]);
  assert.deepEqual(matchSavedFiles(files, "the receipt").map((file) => file.id), ["3"]);
  assert.equal(matchSavedFiles(files, "all").length, 3);
  assert.equal(fileNameFor("Rent receipt March", "application/pdf"), "rent-receipt-march.pdf");
  assert.equal(fileNameFor("x", "application/pdf", "Original Name.pdf"), "Original Name.pdf");
});

test("spots photos and files to keep, and save requests", () => {
  assert.equal(findMediaMessage({ imageMessage: { mimetype: "image/jpeg", caption: "save this" } })?.kind, "image");
  assert.equal(findMediaMessage({ documentWithCaptionMessage: { message: { documentMessage: { mimetype: "application/pdf", fileName: "cv.pdf" } } } })?.fileName, "cv.pdf");
  assert.equal(findMediaMessage({ audioMessage: { mimetype: "audio/mpeg", ptt: false } })?.voiceNote, false);
  assert.equal(findMediaMessage({ audioMessage: { mimetype: "audio/ogg; codecs=opus", ptt: true } })?.voiceNote, true);
  assert.equal(findMediaMessage({ conversation: "hi" }), null);
  for (const text of ["save this for me", "keep it", "please store this picture", "Save"]) assert.equal(SAVE_REQUEST.test(text), true, text);
  for (const text of ["is this real?", "they want me to save money first"]) assert.equal(SAVE_REQUEST.test(text), false, text);
});

test("Status posts need the right shape and never carry links or numbers", () => {
  const good = "TOPIC: fake MTN promo calls\nBASED_ON: A, C\nHEADLINE: Fake MTN promo calls\nPOINTS: MTN won't ask for a fee | Never share your OTP | Hang up and call 180\nCAPTION: People are getting calls about an MTN \"promo\".\nIf you got one, reply here.";
  assert.equal(parseStatusDraft(good, "alert")?.points.length, 3);
  assert.equal(parseStatusDraft("NONE", "alert"), null);
  assert.equal(parseStatusDraft(good.replace("reply here", "visit https://x.test"), "alert"), null);
  assert.equal(isRepeatTopic("fake MTN promo calls", ["MTN promo calls going around"]), true);
  assert.equal(isRepeatTopic("fake job fee scam", ["MTN promo calls going around"]), false);
});

test("community status patterns include only explicitly opted-in accounts", () => {
  const patterns = [
    { owner: "linked-opted-in", pattern: "fake grant link", domains: ["claim.example"] },
    { owner: "linked-opted-out", pattern: "fake bank link", domains: ["bank.example"] },
    { owner: "unlinked-whatsapp", pattern: "fake job link", domains: ["job.example"] },
  ];

  assert.deepEqual(filterOptedInRiskPatterns(patterns, new Set(["linked-opted-in"])), [patterns[0]]);
});

test("status scam corroboration requires the same pattern from different people", () => {
  const repeated = [
    { owner: "one", pattern: "Fake MTN free data recharge link asks for details", domains: ["claim.example"] },
    { owner: "two", pattern: "MTN free data recharge offer asks for OTP", domains: ["claim.example"] },
    { owner: "three", pattern: "CBN grant beneficiary list", domains: ["other.example"] },
  ];
  assert.deepEqual(repeatedRiskPatterns(repeated).map((item) => item.owner), ["one", "two"]);
  assert.deepEqual(repeatedRiskPatterns([repeated[0]!, { ...repeated[0]!, owner: "one" }]), []);
  assert.deepEqual(repeatedRiskPatterns([
    { owner: "one", pattern: "fake MTN airtime message", domains: ["l.facebook.com"] },
    { owner: "two", pattern: "fake job interview fee", domains: ["m.facebook.com"] },
  ]), []);
});

test("Status news evidence must be recent and come from an approved Nigerian outlet", () => {
  const now = new Date("2026-12-19T12:00:00Z");
  assert.equal(isRecentTrustedReport({ title: "New warning - Premium Times", url: "https://news.google.com/rss/articles/abc", description: "Published 2026-12-18. Scam warning" }, now), true);
  assert.equal(isRecentTrustedReport({ title: "New warning - Unknown Blog", url: "https://news.google.com/rss/articles/abc", description: "Published 2026-12-18. Scam warning" }, now), false);
  assert.equal(isRecentTrustedReport({ title: "New warning - Channels Television", url: "https://channelstv.com/news", description: "Scam warning" }, now), false);
  assert.equal(isRecentTrustedReport({ title: "New warning - Dubawa", url: "https://dubawa.org/old", description: "Published 2026-12-01. Scam warning" }, now), false);
});

test("every dashboard setting becomes an instruction", () => {
  const text = describeSettings({ name: "Ada", language: "Nigerian Pidgin", region: "Lagos", detail: "brief", topics: ["jobs"], communityOptIn: false, alerts: { highRiskFindings: true, reportedInteractions: false } });
  for (const part of ["Ada", "Pidgin", "brief", "Lagos", "jobs", "high-risk results", "did not opt in"]) assert.match(text, new RegExp(part));
  assert.doesNotMatch(describeSettings({ name: "Ada", language: "English", region: "", detail: "", topics: [] }, { group: true }), /Ada/);
});

test("Cloudinary requests are signed the documented way", () => {
  const store = new CloudinaryFileStore({ cloudName: "demo", apiKey: "123", apiSecret: "abcd", now: () => 1_315_060_510_000 });
  const expected = createHash("sha1").update("public_id=sample_image&timestamp=1315060510abcd").digest("hex");
  assert.equal(store.sign({ timestamp: "1315060510", public_id: "sample_image" }), expected); // keys sorted, secret appended
  assert.match(store.downloadUrl({ publicId: "a/b", resourceType: "image", format: "jpg" }), /\/image\/download\?.*signature=[a-f0-9]{40}/);
  assert.match(store.downloadUrl({ publicId: "isitreal-files/user/rent.pdf", resourceType: "raw", format: "pdf" }), /format=pdf/);
  assert.equal(resourceTypeFor("application/pdf"), "raw");
  assert.equal(resourceTypeFor("audio/ogg"), "video");
});
