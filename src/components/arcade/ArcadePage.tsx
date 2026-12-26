"use client";

import Link from "next/link";
import { Trophy } from "lucide-react";
import { Page } from "@/components/shell/AppShell";
import { GAMES, useBank, useBest, type GameId } from "@/hooks/useArcade";
import { useStudyState } from "@/lib/study/store";

/** Which book or paper the questions come from. Empty means all of them. */
export const useArcadeChoice = () => useStudyState<string>("global", "arcadeSource", "");

const ART: Record<GameId, React.ReactNode> = {
  football: <><rect width="320" height="180" fill="#8cc9f2" /><rect y="58" width="320" height="24" fill="#33415c" />{Array.from({ length: 26 }, (_, i) => <circle key={i} cx={8 + i * 12.4} cy={62 + (i % 3) * 7} r="4.5" fill={["#f05a4f", "#ffce3a", "#f4f4f4", "#4b86d9"][i % 4]} />)}<path d="M0 82h320v98H0z" fill="#4ea64f" /><path d="M0 100h320v16H0zM0 138h320v20H0z" fill="#58b358" /><path d="M92 116V50h136v66" fill="#ffffff22" stroke="#fff" strokeWidth="5" />{Array.from({ length: 9 }, (_, i) => <path key={i} d={`M${106 + i * 14} 52v62`} stroke="#fff" strokeOpacity=".4" />)}<g transform="rotate(-38 168 92)"><rect x="160" y="78" width="16" height="24" rx="3" fill="#ffb02e" /><circle cx="168" cy="71" r="6.5" fill="#c98a5e" /><rect x="161" y="102" width="6" height="18" fill="#26324a" /><rect x="169" y="102" width="6" height="18" fill="#26324a" /><path d="M162 82l-12-14M174 82l12-14" stroke="#ffb02e" strokeWidth="6" strokeLinecap="round" /></g><path d="M160 158Q236 130 212 68" fill="none" stroke="#fff" strokeWidth="3" strokeDasharray="3 8" strokeLinecap="round" /><circle cx="211" cy="66" r="9" fill="#fff" /><circle cx="211" cy="66" r="3.4" fill="#22262e" /></>,
  racing: <><rect width="320" height="180" fill="#ffb27d" /><circle cx="236" cy="62" r="24" fill="#ffe0a3" /><path d="M0 84l40-26 34 20 40-34 52 40h154v20H0z" fill="#b97a72" /><path d="M0 84h320v96H0z" fill="#7cc46a" /><path d="M142 84h36l112 96H30z" fill="#4a4e58" /><path d="M154 84h2l-34 96h-9zM164 84h2l41 96h-9z" fill="#fdfdf5" opacity=".7" /><g transform="translate(186 92)"><rect x="0" y="6" width="30" height="16" rx="3" fill="#3f7ad6" /><rect x="5" y="0" width="20" height="9" rx="3" fill="#20303f" /></g><g transform="rotate(-6 128 146)"><rect x="98" y="134" width="62" height="24" rx="6" fill="#ff5a36" /><rect x="109" y="121" width="40" height="17" rx="5" fill="#1b2735" /><rect x="94" y="124" width="70" height="4" rx="2" fill="#1b2735" /><rect x="101" y="141" width="12" height="6" rx="2" fill="#ff3b30" /><rect x="145" y="141" width="12" height="6" rx="2" fill="#ff3b30" /><rect x="100" y="156" width="13" height="10" rx="3" fill="#1c1e24" /><rect x="145" y="156" width="13" height="10" rx="3" fill="#1c1e24" /></g></>,
  runner: <><rect width="320" height="180" fill="#8fd3ff" /><rect x="14" y="26" width="50" height="70" fill="#e08f62" /><rect x="252" y="14" width="56" height="82" fill="#6f8fc9" />{[0, 1, 2].flatMap((i) => [0, 1].map((k) => <g key={`${i}${k}`}><rect x={24 + k * 20} y={36 + i * 18} width="10" height="10" fill="#ffe9a8" /><rect x={264 + k * 22} y={24 + i * 22} width="11" height="12" fill="#ffe9a8" /></g>))}<path d="M0 92h320v88H0z" fill="#86c96e" /><path d="M134 92h52l96 88H38z" fill="#d9c7a6" /><path d="M150 92h2l-28 88h-6zM168 92h2l32 88h-6z" fill="#fdfdf5" opacity=".8" /><g><rect x="196" y="104" width="44" height="46" fill="#8b5a34" />{[0, 1, 2, 3].map((i) => <g key={i}><rect x={201 + i * 9} y="109" width="6" height="15" fill={["#d9534f", "#4b86d9", "#f0b43c", "#46a078"][i]} /><rect x={201 + i * 9} y="129" width="6" height="15" fill={["#46a078", "#f0b43c", "#8d63c9", "#d9534f"][i]} /></g>)}</g>{[0, 1, 2].map((i) => <circle key={i} cx={118 + i * 17} cy={[84, 70, 84][i]} r="6" fill="#ffce3a" stroke="#fff1b0" strokeWidth="2" />)}<g transform="translate(126 96)"><circle cx="13" cy="0" r="8" fill="#c98a5e" /><path d="M5-3q8-9 16 0z" fill="#2c2320" /><rect x="4" y="8" width="18" height="22" rx="4" fill="#ffb02e" /><rect x="6" y="11" width="14" height="16" rx="3" fill="#3a63c9" /><path d="M5 12l-9 8M21 12l9-6" stroke="#ffb02e" strokeWidth="5" strokeLinecap="round" /><path d="M9 30l-9 12M17 30l10 8" stroke="#30405f" strokeWidth="6" strokeLinecap="round" /></g></>,
};

