import { useEffect, useState, useMemo } from "react";
import { useIndex, jump, type Match } from "./indexer";
import { useStore, set } from "../state";
import { trace } from "./analysis";
import { bytes } from "../ui/Overview";
import { language as fileLanguage, type Lot } from "../city/model";
import {
  ChevronDown,
  ChevronRight,
  File,
  FolderClosed,
  FolderOpen,
  X,
} from "lucide-react";
export function Coverage() {
  const { index } = useIndex();
  return (
    <section className="coverage">
      <div>
        {index.facts.size} / {index.repo.files.length} files indexed ·{" "}
        {index.failures.size} skipped
      </div>
      <button onClick={() => (index.running ? index.stop() : void index.run())}>
        {index.running ? "Stop indexing" : "Index repository"}
      </button>
      {index.error && <p role="alert">{index.error}</p>}
    </section>
  );
}
function Branch({ files, prefix }: { files: Lot[]; prefix: string }) {
  const selected = useStore((s) => s.selected);
  const groups = new Map<string, Lot[]>();
  for (const f of files) {
    const name = f.path.slice(prefix.length).split("/")[0];
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name)!.push(f);
  }
  return [...groups].map(([name, group]) =>
    group[0].path === prefix + name ? (
      <button
        key={name}
        aria-pressed={selected === group[0]}
        onClick={() => jump(group[0].path)}
      >
        <File />
        {name}
      </button>
    ) : (
      <Folder
        key={name}
        files={group}
        prefix={prefix + name + "/"}
        name={name}
      />
    ),
  );
}
function Folder({
  files,
  prefix,
  name,
}: {
  files: Lot[];
  prefix: string;
  name: string;
}) {
  const selected = useStore((s) => s.selected);
  const [open, toggle] = useState(!!selected?.path.startsWith(prefix));
  useEffect(() => {
    if (selected?.path.startsWith(prefix)) toggle(true);
  }, [prefix, selected]);
  return (
    <div>
      <button aria-expanded={open} onClick={() => toggle(!open)}>
        {open ? (
          <>
            <ChevronDown />
            <FolderOpen />
          </>
        ) : (
          <>
            <ChevronRight />
            <FolderClosed />
          </>
        )}{" "}
        {name}/
      </button>
      {open && (
        <div className="nested">
          <Branch files={files} prefix={prefix} />
        </div>
      )}
    </div>
  );
}
export function Tree({ close }: { close: () => void }) {
  const city = useStore((s) => s.city);
  return (
    <section className="glass overview tree">
      <div className="heading">
        Files
        <button title="Close file tree" onClick={close}>
          <X />
        </button>
      </div>
      <Branch files={city.lots} prefix="" />
    </section>
  );
}
function mark(text: string, q: string) {
  const i = text.toLowerCase().indexOf(q);
  return !q || i < 0 ? (
    text
  ) : (
    <>
      {text.slice(0, i)}
      <mark>{text.slice(i, i + q.length)}</mark>
      {text.slice(i + q.length)}
    </>
  );
}
function Diagram({
  root,
  neighbors,
  reverse,
  pick,
}: {
  root: string;
  neighbors: string[];
  reverse: boolean;
  pick: (name: string) => void;
}) {
  if (!neighbors.length) return null;
  const h = neighbors.length * 36;
  const label = (path: string) =>
    path.length > 24 ? "…" + path.slice(-23) : path;
  return (
    <svg
      viewBox={"0 0 560 " + h}
      className="diagram"
      aria-label="Module connections"
    >
      <rect
        x={4}
        y={h / 2 - 15}
        width={218}
        height={30}
        rx={7}
        fill="#304567"
      />
      <text x={14} y={h / 2 + 4}>
        {label(root)}
      </text>
      {neighbors.map((path, i) => {
        const y = i * 36 + 18;
        return (
          <g key={path} onClick={() => pick(path)}>
            <title>{path}</title>
            <path
              d={"M222 " + h / 2 + " C278 " + h / 2 + " 278 " + y + " 334 " + y}
              stroke="#9cbae5"
              fill="none"
            />
            <path
              fill="#c4ddff"
              d={
                reverse
                  ? "M222 " + h / 2 + "l8 -4v8z"
                  : "M334 " + y + "l-8 -4v8z"
              }
            />
            <rect
              x={335}
              width={220}
              y={y - 14}
              height={28}
              rx={7}
              fill="#233552"
            />
            <text x={345} y={y + 4}>
              {label(path)}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
export function Intelligence({ mode }: { mode: string }) {
  const index = useIndex((s) => s.index);
  const version = useIndex((s) =>
    s.index.running ? Math.floor(s.version / 6) : s.version,
  );
  const city = useStore((s) => s.city),
    selected = useStore((s) => s.selected);
  const [q, type] = useState(""),
    [lang, language] = useState(""),
    [folder, directory] = useState(""),
    [kind, choose] = useState("All"),
    [row, move] = useState(0);
  const [limit, more] = useState(200);
  const [matches, update] = useState<Match[]>([]);
  const query = q.toLowerCase();
  const files = useMemo(
    () =>
      city.lots.filter(
        (f) => (!lang || f.lang === lang) && f.path.startsWith(folder),
      ),
    [city, lang, folder],
  );
  useEffect(() => {
    move(0);
    update([]);
    more(200);
  }, [query, index, kind, mode, files]);

  useEffect(() => {
    if (
      mode !== "files" ||
      kind === "Paths" ||
      (!query && (kind === "Content" || kind === "All"))
    )
      return;
    let active = true;
    const timer = setTimeout(
      () =>
        index
          .search(
            query,
            kind,
            files.map((f) => f.path),
          )
          .then((m) => {
            if (active) update(m);
          }),
      140,
    );
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query, index, version, kind, mode, files]);
  const allowed = new Set(files.map((f) => f.path));
  const facts = [...index.facts.values()];
  const g = useMemo(
    () => (mode === "files" ? null : index.network()),
    [mode, index, version],
  );
  const coupling = new Map(
    mode === "analytics"
      ? files.map(
          ({ path }) =>
            [
              path,
              new Set([
                ...(g?.outgoing.get(path) || [])
                  .map((e) => e.to)
                  .filter(Boolean),
                ...(g?.incoming.get(path) || []).map((e) => e.from),
              ]).size,
            ] as const,
        )
      : [],
  );
  const tally = (path: string) => coupling.get(path) || 0;
  const dirs = useMemo(() => {
    const all = new Set<string>();
    for (const f of city.lots) {
      let path = "";
      for (const part of f.path.split("/").slice(0, -1)) {
        path += part + "/";
        all.add(path);
      }
    }
    return [...all].sort();
  }, [city]);
  const languages = [...new Set(city.lots.map((f) => f.lang))];
  const results: Match[] = [];
  if (mode === "files") {
    if (kind === "All" || kind === "Paths")
      for (const f of files)
        if (f.path.toLowerCase().includes(query))
          results.push({ path: f.path, label: "", line: 1 });
    results.push(...matches.filter((m) => allowed.has(m.path)));
  }
  const parsed = mode !== "analytics" ? [] : facts.filter((f) => f.parsed),
    symbols = parsed.flatMap((f) => f.symbols);
  const [root, pick] = useState(selected?.path || city.lots[0]?.path || "");
  const reverse = kind === "Incoming" || kind === "Upstream";
  const transitive = kind === "Upstream" || kind === "Downstream";
  const paths = useMemo(
    () =>
      mode === "graph" && g
        ? trace(g, root, reverse)
        : new Map<string, string>(),
    [mode, g, root, reverse],
  );
  const edges = (reverse ? g?.incoming : g?.outgoing)?.get(root) || [];
  const related = transitive
    ? [...paths.keys()].map((to) => ({ to, spec: to, status: "resolved" }))
    : edges.map((e) => ({ ...e, to: reverse ? e.from : e.to }));
  const visible = related.filter(
    (e) =>
      (!e.to ? !lang && !folder : allowed.has(e.to)) &&
      (!["external", "unresolved", "resolved"].includes(kind) ||
        kind === e.status) &&
      (e.to || e.spec).toLowerCase().includes(query),
  );
  function chain(to: string) {
    const steps = [to];
    let p = paths.get(to);
    while (p && p !== root) {
      steps.unshift(p);
      p = paths.get(p);
    }
    steps.unshift(root);
    return reverse ? steps.reverse() : steps;
  }
  return (
    <div className="intel">
      <Coverage />
      {mode !== "analytics" && (
        <>
          <input
            autoFocus
            aria-label="Search files"
            value={q}
            placeholder="Search paths, symbols or indexed source"
            onChange={(e) => type(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && results[row])
                jump(results[row].path, results[row].line);
              if (["ArrowDown", "ArrowUp"].includes(e.key)) {
                e.preventDefault();
                const i = Math.max(
                  0,
                  Math.min(
                    results.length - 1,
                    row + (e.key === "ArrowDown" ? 1 : -1),
                  ),
                );
                move(i);
                document
                  .getElementById("hit" + i)
                  ?.scrollIntoView({ block: "nearest" });
              }
            }}
          />
          <div className="filters">
            <select
              aria-label="Relationship or search type"
              value={kind}
              onChange={(e) => choose(e.target.value)}
            >
              {(mode === "files"
                ? [
                    "All",
                    "Paths",
                    "Symbols",
                    "Functions",
                    "Classes",
                    "Types",
                    "Exports",
                    "Content",
                  ]
                : [
                    "All",
                    "Incoming",
                    "Downstream",
                    "Upstream",
                    "resolved",
                    "external",
                    "unresolved",
                  ]
              ).map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
            <select
              aria-label="Language"
              onChange={(e) => language(e.target.value)}
            >
              <option value="">All languages</option>
              {languages.map((l) => (
                <option key={l}>{l}</option>
              ))}
            </select>
            <select
              aria-label="Directory"
              onChange={(e) => directory(e.target.value)}
            >
              <option value="">All directories</option>
              {dirs.map((d) => (
                <option key={d}>{d}</option>
              ))}
            </select>
          </div>
        </>
      )}
      {mode === "files" ? (
        <>
          <p>
            {results.length.toLocaleString()} matches
            {facts.length < files.length &&
              " · Index the repository to search symbols and source."}{" "}
            {matches.length === 5000 && "Showing first 5,000 indexed hits."}
          </p>
          <div className="results">
            {results.slice(0, Math.max(limit, row + 10)).map((m, i) => (
              <button
                id={"hit" + i}
                key={i}
                aria-pressed={i === row}
                onClick={() => jump(m.path, m.line)}
              >
                <File />{" "}
                <div>
                  {mark(m.path, query)}
                  {m.label && (
                    <small>
                      {" "}
                      L{m.line} {mark(m.label, query)}
                    </small>
                  )}
                </div>
              </button>
            ))}
            {results.length > Math.max(limit, row + 10) && (
              <button onClick={() => more(limit + 200)}>More results</button>
            )}
          </div>
        </>
      ) : mode === "graph" ? (
        <>
          <p>Follow a module · All shows outgoing references</p>
          <select
            aria-label="Graph root"
            value={root}
            onChange={(e) => pick(e.target.value)}
          >
            {city.lots.map((f) => (
              <option key={f.path}>{f.path}</option>
            ))}
          </select>
          <button
            className="primary"
            onClick={() => {
              jump(root);
              set({ links: true });
            }}
          >
            View outgoing links in city
          </button>
          {paths.has(root) && <p>Cycle · {chain(root).join(" → ")}</p>}
          {!index.facts.has(root) && <p>This file has not been indexed yet.</p>}
          <p>
            {visible.length} {transitive ? "reachable modules" : "references"}{" "}
            in indexed files · {reverse ? "Incoming" : "Outgoing"}
          </p>
          {!transitive && (
            <Diagram
              root={root}
              neighbors={[
                ...new Set(visible.flatMap((e) => (e.to ? [e.to] : []))),
              ].slice(0, 6)}
              reverse={reverse}
              pick={pick}
            />
          )}
          <div className="results">
            {visible.slice(0, limit).map((e, i) => (
              <button
                key={i}
                disabled={!e.to}
                onClick={() => e.to && pick(e.to)}
              >
                <div>
                  {e.to ? chain(e.to).join(" → ") : e.spec}
                  <small>{e.status}</small>
                </div>
              </button>
            ))}
            {visible.length > limit && (
              <button onClick={() => more(limit + 200)}>More links</button>
            )}
          </div>
        </>
      ) : (
        <>
          <dl className="metrics">
            {[
              ["Files", files.length],
              ["Directories", dirs.length],
              ["Parsed files", parsed.length],
              ["Lines of code", parsed.reduce((n, f) => n + f.codeLines, 0)],
              [
                "Functions & methods",
                symbols.filter(
                  (s) => s.kind === "function" || s.kind === "method",
                ).length,
              ],
              ["Classes", symbols.filter((s) => s.kind === "class").length],
              ["Other types", symbols.filter((s) => s.kind === "type").length],
              ["Branches", parsed.reduce((n, f) => n + f.branches, 0)],
            ].map(([label, value], i) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>
                  {!parsed.length && i > 2 ? "—" : value.toLocaleString()}
                </dd>
              </div>
            ))}
          </dl>
          <p>
            {facts.length
              ? facts.reduce((n, f) => n + f.lines, 0).toLocaleString() +
                " nonblank lines including comments. "
              : ""}
            {parsed.length
              ? "Code counts exclude recognized comments. Branches approximate complexity. Files with parse errors: " +
                parsed.filter((f) => f.partial).length +
                "."
              : "Index source files to measure code and dependencies."}
          </p>
          {facts.length > 0 && (
            <p>
              References in indexed files ·{" "}
              {["resolved", "unresolved", "external"]
                .map(
                  (k) =>
                    g?.edges.filter((e) => e.status === k).length + " " + k,
                )
                .join(" · ")}
            </p>
          )}
          <strong>Languages by size</strong>
          <LanguageBreakdown files={files} />
          <p>
            {files.filter((f) => f.size < 10240).length} files under 10 KiB ·{" "}
            {files.filter((f) => f.size >= 10240 && f.size < 102400).length}{" "}
            from 10 to &lt;100 KiB ·{" "}
            {files.filter((f) => f.size >= 102400).length} at least 100 KiB
          </p>
          {["Largest files", "Coupling · unique neighbors"].map((title, i) => (
            <div key={title} className="ranking">
              <strong>{title}</strong>
              {i === 1 && !g?.edges.some((e) => e.status === "resolved") && (
                <p>No resolved links in the current index.</p>
              )}
              {files
                .slice()
                .sort((a, b) =>
                  i ? tally(b.path) - tally(a.path) : b.size - a.size,
                )
                .slice(0, 6)
                .filter((f) => !i || tally(f.path) > 0)
                .map((f) => (
                  <button key={f.path} onClick={() => jump(f.path)}>
                    {f.path} <small>{i ? tally(f.path) : bytes(f.size)}</small>
                  </button>
                ))}
            </div>
          ))}
        </>
      )}
    </div>
  );
}

function LanguageBreakdown({ files }: { files: Lot[] }) {
  const totals = useMemo(() => {
    const groups = new Map<
      string,
      { name: string; color: string; size: number }
    >();
    let total = 0;
    for (const file of files) {
      const group = groups.get(file.lang);
      if (group) group.size += file.size;
      else
        groups.set(file.lang, {
          name: file.lang,
          color: fileLanguage(file.path)[1],
          size: file.size,
        });
      total += file.size;
    }
    return {
      rows: [...groups.values()].sort((a, b) => b.size - a.size),
      total,
    };
  }, [files]);
  return totals.rows.map(({ name, color, size }) => (
    <div key={name} className="distribution">
      {name}
      <div>
        <i
          style={{
            background: color,
            width: (100 * size) / (totals.total || 1) + "%",
          }}
        />
      </div>
      <span>{bytes(size)}</span>
    </div>
  ));
}
