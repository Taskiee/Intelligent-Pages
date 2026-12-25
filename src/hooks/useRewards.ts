"use client";

import { useCallback } from "react";
import { toast } from "@/components/ui/Toasts";
import { celebrate } from "@/lib/celebrate";
import { NO_REWARDS, POINTS, badges, give, level, totalOf, type Rewards, type Source } from "@/lib/study/rewards";
import { dayKey } from "@/lib/study/rules";
import { useStudyReady, useStudyState } from "@/lib/study/store";

export function useRewards() {
  const [rewards, setRewards] = useStudyState<Rewards>("global", "rewards", NO_REWARDS);
  const ready = useStudyReady("global", "rewards");
  /** Pays for each thing once a day. `quiet` leaves out the "+10", for things done without a click. */
  const award = useCallback((source: Source, key: string, count = 1, quiet = false) => {
    let before: Rewards | null = null;
    let after: Rewards | null = null;
    setRewards((prev) => {
      const next = give(prev, new Date(), source, count, key);
      before ??= prev;
      after ??= next;
      return next;
    });
    if (!before || !after || before === after) return;
    const [a, b, today] = [before as Rewards, after as Rewards, dayKey()];
    const [had, has] = [a.days[today]?.p ?? 0, b.days[today]?.p ?? 0];
    if (!quiet) celebrate("small", `+${count * POINTS[source]}`);
    const won = badges(b).filter((x, i) => x.have >= x.need && badges(a)[i].have < x.need);
    const now = level(totalOf(b, "p")).level;
    const news = [
      had < b.goal && has >= b.goal && "Daily goal reached.",
      now > level(totalOf(a, "p")).level && `You're now level ${now}.`,
      ...won.map((w) => `New badge: ${w.name}.`),
    ].filter(Boolean);
    if (news.length) {
      toast(news.join(" "), 6000);
      celebrate("big");
    }
  }, [setRewards]);
  const setGoal = useCallback((goal: number) => setRewards((prev) => ({ ...prev, goal })), [setRewards]);
  return { rewards, ready, award, setGoal };
}
