"use client";

import { useStudyState } from "@/lib/study/store";

const NONE: Record<string, string> = {};
/** When each book was last opened, by book id. The books table only knows when a row last changed. */
export const useOpened = () => useStudyState<Record<string, string>>("global", "opened", NONE);
