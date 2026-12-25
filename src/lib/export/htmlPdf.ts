"use client";

import type { jsPDF } from "jspdf";

/** Scripts the PDF font can't draw properly. Word has fonts for them. */
const NEEDS_WORD = /[\u0590-\u08ff\u0900-\u109f\u3040-\u9fff\uac00-\ud7af]/;
export class WordOnlyError extends Error {
  constructor() {
    super("This has writing the PDF maker can't draw, such as Hindi. Choose Word instead.");
  }
}

async function base64(url: string) {
  const res = await fetch(url);
  if (!res.ok) throw new Error("font missing");
  const bytes = new Uint8Array(await res.arrayBuffer());
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/** A blank A4 PDF. The built-in PDF fonts have no ₹, Greek or maths symbols, so it brings its own. */
export async function startPdf(text: string): Promise<jsPDF> {
  if (NEEDS_WORD.test(text)) throw new WordOnlyError();
  const { jsPDF } = await import("jspdf");
  const pdf = new jsPDF({ unit: "pt", format: "a4", compress: true });
  for (const [file, style] of [["DejaVuSans.ttf", "normal"], ["DejaVuSans-Bold.ttf", "bold"]]) {
    pdf.addFileToVFS(file, await base64(`/fonts/${file}`));
    pdf.addFont(file, "DejaVu", style);
  }
  return pdf;
}

type Look = { bold?: boolean; underline?: boolean; strike?: boolean; color?: string; fill?: string };
type Word = Look & { text: string; width: number };
const INK = "#16212b";
const EMOJI = /[\u{1f000}-\u{1faff}\u{fe0f}\u{200d}]/gu;
const hex = (css: string) => {
  const m = css.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  return m ? `#${m.slice(1, 4).map((n) => Number(n).toString(16).padStart(2, "0")).join("")}` : /^#[0-9a-f]{6}$/i.test(css) ? css : undefined;
};

/** Notes and quizzes as a PDF: headings, lists, tables, bold, underline and colours. */
export async function htmlToPdf(html: string, title: string): Promise<Blob> {
  // A detached document, so stored notes can't run scripts or load anything here.
  const root = new DOMParser().parseFromString(html, "text/html").body;
  const pdf = await startPdf(`${title} ${root.textContent}`);
  const [W, H, M] = [pdf.internal.pageSize.getWidth(), pdf.internal.pageSize.getHeight(), 54];
  let y = M;
  const font = (bold: boolean | undefined, size: number) => pdf.setFont("DejaVu", bold ? "bold" : "normal").setFontSize(size);

  function words(node: Node, look: Look, size: number): Word[] {
    if (node.nodeType === Node.TEXT_NODE) {
      font(look.bold, size);
      return ((node.textContent ?? "").replace(EMOJI, "").match(/\s+|\S+/g) ?? []).map((t) => {
        const text = /^\s/.test(t) ? " " : t;
        return { ...look, text, width: pdf.getTextWidth(text) };
      });
    }
    if (!(node instanceof HTMLElement)) return [];
    const tag = node.tagName;
    if (tag === "BR") return [{ text: "\n", width: 0 }];
    const next = { ...look };
    if (/^(STRONG|B|TH)$/.test(tag)) next.bold = true;
    if (tag === "U") next.underline = true;
    if (tag === "S") next.strike = true;
    if (tag === "MARK") next.fill = hex(node.style.backgroundColor || node.dataset.color || "") ?? "#ffe27a";
    if (node.style.color && tag !== "MARK") next.color = hex(node.style.color);
    return Array.from(node.childNodes).flatMap((c) => words(c, next, size));
  }
  function lines(all: Word[], width: number, size: number): Word[][] {
    const out: Word[][] = [[]];
    let used = 0;
    const turn = () => (out.push([]), (used = 0));
    for (let w of all) {
      if (w.text === "\n") { turn(); continue; }
      if (used + w.width > width && w.text !== " " && used > 0) turn();
      // A word longer than the line, such as a web address, is cut.
      while (w.width > width) {
        font(w.bold, size);
        let n = w.text.length - 1;
        while (n > 1 && pdf.getTextWidth(w.text.slice(0, n)) > width) n--;
        out[out.length - 1].push({ ...w, text: w.text.slice(0, n), width });
        turn();
        w = { ...w, text: w.text.slice(n), width: pdf.getTextWidth(w.text.slice(n)) };
      }
      if (w.text === " " && used === 0) continue;
      out[out.length - 1].push(w);
      used += w.width;
    }
    return out;
  }
  function draw(line: Word[], x: number, top: number, size: number) {
    for (const w of line) {
      if (w.fill) pdf.setFillColor(w.fill).rect(x, top + size * 0.12, w.width, size * 1.2, "F");
      font(w.bold, size).setTextColor(w.color ?? INK);
      pdf.text(w.text, x, top + size);
      pdf.setDrawColor(w.color ?? INK).setLineWidth(0.6);
      if (w.underline) pdf.line(x, top + size * 1.14, x + w.width, top + size * 1.14);
      if (w.strike) pdf.line(x, top + size * 0.68, x + w.width, top + size * 0.68);
      x += w.width;
    }
  }
  const room = (need: number) => {
    if (y + need <= H - M) return;
    pdf.addPage();
    y = M;
  };
  function paragraph(node: Node, size: number, x: number, look: Look = {}, mark?: string, after = size * 0.6) {
    const all = lines(words(node, look, size), W - M - x, size);
    if (look.bold && size > 11) room(size * 4); // a heading stays with what follows
    all.forEach((line, i) => {
      room(size * 1.5);
      if (i === 0 && mark) {
        font(false, size).setTextColor(INK);
        pdf.text(mark, x - 7, y + size, { align: "right" });
      }
      draw(line, x, y, size);
      y += size * 1.5;
    });
    y += after;
  }
  function table(node: HTMLElement, x: number) {
    const rows = Array.from(node.querySelectorAll("tr"));
    const width = (W - M - x) / Math.max(1, ...rows.map((r) => r.children.length));
    for (const row of rows) {
      const cells = Array.from(row.children).map((c) => ({ head: c.tagName === "TH", lines: Array.from(c.children.length ? c.children : [c]).flatMap((p) => lines(words(p, { bold: c.tagName === "TH" }, 10), width - 12, 10)) }));
      const height = Math.max(1, ...cells.map((c) => c.lines.length)) * 14 + 10;
      room(Math.min(height, H - 2 * M));
      cells.forEach((c, i) => {
        pdf.setDrawColor("#b9c6d1").setLineWidth(0.6).setFillColor(c.head ? "#e9eef2" : "#ffffff").rect(x + i * width, y, width, height, "FD");
        c.lines.forEach((l, k) => draw(l, x + i * width + 6, y + 5 + k * 14, 10));
      });
      y += height;
    }
    y += 12;
  }
  function block(node: Node, x: number) {
    if (node.nodeType === Node.TEXT_NODE) return void (node.textContent?.trim() && paragraph(node, 11, x));
    if (!(node instanceof HTMLElement)) return;
    const tag = node.tagName;
    if (tag === "UL" || tag === "OL") {
      Array.from(node.children).forEach((li, i) => {
        let first = true;
        for (const child of Array.from(li.childNodes)) {
          if (child instanceof HTMLElement && /^(UL|OL|TABLE)$/.test(child.tagName)) block(child, x + 22);
          else if (child.textContent?.trim()) paragraph(child, 11, x + 22, {}, first ? (tag === "OL" ? `${i + 1}.` : "•") : undefined, 2);
          first = false;
        }
      });
      y += 5;
    } else if (tag === "TABLE") table(node, x);
    else if (/^H[1-3]$/.test(tag)) {
      if (y > M) y += 6;
      paragraph(node, tag === "H1" ? 16 : 13, x, { bold: true }, undefined, 4);
    } else if (tag === "BLOCKQUOTE") {
      const [from, page] = [y, pdf.getNumberOfPages()];
      node.childNodes.forEach((c) => block(c, x + 16));
      if (page === pdf.getNumberOfPages()) pdf.setFillColor("#b9c6d1").rect(x + 2, from, 2.5, y - from - 6, "F");
    } else if (tag === "HR") {
      room(20);
      pdf.setDrawColor("#b9c6d1").line(x, y + 6, W - M, y + 6);
      y += 18;
    } else if (tag === "DIV" || Array.from(node.children).some((c) => /^(P|UL|OL|TABLE|H[1-3]|DIV)$/.test(c.tagName))) node.childNodes.forEach((c) => block(c, x));
    else paragraph(node, 11, x);
  }
  const heading = document.createElement("p");
  heading.textContent = title;
  paragraph(heading, 19, M, { bold: true }, undefined, 12);
  root.childNodes.forEach((n) => block(n, M));
  return pdf.output("blob");
}
