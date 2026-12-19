import assert from "node:assert/strict";
import test from "node:test";

import { createWhatsAppQrPage, createWhatsAppQrStatusPage } from "./qr-html";

test("renders the pairing payload as a self-contained SVG without exposing its text", () => {
  const pairingPayload = "<script>temporary-login-token</script>";
  const html = createWhatsAppQrPage(pairingPayload);

  assert.match(html, /<svg[^>]+viewBox=/);
  assert.match(html, /<path[^>]+d="M/);
  assert.match(html, /http-equiv="refresh"/);
  assert.match(html, /Linked devices/);
  assert.match(html, /Keep it private/);
  assert.doesNotMatch(html, /temporary-login-token|<script/i);
  assert.doesNotMatch(html, /<script|<img|<iframe/i);
});

test("renders a safe status page that clears the pairing code after connection", () => {
  const html = createWhatsAppQrStatusPage("WhatsApp is connected. The QR was removed.");

  assert.match(html, /WhatsApp is connected/);
  assert.doesNotMatch(html, /<svg/);
  assert.doesNotMatch(html, /<script/i);
});
