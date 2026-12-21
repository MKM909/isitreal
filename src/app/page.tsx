import React from "react";
import Link from "next/link";
import Image from "next/image";
import { absoluteSiteUrl, ogImage, seoDescription, siteConfig, sitePath } from "../lib/site-config";
import HeroPhoneMockup from "../components/HeroPhoneMockup";
import { AvaFeatures } from "../components/AvaFeatures";
import { AvaMoreFeatures } from "../components/AvaMoreFeatures";
import { PlatformDock } from "../components/PlatformDock";
import { Testimonials } from "../components/Testimonials";
import { Faq } from "../components/Faq";
import { AskAvaBanner } from "../components/AskAvaBanner";
import { SiteFooter } from "../components/SiteFooter";
import { SquiggleUnderline } from "../components/SquiggleUnderline";

const homepageJsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebSite",
      "@id": `${siteConfig.url}/#site`,
      url: siteConfig.url,
      name: siteConfig.brandName,
      description: seoDescription,
      inLanguage: "en-NG",
      publisher: { "@id": `${siteConfig.url}/#org` },
      alternateName: ["isitreal.cv", "Ask Ava"],
    },
    {
      "@type": "Organization",
      "@id": `${siteConfig.url}/#org`,
      name: siteConfig.brandName,
      url: siteConfig.url,
      logo: `${siteConfig.url}/paidup_icon.svg`,
      founder: { "@id": `${siteConfig.author.url}/#person` },
    },
    {
      "@type": "WebApplication",
      "@id": `${siteConfig.url}/#app`,
      name: siteConfig.brandName,
      alternateName: ["Ava", "Ask Ava", "isitreal.cv"],
      url: siteConfig.url,
      description: seoDescription,
      image: ogImage.url,
      applicationCategory: "SecurityApplication",
      operatingSystem: "WhatsApp, Web",
      browserRequirements: "Requires WhatsApp or a modern web browser",
      areaServed: { "@type": "Country", name: "Nigeria" },
      featureList: [
        "Checks WhatsApp messages, claims, grants, bank alerts, job offers, and health claims against available evidence",
        "Inspects suspicious URLs for phishing indicators and deceptive look-alike domains",
        "Reads and checks WhatsApp images and screenshots; transcribes voice notes for claim checks",
        "Shows evidence, sources where available, uncertainty, and practical next steps",
        "Answers everyday questions and researches current information, including official customer-service numbers",
        "Monitors links in WhatsApp groups after an admin enables group protection",
        "Publishes scam alerts or safety tips to Ava's WhatsApp Status",
        "Reads PDF and DOCX files, answers document questions, and summarizes or explains documents",
        "Saves, finds, renames, and deletes files a person asks Ava to keep",
        "Sets, lists, and cancels one-time and recurring reminders; schedules caring follow-up check-ins",
        "Remembers useful non-sensitive details and respects requests to forget them",
        "Drafts WhatsApp messages to contacts and waits for the user's approval before sending",
        "Provides a private portal for screenshot checks, case history, preferences, and trusted-contact alerts",
        "Chats naturally, writes drafts, reacts with emoji, and uses reviewed stickers in light conversation",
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
  ],
};

function ConversationAvatar({ kind, className = "" }: { kind: "person" | "ava"; className?: string }) {
  const isAva = kind === "ava";

  return (
    <span className={`relative z-10 h-12 w-12 shrink-0 overflow-hidden rounded-full sm:h-14 sm:w-14 ${isAva ? "bg-white ring-1 ring-neutral-200" : "bg-neutral-200"} ${className}`}>
      <Image
        src={sitePath(isAva ? "/paidup_icon.svg" : "/influencer-card.jpg")}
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
      <section id="home" aria-labelledby="home-heading" className="hero-grain relative isolate flex flex-col items-center bg-[#f7f7f7] pt-16 pb-0 sm:pt-14">
        {/* Headline block */}
        <div className="relative z-10 mx-auto flex w-full max-w-5xl flex-col items-center px-4 text-center sm:px-6 lg:px-8">
          <span className="hero-live-badge mb-5 sm:mb-6 inline-flex items-center rounded-full px-4 py-2.5 text-[15px] leading-5 font-semibold text-[#2f2d2d]">
            Now live!
          </span>
          <h1
            id="home-heading"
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
      <section id="common-whatsapp-scams" aria-labelledby="common-scams-heading" className="pt-16 pb-10 sm:pt-20 sm:pb-14 lg:pt-24 lg:pb-16 bg-[#f7f7f7] flex flex-col items-center justify-center px-4 sm:px-6 lg:px-8 text-center">
        <div className="max-w-4xl mx-auto w-full">
          <h2
            id="common-scams-heading"
            className="text-3xl sm:text-5xl lg:text-6xl text-black leading-[1.22] sm:leading-[1.25] tracking-tight font-normal"
            style={{ fontFamily: "var(--font-lora), Georgia, serif" }}
          >
            <span className="text-black">Every day, thousands of Nigerians fall for </span>
            <SquiggleUnderline halfCycles={7}>fake</SquiggleUnderline>
            <span className="text-black"> WhatsApp messages promising free money and gifts. These scams make life in an already hard country even </span>
            <SquiggleUnderline halfCycles={10}>harder</SquiggleUnderline>
            <span className="text-black"> by stealing your data, account info, and </span>
            <SquiggleUnderline halfCycles={30}>hard earned money.</SquiggleUnderline>
          </h2>
        </div>
      </section>

      {/* ── Meet Ava conversation demo ── */}
      <section id="how-ava-checks-messages" aria-labelledby="meet-ava-heading" className="bg-[#f7f7f7] px-4 py-14 sm:px-6 sm:py-20 lg:px-8 lg:py-24">
        <div className="mx-auto w-full max-w-5xl">
          <header className="mx-auto max-w-3xl text-center">
            <h2
              id="meet-ava-heading"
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

      {/* ── More of what Ava does ── */}
      <AvaMoreFeatures />

      {/* ── Where Ava works ── */}
      <PlatformDock />

      {/* ── Stories ── */}
      <Testimonials />

      {/* ── FAQ ── */}
      <Faq />

      {/* ── Ask Ava banner ── */}
      <AskAvaBanner />

      {/* ── Closing Line ── */}
      <section id="closing-message" aria-labelledby="closing-message-heading" className="bg-[#f7f7f7] px-4 sm:px-6 lg:px-8 pt-14 sm:pt-20 pb-16 sm:pb-24">
        <h2
          id="closing-message-heading"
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
        </h2>
      </section>

      <SiteFooter />
    </div>
  );
}
