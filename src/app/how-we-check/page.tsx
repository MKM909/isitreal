import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter } from "@/components/SiteFooter";
import { ogImage, siteConfig } from "@/lib/site-config";

const title = "How Ava Checks WhatsApp Messages and Scam Links";
const description = "See how Is It Real? WhatsApp scam checker reviews claims, links, and sources, what Ava's confidence levels mean, and how to report a correction.";

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: `${siteConfig.url}/how-we-check` },
  openGraph: { type: "article", url: `${siteConfig.url}/how-we-check`, siteName: siteConfig.brandName, locale: "en_NG", title, description, images: [ogImage] },
  twitter: {
    card: "summary_large_image",
    site: siteConfig.author.x,
    creator: siteConfig.author.x,
    title,
    description,
    images: [{ url: ogImage.url, alt: ogImage.alt, width: ogImage.width, height: ogImage.height, type: ogImage.type }],
  },
};

const sections = [
  {
    heading: "We separate the claim from the link",
    body: "A forwarded message can contain several claims and a web address. Ava considers them separately: whether the claim is supported, contradicted, mixed, or still unverified, and whether the submitted address has known or visible risk indicators. A link check cannot prove that every claim on a page is true.",
  },
  {
    heading: "We look for primary sources first",
    body: "For a grant, bank, or public-service claim, Ava looks for an announcement from the responsible organisation. She may also compare relevant reporting and other sources. A search excerpt is weaker evidence than opening and checking the source page. If no matching official announcement is found, Ava says it could not be verified; absence alone is not proof that a claim is false.",
  },
  {
    heading: "We explain confidence and limits",
    body: "Confidence describes how strongly the checked evidence supports Ava's assessment; it is not a guarantee. A finding with no valid cited sources is capped at low confidence. Evidence from one source domain is capped at medium. Conflicting findings are capped at medium. High confidence requires a strong assessment score as well as cited evidence across multiple domains, including fetched official source material. Freshness and source-access limits can still affect a check.",
  },
  {
    heading: "Images and voice notes have limits",
    body: "Ava can read visible text in screenshots and images and transcribe voice notes for a claim check. This does not establish who created an image, whether it was edited, or whether a speaker is who they claim to be. Important names, dates, amounts, and claims should be confirmed against their original source.",
  },
  {
    heading: "Corrections and updates",
    body: "If a guide contains an error, a source has changed, or you can point us to better evidence, contact Micah Okoh. Include the guide URL, the sentence in question, and a reliable source that supports the correction. We review changes and update article dates when we make a substantive correction.",
  },
];

export default function HowWeCheckPage() {
  return (
    <>
      <main className="min-h-[70vh] flex-1 bg-[#f7f7f7] px-4 pb-16 pt-14 sm:px-6 sm:pt-20">
        <article className="mx-auto max-w-3xl">
          <header>
            <span className="hero-live-badge mb-5 sm:mb-6 inline-flex items-center rounded-full px-4 py-2.5 text-[15px] leading-5 font-semibold text-[#2f2d2d]">Our method</span>
            <h1 className="text-4xl leading-tight tracking-tight text-[#2f2d2d] sm:text-6xl" style={{ fontFamily: "var(--font-lora), Georgia, serif" }}>{title}</h1>
            <p className="mt-5 text-lg leading-8 text-neutral-600">A practical guide to the evidence behind Is It Real? WhatsApp scam checker and Ava&apos;s answers.</p>
          </header>
          <div className="mt-10 space-y-9">
            {sections.map((section) => (
              <section key={section.heading}>
                <h2 className="text-2xl leading-tight tracking-tight text-[#2f2d2d] sm:text-3xl" style={{ fontFamily: "var(--font-lora), Georgia, serif" }}>{section.heading}</h2>
                <p className="mt-3 text-base leading-7 text-neutral-700">{section.body}</p>
              </section>
            ))}
          </div>
          <p className="mt-10 text-sm leading-6 text-neutral-500">Ava can be wrong. For decisions involving money, health, or public services, check directly with the responsible organisation. Read our <Link href="/privacy" className="text-[#007b50] underline underline-offset-4">privacy policy</Link> or <Link href="/contact" className="text-[#007b50] underline underline-offset-4">send a correction</Link>.</p>
        </article>
      </main>
      <SiteFooter />
    </>
  );
}
