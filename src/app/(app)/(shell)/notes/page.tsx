import NotesPage from "@/components/notes/NotesPage";

export default async function NotesPageRoute({ searchParams }: { searchParams: Promise<{ book?: string }> }) {
  return <NotesPage bookId={(await searchParams).book} />;
}
