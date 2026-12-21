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
  // The reader's saved region should not redirect a clearly international programme into a
  // Nigerian fact-check/news whitelist or a gov.ng search. Use those sources for Nigerian
  // institutions and public announcements; named accelerator and funding programmes use their
  // own primary organisations and broader independent coverage instead.
  const nigeriaInstitutionOrAnnouncement = /\b(?:nigerian government|government of nigeria|federal government|state government|cbn|central bank|nimc|nin|inec|nhia|nhis|ncc|nass|senate|house of representatives|pvc|bvn)\b/i.test(claim);
  if (!nigeriaInstitutionOrAnnouncement) return undefined;

  const queryTerms = cleanClaimForSearch(claim);
  const officialDomains = getRelevantNigerianOfficialDomains(claim);

  return {
    factCheckQuery: buildSiteQuery(NIGERIAN_FACT_CHECK_DOMAINS, queryTerms),
    officialQuery: buildSiteQuery(officialDomains, queryTerms),
    newsQuery: buildSiteQuery(["premiumtimesng.com"], queryTerms),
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
  // Free search engines handle one site: filter well but long "site:a OR site:b" chains badly,
  // so filter on the broadest domain and let the source classifier sort the rest.
  const generic = new Set(["gov.ng", "services.gov.ng", "statehouse.gov.ng"]);
  const specific = domains.find((domain) => !generic.has(domain));
  const site = specific ?? (domains.includes("gov.ng") ? "gov.ng" : domains[0]);
  return [site ? `site:${site}` : "", queryTerms].filter(Boolean).join(" ");
}

const QUERY_FILLER = new Set([
  "the", "a", "an", "is", "are", "was", "were", "be", "been", "being", "of", "to", "in", "on", "for", "and", "or", "by",
  "with", "that", "this", "these", "those", "it", "its", "as", "at", "from", "has", "have", "had", "will", "would", "can",
  "could", "should", "may", "every", "all", "any", "some", "their", "they", "them", "there", "which", "who", "what",
  "offering", "offers", "giving", "gives", "sponsors", "sponsored", "says", "said", "claims", "claim", "message", "people",
]);

/** A short keyword query (search engines do badly with whole sentences). */
function cleanClaimForSearch(claim: string): string {
  const words = claim
    .replace(/\b(?:site|inurl|intitle|filetype)\s*:\s*\S+/gi, " ")
    .replace(/\b(?:OR|AND|NOT)\b/g, " ")
    .replace(/[₦]/g, "N")
    .replace(/[^\p{L}\p{N}\s'-]/gu, " ")
    .split(/\s+/)
    .filter((word) => word && !QUERY_FILLER.has(word.toLowerCase()));
  return [...new Set(words)].slice(0, 8).join(" ").slice(0, 200);
}

function matchesAnyDomain(hostname: string, domains: readonly string[]): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, "");
  return domains.some((domain) => host === domain || host.endsWith(`.${domain}`));
}
