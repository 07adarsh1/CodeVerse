import { quota } from "../../src/github/quota.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { demo, layout, dependencies } from "../../src/city/model.ts";
import { parseURL, importRepo, readSource } from "../../src/github/github.ts";
test("all files occupy deterministic unique lots and height increases with bytes", () => {
  const a = layout(demo);
  assert.deepEqual(a, layout(demo));
  assert.equal(
    new Set(a.lots.map((f) => f.x + "," + f.z)).size,
    demo.files.length,
  );
  const sorted = a.lots.sort((x, y) => x.size - y.size);
  sorted.forEach((f, i) => {
    assert.equal(f.size, f.source.length);
    if (i) assert.ok(f.h >= sorted[i - 1].h);
  });
});
test("limits imports to GitHub project roots", () => {
  assert.equal(parseURL("https://github.com/a/b.git/"), "a/b");
  for (const s of [
    "file:///a",
    "https://github.com.evil/a/b",
    "https://github.com/a/..",
    "https://github.com/a/b/tree/main",
  ])
    assert.throws(() => parseURL(s));
});
test("resolves sibling, parent and index modules", () => {
  const paths = new Set(["app/a.ts", "shared/index.tsx", "app/data.json"]);
  assert.deepEqual(
    dependencies(
      "app/b.ts",
      `import {a} from './a';require('../shared');import('./data.json');import 'external'`,
      paths,
    ),
    [...paths],
  );
});
const url = "https://github.com/a/b";
const signal = new AbortController().signal;
test("rate limit and truncated tree are reported", async (t) => {
  const mock = t.mock.method(
    globalThis,
    "fetch",
    async () => new Response("", { status: 429 }),
  );
  await assert.rejects(importRepo(url, signal), /rate limit/);
  quota.setState({}, true);
  mock.mock.mockImplementation(async () =>
    Response.json({ tree: [], truncated: true }),
  );
  await assert.rejects(importRepo(url, signal), /incomplete/);
});
test("pins a public source preview to its commit and excludes directories", async (t) => {
  const responses = [
    { full_name: "a/b" },
    { sha: "abc123" },
    { tree: [{ type: "tree" }, { type: "blob", path: "src/a #.ts", size: 2 }] },
  ];
  t.mock.method(globalThis, "fetch", async (url) => {
    if (responses.length) return Response.json(responses.shift());
    assert.equal(
      url,
      "https://raw.githubusercontent.com/a/b/abc123/src/a%20%23.ts",
    );
    return new Response("ok");
  });
  const repo = await importRepo(url, signal);
  assert.equal(repo.files.length, 1);
  assert.equal(await readSource(repo, repo.files[0], signal), "ok");
});
