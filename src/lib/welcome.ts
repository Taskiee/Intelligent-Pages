/** Sign-in page: what the owl does, in an order that's never the same twice, and its little games. */
export type Act = "listen" | "quiz" | "watch" | "play";
export const ACTS: Act[] = ["listen", "quiz", "watch", "play"];

/** Every act once, shuffled, never starting with the one just seen. */
export function shuffled(last?: Act, random = Math.random): Act[] {
  const list = [...ACTS];
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  if (list[0] === last) list.push(list.shift()!);
  return list;
}

export const QUESTIONS = [
  { ask: "How far can an owl turn its head?", options: ["90°", "180°", "270°"], right: 2, why: "Up to 270° either way." },
  { ask: "How many neck bones does an owl have?", options: ["7", "14", "21"], right: 1, why: "14, twice as many as you." },
  { ask: "What is a group of owls called?", options: ["A parliament", "A pride", "A pack"], right: 0, why: "A parliament of owls." },
];

/** Heading the ball: each one comes down a little sooner. */
export const flight = (count: number) => Math.max(640, 1250 - count * 45);
/** How high the ball is, 0 on the head and 1 at the top, `p` of the way through. */
export const height = (p: number) => 4 * p * (1 - p);
/** A tap counts from here until just after the ball lands. */
export const EARLY = 0.62;
export const LATE = 1.1;
export const goodTap = (p: number) => p >= EARLY && p <= LATE;
