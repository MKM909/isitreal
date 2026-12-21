import assert from "node:assert/strict";
import test from "node:test";

import { PRIVACY_SECTIONS } from "./privacy";

test("explains that requested PDF and DOCX reading sends extracted text and OCR images to AI providers", () => {
  const collected = PRIVACY_SECTIONS.find((section) => section.id === "what-we-collect")?.items?.join(" ") ?? "";
  const providers = PRIVACY_SECTIONS.find((section) => section.id === "providers")?.items?.join(" ") ?? "";

  assert.match(collected, /PDFs and Word documents/i);
  assert.match(collected, /extracted text/i);
  assert.match(collected, /images.*OCR|OCR.*images/i);
  assert.match(providers, /AI models.*extracted document text and page images/i);
});