export default function ArcadePage() {
  const { questions, loading, failed, reload } = useBank();
  const { best } = useBest();
  const [source, setSource] = useArcadeChoice();
  const sources = [...new Set(questions.map((q) => q.source))].sort((a, b) => a.localeCompare(b));
  const chosen = sources.includes(source) ? source : "";
  const count = questions.filter((q) => !chosen || q.source === chosen).length;
  const none = !loading && !failed && !questions.length;
  return (
    <Page wide title="Arcade" intro="Three quick games that run on your own quiz questions.">
      {failed && <p role="alert" className="note mb-6">Your questions couldn&apos;t be loaded. <button className="link" onClick={reload}>Try again</button></p>}
      {none ? <div className="card mb-8 flex flex-wrap items-center justify-between gap-4 p-5"><div><h2 className="font-semibold">Make a quiz first</h2><p className="mt-0.5 text-muted">The games ask questions from quizzes you&apos;ve made, or from a question PDF.</p></div><div className="flex gap-2"><Link href="/quiz" className="btn btn-primary">Make a quiz</Link><Link href="/quiz?upload=1" className="btn">Use a PDF</Link></div></div> : (
        <label className="mb-8 block max-w-md text-sm">Questions from<select className="field mt-1.5 min-h-11 w-full text-[15px]" value={chosen} disabled={loading} onChange={(e) => setSource(e.target.value)}><option value="">All quizzes</option>{sources.map((s) => <option key={s} value={s}>{s}</option>)}</select><span className="mt-1.5 block text-muted">{loading ? "Counting your questions" : `${count} ${count === 1 ? "question" : "questions"}. Ones you've missed before come up as the hard ones.`}</span></label>
      )}
      <ul className="grid grid-cols-1 gap-6 md:grid-cols-3">
        {(Object.keys(GAMES) as GameId[]).map((id) => (
          <li key={id}>
            <Link href={`/arcade/${id}`} className="card lift block overflow-hidden">
              <svg viewBox="0 0 320 180" aria-hidden className="block w-full">{ART[id]}</svg>
              <span className="block p-5"><span className="flex items-baseline justify-between gap-3"><span className="text-xl font-semibold">{GAMES[id].name}</span>{best[id] && <span className="inline-flex items-center gap-1.5 text-sm tabular-nums text-muted"><Trophy size={15} />{best[id]!.best}</span>}</span><span className="mt-1 block text-muted">{GAMES[id].hint}</span></span>
            </Link>
          </li>
        ))}
      </ul>
    </Page>
  );
}
