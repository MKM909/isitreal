import assert from "node:assert/strict";
import test from "node:test";

import { buildSourceSearchPlan, isNigerianOfficialSource } from "./source-registry";

test("routes Nigerian grant claims through fact-checkers, government portals and newsrooms with short keyword queries", () => {
  const plan = buildSourceSearchPlan(
    "The federal government is giving every citizen a grant tomorrow.",
    "Nigeria",
  );

  assert.ok(plan);
  // One site: filter each (free engines mishandle long OR chains); fact-checkers and Premium Times
  // are also searched directly through their own search APIs.
  assert.equal(plan.factCheckQuery, "site:dubawa.org federal government citizen grant tomorrow");
  assert.equal(plan.officialQuery, "site:gov.ng federal government citizen grant tomorrow");
  assert.equal(plan.newsQuery, "site:premiumtimesng.com federal government citizen grant tomorrow");
  assert.ok(plan.officialDomains.includes("services.gov.ng"));
});

test("routes public recruitment claims through government portals", () => {
  const plan = buildSourceSearchPlan("The federal government is opening recruitment next week.", "Nigeria");

  assert.match(plan?.officialQuery ?? "", /^site:gov\.ng /);
  assert.ok(plan?.officialDomains.includes("statehouse.gov.ng"));
});

test("routes bank, NIN/SIM, and health-insurance claims to their relevant regulators", () => {
  const bankPlan = buildSourceSearchPlan("CBN issued a directive to all banks.", "Nigeria");
  const ninSimPlan = buildSourceSearchPlan("The new NIN-SIM deadline is tomorrow.", "Nigeria");
  const healthPlan = buildSourceSearchPlan("NHIA is giving free health insurance.", "Nigeria");

  assert.match(bankPlan?.officialQuery ?? "", /site:cbn\.gov\.ng/);
  assert.match(ninSimPlan?.officialQuery ?? "", /site:nimc\.gov\.ng/);
  assert.ok(ninSimPlan?.officialDomains.includes("ncc.gov.ng"));
  assert.match(healthPlan?.officialQuery ?? "", /site:nhia\.gov\.ng/);
});

test("routes election and legislation claims to INEC and the National Assembly", () => {
  const electionPlan = buildSourceSearchPlan("INEC changed the polling date.", "NG");
  const legislationPlan = buildSourceSearchPlan("The Senate passed a new bill into law.", "Nigeria");

  assert.match(electionPlan?.officialQuery ?? "", /site:inecnigeria\.org/);
  assert.match(legislationPlan?.officialQuery ?? "", /site:nass\.gov\.ng/);
});

test("keeps user-supplied search operators from escaping the curated domain restriction", () => {
  const plan = buildSourceSearchPlan(
    "CBN banks notice site:attacker.example OR site:another.example",
    "Nigeria",
  );

  assert.ok(plan);
  assert.doesNotMatch(plan.factCheckQuery, /site:attacker\.example|site:another\.example/);
  assert.doesNotMatch(plan.officialQuery, /site:attacker\.example|site:another\.example/);
});

test("does not apply the Nigerian source registry to a different region", () => {
  assert.equal(buildSourceSearchPlan("A claim", "Ghana"), undefined);
});

test("does not route an explicitly international opportunity through Nigerian government sites", () => {
  assert.equal(
    buildSourceSearchPlan("AUC Venture Lab offers an accelerator for early startups in Egypt", "Nigeria"),
    undefined,
  );
  assert.equal(
    buildSourceSearchPlan("develoPPP Ventures offers funding to startups in Egypt and Nigeria", "Nigeria"),
    undefined,
  );
});

test("classifies the gov.ng namespace apex and INEC's official domain correctly", () => {
  assert.equal(isNigerianOfficialSource("gov.ng"), true);
  assert.equal(isNigerianOfficialSource("www.gov.ng"), true);
  assert.equal(isNigerianOfficialSource("inecnigeria.org"), true);
  assert.equal(isNigerianOfficialSource("fakegov.ng"), false);
});
