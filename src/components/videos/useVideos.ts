"use client";

import { useStudyState } from "@/lib/study/store";
import type { StudyVideo } from "@/lib/videos";

const NONE: StudyVideo[] = [];
export const useVideos = () => useStudyState<StudyVideo[]>("global", "videos", NONE);
