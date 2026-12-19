import type { ReactNode } from "react";
import Image from "next/image";
import { Check, Link2, ShieldAlert } from "lucide-react";

const serif = { fontFamily: "var(--font-lora), Georgia, serif" };
const sans = { fontFamily: "var(--font-inter), sans-serif" };

/* Same green wavy underline as the hero's "it's real?", with more waves so a longer phrase keeps the same rhythm. */
function squigglePath(halfCycles: number) {
  let d = "M 0 6";
  for (let i = 0; i < halfCycles; i++) {
    const x = i * 12.5;
    const y = i % 2 === 0 ? 1 : 11;
    d += ` C ${x + 3} ${y},${x + 9} ${y},${x + 12.5} 6`;
  }
  return d;
}

function Squiggle({ children, halfCycles }: { children: ReactNode; halfCycles: number }) {
  return (
    <span className="relative inline-block text-[#00965e]">
      {children}
      <svg
        className="pointer-events-none absolute overflow-visible"
        style={{ left: "-1%", bottom: "-0.02em", width: "102%", height: "0.32em" }}
        viewBox={`0 0 ${halfCycles * 12.5} 12`}
        fill="none"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <path d={squigglePath(halfCycles)} stroke="#00e676" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </span>
  );
}

/* ── Mini UI tiles ── */

function PhishingTile() {
  return (
    <div className="w-full space-y-2.5 text-left">
      <p className="text-[11px] font-medium text-neutral-500">Link you sent</p>
      <div className="flex items-center gap-1.5 rounded-lg bg-neutral-50 px-2.5 py-2 ring-1 ring-neutral-200">
        <Link2 size={13} className="shrink-0 text-neutral-400" aria-hidden />
        <span className="truncate text-[11px] text-neutral-500 line-through decoration-red-400/70">fg-50k-grant.ng/claim</span>
      </div>
      <div className="flex items-center justify-center gap-1.5 rounded-full bg-red-50 px-3 py-1.5 text-[11px] font-semibold text-red-700 ring-1 ring-red-100">
        <ShieldAlert size={13} aria-hidden />
        Phishing link
      </div>
    </div>
  );
}

const SOURCES = [
  { name: "EFCC", logo: "/sources/efcc.png" },
  { name: "CBN", logo: "/sources/cbn.png" },
  { name: "Punch", logo: "/sources/punch.png" },
];

function SourcesTile() {
  return (
    <ul className="w-full space-y-2.5">
      {SOURCES.map((source) => (
        <li key={source.name} className="flex items-center gap-3 rounded-2xl bg-white px-3 py-2.5 shadow-[0_1px_3px_rgba(15,23,42,0.06)] ring-1 ring-black/[0.03]">
          <Image src={source.logo} alt="" width={28} height={28} className="h-7 w-7 shrink-0 rounded-full object-cover ring-1 ring-black/5" />
          <span className="flex-1 text-left text-[13px] font-semibold text-neutral-800">{source.name}</span>
          <span className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-500 text-white">
            <Check size={12} strokeWidth={3.5} aria-hidden />
          </span>
        </li>
      ))}
    </ul>
  );
}

function AlwaysOnTile() {
  return (
    <div className="flex flex-col items-center">
      <span className="flex items-center gap-1.5 text-[12px] font-semibold text-neutral-700">
        <span className="relative flex h-2 w-2">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
          <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
        </span>
        Online
      </span>
      <span className="mt-1.5 text-[38px] leading-none tracking-tight text-neutral-900" style={sans}>3:12<span className="ml-1 text-base font-medium text-neutral-500">AM</span></span>
      <span className="mt-3 flex items-center gap-1 rounded-full bg-neutral-100 px-3 py-1 text-[11px] font-medium text-neutral-700">
        <Check size={11} strokeWidth={3} aria-hidden />
        Ava replied
      </span>
    </div>
  );
}

/* ── Section ── */

type Feature = { title: string; lines: [string, string]; tile: ReactNode; bare?: boolean };

const FEATURES: Feature[] = [
  { title: "Spots phishing", lines: ["Catches fake links and look-alike", "sites before you tap them."], tile: <PhishingTile /> },
  { title: "Checks the right sources", lines: ["Official sites and news outlets", "from your country."], tile: <SourcesTile />, bare: true },
  { title: "Always on", lines: ["Awake 24/7, even when", "the scam lands at 3 AM."], tile: <AlwaysOnTile /> },
];

export function AvaFeatures() {
  return (
    <section className="bg-[#f7f7f7] px-4 pb-14 pt-6 sm:px-6 sm:pb-20 lg:px-8">
      <div className="mx-auto max-w-6xl text-center">
        <h2 className="text-4xl leading-[1.1] tracking-tight text-black sm:text-5xl lg:text-6xl" style={serif}>
          Ava, a <Squiggle halfCycles={30}>reliable partner</Squiggle>
          <br className="hidden sm:block" /> who checks the right places.
        </h2>
        <p className="mx-auto mt-5 max-w-md text-base leading-relaxed text-neutral-600" style={sans}>
          Ava checks the sites you send over, even images.
          <br />
          Just forward it on WhatsApp.
        </p>

        <div className="mt-12 grid gap-4 sm:mt-16 md:grid-cols-3 md:gap-5">
          {FEATURES.map((feature) => (
            <article key={feature.title} className="flex flex-col items-center rounded-3xl bg-gradient-to-b from-[#eaedf2] to-[#f2f3f6] px-6 pb-10 pt-10">
              <div className={`flex h-[160px] w-[216px] items-center justify-center ${feature.bare ? "" : "rounded-2xl bg-white p-4 shadow-[0_1px_2px_rgba(0,0,0,0.04)]"}`} aria-hidden>
                {feature.tile}
              </div>
              <h3 className="mt-9 text-2xl text-black" style={serif}>{feature.title}</h3>
              <p className="mt-3 text-[15px] leading-relaxed text-neutral-600" style={sans}>
                {feature.lines[0]}
                <br />
                {feature.lines[1]}
              </p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
