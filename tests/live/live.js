import { importRepo, readSource } from "../../src/github/github.ts";
import { grammar, analyze, graph } from "../../src/analysis/analysis.ts";
import Parser from "web-tree-sitter";
import assert from "node:assert/strict";
await Parser.init();
for (const [name, path] of [
  ["pmndrs/zustand", "src/vanilla.ts"],
  ["expressjs/express", "lib/application.js"],
  ["junit-team/junit4", "src/main/java/org/junit/Assert.java"],
  ["pallets/flask", "src/flask/app.py"],
  ["golang/example", "hello/hello.go"],
  ["rust-lang/regex", "src/lib.rs"],
]) {
  const start = performance.now(),
    signal = AbortSignal.timeout(45000);
  try {
    const repo = await importRepo("https://github.com/" + name, signal);
    const f = repo.files.find((f) => f.path === path);
    assert.ok(f);
    const source = await readSource(repo, f, signal);
    const parser = new Parser();
    parser.setLanguage(
      await Parser.Language.load(
        (grammar(path).startsWith("ts") || grammar(path) === "typescript"
          ? "node_modules/tree-sitter-typescript/"
          : "node_modules/tree-sitter-wasms/out/") +
          "tree-sitter-" +
          grammar(path) +
          ".wasm",
      ),
    );
    const before = performance.now();
    const facts = analyze(path, source, parser);
    const g = graph(
      repo.files.map((f) => f.path),
      [facts],
    );
    console.log(
      name,
      repo.sha,
      repo.files.length,
      path,
      source.length,
      facts.symbols.length,
      g.edges.length,
      "partial",
      facts.partial,
      "parse + graph",
      Math.round(performance.now() - before),
      "total ms",
      Math.round(performance.now() - start),
    );
    assert.ok(facts.parsed && facts.symbols.length > 0);
    if (facts.partial)
      console.warn("Tree-sitter reported incomplete syntax coverage for", path);
    parser.delete();
  } catch (e) {
    console.error(name, e.message);
    process.exitCode = 1;
  }
}
