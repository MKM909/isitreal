import type { ReactNode } from "react";

function squigglePath(halfCycles: number) {
  let path = "M 0 6";
  for (let index = 0; index < halfCycles; index += 1) {
    const x = index * 12.5;
    const y = index % 2 === 0 ? 1 : 11;
    path += ` C ${x + 3} ${y},${x + 9} ${y},${x + 12.5} 6`;
  }
  return path;
}

export function SquiggleUnderline({
  children,
  halfCycles,
  textClassName = "text-[#00965e]",
}: {
  children: ReactNode;
  halfCycles: number;
  textClassName?: string;
}) {
  return (
    <span className={`relative inline-block ${textClassName}`}>
      {children}
      <svg
        className="pointer-events-none absolute overflow-visible"
        style={{ left: "-1%", bottom: "-0.02em", width: "102%", height: "0.32em" }}
        viewBox={`0 0 ${halfCycles * 12.5} 12`}
        fill="none"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <path
          d={squigglePath(halfCycles)}
          stroke="#00e676"
          strokeWidth="4.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}
