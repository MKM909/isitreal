import Link from "next/link";
import { siteConfig, sitePath } from "@/lib/site-config";

const link = "underline-offset-2 hover:text-neutral-700 hover:underline";

export function SiteFooter() {
  return (
    <footer className="mt-auto bg-[#f7f7f7] pt-0 pb-10 text-xs text-neutral-500">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="border-t border-neutral-200 pt-6 text-center">
          <p className="mx-auto max-w-3xl leading-relaxed">
            Is It Real? WhatsApp scam checker helps you assess messages, images, links, and claims. Verify important details with official sources.
            {" "}Read our <Link href="/privacy" className={`text-neutral-600 underline ${link}`}>privacy policy</Link>.
          </p>
          <p className="mt-3">© 2026 Is It Real? All rights reserved.</p>
          <p className="mt-2 flex flex-wrap items-center justify-center gap-x-3 gap-y-1">
            <span>
              Built by <a href={siteConfig.author.url} className={link}>{siteConfig.author.name}</a>
            </span>
            <span aria-hidden>·</span>
            <Link href="/privacy" className={link}>Privacy</Link>
            <span aria-hidden>·</span>
            <Link href="/blogs" className={link}>Safety guides</Link>
            <span aria-hidden>·</span>
            <Link href="/how-we-check" className={link}>How Ava checks</Link>
            <span aria-hidden>·</span>
            <Link href="/about" className={link}>About</Link>
            <span aria-hidden>·</span>
            <Link href="/contact" className={link}>Contact</Link>
            <span aria-hidden>·</span>
            <a href={sitePath("/llms.txt")} title="Machine-readable product index for AI agents" className={link}>llms.txt</a>
          </p>
        </div>
      </div>
    </footer>
  );
}
