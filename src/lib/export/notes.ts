"use client";

import { AlignmentType, Document, HeadingLevel, LevelFormat, Packer, Paragraph, Table, TableCell, TableRow, TextRun, WidthType, type ParagraphChild } from "docx";
import { saveAs } from "file-saver";

type Style = { bold?: boolean; italics?: boolean; underline?: boolean; strike?: boolean; color?: string; fill?: string; font?: string };

export const fileName = (name: string) => name.replace(/[^\p{L}\p{N} ._-]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 80) || "Notes";

/** Rebuilds the notes as a real Word document: headings, lists, tables, colours and fonts. */
export function notesToDocx(root: HTMLElement, title: string): Document {
  let listCount = 0;
  const numbered: string[] = [];

  function inline(node: Node, style: Style): ParagraphChild[] {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = node.textContent ?? "";
      if (!text) return [];
      return [new TextRun({
        text, bold: style.bold, italics: style.italics, strike: style.strike, color: style.color, font: style.font,
        underline: style.underline ? {} : undefined,
        shading: style.fill ? { type: "clear", color: "auto", fill: style.fill } : undefined,
      })];
    }
    if (!(node instanceof HTMLElement)) return [];
    const tag = node.tagName.toLowerCase();
    if (tag === "br") return [new TextRun({ break: 1 })];
    const next: Style = { ...style };
    if (tag === "strong" || tag === "b") next.bold = true;
    if (tag === "em" || tag === "i") next.italics = true;
    if (tag === "u") next.underline = true;
    if (tag === "s") next.strike = true;
    if (tag === "mark") {
      next.fill = hex(node.style.backgroundColor || node.dataset.color || "") ?? "FFE27A";
      next.color ??= "16212B";
    }
    if (node.style.color && tag !== "mark") next.color = hex(node.style.color) ?? next.color;
    if (node.style.fontFamily) next.font = node.style.fontFamily.split(",")[0].replace(/["']/g, "").trim();
    return Array.from(node.childNodes).flatMap((c) => inline(c, next));
  }

  function blocks(node: Node, list?: { ref: string | null; level: number }): (Paragraph | Table)[] {
    if (node.nodeType === Node.TEXT_NODE) return node.textContent?.trim() ? [new Paragraph({ children: inline(node, {}) })] : [];
    if (!(node instanceof HTMLElement)) return [];
    const tag = node.tagName.toLowerCase();
    if (tag === "ul" || tag === "ol") {
      const level = list ? list.level + 1 : 0;
      let ref: string | null = null;
      if (tag === "ol") {
        ref = `list-${++listCount}`; // its own numbering, so every list starts at 1
        numbered.push(ref);
      }
      return Array.from(node.children).flatMap((li) => Array.from(li.childNodes).flatMap((c) => blocks(c, { ref, level })));
    }
    if (tag === "table") {
      const rows = Array.from(node.querySelectorAll("tr"));
      const cols = Math.max(1, ...rows.map((r) => r.children.length));
      const width = Math.floor(9000 / cols);
      return [
        new Table({
          width: { size: 9000, type: WidthType.DXA },
          columnWidths: Array(cols).fill(width),
          rows: rows.map((tr) => new TableRow({
            children: Array.from(tr.children).map((cell) => {
              const inner = Array.from(cell.childNodes).flatMap((c) => blocks(c));
              return new TableCell({
                width: { size: width, type: WidthType.DXA },
                margins: { top: 60, bottom: 60, left: 100, right: 100 },
                shading: cell.tagName === "TH" ? { type: "clear", color: "auto", fill: "E9EEF2" } : undefined,
                children: inner.length ? inner : [new Paragraph("")],
              });
            }),
          })),
        }),
        new Paragraph(""),
      ];
    }
    if (tag === "blockquote" || tag === "div") return Array.from(node.childNodes).flatMap((c) => blocks(c, list));
    const heading = { h1: HeadingLevel.HEADING_1, h2: HeadingLevel.HEADING_2, h3: HeadingLevel.HEADING_3 }[tag];
    return [new Paragraph({
      children: inline(node, node.closest("th") ? { bold: true } : {}), heading, spacing: { after: node.closest("td,th,li") ? 0 : 120 },
      ...(list ? (list.ref ? { numbering: { reference: list.ref, level: Math.min(2, list.level) } } : { bullet: { level: Math.min(2, list.level) } }) : {}),
    })];
  }

  const children = [new Paragraph({ text: title, heading: HeadingLevel.TITLE }), ...Array.from(root.childNodes).flatMap((n) => blocks(n))];
  return new Document({
    styles: { default: { document: { run: { font: "Calibri", size: 22 } } } },
    numbering: {
      config: numbered.map((reference) => ({
        reference,
        levels: [0, 1, 2].map((level) => ({
          level, format: LevelFormat.DECIMAL, text: `%${level + 1}.`, alignment: AlignmentType.START,
          style: { paragraph: { indent: { left: 720 * (level + 1), hanging: 360 } } },
        })),
      })),
    },
    sections: [{ children }],
  });
}

function hex(css: string): string | null {
  if (/^#[0-9a-f]{6}$/i.test(css)) return css.slice(1).toUpperCase();
  const m = css.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  return m ? m.slice(1, 4).map((n) => Number(n).toString(16).padStart(2, "0")).join("").toUpperCase() : null;
}

function parse(html: string): HTMLElement {
  // A detached document: stored notes can't run scripts or load anything here.
  return new DOMParser().parseFromString(html, "text/html").body;
}

export async function exportNotesToDocx(html: string, title: string) {
  saveAs(await Packer.toBlob(notesToDocx(parse(html), title)), `${fileName(title)} notes.docx`);
}

export function notesToText(root: HTMLElement): string {
  const walk = (node: Node, list?: { ordered: boolean; n: number; depth: number }): string => {
    if (node.nodeType === Node.TEXT_NODE) return node.textContent ?? "";
    if (!(node instanceof HTMLElement)) return "";
    const tag = node.tagName.toLowerCase();
    if (tag === "br") return "\n";
    if (tag === "ul" || tag === "ol") {
      const depth = (list?.depth ?? -1) + 1;
      return `${Array.from(node.children).map((li, i) => `${"  ".repeat(depth)}${tag === "ol" ? `${i + 1}.` : "-"} ${Array.from(li.childNodes).map((c) => walk(c, { ordered: tag === "ol", n: i, depth })).join("").trim()}`).join("\n")}\n${depth ? "" : "\n"}`;
    }
    if (tag === "table") return `${Array.from(node.querySelectorAll("tr")).map((tr) => Array.from(tr.children).map((c) => c.textContent?.trim() ?? "").join("\t")).join("\n")}\n\n`;
    const inner = Array.from(node.childNodes).map((c) => walk(c, list)).join("");
    return /^(p|h1|h2|h3|blockquote|div)$/.test(tag) ? `${inner}\n${list ? "" : "\n"}` : inner;
  };
  return Array.from(root.childNodes).map((n) => walk(n)).join("").replace(/\n{3,}/g, "\n\n").trim();
}

export async function exportNotesToTxt(html: string, title: string) {
  saveAs(new Blob([`${notesToText(parse(html))}\n`], { type: "text/plain;charset=utf-8" }), `${fileName(title)} notes.txt`);
}
