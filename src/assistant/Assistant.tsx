import { useEffect, useRef, useState } from "react";
import {
  MessageSquareText,
  X,
  ChevronDown,
  Copy,
  RotateCcw,
  Send,
  Square,
  Trash2,
} from "lucide-react";
import { useStore, set, focus } from "../state";
import { useIndex, jump } from "../analysis/indexer";
import { endpoint, hosted, request, session } from "../github/github";
import {
  retrieve,
  normalizeCitations,
  mentioned,
  neighbors,
  type Ref,
} from "./assistant-context";
import { Answer } from "./AssistantAnswer";
import "../styles/assistant.css";

type Status = {
  remaining: number;
  model: string;
  restricted: boolean;
  allowPrivate: boolean;
  refresh: string[];
};
type Turn = { q: string; a: string; refs: Ref[]; complete: boolean };
type Packet = {
  refs?: Ref[];
  text?: string;
  done?: boolean;
  remaining?: number;
  error?: string;
};

async function post(path: string, body: object, signal: AbortSignal) {
  return fetch(hosted ? endpoint(path) : "/ai/" + path, {
    method: "POST",
    credentials: hosted ? "same-origin" : "omit",
    cache: "no-store",
    redirect: "error",
    headers: { "Content-Type": "application/json", "X-CodeVerse": session! },
    signal,
    body: JSON.stringify(body),
  });
}
async function stream(response: Response, receive: (p: Packet) => void) {
  const reader = response
    .body!.pipeThrough(new TextDecoderStream())
    .getReader();
  let buffer = "";
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += value;
      const lines = buffer.split("\n");
      buffer = lines.pop()!;
      for (const line of lines) {
        const p: Packet = JSON.parse(line);
        if (p.error) throw Error(p.error);
        receive(p);
        if (p.done) return;
      }
    }
    throw Error("Stream interrupted. Regenerate to retry.");
  } finally {
    await reader.cancel().catch(() => {});
  }
}

