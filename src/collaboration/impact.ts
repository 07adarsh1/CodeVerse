import { grammar, graph, trace, type Facts } from "../analysis/analysis.ts";
import type { Repo } from "../city/model.ts";
import type { Scene } from "./collaboration.ts";
import { readSource } from "../github/github.ts";
import { AccessError } from "../github/quota.ts";

type Parsed = { facts: Facts; text: string };
export type Index = Map<string, Parsed>;
function definitions(entry?: Parsed) {
  const out = new Map<string, string[]>();
  if (entry)
    for (const s of entry.facts.symbols) {
      const id = (s.exported ? "export " : "") + s.kind + " " + s.name;
      if (!out.has(id)) out.set(id, []);
      out.get(id)!.push(entry.text.slice(s.start, s.end));
    }
  return out;
}

export function impact(scene: Scene, left: Index, right: Index) {
  const { base, target, delta } = scene;
  const paths = (repo: Repo) => repo.files.map((f) => f.path);
  const build = (repo: Repo, index: Index) =>
    graph(
      paths(repo),
      [...index.values()].map((v) => v.facts),
    );
  const a = build(base, left),
    b = build(target, right);
  const valid = (index: Index, p: string) =>
    index.has(p) && !index.get(p)!.facts.partial;
  const touched = new Set(
    delta.flatMap((d) => [d.before?.path, d.after?.path]),
  );
  const symbols: string[] = [],
    cycles: string[] = [],
    introduced: string[] = [],
    removed: string[] = [];
  const potential = new Set<string>();
  const ranks = new Map<string, number>();
  for (const { before, after } of delta) {
    const path = (after || before)!.path;
    const old = before && left.get(before.path),
      now = after && right.get(after.path);
    if ((!before || old) && (!after || now)) {
      const l = definitions(old),
        r = definitions(now);
      for (const id of new Set([...l.keys(), ...r.keys()]))
        if (JSON.stringify(l.get(id)) !== JSON.stringify(r.get(id)))
          symbols.push(
            (!l.has(id) ? "+ " : !r.has(id) ? "− " : "~ ") + id + " · " + path,
          );
    }
    const neighbors = new Set<string>();
    for (const [g, file] of [
      [a, before],
      [b, after],
    ] as const) {
      if (!file) continue;
      for (const edge of g.incoming.get(file.path) || []) {
        neighbors.add(edge.from);
        if (!touched.has(edge.from)) potential.add(edge.from);
      }
      for (const edge of g.outgoing.get(file.path) || [])
        if (edge.to) neighbors.add(edge.to);
    }
    if (neighbors.size) ranks.set(path, neighbors.size);
  }
  function links(g: typeof a) {
    const rows = new Map<string, { from: string; to: string }>();
    for (const { from, to } of g.edges)
      if (to && (touched.has(from) || touched.has(to)))
        rows.set(JSON.stringify([from, to]), { from, to });
    return rows;
  }
  const previous = links(a),
    current = links(b);
  const oldPaths = new Set(paths(base)),
    newPaths = new Set(paths(target));
  for (const [key, { from, to }] of current) {
    if (
      previous.has(key) ||
      !valid(right, from) ||
      (oldPaths.has(from) && !valid(left, from))
    )
      continue;
    introduced.push(from + " → " + to);
    if (cycles.length < 30 && trace(b, to).has(from))
      cycles.push(from + " → " + to + " ↝ " + from);
  }
  for (const [key, { from, to }] of previous)
    if (
      !current.has(key) &&
      valid(left, from) &&
      (!newPaths.has(from) || valid(right, from))
    )
      removed.push(from + " → " + to);
  const describe = (
    links: ReturnType<typeof current.values>,
    incoming: boolean,
  ) =>
    [...links]
      .filter((e) => touched.has(incoming ? e.to : e.from))
      .map((e) => e.from + " → " + e.to);
  return {
    "Changed declarations": symbols,
    "Resolved incoming · head": describe(current.values(), true),
    "Resolved outgoing · head": describe(current.values(), false),
    "Added resolved links": introduced,
    "Removed resolved links": removed,
    "New links closing cycles": cycles,
    "Potential dependents": [...potential],
    "Changed paths by unique neighbors": [...ranks]
      .sort((a, b) => b[1] - a[1])
      .map(([p, n]) => n + " · " + p),
  };
}
export async function inspectImpact(scene: Scene, signal: AbortSignal) {
  const worker = new Worker(
    new URL("../analysis/indexer.worker.ts", import.meta.url),
    {
      type: "module",
    },
  );
  const changed = new Set(
    scene.delta.flatMap((d) => [d.before?.path, d.after?.path]),
  );
  const reused = new Map<string, { facts: Facts; text: string }>();
  const coverage: string[] = [];
  async function analyze(repo: Repo) {
    const index: Index = new Map();
    const candidates = repo.files
      .filter((f) => grammar(f.path) || f.path.split("/").pop() === "go.mod")
      .sort(
        (a, b) => Number(changed.has(b.path)) - Number(changed.has(a.path)),
      );
    let bytes = 0;
    for (const f of candidates.slice(0, 40)) {
      signal.throwIfAborted();
      if (bytes + f.size > 4000000) continue;
      bytes += f.size;
      const key = JSON.stringify([f.sha, f.path]);
      const hit = f.sha && reused.get(key);
      if (hit) {
        index.set(f.path, hit);
        continue;
      }
      let text: string;
      try {
        text = await readSource(repo, f, signal);
      } catch (e) {
        signal.throwIfAborted();
        if (e instanceof AccessError) throw e;
        continue;
      }
      signal.throwIfAborted();
      const facts = await new Promise<Facts | undefined>((resolve, reject) => {
        const abort = () => reject(signal.reason);
        signal.addEventListener("abort", abort, { once: true });
        worker.onmessage = (e) => {
          signal.removeEventListener("abort", abort);
          resolve(e.data.facts);
        };
        worker.onerror = () => reject(Error("Analysis worker unavailable."));
        worker.postMessage({ id: 1, path: f.path, text });
      });
      if (facts) {
        index.set(f.path, { facts, text });
        reused.set(key, { facts, text });
      }
    }
    coverage.push(
      index.size +
        "/" +
        candidates.length +
        " eligible · " +
        [...index.values()].filter((v) => v.facts.partial).length +
        " partial",
    );
    return index;
  }
  try {
    const a = await analyze(scene.base),
      b = await analyze(scene.target);
    signal.throwIfAborted();
    return { coverage, rows: impact(scene, a, b) };
  } finally {
    worker.terminate();
  }
}
