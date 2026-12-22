import { getDomain } from "tldts";

/**
 * Independent link checks beyond reading the page:
 *  - Google Safe Browsing (malware / phishing / unwanted software lists), when GOOGLE_SAFE_BROWSING_API_KEY is set
 *  - Domain registration age from the registry's RDAP server (IANA directory) (very new domains are a strong phishing signal; unregistered = fake)
 *  - Brand impersonation (Nigerian banks, government bodies) on a domain that isn't the brand's own
 * No check can prove a link is safe; together they let us say which checks came back clean.
 */
export interface ThreatIntelResult {
  /** Direct evidence: the URL is on a known threat list. */
  blocklisted: boolean;
  warnings: string[];
  /** Checks that ran and found nothing, in plain words. */
  cleanChecks: string[];
  /** Checks that could not return an answer; unavailable never means clean or malicious. */
  unavailableChecks?: string[];
  /** A first-party organisation whose registered domain matches this exact hostname. */
  officialOrganization?: string;
}

const OFFICIAL_BRAND_DOMAINS = [
  { organization: "Claude / Anthropic", domains: ["claude.com", "claude.ai", "anthropic.com"] },
  // Ava's own service: a new domain, so without this she'd flag herself as "registered a day ago".
  { organization: "Is It Real (Ava's own service)", domains: ["isitreal.cv"] },
] as const;

const IMPERSONATED_BRANDS: Array<{ pattern: RegExp; official: string[] }> = [
  { pattern: /\bcbn\b|centralbank/, official: ["cbn.gov.ng"] },
  { pattern: /nnpc/, official: ["nnpcgroup.com", "nnpclimited.com"] },
  { pattern: /firstbank|first-bank/, official: ["firstbanknigeria.com", "firstbankgroup.com"] },
  { pattern: /gtbank|gtco|guaranty/, official: ["gtbank.com", "gtcoplc.com"] },
  { pattern: /zenith/, official: ["zenithbank.com"] },
  { pattern: /access-?bank/, official: ["accessbankplc.com"] },
  { pattern: /\buba\b|unitedbank/, official: ["ubagroup.com"] },
  { pattern: /opay/, official: ["opayweb.com"] },
  { pattern: /palmpay/, official: ["palmpay.com"] },
  { pattern: /moniepoint/, official: ["moniepoint.com"] },
  { pattern: /\bnimc\b|\bnin\b/, official: ["nimc.gov.ng"] },
  { pattern: /\bnysc\b/, official: ["nysc.gov.ng"] },
  { pattern: /\bjamb\b/, official: ["jamb.gov.ng"] },
  { pattern: /\binec\b/, official: ["inecnigeria.org"] },
  { pattern: /\bfirs\b/, official: ["firs.gov.ng"] },
  { pattern: /mtn/, official: ["mtn.ng", "mtn.com"] },
  { pattern: /airtel/, official: ["airtel.com.ng", "airtel.com"] },
  { pattern: /whatsapp/, official: ["whatsapp.com"] },
  { pattern: /\bclaude\b|anthropic/, official: ["claude.com", "claude.ai", "anthropic.com"] },
];

export async function checkThreatIntel(url: string, options: { fetchImpl?: typeof fetch; now?: () => number; signal?: AbortSignal } = {}): Promise<ThreatIntelResult> {
  const result: ThreatIntelResult = { blocklisted: false, warnings: [], cleanChecks: [], unavailableChecks: [] };
  let host = "";
  try { host = new URL(url).hostname.toLowerCase(); } catch { return result; }
  const registrable = getDomain(host, { allowPrivateDomains: true }) ?? host;
  const fetchImpl = options.fetchImpl ?? fetch;

  result.officialOrganization = getOfficialOrganization(host);
  if (result.officialOrganization) {
    result.cleanChecks.push(`The address is on an official ${result.officialOrganization} website.`);
  }

  const brand = IMPERSONATED_BRANDS.find((entry) =>
    entry.pattern.test(registrable.replace(/\./g, " ").replace(/-/g, " "))
    || entry.pattern.test(registrable)
    || entry.pattern.test(host.replace(/\./g, " ").replace(/-/g, " ")),
  );
  if (brand && !brand.official.some((official) => registrable === official || registrable.endsWith(`.${official}`))) {
    result.warnings.push(`The web address uses a well-known name (${registrable}) but is not that organisation's official website.`);
  }
  if (/\.gov\.ng$/.test(registrable)) result.cleanChecks.push("It is a Nigerian government (.gov.ng) address.");

  await Promise.all([
    checkSafeBrowsing(url, fetchImpl, options.signal).then((match) => {
      if (match === null) {
        result.unavailableChecks!.push("A public threat-list check could not be completed.");
        return;
      }
      if (match) {
        result.blocklisted = true;
        result.warnings.push(`Google Safe Browsing lists this link as ${match}.`);
      } else {
        result.cleanChecks.push("It is not on Google's list of dangerous websites.");
      }
    }),
    checkDomainAge(registrable, fetchImpl, options.now ?? Date.now, options.signal).then((age) => {
      if (age.kind === "unregistered") result.warnings.push(`The website address ${registrable} is not registered, so the link cannot be real.`);
      if (age.kind === "age") {
        if (age.days < 30 && !result.officialOrganization) result.warnings.push(`The website ${registrable} was registered only ${age.days} day(s) ago. A new domain is a reason for extra care, but age alone does not prove fraud.`);
        // A month or more old is just the site's age: plenty of real shops and portfolios are a few
        // months old. Impersonation and threat lists are what flag a younger copycat.
        else result.cleanChecks.push(age.days < 45 ? `The website was registered ${age.days} day(s) ago.` : `The website has existed for about ${age.days >= 730 ? `${Math.floor(age.days / 365)} years` : `${Math.round(age.days / 30)} months`}.`);
      } else {
        result.unavailableChecks!.push("The domain's registration age could not be confirmed.");
      }
    }),
  ]);
  return result;
}

