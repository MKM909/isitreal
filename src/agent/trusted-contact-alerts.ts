import type { InvestigationResponse } from "./contracts";

export type ReportedAction = NonNullable<import("./contracts").InvestigationInput["reportedAction"]>;

interface ContactAlertPreferences {
  id: string;
  display_name: string;
  accepted_user_id: string;
  alert_high_risk: boolean;
  alert_reported_interactions: boolean;
  contact_consented_high_risk: boolean;
  contact_consented_reported_interactions: boolean;
  share_contact_email: boolean;
}

interface ProfileAlertPreferences {
  display_name: string;
  alert_preferences: { highRiskFindings?: boolean; reportedInteractions?: boolean };
}

export function hasHighRiskFinding(result: InvestigationResponse): boolean {
  return result.links.some((link) => link.risk === "malicious" || link.risk === "suspicious")
    || result.claims.some((claim) => claim.finding === "contradicted" && claim.confidence.level === "high");
}

export function formatReportedAction(action: ReportedAction): string | null {
  switch (action) {
    case "clicked_link": return "clicked or opened the link";
    case "entered_personal_info": return "entered personal or bank information";
    case "shared_code": return "shared a verification code";
    case "paid_money": return "sent money";
    default: return null;
  }
}

export function buildFamilyAlertRows(args: {
  ownerEmail: string | undefined;
  profile: ProfileAlertPreferences;
  contacts: ContactAlertPreferences[];
  action: ReportedAction;
  result: InvestigationResponse;
  includeHighRiskFinding?: boolean;
}): Array<Record<string, unknown>> {
  const rows: Array<Record<string, unknown>> = [];
  const highRisk = hasHighRiskFinding(args.result);
  const actionText = formatReportedAction(args.action);
  const monitorName = args.profile.display_name.trim().slice(0, 80) || "Someone you trust";
  const findingSummary = buildFindingSummary(args.result);
  const sources = args.result.sources.slice(0, 6).flatMap((source) => {
    const url = sanitizeAlertSourceUrl(source.url);
    if (!url) return [];
    return [{
    title: (source.title || source.domain || "Source").slice(0, 180),
    url,
    evidenceSummary: source.evidenceSummary.slice(0, 500),
    checkedAt: source.checkedAt,
    }];
  });

  for (const contact of args.contacts) {
    const contactEmail = contact.share_contact_email ? (args.ownerEmail ?? null) : null;
    if (args.includeHighRiskFinding !== false && highRisk && args.profile.alert_preferences.highRiskFindings === true
      && contact.alert_high_risk && contact.contact_consented_high_risk) {
      rows.push({
        contact_id: contact.id,
        case_id: args.result.caseId,
        recipient_user_id: contact.accepted_user_id,
        monitor_display_name: monitorName,
        event_type: "high_risk_finding",
        summary: `${monitorName} asked Is It Real to check a message. ${findingSummary}`.slice(0, 2_000),
        advice: args.result.advice.slice(0, 8).map((item) => item.slice(0, 400)),
        sources,
        contact_email: contactEmail,
      });
    }

    if (actionText && args.profile.alert_preferences.reportedInteractions === true
      && contact.alert_reported_interactions && contact.contact_consented_reported_interactions) {
      rows.push({
        contact_id: contact.id,
        case_id: args.result.caseId,
        recipient_user_id: contact.accepted_user_id,
        monitor_display_name: monitorName,
        event_type: "reported_interaction",
        summary: `${monitorName} told Is It Real they ${actionText}. You may want to check up on them.`,
        advice: args.result.advice.slice(0, 8).map((item) => item.slice(0, 400)),
        sources,
        reported_action: actionText,
        contact_email: contactEmail,
      });
    }
  }
  return rows;
}

export async function notifyTrustedContacts(
  supabase: { from: (table: string) => any },
  userId: string,
  ownerEmail: string | undefined,
  action: ReportedAction,
  result: InvestigationResponse,
  options: { includeHighRiskFinding?: boolean } = {},
): Promise<number> {
  try {
    const [profileResponse, contactsResponse] = await Promise.all([
      supabase.from("profiles").select("display_name,alert_preferences").eq("id", userId).maybeSingle(),
      supabase.from("trusted_contacts")
        .select("id,display_name,accepted_user_id,alert_high_risk,alert_reported_interactions,contact_consented_high_risk,contact_consented_reported_interactions,share_contact_email")
        .eq("owner_user_id", userId)
        .eq("status", "accepted"),
    ]);
    if (profileResponse.error || contactsResponse.error || !profileResponse.data) return 0;
    const rows = buildFamilyAlertRows({
      ownerEmail,
      profile: profileResponse.data as ProfileAlertPreferences,
      contacts: (contactsResponse.data ?? []) as ContactAlertPreferences[],
      action,
      result,
      includeHighRiskFinding: options.includeHighRiskFinding,
    });
    if (rows.length === 0) return 0;
    const { createSupabaseAdminClient } = await import("@/lib/supabase/admin");
    const alertWriter = createSupabaseAdminClient();
    const { data, error } = await alertWriter.from("family_alerts").insert(rows).select("id");
    return error ? 0 : Array.isArray(data) ? data.length : rows.length;
  } catch {
    return 0;
  }
}

function buildFindingSummary(result: InvestigationResponse): string {
  const findingCounts = new Map<string, number>();
  for (const claim of result.claims) findingCounts.set(claim.finding, (findingCounts.get(claim.finding) ?? 0) + 1);
  const labels = [...findingCounts].map(([finding, count]) => `${count} ${finding.replaceAll("_", " ")} claim${count === 1 ? "" : "s"}`);
  const linkCount = result.links.filter((link) => link.risk === "malicious" || link.risk === "suspicious").length;
  if (linkCount > 0) labels.push(`${linkCount} suspicious link${linkCount === 1 ? "" : "s"}`);
  const sourceNote = result.sources.length > 0
    ? `I checked ${result.sources.length} source${result.sources.length === 1 ? "" : "s"}; they are listed here with the advice I gave.`
    : "The advice I gave is included here.";
  return `The check found ${labels.join(" and ") || "a high-risk warning"}. ${sourceNote}`;
}

export function sanitizeAlertSourceUrl(value: string): string | null {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    url.username = "";
    url.password = "";
    url.search = "";
    url.hash = "";
    return url.toString();
  } catch {
    return null;
  }
}
