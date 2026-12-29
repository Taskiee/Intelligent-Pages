# Owld

Upload a book, listen to it in a natural voice, and follow along on the original page. Collections, notes, a planner with calendar and reminders, quizzes, revision cards, a sketch board, sharing, streaks and three quiz games sit beside it.

Next.js 15, Supabase, PDF.js, Kokoro TTS (in the browser), Gemini and Groq.

## Set up

1. **Database.** In the Supabase SQL Editor, run every file in `supabase/migrations` in order. All are safe to run again, and existing books, notes and progress are kept. Upgrading from AI Book Reader? You only need `0003_voice_book_reader.sql`. **Run it before deploying this version.**
2. **Sign-in.** In Supabase, under Authentication, turn on Email and Google, and add `<your site>/auth/callback` as a redirect URL.
3. **Settings.** Copy `.env.example` to `.env.local` and fill it in. On Vercel, add the same values under Environment Variables.
4. **Run.** `npm install`, then `npm run dev`. Check changes with `npm test` and `npm run build`.

## How it fits together

Every format and extraction method is converted to one **Structured Document Model** (`src/lib/document/model.ts`): a list of headings, paragraphs, equations, tables, figures and captions, each with an id and a position on the page. Everything else reads from it.

| Part | Where |
|---|---|
| PDF layout: columns, tables, charts, equations | `src/lib/document/pdfStructure.ts` |
| Word and EPUB | `src/lib/document/flow.ts` |
| Scans | `src/lib/document/ocr.ts` (in the browser), `src/app/api/extract-page` (Gemini) |
| What gets said, sentence by sentence | `src/lib/narration/text.ts` |
| Playback queue, skipping, page turns | `src/lib/narration/player.ts` |
| Kokoro | `src/lib/narration/kokoro.ts`, `public/tts/worker-2.js`, `public/tts/keep.js` |
| AI services and fallback | `src/lib/ai/providers.ts` |
| Limits (timers, tasks, cards, quiz range) | `src/lib/study/rules.ts` |
| Synced study data | `src/lib/study/store.ts` |
| Sidebar, top bar, library data | `src/components/shell` |
| Library, upload, processing | `src/components/library` |
| Whiteboards and templates | `src/components/sketch`, `src/hooks/useBoards.ts` |
| Colours and type | `src/app/globals.css`, `tailwind.config.ts` |

## Good to know

- **Narration** runs on the reader's own device, so it costs nothing per use. The voice is a one-time 92 MB download from Hugging Face. Speed depends on the device: slow ones wait now and then, and pausing lets them get ahead. The player offers a faster voice on devices with a supported graphics chip (326 MB).
- **`Cross-Origin-*` headers** in `next.config.mjs` let Kokoro use several processor cores. Without them narration is several times slower.
- **AI order** is Gemini, Groq, then xAI's Grok, using whichever keys are set. When one hits its limit or gives a bad answer, the next is tried. Google may use free-tier content to improve its products, so avoid confidential documents on a free key.
- **Daily AI allowance** per account: 100 questions, 30 quizzes or cards, 200 Gemini pages. Change it in `use_ai_credit` (migration 0003).
- **`.doc` files** give up their text and tables, but not pictures, equations or layout. `.docx` keeps them, except Word charts.
- **OCR** reads English. Gemini AI extraction reads other languages, but both narrator voices are English.
- **Supabase's free plan** limits files to 50 MB.
