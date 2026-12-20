import assert from "node:assert/strict";
import test from "node:test";

import { RateLimiter } from "./rate-limit";

test("allows up to the limit, then blocks until the window passes", () => {
  let now = 0;
  const limiter = new RateLimiter([{ max: 2, windowMs: 1_000 }, { max: 3, windowMs: 10_000 }], () => now);
  assert.equal(limiter.take("a"), true);
  assert.equal(limiter.take("a"), true);
  assert.equal(limiter.take("a"), false);
  assert.equal(limiter.take("b"), true, "keys are separate");
  now = 1_500;
  assert.equal(limiter.take("a"), true);
  assert.equal(limiter.take("a"), false, "the longer window still applies");
  assert.equal(limiter.blocked("a"), true);
  now = 20_000;
  assert.equal(limiter.blocked("a"), false);
});
