const NIGERIAN_FACT_CHECK_DOMAINS = [
  "dubawa.org",
  "factcheckhub.com",
  "africacheck.org",
] as const;

const NIGERIAN_NEWS_DOMAINS = [
  "channelstv.com",
  "premiumtimesng.com",
  "guardian.ng",
  "punchng.com",
  "vanguardngr.com",
  "thecable.ng",
  "leadership.ng",
  "dailypost.ng",
] as const;

export interface SourceSearchPlan {
  factCheckQuery: string;
  officialQuery: string;
  newsQuery: string;
  officialDomains: string[];
}

export function buildSourceSearchPlan(claim: string, region: string): SourceSearchPlan | undefined {
  if (!isNigeriaRegion(region)) return undefined;

  const queryTerms = cleanClaimForSearch(claim);
  const officialDomains = getRelevantNigerianOfficialDomains(claim);

  return {
    factCheckQuery: buildSiteQuery(NIGERIAN_FACT_CHECK_DOMAINS, queryTerms),
    officialQuery: buildSiteQuery(officialDomains, queryTerms),
    newsQuery: buildSiteQuery(NIGERIAN_NEWS_DOMAINS, queryTerms),
    officialDomains: [...officialDomains],
  };
}

export function isNigerianFactCheckSource(hostname: string): boolean {
  return matchesAnyDomain(hostname, NIGERIAN_FACT_CHECK_DOMAINS);
}

export function isNigerianNewsSource(hostname: string): boolean {
  return matchesAnyDomain(hostname, NIGERIAN_NEWS_DOMAINS)
    || matchesAnyDomain(hostname, ["rss.punchng.com"]);
}

export function isNigerianOfficialSource(hostname: string): boolean {
  return matchesAnyDomain(hostname, ["gov.ng", "inecnigeria.org"]);
}

function isNigeriaRegion(region: string): boolean {
  return /\b(?:nigeria|nigerian|ng|nga)\b/i.test(region.trim());
}

function getRelevantNigerianOfficialDomains(claim: string): string[] {
  const normalized = claim.toLowerCase();
  const domains = new Set<string>();

  const governmentAnnouncement = /\b(?:government|federal|grant|recruit(?:ment)?|vacanc(?:y|ies)|job|benefit|programme|program|scholarship|free money)\b/.test(normalized);
  if (governmentAnnouncement) {
    domains.add("services.gov.ng");
    domains.add("statehouse.gov.ng");
    domains.add("gov.ng");
  }

  if (/\b(?:cbn|central bank|bank|banking|financial institution|deposit|monetary|interest rate)\b/.test(normalized)) {
    domains.add("cbn.gov.ng");
  }

  if (/\b(?:nin|nimc|national identity|identity number)\b/.test(normalized)) {
    domains.add("nimc.gov.ng");
  }
  if (/\b(?:sim|ncc|subscriber|mobile network|telecom|phone line)\b/.test(normalized)) {
    domains.add("ncc.gov.ng");
  }

  if (/\b(?:nhia|nhis|health insurance)\b/.test(normalized)) {
    domains.add("nhia.gov.ng");
  }
  if (/\b(?:inec|election|voter|voting|polling|pvc)\b/.test(normalized)) {
    domains.add("inecnigeria.org");
  }
  if (/\b(?:nass|national assembly|senate|house of representatives|bill|act of parliament|legislation)\b/.test(normalized)) {
    domains.add("nass.gov.ng");
    if (/\b(?:president|assent|signed into law)\b/.test(normalized)) domains.add("statehouse.gov.ng");
  }

  if (domains.size === 0) domains.add("gov.ng");
  return [...domains];
}

function buildSiteQuery(domains: readonly string[], queryTerms: string): string {
  const sites = domains.map((domain) => `site:${domain}`).join(" OR ");
  return queryTerms ? `${sites} ${queryTerms}` : sites;
}

function cleanClaimForSearch(claim: string): string {
  return claim
    .replace(/\b(?:site|inurl|intitle|filetype)\s*:\s*\S+/gi, " ")
    .replace(/\b(?:OR|AND|NOT)\b/gi, " ")
    .replace(/[^\p{L}\p{N}\s'-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 300);
}

function matchesAnyDomain(hostname: string, domains: readonly string[]): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, "");
  return domains.some((domain) => host === domain || host.endsWith(`.${domain}`));
}
