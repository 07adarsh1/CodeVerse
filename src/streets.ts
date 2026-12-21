import { District, building } from "./architecture.ts";
import { hash, type City, type Lot } from "./model.ts";
import { bend, bank, block, plazaCenter, world } from "./urban.ts";

function bridge(s: District, z: number) {
  const left = bend(z) + 8.33,
    right = bend(z) + 23.67;
  const step = (right - left) / 32;
  const rise = (t: number) => 1.08 * Math.sin(Math.PI * t);
  const rib = (t: number) => 2.85 * Math.sin(Math.PI * t);
  for (let j = 0; j < 32; j++) {
    const t = (j + 0.5) / 32,
      x = left + step * (j + 0.5),
      y = rise(t);
    const tilt = Math.atan((rise((j + 1) / 32) - rise(j / 32)) / step);
    s.put(
      "box",
      "stone",
      x,
      y - 0.012,
      z,
      step * 1.06,
      0.21,
      1.62,
      "#d9cdb9",
      0,
      false,
      undefined,
      tilt,
    );
    s.put(
      "box",
      "pavement",
      x,
      y + 0.1,
      z,
      step * 1.06,
      0.022,
      1.21,
      "#87868a",
      0,
      false,
      undefined,
      tilt,
    );
    for (const side of [-1, 1]) {
      const p = z + side * 0.77;
      if (z === 8) {
        const angle = Math.atan((rib((j + 1) / 32) - rib(j / 32)) / step);
        s.put(
          "box",
          "stone",
          x,
          rib(t),
          p,
          step * 1.055,
          0.128,
          0.117,
          "#f8f0de",
          0,
          false,
          undefined,
          angle,
        );
        s.put(
          "box",
          "lamp",
          x,
          rib(t) - 0.082,
          p,
          step * 1.055,
          0.042,
          0.09,
          "#ffe7c1",
          0,
          false,
          undefined,
          angle,
        );
        if (rib(t) > y + 0.55)
          s.put(
            "box",
            "metal",
            x,
            (rib(t) + y + 0.42) * 0.5,
            p,
            0.024,
            rib(t) - y - 0.42,
            0.024,
            "#abb5b7",
          );
      }
      s.put("box", "metal", x, y + 0.27, p, 0.039, 0.41, 0.039, "#786a56");
      s.put(
        "box",
        "stone",
        x,
        y + 0.46,
        p,
        step * 1.07,
        0.052,
        0.06,
        "#faf5df",
        0,
        false,
        undefined,
        tilt,
      );
      s.put(
        "box",
        "lamp",
        x,
        y + 0.028,
        p + side * 0.056,
        step * 1.07,
        0.073,
        0.044,
        "#ffe3a6",
        0,
        false,
        undefined,
        tilt,
      );
      if (j % 5 === 1)
        s.put("oval", "lamp", x, y + 0.57, p, 0.102, 0.22, 0.102, "#fff4d5");
      if (j % 8 === 3)
        s.put(
          "box",
          "stone",
          x,
          (y - 0.49) / 2,
          p,
          0.17,
          y + 0.32,
          0.21,
          "#e7decd",
          0,
          false,
          undefined,
          tilt * 1.9,
        );
    }
  }
}

function plaza(s: District, z: number) {
  const x = plazaCenter.x;
  for (let j = 0; j < 6; j++) {
    const w = 10 - j * 1.1;
    s.put(
      "oval",
      "stone",
      x,
      -0.12 + j * 0.11,
      z,
      w,
      j === 0 ? 0.64 : 0.22,
      w,
      "#e2d5bd",
    );
    if (j > 0)
      s.put(
        "oval",
        "lamp",
        x,
        -0.032 + j * 0.11,
        z,
        w + 0.1,
        0.04,
        w + 0.1,
        "#ffdb99",
      );
  }
  s.put("oval", "metal", x, 0.55, z, 3.85, 0.086, 3.85, "#3d828c");
  s.put("oval", "stone", x, 0.66, z, 0.84, 0.3, 0.84, "#dfc796");
  for (let k = 0; k < 23; k++) {
    const a = (k * Math.PI * 2) / 23;
    s.put(
      "oval",
      "lamp",
      x + Math.sin(a) * 2.22,
      0.59,
      z + Math.cos(a) * 2.22,
      0.072,
      0.15,
      0.072,
      "#fff6d8",
    );
    if (k % 2) s.lamp(x + Math.sin(a) * 3.64, z + Math.cos(a) * 3.64, 0.27);
    if (k % 2 === 0)
      s.tree(x + Math.sin(a) * 4.36, z + Math.cos(a) * 4.36, 0.2, k + 11, 0.78);
  }
}

