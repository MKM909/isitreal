"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

import { siteConfig } from "@/lib/site-config";

const serif = { fontFamily: "var(--font-lora), Georgia, serif" };
const sans = { fontFamily: "var(--font-inter), sans-serif" };

/* ── App icons (drawn, so they stay sharp at any magnification) ── */

export function WhatsAppIcon() {
  return (
    <svg viewBox="0 0 64 64" className="h-full w-full" aria-hidden>
      <defs>
        <linearGradient id="wa-bg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#5df27a" />
          <stop offset="1" stopColor="#1fb847" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="14" fill="url(#wa-bg)" />
      <path d="M32 13.5a18.5 18.5 0 0 0-16 27.8L13.6 50l9-2.4A18.5 18.5 0 1 0 32 13.5Z" fill="none" stroke="#fff" strokeWidth="3.6" strokeLinejoin="round" />
      <path d="M25.3 23.6c.5-1.1 1-1.1 1.5-1.1h1.2c.4 0 .9.1 1.3 1l1.7 4c.2.5.1 1-.2 1.4l-1.2 1.4c-.3.4-.3.8 0 1.3a14 14 0 0 0 6.3 5.6c.5.2.9.1 1.2-.2l1.5-1.8c.4-.4.8-.5 1.3-.3l4 1.9c.5.2.8.5.8 1 0 1.6-.9 3.3-2.4 4-1.6.8-3.7.9-7.4-.6a21 21 0 0 1-9.7-9.1c-1.4-2.6-1.6-4.9-.8-6.6.3-.6.6-1 .9-1.4Z" fill="#fff" />
    </svg>
  );
}

export function TelegramIcon() {
  return (
    <svg viewBox="0 0 64 64" className="h-full w-full" aria-hidden>
      <defs>
        <linearGradient id="tg-bg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#3cc0f5" />
          <stop offset="1" stopColor="#1d93d2" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="14" fill="url(#tg-bg)" />
      <path d="M14.5 31.2 46.3 18.9c1.5-.5 2.8.4 2.3 2.6l-5.4 25.5c-.4 1.8-1.5 2.3-3 1.4l-8.3-6.1-4 3.9c-.4.4-.8.8-1.7.8l.6-8.4 15.3-13.8c.7-.6-.1-.9-1-.3L22.2 36.4l-8.1-2.5c-1.8-.6-1.8-1.8.4-2.7Z" fill="#fff" />
    </svg>
  );
}

export function InstagramIcon() {
  return (
    <svg viewBox="0 0 64 64" className="h-full w-full" aria-hidden>
      <defs>
        <radialGradient id="ig-bg" cx="0.3" cy="1.05" r="1.25">
          <stop offset="0" stopColor="#fdd56e" />
          <stop offset="0.25" stopColor="#fa8b3a" />
          <stop offset="0.5" stopColor="#e1306c" />
          <stop offset="0.8" stopColor="#a334c3" />
          <stop offset="1" stopColor="#5b51d8" />
        </radialGradient>
      </defs>
      <rect width="64" height="64" rx="14" fill="url(#ig-bg)" />
      <rect x="15" y="15" width="34" height="34" rx="10" fill="none" stroke="#fff" strokeWidth="3.6" />
      <circle cx="32" cy="32" r="8.2" fill="none" stroke="#fff" strokeWidth="3.6" />
      <circle cx="42" cy="22" r="2.3" fill="#fff" />
    </svg>
  );
}

export function XIcon() {
  return (
    <svg viewBox="0 0 64 64" className="h-full w-full" aria-hidden>
      <rect width="64" height="64" rx="14" fill="#0f0f0f" />
      <path d="M17 17h9.6l8.1 11.2L44.4 17H48L36.4 30.4 49 47h-9.6l-8.7-11.9L20.4 47h-3.6l12.2-14Zm5.2 2.6 18.6 24.8h2.9L25 19.6Z" fill="#fff" />
    </svg>
  );
}

function MessengerIcon() {
  return (
    <svg viewBox="0 0 64 64" className="h-full w-full" aria-hidden>
      <defs>
        <radialGradient id="ms-bg" cx="0.2" cy="1" r="1.2">
          <stop offset="0" stopColor="#0a7cff" />
          <stop offset="0.6" stopColor="#a033ff" />
          <stop offset="0.9" stopColor="#ff5280" />
          <stop offset="1" stopColor="#ff7061" />
        </radialGradient>
      </defs>
      <rect width="64" height="64" rx="14" fill="url(#ms-bg)" />
      <path d="M32 13c-10.7 0-19 7.8-19 18.4 0 5.5 2.3 10.3 6 13.6v6.1c0 .9.9 1.4 1.7 1.1l6.1-2.7c1.7.5 3.4.7 5.2.7 10.7 0 19-7.8 19-18.4S42.7 13 32 13Z" fill="#fff" />
      <path d="m20.6 36.8 5.6-8.9c.9-1.4 2.8-1.8 4.1-.8l4.4 3.3c.4.3 1 .3 1.4 0l6-4.5c.8-.6 1.8.3 1.3 1.2l-5.6 8.9c-.9 1.4-2.8 1.8-4.1.8l-4.4-3.3c-.4-.3-1-.3-1.4 0l-6 4.5c-.8.6-1.8-.3-1.3-1.2Z" fill="url(#ms-bg)" />
    </svg>
  );
}

