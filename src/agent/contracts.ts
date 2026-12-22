export type InvestigationStatus =
  | "queued"
  | "investigating"
  | "complete"
  | "needs_follow_up"
  | "failed";

export type ClaimFinding =
  | "supported"
  | "contradicted"
  | "mixed"
  | "outdated"
  | "unverified";

export type LinkRisk =
  | "malicious"
  | "suspicious"
  | "no_known_warning_signs"
  | "not_checked";

export type ConfidenceLevel = "low" | "medium" | "high";

export interface EvidenceSource {
  id?: string;
  url: string;
  domain?: string;
  title?: string;
  publisher?: string;
  checkedAt: string;
  evidenceSummary: string;
  sourceType: "official" | "fact_check" | "news" | "reputation" | "page_content" | "other";
  provider?: string;
  retrieval?: "search_snippet" | "page_content" | "reputation_result";
}

export interface ConfidenceAssessment {
  level: ConfidenceLevel;
  score?: number;
  rationale: string;
  freshness: "current" | "possibly_stale" | "unknown";
  limitations: string[];
}

export interface InvestigatorResult {
  investigator: string;
  targetClaim?: string;
  targetUrl?: string;
  status: "complete" | "partial" | "failed";
  summary: string;
  claimFinding?: ClaimFinding;
  linkRisk?: LinkRisk;
  confidence: ConfidenceAssessment;
  sources: EvidenceSource[];
  evidenceSourceIds?: string[];
  redirects?: string[];
  evidence: string[];
  recommendedNextChecks: string[];
  /** Independent threat checks for a link (threat lists, domain age, impersonation). */
  threatIntel?: { blocklisted: boolean; cleanChecks: string[]; unavailableChecks?: string[]; officialOrganization?: string };
  destinationStatus?: number;
  sitePage?: { title: string; opening: string; llmsTxt?: string };
  rootDomain?: string;
  parentSiteReferencesLink?: boolean;
}

export interface InvestigationProgressEvent {
  caseId: string;
  investigator?: string;
  stage: string;
  message: string;
  createdAt: string;
}

export interface InvestigationInput {
  text: string;
  urls?: string[];
  language?: string;
  region?: string;
  explanationDetail?: "brief" | "balanced" | "detailed";
  reportedAction?: "none" | "clicked_link" | "entered_personal_info" | "shared_code" | "paid_money";
}

export interface ClaimAssessment {
  claim: string;
  finding: ClaimFinding;
  explanation: string;
  confidence: ConfidenceAssessment;
  evidenceSourceIds: string[];
  advice: string[];
  limitations: string[];
}

export interface LinkAssessment {
  url: string;
  risk: LinkRisk;
  summary: string;
  confidence: ConfidenceAssessment;
  indicators: string[];
  evidenceSourceIds: string[];
  redirects: string[];
  limitations: string[];
  /** Independent checks that ran and found nothing, in plain words. */
  cleanChecks?: string[];
  /** HTTP status returned by the exact submitted page, when available. */
  destinationStatus?: number;
  /** The fetched page's own title and opening text: what the site says it is. Not verified. */
  sitePage?: { title: string; opening: string; llmsTxt?: string };
  /** First-party organisation identity established from the registered domain. */
  officialOrganization?: string;
  rootDomain?: string;
  parentSiteReferencesLink?: boolean;
}

export interface InvestigationResponse {
  caseId: string;
  status: InvestigationStatus;
  summary: string;
  claims: ClaimAssessment[];
  links: LinkAssessment[];
  investigators: InvestigatorResult[];
  sources: EvidenceSource[];
  confidence: ConfidenceAssessment;
  advice: string[];
  limitations: string[];
  checkedAt: string;
}
