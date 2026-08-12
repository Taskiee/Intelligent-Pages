"use client";

import {
  Document,
  Packer,
  Paragraph,
  TextRun,
  Table,
  TableRow,
  TableCell,
  WidthType,
  HeadingLevel,
} from "docx";
import { saveAs } from "file-saver";

/**
 * Real structural conversion from the notes editor's HTML into a .docx —
 * bold/italic/underline/lists/tables are walked and mapped to docx
 * elements, not flattened to a plain-text dump.
 */
export async function exportNotesToDocx(html: string, title: string) {
  const container = document.createElement("div");
  container.innerHTML = html;

  const children = Array.from(container.childNodes).flatMap((node) => nodeToDocxElements(node));

  const doc = new Document({
    sections: [
      {
        children: [
          new Paragraph({ text: title, heading: HeadingLevel.HEADING_1 }),
          ...children,
        ],
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  saveAs(blob, `${sanitizeFilename(title)}.docx`);
}

export function exportNotesToTxt(html: string, title: string) {
  const container = document.createElement("div");
  container.innerHTML = html;
  const text = container.innerText.trim();
  const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
  saveAs(blob, `${sanitizeFilename(title)}.txt`);
}

function nodeToDocxElements(node: ChildNode): (Paragraph | Table)[] {
  if (node.nodeType === Node.TEXT_NODE) {
    const text = node.textContent?.trim();
    return text ? [new Paragraph({ children: [new TextRun(text)] })] : [];
  }

  if (node.nodeType !== Node.ELEMENT_NODE) return [];
  const el = node as HTMLElement;
  const tag = el.tagName.toLowerCase();

  if (tag === "table") {
    const rows = Array.from(el.querySelectorAll("tr")).map(
      (tr) =>
        new TableRow({
          children: Array.from(tr.querySelectorAll("td,th")).map(
            (cell) =>
              new TableCell({
                width: { size: 2000, type: WidthType.DXA },
                children: [new Paragraph({ children: runsFromInline(cell) })],
              })
          ),
        })
    );
    return [new Table({ rows })];
  }

  if (tag === "ul" || tag === "ol") {
    return Array.from(el.querySelectorAll("li")).map((li, i) => {
      if (tag === "ul") {
        return new Paragraph({ children: runsFromInline(li), bullet: { level: 0 } });
      }
      // Numbered lists are rendered as literal "1. / 2. / ..." prefixes
      // rather than Word's native numbering (which needs a separate
      // numbering-definitions part) — simpler and just as readable.
      return new Paragraph({ children: [new TextRun(`${i + 1}. `), ...runsFromInline(li)] });
    });
  }

  if (["p", "div", "h1", "h2", "h3"].includes(tag)) {
    const heading =
      tag === "h1" ? HeadingLevel.HEADING_1 : tag === "h2" ? HeadingLevel.HEADING_2 : tag === "h3" ? HeadingLevel.HEADING_3 : undefined;
    return [new Paragraph({ children: runsFromInline(el), heading })];
  }

  // Unknown block-level wrapper: recurse into children.
  return Array.from(el.childNodes).flatMap((child) => nodeToDocxElements(child));
}

function runsFromInline(el: Element, bold = false, italics = false, underline = false): TextRun[] {
  const runs: TextRun[] = [];
  el.childNodes.forEach((child) => {
    if (child.nodeType === Node.TEXT_NODE) {
      const text = child.textContent;
      if (text) runs.push(new TextRun({ text, bold, italics, underline: underline ? {} : undefined }));
      return;
    }
    if (child.nodeType !== Node.ELEMENT_NODE) return;
    const childEl = child as HTMLElement;
    const tag = childEl.tagName.toLowerCase();
    const nextBold = bold || tag === "b" || tag === "strong";
    const nextItalics = italics || tag === "i" || tag === "em";
    const nextUnderline = underline || tag === "u";
    runs.push(...runsFromInline(childEl, nextBold, nextItalics, nextUnderline));
  });
  return runs;
}

function sanitizeFilename(name: string) {
  return name.replace(/[^a-z0-9-_ ]/gi, "").trim().replace(/\s+/g, "-") || "notes";
}
