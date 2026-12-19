import type { ClaimFinding, InvestigationStatus, LinkRisk } from "@/agent/contracts";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export type Tone = "good" | "bad" | "warn" | "neutral" | "busy";

const toneClasses: Record<Tone, string> = {
  good: "border-emerald-200 bg-emerald-50 text-emerald-800",
  bad: "border-red-200 bg-red-50 text-red-700",
  warn: "border-amber-200 bg-amber-50 text-amber-800",
  neutral: "border-border bg-muted text-muted-foreground",
  busy: "border-sky-200 bg-sky-50 text-sky-800",
};

export function ToneBadge({ tone, children, className }: { tone: Tone; children: React.ReactNode; className?: string }) {
  return <Badge variant="outline" className={cn("rounded-full font-medium", toneClasses[tone], className)}>{children}</Badge>;
}

const caseStatus: Record<InvestigationStatus, [Tone, string]> = {
  complete: ["good", "Checked"],
  needs_follow_up: ["warn", "Needs follow-up"],
  investigating: ["busy", "Checking"],
  queued: ["busy", "Queued"],
  failed: ["bad", "Didn’t finish"],
};

const findings: Record<ClaimFinding, [Tone, string]> = {
  supported: ["good", "Supported"],
  contradicted: ["bad", "False"],
  mixed: ["warn", "Mixed"],
  outdated: ["warn", "Outdated"],
  unverified: ["neutral", "Unverified"],
};

const linkRisks: Record<LinkRisk, [Tone, string]> = {
  malicious: ["bad", "Dangerous link"],
  suspicious: ["warn", "Suspicious link"],
  no_known_warning_signs: ["good", "No warning signs"],
  not_checked: ["neutral", "Not checked"],
};

export function CaseStatusBadge({ status }: { status: InvestigationStatus }) {
  const [tone, label] = caseStatus[status] ?? ["neutral", status];
  return <ToneBadge tone={tone}>{label}</ToneBadge>;
}

export function FindingBadge({ finding }: { finding: ClaimFinding }) {
  const [tone, label] = findings[finding] ?? ["neutral", finding];
  return <ToneBadge tone={tone}>{label}</ToneBadge>;
}

export function LinkRiskBadge({ risk }: { risk: LinkRisk }) {
  const [tone, label] = linkRisks[risk] ?? ["neutral", risk];
  return <ToneBadge tone={tone}>{label}</ToneBadge>;
}
