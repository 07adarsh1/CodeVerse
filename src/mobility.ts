import { block, bend, world, type Point } from "./urban.ts";
import type { City } from "./model.ts";

export const TAU = Math.PI * 2;
export const wrap = (n: number, l: number) => ((n % l) + l) % l;
export function signal(time: number, vertical: boolean) {
  const t = wrap(time, 32) - (vertical ? 11 : 0);
  return t >= 0 && t < 7 ? "green" : t >= 7 && t < 8.5 ? "amber" : "red";
}
export const canCross = (t: number) => wrap(t, 32) >= 22 && wrap(t, 32) < 24.2;
export const distance = (a: Point, b: Point) =>
  Math.hypot(a.x - b.x, a.z - b.z);
export function activity(time: number) {
  const schedule = [
    [0, 0.14, 0.12],
    [4, 0.09, 0.06],
    [6, 0.29, 0.22],
    [8, 0.98, 0.87],
    [10, 0.73, 0.72],
    [13, 0.66, 0.91],
    [16, 0.74, 0.98],
    [18, 1, 0.88],
    [20, 0.65, 0.64],
    [22, 0.37, 0.32],
    [24, 0.14, 0.12],
  ];
  const i = schedule.findIndex((r) => r[0] > wrap(time, 24));
  const a = schedule[i - 1],
    b = schedule[i];
  const u = (wrap(time, 24) - a[0]) / (b[0] - a[0]);
  return {
    traffic: a[1] + (b[1] - a[1]) * u,
    people: a[2] + (b[2] - a[2]) * u,
  };
}

// Clockwise one-way circuits share the two sides of each road. Adjoining
// routes occupy different lanes even during a turn. A long block includes
// a straight-through junction halfway down its avenue.
export type Circuit = {
  x: number;
  z: number;
  w: number;
  h: number;
  length: number;
};
const h = 15.16,
  radius = 0.72;
export function circuits(r: number) {
  const routes: Circuit[] = [];
  for (let j = -r; j <= r; j++) {
    for (let i = -r; i <= r; i++) {
      const pair = i < r && i !== 0 && wrap(i + j, 3) === 0;
      const w = pair ? 31.16 : h;
      routes.push({
        x: block(i) + (pair ? 8 : 0),
        z: j * 16,
        w,
        h,
        length: 2 * (w + h),
      });
      if (pair) i++;
    }
  }
  return routes.sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z));
}
export function lane(route: Circuit, position: number) {
  const { x, z, w, h, length } = route;
  const p = wrap(position, length);
  const segment = p < w ? 0 : p < w + h ? 1 : p < 2 * w + h ? 2 : 3;
  const vertical = segment % 2 === 1;
  const d = p - [0, w, w + h, 2 * w + h][segment],
    L = vertical ? h : w;
  const corner = L - d;
  const middle = L > 20 && d < L / 2 ? L / 2 - d : Infinity;
  const junction = Math.min(corner, middle);
  const basis = [
    [1, 0],
    [0, 1],
    [-1, 0],
    [0, -1],
  ][segment];
  const [dx, dz] = basis;
  const left = x - w / 2,
    top = z - h / 2;
  let u = segment === 0 || segment === 3 ? left : left + w;
  let v = segment < 2 ? top : top + h;
  // Tangent circular fillets avoid abrupt right-angle steering.
  const turn = d < radius ? d : corner < radius ? d - L : Infinity;
  let du = dx,
    dv = dz;
  if (Number.isFinite(turn)) {
    const a = ((turn / radius + 1) * Math.PI) / 4;
    const ax = turn < 0 ? dx : dz,
      az = turn < 0 ? dz : -dx;
    const t = radius * (Math.sin(a) - 1),
      b = radius * (1 - Math.cos(a));
    if (turn < 0) {
      u += dx * L;
      v += dz * L;
    }
    u += ax * t - az * b;
    v += az * t + ax * b;
    du = ax * Math.cos(a) - az * Math.sin(a);
    dv = az * Math.cos(a) + ax * Math.sin(a);
  } else {
    u += dx * d;
    v += dz * d;
  }
  const yaw = Math.atan2(du + (bend(v + 0.01) - bend(v - 0.01)) * 50 * dv, dv);
  return {
    ...world(u, v),
    yaw,
    vertical,
    junction,
    turning: corner < 3 || d < radius,
    curve: Math.min(corner, d) < radius,
  };
}

