import { Account } from "./github/Account";
import { CityLoader } from "./ui/CityLoader";
import mark from "./mark.svg?inline";
import { HistoryDiff } from "./history/HistoryDiff";
import { CollabPanel } from "./collaboration/CollabPanel";
import { switchDesk } from "./state";
import {
  GitPullRequest,
  Users,
  MessageSquareText,
  Building2,
  Map,
  Share2,
} from "lucide-react";
import { ApiBudget } from "./github/ApiBudget";
import { explore, movement } from "./state";
import { useEffect, useMemo, useRef, useState, lazy, Suspense } from "react";
import {
  Orbit,
  Menu,
  Footprints,
  ChevronDown,
  Search,
  Plus,
  Settings2,
  CircleHelp,
  MousePointer2,
  Navigation,
  Tags,
  Network,
  FolderTree,
  X,
  Folder,
  ChartColumn,
  History,
  Check,
  Star,
  GitFork,
} from "lucide-react";
import { demo, type Lot } from "./city/model";
import { useStore, set, focus, load, type Panel } from "./state";
import { importRepo, revisions, session, hosted } from "./github/github";
import { memo } from "react";
import { Tree, Intelligence } from "./analysis/Intelligence";
import { useIndex } from "./analysis/indexer";
const empty: Lot[] = [];
const Assistant = lazy(() => import("./assistant/Assistant"));
function AssistantSlot() {
  const open = useStore((s) => !!s.assistant);
  const scope = useStore((s) =>
    JSON.stringify([
      s.sessionId,
      s.repo.name,
      s.repo.sha,
      s.comparison?.base.name,
      s.comparison?.base.sha,
      s.comparison?.review?.number,
      s.comparison?.review?.direct,
    ]),
  );
  return open ? (
    <Suspense fallback={null}>
      <Assistant key={scope} />
    </Suspense>
  ) : null;
}
const World = memo(lazy(() => import("./city/World")));
import {
  Overview as OverviewPanel,
  MapView as MiniMap,
  Clock,
  useTimeProgression,
} from "./ui/Overview";
const Overview = memo(OverviewPanel);
const MapView = memo(MiniMap);
import { useShallow } from "zustand/react/shallow";
import { TimeMachine, closeHistory } from "./history/TimeMachine";
import { Inspector, useSource } from "./analysis/Inspector";

