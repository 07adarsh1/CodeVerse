import { ApiBudget } from "../github/ApiBudget";
import { useEffect, useMemo, useState } from "react";
import {
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  MessageSquareText,
  Sun,
  Moon,
  Sunset,
  Minus,
  Plus,
  LocateFixed,
  Compass,
} from "lucide-react";
import { language } from "../city/model";
import { bank, bend, block } from "../city/urban";
import { set, useStore, home, focus } from "../state";
export const bytes = (n: number) =>
  n < 1024
    ? n + " B"
    : n < 1048576
      ? (n / 1024).toFixed(1) + " KB"
      : (n / 1048576).toFixed(2) + " MB";
export function Overview() {
  const city = useStore((s) => s.city);
  const [open, toggle] = useState(() => innerWidth > 820 && innerHeight > 620);
  useEffect(() => {
    const resize = () => {
      if (innerWidth <= 820 || innerHeight <= 620) toggle(false);
    };
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, []);
  const { total, rows } = useMemo(() => {
    let total = 0;
    const groups = new Map<
      string,
      { name: string; color: string; n: number }
    >();
    for (const f of city.lots) {
      const [name, color] = language(f.path);
      total += f.size;
      groups.set(name, { name, color, n: (groups.get(name)?.n ?? 0) + f.size });
    }
    const list = [...groups.values()].sort((a, b) => b.n - a.n);
    const rows = list.filter((v) => v.name !== "Other").slice(0, 4);
    const rest = list.filter((v) => !rows.includes(v));
    if (rest.length)
      rows.push({
        name: "Other",
        color: "#9da8bc",
        n: rest.reduce((n, f) => n + f.n, 0),
      });
    return { total, rows };
  }, [city]);
  return (
    <section className={"glass overview " + (open ? "expanded" : "")}>
      <button
        className="heading"
        onClick={() => toggle(!open)}
        aria-expanded={open}
      >
        Overview{open ? <ChevronUp /> : <ChevronDown />}
      </button>
      {open && (
        <>
          <ApiBudget />
          <div className="stats">
            <div>
              <b>{city.lots.length.toLocaleString()}</b>Files
            </div>
            <button onClick={() => set({ panel: "districts" })}>
              <b>{city.districts.length}</b>Districts
            </button>
            <div>
              <b>{bytes(total)}</b>Size
            </div>
          </div>
          <div className="lang">Languages</div>
          <div className="bar">
            {rows.map((v) => (
              <i
                key={v.name}
                style={{
                  width: (v.n / (total || 1)) * 100 + "%",
                  background: v.color,
                }}
              />
            ))}
          </div>
          {rows.map((v) => (
            <div key={v.name} className="row">
              <i style={{ background: v.color }} />
              {v.name}
              <span>{((100 * v.n) / (total || 1)).toFixed(1)}%</span>
            </div>
          ))}
          <button
            className="aiShortcut"
            onClick={() =>
              set({
                assistant: {
                  draft:
                    "Explain the architecture and give me a tour with cited entry points.",
                },
              })
            }
          >
            <MessageSquareText /> Explain repository <ArrowUpRight />
          </button>
        </>
      )}
    </section>
  );
}
const local = () => {
  const now = new Date();
  return now.getHours() + now.getMinutes() / 60;
};
export function useTimeProgression() {
  const mode = useStore((s) => s.mode);
  useEffect(() => {
    if (mode === "Manual") return;
    const id = setInterval(
      () =>
        set((s) => ({
          time: mode === "Cycle" ? (s.time + 0.025) % 24 : local(),
        })),
      mode === "Cycle" ? 150 : 10000,
    );
    return () => clearInterval(id);
  }, [mode]);
}
export function Clock() {
  const t = useStore((s) => s.time),
    mode = useStore((s) => s.mode);
  const [expanded, expand] = useState(false);
  const minutes = Math.floor(t * 60),
    gold = Math.abs(t - 18) < 1 || Math.abs(t - 6.75) < 1;
  const name = gold
    ? t < 12
      ? "Sunrise"
      : "Golden hour"
    : t < 5.75 || t >= 19
      ? "Night"
      : "Daylight";
  const Icon = gold ? Sunset : name === "Night" ? Moon : Sun;
  return (
    <section className={"glass clock" + (expanded ? " expanded" : "")}>
      <button
        className="clockToggle"
        title="Time of day controls"
        aria-expanded={expanded}
        onClick={() => expand(!expanded)}
      >
        {expanded ? <ChevronUp /> : <ChevronDown />}
      </button>
      <div className="timeHeading">
        <Icon className="sun" />
        <div>
          <strong>
            {String(Math.floor(minutes / 60)).padStart(2, "0")}:
            {String(minutes % 60).padStart(2, "0")}
          </strong>
          <p>{name}</p>
        </div>
      </div>
      <div className={"slider" + (name === "Night" ? " night" : "")}>
        <svg className="track" viewBox="0 0 200 54" aria-hidden="true">
          <defs>
            <linearGradient id="arc">
              <stop stopColor="#939de0" />
              <stop offset=".32" stopColor="#ffb678" />
              <stop offset=".5" stopColor="#ffe09b" />
              <stop offset=".72" stopColor="#ffad66" />
              <stop offset="1" stopColor="#928ccb" />
            </linearGradient>
          </defs>
          {Array.from({ length: 49 }, (_, i) => {
            const x = 5 + (190 * i) / 48;
            const y = 40 - 128 * (i / 48) * (1 - i / 48);
            return (
              <path
                key={i}
                d={"M" + x + " " + (y + 5) + "V51"}
                stroke="currentColor"
                opacity={i % 4 === 0 ? 0.34 : 0.13}
              />
            );
          })}
          <path
            d="M5 40 Q100 -24 195 40"
            fill="none"
            stroke="url(#arc)"
            strokeWidth="1.4"
          />
          <g
            transform={
              "translate(" +
              (5 + (190 * t) / 24) +
              "," +
              (40 - ((128 * t) / 24) * (1 - t / 24)) +
              ")"
            }
          >
            <circle r="9" fill="currentColor" opacity=".25" />
            <circle r="4.5" fill="currentColor" stroke="#fff7df" />
          </g>
        </svg>
        <input
          aria-label="Time of day"
          type="range"
          min="0"
          max="1439"
          value={minutes}
          onChange={(e) => set({ mode: "Manual", time: +e.target.value / 60 })}
        />
        <div className="hours" aria-hidden="true">
          <span>00</span>
          <span>06</span>
          <span>12</span>
          <span>18</span>
          <span>24</span>
        </div>
      </div>
      <div className="modes">
        {(["Real time", "Cycle", "Manual"] as const).map((m) => (
          <button
            key={m}
            aria-pressed={m === mode}
            onClick={() =>
              set({ mode: m, time: m === "Real time" ? local() : t })
            }
          >
            {m}
          </button>
        ))}
      </div>
    </section>
  );
}
export function MapView() {
  const city = useStore((s) => s.city),
    selected = useStore((s) => s.selected);
  const half = city.r * 16 + 10;
  return (
    <>
      <div className="glass map">
        <svg
          role="img"
          aria-label="City map"
          viewBox={[-half, -half, half * 2 + 12, half * 2].join(" ")}
          onClick={(e) => {
            if (!city.lots.length) return;
            const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(
              e.currentTarget.getScreenCTM()!.inverse(),
            );
            const dist = (f: { x: number; z: number }) =>
              Math.hypot(f.x - p.x, f.z - p.y);
            focus(
              city.lots.reduce((a, b) => (dist(a) < dist(b) ? a : b)),
              false,
            );
          }}
        >
          {Array.from({ length: city.r * 2 + 1 }, (_, i) => i - city.r).map(
            (i) => (
              <g
                key={i}
                opacity=".55"
                stroke="#af9873"
                strokeWidth=".5"
                fill="none"
              >
                <polyline
                  points={Array.from({ length: half + 1 }, (_, k) => {
                    const z = k * 2 - half;
                    return block(i) - 8 + bend(z) + "," + z;
                  }).join(" ")}
                />
                <path
                  d={"M" + -half + " " + (i * 16 + 8) + "h" + (half * 2 + 18)}
                />
              </g>
            ),
          )}
          <polygon
            points={[-1, 1]
              .flatMap((side) =>
                Array.from({ length: half * 2 + 1 }, (_, i) => {
                  const z = (i - half) * side;
                  return bank(z, side) + "," + z;
                }),
              )
              .join(" ")}
            fill="#548ca4"
          />
          {city.lots.map((f) => (
            <rect
              key={f.path}
              x={f.x - 1.35}
              y={f.z - 1.35}
              width="2.7"
              height="2.7"
              fill={f.h > 13 ? "#ffe5ae" : "#ced8e5"}
              opacity={0.25 + f.h / 32}
            />
          ))}
          <g id="map-camera">
            <path
              d="M0 -6 L3 3 L0 1 L-3 3 Z"
              transform={"scale(" + half / 48 + ")"}
              fill="#ffca76"
              stroke="#182331"
              strokeWidth=".65"
            />
          </g>
          <circle
            id="map-focus"
            cx={selected?.x ?? 0}
            cy={selected?.z ?? 0}
            r={half * 0.052}
            fill="#ff884e"
            stroke="white"
            strokeWidth={half * 0.022}
          />
        </svg>
        <Compass />
      </div>
      <div className="glass zoom">
        <button title="Zoom in" onClick={() => set({ zoom: 0.74 })}>
          <Plus />
        </button>
        <button title="Zoom out" onClick={() => set({ zoom: 1.35 })}>
          <Minus />
        </button>
        <button title="Reset view" onClick={home}>
          <LocateFixed />
        </button>
      </div>
    </>
  );
}
