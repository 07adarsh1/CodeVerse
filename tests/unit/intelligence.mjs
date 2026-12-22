import { quota } from "../../src/github/quota.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { grammar, analyze, graph, trace } from "../../src/analysis/analysis.ts";
import { importRepo, revisions, readSource } from "../../src/github/github.ts";
import Parser from "web-tree-sitter";
import { spawn } from "node:child_process";
import { once } from "node:events";
await Parser.init();
async function parse(path, body) {
  const p = new Parser();
  p.setLanguage(
    await Parser.Language.load(
      (grammar(path).startsWith("ts") || grammar(path) === "typescript"
        ? "node_modules/tree-sitter-typescript/"
        : "node_modules/tree-sitter-wasms/out/") +
        "tree-sitter-" +
        grammar(path) +
        ".wasm",
    ),
  );
  try {
    return analyze(path, body, p);
  } finally {
    p.delete();
  }
}
for (const [path, src, target] of [
  [
    "main.ts",
    'import "./lib"; export class Demo {run(){if(true)return}}',
    "lib.ts",
  ],
  [
    "main.js",
    '// require("missing")\nrequire("./lib"); export const Demo=()=>2',
    "lib/index.js",
  ],
  [
    "pkg/main.py",
    "from .lib import A\nclass Demo:\n    def run(self): pass",
    "pkg/lib.py",
  ],
  [
    "Main.java",
    "import pkg.Lib;\npublic class Demo { public void run() {} }",
    "src/main/java/pkg/Lib.java",
  ],
  [
    "main.go",
    'package main\nimport "example.org/me/lib"\nfunc Demo() {}\n',
    "lib/main.go",
  ],
  ["src/main.rs", "mod lib; pub struct Demo {}", "src/lib.rs"],
])
  test(path + " symbols and resolved edges", async () => {
    const facts = await parse(path, src);
    assert.equal(facts.partial, false);
    assert.ok(facts.symbols.some((s) => s.name === "Demo" && s.exported));
    assert.equal(facts.lines, src.split("\n").filter(Boolean).length);
    if (path === "main.ts") assert.equal(facts.branches, 1);
    const g = graph(
      [path, target],
      [facts, analyze("go.mod", "module example.org/me")],
    );
    assert.deepEqual(
      g.edges.map((e) => e.to),
      [target],
    );
  });
