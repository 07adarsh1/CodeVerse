import { useEffect, useRef, useState } from "react";
import { X, GitPullRequest, Users } from "lucide-react";
import {
  Collaboration,
  directory,
  districts,
  status,
  type Pull,
  type Review,
  type Entry,
  type Scene,
} from "./collaboration";
import { restoreReview, set, switchDesk, useStore, focus } from "../state";
import { changes, evolve } from "../history/history";
import { comparison } from "../history/timeline";

import { ApiBudget } from "../github/ApiBudget";
import { inspectImpact } from "./impact";
import { People } from "./People";

import { Pager, type Run, type Tools } from "./ReviewControls";
export function CollabPanel({ desk }: { desk: "pulls" | "people" }) {
  const [client] = useState(() => new Collaboration(useStore.getState().repo));
  const [busy, loading] = useState(""),
    [error, fail] = useState("");
  const ctrl = useRef<AbortController>(null);
  const retry = useRef<() => void>(null);
  const [mini, collapse] = useState(false);
  useEffect(() => () => ctrl.current?.abort(), []);
  function cancel() {
    ctrl.current?.abort();
    retry.current = null;
    loading("");
    fail("");
  }
  const run: Run = async (label, fn) => {
    cancel();
    const c = new AbortController();
    ctrl.current = c;
    loading(label);
    try {
      await fn(c.signal);
    } catch (e) {
      if (!c.signal.aborted) {
        fail((e as Error).message);
        retry.current = () => run(label, fn);
      }
    } finally {
      if (!c.signal.aborted) loading("");
    }
  };
  return (
    <section
      className={"glass desk" + (mini ? " mini" : "")}
      aria-label={desk === "pulls" ? "Pull requests" : "Contributors"}
    >
      <div className="heading">
        {desk === "pulls" ? (
          <>
            <GitPullRequest />
            Pull requests
          </>
        ) : (
          <>
            <Users />
            Contributors
          </>
        )}
        <button onClick={() => collapse(!mini)}>
          {mini ? "Expand" : "Fold"}
        </button>
        <button title="Close workspace" onClick={() => switchDesk()}>
          <X />
        </button>
      </div>
      <div hidden={mini}>
        <ApiBudget />
        {busy && (
          <button role="status" onClick={cancel}>
            {busy} · Cancel
          </button>
        )}
        {error && (
          <p role="alert">
            {error} <button onClick={() => retry.current?.()}>Retry</button>
          </p>
        )}
        <fieldset disabled={!!busy} className="deskBody">
          {desk === "pulls" ? (
            <Pulls client={client} run={run} />
          ) : (
            <People client={client} run={run} />
          )}
        </fieldset>
      </div>
    </section>
  );
}

