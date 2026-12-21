"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { FAQS } from "@/lib/faq";

const serif = { fontFamily: "var(--font-lora), Georgia, serif" };
const sans = { fontFamily: "var(--font-inter), sans-serif" };

/** Renders `code` spans in an answer. The plain text also feeds the FAQPage schema. */
function Answer({ text }: { text: string }) {
  return (
    <>
      {text.split(/(`[^`]+`)/).map((part, i) =>
        part.startsWith("`") ? (
          <code key={i} className="rounded bg-neutral-100 px-1 py-0.5 text-[13.5px]">{part.slice(1, -1)}</code>
        ) : (
          part
        ),
      )}
    </>
  );
}

function Chevron({ open }: { open: boolean }) {
  return (
    <span
      aria-hidden
      className={`flex size-6 shrink-0 items-center justify-center rounded-full transition-[transform,background-color,color] duration-[420ms] ease-[cubic-bezier(0.33,1,0.68,1)] ${open ? "rotate-180 bg-[#5c5a5a] text-white" : "bg-neutral-200/80 text-neutral-400"}`}
    >
      <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
        <path d="m8 10 4 4 4-4" />
      </svg>
    </span>
  );
}

const EASE = "cubic-bezier(0.33, 1, 0.68, 1)";

/**
 * Animates to the content's measured pixel height. Transitioning grid-template-rows or
 * height:auto is patchy across browsers (older iOS Safari snaps), and px heights animate
 * the same everywhere. A ResizeObserver keeps the target right when text rewraps.
 */
function Panel({ id, open, children }: { id: string; open: boolean; children: ReactNode }) {
  const inner = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(0);
  const [still, setStill] = useState(false);

  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setStill(query.matches);
    sync();
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    const el = inner.current;
    if (!el) return;
    const measure = () => setHeight(el.offsetHeight);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      id={id}
      role="region"
      aria-hidden={!open}
      className="overflow-hidden"
      style={{ height: open ? height : 0, transition: still ? "none" : `height 420ms ${EASE}` }}
    >
      <div
        ref={inner}
        style={{
          opacity: open ? 1 : 0,
          transform: open ? "none" : "translateY(-6px)",
          transition: still
            ? "none"
            : open
            ? `opacity 320ms ease-out 80ms, transform 420ms ${EASE}`
            : "opacity 160ms ease-in, transform 260ms ease-in",
        }}
      >
        {children}
      </div>
    </div>
  );
}

export type FaqAccordionItem = Readonly<{ q: string; a: string }>;

export function FaqAccordion({ items }: { items: readonly FaqAccordionItem[] }) {
  const [open, setOpen] = useState<number | null>(null);
  const baseId = useId();

  return (
    <ul className="mx-auto mt-10 max-w-[560px] space-y-2.5 sm:mt-14">
      {items.map((item, index) => {
        const isOpen = open === index;
        const panelId = `${baseId}-panel-${index}`;
        return (
          <li key={item.q} className="rounded-2xl bg-white">
            <button
              type="button"
              aria-expanded={isOpen}
              aria-controls={panelId}
              onClick={() => setOpen(isOpen ? null : index)}
              className="flex w-full items-center justify-between gap-4 px-6 py-[22px] text-left text-[17px] text-[#393737] sm:text-lg"
              style={serif}
            >
              {item.q}
              <Chevron open={isOpen} />
            </button>
            <Panel id={panelId} open={isOpen}>
              <p className="pb-6 pl-6 pr-16 text-[15px] leading-[1.55] text-[#6c6b6b]" style={sans}>
                <Answer text={item.a} />
              </p>
            </Panel>
          </li>
        );
      })}
    </ul>
  );
}

export function Faq() {
  return (
    <section id="faq" aria-labelledby="faq-heading" className="bg-[#f7f7f7] px-4 pb-24 pt-8 sm:px-6 sm:pb-32 lg:px-8">
      <h2 id="faq-heading" className="text-center text-4xl leading-[1.15] tracking-tight text-[#393737] sm:text-5xl lg:text-6xl" style={serif}>
        Got questions?
        <br />
        Here&apos;s the answers.
      </h2>
      <FaqAccordion items={FAQS} />
    </section>
  );
}
