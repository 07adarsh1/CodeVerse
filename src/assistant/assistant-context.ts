import type { Facts, Graph } from "../analysis/analysis.ts";
import type { Comparison } from "../state.ts";
import type { FileNode, Repo } from "../city/model.ts";
import { readSource } from "../github/github.ts";
import { AccessError } from "../github/quota.ts";

export type Ref = {
  id: string;
  side: number;
  path: string;
  start: number;
  end: number;
};
// Normalize grouped references before validating each against its own excerpt.
export function normalizeCitations(text: string) {
  return text.replace(
    /\[(?:observed\s+in\s+)?(S\d{1,2}(?::L\d{1,6}(?:[-\u2010-\u2014]L?\d{1,6})?)?(?:,\s*S\d{1,2}(?::L\d{1,6}(?:[-\u2010-\u2014]L?\d{1,6})?)?)*)\]/g,
    (_, group: string) => "[" + group.replace(/,\s*/g, "] [") + "]",
  );
}
export function citation(text: string, refs: Ref[]) {
  const match =
    /^\[(S\d{1,2})(?::L(\d{1,6})(?:[-\u2010-\u2014]L?(\d{1,6}))?)?\]$/.exec(
      text,
    );
  if (!match) return;
  const ref = refs.find((r) => r.id === match[1]);
  if (!ref) return;
  const line = match[2] ? Number(match[2]) : ref.start;
  if (match[2] && (!ref.start || line < ref.start || line > ref.end)) return;
  if (match[3] && (Number(match[3]) < line || Number(match[3]) > ref.end))
    return;
  return { ref, line };
}
export function mentioned(text: string, refs: Ref[]) {
  const files = new Set<string>();
  for (const m of normalizeCitations(text).matchAll(
    /\[S\d{1,2}(?::L\d{1,6}(?:[-\u2010-\u2014]L?\d{1,6})?)?\]/g,
  )) {
    const item = citation(m[0], refs);
    if (item?.ref.side === 0) files.add(item.ref.path);
  }
  for (const f of refs) if (!f.side && text.includes(f.path)) files.add(f.path);
  return [...files];
}
export function neighbors(graph: Graph, path: string) {
  const set = new Set<string>();
  for (const e of graph.outgoing.get(path) || []) if (e.to) set.add(e.to);
  for (const e of graph.incoming.get(path) || []) set.add(e.from);
  return [...set];
}
const readable = (p: string) =>
  p.length < 500 &&
  !/(^|\/)(\.env.*|\.npmrc|\.netrc|id_rsa|id_ed25519|credentials.*|secrets?.*|.*\.(pem|pfx|key|p12|token|png|jpg|webp|gif|mp4|pdf|woff2?|wasm|zip|lock))$/i.test(
    p,
  );
