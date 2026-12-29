"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { CloudUpload, RotateCcw } from "lucide-react";
import { Page } from "@/components/shell/AppShell";
import BookPicker, { useChosenBook } from "@/components/shell/BookPicker";
import { useWorkspace } from "@/components/shell/Workspace";
import { useCards } from "@/hooks/useCards";
import { useLazyDoc } from "@/hooks/useLazyDoc";
import { afresh, quizScore, useQuiz, useQuizMode, useQuizSetup, type Play } from "@/hooks/useQuiz";
import { suggestedMinutes, newTimer } from "@/lib/quiz/setup";
import { amountOf } from "@/lib/quiz/calc";
import QuizClock, { useQuizClock } from "./QuizClock";
import QuizSetup from "./QuizSetup";
import { useSession, useSessions } from "@/hooks/useSessions";
import type { Book } from "@/lib/types/database.types";
import { pageSpan } from "@/lib/when";
import QuizHistory from "./QuizHistory";
import QuizImportDialog from "./QuizImportDialog";
import { BookQuizNext, CloseQuiz, MODES, QuizForward, QuizLeft, QuizOptions, QuizResults, QuizStart, QuizTrack, bookResultNote } from "./QuizParts";

/**
 * /quiz is the quiz home. ?open=1 shows the chosen book's quiz and ?session=
 * one from the list, so refresh and the back button do what you'd expect.
 */
export default function QuizPage() {
  const params = useSearchParams();
  const session = params.get("session");
  const book = useChosenBook(params.get("book") ?? undefined);
  if (session) return <SessionView key={session} id={session} />;
  if (!book) return <Page wide title="Test your understanding" intro="Quizzes from your books, or from your own question papers."><PaperCard upload={params.has("upload")} /><QuizHistory onOpen={openSession} /></Page>;
  return <QuizFor key={book.id} book={book} open={params.has("open")} upload={params.has("upload")} />;
}

const show = (url: string) => window.history.pushState(null, "", url);
const openSession = (id: string) => show(`/quiz?session=${id}`);

function QuizFor({ book, open, upload }: { book: Book; open: boolean; upload: boolean }) {
  const router = useRouter();
  const q = useQuiz(book, book.last_page, useLazyDoc(book));
  const { cards } = useCards(book.id);
  const { keepOld, ready } = q;
  useEffect(() => { if (ready) keepOld(); }, [ready, keepOld]);

  const home = `/quiz?book=${book.id}`;
  const onPlay = () => show(`${home}&open=1`);
  const close = () => (q.close(), show(home));
  const goToPage = (p: number) => router.push(`/book/${book.id}?page=${p}`);
  const shown = open && !q.busy && !q.error ? q.quiz : null;
  const playing = shown && !shown.submitted;
  return (
    <Page wide title="Test your understanding" intro={playing ? `From ${shown.range ? `${pageSpan(shown.range)} of ` : ""}${book.title}` : "Quizzes from your books, or from your own question papers."} action={<BookPicker book={book} path="/quiz" />}>
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_290px]">
        <div className="min-w-0">
          {playing && q.play ? <Player play={q.play} onClose={close} onGo={goToPage} />
            : shown?.submitted ? <div className="card p-5 sm:p-8"><QuizResults quiz={shown} note={bookResultNote(shown)} onClose={close} onGo={goToPage}><BookQuizNext q={q} onPlay={onPlay} /></QuizResults></div>
            : (
              <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(15.5rem,0.6fr)]">
                <section className="card p-5 sm:p-7">
                  <h2 className="mb-4 text-lg font-semibold">From your book</h2>
                  {q.ready ? <QuizStart q={q} onPlay={onPlay} /> : <p className="text-muted">Opening your last quiz</p>}
                </section>
                <PaperCard upload={upload} />
              </div>
            )}
        </div>
        <aside className="card h-fit p-5">
          <p className="text-sm text-muted">Current book</p>
          <p className="mt-1 break-words text-lg font-semibold leading-snug">{book.title}</p>
          <dl className="mt-4 space-y-3 border-t border-line pt-4 text-[15px]">
            <div className="flex justify-between"><dt className="text-muted">You&apos;re on page</dt><dd className="tabular-nums">{book.last_page} of {book.page_count}</dd></div>
            <div className="flex justify-between"><dt className="text-muted">Next quiz covers</dt><dd>{pageSpan(q.range)}</dd></div>
            {playing && <div className="flex justify-between"><dt className="text-muted">Answers</dt><dd>{MODES[shown.mode ?? "full"].name}</dd></div>}
            <div className="flex justify-between"><dt className="text-muted">Cards</dt><dd className="tabular-nums">{cards.length}</dd></div>
          </dl>
          {shown && <div className="mt-5 border-t border-line pt-3"><button className="btn btn-quiet w-full justify-start" onClick={q.restart}><RotateCcw size={16} />Start over</button></div>}
        </aside>
      </div>
      {!shown && <QuizHistory onOpen={openSession} />}
    </Page>
  );
}

