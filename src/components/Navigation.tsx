"use client";

import React, { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { APP_NAME } from "../lib/config";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  Home05Icon,
  ContentWritingIcon,
  Archive02Icon,
  Settings01Icon,
  Message01Icon,
} from "@hugeicons/core-free-icons";
import { siteConfig } from "../lib/site-config";

export const Navigation: React.FC = () => {
  const pathname = usePathname();
  const [hoveredTab, setHoveredTab] = useState<string | null>(null);

  const navItems = [
    { id: "home", href: "/", label: "Home", icon: Home05Icon },
    { id: "editor", href: "/app", label: "Editor", icon: ContentWritingIcon },
    { id: "documents", href: "/app/documents", label: "My Docs", icon: Archive02Icon },
    { id: "settings", href: "/app/settings", label: "Settings", icon: Settings01Icon },
  ];

  const getIsActive = (id: string, href: string) => {
    if (id === "home") return pathname === "/";
    if (id === "editor") return pathname === "/app" || (pathname.startsWith("/app") && !pathname.startsWith("/app/documents") && !pathname.startsWith("/app/settings"));
    if (id === "documents") return pathname.startsWith("/app/documents");
    if (id === "settings") return pathname.startsWith("/app/settings");
    return pathname === href;
  };

  const activeTabId = navItems.find((item) => getIsActive(item.id, item.href))?.id || "home";
  const expandedTabId = hoveredTab || activeTabId;

  return (
    <header
      className="sticky -top-1 sm:top-0 z-40 w-full bg-white pt-2 sm:pt-3 pb-0 before:content-[''] before:absolute before:inset-x-0 before:bottom-full before:h-12 before:bg-white"
      style={{ fontFamily: "var(--font-inter), sans-serif" }}
    >
      <div className="relative mx-auto flex h-14 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">

        {/* ── Left: Brand ── */}
        <div className="flex items-center min-w-0 sm:min-w-[120px]">
          <Link href="/" className="flex items-center gap-2 group">
            <Image
              src="/paidup_icon.svg"
              alt={APP_NAME}
              width={26}
              height={22}
              className="h-6 w-auto object-contain transition-transform group-hover:scale-105"
              priority
            />
            <span className="text-black font-normal text-sm select-none">/</span>
            <span className="text-sm font-semibold tracking-tight text-black">
              {APP_NAME}
            </span>
          </Link>
        </div>

        {/* ── Center: Fixed-size Parent Pill (Floating bottom on mobile, centered header on desktop) ── */}
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 md:absolute md:bottom-auto md:top-1/2 md:-translate-y-1/2 md:z-auto">
          <nav
            className="w-[252px] flex items-center gap-2 rounded-full bg-[#f4f4f5] p-1.5 select-none shadow-lg shadow-black/10 border border-black/5 md:shadow-none md:border-transparent"
            onMouseLeave={() => setHoveredTab(null)}
            aria-label="Main Navigation"
          >
            {navItems.map((item) => {
              const isActive = getIsActive(item.id, item.href);
              const isExpanded = expandedTabId === item.id;

              return (
                <Link
                  key={item.id}
                  href={item.href}
                  onMouseEnter={() => setHoveredTab(item.id)}
                  className={`relative flex h-9 items-center rounded-full overflow-hidden transition-[width,background-color,color,box-shadow] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                    isActive
                      ? "bg-black text-white"
                      : "bg-white text-slate-700 shadow-[0_1px_2px_rgba(0,0,0,0.04)] hover:text-black hover:shadow-xs"
                  } ${
                    isExpanded
                      ? "w-[108px] px-3 justify-center gap-1.5"
                      : "w-[36px] justify-center"
                  }`}
                  title={item.label}
                >
                  <HugeiconsIcon
                    icon={item.icon}
                    size={17}
                    strokeWidth={1.8}
                    className="shrink-0"
                  />
                  <span
                    className={`overflow-hidden transition-[max-width,opacity] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] font-medium text-xs sm:text-sm whitespace-nowrap ${
                      isExpanded
                        ? "max-w-[70px] opacity-100"
                        : "max-w-0 opacity-0"
                    }`}
                  >
                    {item.label}
                  </span>
                </Link>
              );
            })}
          </nav>
        </div>

        {/* ── Right: Message Ava ── */}
        <div className="flex items-center justify-end gap-3 min-w-0 sm:min-w-[120px]">
          <Link
            href={siteConfig.whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-center text-black hover:text-neutral-700 transition-colors p-2 sm:p-0 sm:rounded-full sm:bg-black sm:text-white sm:hover:bg-neutral-800 sm:hover:text-white sm:px-5 sm:py-2 text-sm font-semibold"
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
              Message Ava
            </span>
          </Link>
        </div>
      </div>
    </header>
  );
};
