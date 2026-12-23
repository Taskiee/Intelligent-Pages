"use client";

import DOMPurify from "dompurify";
import type { DocElement, DocPage, OutlineItem } from "./model";
import { isCaptionText, linkElements } from "./model";
import { looksLikeEquation } from "./pdfStructure";

/** DOC, DOCX and EPUB have no fixed pages, so they are paged at about this many characters. */
const PAGE_CHARS = 1800;

export type FlowBook = { pages: DocPage[]; outline: OutlineItem[]; notices: string[]; dispose: () => void };
type Block = Omit<DocElement, "id">;

export async function readDocx(data: ArrayBuffer): Promise<FlowBook> {
  const [{ default: JSZip }, mammoth] = await Promise.all([import("jszip"), import("mammoth")]);
  const zip = await JSZip.loadAsync(data).catch(() => {
    throw new Error("This Word file is damaged or password-protected. Open it in Word, save a new copy, then upload that.");
  });
  const notices: string[] = [];
  const entry = zip.file("word/document.xml");
  if (!entry) throw new Error("This file isn't a valid Word document.");
  const xml = await entry.async("string");
  if (/<(c|cx):chart\b|<c:chart/.test(xml))
    notices.push("This document has Word charts, which can't be shown here. To see them, save it as a PDF and upload that.");
  let input = data;
  if (/<m:oMath\b/.test(xml)) {
    zip.file("word/document.xml", inlineEquations(xml));
    input = await zip.generateAsync({ type: "arraybuffer" });
  }
  const { value } = await mammoth.convertToHtml({ arrayBuffer: input }, { styleMap: ["u => u", "p[style-name='Title'] => h1:fresh", "p[style-name='Subtitle'] => h3:fresh", "p[style-name='Caption'] => p.caption:fresh"] });
  return paginate(htmlToBlocks(value), notices);
}

