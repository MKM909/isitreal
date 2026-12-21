import assert from "node:assert/strict";
import test from "node:test";

import manifest from "./manifest";

test("publishes a normalized app start URL", () => {
  const startUrl = manifest().start_url;
  assert.equal(startUrl, "/");
  assert.ok(startUrl);
  assert.equal(startUrl.startsWith("//"), false);
});