function Pulls({ client, run }: Tools) {
  const dim = useStore((s) => !!s.tint);
  const [items, update] = useState<Pull[]>([]),
    [page, number] = useState(1),
    [kind, filter] = useState("open"),
    [query, search] = useState("");
  const [pr, choose] = useState<Pull>(),
    [entries, files] = useState<Entry[]>([]),
    [reviews, review] = useState<Review[]>(),
    [reviewPage, turn] = useState(1);
  const [scene, display] = useState<Scene>(),
    [result, report] = useState<Awaited<ReturnType<typeof inspectImpact>>>();
  const [fileQuery, narrow] = useState(""),
    [cap, limit] = useState(80);

  function list(state: string, n: number) {
    run("Reading pull requests", async (s) => {
      const rows = await client.page<Pull>(
        "/pulls?state=" +
          (state === "merged" ? "closed" : state) +
          "&per_page=20&page=" +
          n,
        s,
      );
      s.throwIfAborted();
      update(rows);
      number(n);
      filter(state);
    });
  }
  useEffect(() => list("open", 1), []);
  function clear() {
    restoreReview();
    display(undefined);
    report(undefined);
    narrow("");
    limit(80);
  }
  function detail(n: number) {
    run("Reading #" + n, async (s) => {
      const p = await client.detail(n, s);
      s.throwIfAborted();
      clear();
      choose(p);
      review(undefined);
      files([]);
      const rows = await client.files(p, 1, s);
      s.throwIfAborted();
      files(rows);
    });
  }
  function reviewsAt(n: number) {
    run("Reading reviews", async (s) => {
      const rows = await client.page<Review>(
        "/pulls/" + pr!.number + "/reviews?per_page=20&page=" + n,
        s,
      );
      s.throwIfAborted();
      review(rows);
      turn(n);
    });
  }
  function view(direct: boolean) {
    run("Loading pinned trees", async (signal) => {
      const next = await client.scene(pr!, entries, direct, signal);
      signal.throwIfAborted();
      const state = useStore.getState();
      const original = state.original || { repo: state.repo, city: state.city };
      const baseCity = evolve(
        original.city,
        next.base,
        changes(original.repo.files, next.base.files),
      );
      const city = evolve(baseCity, next.target, next.delta);
      set({
        original,
        tint: undefined,
        repo: next.target,
        city,
        comparison: {
          ...comparison(city, next.base, next.delta),
          review: {
            number: pr!.number,
            title: pr!.title,
            verified: next.verified,
            direct: next.direct,
          },
        },
        selected: undefined,
        difference: undefined,
        transition: undefined,
        doorway: undefined,
      });
      display(next);
      report(undefined);
    });
  }
  const needle = query.trim().toLowerCase();
  const visible = items.filter(
    (p) =>
      ((kind !== "closed" && kind !== "merged") || status(p) === kind) &&
      [p.number, p.title, p.user?.login, ...(p.labels || []).map((l) => l.name)]
        .join(" ")
        .toLowerCase()
        .includes(needle),
  );
  if (!pr)
    return (
      <>
        <div className="deskRow">
          <select
            aria-label="PR status"
            value={kind}
            onChange={(e) => list(e.target.value, 1)}
          >
            {["open", "closed", "merged", "all"].map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
          <input
            aria-label="Find pull requests"
            placeholder="Title, author, label or #"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
        </div>
        <p>
          Filters apply to this page. Closed and merged share GitHub’s closed
          feed.
        </p>
        {/^#?[1-9]\d{0,9}$/.test(needle) && (
          <button onClick={() => detail(Number(needle.replace("#", "")))}>
            Open #{needle.replace("#", "")}
          </button>
        )}
        <Pager
          page={page}
          more={items.length === 20}
          go={(n) => list(kind, n)}
        />
        {!visible.length && <p>No matching pull requests on this page.</p>}
        {visible.map((p) => (
          <button
            key={p.number}
            className="cardRow"
            onClick={() => detail(p.number)}
          >
            <strong>
              #{p.number} {p.title}
            </strong>
            <small>
              {status(p)} · {p.user?.login || "Deleted account"} ·{" "}
              {p.updated_at?.slice(0, 10)}
            </small>
            {p.labels?.length > 0 && (
              <small>{p.labels.map((l) => l.name).join(" · ")}</small>
            )}
          </button>
        ))}
      </>
    );
  const paths = entries.flatMap((f) =>
    f.previous_filename ? [f.previous_filename, f.filename] : [f.filename],
  );
  const filtered = scene?.delta.filter((d) =>
    [d.before, d.after].some((f) =>
      f?.path.toLowerCase().includes(fileQuery.toLowerCase()),
    ),
  );
  return (
    <>
      <div className="deskRow">
        <button
          onClick={() => {
            clear();
            choose(undefined);
          }}
        >
          ← All requests
        </button>
        <a
          href={"https://github.com/" + client.repo.name + "/pull/" + pr.number}
          target="_blank"
          rel="noreferrer"
        >
          GitHub ↗
        </a>
      </div>
      <h3>
        #{pr.number} {pr.title}
      </h3>
      <p>
        {status(pr)} · {pr.user?.login || "Deleted account"}
        {pr.labels?.length
          ? " · " + pr.labels.map((l) => l.name).join(" · ")
          : ""}
      </p>
      <div className="deskRow">
        <b className="added">+{pr.additions ?? "?"}</b>
        <b className="removed">−{pr.deletions ?? "?"}</b>
        {pr.changed_files ?? "Unknown"} files · {pr.review_comments ?? "?"}{" "}
        review comments
      </div>
      <details>
        <summary>Description & dates</summary>
        <p>
          Created {pr.created_at} · Updated {pr.updated_at}{" "}
          {pr.closed_at && " · Closed " + pr.closed_at}{" "}
          {pr.merged_at && " · Merged " + pr.merged_at}
        </p>
        <p className="proseText">{pr.body || "No description"}</p>
      </details>
      <details>
        <summary>Reviews</summary>
        {!reviews ? (
          <button onClick={() => reviewsAt(1)}>Load reviews</button>
        ) : (
          <>
            <Pager
              page={reviewPage}
              more={reviews.length === 20}
              go={reviewsAt}
            />
            {!reviews.length && <p>No submitted reviews on this page.</p>}
            {reviews.map((r, i) => (
              <p key={i}>
                <b>
                  {r.user?.login || "Unknown reviewer"} · {r.state}
                </b>{" "}
                {r.submitted_at}
                <br />
                {r.body}
              </p>
            ))}
          </>
        )}
      </details>
      <p>
        {pr.head.repo?.full_name || "Unavailable fork"}:{pr.head.ref} →{" "}
        {client.repo.name}:{pr.base.ref}
      </p>
      <div className="deskRow">
        <button className="primary" onClick={() => view(false)}>
          PR city
        </button>
        <button onClick={() => view(true)}>Direct base diff</button>
        {scene && <button onClick={clear}>Exit city</button>}
      </div>
      <details open={!scene}>
        <summary>
          GitHub files · {entries.length}/{pr.changed_files ?? "?"}{" "}
          {entries.length !== pr.changed_files && "· partial"}
        </summary>
        <p>Districts · {districts(paths).join(", ") || "None loaded"}</p>
        <p>Directories · {[...new Set(paths.map(directory))].join(", ")}</p>
        {entries.slice(0, cap).map((f) => (
          <p key={f.filename}>
            {f.status} · {f.previous_filename && f.previous_filename + " → "}
            {f.filename} · +{f.additions ?? "?"} −{f.deletions ?? "?"}
          </p>
        ))}
        {entries.length > cap && (
          <button onClick={() => limit(cap + 80)}>Show more files</button>
        )}
        {entries.length % 100 === 0 &&
          entries.length < 3000 &&
          entries.length < (pr.changed_files ?? 3000) && (
            <button
              onClick={() =>
                run("Loading files", async (s) => {
                  const more = await client.files(
                    pr,
                    1 + entries.length / 100,
                    s,
                  );
                  s.throwIfAborted();
                  if (!more.length) throw Error("GitHub file list incomplete.");
                  files([...entries, ...more]);
                  clear();
                })
              }
            >
              Load file page
            </button>
          )}
      </details>
      {scene && (
        <>
          <h4>
            {scene.direct
              ? "Direct base → head · current branch tip, not PR files"
              : scene.verified
                ? "Merge base → head · PR files verified"
                : "Merge base → head · unverified snapshot diff"}
          </h4>
          <p>
            {scene.base.sha?.slice(0, 9)} → {scene.target.sha?.slice(0, 9)} ·{" "}
            {scene.delta.length} changes{" "}
            {client.repo.scope && " in " + client.repo.scope}
          </p>
          {!scene.direct && !scene.verified && (
            <p>
              Partial or mismatched GitHub list. Use GitHub files for the
              reported changes.
            </p>
          )}
          <p>
            <span className="added">Added</span> ·{" "}
            <span className="modified">Edited / moved</span> ·{" "}
            <span className="removed">Deleted</span>
          </p>
          <button
            aria-pressed={dim}
            onClick={() => {
              const changed = new Set(scene.delta.map((d) => d.after?.path));
              set({
                tint: dim
                  ? undefined
                  : new Map(
                      scene.target.files
                        .filter((f) => !changed.has(f.path))
                        .map((f) => [f.path, "#182737"]),
                    ),
              });
            }}
          >
            Dim unchanged buildings
          </button>
          <button
            className="aiShortcut"
            onClick={() =>
              set({
                assistant: {
                  draft:
                    "Review this pull request. Explain key changes, potential regressions and tests.",
                },
              })
            }
          >
            Ask AI to review
          </button>
          {!result ? (
            <button
              onClick={() =>
                run("Analyzing impact", async (signal) => {
                  const data = await inspectImpact(scene, signal);
                  signal.throwIfAborted();
                  report(data);
                  const current = useStore.getState().comparison;
                  if (current?.review && current.delta === scene.delta)
                    set({
                      comparison: {
                        ...current,
                        review: {
                          ...current.review,
                          impact: JSON.stringify({
                            coverage: data.coverage,
                            ...Object.fromEntries(
                              Object.entries(data.rows).map(([key, rows]) => [
                                key,
                                rows.slice(0, 2),
                              ]),
                            ),
                          }).slice(0, 1200),
                        },
                      },
                    });
                })
              }
            >
              Analyze impact · up to 40 files per side
            </button>
          ) : (
            <>
              <h4>Impact · static sample</h4>
              <p>
                Before {result.coverage[0]}
                <br />
                After {result.coverage[1]}
              </p>
              <p>
                Resolved paths and parsed declarations only. Moves can change
                path links. Possible effects and cycles are not bug findings.
              </p>
              {Object.entries(result.rows).map(([title, rows]) => (
                <details key={title}>
                  <summary>
                    {title} · {rows.length}
                  </summary>
                  {rows.slice(0, 100).map((r, i) => (
                    <p key={i}>{r}</p>
                  ))}
                  {rows.length > 100 && <p>First 100 shown</p>}
                </details>
              ))}
            </>
          )}
          <input
            aria-label="Filter reviewed paths"
            value={fileQuery}
            onChange={(e) => narrow(e.target.value)}
            placeholder="Filter city changes"
          />
          {filtered?.slice(0, cap).map((d) => (
            <button
              key={d.kind + (d.after || d.before)!.path}
              className={"cardRow " + d.kind}
              onClick={() => {
                const f = useStore
                  .getState()
                  .city.lots.find((l) => l.path === d.after?.path);
                if (f) focus(f);
                else set({ difference: d, selected: undefined });
              }}
            >
              {d.kind} · {d.before?.path || d.after?.path}
              {d.kind === "renamed" && " → " + d.after?.path}
            </button>
          ))}
          {(filtered?.length || 0) > cap && (
            <button onClick={() => limit(cap + 80)}>More paths</button>
          )}
        </>
      )}
    </>
  );
}
