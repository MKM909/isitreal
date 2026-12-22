import assert from "node:assert/strict";
import test from "node:test";
import { relatedNotes } from "./related-notes";

test("recalled memories say where they came from, and invented or unconfirmed claims stay out", () => {
  const at = "2026-12-21T22:40:00Z";
  const notes = relatedNotes([
    { type: "conversation", content: "I saw you're a software engineer at Eden Life", label: "WhatsApp reply", createdAt: at, properties: { role: "assistant" } },
    { type: "conversation", content: "I never worked at Eden", label: "WhatsApp message", createdAt: at, properties: { role: "user" } },
    { type: "claim", content: "I could not complete a reliable synthesis.", label: "Micah Okoh currently works as a Frontend Engineer at Eden Life.", createdAt: at, properties: { finding: "unverified" } },
    { type: "finding", content: "No usable search results were returned for this claim.", label: "claim-investigator", createdAt: at, properties: {} },
    { type: "claim", content: "CBN has no such grant.", label: "CBN is giving everyone N50,000", createdAt: at, properties: { finding: "contradicted" } },
  ], []);
  assert.equal(notes.length, 3);
  assert.match(notes[0]!, /something YOU said earlier; may have been wrong, not a fact/);
  assert.match(notes[1]!, /\(they said\) I never worked at Eden/);
  assert.match(notes[2]!, /earlier check found the claim "CBN is giving everyone N50,000" contradicted/);
  assert.ok(!notes.some((note) => /Frontend Engineer at Eden Life|synthesis|search results/.test(note)));
});
