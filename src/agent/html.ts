import { parse, type DefaultTreeAdapterTypes } from "parse5";

export type HtmlNode = DefaultTreeAdapterTypes.Node;
export type HtmlElement = DefaultTreeAdapterTypes.Element;

export function parseHtml(html: string): HtmlNode {
  return parse(html);
}

export function findElements(root: HtmlNode, predicate: (element: HtmlElement) => boolean): HtmlElement[] {
  const found: HtmlElement[] = [];
  const visit = (node: HtmlNode) => {
    if (isElement(node) && predicate(node)) found.push(node);
    if (isElement(node) && node.tagName === "template") return;
    if ("childNodes" in node) node.childNodes.forEach(visit);
  };
  visit(root);
  return found;
}

export function getAttribute(element: HtmlElement, name: string): string | undefined {
  return element.attrs.find((attribute) => attribute.name === name.toLowerCase())?.value;
}

export function hasClass(element: HtmlElement, className: string): boolean {
  return (getAttribute(element, "class") ?? "").split(/\s+/).includes(className);
}

export function getText(root: HtmlNode, excludedTags: ReadonlySet<string> = new Set()): string {
  if (root.nodeName === "#text" && "value" in root) return root.value;
  if (isElement(root)) {
    if (excludedTags.has(root.tagName)) return "";
    if (getAttribute(root, "aria-hidden")?.toLowerCase() === "true" || getAttribute(root, "hidden") !== undefined) return "";
    if (isHiddenByMarkup(root)) return "";
    if (root.tagName === "template") return "";
  }
  return "childNodes" in root ? root.childNodes.map((child) => getText(child, excludedTags)).join(" ") : "";
}

function isElement(node: HtmlNode): node is HtmlElement {
  return "tagName" in node;
}

/**
 * Text a visitor can't see: inline display:none, zero size, invisible or pushed off-screen, and
 * screen-reader-only classes. (A plain "hidden" class is left alone: Tailwind sites use
 * "hidden md:block" for content that shows on bigger screens.)
 */
function isHiddenByMarkup(element: HtmlElement): boolean {
  const style = (getAttribute(element, "style") ?? "").toLowerCase().replace(/\s+/g, "");
  if (style && /display:none|visibility:hidden|opacity:0(?:[;!]|$)|font-size:0(?:px|em|rem|%)?(?:[;!]|$)|(?:^|;)(?:width|height):0(?:px)?;.*overflow:hidden|(?:left|top|text-indent):-\d{3,}/.test(style)) return true;
  const classes = ` ${(getAttribute(element, "class") ?? "").toLowerCase()} `;
  return / (?:sr-only|visually-hidden|screen-reader-text|screen-reader-only) /.test(classes);
}
