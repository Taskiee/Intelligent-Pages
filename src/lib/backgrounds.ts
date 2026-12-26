/** Everything here is drawn with CSS, so a background adds nothing to download. */
export type Background = { id: string; name: string; css: React.CSSProperties };
const dots = (color: string, gap: number, size = 1.4): React.CSSProperties => ({ backgroundImage: `radial-gradient(${color} ${size}px, transparent ${size + 0.4}px)`, backgroundSize: `${gap}px ${gap}px` });

export const BACKGROUNDS: Background[] = [
  { id: "plain", name: "Plain", css: { background: "rgb(var(--canvas))" } },
  { id: "dusk", name: "Dusk", css: { background: "linear-gradient(165deg, #1b2a6b 0%, #6b3f8f 45%, #e0705c 80%, #f7b267 100%)" } },
  { id: "lagoon", name: "Lagoon", css: { background: "radial-gradient(120% 90% at 85% 0%, #48c9b0 0%, transparent 55%), linear-gradient(160deg, #0b3c5d 0%, #14746f 60%, #0a2f44 100%)" } },
  { id: "forest", name: "Forest", css: { background: "radial-gradient(90% 70% at 20% 0%, #9cc069 0%, transparent 60%), linear-gradient(180deg, #2f6b46 0%, #143d2b 100%)" } },
  { id: "aurora", name: "Aurora", css: { background: "radial-gradient(60% 55% at 25% 20%, #2de2a6 0%, transparent 70%), radial-gradient(60% 60% at 75% 25%, #7a5cff 0%, transparent 70%), #0b1430" } },
  { id: "sunrise", name: "Sunrise", css: { background: "radial-gradient(80% 80% at 50% 110%, #ffd36e 0%, #ff8a65 40%, #7c5cbf 80%, #3a3f8f 100%)" } },
  { id: "ember", name: "Ember", css: { background: "radial-gradient(70% 60% at 80% 90%, #ff7a3d 0%, transparent 65%), linear-gradient(200deg, #2a1033 0%, #7a1f3d 100%)" } },
  { id: "ocean", name: "Deep blue", css: { background: "linear-gradient(180deg, #3f7fd6 0%, #1a3d8f 55%, #0c1b4d 100%)" } },
  { id: "dots", name: "Dot grid", css: { backgroundColor: "rgb(var(--canvas))", ...dots("rgb(var(--muted))", 24) } },
  { id: "squares", name: "Graph paper", css: { backgroundColor: "rgb(var(--canvas))", backgroundImage: "linear-gradient(rgb(var(--run) / .5) 1px, transparent 1px), linear-gradient(90deg, rgb(var(--run) / .5) 1px, transparent 1px)", backgroundSize: "28px 28px" } },
  { id: "ruled", name: "Notebook", css: { backgroundColor: "rgb(var(--canvas))", backgroundImage: "linear-gradient(90deg, transparent 63px, rgb(var(--danger) / .8) 63px, rgb(var(--danger) / .8) 65px, transparent 65px), linear-gradient(rgb(var(--run) / .55) 1px, transparent 1px)", backgroundSize: "100% 100%, 100% 34px" } },
];
export const ACCENTS = [["plain", "Teal"], ["mono", "Black and white"], ["blue", "Blue"], ["violet", "Violet"], ["green", "Green"], ["orange", "Orange"], ["pink", "Pink"]] as const;

/** Shrinks a photo to screen size, so it saves to the account and loads at once. */
export async function shrinkPhoto(file: File): Promise<string> {
  const image = await createImageBitmap(file, { imageOrientation: "from-image" }).catch(() => {
    throw new Error("That picture couldn't be opened. Try a JPG or PNG.");
  });
  for (const [longest, quality] of [[1920, 0.78], [1600, 0.65], [1200, 0.55]]) {
    const scale = Math.min(1, longest / Math.max(image.width, image.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(image.width * scale);
    canvas.height = Math.round(image.height * scale);
    canvas.getContext("2d")!.drawImage(image, 0, 0, canvas.width, canvas.height);
    const url = canvas.toDataURL("image/jpeg", quality);
    if (url.length < 700_000 || longest === 1200) return url;
  }
  throw new Error("unreachable");
}
