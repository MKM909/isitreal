import React from "react";
import Link from "next/link";
import Image from "next/image";
import { siteConfig } from "../lib/site-config";
import HeroPhoneMockup from "../components/HeroPhoneMockup";
import { AvaFeatures } from "../components/AvaFeatures";
import { PlatformDock } from "../components/PlatformDock";
import { Testimonials } from "../components/Testimonials";
import { Faq } from "../components/Faq";
import { FAQS, faqPlainText } from "../lib/faq";
import { seoDescription } from "../lib/site-config";

const homepageJsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebSite",
      "@id": `${siteConfig.url}/#website`,
      url: siteConfig.url,
      name: siteConfig.name,
      description: seoDescription,
      inLanguage: "en-NG",
      publisher: { "@id": `${siteConfig.author.url}/#person` },
    },
    {
      "@type": "WebApplication",
      "@id": `${siteConfig.url}/#app`,
      name: siteConfig.name,
      alternateName: ["Ava", "Ask Ava", "Is It Real"],
      url: siteConfig.url,
      description: seoDescription,
      image: `${siteConfig.url}/og-image.png`,
      applicationCategory: "UtilitiesApplication",
      operatingSystem: "WhatsApp, Web",
      browserRequirements: "Requires WhatsApp or a modern web browser",
      areaServed: { "@type": "Country", name: "Nigeria" },
      featureList: [
        "Fact-checks forwarded WhatsApp messages and claims",
        "Spots phishing and look-alike links",
        "Checks official sites and news outlets from your country",
        "Shows sources and a confidence level for every verdict",
        "Watches family WhatsApp groups for harmful links",
        "Available 24/7",
      ],
      offers: { "@type": "Offer", price: "0", priceCurrency: "NGN" },
      creator: { "@id": `${siteConfig.author.url}/#person` },
      potentialAction: { "@type": "CommunicateAction", target: siteConfig.whatsappUrl, name: "Message Ava on WhatsApp" },
    },
    {
      "@type": "Person",
      "@id": `${siteConfig.author.url}/#person`,
      name: siteConfig.author.name,
      url: siteConfig.author.url,
    },
    {
      "@type": "FAQPage",
      "@id": `${siteConfig.url}/#faq`,
      mainEntity: FAQS.map((item) => ({
        "@type": "Question",
        name: item.q,
        acceptedAnswer: { "@type": "Answer", text: faqPlainText(item.a) },
      })),
    },
  ],
};

function ConversationAvatar({ kind, className = "" }: { kind: "person" | "ava"; className?: string }) {
  const isAva = kind === "ava";

  return (
    <span className={`relative z-10 h-12 w-12 shrink-0 overflow-hidden rounded-full sm:h-14 sm:w-14 ${isAva ? "bg-white ring-1 ring-neutral-200" : "bg-neutral-200"} ${className}`}>
      <Image
        src={isAva ? "/paidup_icon.svg" : "/influencer-card.jpg"}
        alt={isAva ? "Ava" : "Message sender"}
        fill
        sizes="48px"
        className={isAva ? "object-contain p-0.5" : "object-cover object-[50%_30%]"}
      />
    </span>
  );
}