import { Github } from "./github/GithubMark";
const show = (panel: Panel) => set({ panel });
function Preferences() {
  const settings = useStore(
    useShallow(
      ({
        traffic,
        pedestrians,
        speed,
        sensitivity,
        boats,
        greenery,
        shadows,
        reflection,
      }) => ({
        traffic,
        pedestrians,
        speed,
        sensitivity,
        boats,
        greenery,
        shadows,
        reflection,
      }),
    ),
  );
  return (
    <div className="prefs">
      {(
        [
          ["traffic", "Traffic density"],
          ["pedestrians", "Pedestrian density"],
          ["speed", "Movement speed"],
          ["sensitivity", "Look sensitivity"],
        ] as const
      ).map(([k, title]) => (
        <label key={k}>
          {title}
          <output>{Math.round(settings[k] * 100)}%</output>
          <input
            type="range"
            min={k === "speed" || k === "sensitivity" ? 0.25 : 0}
            max={k === "speed" || k === "sensitivity" ? 2 : 1.5}
            step={0.05}
            value={settings[k]}
            onChange={(e) => set({ [k]: Number(e.target.value) })}
          />
        </label>
      ))}
      <div className="choices">
        {(
          [
            ["boats", "Boats"],
            ["greenery", "Foliage"],
            ["shadows", "Shadows"],
            ["reflection", "Water reflections"],
          ] as const
        ).map(([k, title]) => (
          <button
            key={k}
            aria-pressed={settings[k]}
            onClick={() => set({ [k]: !settings[k] })}
          >
            {title}
          </button>
        ))}
      </div>
    </div>
  );
}
export function Dialog({
  panel,
  initialUrl = "",
  onImported,
}: {
  panel: NonNullable<Panel>;
  initialUrl?: string;
  onImported?: () => void;
}) {
  const city = useStore((s) => s.city),
    repo = useStore((s) => s.repo),
    quality = useStore((s) => s.quality),
    rain = useStore((s) => s.rain);
  const [query, change] = useState(initialUrl),
    [error, fail] = useState(""),
    [loading, busy] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const controller = useRef(new AbortController());
  useEffect(() => {
    dialog.current?.showModal();
    const c = controller.current;
    return () => c.abort();
  }, []);
  const [ref, revision] = useState(""),
    [scope, limit] = useState(""),
    [kind, choose] = useState("branches"),
    [page, pageTo] = useState(1),
    [items, list] = useState<string[]>([]);
  const [advanced, expand] = useState(false);
  async function browse(n: number) {
    busy(true);
    fail("");
    try {
      list(
        await revisions(query, kind, n, controller.current.signal, !!session),
      );
      pageTo(n);
    } catch (e) {
      fail((e as Error).message);
    } finally {
      busy(false);
    }
  }
  return (
    <dialog
      ref={dialog}
      className="glass"
      onCancel={() => show(null)}
      onClick={(e) => {
        if (e.target === dialog.current) show(null);
      }}
    >
      <div className="content">
        <div className="heading">
          {
            {
              files: "Search files",
              graph: "Dependency explorer",
              analytics: "Repository analytics",
              districts: "Districts",
              import: "Import repository",
              settings: "Graphics settings",
              help: "Explore CodeVerse",
            }[panel]
          }
          <button title="Close" onClick={() => show(null)}>
            <X />
          </button>
        </div>
        {panel === "import" && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              busy(true);
              fail("");
              try {
                const r = await importRepo(
                  query,
                  controller.current.signal,
                  ref || "HEAD",
                  scope,
                  !!session,
                );
                if (!controller.current.signal.aborted) {
                  load(r);
                  onImported?.();
                }
              } catch (e) {
                fail((e as Error).message);
              } finally {
                busy(false);
              }
            }}
          >
            <label>
              {session
                ? hosted
                  ? "GitHub repository URL"
                  : "Local authenticated session"
                : "Public GitHub repository URL"}
              <input
                autoFocus
                required
                value={query}
                disabled={loading}
                onChange={(e) => {
                  change(e.target.value);
                  list([]);
                  revision("");
                }}
                placeholder="https://github.com/owner/project"
              />
            </label>
            <ApiBudget />
            <p>
              The city opens on the default branch and can show up to 6,000
              files.{" "}
              {session
                ? hosted
                  ? "Private access requires installing the GitHub App for this repository."
                  : "Public or private repositories on the server allowlist."
                : hosted
                  ? "Sign in for authenticated access."
                  : "Private access requires the local server."}
            </p>
            <button
              type="button"
              aria-expanded={advanced}
              onClick={() => expand(!advanced)}
            >
              Revision and directory <ChevronDown />
            </button>
            {advanced && (
              <fieldset disabled={loading}>
                <label>
                  Branch, tag or commit SHA
                  <input
                    placeholder="HEAD"
                    value={ref}
                    onChange={(e) => revision(e.target.value)}
                  />
                </label>
                <div className="filters">
                  <select
                    aria-label="Revision type"
                    value={kind}
                    onChange={(e) => {
                      choose(e.target.value);
                      list([]);
                    }}
                  >
                    {["branches", "tags", "commits"].map((k) => (
                      <option key={k}>{k}</option>
                    ))}
                  </select>
                  <button type="button" onClick={() => browse(1)}>
                    Browse
                  </button>
                </div>
                {items.length > 0 && (
                  <select
                    aria-label="Revision"
                    value={ref}
                    onChange={(e) => revision(e.target.value)}
                  >
                    <option value="">Choose revision</option>
                    {items.map((i) => (
                      <option key={i}>{i}</option>
                    ))}
                  </select>
                )}
                <div className="filters">
                  <button
                    type="button"
                    disabled={page === 1}
                    onClick={() => browse(page - 1)}
                  >
                    Previous
                  </button>
                  {page}
                  <button
                    type="button"
                    disabled={items.length < 50}
                    onClick={() => browse(page + 1)}
                  >
                    Next
                  </button>
                </div>
                <label>
                  Directory
                  <input
                    placeholder="Entire repository"
                    value={scope}
                    onChange={(e) => limit(e.target.value)}
                  />
                </label>
              </fieldset>
            )}
            <p>
              {ref} {scope}
            </p>
            {error && <p role="alert">{error}</p>}
            <button className="primary" disabled={loading}>
              {loading ? "Reading GitHub tree…" : "Build city"}
            </button>
            {repo !== demo && (
              <button
                type="button"
                onClick={() => {
                  load(demo);
                  onImported?.();
                }}
              >
                Open demo city
              </button>
            )}
          </form>
        )}
        {["files", "analytics", "graph"].includes(panel) && (
          <Intelligence mode={panel} />
        )}
        {panel === "districts" && (
          <>
            <p>
              {repo.name}{" "}
              {repo.sha && (
                <>
                  <Star />
                  {repo.stars} <GitFork />
                  {repo.forks}
                </>
              )}
            </p>
            {repo.sha && (
              <p>
                {repo.private ? "Private" : "Public"} · {repo.ref} · {repo.sha}{" "}
                · {repo.scope || "/"}
                <br />
                {repo.description}
                <br />
                {repo.date} {repo.message?.split("\n")[0]}
              </p>
            )}
            <div className="results">
              {city.districts.map((d) => (
                <button key={d.name} onClick={() => focus(d.peak, false)}>
                  <Folder />
                  {d.name}/<span>{d.lots.length} files</span>
                </button>
              ))}
            </div>
          </>
        )}
        {panel === "settings" && (
          <>
            <p>
              Auto reduces resolution, fine details and shadows when rendering
              slows down.
            </p>
            <div className="choices">
              {(["Auto", "Low", "Medium", "High", "Ultra"] as const).map(
                (q) => (
                  <button
                    key={q}
                    onClick={() => set({ quality: q })}
                    aria-pressed={quality === q}
                  >
                    {q}
                    {q === quality && <Check />}
                  </button>
                ),
              )}
            </div>
            <Preferences />
            <button aria-pressed={rain} onClick={() => set({ rain: !rain })}>
              Rain {rain && <Check />}
            </button>
          </>
        )}
        {panel === "help" && (
          <>
            <p>
              Drag to orbit, right-drag to pan and scroll to zoom. On
              touchscreens, drag or pinch with two fingers to pan or zoom.
            </p>
            <p>
              Choose Tour for an aerial route. Drag to take control. In Walk and
              Drone, drag to look around. Press F at a door to inspect its file.
              Use WASD to move, Shift to accelerate, E to rise and Q to descend
              in Drone. Press / to find a file or Escape to close a panel.
            </p>
            <p>
              Each building is a file. Height follows file size. Districts group
              top-level folders. Select a building and turn on Imports to trace
              resolved dependencies. Index files from Search to include incoming
              links.
            </p>
          </>
        )}
      </div>
    </dialog>
  );
}

