import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AskAvaBanner } from "@/components/AskAvaBanner";
import { FaqAccordion } from "@/components/Faq";
import { BLOG_POSTS } from "@/lib/blog-posts";
import { siteConfig } from "@/lib/site-config";

type Props = { params: Promise<{ slug: string }> };

export function generateStaticParams() {
  return BLOG_POSTS.map((post) => ({ slug: post.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const post = BLOG_POSTS.find((item) => item.slug === slug);
  if (!post) return { title: "Guide not found" };

  const url = `${siteConfig.url}/blogs/${post.slug}`;
  return {
    title: post.title,
    description: post.description,
    authors: [{ name: siteConfig.author.name, url: siteConfig.author.url }],
    creator: siteConfig.author.name,
    alternates: {
      canonical: url,
      types: { "text/markdown": [{ url: `${url}.md`, title: `${post.title} (Markdown)` }] },
    },
    openGraph: {
      type: "article",
      url,
      siteName: siteConfig.brandName,
      locale: "en_NG",
      title: post.title,
      description: post.description,
      publishedTime: post.publishedAt,
      modifiedTime: post.updatedAt,
      authors: [siteConfig.author.name],
      section: post.tags[0],
      tags: post.tags,
    },
    twitter: {
      card: "summary_large_image",
      site: siteConfig.author.x,
      title: post.title,
      description: post.description,
      creator: siteConfig.author.x,
    },
  };
}

export default async function BlogArticlePage({ params }: Props) {
  const { slug } = await params;
  const post = BLOG_POSTS.find((item) => item.slug === slug);
  if (!post) notFound();

  const url = `${siteConfig.url}/blogs/${post.slug}`;
  const blogPostingJsonLd = {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    "@id": `${url}#article`,
    headline: post.title,
    description: post.description,
    image: [post.image.src],
    datePublished: post.publishedAt,
    dateModified: post.updatedAt,
    mainEntityOfPage: { "@type": "WebPage", "@id": url },
    author: { "@type": "Person", name: siteConfig.author.name, url: siteConfig.author.url },
    publisher: {
      "@type": "Organization",
      "@id": `${siteConfig.url}/#org`,
      name: siteConfig.brandName,
      url: siteConfig.url,
      logo: { "@type": "ImageObject", url: `${siteConfig.url}/paidup_icon.svg` },
    },
    articleSection: post.tags[0],
    citation: post.sources.map((source) => source.url),
    inLanguage: "en-NG",
    keywords: post.tags.join(", "),
  };
  const breadcrumbJsonLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: siteConfig.url },
      { "@type": "ListItem", position: 2, name: "WhatsApp safety guides", item: `${siteConfig.url}/blogs` },
      { "@type": "ListItem", position: 3, name: post.title, item: url },
    ],
  };
  return (
    <main className="min-h-screen bg-[#f7f7f7] px-4 pb-24 pt-8 sm:px-6 sm:pb-32 sm:pt-12">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(blogPostingJsonLd).replace(/</g, "\\u003c") }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd).replace(/</g, "\\u003c") }} />

      <article className="mx-auto max-w-3xl">
        <nav aria-label="Breadcrumb" className="mb-8 text-sm text-neutral-500">
          <Link href="/" className="hover:text-[#00965e]">Home</Link>
          <span className="mx-2" aria-hidden="true">/</span>
          <Link href="/blogs" className="hover:text-[#00965e]">Guides</Link>
          <span className="mx-2" aria-hidden="true">/</span>
          <span className="text-neutral-700">{post.tags[0]}</span>
        </nav>

        <header>
          <div className="flex flex-wrap gap-2">
            {post.tags.map((tag) => <span key={tag} className="rounded-full bg-white px-3 py-1 text-xs font-medium text-neutral-600">{tag}</span>)}
          </div>
          <h1 className="mt-5 text-[2.3rem] leading-[1.1] tracking-tight text-[#2f2d2d] sm:text-6xl" style={{ fontFamily: "var(--font-lora), Georgia, serif" }}>{post.title}</h1>
          <p className="mt-5 text-lg leading-8 text-neutral-600">{post.description}</p>
          <p className="mt-5 text-sm text-neutral-500">
            By <a className="underline decoration-neutral-300 underline-offset-2 hover:text-[#00965e]" href={siteConfig.author.url}>{siteConfig.author.name}</a>
            {" · "}{post.readingMinutes} min read · Published <time dateTime={post.publishedAt}>{post.publishedAt}</time>
            {" · "}Updated <time dateTime={post.updatedAt}>{post.updatedAt}</time>
          </p>
        </header>

        <div className="mt-8 rounded-3xl bg-white p-5 sm:p-7">
          <p className="text-base leading-7 text-[#243b32] sm:text-lg">{post.answer}</p>
        </div>

        <figure className="mx-auto mt-8 w-full max-w-[260px] overflow-hidden rounded-[2rem] border-[6px] border-[#18181b] bg-white shadow-[0_24px_50px_rgba(0,0,0,0.14)] sm:mt-10">
          <Image
            src={post.image.src}
            alt={post.image.alt}
            width={720}
            height={1560}
            unoptimized
            priority
            sizes="260px"
            className="block h-auto w-full"
          />
          <figcaption className="sr-only">Example of Ava checking a WhatsApp message for scam warning signs.</figcaption>
        </figure>

        <div className="mt-10 space-y-10 sm:mt-12 sm:space-y-12">
          {post.sections.map((section) => (
            <section key={section.heading} aria-labelledby={`section-${post.slug}-${slugify(section.heading)}`}>
              <h2 id={`section-${post.slug}-${slugify(section.heading)}`} className="text-2xl leading-tight tracking-tight text-[#2f2d2d] sm:text-3xl" style={{ fontFamily: "var(--font-lora), Georgia, serif" }}>{section.heading}</h2>
              {section.paragraphs?.map((paragraph, index) => <p key={index} className="mt-4 text-base leading-7 text-neutral-700">{paragraph}</p>)}
              {section.steps && (
                <ol className="mt-5 list-decimal space-y-3 pl-6 text-base leading-7 text-neutral-700 marker:font-semibold marker:text-[#00965e]">
                  {section.steps.map((step) => <li key={step} className="pl-1">{step}</li>)}
                </ol>
              )}
              {section.bullets && (
                <ul className="mt-5 list-disc space-y-3 pl-6 text-base leading-7 text-neutral-700 marker:text-[#00965e]">
                  {section.bullets.map((bullet) => <li key={bullet} className="pl-1">{bullet}</li>)}
                </ul>
              )}
            </section>
          ))}
        </div>

        <section aria-labelledby="sources-heading" className="mt-10">
          <h2 id="sources-heading" className="text-2xl leading-tight tracking-tight text-[#2f2d2d] sm:text-3xl" style={{ fontFamily: "var(--font-lora), Georgia, serif" }}>Sources and further reading</h2>
          <ul className="mt-4 space-y-3 text-base leading-7">
            {post.sources.map((source) => (
              <li key={source.url}>
                <a href={source.url} target="_blank" rel="noopener noreferrer" className="text-sm font-medium text-[#007b50] underline decoration-[#8bcbb0] underline-offset-4 hover:text-[#005f3d] sm:text-base">{source.title}</a>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="article-faq-heading" className="mt-12 pt-10 sm:mt-16">
          <h2 id="article-faq-heading" className="text-center text-4xl leading-[1.15] tracking-tight text-[#393737] sm:text-5xl lg:text-6xl" style={{ fontFamily: "var(--font-lora), Georgia, serif" }}>Common questions</h2>
          <FaqAccordion items={post.faqs.map(({ question, answer }) => ({ q: question, a: answer }))} />
        </section>

      </article>
      <div className="-mx-4 sm:-mx-6">
        <AskAvaBanner id="article-ask-ava" />
      </div>
      <footer className="mx-auto mt-6 max-w-3xl border-t border-neutral-200 pt-5 text-sm text-neutral-500">
        <p>Guide by Is It Real? Published {post.publishedAt}. Updated {post.updatedAt}.</p>
        <Link href="/blogs" className="mt-4 inline-flex font-semibold text-[#2f2d2d] hover:text-[#00965e]">← More WhatsApp safety guides</Link>
      </footer>
    </main>
  );
}

function slugify(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
}
