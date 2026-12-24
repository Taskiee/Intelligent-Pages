import CardsPage from "@/components/study/CardsPage";

export default async function CardsPageRoute({ searchParams }: { searchParams: Promise<{ book?: string }> }) {
  return <CardsPage bookId={(await searchParams).book} />;
}
