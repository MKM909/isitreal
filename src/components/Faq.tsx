"use client";

import { useId, useState } from "react";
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
      className={`flex size-6 shrink-0 items-center justify-center rounded-full transition-[transform,background-color,color] duration-300 ${open ? "rotate-180 bg-[#5c5a5a] text-white" : "bg-neutral-200/80 text-neutral-400"}`}
    >
      <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
        <path d="m8 10 4 4 4-4" />
      </svg>
    </span>
  );
}

export function Faq() {
  const [open, setOpen] = useState<number | null>(null);
  const baseId = useId();

  return (
    <section className="bg-[#f7f7f7] px-4 pb-24 pt-8 sm:px-6 sm:pb-32 lg:px-8">
      <h2 className="text-center text-4xl leading-[1.15] tracking-tight text-[#393737] sm:text-5xl lg:text-6xl" style={serif}>
        Got questions?
        <br />
        Here&apos;s the answers.
      </h2>

      <ul className="mx-auto mt-10 max-w-[560px] space-y-2.5 sm:mt-14">
        {FAQS.map((item, index) => {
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
              <div
                id={panelId}
                role="region"
                className={`grid transition-[grid-template-rows] duration-300 ease-out ${isOpen ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}
              >
                <div className="overflow-hidden">
                  <p className="pb-6 pl-6 pr-16 text-[15px] leading-[1.55] text-[#6c6b6b]" style={sans}>
                    <Answer text={item.a} />
                  </p>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
