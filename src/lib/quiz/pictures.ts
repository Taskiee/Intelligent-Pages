"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { keepText, keptText } from "@/lib/offline";

/**
 * Pictures of formulas and charts from an uploaded paper. They're kept apart
 * from the quiz, because the quiz is saved again after every answer.
 */
export type Pictures = Record<string, string>;
const NONE: Pictures = {};
const open = new Map<string, Promise<Pictures>>();
const keyOf = (id: string) => `quizPictures:${id}`;

export async function savePictures(id: string, pictures: Pictures) {
  open.set(id, Promise.resolve(pictures));
  void keepText(`quiz/${id}`, pictures);
  const supabase = createClient();
  const { data } = await supabase.auth.getSession();
  if (!data.session) return;
  const { error } = await supabase.from("study_state").upsert({ user_id: data.session.user.id, scope: "global", key: keyOf(id), book_id: null, value: pictures, updated_at: new Date().toISOString() }, { onConflict: "user_id,scope,key" });
  if (error) console.warn("[quiz] pictures are only on this device:", error.message);
}
export function loadPictures(id: string): Promise<Pictures> {
  let job = open.get(id);
  if (!job) {
    job = (async () => {
      const { data } = await createClient().from("study_state").select("value").eq("scope", "global").eq("key", keyOf(id)).maybeSingle();
      if (data) void keepText(`quiz/${id}`, data.value);
      return (data?.value as Pictures | undefined) ?? (await keptText<Pictures>(`quiz/${id}`)) ?? NONE;
    })();
    open.set(id, job);
    // Nothing found may only mean no connection, so it's looked for again next time.
    void job.then((p) => p === NONE && open.delete(id), () => open.delete(id));
  }
  return job;
}
export async function forgetPictures(id: string) {
  open.delete(id);
  await createClient().from("study_state").delete().eq("scope", "global").eq("key", keyOf(id));
}
/** Null while loading. */
export function usePictures(quiz: { pictures?: string; pics?: Pictures }): Pictures | null {
  const { pictures, pics } = quiz;
  const [found, setFound] = useState<{ id: string; all: Pictures } | null>(null);
  useEffect(() => {
    if (!pictures || pics) return;
    let live = true;
    loadPictures(pictures).then((all) => live && setFound({ id: pictures, all }), () => live && setFound({ id: pictures, all: NONE }));
    return () => void (live = false);
  }, [pictures, pics]);
  if (pics) return pics;
  if (!pictures) return NONE;
  return found?.id === pictures ? found.all : null;
}
