# AI Book Reader

A PDF reading platform with on-demand text extraction, read-aloud, note-taking,
and study tools (timer, tasks, quiz, flashcards, AI assistant).

Built with Next.js 15.5.9 (App Router, TypeScript strict), Supabase
(Postgres + Auth + Storage), PDF.js, Tesseract.js, and TanStack Query.

## Architecture: why OCR never touches Vercel

Tesseract-based OCR is CPU-heavy enough to blow past serverless execution
limits, so it never runs server-side. The reading pipeline per page is:

1. PDF.js extracts selectable text **in the browser** (free, instant).
2. Only if a page has no real text layer (scanned/image page), Tesseract.js
   runs **in the browser** as a fallback.
3. The result is written to Supabase's `page_text` table (unique on
   `book_id, page_number`), so a page is **never reprocessed**.
4. Vercel functions are reserved for auth, data access, and the two LLM
   routes (`/api/ai`, `/api/quiz`) — never document processing.

## Setup

### 1. Supabase project

1. Create a project at [supabase.com](https://supabase.com).
2. In the SQL Editor, run `supabase/migrations/0001_init.sql`, then
   `0002_add_gemini_extraction_source.sql`. Together they create every
   table with Row Level Security enabled and scoped to `auth.uid()`, a
   private `books` storage bucket with per-user folder policies, and the
   `page_text.source` values needed for both extraction pipelines
   (`native`, `ocr`, `gemini`).

   Both files are **idempotent** — safe to paste and run again at any
   time, including `0001_init.sql` in full. That matters because
   `CREATE POLICY`/`CREATE TRIGGER` have no `IF NOT EXISTS` in Postgres;
   without the `DROP ... IF EXISTS` guards these files use, a second run
   would error on the first already-existing policy and roll back the
   *entire* script (Supabase's SQL editor runs a pasted script as one
   transaction), which can silently undo table creation earlier in that
   same run. If a table ends up missing or malformed for any reason —
   including if you drop one manually while debugging — just re-run
   `0001_init.sql` (then `0002_...sql`) and it'll recreate only what's
   actually missing without erroring on what already exists.
3. Under **Authentication → Providers**, enable **Email** (magic link is
   on by default) and **Google** (add your OAuth client ID/secret).
4. Under **Authentication → URL Configuration**, add your site URL and
   `{site_url}/auth/callback` as a redirect URL (add both the local
   `http://localhost:3000` version and your production URL).

### 2. Environment variables

Copy `.env.example` to `.env.local` and fill in:

- `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` — Project
  Settings → API in Supabase.
- `SUPABASE_SERVICE_ROLE_KEY` — same page (server-side only; never exposed
  to the client).
- `GEMINI_API_KEY` — **optional**, but required for anything AI-powered:
  the Focus Mode AI Assistant, real (reasoning-quality) Quiz generation,
  and "Gemini AI" extraction mode. Get one free from [Google AI
  Studio](https://aistudio.google.com/apikey). Without it, the AI Assistant
  says plainly that it isn't configured instead of fabricating an answer,
  the Quiz feature falls back to a real (not fake) text-based generator
  built from the pages you've actually read (honestly labeled as
  "text-based practice" rather than claiming AI-reasoning quality), and
  Gemini extraction mode falls back to Standard extraction per-page with
  a visible notice explaining why.
- `NEXT_PUBLIC_SITE_URL` — `http://localhost:3000` locally, your Vercel
  URL in production.

### 3. Local run

```bash
npm install --omit=optional
npm run dev
```

`--omit=optional` skips `pdfjs-dist`'s optional native `canvas` dependency,
which otherwise triggers native build tooling you don't need (rendering
happens in the browser).

Before treating any page as done, run the production build locally —
several type errors in this stack only surface at `next build`'s
type-check pass, not in `next dev`:

```bash
npm run build
```

### 4. Deploy to Vercel

1. Push this project to a GitHub repo.
2. In Vercel, **Add New → Project**, import the repo.
3. Add the same environment variables from `.env.local` in the Vercel
   project's **Settings → Environment Variables**.
4. Deploy. Vercel's git-connected deploys are atomic (zero-downtime) by
   default — no extra configuration needed.

