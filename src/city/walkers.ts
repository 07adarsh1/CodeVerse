import { world, bend, block, front, plazaCenter, type Point } from "./urban.ts";
import { hash, type City, type Lot } from "./model.ts";
import { canCross, distance, TAU, type Car } from "./mobility.ts";
type Role = "stroll" | "cross" | "office" | "seat" | "gather" | "park" | "quay";
type Stop = Point & { wait?: number };
export type Walker = Point & {
  id: number;
  role: Role;
  route: Stop[];
  next: number;
  yaw: number;
  stride: number;
  idle: number;
  speed: number;
  walking: boolean;
  active: boolean;
  threshold: number;
  ground: number;
  inside: boolean;
};
const polar = (p: Point, a: number, r: number) => ({
  x: p.x + Math.sin(a) * r,
  z: p.z + Math.cos(a) * r,
});
const ring = (p: Point, r: number) =>
  Array.from({ length: 24 }, (_, i) => polar(p, (i * TAU) / 24, r));
export function crowd(city: City) {
  const walkers: Walker[] = [];
  function add(role: Role, route: Stop[], ground = 0.1, start = 0) {
    const id = walkers.length;
    walkers.push({
      ...route[start],
      id,
      role,
      route,
      ground,
      next: (start + 1) % route.length,
      yaw: 0,
      stride: id,
      idle: 0,
      inside: false,
      active: false,
      walking: false,
      speed: 0.168 + 0.024 * (id % 5),
      threshold: (((id * 37) % 103) + 0.5) / 103,
    });
  }
  const blocks = new Map<string, Lot[]>();
  for (const f of city.lots) {
    const key = Math.round((f.x - bend(f.z)) / 16) + ":" + Math.round(f.z / 16);
    const a = blocks.get(key) ?? [];
    a.push(f);
    blocks.set(key, a);
  }
  const limit = city.r * 16 + 8;
  // Individually reserved paths. Quay walks stay on the outer paving,
  // away from planters, the ramp to the bridge and the plaza steps.
  for (let z = -limit; z < limit; z += 8) {
    if (Math.abs(z - 8) % 32 === 0 || Math.abs(z + 8 - 8) % 32 === 0) continue;
    for (const side of [-1, 1]) {
      if (side < 0 && city.r >= 2 && z >= 24 && z < 34) continue;
      const route = Array.from({ length: 12 }, (_, k) =>
        world(side < 0 ? 9.65 : 22.43, z + 1.2 + k * 0.49),
      );
      add(
        "quay",
        [...route, ...route.slice(1, -1).reverse()],
        0.1,
        Math.abs(z) % 11,
      );
    }
  }
  if (city.r >= 2) {
    for (let i = 0; i < 8; i++) {
      const a = (i * TAU) / 8;
      add(
        "gather",
        [polar(plazaCenter, a, 2.54), polar(plazaCenter, a + 0.15, 2.54)],
        0.43,
      );
    }
  }
  const sites = [];
  for (let i = -city.r; i <= city.r; i++)
    for (let j = -city.r; j <= city.r; j++)
      sites.push({ x: block(i), z: j * 16 });
  sites.sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z));
  for (const { x, z } of sites.slice(0, 125)) {
    const lots = blocks.get(x / 16 + ":" + z / 16);
    if (!lots) {
      const loop = ring(world(x, z), 2.95);
      for (let k = 0; k < 3; k++) add("park", loop, 0.16, k * 8);
    } else {
      const entries = lots.filter((f) => f.z - z > 4);
      for (const f of entries.slice(1, 3)) {
        const door = front(f);
        add("office", [
          { x: door.x, z: z + 6.45 },
          { x: door.x - 0.92, z: z + 6.45, wait: 1 },
          { x: door.x, z: z + 6.45 },
          { ...door, wait: 5 },
        ]);
      }
    }
    const left = Array.from({ length: 23 }, (_, k) =>
      world(x - 6.91, z - 5.39 + k * 0.49),
    );
    add(
      "stroll",
      [...left, ...left.slice(1, -1).reverse()],
      0.1,
      walkers.length % 22,
    );
    add("stroll", [world(x + 4.45, z + 6.45), world(x + 0.61, z + 6.45)], 0.1);
    if (z + 8 < limit) {
      add("cross", [world(x - 6.12, z + 6.59), world(x - 6.12, z + 9.41)], 0.1);
    }
    const seatX = x + bend(z - 6.81) + (hash(x + "," + z) % 3 === 0 ? 0 : -1);
    // Final lateral seat offset is shared with the shelter generator.
    add("seat", [{ x: seatX, z: z - 6.805 }]);
  }
  return walkers;
}
export function stroll(
  people: Walker[],
  cars: Car[],
  time: number,
  dt: number,
  density: number,
  hour: number,
) {
  const cells = new Map<string, Walker[]>();
  const key = (x: number, z: number) =>
    Math.floor(x * 2) + "," + Math.floor(z * 2);
  function insert(w: Walker) {
    const cell = key(w.x, w.z);
    const group = cells.get(cell) ?? [];
    group.push(w);
    cells.set(cell, group);
  }
  for (const w of people) if (w.active && !w.inside) insert(w);
  for (const w of people) {
    const gathering = w.role === "gather" || w.role === "seat";
    const commuter = w.role === "office" && hour > 6 && hour < 10;
    const demand =
      density * (commuter ? 1.45 : gathering && hour < 12 ? 0.47 : 1);
    w.active = w.threshold < demand;
    w.walking = false;
    if (!w.active || w.role === "seat") continue;
    if (w.idle > 0) {
      w.idle -= dt;
      continue;
    }
    w.inside = false;
    const end = w.route[w.next];
    let dx = end.x - w.x,
      dz = end.z - w.z;
    const len = Math.hypot(dx, dz);
    const crossing = w.role === "cross";
    if (crossing && len > 2.79) {
      if (
        !canCross(time) ||
        cars.some(
          (c) =>
            c.active &&
            c.speed > 0.02 &&
            Math.min(distance(c, w), distance(c, end)) < 1.58,
        )
      )
        continue;
    }
    const step = Math.min(len, dt * (crossing ? 0.48 : w.speed));
    dx *= step / (len || 1);
    dz *= step / (len || 1);
    const x = w.x + dx,
      z = w.z + dz;
    // Only compare against the local neighborhood, including walkers that
    // have already advanced this tick.
    let blocked = false;
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++) {
        const group = cells.get(key(x + i * 0.5, z + j * 0.5));
        if (
          group?.some(
            (p) =>
              p !== w &&
              Math.hypot(p.x - x, p.z - z) < 0.145 &&
              distance(w, p) > 0.001 &&
              Math.hypot(p.x - x, p.z - z) < distance(w, p),
          )
        )
          blocked = true;
      }
    if (blocked) continue;
    w.x = x;
    w.z = z;
    w.yaw = Math.atan2(dx, dz);
    w.stride += step * 31;
    w.walking = true;
    if (crossing)
      w.ground =
        Math.abs(z - 8 - Math.round((z - 8) / 16) * 16) < 0.81 ? 0.012 : 0.1;
    insert(w);
    if (len <= step + 0.001) {
      w.idle = end.wait ?? (w.role === "gather" ? 4 + (w.id % 6) : 0);
      w.inside = w.role === "office" && w.next === 3;
      if (w.inside && commuter) w.idle *= 0.45;
      w.next = (w.next + 1) % w.route.length;
    }
  }
}
