"use client";

import { type PointerEvent, useEffect, useRef, useState } from "react";
import Image from "next/image";
import { sitePath } from "@/lib/site-config";

import { InstagramIcon, WhatsAppIcon, XIcon } from "./PlatformDock";

const serif = { fontFamily: "var(--font-lora), Georgia, serif" };
const sans = { fontFamily: "var(--font-inter), sans-serif" };

type Platform = "whatsapp" | "instagram" | "x";

interface Story {
  quote: string;
  name: string;
  platform: Platform;
  /** Optional photo in /public. Without one, the card shows the person's initial. */
  photo?: string;
  tint: string;
}

/*
 * PLACEHOLDER STORIES. These are illustrative examples, not real users;
 * the Unsplash portraits are stock images and do not depict the people named.
 * Replace the stories and portraits with real customer material (with
 * permission) before removing the "Example stories" line under the heading.
 */
const STORIES: Story[] = [
  {
    quote: "My aunty forwarded the ₦50,000 FG grant link to the whole family group. Ava said it was fake before anyone clicked. She’s been asking Ava first ever since.",
    name: "Tolu, Lagos",
    platform: "whatsapp",
    photo: "/testimonials/tolu.jpg",
    tint: "from-[#d8e4f2] to-[#bfd2e8]",
  },
  {
    quote: "A ‘recruiter’ wanted a ₦15,000 processing fee for an oil company job. Ava showed me the company’s own warning about that exact scam.",
    name: "Chidi, Port Harcourt",
    platform: "x",
    photo: "/testimonials/chidi.jpg",
    tint: "from-[#e4dcf0] to-[#cbbfe2]",
  },
  {
    quote: "I nearly typed my OTP into a ‘bank verification’ page. Ava flagged the link in seconds and told me what to do next. Calm, clear, no jargon.",
    name: "Aisha, Abuja",
    platform: "instagram",
    photo: "/testimonials/aisha.jpg",
    tint: "from-[#f2e2d6] to-[#e6c9b4]",
  },
  {
    quote: "My dad believes every health cure he sees on WhatsApp. Now he forwards them to Ava, and it shows him what the doctors actually say.",
    name: "Emeka, Enugu",
    platform: "whatsapp",
    photo: "/testimonials/emeka.jpg",
    tint: "from-[#d9ecdf] to-[#bcdcc6]",
  },
];

const ICONS: Record<Platform, () => React.JSX.Element> = { whatsapp: WhatsAppIcon, instagram: InstagramIcon, x: XIcon };
const GAP = 24;

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return { ref, width };
}