function PaperCard({ upload }: { upload: boolean }) {
  const [dialog, setDialog] = useState(upload);
  return (
    <section className="card p-5 sm:p-7">
      <h2 className="mb-4 text-lg font-semibold">From your own PDF</h2>
      <p>Upload a question paper and take it as a quiz.</p>
      <p className="mt-1 text-sm text-muted">It can have just questions, or options, answers and explanations too. AI fills in whatever is missing.</p>
      <button className="btn btn-primary mt-5" onClick={() => setDialog(true)}><CloudUpload size={17} />Upload a question PDF</button>
      {dialog && <QuizImportDialog onClose={() => (setDialog(false), upload && window.history.replaceState(null, "", "/quiz"))} onReady={(id) => (setDialog(false), openSession(id))} />}
    </section>
  );
}

function Player({ play, onClose, onGo }: { play: Play; onClose: () => void; onGo?: (page: number) => void }) {
  const total = play.quiz.questions.length;
  const clock = useQuizClock(play);
  const close = () => (clock && play.tick(clock.used()), onClose());
  return (
    <>
      <div className="flex items-center justify-between gap-3 text-sm text-muted"><span>Question {play.at + 1} of {total}, {total - play.unanswered} answered</span><span className="flex gap-2"><QuizClock clock={clock} limit={play.quiz.timer?.limit} /><CloseQuiz onClose={close} /></span></div>
      <QuizTrack play={play} />
      <div className="card mt-5 p-5 sm:p-8">
        <QuizOptions play={play} large onGo={onGo} />
        {play.question.kind === "text-based" && <p className="mt-4 text-sm text-muted">Basic practice, made without AI.</p>}
      </div>
      <div className="mt-6 flex justify-between gap-2">
        <button className="btn" disabled={play.at === 0} onClick={() => play.goTo(play.at - 1)}>Previous</button>
        <QuizForward play={play} clock={clock} />
      </div>
      <QuizLeft play={play} />
    </>
  );
}

/** A quiz from the list: an uploaded paper to take, or any finished quiz to look back at. */
function SessionView({ id }: { id: string }) {
  const router = useRouter();
  const { quiz, ready, session, play, update } = useSession(id);
  const { record } = useSessions();
  const { books } = useWorkspace();
  const [mode, setMode] = useQuizMode();
  const [usual, setUsual] = useQuizSetup();
  // The time belongs to this quiz, not to the last one set up.
  const [minutes, setMinutes] = useState<number | null>(null);
  const setup = { ...usual, minutes };
  const setSetup = (s: typeof usual) => (setMinutes(s.minutes), setUsual({ ...s, minutes: null }));
  const close = () => show("/quiz");
  const title = session?.title ?? "Quiz";
  if (!quiz || !play)
    return <Page wide title={title}><div className="card p-6"><p>{ready ? "This quiz isn't here any more." : "Opening the quiz"}</p>{ready && <button className="btn mt-4" onClick={close}>Back to quizzes</button>}</div></Page>;
  const book = books.find((b) => b.id === session?.bookId);
  const onGo = book ? (p: number) => router.push(`/book/${book.id}?page=${p}`) : undefined;
  const missed = quiz.questions.length - quizScore(quiz);
  // A finished quiz stays as it was. Taking it again makes a new entry.
  const sums = quiz.questions.filter((x) => amountOf(x.options[x.correctIndex])).length;
  const numerical = sums * 2 > quiz.questions.length;
  const again = (questions = quiz.questions) => {
    // Practising a few gets the same time for each as the whole quiz would.
    const minutes = setup.minutes === null ? suggestedMinutes(questions.length, numerical) : Math.max(1, Math.round((setup.minutes * questions.length) / quiz.questions.length));
    openSession(record(afresh(quiz, { questions, mode, entry: setup.entry, timer: setup.timed ? newTimer(minutes) : undefined }), { title, bookId: session?.bookId }));
  };
  return (
    <Page wide title={title} intro={quiz.submitted ? "Your answers and the right ones." : MODES[quiz.mode ?? "full"].hint}>
      {!quiz.submitted ? (
        <>
          <Player play={play} onClose={close} onGo={onGo} />
          <button className="btn btn-quiet mt-6" onClick={() => update(afresh(quiz, { mode, sessionId: quiz.sessionId }))}><RotateCcw size={16} />Start over</button>
        </>
      ) : (
        <div className="card p-5 sm:p-8">
          <QuizResults quiz={quiz} note={missed ? `You missed ${missed}. They come back in Cards for revision.` : "All of them. Well done."} onClose={close} onGo={onGo}>
            <div className="mt-5 max-w-xl"><QuizSetup setup={setup} onSetup={setSetup} mode={mode} onMode={setMode} count={{ value: quiz.questions.length, max: quiz.questions.length }} numerical={numerical} typing={sums > 0} /></div>
            <div className="mt-4 flex flex-wrap gap-2">
              <button className="btn btn-primary" onClick={() => again()}>Take it again</button>
              {missed > 0 && missed < quiz.questions.length && <button className="btn" onClick={() => again(quiz.questions.filter((x) => quiz.answers[x.id] !== x.correctIndex))}>Practise the {missed} you missed</button>}
            </div>
          </QuizResults>
        </div>
      )}
    </Page>
  );
}
