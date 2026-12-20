import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Private Portal | Is It Real?",
  description: "Investigate claims, review your private case history, and manage your preferences and trusted contacts.",
  robots: { index: false, follow: false },
};

export default function PortalLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return children;
}
