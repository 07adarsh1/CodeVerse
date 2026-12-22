import * as T from "three";
import { useFrame } from "@react-three/fiber";
import { useMemo, useEffect, useLayoutEffect } from "react";
import { night, useStore } from "../state";
import {
  activity,
  boat,
  drive,
  fleet,
  signal,
  canCross,
  type Car,
} from "./mobility";
import { crowd, stroll, type Walker } from "./walkers";
import { block, world, type Point } from "./urban";
import type { City } from "./model";

// Each pool has one draw per primitive type, even for articulated crowds.
// All transforms are computed in local space around an entity's heading.
function pool(geometry: T.BufferGeometry, capacity: number, lit = false) {
  const mesh = new T.InstancedMesh(
    geometry,
    lit
      ? new T.MeshBasicMaterial({ toneMapped: false })
      : new T.MeshStandardMaterial({ roughness: 0.68 }),
    capacity,
  );
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.count = 0;
  mesh.receiveShadow = !lit;
  const pose = new T.Object3D(),
    color = new T.Color();
  let x = 0,
    y = 0,
    z = 0,
    heading = 0,
    sin = 0,
    cos = 1;
  return {
    mesh,
    origin(p: Point, h: number, yaw: number) {
      x = p.x;
      y = h;
      z = p.z;
      heading = yaw;
      sin = Math.sin(yaw);
      cos = Math.cos(yaw);
    },
    draw(
      dx: number,
      dy: number,
      dz: number,
      w: number,
      h: number,
      d: number,
      c: string,
      pitch = 0,
      roll = 0,
    ) {
      if (mesh.count >= capacity) return;
      pose.position.set(
        x + dx * cos + dz * sin,
        y + dy,
        z + dz * cos - dx * sin,
      );
      pose.rotation.set(pitch, heading, roll, "YXZ");
      pose.scale.set(w, h, d);
      pose.updateMatrix();
      mesh.setMatrixAt(mesh.count, pose.matrix);
      mesh.setColorAt(mesh.count++, color.set(c));
    },
    flush() {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    },
    dispose() {
      mesh.dispose();
      mesh.geometry.dispose();
      mesh.material.dispose();
    },
  };
}

