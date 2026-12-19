"use client";

import { useId, useState, type ReactNode } from "react";

const serif = { fontFamily: "var(--font-lora), Georgia, serif" };
const sans = { fontFamily: "var(--font-inter), sans-serif" };

const FAQS: { q: string; a: ReactNode }[] = [
  {
    q: "What is Is It Real?",
    a: "A fact-checking assistant called Ava that lives on WhatsApp. Forward her a message, link or claim and she tells you what she checked, where she looked, how sure she is, and what to do next.",
  },
  {
    q: "How do I use it?",
    a: "Message Ava on WhatsApp and forward or paste the thing you're unsure about. No app to install and no sign-up needed to chat.",
  },
  {
    q: "Can Ava check screenshots?",
    a: "Yes, through the web portal for now. On WhatsApp, send the text or the link itself. Screenshot checks on WhatsApp are coming.",
  },
  {
    q: "Can I add Ava to my family group?",
    a: (
      <>
        Yes. Add Ava to the group, then a group admin sends <code className="rounded bg-neutral-100 px-1 py-0.5 text-[13.5px]">!isitreal on</code>. She stays quiet and only speaks up when someone shares a suspicious or harmful link. Send <code className="rounded bg-neutral-100 px-1 py-0.5 text-[13.5px]">!isitreal off</code> to stop.
      </>
    ),
  },
  {
    q: "Is Ava always right?",
    a: "No checker is. Ava shows you her sources and how confident she is. For anything involving money, health or voting, confirm with the official source she points you to.",
  },
  {
    q: "What happens to what I send?",
    a: "Your checks are private to you, and you can delete them from the portal at any time. Never send Ava your PIN, OTP, BVN or passwords. She will never ask for them.",
  },
  {
    q: "What languages does Ava speak?",
    a: "English today. Nigerian Pidgin is being tested and comes next.",
  },
];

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
                    {item.a}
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
