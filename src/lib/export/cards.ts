"use client";

import { BorderStyle, Document, HeadingLevel, Packer, Paragraph, TextRun } from "docx";
import { saveAs } from "file-saver";
import type { StudyCard } from "@/lib/study/rules";
import { startPdf } from "./htmlPdf";
import { fileName } from "./notes";

const subtitle = (c: StudyCard) => `${c.kind === "missed" ? "Questions to review" : "Key concepts"}, pages ${c.from} to ${c.to}`;

export function cardsToDocx(cards: StudyCard[], book: string): Document {
  return new Document({
    styles: { default: { document: { run: { font: "Calibri", size: 22 } } } },
    sections: [{
      children: [
        new Paragraph({ text: `${book}: revision cards`, heading: HeadingLevel.TITLE }),
        ...cards.flatMap((c) => [
          new Paragraph({ text: c.title, heading: HeadingLevel.HEADING_1, keepNext: true, spacing: { before: 360 }, border: { top: { style: BorderStyle.SINGLE, size: 6, color: "9FB0BF", space: 8 } } }),
          new Paragraph({ children: [new TextRun({ text: subtitle(c), color: "566675" })], keepNext: true, spacing: { after: 120 } }),
          ...c.points.map((p) => new Paragraph({
            bullet: { level: 0 }, spacing: { after: 100 }, keepLines: true,
            children: [new TextRun({ text: p.text, bold: !!p.answer }), ...(p.answer ? [new TextRun({ text: `Answer: ${p.answer}`, break: 1 })] : [])],
          })),
        ]),
      ],
    }],
  });
}

export const cardsDocxBlob = (cards: StudyCard[], book: string) => Packer.toBlob(cardsToDocx(cards, book));
export async function exportCardsToDocx(cards: StudyCard[], book: string) {
  saveAs(await cardsDocxBlob(cards, book), `${fileName(book)} cards.docx`);
}

export async function cardsPdfBlob(cards: StudyCard[], book: string): Promise<Blob> {
  const pdf = await startPdf([book, ...cards.flatMap((c) => [c.title, ...c.points.flatMap((p) => [p.text, p.answer ?? ""])])].join(" "));
  const W = pdf.internal.pageSize.getWidth();
  const H = pdf.internal.pageSize.getHeight();
  const M = 48;
  let y = M;
  const newPage = () => {
    pdf.addPage();
    y = M;
  };
  const write = (text: string, size: number, style: "normal" | "bold", color: string, x: number, width: number) => {
    pdf.setFont("DejaVu", style).setFontSize(size).setTextColor(color);
    const lines = pdf.splitTextToSize(text, width) as string[];
    lines.forEach((line) => {
      if (y + size * 1.4 > H - M) newPage();
      pdf.text(line, x, y + size);
      y += size * 1.45;
    });
  };
  const height = (text: string, size: number, style: "normal" | "bold", width: number) => {
    pdf.setFont("DejaVu", style).setFontSize(size);
    return (pdf.splitTextToSize(text, width) as string[]).length * size * 1.45;
  };

  write(`${book}: revision cards`, 18, "bold", "#16212b", M, W - 2 * M);
  y += 12;
  cards.forEach((c) => {
    const inner = W - 2 * M - 32;
    const total = height(c.title, 13, "bold", inner) + 20 + 28 + c.points.reduce((n, p) => n + height(p.text, 10.5, p.answer ? "bold" : "normal", inner - 14) + (p.answer ? height(`Answer: ${p.answer}`, 10.5, "normal", inner - 14) : 0) + 7, 0);
    const fits = total < H - 2 * M;
    if (fits && y + total > H - M) newPage();
    if (fits) {
      pdf.setDrawColor("#b9c6d1").setFillColor("#f6f8fa").roundedRect(M, y, W - 2 * M, total, 6, 6, "FD");
      pdf.setFillColor(c.kind === "missed" ? "#b02a2a" : "#1c5b8f").rect(M, y + 6, 4, total - 12, "F");
    }
    y += 14;
    write(c.title, 13, "bold", "#16212b", M + 18, inner);
    write(subtitle(c), 9, "normal", "#566675", M + 18, inner);
    y += 7;
    c.points.forEach((p) => {
      if (y + 16 > H - M) newPage();
      pdf.setFillColor("#566675").circle(M + 21, y + 7.5, 1.6, "F");
      write(p.text, 10.5, p.answer ? "bold" : "normal", "#16212b", M + 32, inner - 14);
      if (p.answer) write(`Answer: ${p.answer}`, 10.5, "normal", "#16212b", M + 32, inner - 14);
      y += 7;
    });
    y += 21;
  });
  return pdf.output("blob");
}

export async function exportCardsToPdf(cards: StudyCard[], book: string) {
  saveAs(await cardsPdfBlob(cards, book), `${fileName(book)} cards.pdf`);
}