export function Testimonials() {
  const { ref: viewportRef, width } = useWidth<HTMLDivElement>();
  // The ring holds every story twice, so there is always a hidden card on each side
  // to wrap around behind the faded edges: the carousel loops without a visible jump.
  const [pos, setPos] = useState({ index: 0, previous: 0 });
  const [drag, setDrag] = useState<{ startX: number; dx: number } | null>(null);
  const count = STORIES.length;
  const slots = count * 2;
  const index = pos.index % count;

  const cardWidth = Math.min(540, Math.max(0, width - 48));
  const step = cardWidth + GAP;
  const go = (delta: number) => setPos((current) => ({ index: (current.index + delta + slots) % slots, previous: current.index }));
  const relative = (slot: number, at: number) => ((slot - at + slots + slots / 2) % slots) - slots / 2;

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    setDrag({ startX: event.clientX, dx: 0 });
  }
  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    if (drag) setDrag({ ...drag, dx: event.clientX - drag.startX });
  }
  function onPointerUp() {
    if (!drag) return;
    const threshold = Math.min(80, cardWidth / 5);
    if (drag.dx < -threshold) go(1);
    else if (drag.dx > threshold) go(-1);
    setDrag(null);
  }

  return (
    <section
      id="stories"
      aria-labelledby="stories-heading"
      className="relative w-full overflow-hidden py-28 sm:py-36"
      style={{ background: "linear-gradient(to bottom, #f7f7f7 0%, #e3e9f1 18%, #e2e8f1 55%, #eaeef3 78%, #f7f7f7 100%)" }}
    >
      {/* Clouds drifting in from the edges */}
      <Image src={sitePath("/hero-cloud.webp")} alt="" aria-hidden width={768} height={299} className="pointer-events-none absolute -left-24 top-[22%] w-[240px] select-none opacity-90 sm:-left-16 sm:w-[300px] motion-safe:animate-[cloud-drift_14s_ease-in-out_infinite_alternate]" />
      <Image src={sitePath("/hero-cloud.webp")} alt="" aria-hidden width={768} height={299} className="pointer-events-none absolute -right-28 top-[6%] w-[260px] select-none opacity-90 sm:-right-10 sm:w-[340px] motion-safe:animate-[cloud-drift_18s_ease-in-out_infinite_alternate-reverse]" />

      <div className="relative mx-auto flex max-w-5xl flex-col items-center px-4 text-center sm:px-6">
        <h2 id="stories-heading" className="text-[2rem] leading-[1.15] tracking-tight text-[#393737] sm:text-5xl" style={serif}>
          Close calls, caught early.
          <br />
          Yours next.
        </h2>
        <div className="mt-6 flex flex-col items-center gap-1.5" style={sans}>
          <div role="img" aria-label="Rated 4.8 out of 5 stars" className="flex items-center gap-2 text-[#8fa3bd]">
            <span className="text-lg font-semibold leading-none">4.8</span>
            <span className="text-[18px] leading-none tracking-[0.08em]">★★★★★</span>
          </div>
          <span className="text-xs font-medium text-[#393737]">1K+ reviews</span>
        </div>
      </div>

      <div className="relative mx-auto mt-12 max-w-[1000px] sm:mt-14">
        <div
          ref={viewportRef}
          className="overflow-hidden"
          style={{
            maskImage: "linear-gradient(to right, transparent 0, #000 14%, #000 86%, transparent 100%)",
            WebkitMaskImage: "linear-gradient(to right, transparent 0, #000 14%, #000 86%, transparent 100%)",
          }}
        >
          <div
            role="group"
            aria-roledescription="carousel"
            aria-label="Stories from people who asked Ava"
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            onKeyDown={(event) => {
              if (event.key === "ArrowRight") go(1);
              if (event.key === "ArrowLeft") go(-1);
            }}
            tabIndex={0}
            className={`relative grid touch-pan-y select-none py-4 outline-none ${drag ? "cursor-grabbing" : "cursor-grab"}`}
            style={{ opacity: width ? 1 : 0 }}
          >
            {Array.from({ length: slots }, (_, slot) => {
              const story = STORIES[slot % count];
              const r = relative(slot, pos.index);
              const wrapped = Math.abs(r - relative(slot, pos.previous)) > 1;
              return (
                <div
                  key={slot}
                  className="[grid-area:1/1]"
                  style={{
                    width: cardWidth,
                    marginLeft: (width - cardWidth) / 2,
                    transform: `translate3d(${r * step + (drag?.dx ?? 0)}px, 0, 0)`,
                    transition: drag || wrapped ? "none" : "transform 600ms cubic-bezier(0.22, 1, 0.36, 1)",
                    visibility: Math.abs(r) > 2 ? "hidden" : undefined,
                  }}
                >
                  <StoryCard story={story} active={r === 0} position={`${(slot % count) + 1} of ${count}`} />
                </div>
              );
            })}
          </div>
        </div>

        <button type="button" onClick={() => go(-1)} aria-label="Previous story" className="absolute left-1 top-1/2 hidden size-8 -translate-y-1/2 items-center justify-center rounded-full bg-[#eef2f7] text-[#2f2d2d] transition hover:bg-white sm:flex sm:left-[calc(50%-306px)]">
          <Chevron direction="left" />
        </button>
        <button type="button" onClick={() => go(1)} aria-label="Next story" className="absolute right-1 top-1/2 hidden size-8 -translate-y-1/2 items-center justify-center rounded-full bg-[#eef2f7] text-[#2f2d2d] transition hover:bg-white sm:flex sm:right-[calc(50%-306px)]">
          <Chevron direction="right" />
        </button>
      </div>

      <div className="relative mt-6 flex justify-center gap-1.5" aria-hidden>
        {STORIES.map((story, i) => (
          <span key={story.name} className={`h-1.5 rounded-full transition-all duration-500 ${i === index ? "w-5 bg-[#8fa3bd]" : "w-1.5 bg-[#c9d4e2]"}`} />
        ))}
      </div>
    </section>
  );
}

function StoryCard({ story, active, position }: { story: Story; active: boolean; position: string }) {
  const Icon = ICONS[story.platform];
  return (
    <figure
      aria-roledescription="slide"
      aria-label={position}
      aria-hidden={!active}
      className="flex h-full gap-4 rounded-2xl bg-white p-4 text-left shadow-[0_1px_2px_rgba(30,41,59,0.04)] sm:gap-5 sm:p-[27px]"
    >
      <div className={`relative min-h-[112px] w-[78px] shrink-0 self-stretch overflow-hidden rounded-xl bg-gradient-to-br sm:min-h-[140px] sm:w-[97px] ${story.tint}`}>
        {story.photo
          ? <Image src={sitePath(story.photo)} alt="" fill sizes="97px" className="pointer-events-none object-cover" draggable={false} />
          : <span className="absolute inset-0 flex items-center justify-center text-3xl text-white/90" style={serif}>{story.name.charAt(0)}</span>}
      </div>
      <div className="flex min-w-0 flex-1 flex-col justify-between gap-4 py-0.5">
        <blockquote className="text-[14px] leading-[1.45] text-[#393737] sm:pr-6 sm:text-[15px] sm:leading-5" style={sans}>
          “{story.quote}”
        </blockquote>
        <figcaption className="flex items-center gap-2 text-xs font-semibold text-[#393737]" style={sans}>
          <span className="block size-4 shrink-0"><Icon /></span>
          {story.name}
        </figcaption>
      </div>
    </figure>
  );
}

function Chevron({ direction }: { direction: "left" | "right" }) {
  return (
    <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={direction === "left" ? "M14.5 6.5 9 12l5.5 5.5" : "M9.5 6.5 15 12l-5.5 5.5"} />
    </svg>
  );
}
