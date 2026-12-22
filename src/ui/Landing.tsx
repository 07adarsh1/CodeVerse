import {Account} from "../github/Account";
import { useEffect, useRef, useState, lazy, Suspense } from "react";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  ChevronRight,
  CornerDownRight,
  FileCode2,
  Folder,
  Network,
  SlidersHorizontal,
  X,
  LoaderCircle,
} from "lucide-react";
import mark from "../mark.svg?inline";
import { Github } from "../github/GithubMark";
import { demo } from "../city/model";
import { drawPlan, landmark, type Study } from "./plan";
import { importRepo, session } from "../github/github";
import { load, focus, set, useStore } from "../state";
import "@fontsource-variable/source-serif-4/standard-italic.css";

const Advanced = lazy(() =>
  import("../App").then((m) => ({ default: m.Dialog })),
);
const studies = [
  {
    key: "files",
    title: "Files",
    word: "Buildings",
    label: landmark.path,
    icon: FileCode2,
    description: "A file’s size determines its height.",
    guide:
      "Select a building to read its source. Drag to orbit, then scroll or pinch to zoom. Use search to find a file by name.",
    action: "Inspect this file",
  },
  {
    key: "folders",
    title: "Folders",
    word: "Districts",
    label: "src/",
    icon: Folder,
    description: "Top-level folders group buildings.",
    guide:
      "Choose a district label to move the camera to its tallest building. Open Files to browse the full folder tree.",
    action: "Visit this district",
  },
  {
    key: "imports",
    title: "Imports",
    word: "Connections",
    label: "./index00",
    icon: Network,
    description: "Lines trace resolved dependencies.",
    guide:
      "Select a file and turn on Imports to see what it uses. Open Graph and index the repository to trace incoming links.",
    action: "Follow an import",
  },
] as const;
type Chapter = (typeof studies)[number];
function enter() {
  location.hash = "explore";
}
function openExample(key: Study) {
  if (useStore.getState().repo !== demo) load(demo);
  const site = useStore
    .getState()
    .city.lots.find((f) => f.path === landmark.path)!;
  set({ links: key === "imports", labels: true, assistant: undefined });
  focus(site, key !== "folders");
  enter();
}
function Plan({
  chapter,
  mini = false,
  disabled = false,
}: {
  chapter: Chapter;
  mini?: boolean;
  disabled?: boolean;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    drawPlan(ref.current!, chapter.key);
  }, [chapter]);
  return (
    <div className={"plan" + (mini ? " miniature" : "")}>
      <canvas
        ref={ref}
        width="1720"
        height="1360"
        role="img"
        aria-label={
          "Illustration of " +
          chapter.word.toLowerCase() +
          " in the atlas/horizon demo"
        }
      />
      {!mini && (
        <>
          <button
            className="planNote"
            disabled={disabled}
            aria-label={chapter.action + " in demo: " + chapter.label}
            onClick={() => openExample(chapter.key)}
            title={chapter.action + " in the demo"}
          >
            <chapter.icon />
            <span>{chapter.label}</span>
            <ArrowUpRight />
          </button>
          <span className="planCaption">
            Fig. 0{studies.indexOf(chapter) + 1} &nbsp; / &nbsp; Demo city
          </span>
          <svg className="bearing" viewBox="0 0 58 72" aria-hidden="true">
            <text x="40" y="10" fontSize="11">
              N
            </text>
            <g transform="translate(29 42) rotate(21)">
              <circle
                r="21"
                stroke="currentColor"
                strokeWidth=".7"
                fill="none"
              />
              <path
                d="M0 -27V27M-27 0H27"
                stroke="currentColor"
                strokeWidth=".6"
              />
              <path
                d="M0 -23L6 12L0 7L-6 12Z"
                fill="#fbfaf5"
                stroke="currentColor"
              />
              <path d="M0 -23L6 12L0 7Z" fill="currentColor" />
            </g>
          </svg>
        </>
      )}
    </div>
  );
}
function Guide({ close }: { close: () => void }) {
  const [index, step] = useState(0);
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  const chapter = studies[index];
  return (
    <dialog
      ref={ref}
      className="guide"
      onCancel={close}
      aria-label="City guide"
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div>
        <div className="guideTop">
          {index > 0 ? (
            <button title="Previous step" onClick={() => step(index - 1)}>
              <ArrowLeft />
              Back
            </button>
          ) : null}
          <span>City guide &nbsp; / &nbsp; 0{index + 1} of 03</span>
          <button onClick={close} title="Close guide">
            <X />
          </button>
        </div>
        <Plan chapter={chapter} mini />
        <div className="guideCopy" aria-live="polite">
          <h2>
            {chapter.title} become {chapter.word.toLowerCase()}
          </h2>
          <p>{chapter.guide}</p>
        </div>
        <div className="guideActions">
          <button onClick={() => openExample(chapter.key)}>
            {chapter.action} in demo <ArrowUpRight />
          </button>
          <button
            className="inkButton"
            onClick={() => (index === 2 ? close() : step(index + 1))}
          >
            {index === 2 ? "Done" : "Next"}
            <ArrowRight />
          </button>
        </div>
      </div>
    </dialog>
  );
}
export function Landing() {
  const [study, select] = useState<Chapter>(studies[0]);
  const [guide, showGuide] = useState(false);
  const [url, edit] = useState("");
  const [error, fail] = useState("");
  const [busy, wait] = useState(false);
  const controller = useRef<AbortController | null>(null);
  const panel = useStore((s) => s.panel);
  const repo = useStore((s) => s.repo);

  const input = useRef<HTMLInputElement>(null);
  useEffect(() => () => controller.current?.abort(), []);

  async function build() {
    const request = new AbortController();
    controller.current?.abort();
    controller.current = request;
    wait(true);
    fail("");
    try {
      const next = await importRepo(url, request.signal);
      if (!request.signal.aborted) {
        load(next);
        enter();
      }
    } catch (e) {
      if (!request.signal.aborted) fail((e as Error).message);
    } finally {
      if (controller.current === request) wait(false);
    }
  }
  function cancel() {
    controller.current?.abort();
    controller.current = null;
    wait(false);
  }
  return (
    <main className="landing">
      <div className="sheet">
        <div className="mast">
          <div className="signature">
            <img src={mark} alt="" width="36" />
            CodeVerse
          </div>
          <Account/>
          <button
            aria-label="How it works"
            className="guideLink"
            disabled={busy}
            onClick={() => showGuide(true)}
          >
            <BookOpen />
            <span>How it works</span>
            <small>Guide</small>
          </button>
          <button
            className="inkButton"
            onClick={() => {
              cancel();
              enter();
            }}
          >
            {repo === demo ? "Open demo" : "Resume city"}
            <ArrowUpRight />
          </button>
        </div>
        <section className="hero">
          <div className="introduction">
            <div className="eyebrow">
              <i />
              GitHub repository explorer
            </div>
            <h1>
              Your code,
              <br />
              as a <em>city.</em>
            </h1>
            <p>
              Turn a GitHub repository into a 3D city. Explore its files, trace
              dependencies, and travel through commit history.
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!busy) void build();
              }}
            >
              <Github />
              <input
                ref={input}
                type="text"
                required
                aria-label="GitHub repository URL"
                autoComplete="off"
                spellCheck={false}
                value={url}
                disabled={busy}
                placeholder="GitHub repository URL"
                onChange={(e) => {
                  edit(e.target.value);
                  fail("");
                }}
              />
              {busy ? (
                <button
                  key="cancel"
                  type="button"
                  className="build"
                  onClick={(event) => {
                    event.preventDefault();
                    cancel();
                  }}
                >
                  <LoaderCircle />
                  Cancel
                </button>
              ) : (
                <button className="build">
                  Build city
                  <ArrowRight />
                </button>
              )}
            </form>
            {busy && (
              <span className="sr-only" role="status">
                Reading the GitHub repository
              </span>
            )}
            {error && (
              <div className="landingError" role="alert">
                {error}
              </div>
            )}
            <div className="samples">
              {!session && (
                <>
                  <CornerDownRight />
                  Try
                  {["pmndrs/zustand", "expressjs/express"].map((name) => (
                    <button
                      key={name}
                      disabled={busy}
                      onClick={() => {
                        edit("https://github.com/" + name);
                        fail("");
                        input.current?.focus();
                      }}
                    >
                      {name}
                    </button>
                  ))}
                </>
              )}
              <button
                title="Revision and directory"
                disabled={busy}
                onClick={() => set({ panel: "import" })}
              >
                <SlidersHorizontal />
                Options
              </button>
            </div>
          </div>
          <Plan chapter={study} disabled={busy} />
        </section>
        <div
          className="legend"
          role="group"
          aria-label="Explore the illustrated city"
        >
          {studies.map((item, i) => (
            <button
              key={item.key}
              aria-pressed={item === study}
              onClick={() => select(item)}
            >
              <svg viewBox="0 0 68 64" aria-hidden="true">
                {i === 2 && (
                  <path
                    d="M12 33Q25 -12 54 30M12 33Q32 4 33 44"
                    stroke="var(--orange)"
                    strokeWidth="1.6"
                    strokeDasharray="3 2"
                    fill="none"
                  />
                )}
                {(i === 0
                  ? [[34, 56, 42, 17]]
                  : i === 1
                    ? [
                        [34, 35, 20, 11],
                        [20, 43, 29, 11],
                        [48, 43, 17, 11],
                        [34, 51, 23, 11],
                      ]
                    : [
                        [13, 43, 13, 9],
                        [53, 42, 15, 9],
                        [33, 55, 13, 9],
                      ]
                ).map(([x, y, h, w], j) => (
                  <g
                    key={j}
                    transform={"translate(" + x + " " + y + ")"}
                    stroke="currentColor"
                    strokeWidth="1.15"
                    strokeLinejoin="round"
                  >
                    <path
                      d={`M0 0l${-w} ${-w / 2}v${-h}l${w} ${-w / 2}l${w} ${w / 2}v${h}z`}
                      fill="#fffdf6"
                    />
                    <path
                      d={`M0 0v${-h}l${w} ${-w / 2}v${h}z`}
                      fill={
                        j === 0 || (i === 1 && j === 3)
                          ? "var(--orange)"
                          : "#c6c6bb"
                      }
                    />
                    <path d={`M0 ${-h}l${-w} ${-w / 2}`} />
                    {i === 0 &&
                      [1, 2, 3, 4].map((k) => (
                        <path key={k} d={`M-14 ${-k * 8 - 6}l11 5.5`} />
                      ))}
                  </g>
                ))}
              </svg>
              <span>
                <b>
                  {item.title}
                  <ArrowRight />
                  {item.word}
                </b>
                <span>{item.description}</span>
              </span>
              <ChevronRight />
            </button>
          ))}
        </div>
      </div>
      {guide && <Guide close={() => showGuide(false)} />}
      {panel === "import" && (
        <Suspense
          fallback={
            <div className="starting" role="status">
              Opening import…
            </div>
          }
        >
          <Advanced panel="import" initialUrl={url} onImported={enter} />
        </Suspense>
      )}
    </main>
  );
}