function quays(s: District, span: number) {
  for (const side of [-1, 1]) {
    for (let z = -span / 2; z < span / 2; z += 0.5) {
      const x = bank(z, side),
        edge = bend(z) + (side < 0 ? 8.34 : 23.66);
      const slope = bank(z + 0.25, side) - bank(z - 0.25, side);
      const angle = Math.atan2(slope, 0.5),
        len = Math.hypot(slope, 0.5);
      s.put(
        "box",
        "pavement",
        (x + edge) / 2,
        0.008,
        z,
        Math.abs(x - edge) + 0.14,
        0.182,
        0.505,
        "#d5c8b1",
      );
      s.put(
        "box",
        "stone",
        x,
        -0.19,
        z,
        0.27,
        0.64,
        len + 0.085,
        "#ac9985",
        angle,
      );
      s.put(
        "box",
        "lamp",
        x - side * 0.14,
        0.014,
        z,
        0.033,
        0.035,
        len + 0.068,
        "#ffdb95",
        angle,
      );
      if (side === -1 && span >= 80 && z > 24 && z < 34) continue;
      if (Math.abs((z % 32) - 8) < 1.25 || Math.abs((z % 32) + 24) < 1.25)
        continue;
      s.put(
        "box",
        "metal",
        x,
        0.34,
        z,
        0.032,
        0.029,
        len + 0.03,
        "#696460",
        angle,
      );
      s.put("box", "metal", x, 0.215, z, 0.029, 0.25, 0.029, "#494f52");
      const n = hash(side + ":" + z);
      if (z % 2 === 0) s.lamp(x + side * 0.28, z, 0.106);

      if (z % 4 === 0) s.tree(edge - side * 0.52, z, 0.1, n, 0.78);
      if (z % 8 === 2) bench(s, edge - side * 0.58, z, Math.PI / 2);
    }
  }
  for (let z = 8; z < span / 2 - 1; z += 16)
    if ((z - 8) % 32 === 0) bridge(s, z);
  for (let z = -24; z > -span / 2; z -= 32) bridge(s, z);
  if (span >= 80) {
    plaza(s, 29);
  }
}

