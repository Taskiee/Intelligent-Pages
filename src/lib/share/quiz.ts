import type { SavedQuiz } from "@/hooks/useQuiz";

/** What a shared quiz gives away. */
export type QuizShare = "questions" | "answers" | "mine";
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const letter = (i: number) => String.fromCharCode(65 + i);

/** A quiz laid out for reading or printing. The PDF and Word files are both made from this. */
export function quizHtml(quiz: Pick<SavedQuiz, "questions" | "answers">, show: QuizShare): string {
  const right = quiz.questions.filter((q) => quiz.answers[q.id] === q.correctIndex).length;
  let passage = "";
  const body = quiz.questions.map((q, i) => {
    const mine = quiz.answers[q.id];
    const read = q.passage && q.passage !== passage ? `<blockquote><p>${esc(q.passage)}</p></blockquote>` : "";
    passage = q.passage ?? "";
    const options = q.options.map((o, k) => {
      const text = `${letter(k)}. ${esc(o)}`;
      return `<p>${show !== "questions" && k === q.correctIndex ? `<strong>${text}</strong>` : text}</p>`;
    }).join("");
    const verdict = show === "mine" ? `<p>${mine === undefined ? "Not answered." : mine === q.correctIndex ? `My answer: ${letter(mine)}, right.` : `My answer: ${letter(mine)}, wrong.`} ${mine === q.correctIndex ? "" : `Right answer: ${letter(q.correctIndex)}.`}</p>` : show === "answers" ? `<p>Right answer: ${letter(q.correctIndex)}.</p>` : "";
    return `${read}<h2>${i + 1}. ${esc(q.prompt)}</h2>${options}${verdict}${show !== "questions" && q.explanation ? `<p>${esc(q.explanation)}</p>` : ""}`;
  }).join("");
  return `<p>${show === "mine" ? `Score: ${right} of ${quiz.questions.length}` : `${quiz.questions.length} questions`}</p>${body}`;
}