export default function Assistant() {
  const repo = useStore((s) => s.repo),
    comparison = useStore((s) => s.comparison),
    selected = useStore((s) => s.selected),
    prompt = useStore((s) => s.assistant);
  const base = comparison?.base,
    review = comparison?.review;
  const snapshots = [repo, ...(base ? [base] : [])].map(({ name, sha }) => ({
    name,
    sha,
  }));
  const [status, configure] = useState<Status>(),
    [error, fail] = useState(""),
    [retryAt, wait] = useState(0);
  const [consent, permit] = useState(false),
    [busy, loading] = useState(""),
    [mini, fold] = useState(false);
  const [draft, edit] = useState(""),
    [turns, save] = useState<Turn[]>([]),
    [copied, copy] = useState(false);
  const active = useRef<AbortController>(null),
    log = useRef<HTMLDivElement>(null);
  const [tour, guide] = useState<string[]>([]);
  const blocked = hosted && (repo.private || base?.private);
  const available = !!(repo.sha && session && repo.authenticated && !blocked);
  const current = () =>
    useStore.getState().repo === repo &&
    useStore.getState().comparison?.base === base;
  const clearMarks = () => set({ aiTint: undefined });
  async function check(signal: AbortSignal): Promise<Status> {
    for (let i = 0; i < 2; i++) {
      const res = await post("status", { snapshots }, signal);
      const data = await res.json();
      if (!res.ok) throw Error(data.error || "Session unavailable.");
      if (!data.refresh.length) {
        signal.throwIfAborted();
        configure(data);
        return data;
      }
      for (const name of new Set<string>(data.refresh))
        await request(name, "", signal, false, true);
    }
    throw Error("Repository access unavailable.");
  }
  useEffect(() => {
    if (!available) return;
    const ctrl = new AbortController();
    active.current = ctrl;
    check(AbortSignal.any([ctrl.signal, AbortSignal.timeout(35000)])).catch(
      (e) => {
        if (!ctrl.signal.aborted) fail(e.message);
      },
    );
    return () => {
      active.current?.abort();
      clearMarks();
    };
  }, []);
  useEffect(() => {
    if (prompt) {
      fold(false);
      if (prompt.draft) edit(prompt.draft);
    }
  }, [prompt]);
  useEffect(() => {
    if (!retryAt) return;
    const timer = setTimeout(
      () => {
        wait(0);
        fail("");
      },
      Math.max(0, retryAt - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [retryAt]);
  useEffect(() => {
    const div = log.current;
    if (div) div.scrollTop = div.scrollHeight;
  }, [turns, mini, busy]);
  useEffect(() => {
    if (!tour.length || !current()) return;
    const file = useStore.getState().city.lots.find((f) => f.path === tour[0]);
    if (file) focus(file, false);
    const id = setTimeout(() => guide(tour.slice(1)), 3200);
    return () => clearTimeout(id);
  }, [tour]);
  function stop() {
    active.current?.abort();
    loading("");
    guide([]);
  }
  function open(ref: Ref, line: number) {
    if (!current()) return;
    guide([]);
    if (ref.side === 0) {
      if (!repo.files.some((f) => f.path === ref.path)) return;
      jump(ref.path, line || 1);
      set({ difference: undefined });
    } else {
      const diff = comparison?.delta.find((d) => d.before?.path === ref.path);
      if (!diff) return;
      set({ difference: diff, selected: undefined });
    }
    fold(true);
  }
  function mark(paths: string[]) {
    if (!current()) return;
    const files = new Set(repo.files.map((f) => f.path));
    const hits = paths.filter((path) => files.has(path)).slice(0, 100);
    set({ aiTint: new Map(hits.map((p) => [p, "#94c6f5"])) });
    if (!hits.length)
      fail(
        "No resolved neighbors in this index. Index the repository to expand coverage.",
      );
  }
  const locked =
    !status ||
    !!busy ||
    !!retryAt ||
    (status.restricted && (!status.allowPrivate || !consent));
  async function ask(question: string, again = false) {
    const q = question.trim();
    if (!q || locked || !current()) return;
    const ctrl = new AbortController();
    active.current = ctrl;
    const signal = AbortSignal.any([ctrl.signal, AbortSignal.timeout(75000)]);
    const prior = (again ? turns.slice(0, -1) : turns).slice(-7);
    const turn: Turn = { q, a: "", refs: [], complete: false };
    const render = () => {
      if (!ctrl.signal.aborted && current()) save([...prior, { ...turn }]);
    };
    guide([]);
    copy(false);
    edit("");
    fail("");
    loading("Finding evidence");
    render();
    permit(false);
    let timer = 0;
    try {
      const access = await check(signal);
      if (access.restricted && (!consent || !access.allowPrivate))
        throw Error("Confirm private sharing for this request.");
      if (!access.remaining)
        throw Error(
          "Daily AI request budget exhausted. Retry after midnight UTC.",
        );
      const data = await retrieve(
        repo,
        comparison,
        selected?.path,
        q,
        useIndex.getState().index,
        signal,
      );
      signal.throwIfAborted();
      if (!current()) return;
      loading("Contacting Groq");
      const history = prior
        .filter((t) => t.complete)
        .slice(-3)
        .map((t) => ({
          q: t.q.slice(0, 400),
          a: normalizeCitations(t.a)
            .replace(/\[S\d+(?::L\d+(?:[-\u2010-\u2014]L?\d+)?)?\]/g, "")
            .slice(0, 650),
        }));
      const res = await post(
        "chat",
        { snapshots, question: q, history, consent, ...data },
        signal,
      );
      if (!res.ok) {
        const info = await res.json();
        if (Number.isInteger(info.remaining))
          configure({ ...access, remaining: info.remaining });
        if (info.retry) wait(Date.now() + info.retry * 1000);
        throw Error(info.error || "Assistant request failed.");
      }
      loading("Generating");
      await stream(res, (p) => {
        if (signal.aborted || !current()) return;
        if (p.refs) {
          turn.refs = p.refs;
          configure({ ...access, remaining: p.remaining! });
        }
        if (p.text) turn.a += p.text;
        if (p.done) turn.complete = true;
        if (!timer)
          timer = window.setTimeout(() => {
            timer = 0;
            render();
          }, 80);
      });
    } catch (e) {
      if (!ctrl.signal.aborted)
        fail(signal.aborted ? "Assistant timed out." : (e as Error).message);
    } finally {
      clearTimeout(timer);
      if (!ctrl.signal.aborted) {
        render();
        loading("");
      }
    }
  }
  const latest = turns.at(-1);
  const cited = latest ? mentioned(latest.a, latest.refs) : [];
  const paths = cited.length
    ? cited
    : latest?.refs.filter((r) => !r.side).map((r) => r.path) || [];
  const related = () =>
    mark([
      ...new Set(
        paths.flatMap((p) => neighbors(useIndex.getState().index.network(), p)),
      ),
    ]);
  const suggestions = [
    ...(selected
      ? ["Explain " + selected.path + " and its dependencies."]
      : []),
    ...(review
      ? [
          "Write a PR review summary. Separate verified changes, potential regressions and tests.",
        ]
      : base
        ? [
            "Compare these revisions. Explain the architectural changes and risks.",
          ]
        : []),
    "Give me a guided architecture tour with cited stops.",
    "Where should a new contributor start?",
    "Trace dependencies and flag potential bugs worth reviewing.",
  ];
  return (
    <aside
      className={"glass aiPanel" + (mini ? " folded" : "")}
      aria-label="CodeVerse assistant"
    >
      <div className="aiHead">
        <MessageSquareText />
        <strong>CodeVerse AI</strong>
        <button
          title={mini ? "Expand assistant" : "Collapse assistant"}
          onClick={() => fold(!mini)}
        >
          <ChevronDown />
        </button>
        <button
          title="Close assistant"
          onClick={() => {
            stop();
            set({ assistant: undefined, aiTint: undefined });
          }}
        >
          <X />
        </button>
      </div>
      {!mini && (
        <>
          <div className="aiScope">
            {repo.name} · {repo.sha?.slice(0, 9) || "Demo"}
            {selected && <div>{selected.path}</div>}
            {base && (
              <div>
                Base · {base.name}@{base.sha?.slice(0, 9)}
              </div>
            )}
            {review && (
              <div>
                PR #{review.number} ·{" "}
                {review.direct
                  ? "Direct comparison"
                  : review.verified
                    ? "Files verified"
                    : "Unverified snapshot"}
              </div>
            )}
            {status && (
              <small>
                {status.model} · {status.remaining} daily requests left
              </small>
            )}
          </div>
          {!available ? (
            <p>
              {hosted
                ? blocked
                  ? "AI is disabled for private repositories."
                  : session
                    ? "Import a public GitHub repository to use AI."
                    : "Sign in with GitHub and import a public repository to use AI."
                : "AI is off here. Start the trusted local server with AI enabled, open its session link and import an approved repository."}
            </p>
          ) : !status && !error ? (
            <p>Checking access…</p>
          ) : null}
          {status && (
            <>
              <div className="aiLog" ref={log}>
                {!turns.length && (
                  <>
                    <h3>Explore this snapshot</h3>
                    <p>
                      Ask about architecture, files or changes. Only selected
                      excerpts, context and recent chat go to Groq.
                    </p>
                    {suggestions.map((s) => (
                      <button
                        key={s}
                        className="aiPrompt"
                        onClick={() => edit(s)}
                      >
                        {s}
                      </button>
                    ))}
                  </>
                )}
                {turns.map((t, i) => (
                  <article key={i}>
                    <div className="aiQuestion">{t.q}</div>
                    {t.a && (
                      <small>AI interpretation · verify against source</small>
                    )}
                    {t.complete ? (
                      <Answer text={t.a} refs={t.refs} open={open} />
                    ) : (
                      <div className="aiPartial">{t.a}</div>
                    )}
                    {!!t.refs.length && (
                      <details>
                        <summary>Retrieved evidence · {t.refs.length}</summary>
                        {t.refs.map((r) => (
                          <button
                            key={r.id}
                            className="aiRef"
                            title={r.path}
                            onClick={() => open(r, r.start)}
                          >
                            {r.id} · {r.side ? "Base · " : ""}
                            {r.path}
                            {r.start
                              ? " L" + r.start + "–" + r.end
                              : " · path only"}
                          </button>
                        ))}
                      </details>
                    )}
                    {!t.complete && (!busy || i !== turns.length - 1) && (
                      <small>Incomplete response</small>
                    )}
                  </article>
                ))}
                {busy && <p role="status">{busy}…</p>}
              </div>
              {!busy && latest && (
                <div className="aiActions">
                  <button
                    title="Regenerate"
                    disabled={locked}
                    onClick={() => ask(latest.q, true)}
                  >
                    <RotateCcw />
                  </button>
                  <button
                    title="Copy response"
                    disabled={!latest.a}
                    onClick={() =>
                      navigator.clipboard
                        .writeText(latest.a)
                        .then(() => copy(true))
                        .catch(() => fail("Copy unavailable."))
                    }
                  >
                    {copied ? "Copied" : <Copy />}
                  </button>
                  {paths.length > 0 && (
                    <>
                      <button onClick={() => mark(paths)}>
                        {cited.length ? "Highlight" : "Show sources"}
                      </button>
                      <button onClick={related}>Linked</button>
                      <button
                        onClick={() => {
                          if (tour.length) guide([]);
                          else {
                            mark(paths);
                            guide(paths);
                          }
                        }}
                      >
                        {tour.length ? "End tour" : "Tour"}
                      </button>
                    </>
                  )}
                  <button
                    title="Clear AI highlights"
                    onClick={() => {
                      guide([]);
                      clearMarks();
                    }}
                  >
                    Clear marks
                  </button>
                  <button
                    title="Clear conversation"
                    onClick={() => {
                      stop();
                      save([]);
                      clearMarks();
                      edit("");
                      fail("");
                      permit(false);
                    }}
                  >
                    <Trash2 />
                  </button>
                </div>
              )}
              {status.restricted &&
                (status.allowPrivate ? (
                  <label>
                    <input
                      type="checkbox"
                      checked={consent}
                      onChange={(e) => permit(e.target.checked)}
                    />{" "}
                    Send private excerpts, context and recent chat to Groq for
                    this request
                  </label>
                ) : (
                  <p>Private sharing is disabled on this server.</p>
                ))}
            </>
          )}
          {error && (
            <div role="alert">
              {error}{" "}
              {retryAt > 0 &&
                "Retry after " + new Date(retryAt).toLocaleTimeString()}
            </div>
          )}
          {status && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void ask(draft);
              }}
            >
              <textarea
                aria-label="Ask CodeVerse"
                rows={2}
                maxLength={2400}
                placeholder="Ask about this snapshot…"
                value={draft}
                onChange={(e) => edit(e.target.value)}
                onKeyDown={(e) => {
                  e.stopPropagation();
                  if (
                    e.key === "Enter" &&
                    !e.shiftKey &&
                    !e.nativeEvent.isComposing
                  ) {
                    e.preventDefault();
                    void ask(draft);
                  }
                }}
              />
              {busy ? (
                <button type="button" onClick={stop} title="Stop generation">
                  <Square />
                </button>
              ) : (
                <button
                  className="primary"
                  disabled={locked || !draft.trim()}
                  title="Send question"
                >
                  <Send />
                </button>
              )}
            </form>
          )}
        </>
      )}
    </aside>
  );
}