export default function HomePage() {
  return (
    <div className="landing-page-grain flex flex-col flex-1 overflow-x-clip">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(homepageJsonLd).replace(/</g, "\\u003c") }}
      />
      {/* ── Hero Section ── */}
      <section className="hero-grain relative isolate flex flex-col items-center bg-[#f7f7f7] pt-16 pb-0 sm:pt-14">
        {/* Headline block */}
        <div className="relative z-10 mx-auto flex w-full max-w-5xl flex-col items-center px-4 text-center sm:px-6 lg:px-8">
          <span className="hero-live-badge mb-5 sm:mb-6 inline-flex items-center rounded-full px-4 py-2.5 text-[15px] leading-5 font-semibold text-[#2f2d2d]">
            Now live!
          </span>
          <h1
            className="text-[clamp(2.5rem,9vw,2.9rem)] sm:text-6xl lg:text-7xl text-black leading-[1.06] sm:leading-[1.08] tracking-tight font-normal max-w-4xl"
            style={{ fontFamily: "var(--font-lora), Georgia, serif" }}
          >
            Are you sure{" "}
            <span className="relative inline-block text-[#00965e]">
              it’s real?
              {/* Squiggly underline:
                  - Semicircular arches using cubic bezier C commands
                  - Each arch: control points pulled strongly to create true half-circles
                  - 10 half-cycles (5 up, 5 down) ending at zero-crossing → flat end
                  - Positioned to overlap the bottom portion of the text
                  - No zIndex so it's always visible
              */}
              <svg
                className="absolute pointer-events-none overflow-visible"
                style={{ left: "-2%", bottom: "-0.02em", width: "104%", height: "0.32em" }}
                viewBox="0 0 200 12"
                fill="none"
                preserveAspectRatio="none"
                aria-hidden="true"
              >
                {/* 16 half-cycles: each is 12.5 units wide × 10 units tall → ~square arches (more compressed) */}
                <path
                  d="M 0 6 C 3 1,9 1,12.5 6 C 16 11,22 11,25 6 C 28 1,34 1,37.5 6 C 41 11,47 11,50 6 C 53 1,59 1,62.5 6 C 66 11,72 11,75 6 C 78 1,84 1,87.5 6 C 91 11,97 11,100 6 C 103 1,109 1,112.5 6 C 116 11,122 11,125 6 C 128 1,134 1,137.5 6 C 141 11,147 11,150 6 C 153 1,159 1,162.5 6 C 166 11,172 11,175 6 C 178 1,184 1,187.5 6 C 191 11,197 11,200 6"
                  stroke="#00e676"
                  strokeWidth="4.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </span>
            <br />
            Wait, Don't share!
          </h1>

          <p className="mx-auto mt-6 max-w-[280px] sm:max-w-lg text-xs sm:text-base text-black leading-relaxed font-normal">
            Check if messages, images, links, and claims are real. With clear explanation and advice.
          </p>

          {/* CTAs */}
          <div className="mt-8 flex flex-row items-center justify-center gap-2.5 sm:gap-3">
            <Link
              href={siteConfig.whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2 rounded-full bg-black px-5 py-3 sm:px-7 sm:py-3.5 text-xs sm:text-sm font-semibold text-white hover:bg-neutral-800 transition-colors cursor-pointer whitespace-nowrap"
            >
              <svg aria-hidden="true" className="h-4 w-4 shrink-0 fill-current" viewBox="-1.5 -1.5 27 27">
                <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 .16.157 5.335.157 11.892c.001 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z" />
              </svg>
              Message Ava
            </Link>
          </div>
        </div>

        {/* Phone mockup */}
        <HeroPhoneMockup />
      </section>

      {/* ── Problem Statement Section ── */}
      <section className="pt-16 pb-10 sm:pt-20 sm:pb-14 lg:pt-24 lg:pb-16 bg-[#f7f7f7] flex flex-col items-center justify-center px-4 sm:px-6 lg:px-8 text-center">
        <div className="max-w-4xl mx-auto w-full">
          <p
            className="text-3xl sm:text-5xl lg:text-6xl text-black leading-[1.22] sm:leading-[1.25] tracking-tight font-normal"
            style={{ fontFamily: "var(--font-lora), Georgia, serif" }}
          >
            <span className="text-black">Every day, thousands of Nigerians fall for </span>
            <span className="bg-[#00965e] text-white">fake</span>
            <span className="text-black"> WhatsApp messages promising free money and gifts. These scams make life in an already hard country even </span>
            <span className="bg-[#00965e] text-white">harder</span>
            <span className="text-black"> by stealing your data, account info, and </span>
            <span className="bg-[#00965e] text-white">hard earned money.</span>
          </p>
        </div>
      </section>

      {/* ── Meet Ava conversation demo ── */}
      <section className="bg-[#f7f7f7] px-4 py-14 sm:px-6 sm:py-20 lg:px-8 lg:py-24">
        <div className="mx-auto w-full max-w-5xl">
          <header className="mx-auto max-w-3xl text-center">
            <h2
              className="text-4xl leading-[1.08] font-normal tracking-tight text-black sm:text-5xl lg:text-6xl"
              style={{ fontFamily: "var(--font-lora), Georgia, serif" }}
            >
              Meet Ava, your <span className="text-[#00965e]">truthful partner.</span>
            </h2>
            <p className="mx-auto mt-4 max-w-xl text-base leading-relaxed text-slate-600 sm:text-lg">
              Have an issue? Forward it to Ava and she’ll check it out.
            </p>
          </header>

          <div className="mx-auto mt-10 max-w-3xl sm:mt-14">
            <ol aria-label="Example conversation with Ava" className="space-y-4">
              <li aria-label="Message from you" className="flex items-start gap-0 pt-1">
                <ConversationAvatar kind="person" className="-mr-4 sm:-mr-5" />
                <div className="relative max-w-[82%] -rotate-1 rounded-[1.75rem] bg-[#efefef] p-4 pl-8 text-left sm:max-w-[76%] sm:pl-9">
                  <p className="text-sm leading-6 text-neutral-800 sm:text-base">
                    The government is giving ₦50,000 to vulnerable families. Click this link to claim now:
                    <span className="mt-1 block break-all font-medium text-emerald-900">grant-support.example/claim</span>
                  </p>
                </div>
              </li>

              <li aria-label="Ava replies" className="flex items-center justify-end gap-0">
                <div className="relative z-0 max-w-[82%] rotate-1 rounded-[1.75rem] bg-white p-4 pr-8 text-left shadow-[0_2px_10px_rgba(0,0,0,0.04)] sm:max-w-[76%] sm:pr-9">
                  <p className="text-sm leading-6 text-neutral-800 sm:text-base">Let me check that out.</p>
                </div>
                <ConversationAvatar kind="ava" className="-ml-4 sm:-ml-5" />
              </li>

              <li aria-label="Ava is checking the message" className="flex items-center justify-end gap-0">
                <div className="relative z-0 max-w-[82%] -rotate-1 rounded-[1.75rem] bg-white p-4 pr-8 text-left shadow-[0_2px_10px_rgba(0,0,0,0.04)] sm:max-w-[76%] sm:pr-9">
                  <p className="text-sm leading-6 text-neutral-800 sm:text-base">
                    Okay, I’m seeing a warning sign with the link. I’m checking the official programme details too.
                  </p>
                </div>
                <ConversationAvatar kind="ava" className="-ml-4 sm:-ml-5" />
              </li>

              <li aria-label="Message from you" className="flex items-start gap-0 pt-1">
                <ConversationAvatar kind="person" className="-mr-4 sm:-mr-5" />
                <div className="relative max-w-[82%] rotate-1 rounded-[1.75rem] bg-[#efefef] p-4 pl-8 text-left sm:max-w-[76%] sm:pl-9">
                  <p className="text-sm leading-6 text-neutral-800 sm:text-base">Wow, that’s a close call 😅</p>
                </div>
              </li>

              <li aria-label="Ava's final response" className="flex items-start justify-end gap-0 pt-1">
                <div className="relative z-0 w-full min-w-0 max-w-[calc(100%_-_2rem)] rotate-[0.5deg] rounded-[1.75rem] bg-white p-4 pr-8 text-left shadow-[0_2px_10px_rgba(0,0,0,0.04)] sm:max-w-[82%] sm:p-5 sm:pr-9">
                  <p className="text-sm leading-6 text-neutral-700 sm:text-base">
                    The ₦50,000 support is for selected households, but there’s no public claim or registration link. The Ministry says selected people are contacted by approved payment providers. This is a phishing link that could steal your personal and banking data. Don’t open it or share your PIN, OTP, or BVN.
                  </p>
                </div>
                <ConversationAvatar kind="ava" className="-ml-4 sm:-ml-5" />
              </li>
              <li aria-label="Message from you" className="flex items-start gap-0 pt-1">
                <ConversationAvatar kind="person" className="-mr-4 sm:-mr-5" />
                <div className="relative max-w-[82%] -rotate-1 rounded-[1.75rem] bg-[#efefef] p-4 pl-8 text-left sm:max-w-[76%] sm:pl-9">
                  <p className="text-sm leading-6 text-neutral-800 sm:text-base">Thanks so much for this! I would have been scammed 🙏</p>
                </div>
              </li>

              <li aria-label="Ava asks if you clicked the link" className="flex items-center justify-end gap-0">
                <div className="relative z-0 max-w-[82%] -rotate-1 rounded-[1.75rem] bg-white p-4 pr-8 text-left shadow-[0_2px_10px_rgba(0,0,0,0.04)] sm:max-w-[76%] sm:pr-9">
                  <p className="text-sm leading-6 text-neutral-800 sm:text-base">
                    Have you clicked the link already? If so, tell me what happened and I can help you protect your information.
                  </p>
                </div>
                <ConversationAvatar kind="ava" className="-ml-4 sm:-ml-5" />
              </li>

            </ol>
          </div>
        </div>
      </section>

      {/* ── Ava features ── */}
      <AvaFeatures />

      {/* ── Where Ava works ── */}
      <PlatformDock />

      {/* ── Stories ── */}
      <Testimonials />

      {/* ── FAQ ── */}
      <Faq />

      {/* ── Pre-Footer Banner (Mountain Range) ── */}
      <section className="pt-4 sm:pt-8 pb-6 sm:pb-8 bg-[#f7f7f7] px-4 sm:px-6 lg:px-8">
        <div className="max-w-6xl mx-auto w-full">
          <div className="relative w-full rounded-3xl overflow-hidden py-16 sm:py-24 lg:py-28 px-6 sm:px-12 flex flex-col items-center justify-center text-center shadow-sm">
            {/* Background Image */}
            <Image
              src="/longest-mountain-range.webp"
              alt="Mountain range"
              fill
              unoptimized
              className="object-cover object-center"
            />
            {/* Contrast vignette overlay */}
            <div className="absolute inset-0 bg-black/40 backdrop-brightness-95" />

            {/* Content */}
            <div className="relative z-10 flex flex-col items-center max-w-2xl mx-auto text-white">
              <h2
                className="text-3xl sm:text-5xl lg:text-6xl font-normal tracking-tight leading-[1.12]"
                style={{ fontFamily: "var(--font-lora), Georgia, serif" }}
              >
                <svg
                  className="inline-block align-[-0.06em] mr-2 sm:mr-3 h-[0.8em] w-auto fill-current text-white"
                  viewBox="0 0 246 210"
                  aria-hidden="true"
                >
                  <path
                    fill="currentColor"
                    fillRule="evenodd"
                    d="M40.50 206.00C39.74 205.90 38.59 205.64 37.93 205.41C37.27 205.18 36.53 205.00 36.29 205.00C34.16 205.00 25.19 201.48 23.62 200.03C23.21 199.65 21.90 198.68 20.71 197.89C19.29 196.94 18.10 195.89 17.28 194.86C16.58 194.00 15.50 192.86 14.86 192.33C13.77 191.43 11.99 188.74 10.27 185.40C9.91 184.70 9.32 183.68 8.97 183.12C8.62 182.57 8.18 181.69 8.01 181.16C7.84 180.63 7.54 179.90 7.35 179.54C7.16 179.17 7.00 178.62 7.00 178.30C7.00 177.98 6.85 177.42 6.66 177.05C6.23 176.20 5.37 171.89 4.99 168.63C4.44 163.91 5.45 161.23 8.36 159.67L9.38 159.12L67.12 159.12L124.88 159.12L125.88 159.68C128.57 161.18 129.29 162.68 129.75 167.77C129.99 170.41 130.24 171.78 131.02 174.75C131.49 176.55 132.97 180.45 134.03 182.67C134.56 183.80 135.00 184.80 135.00 184.91C135.00 185.12 136.43 186.86 138.69 189.40C143.41 194.71 151.41 195.51 157.24 191.26C158.78 190.13 162.82 185.47 163.14 184.44C163.24 184.13 163.62 183.48 163.99 183.00C164.80 181.94 165.82 179.98 166.25 178.62C166.42 178.07 167.00 176.65 167.53 175.47C168.07 174.28 168.50 173.09 168.50 172.81C168.50 172.54 168.83 171.60 169.23 170.71C169.63 169.83 170.03 168.66 170.13 168.11C170.22 167.57 170.44 166.68 170.62 166.12C170.99 165.00 171.74 161.50 172.51 157.38C172.80 155.86 173.19 154.20 173.39 153.68C173.59 153.16 173.75 152.07 173.75 151.24C173.75 150.42 173.97 148.76 174.23 147.56C175.41 142.23 176.86 124.58 177.13 112.12C177.27 105.81 177.44 101.55 178.00 91.12C178.12 88.79 178.40 86.05 178.61 85.05C178.83 84.04 179.00 82.01 179.00 80.54C179.00 78.91 179.15 77.27 179.39 76.37C179.60 75.55 179.93 73.69 180.13 72.25C180.45 69.82 180.96 66.43 181.85 60.88C182.53 56.60 183.48 51.87 183.86 50.78C184.08 50.18 184.25 49.22 184.26 48.66C184.26 48.09 184.47 47.17 184.72 46.61C184.98 46.05 185.38 44.75 185.62 43.73C185.86 42.71 186.27 41.19 186.53 40.36C186.79 39.52 187.00 38.68 187.00 38.48C186.99 38.12 187.80 35.36 188.37 33.75C189.30 31.15 189.87 29.71 190.52 28.23C190.92 27.33 191.25 26.46 191.25 26.31C191.25 25.80 194.85 18.66 195.51 17.87C195.72 17.62 195.74 17.39 195.59 17.24C195.43 17.08 177.03 17.02 143.86 17.06C86.68 17.14 92.54 16.97 88.07 18.67C83.06 20.57 76.91 26.77 73.60 33.25C73.22 34.01 72.69 34.91 72.44 35.26C72.19 35.61 71.25 37.96 70.35 40.49C69.46 43.01 68.56 45.39 68.36 45.77C68.16 46.16 68.00 46.83 68.00 47.27C68.00 47.71 67.78 48.53 67.52 49.10C66.84 50.54 66.32 52.35 66.00 54.36C65.85 55.31 65.68 56.17 65.61 56.27C65.47 56.50 64.35 63.22 64.00 66.00C63.85 67.17 63.51 69.28 63.24 70.70C62.96 72.19 62.75 74.35 62.75 75.83C62.75 77.23 62.58 79.78 62.37 81.50C61.99 84.62 61.49 98.14 61.01 117.75C60.87 123.46 60.64 129.08 60.51 130.25C60.37 131.42 60.16 134.01 60.03 136.00C59.78 139.89 59.27 143.69 58.49 147.50C57.42 152.69 57.06 153.41 55.66 153.14C55.26 153.06 52.83 153.00 50.25 153.00C46.64 153.00 45.52 152.93 45.43 152.68C45.28 152.30 46.04 149.10 46.47 148.30C46.64 148.00 46.83 146.99 46.90 146.06C46.97 145.13 47.19 143.76 47.38 143.00C48.36 139.25 49.12 128.04 49.50 111.88C50.13 84.64 50.72 72.33 51.52 69.74C51.67 69.26 51.88 67.51 51.99 65.85C52.10 64.19 52.32 62.58 52.48 62.28C52.65 61.98 52.94 60.75 53.14 59.55C54.07 53.88 55.92 45.63 56.73 43.50C57.01 42.74 57.25 41.90 57.25 41.62C57.25 41.34 57.46 40.73 57.71 40.25C57.97 39.77 58.37 38.76 58.60 38.00C58.84 37.24 59.24 36.12 59.50 35.50C59.76 34.88 60.27 33.59 60.64 32.62C61.01 31.66 61.51 30.59 61.75 30.25C62.29 29.49 63.05 28.15 64.17 26.03C65.20 24.09 68.51 19.23 68.91 19.08C69.07 19.02 69.96 18.07 70.88 16.98C71.93 15.73 73.54 14.26 75.22 13.01C76.68 11.92 78.18 10.80 78.54 10.51C80.75 8.80 85.38 6.94 89.45 6.13C90.51 5.92 91.99 5.55 92.75 5.31C94.04 4.90 97.80 4.88 156.00 4.88L217.88 4.88L219.62 5.45C220.59 5.76 221.94 6.20 222.62 6.41C223.31 6.63 224.89 7.30 226.13 7.90C229.08 9.33 233.25 13.36 234.95 16.43C235.55 17.50 236.24 18.60 236.49 18.88C236.74 19.15 237.02 19.66 237.12 20.00C237.21 20.34 237.61 21.25 238.01 22.02C239.10 24.12 240.26 28.08 240.90 31.88C242.88 43.66 242.71 47.27 240.05 50.06C238.25 51.94 238.97 51.88 219.62 51.88L202.38 51.88L202.39 50.88C202.40 50.32 202.65 48.81 202.95 47.50C203.24 46.19 203.65 44.37 203.86 43.44C204.07 42.51 204.52 41.08 204.87 40.26C205.22 39.44 205.50 38.48 205.50 38.12C205.50 37.77 205.77 36.95 206.09 36.30C206.42 35.66 207.00 34.22 207.38 33.12C208.09 31.10 209.76 27.69 210.38 26.99C210.57 26.79 210.81 26.37 210.92 26.08C211.25 25.21 213.86 22.40 215.47 21.19C216.65 20.30 217.36 19.98 218.97 19.62C221.76 18.98 221.70 18.50 218.69 17.50C214.35 16.05 209.80 17.70 207.11 21.72C206.78 22.22 205.94 23.41 205.25 24.37C204.56 25.34 204.00 26.23 204.00 26.35C204.00 26.57 202.96 28.96 202.50 29.80C202.37 30.03 202.03 30.92 201.74 31.78C201.45 32.64 200.94 33.85 200.61 34.48C200.27 35.11 200.00 35.82 200.00 36.07C200.00 36.32 199.84 36.77 199.65 37.07C199.08 37.98 198.23 41.21 196.25 49.99C195.95 51.29 195.55 52.66 195.36 53.04C195.16 53.42 195.00 54.27 195.00 54.93C195.00 55.59 194.78 56.80 194.51 57.62C193.52 60.65 191.86 71.02 190.99 79.62C190.84 81.14 190.50 84.00 190.23 85.99C189.97 87.99 189.75 91.06 189.75 92.86C189.75 94.66 189.58 98.60 189.38 101.62C189.19 104.65 188.90 110.61 188.76 114.88C188.61 119.14 188.44 122.91 188.37 123.25C188.31 123.59 188.14 126.24 187.99 129.12C187.84 132.01 187.56 135.61 187.36 137.11C187.16 138.61 187.00 140.47 187.00 141.23C187.00 142.00 186.83 143.65 186.63 144.89C186.43 146.14 186.14 148.28 186.00 149.64C185.74 152.04 184.88 156.59 184.59 157.05C184.52 157.17 184.37 158.08 184.26 159.07C184.15 160.06 183.83 161.75 183.54 162.81C183.25 163.88 182.84 165.63 182.63 166.69C181.76 170.97 180.25 176.09 179.47 177.40C179.21 177.83 179.00 178.52 179.00 178.93C179.00 179.35 178.79 179.95 178.54 180.28C178.08 180.88 176.25 184.98 176.25 185.42C176.25 185.55 175.84 186.32 175.34 187.14C174.84 187.96 174.14 189.15 173.78 189.79C172.71 191.69 170.22 195.00 168.75 196.49C163.63 201.65 161.71 202.87 155.38 204.91L151.62 206.12L96.75 206.16C66.57 206.17 41.26 206.11 40.50 206.00Z"
                  />
                </svg>
                Unsure about a message? Ask Ava.
              </h2>
              <p
                className="mt-3 text-sm sm:text-base text-white/85 font-normal max-w-lg leading-relaxed"
                style={{ fontFamily: "var(--font-inter), sans-serif" }}
              >
                Forward a message, image, or link for a source-backed check and clear next steps.
              </p>
              <div className="mt-7">
                <Link
                  href={siteConfig.whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center rounded-full bg-white px-7 py-3 text-sm font-semibold text-black hover:bg-neutral-100 transition-colors shadow-sm cursor-pointer"
                  style={{ fontFamily: "var(--font-inter), sans-serif" }}
                >
                  Message Ava
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── Closing Line ── */}
      <section className="bg-[#f7f7f7] px-4 sm:px-6 lg:px-8 pt-14 sm:pt-20 pb-16 sm:pb-24">
        <p
          className="mx-auto max-w-4xl text-center text-3xl sm:text-4xl lg:text-5xl leading-[1.2] tracking-tight text-black text-balance"
          style={{ fontFamily: "var(--font-lora), Georgia, serif" }}
        >
          Now your mom won&apos;t have to send you another{" "}
          <span className="relative inline-block text-[#00965e]">
            fake ₦50,000 link
            <svg
              className="absolute pointer-events-none overflow-visible"
              style={{ left: "-2%", bottom: "-0.12em", width: "104%", height: "0.28em" }}
              viewBox="0 0 200 12"
              fill="none"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <path
                d="M 0 6 C 3 1,9 1,12.5 6 C 16 11,22 11,25 6 C 28 1,34 1,37.5 6 C 41 11,47 11,50 6 C 53 1,59 1,62.5 6 C 66 11,72 11,75 6 C 78 1,84 1,87.5 6 C 91 11,97 11,100 6 C 103 1,109 1,112.5 6 C 116 11,122 11,125 6 C 128 1,134 1,137.5 6 C 141 11,147 11,150 6 C 153 1,159 1,162.5 6 C 166 11,172 11,175 6 C 178 1,184 1,187.5 6 C 191 11,197 11,200 6"
                stroke="#00e676"
                strokeWidth="4.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </span>{" "}
          that the FG is &ldquo;sharing&rdquo;{" "}
          <span role="img" aria-label="crying face">😭</span>
        </p>
      </section>

      {/* ── Footer ── */}
      <footer className="mt-auto bg-[#f7f7f7] pt-0 pb-10 text-xs text-neutral-500">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="border-t border-neutral-200 pt-6 text-center">
            <p className="mx-auto max-w-3xl leading-relaxed">
              Is It Real? helps you assess messages, images, links, and claims. Verify important details with official sources.
            </p>
            <p className="mt-3">© 2026 Is It Real? All rights reserved.</p>
            <p className="mt-2 flex items-center justify-center gap-3">
              <span>
                Built by{" "}
                <a href={siteConfig.author.url} className="underline-offset-2 hover:text-neutral-700 hover:underline">
                  {siteConfig.author.name}
                </a>
              </span>
              <span aria-hidden>·</span>
              <a href="/llms.txt" title="Machine-readable product index for AI agents" className="underline-offset-2 hover:text-neutral-700 hover:underline">
                llms.txt
              </a>
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}