function bench(s: District, x: number, z: number, yaw = 0) {
  s.put("box", "stone", x, 0.18, z, 0.64, 0.035, 0.145, "#a37751", yaw);
  s.put(
    "box",
    "stone",
    x - Math.sin(yaw) * 0.075,
    0.249,
    z - Math.cos(yaw) * 0.075,
    0.64,
    0.113,
    0.028,
    "#875332",
    yaw,
  );
  for (const side of [-1, 1])
    s.put(
      "box",
      "metal",
      x + side * 0.23 * Math.cos(yaw),
      0.137,
      z - side * 0.23 * Math.sin(yaw),
      0.034,
      0.09,
      0.125,
      "#39424a",
      yaw,
    );
}
function furnishings(s: District, x: number, z: number, n: number) {
  const north = z - 6.81;
  const cx = x + bend(north);
  // Stop shelters and benches sit behind the curb, clear of the through path.
  if (n % 3 === 0) {
    s.put("box", "metal", cx, 0.63, north, 1.74, 0.065, 0.46, "#516268");
    s.put("box", "lamp", cx, 0.592, north, 1.38, 0.025, 0.19, "#ffeac4");
    for (const k of [-1, 1])
      s.put(
        "box",
        "metal",
        cx + k * 0.76,
        0.37,
        north,
        0.046,
        0.54,
        0.31,
        "#465669",
      );
    bench(s, cx, north);
  } else bench(s, cx - 1, north);
  const sx = cx + 2;
  s.put("box", "metal", sx, 0.45, north, 0.036, 0.7, 0.036, "#576575");
  s.put("box", "stone", sx, 0.78, north, 0.44, 0.128, 0.04, "#26524c");
  for (const face of [-1, 1]) {
    s.put(
      "box",
      "stone",
      sx,
      0.782,
      north + face * 0.023,
      0.25,
      0.016,
      0.012,
      "#f3f5dd",
      0,
      true,
    );
    for (const branch of [-1, 1])
      s.put(
        "box",
        "stone",
        sx + 0.091,
        0.782 + branch * 0.024,
        north + face * 0.023,
        0.072,
        0.016,
        0.011,
        "#f3f5dd",
        0,
        true,
        undefined,
        -branch * 0.67,
      );
  }
  if (n % 3 === 0) {
    s.put(
      "box",
      "metal",
      cx - 0.663,
      0.38,
      north - 0.08,
      0.127,
      0.43,
      0.04,
      "#2c657b",
    );
    for (let line = 0; line < 4; line++)
      s.put(
        "box",
        "stone",
        cx - 0.663,
        0.51 - line * 0.035,
        north - 0.106,
        0.096,
        0.013,
        0.012,
        "#dddacf",
        0,
        true,
      );
  }
  for (const a of [-5, -2, 3, 5]) {
    const p = world(x + 6.76, z + a);
    s.tree(p.x, p.z, 0.1, n + a + 8, 0.73);
  }
  for (const side of [-1, 1]) {
    s.lamp(x + bend(z + 6.91) + side * 3.6, z + 6.91);
    s.lamp(x + bend(north) + side * 4.7, north);
  }
}
function markings(s: District, x: number, z: number) {
  for (let k = -5; k <= 5; k += 1.25) {
    const p = world(x + k, z + 8),
      q = world(x - 8, z + k);
    s.put(
      "box",
      "stone",
      p.x,
      0.007,
      p.z,
      0.52,
      0.009,
      0.024,
      "#f6ebc9",
      0,
      true,
    );
    s.put(
      "box",
      "stone",
      q.x,
      0.007,
      q.z,
      0.026,
      0.009,
      0.55,
      "#f6ebc9",
      Math.atan(bend(q.z + 0.5) - bend(q.z - 0.5)),
      true,
    );
  }
  for (const sign of [-1, 1]) {
    const u = x + sign * 6.12;
    for (let k = -3; k <= 3; k++) {
      const a = world(u, z + 8 + k * 0.207),
        b = world(x - 8 + k * 0.207, z + sign * 6.12);
      s.put("box", "stone", a.x, 0.01, a.z, 0.48, 0.011, 0.108, "#dddcd5");
      s.put(
        "box",
        "stone",
        b.x,
        0.01,
        b.z,
        0.103,
        0.011,
        0.46,
        "#dddcd5",
        Math.atan(bend(b.z + 0.5) - bend(b.z - 0.5)),
      );
    }
    for (const pole of [
      world(u - sign * 0.43, z + 6.945),
      world(x - 6.94, z + sign * 5.69),
    ]) {
      s.put(
        "box",
        "metal",
        pole.x,
        0.506,
        pole.z,
        0.039,
        0.82,
        0.039,
        "#3d4246",
      );
      s.put("box", "metal", pole.x, 0.875, pole.z, 0.15, 0.32, 0.15, "#282e32");
    }
  }
}
function streets(city: City, occupied: Set<string>) {
  const s = new District(),
    span = (city.r * 2 + 1) * 16;
  // Each logical block holds at most sixteen file parcels.
  for (let i = -city.r; i <= city.r; i++) {
    const x = block(i);
    s.put("street", "pavement", x, -0.29, 0, 16.01, 0.58, span, "#464953");
    if (i === 0 || i === 1)
      s.put(
        "street",
        "pavement",
        i === 0 ? 8.16 : 23.84,
        -0.29,
        0,
        0.35,
        0.58,
        span,
        "#464953",
      );
    for (let j = -city.r; j <= city.r; j++) {
      const z = j * 16,
        n = hash(x + "," + z);
      const park = !occupied.has(x / 16 + "," + j);
      s.put(
        "street",
        "pavement",
        x,
        0.049,
        z,
        14.35,
        0.1,
        14.35,
        park ? "#608141" : "#bfb9ac",
      );
      if (park) {
        const cx = x + bend(z);
        s.put("oval", "stone", cx, 0.129, z, 7, 0.055, 7, "#e8ddc7");
        s.put("box", "stone", cx, 0.122, z, 0.67, 0.03, 12.25, "#d2c3a1");
        s.put("box", "stone", cx, 0.122, z, 12.25, 0.032, 0.67, "#d2c3a1");
        s.put("oval", "metal", cx, 0.17, z, 4, 0.06, 4, "#599497");
        for (let k = 0; k < 9; k++) {
          const angle = k * 2.4,
            r = 4.4 + (hash(n + "/" + k) % 14) * 0.09;
          const p = z + Math.sin(angle) * r;
          s.tree(x + bend(p) + Math.cos(angle) * r, p, 0.1, n + k, 0.96);
        }
      }
      if ((i + j) % 3 === 0) {
        const bay = world(x + 3.36, z - 6.87);
        s.put(
          "box",
          "pavement",
          bay.x,
          0.101,
          bay.z,
          1.05,
          0.012,
          0.53,
          "#686b71",
        );
        for (const k of [-1, 1])
          s.put(
            "box",
            "stone",
            bay.x + k * 0.5,
            0.109,
            bay.z,
            0.018,
            0.007,
            0.5,
            "#eae5db",
          );
      }
      markings(s, x, z);
      furnishings(s, x, z, n);
    }
  }
  quays(s, span);
  // Irregular stands beyond the final street, kept clear of the open channel.
  for (let k = 0; k < Math.round(span * 4); k++) {
    const sign = k % 4 < 2 ? -1 : 1;
    const a = ((hash("edge" + k) % 1000) / 1000 - 0.5) * (span + 32);
    const b = (span * 0.5 + 1 + (hash("depth" + k) % 140) / 10) * sign;
    const x = k % 2 ? b + (b > 0 ? 16 : 0) + bend(a) : a + 8,
      z = k % 2 ? a : b;
    if (x > -0.9 && x < 38 && Math.abs(z) > span * 0.5) continue;
    const radius = 0.62 + (hash("crown" + k) % 85) / 100;
    s.put(
      "leaf",
      "foliage",
      x,
      0.36,
      z,
      radius,
      radius * 1.7,
      radius,
      ["#345d39", "#3f672d", "#1a4937"][k % 3],
      a,
    );
  }

  return [...s.batches.values()];
}

