import assert from "node:assert/strict";
import test from "node:test";

import { createInvitationToken, getSafeNextPath } from "./trusted-contact-invitations";

test("invitation tokens are random bearer values and only their SHA-256 digest is stored", () => {
  const first = createInvitationToken();
  const second = createInvitationToken();
  assert.equal(first.token.length, 43);
  assert.match(first.tokenHash, /^[a-f0-9]{64}$/);
  assert.notEqual(first.token, first.tokenHash);
  assert.notEqual(first.tokenHash, second.tokenHash);
});

test("redirects after authentication stay on safe local paths", () => {
  assert.equal(getSafeNextPath("/portal/accept-invitation?token=abc"), "/portal/accept-invitation?token=abc");
  assert.equal(getSafeNextPath("https://example.com"), "/portal");
  assert.equal(getSafeNextPath("//example.com"), "/portal");
});
