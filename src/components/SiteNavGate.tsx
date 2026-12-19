"use client";

import { usePathname } from "next/navigation";

/** Hides the marketing nav inside the signed-in portal, which has its own sidebar. */
export function SiteNavGate({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const inPortalApp = pathname.startsWith("/portal")
    && !pathname.startsWith("/portal/sign-in")
    && !pathname.startsWith("/portal/accept-invitation");
  return inPortalApp ? null : children;
}
