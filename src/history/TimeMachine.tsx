import { identity } from "../collaboration/collaboration";
import { useStore as useBudgetStore } from "zustand";
import { AccessError, blocked, quota } from "../github/quota";
import { ApiBudget } from "../github/ApiBudget";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  SkipBack,
  SkipForward,
  Pause,
  Play,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { set, useStore } from "../state";
import { HistoryClient, type Commit, type Change } from "./history";
import { revisions } from "../github/github";
import { visit, parentChanges } from "./timeline";
import "../styles/time.css";
import { HistoryMetrics } from "./HistoryMetrics";
import { HistoryDiff } from "./HistoryDiff";
import { GitCompareArrows, ChartNoAxesCombined } from "lucide-react";

function Counts({ delta }: { delta: Change[] }) {
  const counts = (kind: string) => delta.filter((c) => c.kind === kind).length;
  return (
    <div className="counts">
      <span>+{counts("added")} added</span>
      <span>−{counts("removed")} deleted</span>
      <span>{counts("modified")} modified</span>
      <span>{counts("renamed")} renamed</span>
    </div>
  );
}
export function closeHistory() {
  set({ historyOpen: false, difference: undefined, comparison: undefined });
}
export function TimeMachine() {
  const repo = useStore((s) => s.repo),
    overlay = useStore((s) => s.comparison),
    panel = useStore((s) => s.panel),
    selected = useStore((s) => s.selected),
    difference = useStore((s) => s.difference);
  const [client] = useState(() => new HistoryClient(repo));
  const [all, update] = useState<Commit[]>([]),
    [complete, finish] = useState(false);
  const [contributor, filterAuthor] = useState("");
  const list = useMemo(
    () => (contributor ? all.filter((c) => identity(c) === contributor) : all),
    [all, contributor],
  );
  const [head, pin] = useState(repo.sha!),
    [ref, choose] = useState(""),
    [since, start] = useState(""),
    [until, end] = useState(""),
    [range, apply] = useState(["", ""]);
  const [refs, options] = useState<string[]>([]),
    [kind, category] = useState("branches"),
    [page, number] = useState(1);
  const [busy, loading] = useState(""),
    [error, fail] = useState(""),
    [pending, preview] = useState<Commit>();
  const [playing, play] = useState(false),
    [speed, rate] = useState(1),
    [drawer, open] = useState("");
  const [stats, record] = useState<Change[]>(),
    [warning, warn] = useState("");
  const [changeLimit, more] = useState(150);
  const [baseline, edit] = useState(""),
    [filter, search] = useState("");
  const [activity] = useState(() => new Map<string, string[]>());
  const untilQuota = useBudgetStore(quota, (s) => s.until);
  const [retry, setRetry] = useState<Commit>();
  useEffect(() => {
    if (untilQuota) play(false);
  }, [untilQuota]);
  const assistant = useStore((s) => s.assistant);
  useEffect(() => {
    if (assistant && playing) cancel();
  }, [assistant]);
  const active = list.findIndex((c) => c.sha === repo.sha);
  const current = list[active],
    shown = pending || current;
  const ctrl = useRef<AbortController>(null),
    timer = useRef(0);
  function cancel() {
    ctrl.current?.abort();
    clearTimeout(timer.current);
    loading("");
    play(false);
    preview(undefined);
  }
  async function run(
    label: string,
    task: (signal: AbortSignal) => Promise<void>,
  ) {
    ctrl.current?.abort();
    clearTimeout(timer.current);
    const controller = new AbortController();
    ctrl.current = controller;
    const signal = controller.signal;
    loading(label);
    fail("");
    setRetry(undefined);
    try {
      await task(signal);
    } catch (e) {
      if (!signal.aborted) {
        fail((e as Error).message);
        play(false);
      }
    } finally {
      if (!signal.aborted) {
        loading("");
        preview(undefined);
      }
    }
  }
  async function show(
    meta: Commit,
    items: Commit[],
    signal: AbortSignal,
    onReady?: () => void,
    playback = false,
  ) {
    const cachedOnly =
      client.snapshots.has(meta.sha) && (playback || blocked());
    const target = await visit(
      client,
      meta,
      useStore.getState().comparison?.base,
      signal,
      cachedOnly,
    );
    signal.throwIfAborted();
    onReady?.();
    record(undefined);
    warn("");
    preview(undefined);
    // The primary snapshot is valid even if separate first-parent statistics fail.
    if (
      (cachedOnly || blocked()) &&
      meta.parents.length &&
      !client.snapshots.has(meta.parents[0])
    ) {
      warn("Parent snapshot is not cached.");
      return;
    }
    loading("Reading parent…");
    try {
      const changes = await parentChanges(
        client,
        meta,
        target,
        signal,
        cachedOnly,
      );
      signal.throwIfAborted();
      record(changes);
      if (
        !activity.has(meta.sha) &&
        [...activity.values()].reduce((n, v) => n + v.length, 0) +
          changes.length <=
          50000
      )
        activity.set(
          meta.sha,
          changes.map((d) => (d.after || d.before)!.path),
        );
      const i = items.indexOf(meta);
      const adjacent = items[i - 1] || items[i + 1];
      if (
        !cachedOnly &&
        adjacent &&
        client.remaining > 12 &&
        !client.snapshots.has(adjacent.sha)
      ) {
        timer.current = window.setTimeout(() => {
          if (!signal.aborted)
            void client.prefetch(adjacent, signal).catch(() => {});
        }, 360);
      }
    } catch (e) {
      if (!signal.aborted) {
        warn("Parent statistics unavailable · " + (e as Error).message);
        play(false);
      }
    }
  }
  function select(meta: Commit, delay = 0, playback = false) {
    if (!meta) return;
    ctrl.current?.abort();
    clearTimeout(timer.current);
    setRetry(undefined);
    preview(meta);
    loading("Loading snapshot…");
    fail("");
    timer.current = window.setTimeout(
      () =>
        void run("Loading snapshot…", async (s) => {
          try {
            await show(meta, list, s, undefined, playback);
          } catch (e) {
            if (!s.aborted && e instanceof AccessError && e.kind === "quota")
              setRetry(meta);
            throw e;
          }
        }),
      delay,
    );
  }
  function history(append = false, initial = false) {
    play(false);
    void run("Reading history…", async (signal) => {
      const dates = append ? range : initial ? ["", ""] : [since, until];
      const sha =
        append || initial
          ? head
          : (await client.resolve(ref.trim() || "HEAD", signal)).meta.sha;
      const result = await client.page(
        sha,
        append ? all.length / 30 + 1 : 1,
        dates[0],
        dates[1],
        signal,
      );
      if (!result.items.length && !append)
        throw Error("No commits in this range.");
      if (!append) {
        await show(result.items[0], result.items, signal, () => {
          filterAuthor("");
          pin(sha);
          apply(dates);
          open("");
          update(result.items);
          finish(result.complete);
        });
        return;
      }
      update(append ? [...all, ...result.items] : result.items);
      finish(result.complete);
    });
  }
  function browse(which: string, n: number) {
    play(false);
    void run("Loading refs…", async (signal) => {
      const names = await revisions(
        "https://github.com/" + repo.name,
        which,
        n,
        signal,
        !!repo.authenticated,
      );
      signal.throwIfAborted();
      options(names);
      category(which);
      number(n);
    });
  }
  useEffect(() => {
    history(false, true);
    return () => {
      ctrl.current?.abort();
      clearTimeout(timer.current);
    };
  }, []);
  useEffect(() => {
    if (playing && (panel || selected || difference || drawer)) cancel();
  }, [panel, selected, difference, drawer]);
  useEffect(() => {
    if (!playing || busy) return;
    const next = active > 0 ? list[active - 1] : undefined;
    if (!next) {
      play(false);
      return;
    }
    const id = setTimeout(() => select(next, 0, true), 1800 / speed);
    return () => clearTimeout(id);
  }, [playing, busy, active, list, speed]);
  const endIndex = list.length - 1;
  const cursor = pending ? list.indexOf(pending) : active;
  function step(i: number) {
    play(false);
    select(list[i]);
  }
  function compare(sha: string) {
    play(false);
    void run("Comparing…", async (signal) => {
      const base =
        sha === repo.sha
          ? repo
          : await client.snapshot(
              (await client.resolve(sha, signal)).meta,
              signal,
            );
      await visit(client, current, base, signal);
    });
  }
  function toggle(name: string) {
    if (playing) cancel();
    open(drawer === name ? "" : name);
  }
  return (
    <>
      {difference && overlay && (
        <HistoryDiff
          key={
            overlay.base.sha +
            ":" +
            repo.sha +
            ":" +
            difference.before?.path +
            ":" +
            difference.after?.path
          }
          base={overlay.base}
          target={repo}
          change={difference}
        />
      )}
      <section className="glass machine" aria-label="Repository time machine">
        {drawer && (
          <div className="glass historyDrawer">
            <div className="heading">
              {drawer}
              <button title="Close drawer" onClick={() => open("")}>
                <X />
              </button>
            </div>
            {drawer === "Evolution" && (
              <HistoryMetrics
                list={list}
                client={client}
                activity={activity}
                select={(c) => {
                  open("");
                  select(c);
                }}
              />
            )}
            {drawer === "Compare" && (
              <>
                <p>
                  Choose a base, then move the timeline to compare any two
                  trees. Green marks additions, amber marks edits and renames,
                  and red marks deletions. Unique identical blobs suggest moves.
                </p>
                <div className="timeRow">
                  <button disabled={!!busy} onClick={() => compare(repo.sha!)}>
                    Pin current as base
                  </button>
                  {overlay && (
                    <button
                      disabled={!!busy}
                      onClick={() =>
                        set({ comparison: undefined, difference: undefined })
                      }
                    >
                      Clear comparison
                    </button>
                  )}
                </div>
                <div className="timeRow">
                  <input
                    aria-label="Comparison base"
                    placeholder="Base branch, tag or commit SHA"
                    value={baseline}
                    onChange={(e) => edit(e.target.value)}
                  />
                  <button
                    className="primary"
                    disabled={!baseline.trim() || !!busy}
                    onClick={() => compare(baseline.trim())}
                  >
                    Compare with current
                  </button>
                </div>
                <select
                  aria-label="Choose base commit"
                  onChange={(e) => compare(e.target.value)}
                  disabled={!!busy}
                  value=""
                >
                  <option disabled value="">
                    Choose a loaded base…
                  </option>
                  {list.map((c) => (
                    <option key={c.sha} value={c.sha}>
                      {c.sha.slice(0, 9)} ·{" "}
                      {c.message.split("\n")[0].slice(0, 60)}
                    </option>
                  ))}
                </select>
                {overlay && (
                  <>
                    <p>
                      Base {overlay.base.sha} → {repo.sha}
                    </p>
                    <Counts delta={overlay.delta} />
                    <input
                      aria-label="Filter changes"
                      placeholder="Filter changed paths"
                      value={filter}
                      onChange={(e) => {
                        search(e.target.value);
                        more(150);
                      }}
                    />
                    {overlay.delta
                      .filter((d) =>
                        [d.before, d.after].some((f) =>
                          f?.path.toLowerCase().includes(filter.toLowerCase()),
                        ),
                      )
                      .slice(0, changeLimit)
                      .map((d) => (
                        <button
                          key={d.kind + (d.after || d.before)!.path}
                          className={"entry " + d.kind}
                          onClick={() => {
                            set({ difference: d, selected: undefined });
                            open("");
                          }}
                        >
                          {d.kind} {d.evidence && "(" + d.evidence + ")"} ·{" "}
                          {d.before?.path || d.after?.path}
                          {d.kind === "renamed" && " → " + d.after?.path}
                        </button>
                      ))}
                    {overlay.delta.filter((d) =>
                      [d.before, d.after].some((f) =>
                        f?.path.toLowerCase().includes(filter.toLowerCase()),
                      ),
                    ).length > changeLimit && (
                      <button onClick={() => more(changeLimit + 150)}>
                        More changes
                      </button>
                    )}
                  </>
                )}
              </>
            )}
            {drawer === "History" && (
              <>
                <div className="timeRow">
                  <button
                    disabled={!!busy}
                    onClick={() => browse("branches", 1)}
                  >
                    Branches
                  </button>
                  <button disabled={!!busy} onClick={() => browse("tags", 1)}>
                    Tags
                  </button>
                  <button
                    disabled={page < 2 || !!busy}
                    onClick={() => browse(kind, page - 1)}
                  >
                    Previous
                  </button>
                  <button
                    disabled={refs.length < 50 || !!busy}
                    onClick={() => browse(kind, page + 1)}
                  >
                    More
                  </button>
                </div>
                {refs.length > 0 && (
                  <select
                    aria-label="History ref"
                    value={refs.includes(ref) ? ref : ""}
                    onChange={(e) => choose(e.target.value)}
                  >
                    <option value="">Choose {kind}</option>
                    {refs.map((r) => (
                      <option key={r}>{r}</option>
                    ))}
                  </select>
                )}
                <input
                  aria-label="Branch, tag or SHA"
                  placeholder="Branch, tag or SHA · blank for HEAD"
                  value={ref}
                  onChange={(e) => choose(e.target.value)}
                />
                <div className="timeRow">
                  <label>
                    From UTC
                    <input
                      type="date"
                      value={since}
                      onChange={(e) => start(e.target.value)}
                    />
                  </label>
                  <label>
                    Until UTC
                    <input
                      type="date"
                      value={until}
                      onChange={(e) => end(e.target.value)}
                    />
                  </label>
                  <button
                    className="primary"
                    disabled={!!busy}
                    onClick={() => history()}
                  >
                    Apply
                  </button>
                </div>
                <select
                  aria-label="Timeline contributor"
                  value={contributor}
                  disabled={!!busy}
                  onChange={(e) => {
                    const author = e.target.value;
                    const filtered = all.filter(
                      (c) => !author || identity(c) === author,
                    );
                    if (filtered.some((c) => c.sha === repo.sha))
                      filterAuthor(author);
                    else
                      void run("Filtering…", (s) =>
                        show(filtered[0], filtered, s, () =>
                          filterAuthor(author),
                        ),
                      );
                  }}
                >
                  <option value="">All loaded contributors</option>
                  {[...new Set(all.map(identity))].map((id) => (
                    <option key={id}>{id}</option>
                  ))}
                </select>
                <p>
                  Head {head.slice(0, 10)} ·{" "}
                  {range.filter(Boolean).join(" – ") || "All dates"} · GitHub
                  traversal order
                </p>
                {list.map((c) => (
                  <button
                    className="entry"
                    aria-pressed={repo.sha === c.sha}
                    key={c.sha}
                    onClick={() => {
                      open("");
                      select(c);
                    }}
                  >
                    {c.message.split("\n")[0]}
                    <small>
                      {c.sha} · {c.author} · {c.date}{" "}
                      {c.parents.length > 1 ? "· Merge" : ""}
                    </small>
                  </button>
                ))}
              </>
            )}
          </div>
        )}
        <ApiBudget />
        <div className="timeRow summary">
          <button title="History and filters" onClick={() => toggle("History")}>
            <SlidersHorizontal />
          </button>
          <div className="commit">
            <b title={shown?.message}>
              {pending ? "Preview · " : ""}
              {shown?.message.split("\n")[0] ||
                repo.message?.split("\n")[0] ||
                repo.name}
            </b>
            <small title={shown?.sha || repo.sha}>
              {(shown?.sha || repo.sha)!.slice(0, 9)} · {shown?.author} ·{" "}
              {shown?.date || repo.date}{" "}
              {shown && shown.parents.length > 1 ? "· Merge" : ""}
            </small>
          </div>
          {current && (
            <>
              <button
                title="Historical analytics"
                onClick={() => toggle("Evolution")}
              >
                <ChartNoAxesCombined />
              </button>
              <button
                title="Compare commits"
                aria-pressed={!!overlay}
                onClick={() => toggle("Compare")}
              >
                <GitCompareArrows />
                {overlay && <span>{overlay.base.sha?.slice(0, 7)}</span>}
              </button>
            </>
          )}
          <button title="Close time machine" onClick={closeHistory}>
            <X />
          </button>
        </div>
        {current && (
          <div className="timeRow scrub">
            <button
              title="First available"
              disabled={cursor >= endIndex}
              onClick={() => step(endIndex)}
            >
              <SkipBack />
            </button>
            <button
              title="Previous commit"
              disabled={cursor >= endIndex}
              onClick={() => step(cursor + 1)}
            >
              <ChevronLeft />
            </button>
            <button
              className="primary"
              title={playing ? "Pause history" : "Play history"}
              disabled={!endIndex}
              onClick={() => {
                if (playing) {
                  cancel();
                  return;
                }
                open("");
                if (active === 0) select(list[endIndex], 0, true);
                play(true);
              }}
            >
              {playing ? <Pause /> : <Play />}
            </button>
            <button
              title="Next commit"
              disabled={cursor <= 0}
              onClick={() => step(cursor - 1)}
            >
              <ChevronRight />
            </button>
            <button
              title="Latest available"
              disabled={cursor <= 0}
              onClick={() => step(0)}
            >
              <SkipForward />
            </button>
            <input
              type="range"
              aria-label="Commit timeline"
              min="0"
              max={endIndex}
              value={endIndex - cursor}
              onChange={(e) => {
                play(false);
                select(list[endIndex - Number(e.target.value)], 130);
              }}
            />
            <select
              aria-label="Playback speed"
              value={speed}
              onChange={(e) => rate(+e.target.value)}
            >
              {[0.5, 1, 2, 3].map((x) => (
                <option key={x} value={x}>
                  {x}×
                </option>
              ))}
            </select>
          </div>
        )}
        <div className="timeRow meta">
          <button
            onClick={() =>
              set({
                assistant: {
                  draft: overlay
                    ? "Compare these revisions and summarize what changed."
                    : "Explain this historical snapshot and its architecture.",
                },
              })
            }
          >
            Ask AI
          </button>
          <span>
            {list.length} {list.length === 1 ? "commit" : "commits"} ·{" "}
            {contributor
              ? "Filtered · " + contributor
              : complete
                ? range.some(Boolean)
                  ? "Complete range"
                  : "Complete history"
                : "Partial history"}
          </span>
          {!complete && all.length < 600 && (
            <button
              disabled={!!busy}
              onClick={() => history(!!list.length, !list.length)}
            >
              {list.length ? "Load older" : "Retry"}
            </button>
          )}
          {!complete && all.length >= 600 && (
            <span>Use a narrower date range</span>
          )}
          {busy ? (
            <button onClick={cancel}>{busy} Cancel</button>
          ) : overlay ? (
            <Counts delta={overlay.delta} />
          ) : (
            stats && (
              <>
                <span>{current?.parents.length ? "vs parent" : "Root"}</span>
                <Counts delta={stats} />
              </>
            )
          )}
        </div>
        {untilQuota && (
          <small>
            Cached snapshots only. Playback pauses at missing commits.
          </small>
        )}
        {retry && !busy && (
          <button disabled={!!untilQuota} onClick={() => select(retry)}>
            Retry snapshot
          </button>
        )}
        {retry && !untilQuota ? (
          <small role="status">
            Retry the snapshot or press Play to resume.
          </small>
        ) : (
          (error || warning) && <small role="alert">{error || warning}</small>
        )}
      </section>
    </>
  );
}
