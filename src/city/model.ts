import { block, bend } from "./urban.ts";
export type FileNode = {
  path: string;
  size: number;
  source?: string;
  mode?: string;
  sha?: string;
};
export type Repo = {
  name: string;
  files: FileNode[];
  sha?: string;
  stars?: number;
  private?: boolean;
  authenticated?: boolean;
  ref?: string;
  date?: string;
  message?: string;
  description?: string;
  scope?: string;
  forks?: number;
};
export const languages: Record<string, [string, string, string]> = {
  ts: ["TypeScript", "#529aff", "typescript"],
  tsx: ["TypeScript", "#529aff", "typescript"],
  js: ["JavaScript", "#ffd465", "javascript"],
  cjs: ["JavaScript", "#ffd465", "javascript"],
  jsx: ["JavaScript", "#ffd465", "javascript"],
  mjs: ["JavaScript", "#ffd465", "javascript"],
  css: ["CSS", "#bc8bff", "css"],
  scss: ["CSS", "#bc8bff", "scss"],
  html: ["HTML", "#ff8862", "xml"],
  json: ["JSON", "#6fd7b6", "json"],
  md: ["Markdown", "#a3b6cb", "markdown"],
  py: ["Python", "#66cedf", "python"],
  go: ["Go", "#3abada", "go"],
  rs: ["Rust", "#ef9876", "rust"],
  java: ["Java", "#f58257", "java"],
  cpp: ["C++", "#ef81b4", "cpp"],
  c: ["C", "#91a8ce", "c"],
  rb: ["Ruby", "#ff7676", "ruby"],
  vue: ["Vue", "#59ddae", "xml"],
  yaml: ["YAML", "#d693ab", "yaml"],
  yml: ["YAML", "#d693ab", "yaml"],
};
export const language = (path: string) =>
  (Object.hasOwn(languages, path.split(".").pop()!.toLowerCase())
    ? languages[path.split(".").pop()!.toLowerCase()]
    : undefined) ?? ["Other", "#9099ac", "plaintext"];
export function hash(s: string) {
  let h = 2166136261;
  for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
}
export const demo: Repo = {
  name: "atlas/horizon",
  files: [
    "src",
    "components",
    "pages",
    "styles",
    "lib",
    "public",
    "tests",
    "docs",
    "config",
  ].flatMap((dir, d) =>
    Array.from({ length: 64 }, (_, i) => {
      const ext = ["ts", "tsx", "tsx", "css", "js", "html", "ts", "md", "json"][
        d
      ];
      const id = i.toString().padStart(2, "0");
      const path =
        dir +
        "/" +
        [
          "index",
          "layout",
          "profile",
          "navigation",
          "dashboard",
          "settings",
          "search",
          "activity",
        ][i % 8] +
        id +
        "." +
        ext;
      const n = Math.floor(
        (8 + (hash(path) % 85)) *
          (d === 0 ? (i < 16 ? 3 : 1.45) : d === 1 ? 1.25 : 0.9) *
          (i === 5 ? 2 : 1),
      );
      const lines = Array.from({ length: n }, (_, j) =>
        ext === "md"
          ? "## Section " + j + "\nSample documentation."
          : ext === "css"
            ? ".item-" + j + " { margin: " + j + "px; }"
            : ext === "html"
              ? "<section>Item " + j + "</section>"
              : ext === "json"
                ? j
                : "export const value" + j + " = " + j + ";",
      );
      const source =
        ext === "json"
          ? JSON.stringify(lines, null, 2)
          : (["ts", "tsx", "js"].includes(ext) && i
              ? 'import "./index00";\n'
              : "") + lines.join("\n");
      return { path, size: source.length, source };
    }),
  ),
};
export function layout(repo: Repo) {
  const groups = new Map<string, FileNode[]>();
  for (const f of repo.files) {
    const key = f.path.includes("/") ? f.path.split("/")[0] : "(root)";
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(f);
  }
  const order = [...groups].sort((a, b) => b[1].length - a[1].length);
  const count = Math.ceil(repo.files.length / 16);
  const r = Math.ceil(Math.sqrt(count) / 2);
  const blocks = Array.from({ length: (r * 2 + 1) ** 2 }, (_, i) => ({
    a: (i % (2 * r + 1)) - r,
    b: Math.floor(i / (2 * r + 1)) - r,
  })).sort((a, b) => a.a * a.a + a.b * a.b - b.a * b.a - b.b * b.b);
  // Allocate neighboring blocks together, starting with the central district.
  const available = blocks.slice();
  blocks.length = 0;
  let allocated = 0;
  for (const [, files] of order) {
    const anchor = available[0];
    const distance = (v: typeof anchor) =>
      (v.a - anchor.a) ** 2 + (v.b - anchor.b) ** 2;
    allocated += files.length;
    const next = Math.ceil(allocated / 16) - blocks.length;
    if (next > 0) {
      available.sort((a, b) => distance(a) - distance(b));
      blocks.push(...available.splice(0, next));
      available.sort((a, b) => a.a * a.a + a.b * a.b - b.a * b.a - b.b * b.b);
    }
  }
  const max = Math.max(1, ...repo.files.map((f) => f.size));
  let cursor = 0;
  const districts = order.map(([name, files]) => {
    const start = cursor;
    cursor += files.length;
    const lots = files.map((f, i) => {
      i += start;
      const { a, b } = blocks[Math.floor(i / 16)];
      const z = b * 16 + ((Math.floor(i / 4) % 4) - 1.5) * 3.35,
        x = block(a) + bend(z) + ((i % 4) - 1.5) * 3.35;
      const h = 1.1 + 24 * Math.pow(f.size / max, repo.sha ? 0.97 : 1.38);
      return { ...f, x, z, h, seed: hash(f.path), lang: language(f.path)[0] };
    });
    const peak = lots.reduce((a, b) => (a.h > b.h ? a : b));
    return { name, lots, peak };
  });
  return { districts, lots: districts.flatMap((d) => d.lots), r };
}
export type City = ReturnType<typeof layout>;
export type Lot = City["lots"][number];
export function dependencies(file: string, source: string, paths: Set<string>) {
  const found = new Set<string>();
  for (const m of source.matchAll(
    /(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*)['"](\.[^'"]+)['"]/g,
  )) {
    const parts = file.split("/").slice(0, -1);
    for (const p of m[1].split("/")) {
      if (p === "..") parts.pop();
      else if (p !== ".") parts.push(p);
    }
    const base = parts.join("/");
    for (const suffix of [
      "",
      ".ts",
      ".tsx",
      ".js",
      ".jsx",
      ".json",
      "/index.ts",
      "/index.tsx",
      "/index.js",
      "/index.jsx",
    ])
      if (paths.has(base + suffix)) {
        found.add(base + suffix);
        break;
      }
  }
  return [...found];
}
