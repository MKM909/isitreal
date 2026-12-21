import type { Metadata } from "next";
import { SiteFooter } from "@/components/SiteFooter";
import { ogImage, siteConfig } from "@/lib/site-config";

const title = "Contact Ava and Is It Real?";
const description = "Contact Micah Okoh about Ava, Is It Real? WhatsApp scam checker, a guide correction, privacy question, or partnership in Nigeria.";
const email = "okohmicah00@gmail.com";

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: `${siteConfig.url}/contact` },
  openGraph: { type: "website", url: `${siteConfig.url}/contact`, siteName: siteConfig.brandName, locale: "en_NG", title, description, images: [ogImage] },
  twitter: {
    card: "summary_large_image",
    site: siteConfig.author.x,
    creator: siteConfig.author.x,
    title,
    description,
    images: [{ url: ogImage.url, alt: ogImage.alt, width: ogImage.width, height: ogImage.height, type: ogImage.type }],
  },
};

export default function ContactPage() {
  return (
    <>
      <main className="min-h-[70vh] flex-1 bg-[#f7f7f7] px-4 pb-16 pt-14 sm:px-6 sm:pt-20">
        <section className="mx-auto max-w-3xl">
          <span className="hero-live-badge mb-5 sm:mb-6 inline-flex items-center rounded-full px-4 py-2.5 text-[15px] leading-5 font-semibold text-[#2f2d2d]">Get in touch</span>
          <h1 className="text-4xl leading-tight tracking-tight text-[#2f2d2d] sm:text-6xl" style={{ fontFamily: "var(--font-lora), Georgia, serif" }}>{title}</h1>
          <p className="mt-5 text-lg leading-8 text-neutral-600">Questions about Ava or Is It Real? WhatsApp scam checker? Send a guide correction, a privacy request, or a partnership enquiry to Micah Okoh.</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <a href={`mailto:${email}`} className="inline-flex rounded-full bg-[#2f2d2d] px-6 py-3 text-sm font-semibold text-white hover:bg-black">Email Micah</a>
            <a href={siteConfig.whatsappUrl} target="_blank" rel="noopener noreferrer" className="inline-flex rounded-full border border-[#2f2d2d] px-6 py-3 text-sm font-semibold text-[#2f2d2d] hover:bg-white">Message Ava</a>
          </div>
          <p className="mt-6 text-sm text-neutral-500">For corrections, include the page URL, the detail to review, and a reliable source. For personal data requests, see the <a href="/privacy" className="text-[#007b50] underline underline-offset-4">privacy policy</a>.</p>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
