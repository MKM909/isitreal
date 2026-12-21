import Image from "next/image";
import type { ReactNode } from "react";
import { siteConfig, sitePath } from "@/lib/site-config";

const serif = { fontFamily: "var(--font-lora), Georgia, serif" };
const sans = { fontFamily: "var(--font-inter), sans-serif" };

/** Android phone frame, same family as the hero phones. The card crops its bottom. */
function Phone({ children }: { children: ReactNode }) {
  return (
    <div className="relative mx-auto h-[586px] w-[275px] transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:-translate-y-2 sm:h-[626px] sm:w-[291px]">
      <div className="absolute -right-1 top-28 h-[69px] w-1 rounded-r-sm bg-[#3a3a3c]" />
      <div className="absolute -right-1 top-[200px] h-10 w-1 rounded-r-sm bg-[#3a3a3c]" />
      <div className="relative h-full w-full rounded-[2rem] bg-[#18181b] p-2 shadow-[0_32px_67px_rgba(30,41,59,0.18)]">
        <div className="phone-screen-grain relative h-full w-full overflow-hidden rounded-[1.1rem]">
          <div className="h-3/4 w-3/4 origin-top-left scale-[1.3333]">{children}</div>
          <div className="absolute left-1/2 top-2 z-20 size-[13px] -translate-x-1/2 rounded-full bg-[#0b0b0c] ring-1 ring-white/10" />
        </div>
      </div>
    </div>
  );
}

function AvaAvatar({ size = 26 }: { size?: number }) {
  return (
    <span className="relative shrink-0 overflow-hidden rounded-full bg-white ring-1 ring-black/5" style={{ width: size, height: size }}>
      <Image src={sitePath("/paidup_icon.svg")} alt="" fill sizes={`${size}px`} className="object-contain p-[2px]" />
    </span>
  );
}

/**
 * Ava's WhatsApp Status, drawn like the real card the bot renders
 * (src/whatsapp/status-card.tsx): red alert theme, yellow label, three points.
 */
function StatusScreen() {
  return (
    <div className="flex h-full flex-col bg-[#B3261E] text-white" style={sans}>
      {/* Status chrome: progress bars, poster, time */}
      <div className="px-2.5 pt-5">
        <div className="flex gap-1">
          <span className="h-[2px] flex-1 rounded-full bg-white/90" />
          <span className="relative h-[2px] flex-1 overflow-hidden rounded-full bg-white/35">
            <span className="status-progress absolute inset-y-0 left-0 rounded-full bg-white/90" />
          </span>
          <span className="h-[2px] flex-1 rounded-full bg-white/35" />
        </div>
        <div className="mt-2.5 flex items-center gap-2">
          <AvaAvatar size={24} />
          <div className="leading-tight">
            <p className="text-[10.5px] font-semibold">Ava · Is It Real?</p>
            <p className="text-[9px] text-white/75">Today, 8:02 AM</p>
          </div>
        </div>
      </div>

      {/* The card itself */}
      <div className="flex flex-1 flex-col px-4 pt-6">
        <span className="self-start rounded-full bg-[#FFD54F] px-2.5 py-1 text-[8.5px] font-bold tracking-[0.12em] text-[#111]">
          SCAM ALERT
        </span>
        <p className="mt-3.5 text-[21px] font-bold leading-[1.08]">Fake ₦50,000 FG grant link</p>
        <ul className="mt-4 space-y-2.5 text-[11.5px] leading-[1.3]">
          {["No real grant asks you to “claim” by link", "Never type your BVN or OTP on it", "Forward it to Ava to check first"].map((point) => (
            <li key={point} className="flex gap-2">
              <span className="mt-[5px] size-[6px] shrink-0 rounded-full bg-[#FFD54F]" />
              {point}
            </li>
          ))}
        </ul>
        <div className="mt-6 border-t-2 border-[#FFD54F] pt-2.5">
          <p className="text-[12px] font-bold">Is It Real?</p>
          <p className="mt-0.5 text-[9.5px] text-white/85">Seen it in your family group? Reply and I’ll check it.</p>
        </div>
      </div>
    </div>
  );
}

function Bubble({ from, children, time }: { from: "me" | "ava"; children: ReactNode; time: string }) {
  const me = from === "me";
  return (
    <div className={`flex ${me ? "justify-end" : "justify-start"}`}>
      <div
        className={`max-w-[82%] rounded-lg px-2 pb-1 pt-1.5 text-[10.5px] leading-[1.35] text-[#111b21] shadow-[0_1px_0.5px_rgba(11,20,26,0.13)] ${me ? "rounded-tr-none bg-[#d9fdd3]" : "rounded-tl-none bg-white"}`}
      >
        {children}
        <span className="float-right ml-2 mt-1 text-[8px] text-[#667781]">{time}{me && <span className="ml-0.5 text-[#53bdeb]">✓✓</span>}</span>
      </div>
    </div>
  );
}

