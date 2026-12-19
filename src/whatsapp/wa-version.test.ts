import assert from "node:assert/strict";
import test from "node:test";

import { selectWhatsAppWebVersion } from "./wa-version";

test("uses a live WhatsApp Web protocol version when the lookup is current", () => {
  assert.deepEqual(selectWhatsAppWebVersion({ version: [2, 3000, 1059995317], isLatest: true }), {
    version: [2, 3000, 1059995317],
    source: "live",
  });
});

test("labels Baileys' packaged version as a fallback when live lookup fails", () => {
  assert.deepEqual(selectWhatsAppWebVersion({ version: [2, 3000, 1043857760], isLatest: false }), {
    version: [2, 3000, 1043857760],
    source: "bundled",
  });
});

test("rejects an invalid protocol version", () => {
  assert.throws(() => selectWhatsAppWebVersion({ version: [2, 3000], isLatest: true }), /valid WhatsApp Web version/);
});
