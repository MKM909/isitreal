import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter } from "@/components/SiteFooter";
import { ogImage, siteConfig } from "@/lib/site-config";

const description = "Meet Ava and Micah Okoh, the builder of Is It Real? WhatsApp scam checker for Nigeria. Learn what the service does and how to check suspicious messages.";

export const metadata: Metadata = {
  title: "About Ava and Is It Real?",
  description,
  alternates: { canonical: `${siteConfig.url}/about` },
  openGraph: {
    type: "website",
    url: `${siteConfig.url}/about`,
    siteName: siteConfig.brandName,
    locale: "en_NG",
    title: "About Ava and Is It Real?",
    description,
    images: [ogImage],
  },
  twitter: {
    card: "summary_large_image",
    site: siteConfig.author.x,
    creator: siteConfig.author.x,
    title: "About Ava and Is It Real?",
    description,
    images: [{ url: ogImage.url, alt: ogImage.alt, width: ogImage.width, height: ogImage.height, type: ogImage.type }],
  },
};

export default function AboutPage() {
  return (
    <>
      <main className="min-h-[70vh] flex-1 bg-[#f7f7f7] px-4 pb-16 pt-14 sm:px-6 sm:pt-20">
        <article className="mx-auto max-w-3xl">
          <header>
            <span className="hero-live-badge mb-5 sm:mb-6 inline-flex items-center rounded-full px-4 py-2.5 text-[15px] leading-5 font-semibold text-[#2f2d2d]">About Ava</span>
            <h1 className="text-4xl leading-tight tracking-tight text-[#2f2d2d] sm:text-6xl" style={{ fontFamily: "var(--font-lora), Georgia, serif" }}>
              Is It Real? WhatsApp scam checker
            </h1>
            <p className="mt-5 text-lg leading-8 text-neutral-600">
              Is It Real? is an independent project built by <a href={siteConfig.author.url} className="text-[#007b50] underline underline-offset-4">Micah Okoh</a> in Nigeria. Ava helps people examine suspicious WhatsApp messages, links, screenshots, voice notes, and claims, then explains the evidence she found and sensible next steps.
            </p>
          </header>

          <section className="mt-10 space-y-5 text-base leading-7 text-neutral-700">
            <h2 className="text-2xl tracking-tight text-[#2f2d2d] sm:text-3xl" style={{ fontFamily: "var(--font-lora), Georgia, serif" }}>What we are here for</h2>
            <p>Scam messages often mix a believable story with pressure to click, pay, or share private information. Ava gives people a quick second look: she checks the claim and address against available sources, points out warning signs, and says when she cannot verify something.</p>
            <p>Is It Real? is not a government agency, bank, or news publisher. Source names and links are provided so readers can confirm important information directly with the original organisation.</p>
          </section>

          <section className="mt-10 rounded-3xl bg-white p-6 sm:p-8">
            <h2 className="text-2xl tracking-tight text-[#2f2d2d] sm:text-3xl" style={{ fontFamily: "var(--font-lora), Georgia, serif" }}>About the builder</h2>
            <p className="mt-4 text-base leading-7 text-neutral-700">Micah Okoh builds Is It Real? and its WhatsApp assistant, Ava. You can learn more about his work on <a href={siteConfig.author.url} className="text-[#007b50] underline underline-offset-4">micahokoh.cv</a>.</p>
          </section>

          <nav aria-label="Learn more" className="mt-10 flex flex-wrap gap-x-6 gap-y-3 text-sm font-semibold text-[#2f2d2d]">
            <Link href="/how-we-check" className="hover:text-[#00965e]">How Ava checks messages →</Link>
            <Link href="/blogs" className="hover:text-[#00965e]">WhatsApp safety guides →</Link>
            <Link href="/contact" className="hover:text-[#00965e]">Contact →</Link>
          </nav>
        </article>
      </main>
      <SiteFooter />
    </>
  );
}
