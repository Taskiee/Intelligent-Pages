"use client";

import { useEffect, useState } from "react";
import { BookOpen } from "lucide-react";
import { ModePicker, QuizForward, QuizLeft, QuizOptions, QuizResults, QuizTrack } from "@/components/study/QuizParts";
import { playQuiz, quizScore, type QuizMode, type SavedQuiz } from "@/hooks/useQuiz";
import { celebrate } from "@/lib/celebrate";
import { playSource, readPlayFile, type PlayFile } from "@/lib/share/play";

/** A shared quiz, open to anyone with the link. Nothing here is saved. */
export default function PlayPage() {
  const [file, setFile] = useState<PlayFile | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [mode, setMode] = useState<QuizMode>("one");
  const [quiz, setQuiz] = useState<SavedQuiz | null>(null);
  const [attempt, setAttempt] = useState(0);
  // Another quiz link opened in the same tab only changes the part after the #.
  useEffect(() => {
    const again = () => (setFile(null), setQuiz(null), setAttempt((n) => n + 1));
    window.addEventListener("hashchange", again);
    return () => window.removeEventListener("hashchange", again);
  }, []);
  useEffect(() => {
    const source = playSource(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "", window.location.hash);
    if (!source) return setProblem("This link isn't complete. Ask for it again.");
    setProblem(null);
    fetch(source).then(async (res) => {
      if (!res.ok) return setProblem("This quiz isn't shared any more. Links work for 7 days.");
      const read = readPlayFile(await res.json().catch(() => null));
      if (read) setFile(read);
      else setProblem("This quiz couldn't be opened.");
    }, () => setProblem("The quiz couldn't be loaded. Check your connection."));
  }, [attempt]);
  const start = () => file && setQuiz({ mode, questions: file.questions, concepts: null, range: null, answers: {}, at: 0, submitted: false });
  const play = quiz && playQuiz(quiz, setQuiz, (done) => {
    if (quizScore(done) / done.questions.length >= 0.6) celebrate("big");
    return done;
  });
  return (
    <div className="min-h-dvh">
      <header className="flex h-16 items-center gap-3 border-b border-line px-5 font-semibold"><BookOpen size={20} />Voice Book Reader</header>
      <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
        {problem ? <div role="alert" className="card p-6"><h1 className="text-xl font-semibold">{problem}</h1><button className="btn mt-4" onClick={() => setAttempt((n) => n + 1)}>Try again</button></div>
          : !file ? <p className="text-muted">Opening the quiz</p>
          : !play || !quiz ? (
            <div className="card p-6 sm:p-8"><p className="text-muted">{file.from ? `${file.from} sent you a quiz` : "You've been sent a quiz"}</p><h1 className="mt-1 break-words text-3xl font-semibold tracking-tight">{file.title}</h1><p className="mt-2 text-muted">{file.questions.length} questions. You don&apos;t need an account.</p><div className="mt-6"><ModePicker mode={mode} onMode={setMode} /></div><button className="btn btn-primary mt-6 min-h-12 px-6 text-base" onClick={start}>Start quiz</button></div>
          ) : quiz.submitted ? (
            <div className="card p-6 sm:p-8"><QuizResults quiz={quiz} note={file.title} onClose={() => setQuiz(null)}><button className="btn btn-primary mt-5" onClick={start}>Try again</button></QuizResults></div>
          ) : (
            <section className="card p-5 sm:p-8" aria-label="Quiz"><p className="text-sm text-muted">Question {play.at + 1} of {quiz.questions.length}</p><QuizTrack play={play} /><div className="mt-6"><QuizOptions play={play} large /></div><div className="mt-7 flex justify-between gap-3"><button className="btn" disabled={!play.at} onClick={() => play.goTo(play.at - 1)}>Back</button><QuizForward play={play} /></div><QuizLeft play={play} /></section>
          )}
      </main>
    </div>
  );
}
