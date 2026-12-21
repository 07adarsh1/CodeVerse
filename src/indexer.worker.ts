import Parser from "web-tree-sitter";
import runtime from "web-tree-sitter/tree-sitter.wasm?url";
import typescript from "tree-sitter-typescript/tree-sitter-typescript.wasm?url";
import tsx from "tree-sitter-typescript/tree-sitter-tsx.wasm?url";
import javascript from "tree-sitter-wasms/out/tree-sitter-javascript.wasm?url";
import java from "tree-sitter-wasms/out/tree-sitter-java.wasm?url";
import go from "tree-sitter-wasms/out/tree-sitter-go.wasm?url";
import python from "tree-sitter-wasms/out/tree-sitter-python.wasm?url";
import rust from "tree-sitter-wasms/out/tree-sitter-rust.wasm?url";
import { grammar, analyze, type Facts } from "./analysis";
const urls = new Map(
  Object.entries({ typescript, tsx, javascript, java, go, python, rust }),
);
const parsers = new Map<string, Parser>(),
  contents = new Map<string, { body: string; symbols: Facts["symbols"] }>();
let ready: Promise<void> | undefined;
async function handle({
  id,
  path,
  text,
  query,
  kind,
  paths,
}: {
  kind: string;
  paths: string[];
  id: number;
  path: string;
  text: string;
  query?: string;
}) {
  if (query !== undefined) {
    const matches = [];
    for (const path of paths) {
      const entry = contents.get(path);
      if (!entry) continue;
      if (kind !== "Content")
        for (const s of entry.symbols) {
          if (
            (kind === "All" ||
              kind === "Symbols" ||
              (kind === "Exports" && s.exported) ||
              (kind === "Functions" &&
                ["function", "method"].includes(s.kind)) ||
              (kind === "Classes" && s.kind === "class") ||
              (kind === "Types" && s.kind === "type")) &&
            s.name.toLowerCase().includes(query)
          )
            matches.push({ path, line: s.line, label: s.kind + " " + s.name });
          if (matches.length >= 5000) return { id, matches };
        }
      if (kind !== "All" && kind !== "Content") continue;
      const lines = entry.body.split("\n");
      const i = lines.findIndex((l) => l.toLowerCase().includes(query));
      if (i >= 0) {
        const offset = Math.max(0, lines[i].toLowerCase().indexOf(query) - 60);
        matches.push({
          path,
          line: i + 1,
          label: lines[i].slice(offset, offset + 280).trim(),
        });
      }
      if (matches.length >= 5000) break;
    }
    return { id, matches };
  }
  const lang = grammar(path);
  if (lang && !parsers.has(lang)) {
    ready ??= Parser.init({ locateFile: () => runtime });
    await ready;
    const parser = new Parser();
    parser.setLanguage(await Parser.Language.load(urls.get(lang)!));
    parser.setTimeoutMicros(600000);
    parsers.set(lang, parser);
  }
  const parser = lang ? parsers.get(lang) : undefined;
  parser?.reset();
  const facts = analyze(path, text, parser);
  contents.set(path, { body: text, symbols: facts.symbols });
  return { id, facts };
}
let chain = Promise.resolve();
self.onmessage = (e) => {
  chain = chain
    .then(() => handle(e.data))
    .then((res) => self.postMessage(res))
    .catch((err) => self.postMessage({ id: e.data.id, error: String(err) }));
};
