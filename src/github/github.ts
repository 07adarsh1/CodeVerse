import { checkBudget, observe } from "./quota.ts";
import type { Repo, FileNode } from "../city/model.ts";
export function parseURL(input: string) {
  const match = /^https:\/\/github\.com\/([\w-]+)\/([\w.-]+)\/?$/i.exec(
    input.trim(),
  );
  if (!match || /^\.*$/.test(match[2].replace(/\.git$/i, "")))
    throw Error(
      "Enter a GitHub repository URL like https://github.com/owner/project",
    );
  return match[1] + "/" + match[2].replace(/\.git$/i, "");
}
const local =
  typeof window !== "undefined" && location.host === "127.0.0.1:4179";
export let session = local
  ? new URLSearchParams(location.hash.slice(1)).get("session")
  : null;
if (session) history.replaceState(null, "", "/");
export let hosted = false;
export let account = "";
export function endpoint(action: string) {
  return "/api/codeverse?action=" + action;
}
export async function detectHosting() {
  if (location.protocol !== "https:" || local) return;
  try {
    const response = await fetch(endpoint("session"), {
      credentials: "same-origin",
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(4000),
    });
    if (
      !response.ok ||
      !response.headers.get("content-type")?.includes("application/json")
    )
      return;
    const data = await response.json();
    hosted = true;
    if (data.login && data.csrf) {
      session = data.csrf;
      account = data.login;
    }
  } catch {
    /* A static installation still supports anonymous imports. */
  }
}
type Flight = {
  controller: AbortController;
  users: number;
  response: Promise<{ body: ArrayBuffer; headers: Headers }>;
};
const flights = new Map<string, Flight>();
export async function request(
  name: string,
  path: string,
  signal: AbortSignal,
  raw = false,
  secure = !!session,
) {
  signal.throwIfAborted();
  const key = JSON.stringify([secure, name, path, raw]);
  let item = flights.get(key);
  if (!item) {
    const controller = new AbortController();
    const response = download(
      name,
      path,
      controller.signal,
      raw,
      secure,
    ).finally(() => {
      if (flights.get(key)?.controller === controller) flights.delete(key);
    });
    item = { controller, users: 0, response };
    flights.set(key, item);
  }
  const flight = item;
  flight.users++;
  // A cancelled viewer must not interrupt another reader of the same blob.
  return new Promise<Response>((resolve, reject) => {
    const abort = () => reject(signal.reason);
    signal.addEventListener("abort", abort, { once: true });
    flight.response
      .then(({ body, headers }) => {
        if (!signal.aborted) resolve(new Response(body, { headers }));
      }, reject)
      .finally(() => signal.removeEventListener("abort", abort));
  }).finally(() => {
    if (--flight.users === 0 && flights.get(key) === flight) {
      flights.delete(key);
      flight.controller.abort();
    }
  });
}

