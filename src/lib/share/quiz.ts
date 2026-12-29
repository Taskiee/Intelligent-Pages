import type { SavedQuiz } from "@/hooks/useQuiz";

/** What a shared quiz gives away. */
export type QuizShare = "questions" | "answers" | "mine";
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const letter = (i: number) => String.fromCharCode(65 + i);

/** A quiz laid out for reading or printing. The PDF and Word files are both made from this. */
export function quizHtml(quiz: Pick<SavedQuiz, "questions" | "answers" | "typed">, show: QuizShare): string {
  const right = quiz.questions.filter((q) => quiz.answers[q.id] === q.correctIndex).length;
  let passage = "";
  const body = quiz.questions.map((q, i) => {
    const mine = quiz.answers[q.id];
    const read = q.passage && q.passage !== passage ? `<blockquote><p>${esc(q.passage)}</p></blockquote>` : "";
    passage = q.passage ?? "";
    const tables = (q.tables ?? []).map((t) => `<table>${t.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join("")}</tr>`).join("")}</table>`).join("");
    const picture = q.figures?.length ? "<p>This question also uses a formula or chart from the original paper.</p>" : "";
    const said = mine === -1 ? esc(quiz.typed?.[q.id] ?? "") : mine === undefined ? "" : letter(mine);
    const written = q.options.length < 2;
    const answer = written ? esc(q.options[0]) : letter(q.correctIndex);
    const options = written ? "" : q.options.map((o, k) => {
      const text = `${letter(k)}. ${esc(o)}`;
      return `<p>${show !== "questions" && k === q.correctIndex ? `<strong>${text}</strong>` : text}</p>`;
    }).join("");
    const verdict = show === "mine" ? `<p>${mine === undefined ? "Not answered." : mine === q.correctIndex ? `My answer: ${said}, right.` : `My answer: ${said}, wrong.`} ${mine === q.correctIndex ? "" : `Right answer: ${answer}.`}</p>` : show === "answers" ? `<p>Right answer: ${answer}.</p>` : "";
    return `${read}<h2>${i + 1}. ${esc(q.prompt)}</h2>${tables}${picture}${options}${verdict}${show !== "questions" && q.explanation ? q.explanation.split("\n").map((l) => `<p>${esc(l)}</p>`).join("") : ""}`;
  }).join("");
  return `<p>${show === "mine" ? `Score: ${right} of ${quiz.questions.length}` : `${quiz.questions.length} questions`}</p>${body}`;
}
