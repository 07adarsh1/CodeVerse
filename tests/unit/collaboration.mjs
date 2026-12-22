import test from "node:test";
import assert from "node:assert/strict";
import {
  Collaboration,
  aggregate,
  identity,
  status,
  manifest,
} from "../../src/collaboration/collaboration.ts";
import { collaborationPath } from "../../server/collaboration-path.mjs";
import { quota } from "../../src/github/quota.ts";
const id = (n) => String(n).repeat(40),
  signal = new AbortController().signal;
const repo = { name: "base/project", sha: id(1), files: [] };
const pull = {
  number: 4,
  base: { sha: id(1), ref: "main" },
  head: { sha: id(2), repo: { full_name: "fork/project" } },
  changed_files: 4,
};
test("read-only routes reject state mutations, arbitrary refs and unexpected queries", () => {
  for (const path of [
    "/pulls/1",
    "/pulls/1/files?per_page=100&page=30",
    "/pulls/1/reviews?per_page=20&page=1",
    "/contributors?per_page=20&page=1",
    "/compare/" + id(1) + "..." + id(2) + "?per_page=1",
  ])
    assert.ok(collaborationPath(path));
  for (const path of [
    "/pulls/1/merge",
    "/pulls/1/files?per_page=100&page=31",
    "/compare/main...other?per_page=1",
    "/pulls/1?token=bad",
    "/contributors",
  ])
    assert.ok(!collaborationPath(path));
});
test("fork PR uses merge-base, pinned fork tree and GitHub edited move evidence", async (t) => {
  const client = new Collaboration(repo);
  const file = (path, n) => ({ type: "blob", path, sha: id(n), size: 10 });
  const mock = t.mock.method(globalThis, "fetch", async (url) => {
    if (url.endsWith("/commits/main"))
      return Response.json({
        sha: id(1),
        commit: { message: "tip", committer: { date: "2026" } },
        parents: [],
      });
    if (url.includes("/compare/"))
      return Response.json({ merge_base_commit: { sha: id(3) } });
    if (url.includes("/fork/project/git/trees/" + id(2)))
      return Response.json({
        tree: [file("new", 4), file("a", 5), file("edit", 6)],
      });
    assert.ok(url.includes("/base/project/git/trees/" + id(3)));
    return Response.json({
      tree: [file("old", 7), file("delete", 8), file("edit", 9)],
    });
  });
  const entries = [
    { filename: "new", status: "renamed", previous_filename: "old" },
    { filename: "delete", status: "removed" },
    { filename: "edit", status: "modified" },
    { filename: "a", status: "added" },
  ];
  const result = await client.scene(pull, entries, false, signal);
  assert.ok(result.verified);
  assert.equal(result.target.name, "fork/project");
  assert.equal(result.base.sha, id(3));
  assert.ok(!manifest(result.delta, entries.slice(1)));
  assert.ok(
    !(await client.scene(pull, entries.slice(1), false, signal)).verified,
  );
  assert.equal((await client.scene(pull, [], true, signal)).base.sha, id(1));
  assert.equal(mock.mock.callCount(), 4);
  await assert.rejects(
    client.scene({ ...pull, head: { repo: null } }, [], false, signal),
    /unavailable/,
  );
});
test("status, incomplete data, abort and quota errors", async (t) => {
  assert.deepEqual(
    ["open", "closed", "merged"].map((state) =>
      status({
        state: state === "merged" ? "closed" : state,
        merged_at: state === "merged" ? "date" : null,
      }),
    ),
    ["open", "closed", "merged"],
  );
  const client = new Collaboration(repo);
  const mock = t.mock.method(globalThis, "fetch", async () =>
    Response.json({}),
  );
  await assert.rejects(client.detail(1, signal), /Incomplete/);
  await assert.rejects(client.detail(1, AbortSignal.abort()), /abort/i);
  mock.mock.mockImplementation(async () => new Response("", { status: 404 }));
  await assert.rejects(client.activity({ sha: id(3) }, signal), /unavailable/);
  mock.mock.mockImplementation(async () => new Response("", { status: 429 }));
  await assert.rejects(client.detail(1, signal), { kind: "quota" });
  quota.setState({}, true);
});
test("sample groups GitHub logins, never conflates equal git names, counts each directory once per commit", () => {
  const rows = [1, 2, 3, 4].map((i) => ({
    commit: {
      author: "Sam",
      login: i > 2 ? "sam" : undefined,
      date: "2026-01-0" + i,
      sha: id(i),
    },
    entries: [{ filename: "a/x" }, { filename: "a/y" }],
  }));
  const stats = aggregate([...rows, rows[1]]);
  assert.equal(stats.people.size, 3);
  assert.equal(stats.people.get("@sam").length, 2);
  assert.equal(stats.dirs.get("a"), 4);
  assert.equal(identity(stats.files.get("a/x")[0]), "@sam");
});

test("PR pagination is cached per page and cancellation interrupts an in-flight fetch", async (t) => {
  const client = new Collaboration(repo);
  const mock = t.mock.method(globalThis, "fetch", async (url) =>
    Response.json([{ number: Number(new URL(url).searchParams.get("page")) }]),
  );
  const page = (n) =>
    client.page("/pulls?state=open&per_page=20&page=" + n, signal);
  assert.equal((await page(1))[0].number, 1);
  assert.equal((await page(2))[0].number, 2);
  await page(1);
  assert.equal(mock.mock.callCount(), 2);
  let interrupted = false;
  mock.mock.mockImplementation(
    (url, opts) =>
      new Promise((_, reject) =>
        opts.signal.addEventListener("abort", () => {
          interrupted = true;
          reject(opts.signal.reason);
        }),
      ),
  );
  const c = new AbortController();
  const reading = client.detail(7, c.signal);
  c.abort();
  await assert.rejects(reading, /abort/i);
  assert.ok(interrupted);
});
