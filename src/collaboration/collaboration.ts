import { parseURL } from "../github/github.ts";
import { HistoryClient, changes, type Change, type Commit } from "../history/history.ts";
import type { Repo } from "../city/model.ts";

export type User = {
  login: string;
  avatar_url?: string;
  contributions?: number;
};
export type Review = {
  user: User | null;
  state: string;
  submitted_at?: string;
  body?: string;
};
export type Pull = {
  number: number;
  title: string;
  user: User | null;
  body?: string;
  state: string;
  merged_at?: string;
  created_at: string;
  updated_at: string;
  closed_at?: string;
  draft?: boolean;
  labels: { name: string }[];
  base: { sha: string; ref: string };
  head: { sha: string; ref: string; repo: { full_name: string } | null };
  additions?: number;
  deletions?: number;
  changed_files?: number;
  review_comments?: number;
};
export type Entry = {
  filename: string;
  previous_filename?: string;
  status: string;
  sha?: string;
  additions?: number;
  deletions?: number;
};
export const status = (p: Pull) =>
  p.merged_at ? "merged" : p.draft && p.state === "open" ? "draft" : p.state;
const sha = (s: string) => {
  if (!/^[a-f0-9]{40}$/.test(s)) throw Error("Missing or invalid commit SHA.");
  return s;
};
export const identity = (c: Commit) =>
  c.login ? "@" + c.login : c.author + " · unverified · " + c.sha.slice(0, 9);
export const directory = (path: string) =>
  path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "(root)";
