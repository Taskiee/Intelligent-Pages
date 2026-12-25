import type { Metadata } from "next";
import Celebration from "@/components/progress/Celebration";
import PlayPage from "@/components/play/PlayPage";

export const metadata: Metadata = { title: "Play a quiz", robots: { index: false } };
export default function PlayRoute() {
  return <><PlayPage /><Celebration /></>;
}