Or from the CLI, once you have the [Vercel CLI](https://vercel.com/docs/cli)
installed and are logged in:

```bash
vercel link   # creates/links a project named ai-book-reader
vercel env pull .env.local
vercel --prod
```

## Feature notes

- **Read Aloud** speaks one sentence per `SpeechSynthesisUtterance` rather
  than the whole page — the Web Speech API has no seek/scrub control, so
  this is what makes rewind, forward-skip, live rate changes, and
  highlighting reliable. Word-level highlighting is feature-detected live
  (via `onboundary`) and is the only highlight shown when it's available;
  it falls back to a soft sentence-level tint in browsers that don't fire
  boundary events (notably Safari). Both the hook and the text panel
  segment page text with the same `segmentPageText()` helper
  (`lib/utils.ts`) — splitting sentences two different ways was the
  original cause of highlighting drifting or sticking on the wrong line.
- **Notes** are a single per-book document shared identically between the
  floating panel and Focus Mode's docked panel — never duplicated.
  The floating panel only renders while **Notes Mode** is on; turning
  Notes Mode off (via the toolbar toggle or the panel's own ✕ button)
  closes it. Export to `.docx` does a real structural walk of the note
  HTML (bold, italic, underline, lists, tables), not a plain-text dump.
- **Timer, Tasks, Quiz, and Flashcards only appear in Focus Mode**, as
  docked tabs alongside Notes. The standard reading view has no sidebar
  at all — just the reader — so the book page and transcript panel always
  split the available width 50/50.
- **The AI Assistant only exists in Focus Mode**, as a floating chat
  bubble (bottom-right) rather than a docked panel — click it to open an
  overlay window, click again (or its ✕) to close. Because it's an
  overlay instead of a grid column, it never squeezes the book
  page / transcript split, which is what was happening when it was a
  permanent docked sidebar.
- **Quiz / Flashcards** only ever draw from pages you've actually opened
  in the current session plus your notes — never the whole book.
- **Dark mode** toggles a `dark` class on `<html>` (Tailwind
  `darkMode: "class"`), persisted in `localStorage` and applied before
  first paint via an inline script in `app/layout.tsx` to avoid a
  light-mode flash. Toggle lives in the app header and the reader toolbar.
- **Deleting a book** (hover the ✕ on its library card) removes the
  Storage object and the `books` row; every other table
  (`page_text`, `notes`, `reading_progress`, `ai_messages`) cleans up via
  `ON DELETE CASCADE` in the schema.
- **Extraction mode** (toggle above the reader) lets you choose, per book,
  between the free PDF.js/OCR pipeline ("Standard") and sending each page
  image to Gemini's vision input for transcription ("Gemini AI") via
  `POST /api/extract-page`. Gemini extraction usually reads scanned or
  stylized pages far more accurately than OCR, at the cost of one API
  call per page. Switching modes re-extracts rather than reusing a
  cached pass from the other mode — the `page_text` cache is scoped to
  the source it was extracted under (`native`/`ocr`/`gemini`). If Gemini
  extraction is on but `GEMINI_API_KEY` isn't set (or a request fails),
  that page falls back to Standard extraction and a small notice explains
  why, rather than silently doing something different from what you
  asked for.
- The **AI Assistant**, **Quiz generation**, and **Gemini-mode page
  extraction** all call the **Gemini API** (`gemini-flash-latest` —
  Google's alias that auto-tracks their current best Flash model) via
  `GEMINI_API_KEY`, not Anthropic's API. If a key is configured but a
  request still fails (bad key, quota, region restriction, etc.), the
  server logs the real error and the client shows why — it never
  silently relabels a failed request as "not configured", which is
  misleading when a key genuinely is set.

## Known pitfalls this build already accounts for

- `@supabase/supabase-js` types require `Views`, `Functions`, `Enums`,
  `CompositeTypes`, **and `Relationships: []` on every table** — the last
  one isn't in older supabase docs but is required by the version of
  `postgrest-js` current as of this build. Omitting any of these silently
  collapses query results to `never` with no error until `next build`'s
  type-check pass.
- **`@supabase/ssr` and `@supabase/supabase-js` must be version-matched.**
  This was the single biggest build blocker during development: `@supabase/ssr@0.5.2`
  (the version originally pinned in this project's spec) was built against
  a much older `supabase-js` generic-type shape. With today's
  `supabase-js` (2.112.x) installed alongside it, every Supabase query in
  the app silently typed as `never`. Fixed by pinning `@supabase/ssr@^0.12.4`,
  which declares `@supabase/supabase-js@^2.111.0` as a peer dependency.
  If you bump either package in the future, check that their peer ranges
  still line up before assuming a `never`-typed query is your own bug.
- Next.js 15 dynamic route params are `Promise`-typed (`params: Promise<{ id: string }>`)
  and must be `await`ed — see `app/(app)/book/[id]/page.tsx`.
- `next.config.mjs` uses top-level `serverExternalPackages`, not
  `experimental.serverComponentsExternalPackages`.
- `pdfjs-dist`'s `RenderParameters` no longer accepts a `canvas` field in
  the version pinned here — only `canvasContext` — see `lib/pdf/extractPageText.ts`.
- `useRef<T>(null)` without `| null` in the type parameter infers a
  read-only `RefObject`, not a `MutableRefObject` — see the comment in
  `components/notes/RichTextEditor.tsx`.

## Roadmap (explicitly out of scope for this phase)

Dashboard/analytics view, bookmarks, cross-document search, additional
settings UI, cloud-sync of notes/tasks/quiz history (currently
local-first via `localStorage`), multi-device sync, PWA/offline support,
spaced repetition scheduling.
