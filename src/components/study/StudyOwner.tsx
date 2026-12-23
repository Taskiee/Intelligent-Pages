"use client";

import { setStudyOwner } from "@/lib/study/store";

/** Ties saved study data to the signed-in account before anything reads it. */
export default function StudyOwner({ userId, children }: { userId: string | null; children: React.ReactNode }) {
  if (userId && typeof window !== "undefined") setStudyOwner(userId);
  return <>{children}</>;
}
