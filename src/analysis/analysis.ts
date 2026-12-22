import type Parser from "web-tree-sitter";
export type SymbolInfo = {
  name: string;
  line: number;
  kind: string;
  exported: boolean;
  start?: number;
  end?: number;
};
export type Facts = {
  path: string;
  lines: number;
  codeLines: number;
  symbols: SymbolInfo[];
  imports: string[];
  branches: number;
  parsed: boolean;
  partial: boolean;
  module?: string;
};
const extensions = new Map(
  Object.entries({
    js: "javascript",
    mjs: "javascript",
    jsx: "javascript",
    cjs: "javascript",
    ts: "typescript",
    tsx: "tsx",
    py: "python",
    java: "java",
    go: "go",
    rs: "rust",
  }),
);
export const grammar = (path: string) =>
  extensions.get(path.split(".").pop()!.toLowerCase());
export function analyze(path: string, text: string, parser?: Parser) {
  const result: Facts = {
    path,
    lines: text.split("\n").filter((s) => s.trim()).length,
    symbols: [],
    imports: [],
    branches: 0,
    codeLines: 0,
    parsed: !!parser,
    partial: false,
  };
  if (path.split("/").pop() === "go.mod")
    result.module = text.match(/^module\s+(\S+)/m)?.[1];
  if (!parser) return result;
  const tree = parser.parse(text);
  try {
    const code: string[] = [];
    let offset = 0;
    const aliases = new Set<string>();
    const stack = [tree.rootNode];
    result.partial = tree.rootNode.hasError;
    const lang = grammar(path);
    while (stack.length) {
      const n = stack.pop()!,
        t = n.type;
      if (["line_comment", "block_comment", "comment"].includes(t)) {
        code.push(
          text.slice(offset, n.startIndex),
          " ",
          n.text.replace(/[^\n]/g, ""),
        );
        offset = n.endIndex;
        continue;
      }
      stack.push(...n.namedChildren.reverse());
      if (
        /^(if_statement|if_expression|for_statement|for_expression|while_statement|while_expression|case_clause|match_arm|catch_clause|except_clause|conditional_expression|ternary_expression)$/.test(
          t,
        )
      )
        result.branches++;
      let kind =
        /^(function_declaration|function_definition|function_item|generator_function_declaration)$/.test(
          t,
        )
          ? "function"
          : /^(method_definition|method_declaration|constructor_declaration)$/.test(
                t,
              )
            ? "method"
            : /^(class_declaration|class_definition|struct_item|type_spec|interface_declaration|enum_item|trait_item|type_alias_declaration)$/.test(
                  t,
                )
              ? "type"
              : "";
      if (
        t === "class_declaration" ||
        t === "class_definition" ||
        t === "abstract_class_declaration"
      )
        kind = "class";
      if (t === "variable_declarator")
        kind = ["arrow_function", "function_expression"].includes(
          n.childForFieldName("value")?.type || "",
        )
          ? "function"
          : "variable";
      if (
        (t === "function_definition" &&
          n.parent?.parent?.type === "class_definition") ||
        (t === "function_item" && n.parent?.parent?.type === "impl_item")
      )
        kind = "method";
      const name = n.childForFieldName("name")?.text;
      if (kind && name) {
        const exported =
          lang === "python"
            ? !name.startsWith("_")
            : lang === "go"
              ? /^[A-Z]/.test(name)
              : lang === "rust"
                ? /^pub\s/.test(n.text)
                : lang === "java"
                  ? n.namedChildren.some(
                      (child) =>
                        child.type === "modifiers" &&
                        /\bpublic\b/.test(child.text),
                    )
                  : n.parent?.type === "export_statement" ||
                    n.parent?.parent?.type === "export_statement";
        result.symbols.push({
          name,
          line: n.startPosition.row + 1,
          start: n.startIndex,
          end: n.endIndex,
          kind,
          exported,
        });
      }
      if (t === "export_specifier") {
        const local = n.childForFieldName("name")?.text;
        const alias = n.childForFieldName("alias")?.text;
        if (local && !alias && !n.parent?.parent?.childForFieldName("source"))
          aliases.add(local);
        if (alias || n.parent?.parent?.childForFieldName("source"))
          result.symbols.push({
            name: alias || local || n.text,
            line: n.startPosition.row + 1,
            start: n.startIndex,
            end: n.endIndex,
            kind: "export",
            exported: true,
          });
      }
      let spec = "";
      if (lang === "python" && t === "import_statement") {
        for (const c of n.namedChildren)
          result.imports.push(c.text.split(/\s/)[0]);
      } else if (t === "import_from_statement") {
        spec = n.childForFieldName("module_name")?.text || "";
        if (/^\.+$/.test(spec)) {
          for (const c of n.childrenForFieldName("name"))
            result.imports.push(spec + c.text.split(/\s/)[0]);
          spec = "";
        }
      } else if (lang === "java" && t === "import_declaration")
        spec = n.text
          .replace(/^import\s+(static\s+)?/, "")
          .replace(";", "")
          .trim()
          .replace(/^(.+)\.[^.]+$/, (full, owner) =>
            /^import\s+static\s/.test(n.text) ? owner : full,
          );
      else if (t === "import_spec")
        spec = n.childForFieldName("path")?.text || "";
      else if (t === "use_declaration")
        spec = n.text.replace(/^(pub\s+)?use\s+/, "").split(/[; {]/)[0];
      else if (t === "mod_item" && !n.childForFieldName("body"))
        spec = "mod:" + name;
      else if (
        t === "call_expression" &&
        ["require", "import"].includes(
          n.childForFieldName("function")?.text || "",
        )
      ) {
        const a = n.childForFieldName("arguments")?.firstNamedChild;
        if (a?.type === "string") spec = a.text;
      } else if (t === "import_statement" || t === "export_statement")
        spec = n.childForFieldName("source")?.text || "";
      if (spec) result.imports.push(spec.replace(/^['"\x60]|['"\x60]$/g, ""));
    }
    code.push(text.slice(offset));
    result.codeLines = code
      .join("")
      .split("\n")
      .filter((s) => s.trim()).length;
    for (const name of aliases) {
      const local = result.symbols.find((s) => s.name === name);
      if (local) local.exported = true;
    }
    result.imports = [...new Set(result.imports)];
    return result;
  } finally {
    tree.delete();
  }
}
export type Edge = {
  from: string;
  to?: string;
  spec: string;
  status: "resolved" | "external" | "unresolved";
};
export function graph(paths: string[], facts: Facts[]) {
  const files = new Set(paths),
    edges: Edge[] = [];
  const go = facts
    .filter((f) => f.module)
    .sort((a, b) => b.module!.length - a.module!.length);
  const javaFiles = new Map<string, string[]>(),
    packages = new Map<string, string[]>();
  for (const path of paths) {
    if (path.endsWith(".java")) {
      const k = path.split("/").pop()!;
      if (!javaFiles.has(k)) javaFiles.set(k, []);
      javaFiles.get(k)!.push(path);
    }
    if (path.endsWith(".go") && !path.endsWith("_test.go")) {
      const dir = path.split("/").slice(0, -1).join("/");
      if (!packages.has(dir)) packages.set(dir, []);
      packages.get(dir)!.push(path);
    }
  }
  const incoming = new Map<string, Edge[]>(),
    outgoing = new Map<string, Edge[]>();
  for (const { path: from, imports } of facts)
    for (const spec of imports) {
      const lang = grammar(from),
        dir = from.split("/").slice(0, -1);
      const hits = new Set<string>();
      let external = false;
      function match(base: string, suffixes: string[]) {
        for (const ext of suffixes)
          if (files.has(base + ext)) {
            hits.add(base + ext);
            return true;
          }
        return false;
      }
      if (lang === "python") {
        const dots = spec.match(/^\.+/)?.[0].length || 0;
        const path = spec.slice(dots).replaceAll(".", "/");
        const root = dots
          ? dir.slice(0, Math.max(0, dir.length - dots + 1)).join("/")
          : "";
        const base = [root, path].filter(Boolean).join("/");
        if (
          dots <= dir.length &&
          !match(base, [".py", "/__init__.py"]) &&
          !dots
        )
          match("src/" + base, [".py", "/__init__.py"]);
      } else if (lang === "java") {
        const base = spec.replaceAll(".", "/");
        const matches = (
          javaFiles.get(base.split("/").pop() + ".java") || []
        ).filter((p) => ("/" + p).endsWith("/" + base + ".java"));
        if (matches.length === 1) hits.add(matches[0]);
        external = /^(java|javax)\./.test(spec);
      } else if (lang === "go") {
        const module = go.find(
          (f) => spec === f.module || spec.startsWith(f.module + "/"),
        );
        if (module) {
          const base =
            module.path.slice(0, -6) +
            spec.slice(module.module!.length).replace(/^\//, "");
          for (const p of packages.get(base.replace(/\/$/, "")) || [])
            hits.add(p);
        } else external = !!go.length || !spec.includes(".");
      } else if (lang === "rust") {
        const parts = spec.split("::");
        let base = dir.join("/");
        if (spec.startsWith("mod:")) {
          if (!/^(lib|main|mod)\.rs$/.test(from.split("/").pop()!))
            base = from.slice(0, -3);
          parts[0] = spec.slice(4);
        } else if (parts[0] === "crate") {
          parts.shift();
          base = dir.slice(0, dir.lastIndexOf("src") + 1).join("/");
        } else if (parts[0] === "self" || parts[0] === "super") {
          const dirs = [...dir];
          if (!/^(lib|main|mod)\.rs$/.test(from.split("/").pop()!))
            dirs.push(from.split("/").pop()!.slice(0, -3));
          if (parts[0] === "self") parts.shift();
          while (parts[0] === "super") {
            parts.shift();
            dirs.pop();
          }
          base = dirs.join("/");
        } else if (["std", "core", "alloc"].includes(parts[0])) external = true;
        if (!external)
          while (parts.length) {
            if (
              match([base, ...parts].filter(Boolean).join("/"), [
                ".rs",
                "/mod.rs",
              ])
            )
              break;
            parts.pop();
          }
      } else if (spec.startsWith(".")) {
        let valid = true;
        for (const part of spec.split("/"))
          if (part === "..") {
            if (!dir.pop()) valid = false;
          } else if (part && part !== ".") dir.push(part);
        const base = dir.join("/");
        if (
          valid &&
          !match(base, [
            "",
            ".ts",
            ".tsx",
            ".js",
            ".jsx",
            ".mjs",
            ".cjs",
            ".json",
            "/index.ts",
            "/index.tsx",
            "/index.js",
            "/index.jsx",
            "/index.cjs",
            "/index.mjs",
            "/index.json",
          ]) &&
          base.endsWith(".js")
        )
          match(base.slice(0, -3), [".ts", ".tsx"]);
      } else external = !spec.startsWith("/") && !spec.startsWith("@/");
      for (const to of hits.size ? hits : [undefined]) {
        const edge: Edge = {
          from,
          to,
          spec,
          status: to ? "resolved" : external ? "external" : "unresolved",
        };
        edges.push(edge);
        if (!outgoing.has(from)) outgoing.set(from, []);
        outgoing.get(from)!.push(edge);
        if (to) {
          if (!incoming.has(to)) incoming.set(to, []);
          incoming.get(to)!.push(edge);
        }
      }
    }
  return { edges, outgoing, incoming };
}
export type Graph = ReturnType<typeof graph>;
export function trace(g: Graph, start: string, reverse = false) {
  const parents = new Map<string, string>(),
    queue = [start];
  for (const p of queue)
    for (const e of (reverse ? g.incoming : g.outgoing).get(p) || []) {
      const next = reverse ? e.from : e.to;
      if (next && !parents.has(next)) {
        parents.set(next, p);
        if (next !== start) queue.push(next);
      }
    }
  return parents;
}
