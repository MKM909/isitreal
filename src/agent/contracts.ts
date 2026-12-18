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
  url: string;
  title?: string;
  publisher?: string;
  checkedAt: string;
  evidenceSummary: string;
  sourceType: "official" | "news" | "reputation" | "page_content" | "other";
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
  status: "complete" | "partial" | "failed";
  summary: string;
  claimFinding?: ClaimFinding;
  linkRisk?: LinkRisk;
  confidence: ConfidenceAssessment;
  sources: EvidenceSource[];
  evidence: string[];
  recommendedNextChecks: string[];
}

export interface InvestigationProgressEvent {
  caseId: string;
  investigator?: string;
  stage: string;
  message: string;
  createdAt: string;
}
