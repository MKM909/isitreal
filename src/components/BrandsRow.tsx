"use client";

import React from "react";
import Image from "next/image";
import { sitePath } from "@/lib/site-config";

interface Brand {
  name: string;
  src: string;
  heightClass: string;
  widthClass: string;
}

const BRANDS: Brand[] = [
  {
    name: "Anglo American",
    src: "/brands/anglo-american.png",
    heightClass: "h-[20px] sm:h-[22px]",
    widthClass: "w-[90px] sm:w-[98px]",
  },
  {
    name: "ArcelorMittal",
    src: "/brands/arcelormittal.png",
    heightClass: "h-[24px] sm:h-[26px]",
    widthClass: "w-[58px] sm:w-[63px]",
  },
  {
    name: "Baowu",
    src: "/brands/baowu.png",
    heightClass: "h-[16px] sm:h-[18px]",
    widthClass: "w-[120px] sm:w-[133px]",
  },
  {
    name: "Glencore",
    src: "/brands/glencore.png",
    heightClass: "h-[20px] sm:h-[22px]",
    widthClass: "w-[108px] sm:w-[119px]",
  },
  {
    name: "JFE Steel",
    src: "/brands/jfe-steel.png",
    heightClass: "h-[30px] sm:h-[34px]",
    widthClass: "w-[22px] sm:w-[24px]",
  },
  {
    name: "JSW Steel",
    src: "/brands/jsw-steel.png",
    heightClass: "h-[23px] sm:h-[25px]",
    widthClass: "w-[72px] sm:w-[78px]",
  },
  {
    name: "Vedanta",
    src: "/brands/vedanta.png",
    heightClass: "h-[20px] sm:h-[22px]",
    widthClass: "w-[98px] sm:w-[107px]",
  },
];

export default function BrandsRow() {
  // Repeat each half so there are plenty of logos to fill wide screens
  const group = [...BRANDS, ...BRANDS];

  return (
    <div
      className="brands-row relative w-full overflow-hidden bg-white pt-4 pb-8 sm:pt-6 sm:pb-10 select-none border-b border-slate-100"
      aria-label="Partner brands"
    >
      {/* Left and right edge gradient fades — smooth transition into white background */}
      <div
        className="pointer-events-none absolute left-0 top-0 bottom-0 w-24 sm:w-44 bg-gradient-to-r from-white via-white/80 to-transparent z-10"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute right-0 top-0 bottom-0 w-24 sm:w-44 bg-gradient-to-l from-white via-white/80 to-transparent z-10"
        aria-hidden="true"
      />

      {/* Single animated track that moves as one unified block */}
      <div className="animate-marquee flex items-center">
        {/* First Half */}
        <div className="flex items-center gap-12 sm:gap-16 lg:gap-20 pr-12 sm:pr-16 lg:pr-20 flex-shrink-0">
          {group.map((brand, idx) => (
            <div
              key={`g1-${brand.name}-${idx}`}
              className="flex items-center justify-center flex-shrink-0"
            >
              <Image
                src={sitePath(brand.src)}
                alt={brand.name}
                width={200}
                height={50}
                unoptimized
                className={`object-contain brightness-0 opacity-80 hover:opacity-100 transition-opacity duration-200 ${brand.heightClass} ${brand.widthClass}`}
              />
            </div>
          ))}
        </div>

        {/* Second Half (identical duplicate for seamless 50% loop) */}
        <div
          className="flex items-center gap-12 sm:gap-16 lg:gap-20 pr-12 sm:pr-16 lg:pr-20 flex-shrink-0"
          aria-hidden="true"
        >
          {group.map((brand, idx) => (
            <div
              key={`g2-${brand.name}-${idx}`}
              className="flex items-center justify-center flex-shrink-0"
            >
              <Image
                src={sitePath(brand.src)}
                alt={brand.name}
                width={200}
                height={50}
                unoptimized
                className={`object-contain brightness-0 opacity-80 hover:opacity-100 transition-opacity duration-200 ${brand.heightClass} ${brand.widthClass}`}
              />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
