import assert from "node:assert/strict";
import test from "node:test";

import { canonicalSiteUrl } from "./site-config";

test("the public address is isitreal.cv, never the Render host", () => {
  assert.equal(canonicalSiteUrl(undefined), "https://isitreal.cv");
  assert.equal(canonicalSiteUrl("https://is-it-real-pag3.onrender.com/"), "https://isitreal.cv");
  assert.equal(canonicalSiteUrl("http://localhost:3000/"), "http://localhost:3000");
});
