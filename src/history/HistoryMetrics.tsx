import type { Commit, HistoryClient } from "./history";
import { bytes } from "../ui/Overview";

function rank(names: string[]) {
  const counts = new Map<string, number>();
  for (const n of names) counts.set(n, (counts.get(n) || 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1]).slice(0, 6);
}
export function HistoryMetrics({
  list,
  client,
  activity,
  select,
}: {
  list: Commit[];
  client: HistoryClient;
  activity: Map<string, string[]>;
  select: (c: Commit) => void;
}) {
  const samples = list
    .flatMap((c) => {
      const row = client.samples.get(c.sha);
      return row ? [{ c, ...row }] : [];
    })
    .reverse();
  const peak = Math.max(1, ...samples.map((s) => s.size)),
    maxFiles = Math.max(1, ...samples.map((s) => s.count));
  const covered = list.filter((c) => activity.has(c.sha));
  const files = covered.flatMap((c) => activity.get(c.sha)!);
  const dirs = covered.flatMap((c) => [
    ...new Set(
      activity
        .get(c.sha)!
        .map((p) => (p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : "/")),
    ),
  ]);
  const authors = rank(list.map((c) => c.author));
  const dates = rank(list.map((c) => c.date.slice(0, 10)));
  return (
    <>
      <p>
        Sampled {samples.length} of {list.length} loaded commits ·{" "}
        {client.origin.scope || "whole tree"} · oldest loaded first. Each row
        opens its snapshot.
      </p>
      {samples.map((s) => (
        <button className="entry" key={s.c.sha} onClick={() => select(s.c)}>
          {s.c.date.slice(0, 10)} · {s.c.sha.slice(0, 8)} · {s.count} files ·{" "}
          {bytes(s.size)}
          <span
            className="trend"
            style={{ width: (100 * s.count) / maxFiles + "%" }}
          />
          <span
            className="trend size"
            style={{ width: (100 * s.size) / peak + "%" }}
          />
          <small>
            {[...s.langs]
              .sort((a, b) => b[1] - a[1])
              .map(([name, n]) => name + " " + bytes(n))
              .join(" · ") || "Empty tree"}
          </small>
        </button>
      ))}
      <p>
        Blue shows file count. Sand shows total bytes. Both scale to their own
        peak. Language bytes use extensions.
      </p>
      <strong>Whole repository · {list.length} loaded commits</strong>
      {[
        "Author names",
        "Busiest days (UTC)",
        "Changed files",
        "Changed directories",
      ].map((name, i) => (
        <div key={name}>
          {i === 2 && (
            <strong>
              First-parent changes · {covered.length} sampled commits · scoped
              paths
            </strong>
          )}
          <p>{name} · top six by commit count</p>
          {(i === 0
            ? authors
            : i === 1
              ? dates
              : rank(i === 2 ? files : dirs)
          ).map(([label, n]) => (
            <div key={label} className="timeRow metric">
              <span>{label}</span>
              <b>{n}</b>
            </div>
          ))}
        </div>
      ))}
    </>
  );
}
