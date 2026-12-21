import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter } from "@/components/SiteFooter";
import { PRIVACY_SECTIONS, PRIVACY_SUMMARY, PRIVACY_UPDATED, PRIVACY_UPDATED_ISO } from "@/lib/privacy";
import { ogImage, siteConfig } from "@/lib/site-config";

const authorLink = "text-[#00965e] underline underline-offset-2 hover:text-[#007a4c]";

/** Turns the builder's name into a link to the portfolio wherever it appears. */
function withAuthorLink(text: string) {
  const name = siteConfig.author.name;
  return text.split(name).flatMap((part, i) =>
    i === 0 ? [part] : [<a key={i} href={siteConfig.author.url} className={authorLink}>{name}</a>, part],
  );
}

const serif = { fontFamily: "var(--font-lora), Georgia, serif" };
const sans = { fontFamily: "var(--font-inter), sans-serif" };

const description =
  "How Is It Real? and Ava handle what you send: what we collect, why, which providers process it, how long we keep it, and how to delete it.";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description,
  alternates: { canonical: `${siteConfig.url}/privacy` },
  openGraph: {
    type: "website",
    siteName: siteConfig.brandName,
    title: `Privacy Policy | ${siteConfig.name}`,
    description,
    url: `${siteConfig.url}/privacy`,
    images: [ogImage],
  },
  twitter: {
    card: "summary_large_image",
    site: siteConfig.author.x,
    creator: siteConfig.author.x,
    title: `Privacy Policy | ${siteConfig.name}`,
    description,
    images: [{ url: ogImage.url, alt: ogImage.alt, width: ogImage.width, height: ogImage.height, type: ogImage.type }],
  },
};

const jsonLd = {
  "@context": "https://schema.org",
  "@type": "WebPage",
  "@id": `${siteConfig.url}/privacy#webpage`,
  url: `${siteConfig.url}/privacy`,
  name: `Privacy Policy | ${siteConfig.name}`,
  description,
  dateModified: PRIVACY_UPDATED_ISO,
  isPartOf: { "@id": `${siteConfig.url}/#site` },
  inLanguage: "en-NG",
};

export default function PrivacyPage() {
  return (
    <div className="flex flex-1 flex-col bg-[#f7f7f7]">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <article className="mx-auto w-full max-w-[680px] px-5 pb-20 pt-14 sm:pt-20" style={sans}>
        <p className="text-sm text-neutral-500">Last updated {PRIVACY_UPDATED}</p>
        <h1 className="mt-3 text-4xl leading-[1.1] tracking-tight text-[#232222] sm:text-5xl" style={serif}>
          Privacy policy
        </h1>
        <p className="mt-6 rounded-2xl bg-white p-5 text-[16px] leading-[1.6] text-[#393737]">{PRIVACY_SUMMARY}</p>

        <nav aria-label="On this page" className="mt-10">
          <p className="text-xs font-medium uppercase tracking-wider text-neutral-500">On this page</p>
          <ol className="mt-3 grid gap-x-6 gap-y-1.5 text-[15px] sm:grid-cols-2">
            {PRIVACY_SECTIONS.map((s) => (
              <li key={s.id}>
                <a href={`#${s.id}`} className="text-[#393737] underline-offset-2 hover:underline">{s.title}</a>
              </li>
            ))}
            <li><a href="#contact" className="text-[#393737] underline-offset-2 hover:underline">Contact</a></li>
          </ol>
        </nav>

        {PRIVACY_SECTIONS.map((section) => (
          <section key={section.id} id={section.id} className="mt-12 scroll-mt-24">
            <h2 className="text-2xl tracking-tight text-[#232222] sm:text-[28px]" style={serif}>{section.title}</h2>
            {section.items && (
              <ul className="mt-4 list-disc space-y-2.5 pl-5 text-[16px] leading-[1.65] text-[#4a4848] marker:text-neutral-400">
                {section.items.map((item) => <li key={item}>{withAuthorLink(item)}</li>)}
              </ul>
            )}
            {section.paragraphs?.map((p) => (
              <p key={p} className="mt-4 text-[16px] leading-[1.65] text-[#4a4848]">{withAuthorLink(p)}</p>
            ))}
          </section>
        ))}

        <section id="contact" className="mt-12 scroll-mt-24">
          <h2 className="text-2xl tracking-tight text-[#232222] sm:text-[28px]" style={serif}>Contact</h2>
          <p className="mt-4 text-[16px] leading-[1.65] text-[#4a4848]">
            To delete your WhatsApp data yourself, send <code className="rounded bg-white px-1 py-0.5 text-[14px]">!forget</code> to Ava.
            For anything else, such as a copy of your data, a correction or closing your portal account, contact{" "}
            <a href={siteConfig.author.url} className={authorLink}>Micah Okoh</a> through{" "}
            <a href={siteConfig.author.url} className={authorLink}>micahokoh.cv</a>.
          </p>
        </section>

        <p className="mt-14 text-sm"><Link href="/" className="text-neutral-500 hover:text-black">← Back to home</Link></p>
      </article>
      <SiteFooter />
    </div>
  );
}