// Keep the current street grid and unchanged building parts independent of snapshot lifetime.
const buildings = new WeakMap<Lot, District>();
export function structure(f: Lot) {
  let district = buildings.get(f);
  if (!district) {
    district = new District();
    building(district, f);
    for (const b of district.batches.values())
      for (const p of b.parts) p.owner = f;
    buildings.set(f, district);
  }
  return district;
}
let grid: { key: string; batches: ReturnType<typeof streets> } | undefined;
export function generate(city: City) {
  const occupied = new Set(
    city.lots.map(
      (f) => Math.round((f.x - bend(f.z)) / 16) + "," + Math.round(f.z / 16),
    ),
  );

  const key = city.r + ":" + [...occupied].sort().join(";");
  if (grid?.key !== key) grid = { key, batches: streets(city, occupied) };
  const combined = new District();
  for (const batch of grid.batches)
    combined.batches.set(batch.shape + batch.finish + Number(batch.near), {
      ...batch,
      parts: batch.parts.slice(),
    });
  for (const f of city.lots)
    for (const [id, batch] of structure(f).batches) {
      const group = combined.batches.get(id);
      if (group) group.parts.push(...batch.parts);
      else combined.batches.set(id, { ...batch, parts: batch.parts.slice() });
    }
  return [...combined.batches.values()];
}
