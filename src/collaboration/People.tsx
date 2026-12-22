import { useState, useEffect, useMemo } from "react";
import {
  aggregate,
  identity,
  districts,
  type Contribution,
  type User,
} from "./collaboration";
import { type Tools, Pager } from "./ReviewControls";
import { focus, set, useStore } from "../state";
import type { Commit } from "../history/history";

const palette = [
  "#79baff",
  "#f1b373",
  "#85d2b3",
  "#c19aec",
  "#eb91aa",
  "#d8d77e",
  "#75cfd5",
  "#eda684",
];
function counts(commits: Commit[]) {
  const map = new Map<string, number>();
  for (const c of commits)
    map.set(identity(c), (map.get(identity(c)) || 0) + 1);
  return [...map].sort((a, b) => b[1] - a[1]);
}
export function People({ client, run }: Tools) {
  const [page, number] = useState(1),
    [profiles, update] = useState<User[]>([]),
    [query, search] = useState("");
  const [samples, record] = useState<Contribution[]>([]),
    [end, finish] = useState(false);
  const [person, choose] = useState(""),
    [mode, change] = useState("Latest sampled"),
    [enabled, enable] = useState(true);
  const city = useStore((s) => s.city);
  const stats = useMemo(() => aggregate(samples), [samples]);
  const subset = useMemo(
    () =>
      person
        ? aggregate(samples.filter((row) => identity(row.commit) === person))
        : stats,
    [samples, person, stats],
  );
  const colors = useMemo(
    () =>
      new Map(
        [...stats.people.keys()].map((id, i) => [
          id,
          palette[i % palette.length],
        ]),
      ),
    [stats],
  );
  function browse(n: number) {
    run("Loading contributors", async (s) => {
      const rows = await client.page<User>(
        "/contributors?per_page=20&page=" + n,
        s,
      );
      s.throwIfAborted();
      update(rows);
      number(n);
    });
  }
  useEffect(() => browse(1), []);
  function sample() {
    run("Sampling commit files", async (s) => {
      const n = samples.length;
      const result = await client.history.page(
        client.repo.sha!,
        Math.floor(n / 30) + 1,
        "",
        "",
        s,
      );
      for (const meta of result.items.slice(n % 30, (n % 30) + 10)) {
        const row = await client.activity(meta, s);
        s.throwIfAborted();
        record((prev) =>
          prev.some((item) => item.commit.sha === row.commit.sha)
            ? prev
            : [...prev, row],
        );
      }
      if (result.complete && (n % 30) + 10 >= result.items.length) finish(true);
    });
  }
  const mapped = useMemo(() => {
    const tint = new Map<string, string>(),
      credits = new Map<string, string>();
    for (const lot of city.lots) {
      const all = stats.files.get(lot.path),
        selected = subset.files.get(lot.path);
      if (!all || !selected) continue;
      const by = counts(all);
      const latest = identity(all[0]);
      const label = by.map(([name, n]) => name + " ×" + n).join(" · ");
      credits.set(
        lot.path,
        "Sample · " +
          label +
          " · Latest " +
          latest +
          " on " +
          all[0].date.slice(0, 10),
      );
      if (mode === "Shared" && by.length < 2) continue;
      if (mode === "Latest sampled" && person && latest !== person) continue;
      const key = mode === "Latest sampled" ? latest : person || by[0][0];
      tint.set(
        lot.path,
        mode === "Shared"
          ? "#b698ea"
          : mode === "Frequency"
            ? selected.length >= 4
              ? "#ffad61"
              : selected.length >= 2
                ? "#f4ce88"
                : "#77bff3"
            : colors.get(key)!,
      );
    }
    return { tint, credits };
  }, [stats, subset, city, mode, person, colors]);
  useEffect(() => {
    set({ tint: enabled ? mapped.tint : undefined, credits: mapped.credits });
  }, [mapped, enabled]);
  const find = query.toLowerCase();
  const visible = profiles.filter((u) => u.login.toLowerCase().includes(find));
  const rows = person
    ? stats.people.get(person) || []
    : samples.map((s) => s.commit);
  const months = new Map<string, number>();
  for (const c of rows) {
    const k = c.date.slice(0, 7);
    months.set(k, (months.get(k) || 0) + 1);
  }
  const sorted = [...months].sort().reverse();
  const dates = rows.map((c) => c.date.slice(0, 10)).sort();
  const ranked = [...subset.files].sort((a, b) => b[1].length - a[1].length);
  return (
    <>
      <div className="deskRow">
        <button
          className="primary"
          disabled={end || samples.length >= 60}
          onClick={sample}
        >
          {samples.length ? "Sample next 10" : "Sample 10 commits"}
        </button>
        <button aria-pressed={enabled} onClick={() => enable(!enabled)}>
          Overlay {enabled ? "on" : "off"}
        </button>
      </div>
      <p>
        {samples.length} commits · {client.repo.sha?.slice(0, 9)} ·{" "}
        {end ? "End of history" : "Partial · up to 60"} ·{" "}
        {samples.filter((s) => s.partial).length} potentially truncated file
        lists
      </p>
      <p>
        One API read per sampled commit plus history pages. Paths reflect
        recorded touches, not ownership. Unlinked names stay separate per
        commit.
      </p>
      {samples.length > 0 && (
        <>
          <select
            aria-label="Contribution view"
            value={mode}
            onChange={(e) => change(e.target.value)}
          >
            {["Latest sampled", "Frequency", "Shared"].map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
          <select
            aria-label="Contributor filter"
            value={person}
            onChange={(e) => choose(e.target.value)}
          >
            <option value="">All sampled authors</option>
            {[
              ...new Set([...stats.people.keys(), ...(person ? [person] : [])]),
            ].map((id) => (
              <option key={id}>{id}</option>
            ))}
          </select>
          <p>
            {mapped.tint.size} city matches ·{" "}
            {districts([...mapped.tint.keys()]).join(", ") ||
              "No matching districts"}
          </p>
          {mode === "Frequency" ? (
            <p>
              <span style={{ color: "#77bff3" }}>1 touch</span> ·{" "}
              <span style={{ color: "#f4ce88" }}>2–3</span> ·{" "}
              <span style={{ color: "#ffad61" }}>4+</span>
            </p>
          ) : mode === "Shared" ? (
            <p style={{ color: "#b698ea" }}>
              Violet · multiple recorded identities
            </p>
          ) : (
            <p>
              Latest by committer timestamp · author colors repeat after eight
            </p>
          )}
          {[...stats.people]
            .filter(([id]) => id.toLowerCase().includes(find))
            .map(([id, commits]) => (
              <button
                className="authorChip"
                key={id}
                aria-pressed={id === person}
                onClick={() => choose(id === person ? "" : id)}
              >
                <i style={{ background: colors.get(id) }} />
                {id} · {commits.length}
              </button>
            ))}
          <h4>Activity · {rows.length} sampled</h4>
          {dates.length ? (
            <p>
              {dates[0]} — {dates.at(-1)}
            </p>
          ) : (
            <p>No sampled commits for this account.</p>
          )}
          {sorted.map(([month, n]) => (
            <div className="deskRow" key={month}>
              {month}
              <meter max={Math.max(...months.values())} value={n} />
              {n}
            </div>
          ))}
          <details>
            <summary>Frequent files · top 20</summary>
            {ranked.slice(0, 20).map(([path, commits]) => {
              const lot = city.lots.find((f) => f.path === path);
              return (
                <button
                  key={path}
                  className="cardRow"
                  disabled={!lot}
                  onClick={() => lot && focus(lot)}
                >
                  {commits.length} × {path}
                  {!lot && " · absent"}
                </button>
              );
            })}
          </details>
          <details>
            <summary>Frequent directories · top 20</summary>
            {[...subset.dirs]
              .sort((a, b) => b[1] - a[1])
              .slice(0, 20)
              .map(([d, n]) => (
                <p key={d}>
                  {n} × {d}
                </p>
              ))}
          </details>
        </>
      )}
      <h4>Repository contributors</h4>
      <p>
        GitHub account totals on the default branch may lag. Independent of the
        pinned sample.
      </p>
      <input
        aria-label="Find contributors"
        placeholder="Filter names on this page"
        value={query}
        onChange={(e) => search(e.target.value)}
      />
      <Pager page={page} more={profiles.length === 20} go={browse} />
      {!visible.length && <p>No matching linked profiles on this page.</p>}
      {visible.map((u) => (
        <div className="deskRow" key={u.login}>
          {!client.repo.authenticated &&
            /^https:\/\/avatars\.githubusercontent\.com\/u\/\d+/.test(
              u.avatar_url || "",
            ) && (
              <img
                src={u.avatar_url}
                loading="lazy"
                alt=""
                referrerPolicy="no-referrer"
              />
            )}
          <a
            target="_blank"
            rel="noreferrer"
            href={"https://github.com/" + encodeURIComponent(u.login)}
          >
            @{u.login} ↗
          </a>
          <button
            onClick={() => {
              choose("@" + u.login);
              if (!samples.length) sample();
            }}
          >
            {u.contributions ?? "?"} commits
          </button>
        </div>
      ))}
    </>
  );
}
