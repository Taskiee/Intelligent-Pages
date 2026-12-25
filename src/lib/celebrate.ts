export type Party = { size: "small" | "big"; text?: string };
/** A quick burst where the reader last clicked, or confetti across the screen. Drawn by <Celebration />. */
export const celebrate = (size: Party["size"], text?: string) => window.dispatchEvent(new CustomEvent<Party>("celebrate", { detail: { size, text } }));
