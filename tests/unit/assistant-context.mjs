import test from "node:test";
import assert from "node:assert/strict";
import {
  citation,
  normalizeCitations,
  mentioned,
  neighbors,
  rank,
  retrieve,
} from "../../src/assistant/assistant-context.ts";
import { graph } from "../../src/analysis/analysis.ts";
const a = {
    path: "src/core.ts",
    size: 12,
    source: "export function parse(){}",
  },
  b = { path: "src/reader.ts", size: 20, source: 'import "./core"' };
const repo = {
  name: "test/repo",
  sha: "a".repeat(40),
  files: [a, b, { path: ".env", source: "SECRET", size: 6 }],
};
const facts = new Map([
  [
    a.path,
    {
      path: a.path,
      symbols: [{ kind: "function", name: "parse", line: 1 }],
      imports: [],
    },
  ],
  [b.path, { path: b.path, symbols: [], imports: ["./core"] }],
]);
const g = graph(
  repo.files.map((f) => f.path),
  [...facts.values()],
);
const index = { repo, network: () => g, facts, search: async () => [] };
test("selection, symbols and resolved edges prioritize relevant code and skip sensitive files", async () => {
  assert.equal(
    rank(repo.files, facts, g, "explain parse", undefined)[0].file,
    a,
  );
  assert.deepEqual(neighbors(g, a.path), [b.path]);
  const data = await retrieve(
    repo,
    undefined,
    b.path,
    "parse",
    index,
    new AbortController().signal,
  );
  assert.equal(data.picks[0].path, b.path);
  assert.equal(data.picks.length, 2);
  assert.match(data.context, /function parse L1/);
  assert.match(data.context, /imports src\/core.ts/);
});
test("citation validation rejects invented ids and lines and excludes base-only targets", () => {
  const refs = [
    { id: "S1", path: a.path, side: 0, start: 7, end: 15 },
    { id: "S2", path: b.path, side: 1, start: 2, end: 4 },
  ];
  for (const invalid of [
    "[S1:L20]",
    "[S1:L6]",
    "[S9]",
    "javascript:foo",
    "[S1:L-1]",
  ])
    assert.equal(citation(invalid, refs), undefined);
  assert.equal(citation("[S1:L8]", refs).line, 8);
  assert.deepEqual(mentioned("[S2:L3] [S1:L8] [S3]", refs), [a.path]);
});
test("PR context records graph coverage, two-sided changes and rejects stale indexes", async () => {
  const before = { ...a, source: "old" },
    base = { ...repo, sha: "b".repeat(40), files: [before] };
  const comparison = {
    base,
    delta: [{ kind: "modified", before, after: a }],
    review: {
      number: 42,
      title: "Revision",
      verified: true,
      impact: "one link",
    },
  };
  const s = new AbortController().signal;
  const result = await retrieve(repo, comparison, a.path, "review", index, s);
  assert.match(result.context, /PR #42 Revision · verified PR manifest/);
  assert.match(result.context, /one link/);
  assert.deepEqual(
    result.picks.map((p) => p.side),
    [0, 1, 0],
  );
  await assert.rejects(
    retrieve(base, undefined, undefined, "review", index, s),
    /Snapshot changed/,
  );
  await assert.rejects(
    retrieve(repo, comparison, a.path, "review", index, AbortSignal.abort()),
    /abort/i,
  );
});

test("Groq line ranges navigate only inside the supplied excerpt", () => {
  const refs = [{ id: "S1", path: "index.js", side: 0, start: 161, end: 180 }];
  for (const label of ["[S1:L162-L163]", "[S1:L162‑L163]", "[S1:L162–163]"]) {
    assert.equal(citation(label, refs).line, 162);
    assert.deepEqual(mentioned(label, refs), ["index.js"]);
  }
  for (const invalid of ["[S1:L162-L181]", "[S1:L162-L161]", "[S1:L160-L163]"])
    assert.equal(citation(invalid, refs), undefined);
});

test("live grouped and annotated references retain independent bounds", () => {
  const refs = [{ id: "S1", path: "index.js", side: 0, start: 23, end: 36 }];
  const group = "[S1:L23-L31,\u202fS1:L33-L34]";
  assert.equal(normalizeCitations(group), "[S1:L23-L31] [S1:L33-L34]");
  assert.deepEqual(mentioned(group, refs), ["index.js"]);
  assert.deepEqual(mentioned("[observed in\u202fS1:L23]", refs), ["index.js"]);
  assert.deepEqual(mentioned("[S1:L33-L37, S2:L24]", refs), []);
});
