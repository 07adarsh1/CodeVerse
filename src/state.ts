import { create } from "zustand";
import { demo, layout, type Repo, type Lot, type City } from "./city/model";
export type Panel =
  | "analytics"
  | "graph"
  | "import"
  | "files"
  | "settings"
  | "help"
  | "districts"
  | null;
import type { Change } from "./history/history";
export type Transition = { from: Map<Lot, number>; removed: Lot[] };
export type ReviewEvidence = {
  number: number;
  title: string;
  verified: boolean;
  direct: boolean;
  impact?: string;
};
export type Comparison = {
  review?: ReviewEvidence;
  base: Repo;
  delta: Change[];
  ghosts: Lot[];
};
type State = {
  sessionId: number;
  assistant?: { draft?: string };
  aiTint?: Map<string, string>;
  desk?: "pulls" | "people";
  original?: { repo: Repo; city: City };
  tint?: Map<string, string>;
  credits?: Map<string, string>;

  transition?: Transition;
  comparison?: Comparison;
  difference?: Change;
  historyOpen: boolean;
  repo: Repo;
  city: City;
  selected?: Lot;
  panel: Panel;
  rain: boolean;
  labels: boolean;
  links: boolean;
  fly: boolean;
  tour: boolean;
  doorway?: Lot;
  walk: boolean;
  traffic: number;
  pedestrians: number;
  boats: boolean;
  shadows: boolean;
  reflection: boolean;
  greenery: boolean;
  speed: number;
  sensitivity: number;
  quality: "Auto" | "Low" | "Medium" | "High" | "Ultra";
  time: number;
  mode: "Manual" | "Cycle" | "Real time";
  goal?: { x: number; y: number; z: number; d: number; reset?: boolean };
  zoom: number;
};
export const useStore = create<State>(() => ({
  sessionId: 0,
  historyOpen: false,
  repo: demo,
  city: layout(demo),
  panel: null,
  rain: false,
  labels: true,
  links: false,
  fly: false,
  walk: false,
  doorway: undefined,
  tour: false,
  traffic: 1,
  pedestrians: 1,
  boats: true,
  shadows: true,
  reflection: true,
  greenery: true,
  speed: 1,
  sensitivity: 1,
  quality: "Auto",
  time: 18.5,
  mode: "Manual",
  zoom: 0,
}));
export const set = useStore.setState;
export function focus(f: Lot, inspect = true) {
  set({
    selected: inspect ? f : undefined,
    difference: inspect
      ? useStore
          .getState()
          .comparison?.delta.find((c) => c.after?.path === f.path)
      : undefined,
    panel: null,
    fly: false,
    walk: false,
    doorway: undefined,
    tour: false,
    goal: {
      x: f.x,
      y: f.h * 0.55,
      z: f.z,
      d: inspect ? Math.max(10, f.h * 1.6) : 34,
    },
  });
}
export function home() {
  set({
    difference: undefined,
    selected: undefined,
    panel: null,
    fly: false,
    walk: false,
    doorway: undefined,
    tour: false,
    goal: { x: 0, y: 9, z: 0, d: 72, reset: true },
  });
}
export function load(repo: Repo) {
  set((s) => ({
    repo,
    city: layout(repo),
    sessionId: s.sessionId + 1,
    aiTint: undefined,
    desk: undefined,
    original: undefined,
    tint: undefined,
    credits: undefined,
    selected: undefined,
    transition: undefined,
    comparison: undefined,
    difference: undefined,
    historyOpen: false,
  }));
  home();
}
export const night = { value: 0 };

export const movement = new Set<string>();
export function explore(mode: "orbit" | "fly" | "walk" | "tour") {
  movement.clear();
  const previous = useStore.getState();
  if ((previous.walk || previous.fly) && (mode === "orbit" || mode === "tour"))
    home();
  set({
    difference: undefined,
    walk: mode === "walk",
    fly: mode === "fly",
    tour: mode === "tour",
    doorway: undefined,
    selected: undefined,
    ...(mode === "fly" || mode === "walk" ? { goal: undefined } : {}),
  });
}

export function restoreReview() {
  const original = useStore.getState().original;
  if (original)
    set({
      ...original,
      tint: undefined,
      original: undefined,
      selected: undefined,
      comparison: undefined,
      transition: undefined,
      difference: undefined,
      doorway: undefined,
    });
}
export function switchDesk(desk?: State["desk"]) {
  restoreReview();
  if (desk === "pulls")
    set({ historyOpen: false, comparison: undefined, difference: undefined });
  set({ desk, tint: undefined, credits: undefined });
}
