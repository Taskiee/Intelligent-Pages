import QuizPage from "@/components/study/QuizPage";

export default async function QuizPageRoute({ searchParams }: { searchParams: Promise<{ book?: string }> }) {
  return <QuizPage bookId={(await searchParams).book} />;
}
