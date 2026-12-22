// An axonometric study of a sample of the built-in demo. Drawn once per view.
import { demo, hash } from "../city/model";

export const landmark = demo.files.find((f) => f.path === "src/activity15.ts")!;
const entry = demo.files[0];
const unit = 27;
const project = (x: number, z: number, h = 0) =>
  [430 + (x - z) * unit, 419 + (x + z) * 12.6 - h * unit] as const;
type Point = ReturnType<typeof project>;
type Site = { x: number; z: number; path: string; size: number; park: boolean };
export type Study = "files" | "folders" | "imports";
export function drawPlan(canvas: HTMLCanvasElement, study: Study) {
  const c = canvas.getContext("2d");
  if (!c) return;
  const ctx = c;
  const scale = canvas.width / 860;
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.clearRect(0, 0, 860, 680);
  ctx.lineJoin = "round";
  let seed = 493;
  const rand = () =>
    (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  const ink = "#47463f",
    paper = "#faf9f3",
    light = "#f1f0e8",
    pale = "#deded4",
    shadow = "#acb0aa",
    color = "#fa5625";
  function path(
    points: Point[],
    fill = "",
    stroke = ink,
    width = 0.65,
    close = true,
  ) {
    ctx.beginPath();
    for (const [x, y] of points) ctx.lineTo(x, y);
    if (close) ctx.closePath();
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = width;
      ctx.stroke();
    }
  }
  function line(a: Point, b: Point, stroke = ink, width = 0.6) {
    path([a, b], "", stroke, width, false);
  }
  function dot([x, y]: Point, r: number, fill: string, stroke = "", w = 0.6) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, 2 * Math.PI);
    ctx.fillStyle = fill;
    ctx.fill();
    if (stroke) {
      ctx.lineWidth = w;
      ctx.strokeStyle = stroke;
      ctx.stroke();
    }
  }
  function slab(
    x: number,
    z: number,
    w: number,
    d: number,
    y: number,
    fill: string,
    stroke = ink,
    l = 0.55,
  ) {
    path(
      [
        project(x, z, y),
        project(x + w, z, y),
        project(x + w, z + d, y),
        project(x, z + d, y),
      ],
      fill,
      stroke,
      l,
    );
  }
  function box(
    x: number,
    z: number,
    w: number,
    d: number,
    base: number,
    h: number,
    top = paper,
    left = light,
    right = shadow,
    edge = ink,
    weight = 0.65,
  ) {
    const y = base + h;
    const a = project(x, z + d, y),
      b = project(x + w, z + d, y),
      e = project(x + w, z, y),
      f = project(x + w, z + d, base);
    path([a, b, f, project(x, z + d, base)], left, edge, weight);
    path([b, e, project(x + w, z, base), f], right, edge, weight);
    slab(x, z, w, d, y, top, edge, weight);
  }
  // Survey lines pass beneath the model and extend to the edge of the sheet.
  for (let i = -20; i <= 20; i++) {
    const x = i * 1.125;
    line(project(-23, x), project(23, x), "#87897943", 0.48);
    line(project(x, -23), project(x, 23), "#87897943", 0.48);
  }
  for (const x of [-7.65, -0.9, 1.35, 3.15, 7.65]) {
    line(project(x, -20), project(x, 20), "#98948494", 0.72);
    line(project(-20, x), project(20, x), "#98948494", 0.72);
  }
  const min = -7.65,
    front = 6.75,
    river = 1.35;
  const blockX = (i: number) => min + i * 2.25 + (i > 3 ? 1.8 : 0);
  // Cast shadows, solid plinth and canal.
  ctx.save();
  ctx.shadowColor = "#4d473e42";
  ctx.shadowOffsetY = 14 * scale;
  ctx.shadowOffsetX = 7 * scale;
  ctx.shadowBlur = 26 * scale;
  slab(min, -front, 15.3, 13.5, -0.32, shadow, "");
  ctx.restore();
  box(min, -front, 15.3, 13.5, -0.44, 0.28, "#adbec0", pale, shadow);
  for (let i = 0; i < 415; i++) {
    const x = river + rand() * 1.45,
      z = rand() * 13.5 - front;
    line(
      project(x, z, -0.16),
      project(x + 0.05 + rand() * 0.32, z, -0.16),
      rand() > 0.47 ? "#ffffffbf" : "#52696c99",
      0.6,
    );
  }
  for (const [x, w] of [
    [min, 9],
    [3.15, 4.5],
  ]) {
    box(x, -front, w, 13.5, -0.16, 0.18, "#d0d1c9", light, shadow);
    for (let j = 0; j < 6; j++) {
      const z = -front + 2.25 * j;
      for (let k = 0; k <= 8; k++) {
        const xx = x + (k * w) / 8;
        line(project(xx, z), project(xx + 0.07, z), paper, 1.2);
      }
    }
  }
  const sites: Site[] = [];
  const localFiles = demo.files.slice(16, 64);
  const others = demo.files.slice(64);
  let cursor = 0;
  for (let i = 0; i < 6; i++)
    for (let j = 0; j < 6; j++) {
      const x = blockX(i),
        z = -front + j * 2.25;
      box(
        x + 0.18,
        z + 0.18,
        1.89,
        1.89,
        0.02,
        0.055,
        light,
        paper,
        shadow,
        ink,
        0.48,
      );
      for (let n = 0; n < 4; n++) {
        const a = x + 0.66 + (n % 2) * 0.93,
          b = z + 0.66 + Math.floor(n / 2) * 0.93;
        const core = i === 3 && j === 2;
        const file = core
          ? [landmark, demo.files[2], demo.files[5], entry][n]
          : (i === 2 || i === 3) && j >= 1 && j <= 4
            ? localFiles[cursor++]
            : others[(i * 6 + j) * 4 + n];
        const park =
          !core &&
          ((i === 4 && j === 3) || (i === 1 && j === 4) || rand() < 0.11);
        sites.push({ x: a, z: b, path: file.path, size: file.size, park });
      }
      for (let k = 0; k < 5; k++) {
        const offset = 0.57 + k * 0.08;
        line(
          project(x + offset, z - 0.124),
          project(x + offset, z + 0.124),
          paper,
          1.3,
        );
        line(
          project(x - 0.124, z + offset),
          project(x + 0.124, z + offset),
          paper,
          1.3,
        );
      }
    }
  const links: Point[] = [];
  let target: Point = project(0, 0);
  const tree = (x: number, z: number) => {
    const p = project(x, z, 0.33 + rand() * 0.16),
      r = 2.5 + rand() * 3;
    line(project(x, z, 0.08), p, ink, 0.9);
    dot(p, r, rand() > 0.5 ? "#949e88" : "#c1c4af", ink);
    dot([p[0] - r * 0.22, p[1] - r * 0.2], r * 0.65, "#e2e3d48c");
    for (let i = 0; i < 5; i++)
      dot(
        [p[0] + rand() * r * 0.65, p[1] + (rand() - 0.3) * r],
        0.6,
        "#51574d88",
      );
  };
  function tower(site: Site) {
    const { x, z, path: name, size } = site;
    if (site.park) {
      slab(x - 0.38, z - 0.38, 0.76, 0.76, 0.08, "#d2d6c4", "#aaa");
      for (let i = 0; i < 8; i++)
        tree(x + (rand() - 0.5) * 0.72, z + (rand() - 0.5) * 0.72);
      return;
    }
    const main = name === landmark.path,
      core = name.startsWith("src/");
    const accent =
      study === "files"
        ? main
        : study === "folders"
          ? core
          : core && name.endsWith("00.ts");
    const w = main ? 0.86 : 0.53 + rand() * 0.31,
      d = main ? 0.86 : 0.55 + rand() * 0.29;
    const style = hash(name) % 5;
    const height = main
      ? 10.8
      : 0.45 + Math.pow(size / landmark.size, 0.88) * 8.9;
    const detail = accent ? "#9e361c" : ink;
    const cap = accent ? "#ff9260" : paper;
    const l = accent ? "#ff713d" : style === 2 ? "#d6d9d5" : light;
    const r = accent ? "#e84418" : style === 2 ? "#858f8e" : shadow;
    let base = 0.08;
    const tiers = main ? 3 : height > 2.45 && style !== 2 ? 2 : 1;
    for (let t = 0; t < tiers; t++) {
      const inset = t * 0.072;
      const width = w - inset * 2,
        depth = d - inset * 2,
        u = x - width / 2,
        v = z - depth / 2;
      const h =
        tiers === 1
          ? height
          : main
            ? [5.35, 3.75, 1.7][t]
            : height * (t === 0 ? 0.7 : 0.3);
      box(u, v, width, depth, base, h, cap, l, r, detail);
      const floors = Math.max(1, Math.round(h / 0.21));
      for (let face = 0; face < 2; face++) {
        const frontPoint = (offset: number, level: number) =>
          face
            ? project(u + width, v + depth * offset, level)
            : project(u + width * offset, v + depth, level);
        const tone = accent
          ? face
            ? "#882408"
            : "#b03715"
          : face
            ? "#424946"
            : "#696f6a";
        const vertical = main || style === 1 || style === 4;
        for (let k = 0; k < floors; k++) {
          const y = base + ((k + 0.55) * h) / floors;
          if (style === 0 && !main) {
            for (let col = 0; col < 4; col++) {
              line(
                frontPoint(0.1 + col * 0.215, y),
                frontPoint(0.21 + col * 0.215, y),
                tone,
                1.85,
              );
            }
          } else {
            line(
              frontPoint(0.06, y),
              frontPoint(0.94, y),
              tone,
              vertical ? 0.45 : 1.85,
            );
          }
        }
        const count = main ? 8 : 6;
        if (style !== 0 || main)
          for (let k = 1; k < count; k++) {
            line(
              frontPoint(k / count, base + 0.05),
              frontPoint(k / count, base + h - 0.06),
              vertical ? tone : l,
              vertical ? 1.12 : 0.63,
            );
          }
      }
      base += h;
      box(
        u - 0.018,
        v - 0.018,
        width + 0.036,
        depth + 0.036,
        base,
        0.055,
        cap,
        l,
        r,
        detail,
        0.5,
      );
      base += 0.055;
      if (t === tiers - 1) {
        slab(
          u + 0.08,
          v + 0.08,
          width - 0.16,
          depth - 0.16,
          base,
          accent ? color : pale,
          detail,
          0.45,
        );
        box(x - 0.105, z - 0.1, 0.25, 0.19, base, 0.1, cap, l, r, detail, 0.45);
        if (main || height > 3) {
          line(
            project(x, z, base + 0.1),
            project(x, z, base + (main ? 0.84 : 0.44)),
            detail,
            1,
          );
          line(
            project(x + 0.1, z, base + 0.1),
            project(x + 0.1, z, base + 0.32),
            detail,
            0.7,
          );
        }
      }
    }
    if (core) {
      const tip = project(x, z, base + 0.2);
      if (name === entry.path) target = tip;
      if (main || name === demo.files[2].path || name === demo.files[5].path)
        links.push(tip);
    }
    if (rand() < 0.46) tree(x - 0.36, z + 0.42);
  }
  for (const s of sites.sort((a, b) => a.x + a.z - b.x - b.z)) {
    slab(s.x - 0.33, s.z - 0.36, 1.05, 0.76, 0.08, "#64665e28", "");
  }
  function bridge(z: number) {
    box(1.32, z - 0.17, 1.86, 0.34, 0.04, 0.15, pale, light, shadow);
    for (const a of [z - 0.17, z + 0.17]) {
      for (let j = 0; j <= 10; j++) {
        const x = 1.32 + (1.86 * j) / 10;
        line(
          project(x, a, 0.19),
          project(x, a, 0.19 + 0.44 * Math.sin((j / 10) * Math.PI)),
          ink,
          0.75,
        );
      }
      path(
        Array.from({ length: 31 }, (_, j) =>
          project(
            1.32 + (1.86 * j) / 30,
            a,
            0.2 + 0.44 * Math.sin((j / 30) * Math.PI),
          ),
        ),
        "",
        ink,
        1.65,
        false,
      );
    }
  }
  const bridges = [-4.5, 0, 4.5];
  for (const site of sites) {
    while (bridges.length && site.x + site.z > 2.25 + bridges[0])
      bridge(bridges.shift()!);
    tower(site);
  }
  if (study === "imports")
    for (const start of links) {
      ctx.beginPath();
      ctx.moveTo(...start);
      ctx.bezierCurveTo(
        start[0] + 94,
        start[1] - 70,
        target[0] + 95,
        target[1] - 112,
        ...target,
      );
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.5;
      ctx.stroke();
      for (const p of [start, target]) dot(p, 4, color, paper, 1.4);
    }
}
