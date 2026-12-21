import type { Metadata } from "next";
import Link from "next/link";
import { AskAvaBanner } from "@/components/AskAvaBanner";
import { SiteFooter } from "@/components/SiteFooter";
import { SquiggleUnderline } from "@/components/SquiggleUnderline";
import { BLOG_POSTS } from "@/lib/blog-posts";
import { ogImage, siteConfig } from "@/lib/site-config";

const title = "WhatsApp Scam Checks and Online Safety Guides";
const description = "Practical answers to common questions about suspicious WhatsApp links, fake grant messages, bank alerts, phishing, and checking screenshots with Ava.";

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: `${siteConfig.url}/blogs` },
  openGraph: {
    type: "website",
    url: `${siteConfig.url}/blogs`,
    siteName: siteConfig.brandName,
    locale: "en_NG",
    title,
    description,
    images: [ogImage],
  },
  twitter: {
    card: "summary_large_image",
    site: siteConfig.author.x,
    creator: siteConfig.author.x,
    title,
    description,
    images: [{ url: ogImage.url, alt: ogImage.alt, width: ogImage.width, height: ogImage.height, type: ogImage.type }],
  },
};

const breadcrumbJsonLd = {
  "@context": "https://schema.org",
  "@type": "BreadcrumbList",
  itemListElement: [
    { "@type": "ListItem", position: 1, name: "Home", item: siteConfig.url },
    { "@type": "ListItem", position: 2, name: "WhatsApp safety guides", item: `${siteConfig.url}/blogs` },
  ],
};

export default function BlogsPage() {
  return (
    <>
    <main className="min-h-[70vh] bg-[#f7f7f7] px-4 pb-6 pt-14 sm:px-6 sm:pb-8 sm:pt-20">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd).replace(/</g, "\\u003c") }}
      />
      <div className="mx-auto max-w-5xl">
        <header className="mx-auto max-w-3xl text-center">
          <span className="hero-live-badge mb-5 sm:mb-6 inline-flex items-center rounded-full px-4 py-2.5 text-[15px] leading-5 font-semibold text-[#2f2d2d]">
            Ava&apos;s field notes
          </span>
          <h1 className="text-4xl leading-[1.12] tracking-tight text-[#2f2d2d] sm:text-6xl" style={{ fontFamily: "var(--font-lora), Georgia, serif" }}>
            Real answers for{" "}
            <SquiggleUnderline halfCycles={30} textClassName="text-[#2f2d2d]">
              WhatsApp scams.
            </SquiggleUnderline>
          </h1>
          <p className="mx-auto mt-5 max-w-2xl text-base leading-relaxed text-neutral-600 sm:text-lg">
            Clear, practical guides for checking suspicious links, grant messages, bank alerts, and screenshots before you act or share.
          </p>
        </header>

        <section aria-label="WhatsApp scam and safety articles" className="mt-12 grid gap-4 sm:mt-16 sm:grid-cols-2">
          {BLOG_POSTS.map((post) => (
            <article key={post.slug} className="flex h-full flex-col rounded-3xl bg-white p-6 sm:p-8">
              <h2 className="text-[1.65rem] leading-[1.2] tracking-tight text-[#2f2d2d] sm:text-[1.9rem]" style={{ fontFamily: "var(--font-lora), Georgia, serif" }}>
                <Link className="decoration-[#00965e] decoration-2 underline-offset-4 hover:underline" href={`/blogs/${post.slug}`}>
                  {post.title}
                </Link>
              </h2>
              <p className="mt-4 flex-1 text-sm leading-6 text-neutral-600 sm:text-base">{post.excerpt}</p>
              <div className="mt-5 flex flex-wrap gap-2">
                {post.tags.map((tag) => (
                  <span key={tag} className="rounded-full bg-[#f7f7f7] p-2.5 text-xs font-medium text-neutral-600">{tag}</span>
                ))}
              </div>
              <div className="mt-6 flex items-center justify-between border-t border-neutral-100 pt-4 text-xs text-neutral-500 sm:text-sm">
                <span>{post.readingMinutes} min read · Updated {post.updatedAt}</span>
                <Link className="font-semibold text-[#2f2d2d] hover:text-[#00965e]" href={`/blogs/${post.slug}`} aria-label={`Read: ${post.title}`}>
                  Read guide →
                </Link>
              </div>
            </article>
          ))}
        </section>

      </div>
      <div className="mt-8 -mx-4 sm:mt-12 sm:-mx-6">
        <AskAvaBanner id="blog-ask-ava" />
      </div>
    </main>
    <SiteFooter />
    </>
  );
}
