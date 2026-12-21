import assert from "node:assert/strict";
import test from "node:test";

import {
  ActiveDocumentReads,
  DOCUMENT_CHOICE_TTL_MS,
  PendingDocumentChoices,
  documentChoiceKey,
  detectDocumentIntent,
  isDocumentSender,
  isDocumentChoiceAcknowledgement,
  isDocumentChoiceDecline,
} from "./document-intent";

test("recognizes explicit summary, walkthrough, and document questions", () => {
  assert.deepEqual(detectDocumentIntent("Can you summarize this PDF?"), { kind: "summary" });
  assert.deepEqual(detectDocumentIntent("Please go through this with me"), { kind: "walkthrough" });
  assert.deepEqual(detectDocumentIntent("What does page 3 say?"), { kind: "question" });
  assert.deepEqual(detectDocumentIntent("What does it say?"), { kind: "question" });
  assert.deepEqual(detectDocumentIntent("Is this agreement safe to sign?"), { kind: "question" });
  assert.equal(detectDocumentIntent("What time is it?"), null);
  assert.equal(detectDocumentIntent("How do I save a PDF?"), null);
  assert.deepEqual(detectDocumentIntent("Summary"), { kind: "summary" });
  assert.deepEqual(detectDocumentIntent("Save it"), { kind: "save" });
});

test("recognizes save requests and only combines reading with saving when both are explicit", () => {
  assert.deepEqual(detectDocumentIntent("Keep this for later"), { kind: "save" });
  assert.deepEqual(detectDocumentIntent("Summarize this and save it for me"), { kind: "summary_and_save" });
  assert.deepEqual(detectDocumentIntent("Read this and keep it"), { kind: "walkthrough_and_save" });
  assert.deepEqual(detectDocumentIntent("What does this say? Save it too"), { kind: "question_and_save" });
});

test("does not read a document when the sender only shares it or gives a vague acknowledgement", () => {
  assert.equal(detectDocumentIntent(""), null);
  assert.equal(detectDocumentIntent("Here you go"), null);
  assert.equal(detectDocumentIntent("Yes please"), null);
  assert.equal(isDocumentChoiceAcknowledgement("Yes please"), true);
  assert.equal(isDocumentChoiceAcknowledgement("Can you tell me the total?"), false);
  assert.equal(isDocumentChoiceDecline("No thanks"), true);
  assert.equal(isDocumentChoiceDecline("No, what does page 2 say?"), false);
});

test("pending choices are isolated by group and original sender", () => {
  assert.notEqual(documentChoiceKey("group@g.us", "2348000000001@s.whatsapp.net"), documentChoiceKey("group@g.us", "2348000000002@s.whatsapp.net"));
  assert.equal(
    documentChoiceKey("group@g.us", ["lid-user@lid", "2348000000001@s.whatsapp.net"]),
    documentChoiceKey("group@g.us", ["2348000000001:4@s.whatsapp.net", "lid-user@lid"]),
  );
  assert.notEqual(documentChoiceKey("2348000000001@s.whatsapp.net"), documentChoiceKey("2348000000002@s.whatsapp.net"));
  assert.equal(isDocumentSender("2348000000001:3@s.whatsapp.net", "2348000000001@s.whatsapp.net"), true);
  assert.equal(isDocumentSender(["2348000000001@s.whatsapp.net", "lid-user@lid"], "lid-user@lid"), true);
  assert.equal(isDocumentSender("2348000000001@s.whatsapp.net", "2348000000002@s.whatsapp.net"), false);
  assert.equal(isDocumentSender("2348000000001@s.whatsapp.net", undefined), false);
});

test("pending attachments expire after thirty minutes", () => {
  const choices = new PendingDocumentChoices<string>();
  choices.set("dm:user", "document-message", 1_000);
  assert.equal(choices.get("dm:user", 1_000 + DOCUMENT_CHOICE_TTL_MS - 1), "document-message");
  assert.equal(choices.get("dm:user", 1_000 + DOCUMENT_CHOICE_TTL_MS), undefined);
});

test("removing a pending attachment cannot leave it available for a repeated choice", () => {
  const choices = new PendingDocumentChoices<string>();
  choices.set("dm:user", "document-message", 1_000);

  assert.equal(choices.take("dm:user", 1_001), "document-message");
  assert.equal(choices.take("dm:user", 1_002), undefined);
});

test("deduplicates the same active read but allows another file or another user's read", () => {
  const reads = new ActiveDocumentReads();
  assert.equal(reads.begin("owner|file-1|summary"), true);
  assert.equal(reads.begin("owner|file-1|summary"), false);
  assert.equal(reads.begin("owner|file-2|summary"), true);
  assert.equal(reads.begin("other-owner|file-1|summary"), true);
  reads.finish("owner|file-1|summary");
  assert.equal(reads.begin("owner|file-1|summary"), true);
});
