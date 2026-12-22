import type { City, Lot } from "./model.ts";
import {
  bend,
  bank,
  front,
  plazaCenter,
  spanOf,
  bridgeAt,
  edgeDelta,
  type Point,
} from "./urban.ts";
import { generate } from "./streets.ts";
import type { Part } from "./architecture.ts";

const cache = new WeakMap<City, ReturnType<typeof build>>();
const cell = (x: number, z: number) =>
  Math.floor(x / 4) + ":" + Math.floor(z / 4);
function build(city: City) {
  const batches = generate(city);
  const round = new Set<Part>();
  const obstacles = new Map<string, Part[]>();
  for (const b of batches) {
    if (
      b.shape === "street" ||
      b.shape === "disc" ||
      b.finish === "lamp" ||
      b.finish === "foliage" ||
      b.finish === "pavement"
    )
      continue;
    for (const p of b.parts) {
      if (p.y + p.h / 2 < 0.165 || p.w > 4 || p.d > 4) continue;
      if (b.shape === "oval") round.add(p);
      // Sloped bridge decking is handled by the ground query.
      if (p.roll && p.d === 1.62) continue;
      const k = cell(p.x, p.z);
      if (!obstacles.has(k)) obstacles.set(k, []);
      obstacles.get(k)!.push(p);
    }
  }
  function blocked(x: number, y: number, z: number, walk: boolean) {
    for (let dx = -1; dx <= 1; dx++)
      for (let dz = -1; dz <= 1; dz++) {
        const entries = obstacles.get(cell(x + dx * 4, z + dz * 4));
        if (!entries) continue;
        for (const p of entries) {
          if (
            y - 0.07 > p.y + p.h / 2 + (walk ? 0.17 : 0) ||
            y + 0.07 < p.y - p.h / 2
          )
            continue;
          const cx = x - p.x,
            cz = z - p.z;
          if (
            round.has(p) &&
            Math.hypot(cx / (p.w / 2 + 0.072), cz / (p.d / 2 + 0.072)) > 1
          )
            continue;
          if (Math.abs(cx) > 2.5 || Math.abs(cz) > 2.5) continue;
          const c = Math.cos(p.yaw),
            s = Math.sin(p.yaw);
          if (
            Math.abs(cx * c - cz * s) < p.w / 2 + 0.072 &&
            Math.abs(cx * s + cz * c) < p.d / 2 + 0.072
          )
            return true;
        }
      }
    return false;
  }
  return { batches, blocked };
}
export function neighborhood(city: City) {
  let plan = cache.get(city);
  if (!plan) {
    plan = build(city);
    cache.set(city, plan);
  }
  return plan;
}
export function ground(x: number, z: number, r: number) {
  const edge = spanOf(r);
  const u = x - bend(z);
  if (Math.abs(z) > edge - 0.6 || u < -edge + 0.5 || u > edge + 15.5)
    return null;
  const bridge = bridgeAt(z);
  const fraction = (x - bend(bridge) - 8.33) / 15.34;
  if (Math.abs(z - bridge) < 0.65 && fraction >= 0 && fraction <= 1)
    return 0.11 + Math.sin(fraction * Math.PI) * 1.08;
  if (r >= 2) {
    const d = Math.hypot(x - plazaCenter.x, z - plazaCenter.z);
    if (d < 2.04) return null;
    if (d < 4.97)
      return Math.max(0.2, 0.54 - 0.11 * Math.ceil((d - 2.25) / 0.55));
  }
  if (x > bank(z, -1) - 0.16 && x < bank(z, 1) + 0.16) return null;
  if (u > 8.33 && u < 23.67) return 0.1;
  return edgeDelta(u) > 7.18 || edgeDelta(z) > 7.18 ? 0 : 0.1;
}
export function entrance(lots: Lot[], p: Point) {
  let nearest: Lot | undefined,
    range = 1.28;
  for (const f of lots) {
    if (p.z < f.z + 0.95) continue;
    const d = front(f);
    const dist = Math.hypot(d.x - p.x, d.z - p.z);
    if (dist < range) {
      nearest = f;
      range = dist;
    }
  }
  return nearest;
}