/** A WhatsApp chat: Ava returns a saved document, then a reminder lands. */
function AssistantScreen() {
  return (
    <div className="flex h-full flex-col bg-[#efe7dc]" style={sans}>
      <div className="flex items-center gap-2 bg-white px-2.5 pb-2 pt-5 shadow-[0_1px_0_rgba(0,0,0,0.06)]">
        <span className="text-[13px] text-[#54656f]">‹</span>
        <AvaAvatar size={24} />
        <div className="leading-tight">
          <p className="text-[11px] font-semibold text-[#111b21]">Ava</p>
          <p className="text-[8.5px] text-[#667781]">online</p>
        </div>
      </div>

      <div className="flex flex-1 flex-col gap-1.5 px-2 pt-3">
        <span className="mx-auto mb-1 rounded-md bg-white/80 px-2 py-0.5 text-[8.5px] text-[#54656f]">Today</span>
        <Bubble from="me" time="9:14">Ava abeg send me my NIN slip</Bubble>
        <div className="flex justify-start">
          <div className="w-[82%] rounded-lg rounded-tl-none bg-white p-1 shadow-[0_1px_0.5px_rgba(11,20,26,0.13)]">
            {/* Document thumbnail */}
            <div className="rounded-md bg-[#f0f2f5] p-2">
              <div className="rounded-sm bg-white p-1.5 shadow-sm">
                <div className="flex items-center justify-between">
                  <span className="text-[6.5px] font-bold tracking-wide text-[#0b5d4b]">NATIONAL IDENTITY</span>
                  <span className="size-2 rounded-full bg-[#0b5d4b]/70" />
                </div>
                <div className="mt-1.5 flex gap-1.5">
                  <span className="h-6 w-5 rounded-[2px] bg-neutral-200" />
                  <div className="flex-1 space-y-1 pt-0.5">
                    <span className="block h-[3px] w-4/5 rounded bg-neutral-200" />
                    <span className="block h-[3px] w-3/5 rounded bg-neutral-200" />
                    <span className="block h-[3px] w-2/3 rounded bg-neutral-200" />
                  </div>
                </div>
              </div>
            </div>
            <p className="px-1 pt-1 text-[10.5px] leading-[1.35] text-[#111b21]">
              Here’s your NIN slip 📄 You saved it on 3 Nov.
              <span className="float-right ml-2 mt-1 text-[8px] text-[#667781]">9:14</span>
            </p>
          </div>
        </div>
        <Bubble from="me" time="9:15">Remind me every month on the 25th to renew DSTV</Bubble>
        <Bubble from="ava" time="9:15">Done ✅ I’ll remind you on the 25th of every month.</Bubble>
        <Bubble from="ava" time="25 Dec">⏰ Reminder: renew your DSTV today so it doesn’t cut off.</Bubble>
      </div>
    </div>
  );
}

const CARDS = [
  {
    title: "Scam alerts",
    blurb: "Trending scams, posted to her Status",
    cta: "Follow Ava",
    detail:
      "When the same scam keeps turning up in what people forward her, Ava posts a scam alert card to her WhatsApp Status, so everyone who chats with her is warned before it reaches them. Quiet days get a short safety tip instead.",
    screen: <StatusScreen />,
  },
  {
    title: "Assistant",
    blurb: "Keeps your documents and reminds you",
    cta: "Try it",
    detail:
      "Send Ava a photo or document and say “keep this”. Later ask “send me my NIN slip” and she sends it back. She also sets reminders, like renewing DSTV on the 25th of every month.",
    screen: <AssistantScreen />,
  },
];

function ArrowDot() {
  return (
    <span aria-hidden className="inline-flex size-[13px] items-center justify-center rounded-full bg-[#2f2d2d] text-white">
      <svg viewBox="0 0 12 12" className="size-[7px]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M4.5 2.5 8 6l-3.5 3.5" />
      </svg>
    </span>
  );
}

export function AvaMoreFeatures() {
  return (
    <section id="assistant-features" aria-labelledby="assistant-features-heading" className="bg-[#f7f7f7] px-4 pb-20 pt-[53px] sm:px-6 sm:pb-32 lg:px-8">
      <h2 id="assistant-features-heading" className="text-center text-4xl leading-[1.12] tracking-tight text-[#393737] sm:text-5xl lg:text-[60px]" style={serif}>
        One chat
        <br />
        that does it all.
      </h2>

      <div className="mx-auto mt-16 grid w-full max-w-[1109px] gap-5 sm:mt-[85px] md:grid-cols-2">
        {CARDS.map((card) => (
          <article
            key={card.title}
            className="group relative flex h-[613px] flex-col items-center overflow-hidden rounded-[2.65rem] bg-gradient-to-b from-[#e9edf3] to-[#f3f5f8] pt-12 text-center sm:h-[595px]"
          >
            <h3 className="text-[36px] leading-none text-[#393737]" style={serif}>{card.title}</h3>
            <p className="mt-4 text-[16px] text-[#5f5d5d]" style={sans}>{card.blurb}</p>
            <a
              href={siteConfig.whatsappUrl}
              target="_blank"
              rel="noreferrer"
              className="mt-4 inline-flex items-center gap-2 text-[15px] font-medium text-[#2f2d2d] underline-offset-2 hover:underline"
              style={sans}
            >
              {card.cta}
              <ArrowDot />
            </a>
            <p className="sr-only">{card.detail}</p>
            <div className="mt-8 text-left" aria-hidden>
              <Phone>{card.screen}</Phone>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