test("cycles, reverse traversal and missing references", async () => {
  const a = await parse(
    "a.ts",
    'import "./b";import "node:fs";import "./missing"',
  );
  const b = await parse("b.ts", 'export * from "./c"');
  const c = await parse("c.ts", 'import "./a"');
  const g = graph(["a.ts", "b.ts", "c.ts"], [a, b, c]);
  assert.deepEqual(
    g.outgoing.get("a.ts").map((e) => e.status),
    ["resolved", "external", "unresolved"],
  );
  assert.equal(trace(g, "a.ts").get("a.ts"), "c.ts");
  assert.equal(trace(g, "c.ts", true).get("a.ts"), "b.ts");
});
test("revision pagination, scoped truncated tree recovery and cancellation", async (t) => {
  const responses = [
    [{ name: "v1" }],
    { full_name: "a/b" },
    { sha: "abc" },
    { truncated: true },
    {
      tree: [
        { type: "tree", path: "src", sha: "tree" },
        { type: "tree", path: "docs" },
      ],
    },
    { tree: [{ type: "blob", path: "index.js", size: 2 }] },
    "ok",
  ];
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url) => {
    calls.push(url);
    const r = responses.shift();
    return typeof r === "string" ? new Response(r) : Response.json(r);
  });
  const signal = new AbortController().signal,
    url = "https://github.com/a/b";
  assert.deepEqual(await revisions(url, "tags", 2, signal, false), ["v1"]);
  assert.match(calls[0], /page=2$/);
  const repo = await importRepo(url, signal, "release/x", "src");
  assert.match(calls[2], /release%2Fx$/);
  assert.equal(repo.files[0].path, "src/index.js");
  for (let i = 0; i < 2; i++)
    assert.equal(await readSource(repo, repo.files[0], signal), "ok");
  assert.equal(calls.length, 7);
  await assert.rejects(
    readSource(repo, repo.files[0], AbortSignal.abort()),
    /abort/i,
  );
});
test(
  "local gateway blocks foreign origins, wrong repo, invalid paths and missing capability",
  { timeout: 10000 },
  async (t) => {
    const stub =
      "globalThis.fetch=async(url,opts)=>{if(url.endsWith('/commits/denied')) return new Response(opts.headers.Authorization,{status:401});if(url!=='https://api.github.com/repos/owner/project'||opts.headers.Authorization!=='Bearer test-only')throw Error('blocked');return Response.json({private:true})}";
    const child = spawn(
      process.execPath,
      [
        "--import",
        "data:text/javascript," + encodeURIComponent(stub),
        "server/private.mjs",
      ],
      {
        env: {
          ...process.env,
          CODEVERSE_REPO: "owner/project",
          CODEVERSE_TOKEN: "test-only",
        },
      },
    );
    t.after(() => child.kill());
    const [line] = await once(child.stdout, "data");
    const url = new URL(line.toString().trim().split(" ").pop());
    assert.ok(!url.href.includes("test-only"));
    const key = url.hash.split("=")[1];
    const valid = await fetch(url.origin + "/private", {
      method: "POST",
      headers: { Origin: url.origin, "X-CodeVerse": key },
      body: JSON.stringify({ name: "owner/project", path: "" }),
    });
    assert.deepEqual(await valid.json(), { private: true });
    const denied = await fetch(url.origin + "/private", {
      method: "POST",
      headers: { Origin: url.origin, "X-CodeVerse": key },
      body: JSON.stringify({ name: "owner/project", path: "/commits/denied" }),
    });
    assert.equal(denied.status, 401);
    assert.doesNotMatch(await denied.text(), /test-only/);
    for (const [origin, session, name, path] of [
      ["https://evil.invalid", key, "owner/project", ""],
      [url.origin, "", "owner/project", ""],
      [url.origin, key, "wrong/project", ""],
      [url.origin, key, "owner/project", "/commits/.."],
      [url.origin, key, "owner/project", "/commits/."],
      [url.origin, key, "owner/project", "/commits/%2e%2e"],
      [url.origin, key, "owner/project", "/git/blobs/not-a-sha"],
      [url.origin, key, "owner/project", []],
    ]) {
      const r = await fetch(url.origin + "/private", {
        method: "POST",
        headers: { Origin: origin, "X-CodeVerse": session },
        body: JSON.stringify({ name, path }),
      });
      assert.equal(r.status, 403);
      assert.equal(r.headers.get("cache-control"), "no-store");
    }
  },
);
test("named exports and Python sibling imports use syntax nodes", async () => {
  const t = await parse("f.ts", "const value=2;export {value};");
  assert.equal(t.symbols[0].exported, true);
  const py = await parse("x/f.py", "from . import util as u");
  assert.deepEqual(py.imports, [".util"]);
  assert.equal(graph(["x/util.py"], [py]).edges[0].to, "x/util.py");
});

test("LOC excludes multiline comments while retaining trailing code", async () => {
  const f = await parse(
    "index.ts",
    "// hello\n/* start\n end */ export class A {} // comment\n\n",
  );
  assert.equal(f.codeLines, 1);
  assert.equal(f.symbols[0].kind, "class");
});

test("HTTP retries, quota resets and permission failures are distinguishable", async (t) => {
  const url = "https://github.com/a/b",
    signal = new AbortController().signal;
  const replies = [
    [429, { "retry-after": "22" }, /Retry in 22 seconds/],
    [
      403,
      { "x-ratelimit-remaining": "0", "x-ratelimit-reset": "2000000000" },
      /Retry after/,
    ],
    [403, {}, /permissions/],
    [503, {}, /503/],
  ];
  const mock = t.mock.method(globalThis, "fetch");
  for (const [status, headers, pattern] of replies) {
    mock.mock.mockImplementation(
      async () => new Response("", { status, headers }),
    );
    await assert.rejects(importRepo(url, signal), pattern);
    quota.setState({}, true);
  }
});
test("Java static members resolve to their declaring class", async () => {
  const f = await parse(
    "Test.java",
    "import static service.Tools.help; class Test {public void run() {}}",
  );
  assert.equal(
    graph(["src/service/Tools.java"], [f]).edges[0].to,
    "src/service/Tools.java",
  );
  assert.deepEqual(
    f.symbols.map((s) => s.exported),
    [false, true],
  );
});
test("out-of-package Python references do not resolve to unrelated root files", async () => {
  const f = await parse("pkg/test.py", "from ...other import something");
  assert.equal(graph(["other.py"], [f]).edges[0].status, "unresolved");
});
test("malformed TypeScript reports partial analysis and CommonJS directories resolve", async () => {
  const f = await parse("a.ts", 'import "./lib"; function bad( {');
  assert.ok(f.partial);
  assert.equal(graph(["lib/index.cjs"], [f]).edges[0].to, "lib/index.cjs");
});