function terms(question: string) {
  return [...new Set(question.toLowerCase().match(/[\w$-]{3,}/g) || [])]
    .filter(
      (t) =>
        ![
          "the",
          "file",
          "and",
          "from",
          "this",
          "for",
          "its",
          "are",
          "how",
          "what",
          "does",
          "can",
          "explain",
          "where",
          "with",
          "that",
          "about",
          "which",
          "repository",
          "code",
          "find",
          "when",
        ].includes(t),
    )
    .slice(0, 18);
}
export function rank(
  files: FileNode[],
  facts: Map<string, Facts>,
  g: Graph,
  question: string,
  selected?: string,
  comparison?: Comparison,
  match?: string,
) {
  const words = terms(question);
  const related = new Set(selected ? neighbors(g, selected) : []);
  const changed = new Set(comparison?.delta.map((d) => d.after?.path));
  return files
    .filter((f) => readable(f.path) && f.size <= 300000)
    .map((f) => {
      const path = f.path,
        lower = path.toLowerCase(),
        info = facts.get(path);
      const symbol = info?.symbols.find((s) =>
        words.includes(s.name.toLowerCase()),
      );
      let score = path === selected ? 500 : 0;
      if (symbol) score += 160;
      if (path === match) score += 32;
      if (changed.has(path)) score += 70;
      if (related.has(path)) score += 45;
      if (question.toLowerCase().includes(lower)) score += 210;
      for (const w of words) if (lower.includes(w)) score += 22;
      if (
        /^(readme\.md|package\.json|go\.mod|cargo\.toml|pyproject\.toml)$/.test(
          lower,
        )
      )
        score += 14;
      if (/(^|\/)(main|index|app|server|router)\.\w+$/.test(lower)) score += 10;
      score += Math.min(12, g.incoming.get(path)?.length || 0);
      return { file: f, score, line: symbol?.line };
    })
    .sort((a, b) => b.score - a.score);
}
type Index = {
  repo: Repo;
  add?: (f: FileNode, text: string) => Promise<void>;
  facts: Map<string, Facts>;
  network: () => Graph;
  search: (
    query: string,
    kind: string,
    paths: string[],
  ) => Promise<{ path: string; line: number }[]>;
};
export async function retrieve(
  repo: Repo,
  comparison: Comparison | undefined,
  selected: string | undefined,
  question: string,
  index: Index,
  signal: AbortSignal,
) {
  if (index.repo !== repo) throw Error("Snapshot changed.");
  let graph = index.network();
  const termsList = terms(question);
  const term = termsList
    .filter((t) => t.length > 4)
    .sort((a, b) => b.length - a.length)[0];
  const match =
    term && index.facts.size
      ? (await index.search(term, "Content", [...index.facts.keys()]))[0]
      : undefined;
  signal.throwIfAborted();
  const ranked = rank(
    repo.files,
    index.facts,
    graph,
    question,
    selected,
    comparison,
    match?.path,
  );
  const picks: { side: number; path: string; line: number }[] = [];
  const notes: string[] = [];
  const changes = comparison?.delta || [];
  const review = comparison?.review;
  if (review)
    notes.push(
      "PR #" +
        review.number +
        " " +
        review.title.slice(0, 200) +
        " · " +
        (review.direct
          ? "direct base tip comparison"
          : review.verified
            ? "verified PR manifest"
            : "unverified snapshot comparison"),
      review.impact
        ? "Sampled PR impact: " + review.impact.slice(0, 800)
        : "No impact scan.",
    );
  if (comparison)
    notes.push(
      "Base → target: " +
        changes.length +
        " changes. " +
        changes
          .slice(0, 10)
          .map(
            (d) =>
              d.kind +
              " " +
              (d.before?.path || d.after?.path) +
              (d.kind === "renamed" ? " → " + d.after?.path : ""),
          )
          .join("; ")
          .slice(0, 480),
    );
  notes.push(
    "Target " +
      repo.files.length +
      " files. " +
      (selected ? "Selected " + selected : ""),
  );
  const seen = new Set<string>();
  const deleted = changes.find(
    (d) => !d.after && d.before && readable(d.before.path),
  );
  const limit = deleted ? 4 : 5;
  async function source(side: number, f: FileNode, line?: number) {
    if (
      !readable(f.path) ||
      f.size > 300000 ||
      seen.has(side + f.path) ||
      picks.length >= 5
    )
      return;
    seen.add(side + f.path);
    try {
      const text = await readSource(side ? comparison!.base : repo, f, signal);
      signal.throwIfAborted();
      if (!side && !index.facts.has(f.path)) {
        await index.add?.(f, text);
        signal.throwIfAborted();
        graph = index.network();
      }
      const lines = text.split("\n");
      const anchor =
        line ||
        lines.findIndex((l) =>
          termsList.some((t) => l.toLowerCase().includes(t)),
        ) + 1 ||
        1;
      picks.push({ side, path: f.path, line: anchor });
      return lines;
    } catch (e) {
      signal.throwIfAborted();
      if (e instanceof AccessError) throw e;
    }
  }
  const candidates = ranked.filter((r) => r.score > 0);
  if (
    !candidates.length &&
    /architecture|tour|overview|onboard|contributor/i.test(question)
  ) {
    candidates.push(
      ...ranked
        .filter((r) => /\.(tsx?|jsx?|py|java|rs|go)$/i.test(r.file.path))
        .sort(
          (a, b) =>
            a.file.path.split("/").length - b.file.path.split("/").length,
        )
        .slice(0, 3),
    );
  }
  for (const r of candidates.slice(0, limit)) {
    const path = r.file.path;
    const target = await source(
      0,
      r.file,
      r.line || (match?.path === path ? match.line : undefined),
    );
    const change = changes.find((d) => d.after?.path === path);
    if (change?.before && target && picks.length < limit) {
      const old = await source(1, change.before);
      if (old && !r.line) {
        let i = 0;
        while (i < old.length && old[i] === target[i]) i++;
        if (i < Math.max(old.length, target.length)) {
          picks[picks.length - 1].line = Math.min(i + 1, old.length);
          picks[picks.length - 2].line = Math.min(i + 1, target.length);
        }
      }
    }
    const info = index.facts.get(path);
    if (info)
      notes.push(
        path +
          (info.partial ? " (partial)" : "") +
          " declarations " +
          info.symbols
            .slice(0, 5)
            .map((s) => s.kind + " " + s.name + " L" + s.line)
            .join(", "),
      );
    const incoming = graph.incoming
      .get(path)
      ?.map((e) => e.from)
      .slice(0, 4);
    const outgoing = graph.outgoing
      .get(path)
      ?.flatMap((e) => (e.to ? [e.to] : []))
      .slice(0, 4);
    if (incoming?.length || outgoing?.length)
      notes.push(
        path +
          " imports " +
          (outgoing || []).join(", ") +
          "; imported by " +
          (incoming || []).join(", "),
      );
    if (picks.length >= limit) break;
  }
  if (deleted?.before) {
    await source(1, deleted.before);
  }
  notes.unshift(
    "Indexed " + index.facts.size + " target files. All data is a sample.",
  );
  notes.push(
    "Other ranked target paths: " +
      ranked
        .slice(0, 20)
        .map((r) => r.file.path)
        .join(", "),
  );
  return { picks, context: notes.join("\n").slice(0, 3000) };
}
