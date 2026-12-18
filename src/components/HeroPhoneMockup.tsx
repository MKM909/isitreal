"use client";

import React from "react";
import Image from "next/image";
import { HugeiconsIcon } from "@hugeicons/react";
import { MoneyBag02Icon, Message01Icon, ShoppingCart02Icon } from "@hugeicons/core-free-icons";

export default function HeroPhoneMockup() {
  return (
    <div
      className="relative mt-8 sm:mt-10 w-full overflow-visible"
      style={{ height: "290px" }}
      aria-hidden="true"
    >
      {/*
        Phone clip wrapper — exactly 290px height with overflow-hidden
        clips the phone chassis, semicircle, and rings cleanly at the bottom edge.
      */}
      <div
        className="relative w-full overflow-hidden"
        style={{ height: "290px" }}
      >
        {/*
          Gradient semicircle — radius 280, center at y=385.
          Apex at y=105px, base at y=385px.
        */}
        <div
          className="absolute left-1/2 -translate-x-1/2 pointer-events-none"
          style={{
            top: "105px",
            width: "560px",
            height: "280px",
            borderRadius: "280px 280px 0 0",
            background:
              "radial-gradient(ellipse at 50% 100%, rgba(74,222,128,0.60) 0%, rgba(74,222,128,0.35) 55%, rgba(148,163,184,0.22) 75%, rgba(148,163,184,0.10) 90%, transparent 100%)",
          }}
        />

        {/*
          Ring 1 — inner. Concentric with semicircle (center y=385).
          Radius 320 (gap 40px from semicircle R=280) → top = 385-320 = 65px, size 640×640.
        */}
        <div
          className="absolute left-1/2 -translate-x-1/2 pointer-events-none"
          style={{
            top: "65px",
            width: "640px",
            height: "640px",
            borderRadius: "50%",
            border: "1.5px solid rgba(74,222,128,0.22)",
            background: "transparent",
          }}
        />

        {/*
          Ring 2 — outer. Concentric with semicircle (center y=385).
          Radius 360 (gap 40px from Ring 1 R=320) → top = 385-360 = 25px, size 720×720.
          Apex remains at the exact y=25px mark without passing it.
        */}
        <div
          className="absolute left-1/2 -translate-x-1/2 pointer-events-none"
          style={{
            top: "25px",
            width: "720px",
            height: "720px",
            borderRadius: "50%",
            border: "1.5px solid rgba(148,163,184,0.18)",
            background: "transparent",
          }}
        />

        {/* Phone chassis — absolutely centered at exactly 50% of wrapper width */}
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[240px] sm:w-[248px] h-[480px]">
          {/* Hardware side buttons (positioned realistically per iPhone reference) */}
          {/* Left rail: Mute/Action switch + Volume Up + Volume Down */}
          <div className="absolute -left-[2.5px] top-[92px] w-[2.5px] h-[22px] bg-[#3a3a3c] rounded-l-[1px]" />
          <div className="absolute -left-[2.5px] top-[126px] w-[2.5px] h-[38px] bg-[#3a3a3c] rounded-l-[1px]" />
          <div className="absolute -left-[2.5px] top-[174px] w-[2.5px] h-[38px] bg-[#3a3a3c] rounded-l-[1px]" />

          {/* Right rail: Power button */}
          <div className="absolute -right-[2.5px] top-[120px] w-[2.5px] h-[52px] bg-[#3a3a3c] rounded-r-[1px]" />

          {/* Outer Phone Frame — dark chassis with side bezels */}
          <div className="w-full h-full bg-[#18181b] rounded-t-[2.75rem] rounded-b-none p-[7px] pb-0 flex flex-col">
            {/* Speaker micro-slit at top rim */}
            <div className="absolute top-[3px] left-1/2 -translate-x-1/2 w-10 h-[3px] bg-[#2c2c2e] rounded-full z-30" />

            {/* Inner Screen */}
            <div className="relative w-full h-full bg-[#fbd5e4] rounded-t-[2.35rem] rounded-b-none overflow-hidden border border-slate-200/60 border-b-0 flex flex-col select-none">
              {/* Phone Screen Image */}
              <div className="absolute top-0 left-0 w-full h-[283px]">
                <Image
                  src="/phone-screen.png"
                  alt="App preview"
                  fill
                  unoptimized
                  className="object-cover object-top"
                  priority
                />
              </div>

              {/* Dynamic Island */}
              <div className="absolute left-1/2 -translate-x-1/2 top-2 z-10 w-[72px] h-[21px] bg-black rounded-full flex items-center justify-end pr-2 gap-1 shadow-sm pointer-events-none">
                <div className="w-[7px] h-[7px] rounded-full bg-[#0a0a0f] ring-[0.5px] ring-zinc-700" />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ── Floating Stationary Stats & Items (Raised to flank CTA buttons per reference) ── */}

      {/* 1. Top-Left: Product card — raised above ratings pill, no border, no shadow */}
      <div className="absolute right-[calc(50%+228px)] lg:right-[calc(50%+265px)] -top-[26px] lg:-top-[34px] w-[132px] lg:w-[148px] h-[132px] lg:h-[148px] rounded-2xl overflow-hidden hidden md:flex flex-col select-none pointer-events-none z-20 transition-all">
        <Image
          src="/birch-sun-serum.webp"
          alt="Birch Sun Serum preview"
          fill
          unoptimized
          className="object-cover object-center"
        />
        {/* 2:01 badge in top-left */}
        <div className="absolute top-2.5 left-2.5 z-10 bg-white text-black text-[9px] font-bold px-2 py-0.5 rounded-full shadow-2xs">
          2:01
        </div>
      </div>

      {/* 2. Left Middle: Soft pink pill with 5 rounded-point SVG stars — flat, no shadow, compact padding */}
      <div className="absolute right-[calc(50%+218px)] lg:right-[calc(50%+245px)] top-[136px] lg:top-[144px] rounded-full bg-[#ffbefd] px-2 py-1 shadow-none border-0 hidden md:flex items-center gap-[2.5px] select-none pointer-events-none z-30 transition-all">
        {[...Array(5)].map((_, i) => (
          <svg key={i} className="w-[19px] h-[19px] flex-shrink-0" viewBox="0 0 24 24">
            {/* 5-pointed star with smoothly curved outer tips and inner valleys (zero sharp points) */}
            <path
              d="M 10.25 5.53 Q 12.00 2.50 13.75 5.53 L 14.26 6.41 Q 15.06 7.79 16.62 8.13 L 17.61 8.34 Q 21.04 9.06 18.69 11.67 L 18.02 12.42 Q 16.95 13.61 17.11 15.20 L 17.22 16.20 Q 17.58 19.69 14.39 18.26 L 13.46 17.85 Q 12.00 17.20 10.54 17.85 L 9.61 18.26 Q 6.42 19.69 6.78 16.20 L 6.89 15.20 Q 7.05 13.61 5.98 12.42 L 5.31 11.67 Q 2.96 9.06 6.39 8.34 L 7.38 8.13 Q 8.94 7.79 9.74 6.41 Z"
              fill="#111"
            />
          </svg>
        ))}
      </div>

      {/* 3. Bottom-Left: Yellow stats card — clean flat, no shadow, no border, scaled down proportionally */}
      <div className="absolute right-[calc(50%+260px)] lg:right-[calc(50%+295px)] top-[188px] lg:top-[196px] w-[164px] lg:w-[180px] rounded-[14px] bg-[#fde963] px-3.5 py-3.5 hidden md:flex items-center gap-4 select-none pointer-events-none z-20 transition-all overflow-visible">
        {/* 4-bar chart — uniform small gaps, warm dark bars, matching reference heights */}
        <div className="flex items-end flex-shrink-0" style={{ gap: "3.5px", height: "42px" }}>
          {/* bar1: medium ~52% */}
          <div className="w-[9.5px] h-[18px] bg-[#1c0f00] rounded-[2.5px]" />
          {/* bar2: tallest ~100% */}
          <div className="w-[9.5px] h-[34px] bg-[#1c0f00] rounded-[2.5px]" />
          {/* bar3: short ~30% */}
          <div className="w-[9.5px] h-[9px] bg-[#1c0f00] rounded-[2.5px]" />
          {/* bar4: medium-tall ~72% */}
          <div className="w-[9.5px] h-[22px] bg-[#1c0f00] rounded-[2.5px]" />
        </div>
        {/* Right: "Engagement" label stacked above "40% ●", left-aligned */}
        <div className="flex flex-col items-start">
          <span className="pb-1.5 text-[9px] font-medium text-black/50 leading-none mb-1">Engagement</span>
          <div className="flex items-center gap-1.5">
            <span
              className="text-[24px] lg:text-[26px] font-normal text-black tracking-tight leading-none"
              style={{ fontFamily: "var(--font-inter), Inter, sans-serif" }}
            >
              40%
            </span>
            {/* Filled circle with straight-up triangle arrow — matches reference */}
            <svg className="w-[17px] h-[17px] flex-shrink-0" viewBox="0 0 20 20">
              <circle cx="10" cy="10" r="10" fill="#1c0f00" />
              <polygon points="10,6.5 14,13.5 6,13.5" fill="white" />
            </svg>
          </div>
        </div>
      </div>

      {/* 4. Top-Right: Warm amber card — matches brown perfume bottle product */}
      <div className="absolute left-[calc(50%+196px)] lg:left-[calc(50%+235px)] -top-[32px] lg:-top-[40px] w-[188px] lg:w-[214px] h-[104px] lg:h-[116px] rounded-2xl bg-[#fde8c8] p-3 hidden md:flex items-center justify-between overflow-hidden select-none pointer-events-none z-20 transition-all">
        {/* Equal gap between all 3 rows — no mt-auto */}
        <div className="flex flex-col justify-between h-full">
          {/* Large "8" + small "items" inline with Poppins font */}
          <div
            className="flex items-baseline gap-1 leading-none"
            style={{ fontFamily: "var(--font-inter), Inter, sans-serif" }}
          >
            <span className="text-[34px] lg:text-[38px] font-normal text-black leading-none">8</span>
            <span className="text-[9px] lg:text-[10px] font-medium text-black">items</span>
          </div>
          <span className="text-[8px] font-medium text-black/60">
            Sold this week
          </span>
          {/* Pill — equal padding all around */}
          <span className="inline-flex items-center justify-center bg-white rounded-full p-2 text-[10px] font-bold text-black w-fit leading-none">
            $12
          </span>
        </div>
        {/* Real product image — reduced height to fit card */}
        <div className="relative w-[54px] lg:w-[62px] h-[80px] lg:h-[90px] flex-shrink-0 rotate-[10deg]">
          <Image
            src="/perfume-brown.png"
            alt="Perfume bottle"
            fill
            unoptimized
            className="object-contain object-center"
          />
        </div>
      </div>

      {/* 5. Bottom-Right: Social card — padded frame, rounded photo, tooltip + icons */}
      <div className="absolute left-[calc(50%+275px)] lg:left-[calc(50%+308px)] top-[108px] lg:top-[116px] w-[146px] lg:w-[164px] h-[130px] lg:h-[144px] rounded-2xl bg-white border border-slate-200 hidden md:flex flex-col pl-[5px] pr-[5px] pb-[5px] pt-[5px] gap-[10px] select-none pointer-events-none z-20 transition-all" style={{ boxShadow: "0 8px 32px rgba(0,0,0,0.07)" }}>
        {/* Photo with rounded corners — fills most of card */}
        <div className="relative w-full flex-1 rounded-[11px] overflow-hidden min-h-0">
          <Image
            src="/influencer-card.jpg"
            alt="Influencer"
            fill
            unoptimized
            className="object-cover object-top"
          />
        </div>
        {/* Bottom action row: icons, with tooltip floating directly above $ */}
        <div className="relative flex items-center gap-[9px] flex-shrink-0 px-[2px]">
          {/* Money bag icon column — tooltip centered above it */}
          <div className="flex flex-col items-center">
            {/* 1.5k tooltip — reduced border radius, tail pointing down */}
            <div className="absolute -top-[22px] flex flex-col items-center">
              <div className="bg-[#1a1a1a] text-white text-[9px] font-bold px-[8px] py-[5px] rounded-[5px] leading-none whitespace-nowrap shadow-sm">
                1.5k
              </div>
              <div
                className="w-0 h-0"
                style={{
                  borderLeft: "5px solid transparent",
                  borderRight: "5px solid transparent",
                  borderTop: "5px solid #1a1a1a",
                }}
              />
            </div>
            <HugeiconsIcon icon={MoneyBag02Icon} size={14} color="#ef4444" strokeWidth={1.5} />
          </div>
          {/* Chat */}
          <HugeiconsIcon icon={Message01Icon} size={13} color="#94a3b8" strokeWidth={1.5} />
          {/* Shopping cart */}
          <HugeiconsIcon icon={ShoppingCart02Icon} size={13} color="#94a3b8" strokeWidth={1.5} />
        </div>
      </div>
    </div>
  );
}
