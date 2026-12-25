import { notFound } from "next/navigation";
import GamePage from "@/components/arcade/GamePage";

const GAMES = ["football", "racing", "runner"] as const;
export default async function GameRoute({ params }: { params: Promise<{ game: string }> }) {
  const { game: name } = await params;
  const game = GAMES.find((g) => g === name);
  if (!game) notFound();
  return <GamePage game={game} />;
}