export function getOfficialOrganization(host: string): string | undefined {
  const normalized = host.toLowerCase().replace(/\.$/, "");
  const registrable = getDomain(normalized, { allowPrivateDomains: true }) ?? normalized;
  return OFFICIAL_BRAND_DOMAINS.find(({ domains }) => domains.some((domain) => domain === registrable))?.organization;
}

/** Returns the threat type on a match, false when clean, null when the check could not run. */
async function checkSafeBrowsing(url: string, fetchImpl: typeof fetch, signal?: AbortSignal): Promise<string | false | null> {
  const key = process.env.GOOGLE_SAFE_BROWSING_API_KEY?.trim();
  if (!key) return null;
  try {
    const response = await fetchImpl(`https://safebrowsing.googleapis.com/v4/threatMatches:find?key=${encodeURIComponent(key)}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        client: { clientId: "isitreal", clientVersion: "1.0" },
        threatInfo: {
          threatTypes: ["MALWARE", "SOCIAL_ENGINEERING", "UNWANTED_SOFTWARE", "POTENTIALLY_HARMFUL_APPLICATION"],
          platformTypes: ["ANY_PLATFORM"],
          threatEntryTypes: ["URL"],
          threatEntries: [{ url }],
        },
      }),
      signal: withTimeout(signal, 8_000),
    });
    if (!response.ok) return null;
    const body = await response.json() as { matches?: Array<{ threatType?: string }> };
    const type = body.matches?.[0]?.threatType;
    if (!type) return false;
    return type === "SOCIAL_ENGINEERING" ? "a phishing (scam) site" : type === "MALWARE" ? "a malware site" : "harmful";
  } catch {
    return null;
  }
}

let rdapServers: { at: number; services: Array<[string[], string[]]> } | null = null;

/** IANA's official list of registry RDAP servers, cached for a day. */
async function rdapServerFor(domain: string, fetchImpl: typeof fetch, signal?: AbortSignal): Promise<string | null> {
  if (!rdapServers || Date.now() - rdapServers.at > 86_400_000) {
    const response = await fetchImpl("https://data.iana.org/rdap/dns.json", { signal: withTimeout(signal, 8_000) });
    if (!response.ok) return null;
    rdapServers = { at: Date.now(), services: ((await response.json()) as { services: Array<[string[], string[]]> }).services };
  }
  const labels = domain.split(".");
  for (let index = 1; index < labels.length; index += 1) {
    const suffix = labels.slice(index).join(".");
    const base = rdapServers.services.find(([suffixes]) => suffixes.includes(suffix))?.[1]?.[0];
    if (base) return base.endsWith("/") ? base : `${base}/`;
  }
  return null;
}

async function checkDomainAge(domain: string, fetchImpl: typeof fetch, now: () => number, signal?: AbortSignal): Promise<{ kind: "age"; days: number } | { kind: "unregistered" } | { kind: "unknown" }> {
  try {
    const server = await rdapServerFor(domain, fetchImpl, signal);
    if (!server) return { kind: "unknown" };
    const response = await fetchImpl(`${server}domain/${encodeURIComponent(domain)}`, {
      headers: { accept: "application/rdap+json" },
      signal: withTimeout(signal, 8_000),
    });
    if (response.status === 404) return { kind: "unregistered" };
    if (!response.ok) return { kind: "unknown" };
    const body = await response.json() as { events?: Array<{ eventAction?: string; eventDate?: string }> };
    const registered = body.events?.find((event) => event.eventAction === "registration")?.eventDate;
    const time = registered ? Date.parse(registered) : NaN;
    if (!Number.isFinite(time)) return { kind: "unknown" };
    return { kind: "age", days: Math.max(0, Math.floor((now() - time) / 86_400_000)) };
  } catch {
    return { kind: "unknown" };
  }
}

function withTimeout(signal: AbortSignal | undefined, ms: number): AbortSignal {
  return signal ? AbortSignal.any([signal, AbortSignal.timeout(ms)]) : AbortSignal.timeout(ms);
}
