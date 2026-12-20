import assert from "node:assert/strict";
import test from "node:test";

import { classifyCacheableProductQuestion } from "./product-knowledge";

test("accepts the portal's general screenshot question even with first-person wording", () => {
  const question = classifyCacheableProductQuestion("What happens to screenshots I upload?");

  assert.ok(question);
  assert.equal(question.intent, "capabilities");
  assert.ok(question.requiredFactIds.includes("screenshot-status"));
});

test("answers general group setup questions without treating them as private cases", () => {
  const question = classifyCacheableProductQuestion("Can I add Ava to my family WhatsApp group?");

  assert.ok(question);
  assert.equal(question.intent, "privacy_scopes");
  assert.ok(question.requiredFactIds.includes("group-setup"));
  assert.ok(question.requiredFactIds.includes("group-isolation"));
});

test("still routes concrete link and harm reports to private investigations", () => {
  assert.equal(classifyCacheableProductQuestion("Is this link asking for my BVN real?"), null);
  assert.equal(classifyCacheableProductQuestion("I clicked a link and entered my BVN. What should I do?"), null);
});
