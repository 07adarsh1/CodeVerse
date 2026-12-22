import { quota } from "../../src/github/quota.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { changes, evolve, HistoryClient, summary } from "../../src/history/history.ts";
import { layout } from "../../src/city/model.ts";
const f = (path, sha, size = 3) => ({ path, sha, size });
const a = {
  name: "fixture/repo",
  sha: "a".repeat(40),
  files: [
    f("same", "1"),
    f("aa.ts", "2"),
    f("x", "3"),
    f("dir/y", "4"),
    f("bye", "5"),
  ],
};
const b = {
  ...a,
  sha: "b".repeat(40),
  files: [
    f("same", "1"),
    f("aa.ts", "6", 9),
    f("moved", "3"),
    f("dir/z", "7"),
    f("hello", "8"),
  ],
};
test("endpoint comparison, ambiguous blobs and rename hints", () => {
  const d = changes(a.files, b.files, new Map([["dir/z", "dir/y"]]));
  assert.deepEqual(
    d.map((c) => c.kind),
    ["modified", "renamed", "renamed", "added", "removed"],
  );
  assert.deepEqual(
    changes([f("a", "x"), f("b", "x")], [f("c", "x")]).map((c) => c.kind),
    ["added", "removed", "removed"],
  );
  assert.equal(summary(b.files).size, 21);
});
test("stable parcels, size normalization, empty scopes and district turnover", () => {
  const city = layout(a),
    next = evolve(city, b, changes(a.files, b.files));
  for (const [old, name] of [
    ["x", "moved"],
    ["aa.ts", "aa.ts"],
    ["same", "same"],
  ]) {
    const from = city.lots.find((f) => f.path === old),
      to = next.lots.find((f) => f.path === name);
    assert.deepEqual([from.x, from.z, from.seed], [to.x, to.z, to.seed]);
  }
  assert.equal(new Set(next.lots.map((f) => f.x + "," + f.z)).size, 5);
  assert.equal(evolve(next, { ...a, files: [] }, []).lots.length, 0);
});
test("paginated history, merge parents, bounded trees, quota and abort", async (t) => {
  const client = new HistoryClient(a);
  const meta = (i) => ({
    sha: i.toString(16).padStart(40, "0"),
    commit: {
      message: "m",
      author: { name: "test" },
      committer: { date: "2020-01-01" },
    },
    parents: [{ sha: a.sha }, { sha: b.sha }],
  });
  const mock = t.mock.method(globalThis, "fetch", async (url) =>
    url.includes("trees")
      ? Response.json({ tree: [] })
      : Response.json(
          url.includes("page=2")
            ? [meta(31)]
            : Array.from({ length: 30 }, (_, i) => meta(i)),
        ),
  );
  const s = new AbortController().signal;
  const page = await client.page(a.sha, 1, "", "", s);
  assert.equal(page.complete, false);
  assert.equal(page.items[0].parents.length, 2);
  assert.equal(
    (await client.page(a.sha, 2, "2020-01-01", "", s)).complete,
    true,
  );
  for (const m of page.items) await client.snapshot(m, s);
  assert.equal(client.snapshots.size, 8);
  await assert.rejects(
    client.snapshot(page.items[1], AbortSignal.abort()),
    /abort/i,
  );
  mock.mock.mockImplementation(
    async () =>
      new Response("", { status: 429, headers: { "retry-after": "7" } }),
  );
  assert.equal(await client.page(a.sha, 1, "", "", s), page);
  await assert.rejects(client.page(a.sha, 3, "", "", s), /7 seconds/);
  quota.setState({}, true);
});
test("unrelated endpoints never borrow rename evidence from another parent", async (t) => {
  const client = new HistoryClient(a);
  client.parents.set(b.sha, ["c".repeat(40)]);
  t.mock.method(globalThis, "fetch", () => {
    throw Error("unrelated history read");
  });
  const delta = await client.compare(a, b, new AbortController().signal);
  assert.equal(delta.filter((d) => d.kind === "renamed").length, 1);
  assert.ok(delta.some((d) => d.kind === "added" && d.after.path === "dir/z"));
});
test("edited renames use direct parent hints in both directions", async (t) => {
  const client = new HistoryClient(a);
  client.parents.set(b.sha, [a.sha]);
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({
      sha: b.sha,
      commit: { message: "move", committer: { date: "2021-01-01" } },
      parents: [{ sha: a.sha }],
      files: [
        { status: "renamed", filename: "dir/z", previous_filename: "dir/y" },
      ],
    }),
  );
  for (const [first, last] of [
    [a, b],
    [b, a],
  ]) {
    const delta = await client.compare(
      first,
      last,
      new AbortController().signal,
    );
    assert.equal(delta.filter((d) => d.kind === "renamed").length, 2);
  }
});

test("speculative history requests respect quota and never fan out", async (t) => {
  const client = new HistoryClient(a);
  const signal = new AbortController().signal;
  const meta = {
    sha: b.sha,
    parents: [],
    message: "test",
    date: "",
    author: "",
  };
  const mock = t.mock.method(globalThis, "fetch", async () =>
    Response.json({ truncated: true, tree: [] }),
  );
  quota.setState({ remaining: 12 }, true);
  await client.prefetch(meta, signal);
  assert.equal(mock.mock.callCount(), 0);
  quota.setState({ remaining: 13 }, true);
  await assert.rejects(client.prefetch(meta, signal), /Deferred/);
  assert.equal(mock.mock.callCount(), 1);
  assert.equal(client.snapshots.has(meta.sha), false);
});
