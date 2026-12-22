import { hash, type Lot } from "./model.ts";
export type Shape = "box" | "soft" | "oval" | "leaf" | "disc" | "street";
export type Finish =
  | "stone"
  | "curtain"
  | "lamp"
  | "foliage"
  | "pavement"
  | "pool"
  | "contact"
  | "metal";
export type Part = {
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
  color: string;
  yaw: number;
  roll: number;
  file?: Lot;
  owner?: Lot;
};
export type Batch = {
  shape: Shape;
  finish: Finish;
  near: boolean;
  parts: Part[];
};
export class District {
  batches = new Map<string, Batch>();
  put(
    shape: Shape,
    finish: Finish,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: string,
    yaw = 0,
    near = false,
    file?: Lot,
    roll = 0,
  ) {
    const key = shape + finish + Number(near);
    let batch = this.batches.get(key);
    if (!batch) {
      batch = { shape, finish, near, parts: [] };
      this.batches.set(key, batch);
    }
    batch.parts.push({ x, y, z, w, h, d, color, yaw, roll, file });
  }
  shadow(x: number, z: number, y: number, w: number, d: number) {
    this.put("disc", "contact", x, y, z, w, 1, d, "#ffffff");
  }
  lamp(x: number, z: number, y = 0.1) {
    this.put("box", "metal", x, y + 0.53, z, 0.042, 1.06, 0.042, "#394148");
    this.put("oval", "lamp", x, y + 1.04, z, 0.144, 0.225, 0.144, "#fff2d7");
    this.put("disc", "pool", x, y + 0.014, z, 3.27, 1, 3.27, "#ffaa49");
  }
  tree(x: number, z: number, y: number, n: number, size = 1) {
    const h = size * (1.18 + (n % 21) * 0.038);
    const blossom = n % 13 === 0;
    const color = blossom
      ? "#e796ac"
      : ["#487534", "#779237", "#567c29", "#285d42", "#87a443"][n % 5];
    this.put(
      "box",
      "stone",
      x,
      y + h * 0.31,
      z,
      0.075 * h,
      0.66 * h,
      0.075 * h,
      "#604838",
    );
    this.shadow(x, z, y + 0.008, 1.55 * h, 1.55 * h);
    for (let j = 0; j < 5; j++) {
      const a = j * 2.4 + n,
        r = j === 0 ? 0 : h * 0.225;
      this.put(
        "leaf",
        "foliage",
        x + Math.cos(a) * r,
        y + h * (j ? 0.67 + 0.11 * Math.sin(a) : 0.86),
        z + Math.sin(a) * r,
        h * 0.29,
        h * (j ? 0.265 : 0.36),
        h * 0.28,
        color,
        a,
        j > 1,
      );
    }
  }
}

