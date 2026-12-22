import { jump, useIndex } from "./indexer";
import { useRef, useMemo, useEffect, useState } from "react";
import { X, ExternalLink, FileCode2, Network } from "lucide-react";
import { useStore, focus, set } from "../state";
import { language, type Lot } from "../city/model";
import { blobURL, readSource, lastChange } from "../github/github";
import { bytes } from "../ui/Overview";
import "highlight.js/styles/github-dark.css";
export function useSource() {
  const selected = useStore((s) => s.selected),
    repo = useStore((s) => s.repo);
  const [data, update] = useState<{
    file: Lot;
    text?: string;
    error?: string;
  }>();
  useEffect(() => {
    update(undefined);
    if (!selected) return;
    const ctrl = new AbortController();
    readSource(repo, selected, ctrl.signal)
      .then(async (text) => {
        if (!ctrl.signal.aborted)
          await useIndex.getState().index.add(selected, text);
        if (!ctrl.signal.aborted) update({ file: selected, text });
      })
      .catch((e) => {
        if (!ctrl.signal.aborted) update({ file: selected, error: e.message });
      });
    return () => ctrl.abort();
  }, [selected, repo]);
  return data?.file === selected ? data : undefined;
}
export function Inspector({
  data,
  targets,
}: {
  data: ReturnType<typeof useSource>;
  targets: Lot[];
}) {
  const repo = useStore((s) => s.repo),
    f = useStore((s) => s.selected)!,
    links = useStore((s) => s.links);
  const credit = useStore((s) => s.credits?.get(f.path));
  const [html, update] = useState("");
  useEffect(() => {
    let active = true;
    if (data?.text && data.text.length < 100000)
      import("highlight.js/lib/common").then(({ default: hl }) => {
        const lang = language(f.path)[2];
        if (active && hl.getLanguage(lang))
          update(hl.highlight(data.text!, { language: lang }).value);
      });
    return () => {
      active = false;
    };
  }, [data, f]);
  const { index, line } = useIndex();
  const [query, find] = useState(""),
    [cursor, move] = useState(0),
    [notice, tell] = useState("");
  const pre = useRef<HTMLPreElement>(null);
  const rows = useMemo(() => data?.text?.split("\n") || [], [data]);
  const numbers = useMemo(() => rows.map((_, i) => i + 1).join("\n"), [rows]);
  const matches = useMemo(
    () =>
      query
        ? rows.flatMap((s, i) =>
            s.toLowerCase().includes(query.toLowerCase()) ? [i + 1] : [],
          )
        : [],
    [query, rows],
  );
  const current = query ? matches[cursor] : line;
  useEffect(() => {
    if (pre.current && current && rows.length)
      pre.current.scrollTop = Math.max(0, (current - 3) * 20);
  }, [current, rows]);
  const [commit, change] = useState("");
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  async function history() {
    request.current = new AbortController();
    change("Loading…");
    try {
      change(await lastChange(repo, f, request.current.signal));
    } catch (e) {
      change((e as Error).message);
    }
  }
  const facts = index.facts.get(f.path);
  const g = index.network();
  const incoming = [...new Set(g.incoming.get(f.path)?.map((e) => e.from))];
  function definition() {
    const name = window.getSelection()?.toString().trim();
    if (!name) return;
    const options = [f, ...targets].flatMap(
      (t) =>
        index.facts
          .get(t.path)
          ?.symbols.filter((s) => s.name === name && (t === f || s.exported))
          .map((s) => ({ path: t.path, line: s.line })) || [],
    );
    if (options.length === 1) {
      find("");
      tell("");
      jump(options[0].path, options[0].line);
    } else tell("No unique indexed definition for " + name.slice(0, 50));
  }
  return (
    <aside className="glass inspector">
      {credit && <p className="credit">{credit}</p>}
      <div className="heading">
        <FileCode2 />
        {f.path.split("/").pop()}
        <button title="Close file" onClick={() => set({ selected: undefined })}>
          <X />
        </button>
      </div>
      <p>
        {f.path}{" "}
        {repo.sha && (
          <small title={repo.message}>
            · Snapshot {repo.sha.slice(0, 8)} · {repo.date?.slice(0, 10)}
          </small>
        )}
      </p>
      <div className="flex gap-3 items-center my-3">
        <span>{f.lang}</span>·<span>{bytes(f.size)}</span>
        {repo.sha && (
          <a href={blobURL(repo, f)} target="_blank" rel="noreferrer">
            GitHub <ExternalLink />
          </a>
        )}
      </div>
      {repo.sha &&
        (commit ? (
          <p>{commit}</p>
        ) : (
          <button onClick={history}>Last change to this file</button>
        ))}
      {repo.sha && (
        <button
          onClick={() =>
            set({
              assistant: {
                draft:
                  "Explain this building, its key symbols and resolved dependencies.",
              },
            })
          }
        >
          Ask AI about this file
        </button>
      )}
      {facts?.partial && (
        <small>Partial parse · some syntax was not recognized</small>
      )}
      {index.failures.has(f.path) && <small>Analysis unavailable</small>}
      <button
        className="linkToggle"
        aria-pressed={links}
        onClick={() => set({ links: !links })}
      >
        <Network />
        Show imports ({targets.length})
      </button>
      {links && (
        <div className="imports">
          {targets.length > 80 && <p>Drawing the first 80 connections.</p>}
          {targets.length
            ? targets.map((t) => (
                <button key={t.path} onClick={() => focus(t)}>
                  {t.path}
                </button>
              ))
            : "No resolved imports in the current index."}
        </div>
      )}
      <div className="filters">
        <button onClick={() => set({ panel: "graph" })}>
          Dependencies · {incoming.length} incoming
        </button>
        {facts?.symbols.length ? (
          <select
            aria-label="Symbols"
            value=""
            onChange={(e) => {
              find("");
              jump(f.path, Number(e.target.value));
            }}
          >
            <option disabled value="">
              Symbols
            </option>
            {facts.symbols.map((s, i) => (
              <option key={i} value={s.line}>
                {s.exported ? "↗ " : ""}
                {s.kind} {s.name} · {s.line}
              </option>
            ))}
          </select>
        ) : null}
      </div>
      {links && (
        <div className="related">
          {incoming.map((path) => (
            <button key={path} onClick={() => jump(path)}>
              From {path}
            </button>
          ))}
          {g.outgoing
            .get(f.path)
            ?.filter((e) => !e.to)
            .map((e) => (
              <div key={e.spec}>
                {e.status} · {e.spec}
              </div>
            ))}
        </div>
      )}
      <div className="filters">
        <input
          type="search"
          aria-label="Find in file"
          placeholder="Find in file"
          value={query}
          onChange={(e) => {
            find(e.target.value);
            move(0);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && matches.length)
              move(
                (cursor + matches.length + (e.shiftKey ? -1 : 1)) %
                  matches.length,
              );
          }}
        />
        {query && (
          <button
            disabled={!matches.length}
            onClick={() => move((cursor + 1) % matches.length)}
          >
            {matches.length ? cursor + 1 : 0}/{matches.length} ↓
          </button>
        )}
      </div>
      <small>
        {notice || "Double-click an identifier for its indexed definition"}
      </small>
      <pre
        ref={pre}
        onDoubleClick={definition}
        style={
          current
            ? {
                backgroundImage: "linear-gradient(#427dcc55,#427dcc55)",
                backgroundRepeat: "no-repeat",
                backgroundSize: "100% 20px",
                backgroundPosition: "0 " + (15 + (current - 1) * 20) + "px",
                backgroundAttachment: "local",
              }
            : {}
        }
      >
        {!data
          ? "Loading source…"
          : data.error ||
            (!data.text ? (
              "Empty file"
            ) : (
              <>
                <span className="numbers" aria-hidden>
                  {numbers}
                </span>
                {html ? (
                  <code dangerouslySetInnerHTML={{ __html: html }} />
                ) : (
                  <code>{data.text}</code>
                )}
              </>
            ))}
      </pre>
    </aside>
  );
}
