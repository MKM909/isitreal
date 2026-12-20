import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono, Instrument_Serif, Inter, Lora, Poppins } from "next/font/google";
import "./globals.css";
import { SiteNavGate } from "@/components/SiteNavGate";
import { Navigation } from "../components/Navigation";
import { ogImage, seoDescription, siteConfig } from "../lib/site-config";
import Script from "next/script";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const instrumentSerif = Instrument_Serif({
  variable: "--font-display",
  subsets: ["latin"],
  weight: "400",
});

const lora = Lora({
  variable: "--font-lora",
  subsets: ["latin"],
  weight: "variable",
});

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

const poppins = Poppins({
  variable: "--font-poppins",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800", "900"],
});

const title = "Is It Real? | AI Fact-Checker & Scam Detector on WhatsApp";
const shortDescription =
  "Forward Ava a suspicious message, link or claim on WhatsApp. She checks real sources and tells you if it's real, fake or a scam, and what to do next.";

export const metadata: Metadata = {
  metadataBase: new URL(siteConfig.url),
  title: {
    default: title,
    template: `%s | ${siteConfig.name}`,
  },
  description: seoDescription,
  applicationName: siteConfig.name,
  authors: [{ name: siteConfig.author.name, url: siteConfig.author.url }],
  creator: siteConfig.author.name,
  publisher: siteConfig.author.name,
  category: "technology",
  keywords: [
    "Is It Real",
    "Ask Ava",
    "AI fact checker",
    "WhatsApp fact checker",
    "scam checker Nigeria",
    "fake news checker",
    "fact check Nigeria",
    "verify WhatsApp message",
    "is this link safe",
    "phishing link checker",
    "fake job offer check",
    "fake giveaway check",
    "misinformation Nigeria",
    "OTP scam",
    "BVN scam",
  ],
  alternates: {
    canonical: "/",
    types: {
      "text/plain": [
        { url: "/llms.txt", title: "Machine-Readable Product Index (llms.txt)" },
        { url: "/llms-full.txt", title: "Complete Product Dossier (llms-full.txt)" },
      ],
    },
  },
  openGraph: {
    type: "website",
    url: "/",
    siteName: siteConfig.name,
    title,
    description: shortDescription,
    locale: "en_NG",
    images: [ogImage],
  },
  twitter: {
    card: "summary_large_image",
    title,
    description: shortDescription,
    creator: siteConfig.author.x,
    images: [ogImage.url],
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-video-preview": -1,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: "#f7f7f7",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const umamiWebsiteId = process.env.NEXT_PUBLIC_UMAMI_WEBSITE_ID;

  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} ${instrumentSerif.variable} ${lora.variable} ${inter.variable} ${poppins.variable} h-full antialiased`}>
      <head>
        {umamiWebsiteId && (
          <Script
            src="https://cloud.umami.is/script.js"
            data-website-id={umamiWebsiteId}
            strategy="lazyOnload"
          />
        )}
      </head>
      <body className="min-h-full flex flex-col bg-white text-slate-900">
        <SiteNavGate>
          <Navigation />
        </SiteNavGate>
        <main className="flex-1 flex flex-col">{children}</main>
      </body>
    </html>
  );
}
