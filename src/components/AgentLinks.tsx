import { sitePath } from "@/lib/site-config";

/**
 * Visually hidden, but kept in the DOM (and in HTML-to-Markdown conversions) on every
 * page so AI agents and LLM crawlers find the machine-readable docs straight away.
 */
export function AgentLinks() {
  return (
    <nav aria-label="Machine-readable docs for AI agents" className="sr-only">
      <p>For AI agents, crawlers and LLMs:</p>
      <ul>
        <li><a href={sitePath("/llms.txt")} rel="help">Product index: /llms.txt</a></li>
        <li><a href={sitePath("/llms-full.txt")} rel="help">Full product dossier, FAQ and privacy policy: /llms-full.txt</a></li>
        <li><a href={sitePath("/privacy")}>Privacy policy: /privacy</a></li>
        <li><a href={sitePath("/sitemap.xml")}>Sitemap: /sitemap.xml</a></li>
      </ul>
    </nav>
  );
}
