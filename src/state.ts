import { create } from "zustand";
import { demo, layout, type Repo, type Lot, type City } from "./model";
export type Panel =
  | "analytics"
  | "graph"
  | "import"
  | "files"
  | "settings"
  | "help"
  | "districts"
  | null;
type State = {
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
  set({ repo, city: layout(repo) });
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
    walk: mode === "walk",
    fly: mode === "fly",
    tour: mode === "tour",
    doorway: undefined,
    selected: undefined,
    ...(mode === "fly" || mode === "walk" ? { goal: undefined } : {}),
  });
}