const paint = [
  "#ccd1d0",
  "#565e6b",
  "#d8cbbb",
  "#8a4136",
  "#456270",
  "#eff1ec",
  "#39504c",
  "#b6a387",
];
const fabric = [
  "#c19d7a",
  "#ac6355",
  "#53748b",
  "#eee8de",
  "#35545c",
  "#909987",
  "#6b6769",
  "#263844",
];
const skin = ["#865c42", "#dbac8d", "#e6b894", "#ab7957", "#6c4833"];
function cabin() {
  // Side elevation in normalized length/height coordinates. The two
  // angled end panels form a raked windscreen and a shorter rear window.
  const outline = new T.Shape();
  outline.moveTo(-0.5, -0.5);
  outline.lineTo(-0.22, 0.5);
  outline.lineTo(0.295, 0.5);
  outline.lineTo(0.5, -0.5);
  outline.closePath();
  const g = new T.ExtrudeGeometry(outline, { depth: 1, bevelEnabled: false });
  g.translate(0, 0, -0.5);
  return g.rotateY(Math.PI / 2);
}
function population(city: City) {
  const cars = fleet(city),
    radius = city.r;
  let people = crowd(city);
  const boxes = pool(new T.BoxGeometry(), 14500);
  const rounds = pool(new T.SphereGeometry(0.5, 8, 6), 5800);
  const wheels = pool(
    new T.CylinderGeometry(0.5, 0.5, 1, 10).rotateZ(Math.PI / 2),
    2100,
  );
  const lights = pool(new T.BoxGeometry(), 8000, true);
  const glass = pool(cabin(), 670);
  const contact = pool(new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), 1550);
  const shade = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    vertexShader:
      "varying vec2 p;void main(){p=uv;gl_Position=projectionMatrix*viewMatrix*instanceMatrix*vec4(position,1.);}",
    fragmentShader:
      "varying vec2 p;void main(){gl_FragColor=vec4(.018,.023,.029,.78*(1.-smoothstep(.16,.51,length(p-.5))));}",
  });
  contact.mesh.material.dispose();
  Object.assign(contact.mesh, { material: shade });
  const pools = [boxes, rounds, wheels, lights, glass, contact];
  const box = boxes.draw,
    oval = rounds.draw,
    bulb = lights.draw;
  const cameraPos = new T.Vector3(),
    matrix = new T.Matrix4(),
    frustum = new T.Frustum(),
    bounds = new T.Sphere(new T.Vector3(), 2);
  const parked: Car[] = [];
  const signals: { p: Point; vertical: boolean }[] = [];
  for (let i = -city.r; i <= city.r; i++)
    for (let j = -city.r; j <= city.r; j++) {
      const x = block(i),
        z = 16 * j;
      for (const k of [-1, 1]) {
        signals.push(
          { p: world(x + k * 5.69, z + 6.945), vertical: false },
          { p: world(x - 6.94, z + k * 5.69), vertical: true },
        );
      }
      if ((i + j) % 3 === 0)
        parked.push({
          ...cars[0],
          id: parked.length,
          kind: 0,
          length: 0.63,
          yaw: Math.PI / 2,
          ...world(x + 3.36, z - 6.87),
        });
    }
  function origin(p: Point, h: number, angle: number) {
    for (const group of pools) group.origin(p, h, angle);
  }
  function visible(p: Point) {
    bounds.center.set(p.x, 0.45, p.z);
    return frustum.intersectsSphere(bounds);
  }
  let elapsed = 0,
    acc = 0,
    last = -1;
  function vehicle(c: Car, detail: boolean, park = false) {
    const bus = c.kind === 3,
      truck = c.kind === 4,
      taxi = c.kind === 2;
    const d = c.length,
      w = bus || truck ? 0.345 : 0.295;
    const color = taxi
      ? "#d19b3d"
      : truck
        ? "#d6d1c5"
        : bus
          ? "#66878a"
          : paint[c.id % 8];
    const roof = bus ? 0.447 : truck ? 0.391 : c.kind === 1 ? 0.31 : 0.266;
    origin(c, park ? 0.1 : 0.012, c.yaw);
    contact.draw(0, 0.004, 0, w * 1.62, 1, d * 1.38, "#000");
    const tall = bus || truck;
    const body = tall ? 0.203 : 0.158;
    box(0, (body + 0.058) / 2, 0, w, body - 0.058, d, color);
    if (tall)
      box(0, (roof + body) / 2, 0, w * 0.95, roof - body, d * 0.957, "#233b4b");
    else
      glass.draw(
        0,
        (body + roof) * 0.5,
        -0.027,
        w * 0.928,
        roof - body,
        d * 0.755,
        "#243845",
      );
    box(0, roof, -d * 0.055, w * 0.915, 0.018, d * (tall ? 0.96 : 0.41), color);
    if (truck) box(0, 0.278, -0.118, w + 0.006, 0.31, 0.603, color);
    if (detail) {
      for (const k of [-1, 1]) {
        box(0, 0.08, k * d * 0.504, w * 0.99, 0.042, 0.018, "#35383b");
        box(0, 0.114, k * d * 0.509, 0.093, 0.035, 0.013, "#dfddcb");
        box(k * w * 0.542, body + 0.023, d * 0.16, 0.061, 0.024, 0.04, color);
        box(k * w * 0.493, 0.13, -0.02, 0.012, 0.009, 0.088, "#444849");
        if (k === 1) box(0, 0.119, d * 0.505, w * 0.4, 0.046, 0.01, "#222931");
        if (!tall)
          for (const end of [-1, 1])
            box(
              k * w * 0.461,
              (roof + body) * 0.5,
              end * d * 0.216 - 0.03,
              0.014,
              roof - body,
              0.022,
              color,
              -end * 0.71,
            );
      }
    }
    if (taxi) box(0, roof + 0.03, 0, 0.114, 0.037, 0.052, "#fff4bc");
    if (detail) {
      for (const k of [-1, 1]) {
        for (const wheel of [-1, 1]) {
          wheels.draw(
            k * w * 0.465,
            0.065,
            d * wheel * 0.322,
            0.056,
            0.125,
            0.125,
            "#212328",
          );
          wheels.draw(
            k * w * 0.51,
            0.065,
            d * wheel * 0.322,
            0.037,
            0.067,
            0.067,
            "#9d9fa1",
          );
        }
        box(
          k * w * 0.464,
          (roof + body) * 0.5,
          -0.03,
          0.014,
          roof - body,
          0.016,
          color,
        );
        if (bus)
          for (let a = -2; a <= 2; a++)
            box(k * w * 0.458, 0.312, a * 0.19, 0.019, 0.24, 0.024, color);
      }
    }
    if (park) return;
    for (const k of [-1, 1]) {
      bulb(
        k * w * 0.317,
        0.139,
        d * 0.502,
        0.065,
        0.034,
        0.023,
        night.value > 0.46 ? "#fff1c4" : "#a3b0b2",
      );
      bulb(
        k * w * 0.32,
        0.143,
        -d * 0.501,
        0.064,
        0.039,
        0.024,
        c.braking ? "#ff3622" : night.value > 0.4 ? "#ad3724" : "#672620",
      );
    }
    if (c.turning && elapsed % 0.88 < 0.44)
      for (const k of [-1, 1])
        bulb(-w * 0.46, 0.16, d * k * 0.483, 0.048, 0.052, 0.041, "#ffb73d");
  }
  function person(p: Walker, detail: boolean) {
    const sitting = p.role === "seat",
      h = sitting ? -0.049 : 0;
    const stride = p.walking ? Math.sin(p.stride) : 0;
    const shirt = fabric[(p.id * 3) % fabric.length],
      face = skin[p.id % 5];
    const breath = 0.003 * Math.sin(elapsed * 2 + p.id);
    origin(p, p.ground, p.yaw);
    contact.draw(0, 0.004, 0, 0.29, 1, 0.24, "#000");
    if (!detail) {
      box(0, 0.132 + h, 0, 0.068, 0.216, 0.061, shirt);
      box(0, 0.26 + h, 0, 0.045, 0.053, 0.046, face);
      return;
    }
    oval(0, 0.18 + h + breath, 0, 0.078, 0.119, 0.056, shirt);
    oval(0, 0.139 + h, 0, 0.067, 0.043, 0.055, "#333a41");
    oval(0, 0.23 + h, 0, 0.029, 0.043, 0.028, face);
    oval(0, 0.256 + h + breath, 0.024, 0.012, 0.011, 0.009, face);
    oval(0, 0.258 + h + breath, 0, 0.046, 0.058, 0.05, face);
    oval(
      0,
      0.276 + h + breath,
      -0.006,
      0.051,
      0.034,
      0.05,
      p.id % 4 ? "#372b27" : "#78593c",
    );
    for (const sign of [-1, 1]) {
      const a = sign * stride * 0.57;
      // Two-link legs follow the hip. Flex the knee on the return stride.
      const thigh = sitting ? 1.48 : a + 0.08;
      const shin = sitting
        ? 0
        : a -
          0.12 -
          Math.max(0, -sign * Math.cos(p.stride)) * (p.walking ? 0.38 : 0);
      const kneeY = 0.139 + h - 0.062 * Math.cos(thigh),
        kneeZ = 0.062 * Math.sin(thigh);
      oval(
        sign * 0.02,
        (0.139 + h + kneeY) / 2,
        kneeZ / 2,
        0.034,
        0.082,
        0.036,
        "#303944",
        -thigh,
      );
      oval(
        sign * 0.02,
        kneeY - 0.031 * Math.cos(shin),
        kneeZ + 0.031 * Math.sin(shin),
        0.027,
        0.077,
        0.027,
        "#333a41",
        -shin,
      );
      oval(
        sign * 0.02,
        kneeY - 0.062 * Math.cos(shin),
        kneeZ + 0.062 * Math.sin(shin) + 0.009,
        0.031,
        0.022,
        0.052,
        "#342f2e",
      );
      const swing = sitting ? 0.65 : -a * 0.78 + breath * 8;
      oval(
        sign * 0.042,
        0.21 + h - 0.027 * Math.cos(swing),
        0.027 * Math.sin(swing),
        0.028,
        0.074,
        0.032,
        shirt,
        -swing,
      );
      oval(
        sign * 0.043,
        0.21 + h - 0.081 * Math.cos(swing),
        0.081 * Math.sin(swing) + 0.005,
        0.021,
        0.064,
        0.023,
        p.id % 2 ? shirt : face,
        -swing - 0.15,
      );
      oval(
        sign * 0.042,
        0.21 + h - 0.108 * Math.cos(swing),
        0.108 * Math.sin(swing),
        0.021,
        0.031,
        0.023,
        face,
      );
    }
  }
  function render(camera: T.Camera, dt: number, low: boolean) {
    const opts = useStore.getState();
    const step = low ? 1 / 20 : 1 / 40;
    acc += Math.min(dt, 0.16);
    const demand = activity(opts.time);
    while (acc >= step) {
      elapsed += step;
      acc -= step;
      const crossings = people.filter(
        (w) => w.role === "cross" && w.active && w.ground < 0.05,
      );
      drive(cars, elapsed, step, opts.traffic * demand.traffic, crossings);
      stroll(
        people,
        cars,
        elapsed,
        step,
        opts.pedestrians * demand.people,
        opts.time,
      );
    }
    if (last === elapsed) return;
    last = elapsed;
    cameraPos.copy(camera.position);
    matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(matrix);
    for (const batch of pools) batch.mesh.count = 0;
    const near = (p: Point) =>
      Math.hypot(p.x - cameraPos.x, p.z - cameraPos.z, cameraPos.y) <
      (low ? 10 : 23);
    for (const c of cars) if (c.active && visible(c)) vehicle(c, near(c));
    for (const c of parked) if (visible(c)) vehicle(c, near(c), true);
    for (const p of people)
      if (p.active && !p.inside && visible(p)) person(p, near(p));
    for (const { p, vertical } of signals) {
      if (!visible(p)) continue;
      const aspect = signal(elapsed, vertical);
      origin(p, 0, vertical ? 0 : Math.PI / 2);
      for (const k of [-1, 1]) {
        bulb(
          0,
          aspect === "red" ? 0.974 : aspect === "green" ? 0.78 : 0.878,
          0.077 * k,
          0.071,
          0.075,
          0.018,
          aspect === "red"
            ? "#ff5237"
            : aspect === "amber"
              ? "#ffbd46"
              : "#74be84",
        );
        if (near(p))
          bulb(
            0.078 * k,
            0.79,
            0,
            0.013,
            0.062,
            0.042,
            canCross(elapsed) ? "#c2f0ce" : "#db443b",
          );
      }
    }
    if (opts.boats)
      for (let i = 0; i < 2; i++) {
        const b = boat(elapsed, i, radius);
        if (!b.visible) continue;
        origin(b, -0.304 + 0.008 * Math.sin(elapsed * 1.4), b.yaw);
        oval(0, 0.047, 0, 0.8, 0.34, 2.75, "#334d5b");
        oval(0, 0.15, 0, 0.8, 0.19, 2.72, "#ebe8db");
        box(0, 0.298, -0.11, 0.57, 0.21, 1.62, "#354a58");
        box(0, 0.41, -0.11, 0.64, 0.054, 1.77, "#e7e6df");
        for (const side of [-1, 1])
          for (let j = -3; j <= 3; j++)
            bulb(
              side * 0.288,
              0.31,
              j * 0.21 - 0.11,
              0.022,
              0.096,
              0.157,
              night.value > 0.4 ? "#ffcf88" : "#738890",
            );
        for (const side of [-1, 1])
          oval(side * 0.246, 0, -1.42, 0.18, 0.013, 1.37, "#a5c0c0");
      }
    for (const group of pools) group.flush();
  }
  return {
    pools,
    render,
    refreshWalks: (next: City) => {
      people = crowd(next);
    },
    dispose: () => pools.forEach((p) => p.dispose()),
  };
}
export function Life({ low }: { low: boolean }) {
  const city = useStore((s) => s.city);
  const session = useStore((s) => s.sessionId);
  const transition = useStore((s) => s.transition);
  // Vehicles, clocks and GPU pools depend on the road extent. Door routes depend on parcels.
  const simulation = useMemo(() => population(city), [city.r, session]);
  useLayoutEffect(() => {
    if (
      transition &&
      (transition.removed.length || [...transition.from.values()].includes(0))
    )
      simulation.refreshWalks(city);
  }, [simulation, transition, city]);
  useEffect(() => simulation.dispose, [simulation]);
  useFrame(({ camera }, dt) => simulation.render(camera, dt, low));
  return (
    <>
      {simulation.pools.map(({ mesh }) => (
        <primitive key={mesh.uuid} object={mesh} />
      ))}
    </>
  );
}
