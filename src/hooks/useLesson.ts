"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useWorkspace } from "@/components/shell/Workspace";
import { playQuiz, useQuizMode, type QuizMode, type SavedQuiz } from "@/hooks/useQuiz";
import { useQuizRewards } from "@/hooks/useQuizRewards";
import { useReview } from "@/hooks/useReview";
import { bestPages, canStudy, type Lesson, type LessonFacts, type PageHit } from "@/lib/lesson";
import { useStudyReady, useStudyState } from "@/lib/study/store";
import { createClient } from "@/lib/supabase/client";

/** Asked for once at a time, even if the reader leaves the video and comes back. */
const going = new Map<string, Promise<LessonFacts>>();
function ask(id: string, title: string, length: number): Promise<LessonFacts> {
  let p = going.get(id);
  if (!p) {
    p = fetch("/api/videos/lesson", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id, title, length: Math.round(length) }) }).then(async (res) => {
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "The quiz couldn't be made. Try again.");
      return data as LessonFacts;
    });
    going.set(id, p);
    void p.catch(() => {}).finally(() => going.delete(id));
  }
  return p;
}
const fresh = (questions: SavedQuiz["questions"], mode: QuizMode): SavedQuiz => ({ mode, questions, concepts: null, range: null, answers: {}, at: 0, submitted: false });

/** A video's quiz, key moments and terms. Made once, a little after watching starts, then kept. */
export function useLesson(id: string, title: string, length: number, started: boolean) {
  const [lesson, setLesson] = useStudyState<Lesson | null>("global", `lesson:${id || "none"}`, null);
  const ready = useStudyReady("global", `lesson:${id || "none"}`);
  const [state, setState] = useState<{ id: string; busy: boolean; error: string | null }>({ id, busy: false, error: null });
  const mine = state.id === id ? state : { busy: false, error: null };
  const [usual] = useQuizMode();
  const able = !!id && canStudy(length);
  const make = useCallback(async () => {
    setState({ id, busy: true, error: null });
    try {
      const facts = await ask(id, title, length);
      setLesson((prev) => prev ?? { title, parts: facts.parts, terms: facts.terms, quiz: fresh(facts.questions, "one"), at: new Date().toISOString() });
      setState({ id, busy: false, error: null });
    } catch (e) {
      setState({ id, busy: false, error: e instanceof TypeError ? "The quiz couldn't be made. Check your connection." : (e as Error).message });
    }
  }, [id, title, length, setLesson]);
  useEffect(() => {
    if (ready && able && started && !lesson && !mine.busy && !mine.error) void make();
  }, [ready, able, started, lesson, mine.busy, mine.error, make]);

  const [, setUsual] = useQuizMode();
  const reward = useQuizRewards();
  const { add: revise } = useReview();
  const play = lesson && playQuiz(lesson.quiz, (quiz) => setLesson({ ...lesson, quiz }), (done) => {
    reward(done);
    revise(done.questions.filter((q) => done.answers[q.id] !== q.correctIndex).map((q) => ({ question: q.prompt, answer: q.options[q.correctIndex], source: lesson.title })));
    return done;
  });
  return { lesson, play, able, busy: mine.busy, error: mine.error, make, mode: lesson && Object.keys(lesson.quiz.answers).length ? lesson.quiz.mode ?? "one" : usual,
    /** Starts, or starts over, with the chosen way of seeing answers. */
    begin: (mode: QuizMode) => {
      setUsual(mode);
      if (lesson) setLesson({ ...lesson, quiz: fresh(lesson.quiz.questions, mode) });
    },
  };
}

/** Pages in the reader's own books that cover the same terms. */
export function useBookPages(terms: string[]) {
  const { books } = useWorkspace();
  const titles = useMemo(() => new Map(books.map((b) => [b.id, b.title])), [books]);
  const key = terms.slice(0, 4).join("\n");
  const [found, setFound] = useState<{ key: string; pages: PageHit[] } | null>(null);
  useEffect(() => {
    if (!key) return;
    let live = true;
    const list = key.split("\n");
    const supabase = createClient();
    void Promise.all(list.map((t) => supabase.from("page_text").select("book_id, page_number, content").ilike("content", `%${t.replace(/[\\%_]/g, "\\$&")}%`).limit(25)))
      .then((all) => live && setFound({ key, pages: bestPages(all.flatMap((r) => r.data ?? []), list) }));
    return () => void (live = false);
  }, [key]);
  return found?.key === key ? found.pages.filter((p) => titles.has(p.bookId)).map((p) => ({ ...p, title: titles.get(p.bookId)! })) : [];
}
