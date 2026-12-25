/** Readable text of a note, with a space where one block ends and the next begins. */
export const noteText = (html: string) =>
  html.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
export const wordCount = (text: string) => text.split(/\s+/).filter(Boolean).length;
export const words = (n: number) => `${n} ${n === 1 ? "word" : "words"}`;
