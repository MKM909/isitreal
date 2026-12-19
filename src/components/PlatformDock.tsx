"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

import { siteConfig } from "@/lib/site-config";

const serif = { fontFamily: "var(--font-lora), Georgia, serif" };
const sans = { fontFamily: "var(--font-inter), sans-serif" };

/* ── App icons (drawn, so they stay sharp at any magnification) ── */

function WhatsAppIcon() {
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

function TelegramIcon() {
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

function InstagramIcon() {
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

function XIcon() {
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

/* ── Dock: four apps with macOS-style magnification; the first slot rotates ── */

type App = { name: string; status: string; icon: ReactNode };

const WHATSAPP: App = { name: "WhatsApp", status: "Live now", icon: <WhatsAppIcon /> };
const NEXT_IN_SLOT: App = { name: "Messenger", status: "Coming next", icon: <MessengerIcon /> };
const COMING: App[] = [
  { name: "Instagram", status: "Coming next", icon: <InstagramIcon /> },
  { name: "Telegram", status: "Coming next", icon: <TelegramIcon /> },
  { name: "X", status: "Coming next", icon: <XIcon /> },
];

const HOLD_MS = 5000; // each state of the rotating slot holds this long

const BASE = 60;
const PEAK = 92;
const REACH = 150;

function sizeFor(distance: number | null) {
  if (distance === null) return BASE;
  const t = Math.max(0, 1 - Math.abs(distance) / REACH);
  return BASE + (PEAK - BASE) * (0.5 - 0.5 * Math.cos(Math.PI * t));
}

/** WhatsApp slides up and out while Messenger slides up from below; then the reverse, always moving upward. */
function RotatingIcon({ isToday, hasRotated }: { isToday: boolean; hasRotated: boolean }) {
  return (
    <>
      {[WHATSAPP, NEXT_IN_SLOT].map((app, i) => {
        const shown = (i === 0) === isToday;
        const animation = !hasRotated
          ? undefined
          : shown
            ? "dock-slot-in 500ms cubic-bezier(0.22,1,0.36,1) both"
            : "dock-slot-out 500ms cubic-bezier(0.22,1,0.36,1) both";
        return (
          <span
            key={`${app.name}-${isToday}`}
            className="absolute inset-0 motion-reduce:!animate-none"
            style={{ animation, transform: !hasRotated && !shown ? "translateY(110%)" : undefined }}
            aria-hidden
          >
            {app.icon}
          </span>
        );
      })}
    </>
  );
}

export function PlatformDock() {
  const [isToday, setIsToday] = useState(true);
  const [hasRotated, setHasRotated] = useState(false);
  const [mouseX, setMouseX] = useState<number | null>(null);
  const iconRefs = useRef<(HTMLLIElement | null)[]>([]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setHasRotated(true);
      setIsToday((today) => !today);
    }, HOLD_MS);
    return () => clearTimeout(timer);
  }, [isToday]);

  function distanceTo(index: number) {
    const el = iconRefs.current[index];
    if (mouseX === null || !el) return null;
    const rect = el.getBoundingClientRect();
    return mouseX - (rect.left + rect.width / 2);
  }

  const slotApp = isToday ? WHATSAPP : NEXT_IN_SLOT;
  const slots = [slotApp, ...COMING];

  return (
    <section className="bg-[#f7f7f7] px-4 pb-20 pt-16 text-center sm:px-6 sm:pb-28 sm:pt-24 lg:px-8">
      <h2 className="text-4xl leading-[1.12] tracking-tight sm:text-5xl lg:text-6xl" style={serif}>
        <span className={`block transition-colors duration-700 ${isToday ? "text-[#393737]" : "text-[#d9d9d9]"}`}>Today on WhatsApp.</span>
        <span className={`block transition-colors duration-700 ${isToday ? "text-[#d9d9d9]" : "text-[#393737]"}`}>Tomorrow, everywhere.</span>
      </h2>
      <p className="mx-auto mt-6 max-w-md text-base leading-relaxed text-[#6c6b6b] sm:text-[17px]" style={sans}>
        Ava works through WhatsApp today.
        <br />
        Instagram, Telegram, X and more come next.
      </p>
      <a
        href={siteConfig.whatsappUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="mt-6 inline-flex items-center gap-2 text-sm font-medium text-[#2f2d2d] hover:text-black"
        style={sans}
      >
        Message Ava
        <span className="flex h-4 w-4 items-center justify-center rounded-full bg-[#2f2d2d] text-white" aria-hidden>
          <svg viewBox="0 0 16 16" className="h-2.5 w-2.5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
            <path d="M4 8h8M8.5 4.5 12 8l-3.5 3.5" />
          </svg>
        </span>
      </a>

      <div className="mt-14 sm:mt-16">
        <ul
          aria-label="Where Ava works"
          onMouseMove={(event) => setMouseX(event.clientX)}
          onMouseLeave={() => setMouseX(null)}
          className="mx-auto flex h-[84px] w-max items-end gap-3 rounded-[1.6rem] bg-[#ececec] px-3 pb-3 sm:gap-4"
        >
          {slots.map((app, index) => {
            const size = sizeFor(distanceTo(index));
            const rotating = index === 0;
            return (
              <li
                key={rotating ? "slot" : app.name}
                ref={(el) => {
                  iconRefs.current[index] = el;
                }}
                className="group relative flex flex-col items-center"
              >
                <span className="pointer-events-none absolute -top-9 whitespace-nowrap rounded-md bg-white/95 px-2 py-1 text-[11px] font-medium text-neutral-700 opacity-0 shadow-sm ring-1 ring-black/5 transition-opacity duration-150 group-hover:opacity-100" style={sans}>
                  {app.name} · {app.status}
                </span>
                <span
                  className={`relative block overflow-hidden rounded-[22%] shadow-[0_2px_6px_rgba(0,0,0,0.12)] transition-[width,height] duration-100 ease-out ${rotating ? "" : "grayscale-[35%] opacity-80"}`}
                  style={{ width: size, height: size }}
                  role="img"
                  aria-label={`${app.name}: ${app.status}`}
                >
                  {rotating ? <RotatingIcon isToday={isToday} hasRotated={hasRotated} /> : app.icon}
                </span>
                <span className={`absolute -bottom-2 h-1 w-1 rounded-full transition-colors duration-500 ${rotating && isToday ? "bg-neutral-500" : "bg-transparent"}`} aria-hidden />
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
