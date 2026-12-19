import Link from "next/link";
import Image from "next/image";
import { HugeiconsIcon } from "@hugeicons/react";
import { Message01Icon } from "@hugeicons/core-free-icons";
import { siteConfig } from "../lib/site-config";

export const Navigation = () => {
  return (
    <>
      <header
        className="site-nav-header pt-4 pb-0 sm:pt-5"
        style={{ fontFamily: "var(--font-inter), sans-serif" }}
      >
        <div className="relative z-[2] mx-auto flex h-14 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">

        {/* ── Left: Brand ── */}
        <div className="flex items-center min-w-0 sm:min-w-[120px]">
          <Link href="/" aria-label="Is It Real? home" className="flex items-center gap-2 group">
            <Image
              src="/paidup_icon.svg"
              alt="Is It Real?"
              width={54}
              height={44}
              className="h-8 w-auto object-contain transition-transform group-hover:scale-105"
              priority
            />
            <span aria-hidden="true" className="text-lg font-medium tracking-tight text-black">
              /
            </span>
            <span className="text-xl font-semibold tracking-tight text-black sm:text-2xl">
              Is It Real?
            </span>
          </Link>
        </div>

        {/* ── Right: Message Ava ── */}
        <div className="flex items-center justify-end gap-3 min-w-0 sm:min-w-[120px]">
          <Link
            href={siteConfig.whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex h-10 w-10 items-center justify-center text-black hover:text-neutral-700 transition-colors text-sm font-semibold sm:h-12 sm:w-auto sm:rounded-full sm:bg-black sm:px-7 sm:py-0 sm:text-white sm:hover:bg-neutral-800 sm:hover:text-white"
            aria-label="Message Ava"
            title="Message Ava"
          >
            <HugeiconsIcon
              icon={Message01Icon}
              size={22}
              strokeWidth={1.8}
              className="sm:hidden shrink-0 text-black"
            />
            <span className="hidden sm:inline whitespace-nowrap">
              Get Started
            </span>
          </Link>
        </div>
        </div>
      </header>
      <div aria-hidden="true" className="h-[72px] shrink-0 sm:h-[76px]" />
    </>
  );
};