export const typologies = [
  "frame office",
  "drum",
  "setback",
  "curtain tower",
  "garden terraces",
  "fluted tower",
  "residential",
  "courtyard",
  "gallery",
  "market podium",
  "spire",
] as const;
export function archetype(f: Lot) {
  const k = (f.seed + hash(f.lang)) >>> 0;
  if (f.h >= 23) return 10;
  if (f.h > 9) return [0, 1, 3, 5, 2][k % 5];
  if (f.h > 4) return [2, 4, 6, 7, 9, 0, 5][k % 7];
  if (f.h > 2) return [7, 9, 4, 6, 1, 0][k % 6];
  return [8, 7, 9, 8][k % 4];
}
export function building(scene: District, f: Lot) {
  const { x, z, h, seed: s } = f;
  const kind = archetype(f);
  const slim = h > 12;
  const shape =
    kind === 1 || kind === 5
      ? "oval"
      : kind === 2 || kind === 4 || kind === 9
        ? "soft"
        : "box";
  const yaw = 0;
  const width = 1.94 + (s % 8) * 0.055,
    depth = 2.12;
  const stone = ["#e2d9c7", "#c7bfb4", "#efece0", "#a89988", "#e7e2d6"][s % 5];
  const metal = ["#637078", "#9a856b", "#515f69", "#a0a5a2"][(s >>> 6) % 4];
  const glass = [
    "#345365",
    "#253d51",
    "#41636f",
    "#4b5559",
    "#395969",
    "#54504b",
  ][hash(f.lang + s) % 6];
  // Work in a local footprint so the mullions and setbacks turn together.
  function add(
    type: Finish,
    y: number,
    w: number,
    height: number,
    d: number,
    color: string,
    dx = 0,
    dz = 0,
    form: Shape = shape,
    detail = false,
  ) {
    scene.put(
      form,
      type,
      x + dx * Math.cos(yaw) + dz * Math.sin(yaw),
      y,
      z + dz * Math.cos(yaw) - dx * Math.sin(yaw),
      w,
      height,
      d,
      color,
      yaw,
      detail,
      type === "curtain" ? f : undefined,
    );
  }
  scene.shadow(x, z, 0.108, width * 2.1, depth * 2.1);

  // Different structural profiles share the same street frontage and file ID.
  const stops =
    kind === 10
      ? [0.28, 0.76, 0.92, 1]
      : kind === 4
        ? [0.33, 0.57, 0.79, 1]
        : kind === 2
          ? [0.32, 0.73, 1]
          : kind === 9
            ? [0.38, 1]
            : kind === 7
              ? [0.46, 1]
              : slim && kind !== 3
                ? [0.59, 0.88, 1]
                : [1];
  const tiers = stops.length;
  let bottom = 0.1;
  for (let i = 0; i < tiers; i++) {
    const top = h * stops[i];
    const scale =
      kind === 4
        ? 1 - i * 0.135
        : kind === 10
          ? 1 - i * 0.16
          : kind === 9 && i
            ? 0.66
            : kind === 7 && i
              ? 0.41
              : 1 - i * 0.155;
    const w = width * scale,
      d = kind === 7 && i ? depth * 0.82 : depth * scale;
    const dx =
      kind === 7 && i
        ? width * 0.266
        : kind === 4
          ? i * 0.142
          : kind === 2
            ? -i * 0.14
            : 0;
    const height = top - bottom;
    const frame = kind === 0 || kind === 3 ? metal : stone;
    add("curtain", bottom + height / 2, w, height, d, glass, dx);
    add("stone", top, w + 0.14, 0.105, d + 0.14, frame, dx);
    add("metal", top - 0.1, w + 0.08, 0.08, d + 0.08, metal, dx);
    if (i < tiers - 1 || kind === 2)
      add("lamp", top - 0.066, w + 0.16, 0.032, d + 0.16, "#ffdfaf", dx);
    if (i < tiers - 1 && kind !== 7) {
      for (let j = -1; j <= 1; j++)
        add(
          "foliage",
          top + 0.14,
          0.18,
          0.145,
          0.18,
          "#5b802f",
          dx + (kind % 2 ? 1 : -1) * w * 0.39,
          j * d * 0.26,
          "leaf",
          true,
        );
    }
    if (kind === 7 && i) {
      // A second wing flanks the planted courtyard on the shared podium.
      add(
        "curtain",
        bottom + height * 0.39,
        w,
        height * 0.78,
        d,
        glass,
        -dx,
        0,
        "box",
      );
      add(
        "stone",
        bottom + height * 0.78,
        w + 0.09,
        0.092,
        d + 0.08,
        stone,
        -dx,
        0,
        "box",
      );
      add(
        "stone",
        bottom + height * 0.31,
        width * 0.5,
        0.14,
        0.42,
        stone,
        0,
        -0.42,
        "box",
      );
    }
    if (kind === 9 && !i) {
      for (let k = -2; k <= 2; k++) {
        add(
          "stone",
          bottom + height * 0.5,
          0.084,
          height,
          d + 0.17,
          "#b28763",
          k * 0.43,
          0,
          "box",
        );
      }
      add("metal", top - 0.01, w + 0.18, 0.095, d + 0.48, "#976640");
    }
    if (kind === 8) {
      for (const side of [-1, 1]) {
        add(
          "stone",
          top + 0.15,
          0.12,
          0.33,
          d + 0.02,
          stone,
          side * w * 0.44,
          0,
          "box",
        );
        add(
          "metal",
          top + 0.31,
          w * 0.28,
          0.07,
          d + 0.05,
          "#956c48",
          side * w * 0.34,
          0,
          "box",
        );
      }
      for (let k = 0; k < 5; k++)
        add(
          "metal",
          top + 0.29,
          0.17,
          0.025,
          d * 0.65,
          "#35495b",
          (k - 2) * 0.204,
          0,
          "box",
          true,
        );
    }
    if (kind === 10) {
      for (const side of [-1, 1]) {
        add(
          "metal",
          bottom + height * 0.565,
          0.115,
          height * 1.13,
          d + 0.12,
          "#d2b583",
          side * w * 0.41,
          0,
          "box",
        );
        add(
          "lamp",
          bottom + height * 0.5,
          0.022,
          height,
          d + 0.128,
          "#fff2dd",
          side * w * 0.41,
          0,
          "box",
        );
      }
    }
    // Recessed ribbons, stacked balconies, vertical fins and projecting cores.
    if (kind === 1 || kind === 4 || kind === 6) {
      const interval = kind === 4 ? 0.76 : kind === 1 ? 1.22 : 0.86;
      for (let y = bottom + 0.63; y < top - 0.26; y += interval) {
        add("stone", y, w + 0.29, 0.083, d + 0.29, stone, dx);
        add(
          "metal",
          y + 0.115,
          w + 0.255,
          0.026,
          d + 0.255,
          metal,
          dx,
          0,
          shape,
          true,
        );
      }
    } else if (shape !== "oval") {
      const ribs = kind === 3 ? 6 : kind === 2 ? 3 : 2;
      for (let j = 0; j < ribs; j++) {
        const px = w * 0.81 * (j / (ribs - 1) - 0.5);
        add(
          "stone",
          bottom + height / 2,
          kind === 0 ? 0.18 : 0.062,
          height,
          d + 0.12,
          kind === 3 ? metal : stone,
          dx + px,
          0,
          "box",
          j > 0 && j < ribs - 1,
        );
      }
      for (const side of [-1, 1])
        add(
          "stone",
          bottom + height / 2,
          w + 0.09,
          height,
          kind === 0 ? 0.44 : 0.11,
          stone,
          dx,
          side * d * 0.28,
          "box",
        );
    } else {
      for (let j = 0; j < 10; j++) {
        const a = (j * Math.PI) / 5;
        add(
          "metal",
          bottom + height / 2,
          0.053,
          height,
          0.053,
          metal,
          dx + Math.cos(a) * w * 0.5,
          Math.sin(a) * d * 0.5,
          "box",
          true,
        );
      }
    }
    if (i === 0) {
      add("stone", 0.118, w + 0.19, 0.038, d + 0.16, stone);
      add("metal", 0.35, 0.51, 0.46, 0.074, "#34454d", 0, 1.085, "box");
      for (const side of [-1, 1]) {
        add(
          "stone",
          0.348,
          0.035,
          0.444,
          0.067,
          stone,
          side * 0.24,
          1.135,
          "box",
        );
        add(
          "metal",
          0.333,
          0.013,
          0.142,
          0.032,
          "#e7b686",
          side * 0.04,
          1.14,
          "box",
          true,
        );
      }
      add("lamp", 0.552, 0.45, 0.038, 0.042, "#ffdf9d", 0, 1.142, "box");
      add("stone", 0.106, 0.62, 0.012, 0.67, "#d6cdbb", 0, 1.36, "box");

      add("metal", 0.67, w * 0.61, 0.065, 0.53, metal, 0, d * 0.49, "box");
      add("lamp", 0.63, w * 0.55, 0.027, 0.4, "#ffedc9", 0, d * 0.49, "box");
      for (const k of [-1, 1])
        add(
          "stone",
          0.39,
          0.054,
          0.54,
          0.054,
          stone,
          k * w * 0.26,
          d * 0.54,
          "box",
          true,
        );
    }
    if (i === tiers - 1) {
      add(
        "stone",
        top + 0.065,
        w * 0.93,
        0.049,
        d * 0.93,
        kind % 2 ? "#638236" : "#747c7c",
        dx,
      );
      if (kind !== 8 && (s % 3 !== 0 || slim)) {
        add(
          "metal",
          top + 0.22,
          w * 0.53,
          0.3,
          d * 0.45,
          metal,
          dx,
          -0.11,
          "box",
        );
        for (let j = 0; j < 3; j++) {
          add(
            "stone",
            top + 0.42,
            0.19,
            0.11,
            0.23,
            stone,
            dx + (j - 1) * 0.24,
            -0.1,
            "box",
            true,
          );
          add(
            "metal",
            top + 0.49,
            0.13,
            0.025,
            0.13,
            "#263340",
            dx + (j - 1) * 0.24,
            -0.1,
            "oval",
            true,
          );
        }
      }
      if (kind % 2 && kind !== 7)
        for (let j = -1; j <= 1; j++)
          add(
            "foliage",
            top + 0.24,
            0.21,
            0.18,
            0.21,
            "#618436",
            dx + j * w * 0.23,
            d * 0.3,
            "leaf",
          );
      if (kind === 0 || kind === 2) {
        for (const k of [-1, 1])
          add(
            "stone",
            top + 0.29,
            0.058,
            0.51,
            d * 0.86,
            stone,
            dx + k * w * 0.41,
            0,
            "box",
            true,
          );
        for (let m = -2; m <= 2; m++)
          add(
            "metal",
            top + 0.56,
            w * 0.96,
            0.039,
            0.09,
            metal,
            dx,
            m * d * 0.21,
            "box",
            true,
          );
      }
      if (slim) {
        const mast = h > 23 ? 3.2 : 1 + (s % 5) * 0.21;
        add("metal", top + 0.59, w * 0.54, 1.05, d * 0.52, metal, dx);
        add("curtain", top + 0.91, w * 0.4, 1.45, d * 0.39, glass, dx);
        add(
          "metal",
          top + mast / 2 + 1.3,
          0.044,
          mast,
          0.044,
          "#a6a29b",
          dx,
          0,
          "box",
        );
        for (const k of [-1, 1])
          add(
            "metal",
            top + 0.83,
            0.061,
            1.88,
            0.07,
            stone,
            dx + k * w * 0.2,
            0,
            "box",
          );
      }
    }
    bottom = top;
  }
}
