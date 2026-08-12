import { splitIntoSentences } from "@/lib/utils";

export type QuizQuestion = {
  id: string;
  prompt: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  /** Honest labeling: fallback questions are text-based practice, not
   * AI reasoning questions, and the UI must say so — never claim quality
   * it didn't produce. */
  kind: "reasoning" | "text-based";
};

/**
 * Real (not fake) fallback quiz generator, built from actual page text and
 * notes when no LLM key is configured. It produces cloze-style "fill the
 * blank" questions from the source sentences themselves — genuinely
 * derived from the content, just shallower than an LLM's reasoning
 * questions. The UI is required to label these as text-based practice.
 */
export function generateFallbackQuiz(sourceTexts: string[], count = 5): QuizQuestion[] {
  const allSentences = sourceTexts
    .flatMap((t) => splitIntoSentences(t))
    .filter((s) => s.split(/\s+/).length >= 6);

  const shuffled = [...allSentences].sort(() => Math.random() - 0.5).slice(0, count);
  const wordBank = Array.from(
    new Set(
      allSentences
        .join(" ")
        .split(/\s+/)
        .map((w) => w.replace(/[^a-zA-Z'-]/g, ""))
        .filter((w) => w.length > 4)
    )
  );

  return shuffled.map((sentence, i) => {
    const words = sentence.split(/\s+/);
    const candidateIndices = words
      .map((w, idx) => ({ w: w.replace(/[^a-zA-Z'-]/g, ""), idx }))
      .filter((c) => c.w.length > 4);

    if (candidateIndices.length === 0) {
      return {
        id: `fallback-${i}`,
        prompt: `Which sentence appears in the material?\n\n"${sentence}"`,
        options: shuffleOptions([sentence, ...pickDistractors(allSentences, sentence, 3)]).options,
        correctIndex: shuffleOptions([sentence, ...pickDistractors(allSentences, sentence, 3)]).correctIndex,
        explanation: "This sentence is quoted directly from the text you've read.",
        kind: "text-based",
      };
    }

    const target = candidateIndices[Math.floor(Math.random() * candidateIndices.length)];
    const answer = target.w;
    const blanked = words
      .map((w, idx) => (idx === target.idx ? "_____" : w))
      .join(" ");

    const distractors = wordBank
      .filter((w) => w.toLowerCase() !== answer.toLowerCase())
      .sort(() => Math.random() - 0.5)
      .slice(0, 3);

    const { options, correctIndex } = shuffleOptions([answer, ...distractors]);

    return {
      id: `fallback-${i}`,
      prompt: `Fill in the blank:\n\n"${blanked}"`,
      options,
      correctIndex,
      explanation: `The original sentence reads: "${sentence}"`,
      kind: "text-based",
    };
  });
}

function pickDistractors(pool: string[], exclude: string, n: number) {
  return pool.filter((s) => s !== exclude).sort(() => Math.random() - 0.5).slice(0, n);
}

function shuffleOptions(options: string[]) {
  const indexed = options.map((o, i) => ({ o, i }));
  indexed.sort(() => Math.random() - 0.5);
  return {
    options: indexed.map((x) => x.o),
    correctIndex: indexed.findIndex((x) => x.i === 0),
  };
}
