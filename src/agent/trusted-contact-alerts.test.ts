import assert from "node:assert/strict";
import test from "node:test";

import type { InvestigationResponse } from "./contracts";
import { buildFamilyAlertRows, formatReportedAction, sanitizeAlertSourceUrl } from "./trusted-contact-alerts";

const result: InvestigationResponse = {
  caseId: "case-1",
  status: "complete",
  summary: "The submitted message is unsafe.",
  claims: [{
    claim: "A grant is available",
    finding: "contradicted",
    explanation: "No matching official announcement was found.",
    confidence: { level: "high", score: 0.92, rationale: "Two official sources contradict it.", freshness: "current", limitations: [] },
    evidenceSourceIds: ["source-1"],
    advice: ["Do not submit personal details."],
    limitations: [],
  }],
  links: [],
  investigators: [],
  sources: [{
    id: "source-1", url: "https://example.gov.ng", domain: "example.gov.ng", title: "Official notice",
    checkedAt: "2026-12-19T10:00:00.000Z", evidenceSummary: "No such grant is listed.", sourceType: "official",
  }],
  confidence: { level: "high", score: 0.92, rationale: "Evidence is consistent.", freshness: "current", limitations: [] },
  advice: ["Do not submit personal details."],
  limitations: [],
  checkedAt: "2026-12-19T10:00:00.000Z",
};

const contact = {
  id: "contact-1",
  display_name: "Beatrice",
  accepted_user_id: "recipient-1",
  alert_high_risk: true,
  alert_reported_interactions: true,
  contact_consented_high_risk: true,
  contact_consented_reported_interactions: true,
  share_contact_email: false,
};

test("creates two minimized family alerts only when both sides opted in", () => {
  const rows = buildFamilyAlertRows({
    ownerEmail: "owner@example.test",
    profile: { display_name: "Micah", alert_preferences: { highRiskFindings: true, reportedInteractions: true } },
    contacts: [contact],
    action: "clicked_link",
    result,
  });
  assert.equal(rows.length, 2);
  assert.deepEqual(rows.map((row) => row.event_type), ["high_risk_finding", "reported_interaction"]);
  assert.equal(rows[0]?.monitor_display_name, "Micah");
  assert.equal(rows[1]?.summary, "Micah told Is It Real they clicked or opened the link. You may want to check up on them.");
  assert.equal(rows[1]?.contact_email, null);
  for (const row of rows) {
    assert.equal("original_submission" in row, false);
    assert.equal("screenshot" in row, false);
    assert.equal("asset_public_id" in row, false);
  }
});

test("does not deliver alerts when contact consent or the owner's preference is off", () => {
  const rows = buildFamilyAlertRows({
    ownerEmail: "owner@example.test",
    profile: { display_name: "Micah", alert_preferences: { highRiskFindings: false, reportedInteractions: true } },
    contacts: [{ ...contact, contact_consented_reported_interactions: false }],
    action: "paid_money",
    result,
  });
  assert.deepEqual(rows, []);
});

test("reports actions only from the explicit structured response", () => {
  assert.equal(formatReportedAction("none"), null);
  assert.equal(formatReportedAction("entered_personal_info"), "entered personal or bank information");
});

test("family alerts remove URL credentials, query strings, fragments, and non-web schemes", () => {
  assert.equal(sanitizeAlertSourceUrl("https://user:secret@example.gov.ng/news?token=private#section"), "https://example.gov.ng/news");
  assert.equal(sanitizeAlertSourceUrl("javascript:alert(1)"), null);
});