/* ── Dock: four apps with macOS-style magnification; the first slot swaps ── */

type App = { name: string; icon: ReactNode };

const TODAY: App = { name: "WhatsApp", icon: <WhatsAppIcon /> };
const TOMORROW: App = { name: "Messenger", icon: <MessengerIcon /> };
const REST: App[] = [
  { name: "Instagram", icon: <InstagramIcon /> },
  { name: "Telegram", icon: <TelegramIcon /> },
  { name: "X", icon: <XIcon /> },
];

const HOLD_MS = 4000; // each state holds this long once the dock is on screen
const MAGNIFY = 1.5; // icon directly under the cursor grows to 1.5x
const REACH = 2.2; // swell spreads ~2 icon-widths either side

function useInView<T extends Element>() {
  const ref = useRef<T | null>(null);
  const [seen, setSeen] = useState(false);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new IntersectionObserver(([entry]) => {
      setVisible(entry.isIntersecting);
      if (entry.isIntersecting) setSeen(true);
    }, { threshold: 0.35 });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return { ref, seen, visible };
}

function useBaseSize() {
  const [base, setBase] = useState(80);
  useEffect(() => {
    const query = window.matchMedia("(min-width: 640px)");
    const update = () => setBase(query.matches ? 80 : 56);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return base;
}

/*
 * Swap choreography (matches the reference dock):
 *   out   — current icon floats up, shrinks and fades
 *   gone  — its slot collapses to nothing, so the pill retracts to hug the other icons
 *   in    — the slot re-opens, then the new icon scales back up with a little jump before resting
 */
type Phase = "idle" | "out" | "gone" | "in";
const OUT_MS = 440;
const COLLAPSE_MS = 400;
const POP_IN_MS = 650;
const POP_IN_DELAY_MS = 120;
const IN_MS = POP_IN_DELAY_MS + POP_IN_MS + 100;

export function PlatformDock() {
  const { ref: dockRef, seen, visible } = useInView<HTMLDivElement>();
  const base = useBaseSize();
  const gap = base === 80 ? 20 : 12; // matches gap-3 / sm:gap-5
  const [isToday, setIsToday] = useState(true); // heading emphasis
  const [slotIsToday, setSlotIsToday] = useState(true); // which icon sits in the slot
  const [phase, setPhase] = useState<Phase>("idle");
  const [pointerX, setPointerX] = useState<number | null>(null);
  const itemRefs = useRef<(HTMLDivElement | null)[]>([]);

  // Hold, then start a swap — only while resting and on screen.
  useEffect(() => {
    if (!visible || phase !== "idle") return;
    const timer = setTimeout(() => {
      setIsToday((today) => !today);
      setPhase("out");
    }, HOLD_MS);
    return () => clearTimeout(timer);
  }, [phase, visible]);

  // Step the swap through its phases. Kept separate from the hold timer so neither cancels the other.
  useEffect(() => {
    if (phase === "idle") return;
    const next: Record<Exclude<Phase, "idle">, [number, () => void]> = {
      out: [OUT_MS, () => {
        setSlotIsToday((today) => !today);
        setPhase("gone");
      }],
      gone: [COLLAPSE_MS + 100, () => setPhase("in")], // brief hold while the pill hugs the other icons
      in: [IN_MS, () => setPhase("idle")],
    };
    const [delay, advance] = next[phase];
    const timer = setTimeout(advance, delay);
    return () => clearTimeout(timer);
  }, [phase]);

  function sizeFor(index: number) {
    const el = itemRefs.current[index];
    if (pointerX === null || !el) return base;
    const rect = el.getBoundingClientRect();
    const distance = Math.abs(pointerX - (rect.left + rect.width / 2)) / base;
    const t = Math.max(0, 1 - distance / REACH);
    return base * (1 + (MAGNIFY - 1) * (0.5 - 0.5 * Math.cos(Math.PI * t)));
  }

  const slotApp = slotIsToday ? TODAY : TOMORROW;
  const slotCollapsed = phase === "gone";
  const slotAnimation =
    phase === "out"
      ? `dock-pop-out ${OUT_MS}ms cubic-bezier(0.45, 0, 0.55, 1) both`
      : phase === "gone"
        ? undefined
        : phase === "in"
          ? `dock-pop-in ${POP_IN_MS}ms linear ${POP_IN_DELAY_MS}ms both`
          : undefined;

  return (
    <section id="platforms" aria-labelledby="platforms-heading" className="flex min-h-svh w-full flex-col justify-center overflow-hidden bg-[#f7f7f7] pb-40 pt-20 sm:pb-52 sm:pt-28">
      <div className="mx-auto flex w-full max-w-5xl flex-col items-center px-4 sm:px-6 lg:px-8">
        <div className="flex max-w-3xl flex-col items-center gap-6 text-center">
          <h2 id="platforms-heading" className="text-4xl leading-none tracking-tight sm:text-5xl lg:text-6xl" style={serif}>
            <span className={`block transition-colors duration-400 ${isToday ? "text-[#393737]" : "text-[#393737]/15"}`}>Today on WhatsApp.</span>
            <span className={`block transition-colors duration-400 ${isToday ? "text-[#393737]/15" : "text-[#393737]"}`}>Tomorrow, everywhere.</span>
          </h2>
          <p className="text-base font-medium leading-snug text-[#6c6b6b] sm:text-lg" style={sans}>
            <span className="block text-balance">Ava works through WhatsApp today.</span>
            <span className="block text-balance">Instagram, Telegram, X and more come next.</span>
          </p>
          <a
            href={siteConfig.whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2.5 text-base font-semibold tracking-tight text-[#2f2d2d]"
            style={sans}
          >
            Message Ava
            <span aria-hidden className="flex size-3.5 shrink-0 items-center justify-center rounded-full bg-current">
              <svg className="size-4 shrink-0 translate-x-[0.15px] text-white" viewBox="0 0 24 24" fill="none">
                <path d="M10 16L12.9393 13.0607C13.5251 12.4749 13.5251 11.5251 12.9393 10.9393L10 8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </span>
          </a>
        </div>

        <div
          ref={dockRef}
          className="mt-12 transition-[opacity,transform] duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] sm:mt-20"
          style={{ opacity: seen ? 1 : 0, transform: seen ? "none" : "translateY(24px)" }}
        >
          <p className="sr-only">Ava works on WhatsApp today. Messenger, Instagram, Telegram and X are coming next.</p>
          <div
            aria-hidden
            // Pointer events cover mouse, pen and touch. pan-y keeps vertical page scrolling,
            // while a sideways finger drag across the dock drives the magnification.
            onPointerDown={(event) => setPointerX(event.clientX)}
            onPointerMove={(event) => {
              if (event.pointerType === "mouse" || event.buttons > 0 || event.pointerType === "touch") setPointerX(event.clientX);
            }}
            onPointerUp={(event) => {
              if (event.pointerType !== "mouse") setPointerX(null);
            }}
            onPointerCancel={() => setPointerX(null)}
            onPointerLeave={() => setPointerX(null)}
            className="flex h-20 touch-pan-y select-none items-end gap-3 rounded-3xl bg-[#ececec] px-3 pb-3 sm:h-30 sm:gap-5 sm:rounded-[28px] sm:px-5 sm:pb-5"
          >
            {[null, ...REST].map((app, index) => {
              const isSlot = app === null;
              const size = isSlot && slotCollapsed ? 0 : sizeFor(index);
              const resizing = isSlot && (phase === "gone" || phase === "in");
              return (
                <div
                  key={app?.name ?? "swap-slot"}
                  ref={(el) => {
                    itemRefs.current[index] = el;
                  }}
                  style={isSlot ? { marginRight: slotCollapsed ? -gap : 0, transition: `margin ${COLLAPSE_MS}ms cubic-bezier(0.65, 0, 0.35, 1)` } : undefined}
                >
                  <div
                    className="relative aspect-square drop-shadow-[0_1px_3px_rgba(0,0,0,0.05)]"
                    style={{
                      width: size,
                      transition: resizing ? `width ${COLLAPSE_MS}ms cubic-bezier(0.65, 0, 0.35, 1)` : "width 150ms ease-out",
                    }}
                  >
                    {isSlot ? (
                      <div
                        key={`${slotApp.name}-${phase === "in" ? "in" : "rest"}`}
                        className="absolute inset-0 origin-bottom"
                        style={{ animation: slotAnimation, opacity: phase === "gone" ? 0 : undefined }}
                      >
                        {slotApp.icon}
                      </div>
                    ) : (
                      app.icon
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
