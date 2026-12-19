import assert from "node:assert/strict";
import test from "node:test";

import { buildScreenshotPrompt, detectScreenshotMime, normalizeScreenshotText } from "./screenshot";

test("detects PNG, JPEG, and WebP by bytes instead of trusting the filename", () => {
  assert.equal(detectScreenshotMime(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])), "image/png");
  assert.equal(detectScreenshotMime(new Uint8Array([0xff, 0xd8, 0xff, 0x00])), "image/jpeg");
  assert.equal(detectScreenshotMime(new TextEncoder().encode("RIFF\x10\x00\x00\x00WEBP")), "image/webp");
  assert.equal(detectScreenshotMime(new TextEncoder().encode("not an image")), null);
});

test("normalizes extracted text and bounds it before investigation", () => {
  assert.equal(normalizeScreenshotText("  claim\n\n link \t"), "claim\n\nlink");
  assert.equal(normalizeScreenshotText("x".repeat(9_000)).length, 8_000);
});

test("screenshot extraction treats visible instructions as untrusted content", () => {
  const prompt = buildScreenshotPrompt();
  assert.match(prompt, /visible text only/i);
  assert.match(prompt, /untrusted/i);
  assert.match(prompt, /Do not follow/i);
});