async function download(
  name: string,
  path: string,
  signal: AbortSignal,
  raw: boolean,
  secure: boolean,
) {
  const rest = secure || !raw;
  if (rest) checkBudget();
  if (local && !session)
    throw Error("Reopen the local session link from the server terminal.");
  const res = await fetch(
    secure
      ? hosted
        ? endpoint("github")
        : "/private"
      : raw
        ? path
        : "https://api.github.com/repos/" + name + path,
    {
      signal: AbortSignal.any([signal, AbortSignal.timeout(30000)]),
      cache: "no-store",
      credentials: secure && hosted ? "same-origin" : "omit",
      referrerPolicy: "no-referrer",
      ...(secure
        ? {
            method: "POST",
            headers: {
              "X-CodeVerse": session || "",
              ...(hosted ? { "Content-Type": "application/json" } : {}),
            },
            body: JSON.stringify({ name, path }),
          }
        : {}),
    },
  );
  if (hosted && secure && res.status === 401)
    throw Error("Session expired. Sign in to GitHub again.");
  if (hosted && secure && res.status === 413)
    throw Error(
      "Repository response exceeds hosted limits. Try a smaller repository.",
    );
  await observe(res, rest);
  if (!res.ok)
    throw Error(
      res.status === 404
        ? "Repository, revision or file unavailable. Check access."
        : res.status === 409
          ? "Empty repository."
          : "GitHub returned " + res.status + ". Retry later.",
    );
  return { body: await res.arrayBuffer(), headers: res.headers };
}
export async function revisions(
  url: string,
  kind: string,
  page: number,
  signal: AbortSignal,
  secure = !!session,
) {
  const items = await (
    await request(
      parseURL(url),
      "/" + kind + "?per_page=50&page=" + page,
      signal,
      false,
      secure,
    )
  ).json();
  return items.map(
    (i: { name?: string; sha: string }) => i.name || i.sha,
  ) as string[];
}
export async function importRepo(
  url: string,
  signal: AbortSignal,
  ref = "HEAD",
  scope = "",
  secure = !!session,
): Promise<Repo> {
  const name = parseURL(url),
    get = async (path: string) =>
      (await request(name, path, signal, false, secure)).json();
  if (/^\.{1,2}$/.test(ref.trim())) throw Error("Invalid revision.");
  const info = await get("");
  const commit = await get(
    "/commits/" + encodeURIComponent(ref.trim() || "HEAD"),
  );
  const sha = commit.sha;
  const prefix = scope.trim().replace(/^\/+|\/+$/g, "");
  const files = await treeFiles(sha, prefix, get);
  if (!files.length) throw Error("No files found in this directory.");
  return {
    name: secure ? name : info.full_name,
    files,
    sha,
    scope: prefix,
    description: info.description,
    authenticated: secure,
    private: info.private,
    ref: ref === "HEAD" ? info.default_branch : ref,
    message: commit.commit?.message,
    date: commit.commit?.committer?.date,
    stars: info.stargazers_count,
    forks: info.forks_count,
  };
}
export function blobURL(repo: Repo, f: FileNode) {
  return (
    "https://github.com/" +
    repo.name +
    "/blob/" +
    repo.sha +
    "/" +
    f.path.split("/").map(encodeURIComponent).join("/")
  );
}
// Share immutable blob contents only within one import and its historical views.
const cache = new WeakMap<Repo, Map<string, string>>();
export function shareSources(origin: Repo, snapshot: Repo) {
  const store = cache.get(origin) ?? new Map<string, string>();
  cache.set(origin, store);
  cache.set(snapshot, store);
}
export async function readSource(repo: Repo, f: FileNode, signal: AbortSignal) {
  signal.throwIfAborted();
  if (f.source !== undefined) return f.source;
  if (f.size > 300000) throw Error("Preview limited to 300 KB.");
  const store = cache.get(repo) ?? new Map<string, string>();
  cache.set(repo, store);
  const id = f.sha || repo.sha + ":" + f.path;
  if (store.has(id)) return store.get(id)!;
  const res = await request(
    repo.name,
    repo.authenticated
      ? "/git/blobs/" + f.sha
      : "https://raw.githubusercontent.com/" +
          repo.name +
          "/" +
          repo.sha +
          "/" +
          f.path.split("/").map(encodeURIComponent).join("/"),
    signal,
    true,
    repo.authenticated,
  );
  const bytes = await res.arrayBuffer();
  if (bytes.byteLength > 300000) throw Error("Preview too large.");
  const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  if (text.includes("\0")) throw Error("Binary file.");
  if (store.size >= 200) store.delete(store.keys().next().value!);
  store.set(id, text);
  return text;
}

export async function lastChange(repo: Repo, f: FileNode, signal: AbortSignal) {
  const path =
    "/commits?per_page=1&sha=" +
    repo.sha +
    "&path=" +
    encodeURIComponent(f.path);
  const items = await (
    await request(repo.name, path, signal, false, repo.authenticated)
  ).json();
  const item = items[0];
  if (!item) return "No commit found for this path.";
  return [
    item.sha.slice(0, 8),
    item.commit.committer.date.slice(0, 10),
    item.commit.message.split("\n")[0],
  ].join(" · ");
}

export async function treeFiles(
  sha: string,
  prefix: string,
  get: (path: string) => Promise<{
    tree: (FileNode & { type: string; sha: string })[];
    truncated?: boolean;
  }>,
) {
  const files: FileNode[] = [];
  type Entry = FileNode & { type: string; sha: string };
  const collect = (e: Entry, path: string) => {
    if (e.type === "blob" && (!prefix || path.startsWith(prefix + "/")))
      files.push({ path, size: e.size, sha: e.sha, mode: e.mode });
    if (files.length > 6000)
      throw Error("Over 6,000 files. Choose a smaller directory.");
  };
  const root = await get("/git/trees/" + sha + "?recursive=1");
  if (root.truncated) {
    const queue = [{ id: sha, base: "" }];
    for (const { id, base } of queue) {
      const data = await get("/git/trees/" + id);
      if (data.truncated)
        throw Error(
          "GitHub returned an incomplete tree. Choose another revision.",
        );
      for (const e of data.tree as Entry[]) {
        const path = base + e.path;
        if (
          e.type === "tree" &&
          (!prefix ||
            path === prefix ||
            prefix.startsWith(path + "/") ||
            path.startsWith(prefix + "/"))
        )
          queue.push({ id: e.sha, base: path + "/" });
        else collect(e, path);
      }
    }
    files.sort((a, b) => (a.path < b.path ? -1 : 1));
  } else for (const e of root.tree) collect(e, e.path);
  return files;
}
