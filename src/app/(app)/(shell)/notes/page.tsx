import NotesPage from "@/components/notes/NotesPage";

export default async function NotesPageRoute({ searchParams }: { searchParams: Promise<{ book?: string; note?: string; group?: string }> }) {
  const { book, note, group } = await searchParams;
  return <NotesPage bookId={book} noteId={note} groupId={group} />;
}
