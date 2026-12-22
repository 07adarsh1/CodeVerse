import { quota, blocked } from "../github/quota.ts";
import { request, treeFiles, shareSources } from "../github/github.ts";
import {
  layout,
  language,
  type City,
  type Lot,
  type FileNode,
  type Repo,
} from "../city/model.ts";
import { block, bend } from "../city/urban.ts";

export type Commit = {
  sha: string;
  message: string;
  author: string;
  login?: string;
  avatar?: string;
  date: string;
  parents: string[];
};
type ApiCommit = {
  author?: { login: string; avatar_url?: string } | null;
  sha: string;
  commit: {
    message: string;
    author?: { name: string };
    committer: { date: string };
  };
  parents: { sha: string }[];
  files?: { status: string; filename: string; previous_filename?: string }[];
};
function commit(c: ApiCommit): Commit {
  if (!/^[a-f0-9]{40}$/.test(c.sha))
    throw Error("Invalid commit returned by GitHub.");
  return {
    sha: c.sha,
    message: c.commit.message.slice(0, 2048),
    login: c.author?.login,
    avatar: c.author?.avatar_url,
    author: c.commit.author?.name || "Unknown author",
    date: c.commit.committer.date,
    parents: c.parents.map((p) => p.sha),
  };
}
export type Change = {
  kind: "added" | "removed" | "modified" | "renamed";
  evidence?: "GitHub rename" | "Unique identical blob";
  before?: FileNode;
  after?: FileNode;
};
export type Renames = Map<string, string>;
// Direct endpoint comparison works across merge parents and divergent branches.
export function changes(
  a: FileNode[],
  b: FileNode[],
  hints: Renames = new Map(),
) {
  const old = new Map(a.map((f) => [f.path, f]));
  const incoming: FileNode[] = [],
    result: Change[] = [];
  for (const f of b) {
    const was = old.get(f.path);
    if (!was) incoming.push(f);
    else {
      old.delete(f.path);
      if (
        !f.sha ||
        f.sha !== was.sha ||
        f.mode !== was.mode ||
        f.size !== was.size
      )
        result.push({ kind: "modified", before: was, after: f });
    }
  }
  const unique = (files: FileNode[]) => {
    const ids = new Map<string, string>();
    for (const f of files)
      if (f.sha) ids.set(f.sha, ids.has(f.sha) ? "" : f.path);
    return ids;
  };
  const from = unique(a),
    to = unique(b);
  for (const f of incoming) {
    const path =
      hints.get(f.path) ??
      (f.sha && to.get(f.sha) ? from.get(f.sha) : undefined);
    const before = path ? old.get(path) : undefined;
    if (before) old.delete(before.path);
    result.push(
      before
        ? {
            kind: "renamed",
            before,
            after: f,
            evidence: hints.has(f.path)
              ? "GitHub rename"
              : "Unique identical blob",
          }
        : { kind: "added", after: f },
    );
  }
  for (const before of old.values()) result.push({ kind: "removed", before });
  return result;
}
export function summary(files: FileNode[]) {
  const langs = new Map<string, number>();
  let size = 0;
  for (const f of files) {
    size += f.size;
    const l = language(f.path)[0];
    langs.set(l, (langs.get(l) || 0) + f.size);
  }
  return { count: files.length, size, langs };
}
export function evolve(previous: City, repo: Repo, delta: Change[]) {
  const next = layout(repo);
  next.r = Math.max(1, next.r, previous.r);
  const byPath = new Map(previous.lots.map((f) => [f.path, f]));
  for (const c of delta)
    if (c.kind === "renamed")
      byPath.set(c.after!.path, byPath.get(c.before!.path)!);
  const key = (l: { x: number; z: number }) => l.x + "," + l.z;
  const taken = new Set(previous.lots.map(key));
  const free: { x: number; z: number }[] = [];
  for (let r = 0; r <= next.r; r++)
    for (let i = -r; i <= r; i++)
      for (let j = -r; j <= r; j++) {
        if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue;
        for (let k = 0; k < 16; k++) {
          const z = j * 16 + (Math.floor(k / 4) - 1.5) * 3.35;
          const p = { z, x: block(i) + bend(z) + ((k % 4) - 1.5) * 3.35 };
          if (!taken.has(key(p))) free.push(p);
        }
      }
  let index = 0;
  for (const d of next.districts) {
    d.lots = d.lots.map((f): Lot => {
      const was = byPath.get(f.path);
      if (was) {
        if (
          was.path === f.path &&
          was.sha === f.sha &&
          was.mode === f.mode &&
          was.h === f.h
        )
          return was;
        return { ...f, x: was.x, z: was.z, seed: was.seed };
      }
      while (index < free.length && taken.has(key(free[index]))) index++;
      const p = taken.has(key(f)) ? free[index++] : f;
      if (!p) throw Error("No free parcels for this transition.");
      taken.add(key(p));
      return { ...f, x: p.x, z: p.z };
    });
    d.peak = d.lots.reduce((a, b) => (a.h > b.h ? a : b));
  }
  next.lots = next.districts.flatMap((d) => d.lots);
  return next;
}
class Recent<T> extends Map<string, T> {
  constructor(privateLimit: number) {
    super();
    this.limit = privateLimit;
  }
  limit: number;
  remember(key: string, v: T) {
    this.delete(key);
    this.set(key, v);
    if (this.size > this.limit) this.delete(this.keys().next().value!);
    return v;
  }
}
export class HistoryClient {
  origin: Repo;
  snapshots = new Recent<Repo>(8);
  details = new Recent<{ meta: Commit; hints: Renames }>(32);
  samples = new Recent<ReturnType<typeof summary>>(600);
  parents = new Recent<string[]>(640);
  get remaining() {
    return blocked() ? 0 : (quota.getState().remaining ?? 0);
  }
  pages = new Recent<{ items: Commit[]; complete: boolean }>(20);
  constructor(repo: Repo) {
    this.origin = repo;
    if (repo.sha) this.snapshots.set(repo.sha, repo);
  }
  async get(path: string, signal: AbortSignal) {
    const res = await request(
      this.origin.name,
      path,
      signal,
      false,
      this.origin.authenticated,
    );

    const data = await res.json();
    signal.throwIfAborted();
    return data;
  }
  async resolve(ref: string, signal: AbortSignal) {
    if (!ref || /^\.+$/.test(ref))
      throw Error("Enter a branch, tag or commit.");
    const known = this.details.get(ref);
    if (known) return known;
    const data: ApiCommit = await this.get(
      "/commits/" + encodeURIComponent(ref),
      signal,
    );
    const meta = commit(data),
      hints: Renames = new Map();
    this.parents.remember(meta.sha, meta.parents);
    for (const f of data.files || [])
      if (f.status === "renamed" && f.previous_filename)
        hints.set(f.filename, f.previous_filename);
    return this.details.remember(meta.sha, { meta, hints });
  }
  async page(
    sha: string,
    n: number,
    since: string,
    until: string,
    signal: AbortSignal,
  ) {
    if (since && until && since > until) throw Error("Start must precede end.");
    signal.throwIfAborted();
    const key = JSON.stringify([sha, n, since, until]);
    const cached = this.pages.get(key);
    if (cached) return cached;
    const data: ApiCommit[] = await this.get(
      "/commits?sha=" +
        sha +
        "&per_page=30&page=" +
        n +
        (since ? "&since=" + since + "T00:00:00Z" : "") +
        (until ? "&until=" + until + "T23:59:59Z" : ""),
      signal,
    );
    const items = data.map(commit);
    for (const item of items) this.parents.remember(item.sha, item.parents);
    return this.pages.remember(key, { items, complete: data.length < 30 });
  }
  async prefetch(meta: Commit, signal: AbortSignal) {
    if (this.remaining <= 12 || signal.aborted || this.snapshots.has(meta.sha))
      return;
    // One speculative request at most. Directory traversal waits for an explicit visit.
    await this.snapshot(meta, signal, true);
  }
  async snapshot(meta: Commit, signal: AbortSignal, speculative = false) {
    signal.throwIfAborted();
    const cached = this.snapshots.get(meta.sha);
    const files =
      cached?.files ??
      (await treeFiles(meta.sha, this.origin.scope || "", async (p) => {
        const data = await this.get(p, signal);
        if (speculative && data.truncated)
          throw Error("Deferred tree traversal");
        return data;
      }));
    signal.throwIfAborted();
    const repo = {
      ...this.origin,
      ref: meta.sha.slice(0, 8),
      sha: meta.sha,
      date: meta.date,
      message: meta.message,
      files,
    };
    shareSources(this.origin, repo);
    this.samples.remember(meta.sha, summary(files));
    return this.snapshots.remember(meta.sha, repo);
  }
  async compare(a: Repo, b: Repo, signal: AbortSignal, cachedOnly = false) {
    let delta = changes(a.files, b.files);
    if (
      delta.some((d) => d.kind === "added") &&
      delta.some((d) => d.kind === "removed")
    ) {
      // GitHub commit file hints are relative to its first parent only.
      if (this.parents.get(b.sha!)?.[0] === a.sha) {
        if ((cachedOnly || blocked()) && !this.details.has(b.sha!))
          return delta;
        const { hints } = await this.resolve(b.sha!, signal);
        return changes(a.files, b.files, hints);
      }
      if (this.parents.get(a.sha!)?.[0] === b.sha) {
        if ((cachedOnly || blocked()) && !this.details.has(a.sha!))
          return delta;
        const reverse = await this.resolve(a.sha!, signal);
        delta = changes(
          a.files,
          b.files,
          new Map([...reverse.hints].map(([to, from]) => [from, to])),
        );
      }
    }
    return delta;
  }
}