export default function App() {
  useTimeProgression();
  const repo = useStore((s) => s.repo),
    city = useStore((s) => s.city),
    selected = useStore((s) => s.selected),
    labels = useStore((s) => s.labels),
    links = useStore((s) => s.links),
    panel = useStore((s) => s.panel),
    walk = useStore((s) => s.walk),
    doorway = useStore((s) => s.doorway),
    tour = useStore((s) => s.tour),
    fly = useStore((s) => s.fly);
  const historyOpen = useStore((s) => s.historyOpen),
    sessionId = useStore((s) => s.sessionId);
  const difference = useStore((s) => s.difference);
  const data = useSource();
  const review = useStore((s) =>
    s.desk === "pulls" ? s.comparison : undefined,
  );
  const desk = useStore((s) => s.desk);
  const [compact, resize] = useState(() => innerWidth <= 820);
  useEffect(() => {
    const media = matchMedia("(max-width: 820px)");
    const update = () => resize(media.matches);
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  const [tree, toggle] = useState(false);
  const index = useIndex((s) => s.index);
  const modules = useIndex((s) => s.index.modules);
  const targets = useMemo(() => {
    if (!data) return empty;
    const refs = new Set(
      index
        .network()
        .outgoing.get(data.file.path)
        ?.map((e) => e.to),
    );
    return city.lots.filter((f) => refs.has(f.path));
  }, [city, data, index, modules]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLTextAreaElement) return;
      if (e.key === "Escape") {
        if (!useStore.getState().panel) {
          if (document.querySelector(".tools:popover-open")) return;
          if (useStore.getState().difference) set({ difference: undefined });
          else explore("orbit");
        }
      }
      if (
        !(e.target instanceof HTMLInputElement) &&
        e.key === "/" &&
        !useStore.getState().panel
      ) {
        e.preventDefault();
        show("files");
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  return (
    <main className={walk || fly ? "immersive" : ""}>
      <Suspense fallback={<CityLoader />}>
        <World targets={links ? targets : empty} />
      </Suspense>
      {labels &&
        !walk &&
        !selected &&
        city.districts.slice(0, 9).map(({ name, peak, lots }, i) => (
          <button
            id={"pin-" + i}
            className="pin"
            style={{ opacity: 0, pointerEvents: "none" }}
            key={name}
            onClick={() => focus(peak, false)}
          >
            <Folder />
            <span>{name}/</span>
            <small>
              {lots.length}
              <span className="sr-only">
                {" "}
                {lots.length === 1 ? "file" : "files"}
              </span>
            </small>
          </button>
        ))}
      <AssistantSlot />
      <header>
        <button className="menu" title="Repository tools" popoverTarget="tools">
          <Menu />
        </button>
        <button
          className="brand"
          title="CodeVerse home"
          onClick={() => {
            movement.clear();
            location.hash = "home";
          }}
        >
          <img src={mark} alt="" width="30" height="32" />
          <span>CodeVerse</span>
        </button>
        <button
          className="repo"
          title={repo.name}
          onClick={() => show("import")}
        >
          <Github />
          <span>{repo.name}</span>
          {!repo.sha && <small>Demo</small>}
          <ChevronDown />
        </button>
        <button
          className="search"
          onClick={() => show("files")}
          title="Search files"
        >
          <Search />
          <span>Search in repository&#8230;</span>
          <kbd>/</kbd>
        </button>
        <button
          className="ask"
          title="AI assistant"
          onClick={() => set({ assistant: {} })}
        >
          <MessageSquareText />
          <span>Ask AI</span>
        </button>
        <button
          className="primary"
          onClick={() => show("import")}
          title="Import repository"
        >
          <Plus />
          <span>Import repo</span>
        </button>
        <Account compact />
      </header>
      <div
        className="tools"
        id="tools"
        popover={compact ? "auto" : undefined}
        onClick={(e) => {
          if (compact && (e.target as Element).closest("button"))
            e.currentTarget.hidePopover();
        }}
        role="group"
        aria-label="Repository tools"
      >
        <button
          title="City view"
          aria-pressed={!desk && !tree && !historyOpen}
          onClick={() => {
            if (historyOpen) closeHistory();
            if (desk) switchDesk();
            toggle(false);
            explore("orbit");
          }}
        >
          <Building2 />
          City
        </button>
        <button
          title="File tree"
          aria-pressed={tree && !desk}
          onClick={() => {
            if (desk) switchDesk();
            toggle(desk ? true : !tree);
          }}
        >
          <FolderTree />
          Files
        </button>
        <button title="Dependencies" onClick={() => show("graph")}>
          <Network />
          Graph
        </button>
        <button title="Analytics" onClick={() => show("analytics")}>
          <ChartColumn />
          Analytics
        </button>
        <i />
        <button
          title="Pull requests"
          aria-pressed={desk === "pulls"}
          onClick={() =>
            repo.sha
              ? switchDesk(desk === "pulls" ? undefined : "pulls")
              : show("import")
          }
        >
          <GitPullRequest />
          Pulls
        </button>
        <button
          title="Contributors"
          aria-pressed={desk === "people"}
          onClick={() =>
            repo.sha
              ? switchDesk(desk === "people" ? undefined : "people")
              : show("import")
          }
        >
          <Users />
          People
        </button>
        <button
          title="Time Machine"
          aria-pressed={historyOpen}
          onClick={() =>
            historyOpen
              ? closeHistory()
              : repo.sha
                ? (desk === "pulls" && switchDesk(), set({ historyOpen: true }))
                : show("import")
          }
        >
          <History />
          History
        </button>
        <div className="railSpace" />
        <button title="Settings" onClick={() => show("settings")}>
          <Settings2 />
          <span>Settings</span>
        </button>
        <button title="Help" onClick={() => show("help")}>
          <CircleHelp />
          <span>Help</span>
        </button>
      </div>
      {desk ? (
        <CollabPanel key={sessionId + desk} desk={desk} />
      ) : tree ? (
        <Tree close={() => toggle(false)} />
      ) : (
        <Overview />
      )}
      {review && difference && (
        <HistoryDiff
          key={
            review.base.sha +
            ":" +
            repo.sha +
            ":" +
            difference.kind +
            (difference.after || difference.before)!.path
          }
          base={review.base}
          target={repo}
          change={difference}
        />
      )}
      {difference ? null : selected ? (
        <Inspector
          key={repo.sha + ":" + selected.path}
          data={data}
          targets={targets}
        />
      ) : (
        <Clock />
      )}
      <MapView />
      {historyOpen && <TimeMachine key={sessionId} />}
      <nav className="glass" aria-label="Camera mode">
        <button
          aria-pressed={!fly && !tour && !walk}
          onClick={() => explore("orbit")}
        >
          <MousePointer2 />
          Orbit
        </button>
        <button aria-pressed={fly} onClick={() => explore("fly")}>
          <Navigation />
          Drone
        </button>
        <button aria-pressed={walk} onClick={() => explore("walk")}>
          <Footprints />
          Walk
        </button>
        <button
          aria-pressed={tour}
          title="Cinematic aerial tour"
          onClick={() => explore(tour ? "orbit" : "tour")}
        >
          <Orbit />
          Tour
        </button>
      </nav>
      <div className="layers glass" role="group" aria-label="Map layers">
        <button title="Districts" onClick={() => show("districts")}>
          <Map />
          <span>Districts</span>
        </button>
        <button
          title="Imports"
          aria-pressed={links}
          onClick={() => set({ links: !links })}
        >
          <Share2 />
          <span>Imports</span>
        </button>
        <button
          title="Labels"
          aria-pressed={labels}
          onClick={() => set({ labels: !labels })}
        >
          <Tags />
          <span>Labels</span>
        </button>
      </div>
      {(walk || fly) && (
        <div className="touch-pad glass">
          {(fly ? ["Q", "W", "E", "A", "S", "D"] : ["W", "A", "S", "D"]).map(
            (k) => (
              <button
                key={k}
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  movement.add("Key" + k);
                }}
                onLostPointerCapture={() => movement.delete("Key" + k)}
              >
                {k}
              </button>
            ),
          )}
        </div>
      )}
      {walk && (
        <div className="hint glass">
          {doorway ? (
            <button onClick={() => focus(doorway)}>
              <kbd>F</kbd> Open {doorway.path}
            </button>
          ) : (
            "WASD to walk · Drag to look around"
          )}
        </div>
      )}
      {(fly || (!walk && links && !selected)) && (
        <div className="hint glass">
          {fly
            ? "WASD to move · Q / E to descend or rise"
            : "Select a building to trace relative imports"}
        </div>
      )}
      {panel && <Dialog key={panel} panel={panel} />}
    </main>
  );
}