/** Legacy .doc text, extracted on the server. The format gives us text without its layout. */
export function readPlainText(text: string): FlowBook {
  const blocks: Block[] = [];
  text.replace(/\r\n?/g, "\n").split(/\n+/).forEach((line) => {
    // Table cells come through separated by tabs. Neighbouring rows form one table.
    const cells = line.replace(/\t+$/, "").split("\t").map((c) => c.trim());
    const last = blocks[blocks.length - 1];
    if (cells.length > 1 && cells.filter(Boolean).length > 1) {
      if (last?.rows && last.rows[0].length === cells.length) last.rows.push(cells);
      else blocks.push({ type: "table", text: "", rows: [cells], hasHeader: true });
      return;
    }
    const t = line.replace(/\s+/g, " ").trim();
    if (!t) return;
    const heading = t.length < 90 && !/[.;,:!?]$/.test(t) && /^([A-Z0-9]|Chapter)/.test(t) && t.split(" ").length <= 12;
    blocks.push({ type: isCaptionText(t) ? "caption" : heading ? "heading" : "paragraph", text: t, ...(heading ? { level: 2 } : {}), html: heading ? `<h2>${esc(t)}</h2>` : `<p>${esc(t)}</p>` });
  });
  blocks.forEach((b) => {
    if (!b.rows) return;
    b.text = b.rows.map((r) => r.join(" | ")).join("\n");
    b.hasHeader = b.rows.length > 1;
    b.html = `<table>${b.rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join("")}</tr>`).join("")}</table>`;
  });
  return paginate(blocks, ["Older .doc files give up their text but not their layout or pictures. Save it as .docx or PDF to keep those."]);
}

export async function readEpub(data: ArrayBuffer): Promise<FlowBook> {
  const { default: JSZip } = await import("jszip");
  const zip = await JSZip.loadAsync(data).catch(() => {
    throw new Error("This EPUB is damaged and can't be opened.");
  });
  const xml = async (path: string) => {
    const file = zip.file(path);
    if (!file) throw new Error("This EPUB is missing files it needs and can't be opened.");
    return new DOMParser().parseFromString(await file.async("string"), "application/xml");
  };
  const encryption = await zip.file("META-INF/encryption.xml")?.async("string");
  if (encryption && /xmlenc#aes|adept|fairplay/i.test(encryption))
    throw new Error("This EPUB is copy-protected (DRM), so its text can't be read. Try a DRM-free copy.");

  const opfPath = byName(await xml("META-INF/container.xml"), "rootfile")[0]?.getAttribute("full-path");
  if (!opfPath) throw new Error("This EPUB has no contents file and can't be opened.");
  const opf = await xml(opfPath);
  const items = new Map(byName(opf, "item").map((i) => [i.getAttribute("id")!, i]));
  const urls: string[] = [];
  const blocks: Block[] = [];

  for (const ref of byName(opf, "itemref")) {
    if (ref.getAttribute("linear") === "no") continue;
    const item = items.get(ref.getAttribute("idref") ?? "");
    const href = item?.getAttribute("href");
    if (!href || /\bnav\b/.test(item?.getAttribute("properties") ?? "")) continue;
    const path = resolvePath(opfPath, href);
    const file = zip.file(path);
    if (!file) continue;
    const dom = new DOMParser().parseFromString(await file.async("string"), "text/html");
    for (const img of Array.from(dom.querySelectorAll("img, image"))) {
      const src = img.getAttribute("src") ?? img.getAttribute("href") ?? img.getAttribute("xlink:href");
      const asset = src && !/^(data|https?):/.test(src) ? zip.file(resolvePath(path, src)) : null;
      if (!asset) {
        img.remove();
        continue;
      }
      const type = /\.svg$/i.test(asset.name) ? "image/svg+xml" : /\.png$/i.test(asset.name) ? "image/png" : /\.gif$/i.test(asset.name) ? "image/gif" : "image/jpeg";
      const url = URL.createObjectURL(new Blob([await asset.async("arraybuffer")], { type }));
      urls.push(url);
      const plain = dom.createElement("img");
      plain.setAttribute("src", url);
      plain.setAttribute("alt", img.getAttribute("alt") ?? "");
      (img.closest("svg") ?? img).replaceWith(plain);
    }
    blocks.push(...htmlToBlocks(dom.body.innerHTML));
  }
  if (!blocks.length) throw new Error("No readable text was found in this EPUB.");
  const book = paginate(blocks, []);
  return { ...book, dispose: () => urls.forEach((u) => URL.revokeObjectURL(u)) };
}

const byName = (doc: Document, name: string) => Array.from(doc.getElementsByTagNameNS("*", name));

function resolvePath(from: string, to: string) {
  const parts = from.split("/").slice(0, -1);
  decodeURIComponent(to.split("#")[0]).split("/").forEach((p) => (p === ".." ? parts.pop() : p !== "." && parts.push(p)));
  return parts.join("/");
}

// ── HTML to elements ────────────────────────────────────────────────────────

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function cleanHtml(html: string) {
  return DOMPurify.sanitize(html, {
    ALLOWED_TAGS: ["h1", "h2", "h3", "h4", "h5", "h6", "p", "br", "b", "strong", "i", "em", "u", "s", "sub", "sup", "span", "ul", "ol", "li", "table", "thead", "tbody", "tfoot", "tr", "td", "th", "blockquote", "pre", "code", "img", "figure", "figcaption", "hr", "caption"],
    ALLOWED_ATTR: ["src", "alt", "colspan", "rowspan", "start", "class"],
    ALLOWED_URI_REGEXP: /^(?:blob:|data:image\/)/i,
  });
}

function htmlToBlocks(html: string): Block[] {
  const root = document.createElement("template");
  root.innerHTML = cleanHtml(html);
  const out: Block[] = [];
  const textOf = (el: Element) => (el.textContent ?? "").replace(/\s+/g, " ").trim();

  const figure = (img: Element) => out.push({ type: "figure", text: img.getAttribute("alt") ?? "", html: img.outerHTML });
  const walk = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const t = (node.textContent ?? "").replace(/\s+/g, " ").trim();
      if (t) out.push({ type: "paragraph", text: t, html: `<p>${esc(t)}</p>` });
      return;
    }
    if (!(node instanceof Element)) return;
    const tag = node.tagName.toLowerCase();
    if (tag === "img") return void figure(node);
    if (/^h[1-6]$/.test(tag)) {
      node.querySelectorAll("img").forEach(figure);
      const t = textOf(node);
      if (t) out.push({ type: "heading", level: Number(tag[1]), text: t, html: `<${tag}>${node.innerHTML}</${tag}>` });
      return;
    }
    if (tag === "table") {
      const rows = Array.from(node.querySelectorAll("tr")).map((tr) => Array.from(tr.querySelectorAll("td,th")).map(textOf)).filter((r) => r.some(Boolean));
      if (!rows.length) return;
      const width = Math.max(...rows.map((r) => r.length));
      if (width === 1) return void node.querySelectorAll("td,th").forEach((c) => c.childNodes.forEach(walk));
      const first = node.querySelector("tr");
      const numeric = (r: string[]) => r.filter((c) => /^[₹$€£(−-]?\s?[\d.,]+/.test(c)).length;
      const hasHeader = !!first?.querySelector("th") || !!first?.querySelector("strong,b") || (rows.length > 1 && numeric(rows[0]) === 0);
      out.push({ type: "table", rows, hasHeader, text: rows.map((r) => r.join(" | ")).join("\n"), html: `<table>${node.innerHTML}</table>` });
      return;
    }
    if (tag === "ul" || tag === "ol") {
      Array.from(node.children).forEach((li, i) => {
        const nested = Array.from(li.children).filter((c) => /^(ul|ol)$/i.test(c.tagName));
        const own = li.cloneNode(true) as Element;
        own.querySelectorAll("ul,ol").forEach((n) => n.remove());
        const t = textOf(own);
        const mark = tag === "ol" ? `${Number(node.getAttribute("start") ?? 1) + i}. ` : "• ";
        if (t) out.push({ type: "list_item", text: mark + t, html: `<${tag}${tag === "ol" ? ` start="${i + 1}"` : ""}><li>${own.innerHTML}</li></${tag}>` });
        nested.forEach(walk);
      });
      return;
    }
    if (tag === "p" || tag === "figcaption" || tag === "pre" || tag === "blockquote" && !node.querySelector("p")) {
      const images = Array.from(node.querySelectorAll("img"));
      images.forEach((img) => {
        figure(img);
        img.remove();
      });
      const t = textOf(node);
      if (!t) return;
      const type = tag === "figcaption" || node.classList.contains("caption") || (isCaptionText(t) && t.length < 200) ? "caption" : looksLikeEquation(t) ? "equation" : "paragraph";
      out.push({ type, text: t, html: `<p>${node.innerHTML}</p>` });
      return;
    }
    const inlineOnly = !node.querySelector("p,h1,h2,h3,h4,h5,h6,table,ul,ol,img,blockquote,figure,pre,figcaption") && !/^(hr|br)$/.test(tag);
    if (inlineOnly) {
      const t = textOf(node);
      if (t) out.push({ type: "paragraph", text: t, html: `<p>${node.innerHTML}</p>` });
      return;
    }
    node.childNodes.forEach(walk);
  };
  root.content.childNodes.forEach(walk);
  return out;
}

export function paginate(blocks: Block[], notices: string[]): FlowBook {
  if (!blocks.some((b) => b.text || b.type === "figure")) throw new Error("No readable text was found in this file.");
  const pages: DocPage[] = [];
  const outline: OutlineItem[] = [];
  let current: DocElement[] = [];
  let size = 0;
  const flush = () => {
    if (current.length) pages.push({ pageNumber: pages.length + 1, elements: linkElements(current), source: "native" });
    current = [];
    size = 0;
  };
  blocks.forEach((b) => {
    const weight = b.type === "figure" ? 600 : b.text.length;
    const chapter = b.type === "heading" && (b.level ?? 9) <= 2 && size > PAGE_CHARS * 0.35;
    const lastIsHeading = current[current.length - 1]?.type === "heading";
    if (chapter || (size + weight > PAGE_CHARS * 1.25 && size > PAGE_CHARS * 0.4 && !lastIsHeading)) flush();
    const id = `p${pages.length + 1}_e${current.length + 1}`;
    current.push({ ...b, id });
    if (b.type === "heading" && (b.level ?? 9) <= 3) outline.push({ title: b.text, page: pages.length + 1, level: b.level ?? 2, elementId: id });
    size += weight;
  });
  flush();
  return { pages, outline, notices, dispose: () => {} };
}

// ── Word equations ──────────────────────────────────────────────────────────

/** Word equations are skipped by the converter, so they are written out as text first. */
function inlineEquations(xml: string): string {
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
  const child = (el: Element, name: string) => Array.from(el.children).find((c) => c.localName === name);
  const wrap = (s: string) => (/^[\w.]+$/.test(s) ? s : `(${s})`);
  const read = (el: Element | undefined): string => {
    if (!el) return "";
    const kids = () => Array.from(el.children).map(read).join("");
    switch (el.localName) {
      case "t": return el.textContent ?? "";
      case "f": return `${wrap(read(child(el, "num")))}/${wrap(read(child(el, "den")))}`;
      case "sSup": return `${read(child(el, "e"))}^${wrap(read(child(el, "sup")))}`;
      case "sSub": return `${read(child(el, "e"))}_${read(child(el, "sub"))}`;
      case "sSubSup": return `${read(child(el, "e"))}_${read(child(el, "sub"))}^${wrap(read(child(el, "sup")))}`;
      case "rad": return `√(${read(child(el, "e"))})`;
      case "nary": {
        const chr = Array.from(el.getElementsByTagNameNS("*", "chr"))[0];
        return `${chr?.getAttribute("m:val") ?? "∫"}${read(child(el, "e"))}`;
      }
      case "d": return `(${Array.from(el.children).filter((c) => c.localName === "e").map(read).join(", ")})`;
      default: return /Pr$/.test(el.localName) ? "" : kids();
    }
  };
  Array.from(doc.getElementsByTagNameNS("*", "oMath")).forEach((math) => {
    const run = doc.createElementNS(W, "w:r");
    const text = doc.createElementNS(W, "w:t");
    text.setAttribute("xml:space", "preserve");
    text.textContent = read(math);
    run.appendChild(text);
    const para = math.parentElement?.localName === "oMathPara" ? math.parentElement : null;
    (para ?? math).replaceWith(run);
  });
  return new XMLSerializer().serializeToString(doc);
}
