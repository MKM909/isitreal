import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono, Inter, Lora } from "next/font/google";
import "./globals.css";
import { SiteNavGate } from "@/components/SiteNavGate";
import { AgentLinks } from "@/components/AgentLinks";
import { Navigation } from "../components/Navigation";
import { absoluteSiteUrl, ogImage, seoDescription, siteConfig } from "../lib/site-config";
import Script from "next/script";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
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

const title = "Is It Real? WhatsApp Scam Checker for Nigeria";
const shortDescription =
  "Not sure if a WhatsApp message or link is real? Ask Ava for an evidence-based check, scam warning signs, and clear next steps. Free in Nigeria; no app to install.";

export const metadata: Metadata = {
  metadataBase: new URL(siteConfig.url),
  title: {
    default: title,
    template: `%s | ${siteConfig.brandName}`,
  },
  description: seoDescription,
  applicationName: siteConfig.brandName,
  authors: [{ name: siteConfig.author.name, url: siteConfig.author.url }],
  creator: siteConfig.author.name,
  publisher: siteConfig.author.name,
  category: "technology",
  alternates: {
    canonical: siteConfig.url,
    types: {
      "text/plain": [
        { url: absoluteSiteUrl("/llms.txt"), title: "Machine-Readable Product Index (llms.txt)" },
        { url: absoluteSiteUrl("/llms-full.txt"), title: "Complete Product Dossier (llms-full.txt)" },
      ],
    },
  },
  openGraph: {
    type: "website",
    url: siteConfig.url,
    siteName: siteConfig.brandName,
    title,
    description: shortDescription,
    locale: "en_NG",
    images: [ogImage],
  },
  twitter: {
    card: "summary_large_image",
    site: siteConfig.author.x,
    title,
    description: shortDescription,
    creator: siteConfig.author.x,
    images: [{
      url: ogImage.url,
      alt: ogImage.alt,
      width: ogImage.width,
      height: ogImage.height,
      type: ogImage.type,
    }],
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
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} ${lora.variable} ${inter.variable} h-full antialiased`}>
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
        <AgentLinks />
        <SiteNavGate>
          <Navigation />
        </SiteNavGate>
        <main className="flex-1 flex flex-col">{children}</main>
      </body>
    </html>
  );
}