export function districts(paths: string[]) {
  return [
    ...new Set(
      paths.map((p) => (p.includes("/") ? p.split("/")[0] : "(root)")),
    ),
  ];
}
export type Contribution = {
  commit: Commit;
  entries: Entry[];
  partial: boolean;
};
export function aggregate(samples: Contribution[]) {
  const files = new Map<string, Commit[]>(),
    people = new Map<string, Commit[]>(),
    dirs = new Map<string, number>();
  const seen = new Set<string>();
  for (const { commit, entries } of [...samples].sort((a, b) =>
    b.commit.date.localeCompare(a.commit.date),
  )) {
    if (seen.has(commit.sha)) continue;
    seen.add(commit.sha);
    const key = identity(commit);
    if (!people.has(key)) people.set(key, []);
    people.get(key)!.push(commit);
    const paths = new Set(entries.map((e) => e.filename));
    for (const path of paths) {
      if (!files.has(path)) files.set(path, []);
      files.get(path)!.push(commit);
    }
    for (const d of new Set([...paths].map(directory)))
      dirs.set(d, (dirs.get(d) || 0) + 1);
  }
  return { files, dirs, people };
}
export function manifest(delta: Change[], files: Entry[], scope = "") {
  const within = (p?: string) => !!p && (!scope || p.startsWith(scope + "/"));
  const rows = files.filter(
    (f) => within(f.filename) || within(f.previous_filename),
  );
  const byPath = new Map(rows.map((f) => [f.filename, f]));
  return (
    rows.length === delta.length &&
    delta.every((d) => {
      const f = byPath.get((d.after || d.before)!.path);
      if (!f) return false;
      if (d.after && f.sha && d.after.sha !== f.sha) return false;
      if (f.status === "renamed")
        return d.before?.path === f.previous_filename && d.kind === "renamed";
      return (
        d.kind === f.status || (d.kind === "modified" && f.status === "changed")
      );
    })
  );
}
export type Scene = {
  base: Repo;
  target: Repo;
  delta: Change[];
  verified: boolean;
  direct: boolean;
};
export class Collaboration {
  repo: Repo;
  history: HistoryClient;
  fork?: HistoryClient;
  cache = new Map<string, { time: number; value: unknown }>();
  constructor(repo: Repo) {
    this.repo = repo;
    this.history = new HistoryClient(repo);
  }
  async get<T>(path: string, signal: AbortSignal, fresh = false): Promise<T> {
    signal.throwIfAborted();
    const hit = this.cache.get(path);
    if (!fresh && hit && Date.now() - hit.time < 60000) return hit.value as T;
    const value = await this.history.get(path, signal);
    // Avoid retaining patch text in the response cache.
    if (path.includes("/files?") || path.startsWith("/commits/")) return value;
    if (this.cache.size >= 32)
      this.cache.delete(this.cache.keys().next().value!);
    this.cache.set(path, { time: Date.now(), value });
    return value;
  }
  async page<T>(path: string, signal: AbortSignal) {
    const rows = await this.get<T[]>(path, signal);
    if (!Array.isArray(rows) || rows.some((r) => !r || typeof r !== "object"))
      throw Error("Incomplete GitHub response.");
    for (const row of rows) {
      if (
        path.startsWith("/contributors") &&
        typeof (row as User).login !== "string"
      )
        throw Error("Missing contributor login.");
      if (
        path.includes("/files?") &&
        typeof (row as Entry).filename !== "string"
      )
        throw Error("Missing file path.");
      if (
        path.startsWith("/pulls?") &&
        !Number.isSafeInteger((row as Pull).number)
      )
        throw Error("Missing pull request number.");
    }
    return rows;
  }
  async detail(n: number, signal: AbortSignal) {
    const p = await this.get<Pull>("/pulls/" + n, signal, true);
    if (p.number !== n || !p.base || !p.head)
      throw Error("Incomplete pull request metadata.");
    return p;
  }
  async files(p: Pull, page: number, signal: AbortSignal) {
    const rows = await this.page<Entry>(
      "/pulls/" + p.number + "/files?per_page=100&page=" + page,
      signal,
    );
    return rows.map(
      ({ filename, previous_filename, status, sha, additions, deletions }) => ({
        filename,
        previous_filename,
        status,
        sha,
        additions,
        deletions,
      }),
    );
  }
  async scene(
    p: Pull,
    entries: Entry[],
    direct: boolean,
    signal: AbortSignal,
  ): Promise<Scene> {
    const name = p.head.repo?.full_name;
    if (!name)
      throw Error(
        "Head repository unavailable. The fork may have been deleted.",
      );
    parseURL("https://github.com/" + name);
    const left = sha(p.base.sha),
      right = sha(p.head.sha);
    const start = direct
      ? sha((await this.history.resolve(p.base.ref, signal)).meta.sha)
      : sha(
          (
            await this.get<{ merge_base_commit?: { sha: string } }>(
              "/compare/" + left + "..." + right + "?per_page=1",
              signal,
            )
          ).merge_base_commit?.sha || "",
        );
    if (name !== this.repo.name && this.fork?.origin.name !== name) {
      const fork = {
        ...this.repo,
        name,
        files: [],
        sha: undefined,
        stars: undefined,
        forks: undefined,
        description: undefined,
      };
      this.fork = new HistoryClient(fork);
    }
    const snapshot = (client: HistoryClient, id: string) =>
      client.snapshot(
        { sha: id, parents: [], author: "", message: "", date: "" },
        signal,
      );
    const base = await snapshot(this.history, start);
    const target = await snapshot(
      name === this.repo.name ? this.history : this.fork!,
      right,
    );
    const hints = new Map<string, string>();
    if (!direct)
      for (const f of entries)
        if (f.status === "renamed" && f.previous_filename)
          hints.set(f.filename, f.previous_filename);
    const delta = changes(base.files, target.files, hints);
    const verified =
      !direct &&
      entries.length === p.changed_files &&
      manifest(delta, entries, this.repo.scope);
    return { base, target, delta, verified, direct };
  }
  async activity(meta: Commit, signal: AbortSignal): Promise<Contribution> {
    const detail = await this.get<{ sha: string; files?: Entry[] }>(
      "/commits/" + sha(meta.sha),
      signal,
    );
    if (
      detail.sha !== meta.sha ||
      !Array.isArray(detail.files) ||
      detail.files.some((f) => typeof f?.filename !== "string")
    )
      throw Error("Incomplete commit information.");
    return {
      commit: meta,
      partial: detail.files.length >= 300,
      entries: detail.files.map(({ filename, status }) => ({
        filename,
        status,
      })),
    };
  }
}