export const vehicleLengths = [0.64, 0.72, 0.68, 1.28, 0.84];
export type Car = ReturnType<typeof lane> & {
  id: number;
  kind: number;
  s: number;
  speed: number;
  braking: boolean;
  active: boolean;
  route: Circuit;
  length: number;
  threshold: number;
};
export function fleet(city: City) {
  const routes = circuits(city.r);
  const cars: Car[] = [];
  for (const [j, route] of routes.slice(0, 110).entries()) {
    for (let i = 0; i < 6; i++) {
      const id = j * 6 + i,
        kind = [0, 2, 0, 1, 4, 0, 3, 1, 0, 4, 2][id % 11];
      let s = wrap((i * route.length) / 6 + ((j * 17) % 13) + 3, route.length);
      while (lane(route, s).junction < 2.9 || lane(route, s).curve)
        s = wrap(s + 1, route.length);
      cars.push({
        ...lane(route, s),
        s,
        kind,
        id,
        route,
        speed: 0,
        braking: false,
        active: false,
        length: vehicleLengths[kind],
        threshold: (((id * 47) % 101) + 0.5) / 101,
      });
    }
  }
  return cars;
}
export function drive(
  cars: Car[],
  t: number,
  dt: number,
  density: number,
  crossing: Point[],
) {
  for (const car of cars) {
    const enabled = car.threshold < density;
    if (!enabled) {
      car.active = false;
      car.speed = 0;
      if (car.junction < 2.7 || car.curve)
        car.s = wrap(car.s + 4, car.route.length);
      Object.assign(car, lane(car.route, car.s));
      continue;
    }
    if (!car.active) {
      const busy = cars.some(
        (o) => o.active && o.route === car.route && distance(o, car) < 2.35,
      );
      if (
        busy ||
        car.junction < 2.7 ||
        car.curve ||
        crossing.some((p) => distance(p, car) < 2.5)
      )
        continue;
      car.active = true;
    }
    let gap = Infinity;
    const half = car.length * 0.5;
    for (let i = 1; i < 6; i++) {
      const other = cars[car.id - (car.id % 6) + ((car.id + i) % 6)];
      if (!other.active) continue;
      gap =
        wrap(other.s - car.s, car.route.length) -
        1.24 * (half + other.length / 2) -
        0.36;
      break;
    }
    // Amber permits clearing a junction once the front has passed the line.
    const line = car.junction - 2.36 - half;
    if (signal(t, car.vertical) !== "green" && line >= -0.015)
      gap = Math.min(gap, line);
    for (const p of crossing) {
      const d = distance(car, p);
      if (
        d < 2.8 &&
        (p.x - car.x) * Math.sin(car.yaw) + (p.z - car.z) * Math.cos(car.yaw) >
          0
      )
        gap = Math.min(gap, d - half - 0.27);
    }
    const cruise = car.turning ? 1.22 : 2.36 + (car.id % 6) * 0.21;
    const target = Math.min(cruise, Math.sqrt(2 * 2.45 * Math.max(0, gap)));
    car.braking = target < car.speed - 0.015 || target < 0.08;
    car.speed = Math.max(
      0,
      Math.min(car.speed + dt * 1.48, Math.max(car.speed - dt * 3.2, target)),
    );
    car.s = wrap(
      car.s + Math.max(0, Math.min(gap, car.speed * dt)),
      car.route.length,
    );
    Object.assign(car, lane(car.route, car.s));
  }
}

export function boat(time: number, index: number, r: number) {
  const half = r * 16 + 7;
  const z =
    wrap(time * (index ? -0.98 : 1.14) + half + index * 19, half * 2) - half;
  // Keep both hulls in the clear span between the two eastern bridge piers.
  const u = index ? 20.32 : 18.96;
  return {
    ...world(u, z),
    yaw: Math.atan(bend(z + 0.5) - bend(z - 0.5)) + (index ? Math.PI : 0),
    visible: Math.abs(z) < half - 1.6,
  };
}
