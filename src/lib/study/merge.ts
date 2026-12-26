import { mergeRewards, type Rewards } from "./rewards";

/** Lists of names to dates or versions, where every entry stands alone. */
const MAPS = new Set(["opened", "covers", "videoTopics"]);
const idOf = (x: unknown) => {
  const o = x as { id?: unknown; page?: unknown } | null;
  return typeof x === "object" && o ? String(o.id ?? o.page ?? JSON.stringify(x)) : String(x);
};

/**
 * Two devices changed the same thing apart from each other. Lists keep
 * everything from both, with this device's version of an item that is in both.
 * Something deleted on one of them may return, which beats losing work.
 */
export function mergeCopies(key: string, here: unknown, account: unknown): unknown {
  if (Array.isArray(here) && Array.isArray(account)) {
    const mine = new Set(here.map(idOf));
    const theirs = account.filter((x) => !mine.has(idOf(x)));
    const all = [...here, ...theirs];
    return all.every((x) => typeof (x as { page?: unknown })?.page === "number") ? all.sort((a, b) => a.page - b.page) : all;
  }
  if (key === "rewards" && here && account) return mergeRewards(here as Rewards, account as Rewards);
  if (MAPS.has(key) && here && account && typeof here === "object" && typeof account === "object") return { ...account, ...here };
  return here;
}
