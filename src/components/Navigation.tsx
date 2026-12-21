import Link from "next/link";
import Image from "next/image";
import { HugeiconsIcon } from "@hugeicons/react";
import { Login02Icon } from "@hugeicons/core-free-icons";
import { siteConfig, sitePath } from "../lib/site-config";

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
          <Link href="/" aria-label={`${siteConfig.brandName} home`} className="flex items-center gap-2 group">
            <Image
              src={sitePath("/paidup_icon.svg")}
              alt={`${siteConfig.brandName} mascot`}
              width={54}
              height={44}
              className="h-9 w-auto object-contain sm:h-8 transition-transform group-hover:scale-105"
              priority
            />
            <span aria-hidden="true" className="hidden text-lg font-medium tracking-tight text-black sm:inline">
              /
            </span>
            <span className="hidden text-xl font-semibold tracking-tight text-black sm:inline sm:text-2xl">
              Is It Real?
            </span>
          </Link>
        </div>

        {/* ── Right: Get Started ── */}
        <div className="flex items-center justify-end gap-3 min-w-0 sm:min-w-[120px]">
          <Link
            href="/portal/sign-in"
            className="flex h-10 w-10 items-center justify-center text-black hover:text-neutral-700 transition-colors text-sm font-semibold sm:h-12 sm:w-auto sm:rounded-full sm:bg-black sm:px-7 sm:py-0 sm:text-white sm:hover:bg-neutral-800 sm:hover:text-white"
            aria-label="Get Started"
            title="Get Started"
          >
            <HugeiconsIcon
              icon={Login02Icon}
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
