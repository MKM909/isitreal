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
    if (root.tagName === "template") return "";
  }
  return "childNodes" in root ? root.childNodes.map((child) => getText(child, excludedTags)).join(" ") : "";
}

function isElement(node: HtmlNode): node is HtmlElement {
  return "tagName" in node;
}
