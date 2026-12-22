import { useEffect, useState, useRef } from "react";
import { X } from "lucide-react";
import { language, type Repo } from "../city/model";
import { readSource } from "../github/github";
import { set } from "../state";
import type { Change } from "./history";

export function HistoryDiff({
  base,
  target,
  change,
}: {
  base: Repo;
  target: Repo;
  change: Change;
}) {
  const [result, update] = useState<{ html: string; type: string }[]>(),
    [error, fail] = useState("");
  const [split, side] = useState(false);
  const viewport = useRef<HTMLPreElement>(null);
  useEffect(() => {
    const box = viewport.current;
    const change = box?.querySelector(".plus,.minus");
    if (box && change)
      box.scrollTop +=
        change.getBoundingClientRect().top -
        box.getBoundingClientRect().top -
        85;
  }, [result, split]);
  const { before, after } = change;
  useEffect(() => {
    const ctrl = new AbortController();
    const signal = ctrl.signal;
    async function load() {
      const [left, right, { diffLines }, { default: hl }] = await Promise.all([
        before ? readSource(base, before, signal) : "",
        after ? readSource(target, after, signal) : "",
        import("diff"),
        import("highlight.js/lib/common"),
      ]);
      signal.throwIfAborted();
      if (left === right) {
        update([]);
        return;
      }
      const diff = diffLines(left, right, {
        timeout: 120,
        maxEditLength: 3000,
      });
      if (!diff || diff.length > 1200)
        throw Error("Diff exceeds the interactive limit.");
      const lang = language((after || before)!.path)[2];
      const syntax =
        hl.getLanguage(lang) && left.length + right.length < 100000
          ? lang
          : "plaintext";
      update(
        diff.map((d) => ({
          type: d.added ? "plus" : d.removed ? "minus" : "same",
          html: hl.highlight(d.value, { language: syntax }).value,
        })),
      );
    }
    load().catch((e) => {
      if (!signal.aborted) fail(e.message);
    });
    return () => ctrl.abort();
  }, [base, target, before, after]);
  return (
    <aside className={"glass inspector diff" + (split ? " split" : "")}>
      <div className="heading">
        File comparison
        <button aria-pressed={split} onClick={() => side(!split)}>
          {split ? "Unified" : "Side by side"}
        </button>
        <button
          title="Close comparison file"
          onClick={() => set({ difference: undefined })}
        >
          <X />
        </button>
      </div>
      <p>
        {change.kind} {change.evidence && "(" + change.evidence + ")"} ·{" "}
        {before?.path || after?.path}
        {change.kind === "renamed" && " → " + after?.path}
      </p>
      <div>
        <span className="removed">
          {base.name}@{base.sha?.slice(0, 10)}
        </span>{" "}
        →{" "}
        <span className="added">
          {target.name}@{target.sha?.slice(0, 10)}
        </span>
      </div>
      {error ? (
        <p role="alert">{error}</p>
      ) : !result ? (
        <p>Reading pinned revisions…</p>
      ) : result.length === 0 ? (
        <p>No text changes</p>
      ) : (
        <pre ref={viewport}>
          {result.map((d, i) => {
            const code = (block: typeof d) => (
              <code
                className={block.type}
                dangerouslySetInnerHTML={{ __html: block.html }}
              />
            );
            if (!split)
              return (
                <code
                  key={i}
                  className={d.type}
                  dangerouslySetInnerHTML={{ __html: d.html }}
                />
              );
            if (d.type === "plus" && result[i - 1]?.type === "minus")
              return null;
            const next = result[i + 1];
            return (
              <span className="diffPair" key={i}>
                <span>{d.type !== "plus" && code(d)}</span>
                <span>
                  {d.type !== "minus"
                    ? code(d)
                    : next?.type === "plus" && code(next)}
                </span>
              </span>
            );
          })}
        </pre>
      )}
    </aside>
  );
}
