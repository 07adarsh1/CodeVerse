import {
  changes,
  evolve,
  type Change,
  type Commit,
  HistoryClient,
} from "./history";
import { set, useStore, type Transition, type Comparison } from "../state";
import type { City, Repo } from "../city/model";

export function comparison(
  city: City,
  base: Repo,
  delta: Change[],
): Comparison {
  const inverse = delta.map((c) => ({
    ...c,
    before: c.after,
    after: c.before,
  }));
  const deleted = new Set(
    delta.filter((d) => !d.after).map((d) => d.before!.path),
  );
  const ghosts = deleted.size
    ? evolve(city, base, inverse).lots.filter((l) => deleted.has(l.path))
    : [];
  return { base, delta, ghosts };
}

export async function visit(
  client: HistoryClient,
  meta: Commit,
  base: Repo | undefined,
  signal: AbortSignal,
  cachedOnly = false,
) {
  const { city, repo: current } = useStore.getState();
  const target = await client.snapshot(meta, signal);
  const moved = current.sha !== target.sha;
  const delta = moved
    ? await client.compare(current, target, signal, cachedOnly)
    : [];
  const next = moved ? evolve(city, target, delta) : city;
  const previous = new Map(city.lots.map((l) => [l.path, l]));
  const transition: Transition = { from: new Map(), removed: [] };
  for (const d of delta) {
    if (d.kind === "renamed")
      previous.set(d.after!.path, previous.get(d.before!.path)!);
    if (!d.after) {
      const l = previous.get(d.before!.path)!;
      transition.removed.push(l);
      transition.from.set(l, -1);
    }
  }
  for (const l of next.lots) {
    const old = previous.get(l.path);
    if (!old || old.h !== l.h) transition.from.set(l, old ? old.h / l.h : 0);
  }
  let overlay: Comparison | undefined;
  if (base)
    overlay = comparison(
      next,
      base,
      base.sha === current.sha
        ? delta
        : await client.compare(base, target, signal, cachedOnly),
    );
  signal.throwIfAborted();
  if (useStore.getState().repo !== current) throw Error("Repository changed");
  if (moved)
    set({
      repo: target,
      city: next,
      transition,
      selected: undefined,
      doorway: undefined,
      difference: undefined,
      comparison: overlay,
    });
  else set({ difference: undefined, comparison: overlay });
  return target;
}
export async function parentChanges(
  client: HistoryClient,
  meta: Commit,
  target: Repo,
  signal: AbortSignal,
  cachedOnly = false,
) {
  if (!meta.parents.length) return changes([], target.files);
  const parent = await client.snapshot(
    { sha: meta.parents[0], parents: [], date: "", message: "", author: "" },
    signal,
  );
  return client.compare(parent, target, signal, cachedOnly);
}
