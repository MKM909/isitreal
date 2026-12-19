import { getDomain } from "tldts";

import type {
  ClaimFinding,
  ConfidenceAssessment,
  EvidenceSource,
} from "./contracts";

export interface ConfidenceEvidence {
  id: string;
  url: string;
  domain?: string;
  sourceType: EvidenceSource["sourceType"];
  retrieval?: EvidenceSource["retrieval"];
}

export interface ConfidenceInput {
  modelScore: number;
  citedSourceIds: string[];
  sources: ConfidenceEvidence[];
  investigatorFindings: ClaimFinding[];
  freshness?: ConfidenceAssessment["freshness"];
}

export function calibrateConfidence(input: ConfidenceInput): ConfidenceAssessment {
  const cited = new Set(input.citedSourceIds);
  const sources = input.sources.filter((source) => cited.has(source.id));
  const scoreFromModel = Number.isFinite(input.modelScore)
    ? Math.max(0, Math.min(1, input.modelScore))
    : 0.35;
  const limitations: string[] = [];
  let cap: number;

  if (sources.length === 0) {
    cap = 0.25;
    limitations.push("No valid cited sources support this assessment.");
  } else {
    const domains = new Set(sources.map((source) => getRootDomain(source.domain ?? source.url)));
    const fetched = sources.filter((source) => source.retrieval === "page_content").length;
    const hasOfficialPage = sources.some(
      (source) => source.sourceType === "official" && source.retrieval === "page_content",
    );

    if (domains.size < 2) {
      cap = 0.55;
      limitations.push("The finding relies on one source domain, so confidence is capped at medium.");
    } else {
      cap = 0.74;
      if (fetched === 0) {
        cap = 0.62;
        limitations.push("Only search-result excerpts were checked; source pages were not fetched.");
      } else if (hasOfficialPage && fetched >= 2) {
        cap = 0.9;
      } else {
        limitations.push("The source set does not include a fetched official page and multiple fetched sources.");
      }
    }
  }

  const asserted = new Set(
    input.investigatorFindings.filter((finding) => finding === "supported" || finding === "contradicted"),
  );
  if (asserted.size > 1 || input.investigatorFindings.includes("mixed")) {
    cap = Math.min(cap, 0.6);
    limitations.push("Investigators found conflicting or mixed evidence.");
  }

  const score = roundScore(Math.min(scoreFromModel, cap));
  const rationale = limitations.length > 0
    ? limitations.join(" ")
    : "The model confidence is bounded by the number, diversity, and directness of the cited sources.";

  return {
    level: score >= 0.8 ? "high" : score >= 0.5 ? "medium" : "low",
    score,
    rationale,
    freshness: input.freshness ?? "unknown",
    limitations,
  };
}

function getRootDomain(value: string): string {
  try {
    const hostname = value.includes("://") ? new URL(value).hostname : value;
    return getDomain(hostname) ?? hostname.toLowerCase();
  } catch {
    return value.toLowerCase();
  }
}

function roundScore(value: number): number {
  return Math.round(value * 100) / 100;
}
