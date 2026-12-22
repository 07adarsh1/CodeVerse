import { useEffect, useRef, useState, type ComponentRef } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import * as T from "three";
import { Atmosphere, Rain } from "./Atmosphere";
import { Life } from "./Life";
import { City } from "./City";
import { useStore, set, movement, focus } from "../state";
import type { Lot } from "./model";

import { entrance, ground, neighborhood } from "./navigation";
import { bend } from "./urban";
function Camera({ degrade }: { degrade: () => void }) {
  const controls = useRef<ComponentRef<typeof OrbitControls>>(null!);
  const keys = useRef(movement);
  const canvas = useThree((s) => s.gl.domElement);
  const walk = useStore((s) => s.walk);

  const look = useRef(new T.Euler(0, 0, 0, "YXZ"));
  const settling = useRef(false);
  const tourPhase = useRef(0);
  const walkOrigin = new T.Vector3(bend(5.025) - 1.675, 0.343, 6.46);
  const fly = useStore((s) => s.fly);
  const manual = walk || fly;
  const tour = useStore((s) => s.tour);
  // Reproject only when the camera, viewport, city or overlay actually changes.
  const projection = useRef({
    matrix: new T.Matrix4(),
    target: new T.Vector3(),
    width: 0,
    height: 0,
    city: useStore.getState().city,
    first: null as HTMLElement | null,
    marker: null as HTMLElement | null,
    walk: false,
    selected: useStore.getState().selected,
  });
  const frames = useRef(0);
  const velocity = useRef(new T.Vector3());
  const flying = useRef("");
  useEffect(() => {
    let held = false;
    const mouseDown = (e: PointerEvent) => {
      held = true;
      canvas.setPointerCapture(e.pointerId);
    };
    const mouseUp = () => {
      held = false;
    };
    const mouseMove = (e: PointerEvent) => {
      const opts = useStore.getState();
      if (!held || !(opts.fly || opts.walk) || opts.panel) return;
      look.current.y -= e.movementX * 0.003 * opts.sensitivity;
      look.current.x = T.MathUtils.clamp(
        look.current.x - e.movementY * 0.003 * opts.sensitivity,
        -1.48,
        1.48,
      );
    };
    canvas.addEventListener("pointerdown", mouseDown);
    canvas.addEventListener("pointermove", mouseMove);
    window.addEventListener("pointerup", mouseUp);
    const down = (e: KeyboardEvent) => {
      const opts = useStore.getState();
      if (
        opts.panel ||
        e.target instanceof HTMLTextAreaElement ||
        (e.target instanceof HTMLInputElement && e.target.type !== "range")
      )
        return;
      if (e.code === "KeyF" && opts.walk && opts.doorway) {
        focus(opts.doorway);
        return;
      }
      keys.current.add(e.code);
    };
    const up = (e: KeyboardEvent) => keys.current.delete(e.code);
    const clear = () => keys.current.clear();
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", clear);
    return () => {
      canvas.removeEventListener("pointerdown", mouseDown);
      canvas.removeEventListener("pointermove", mouseMove);
      window.removeEventListener("pointerup", mouseUp);
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", clear);
    };
  }, [canvas]);
  useFrame(({ camera, size }, dt) => {
    const c = controls.current;
    if (!c) return;
    frames.current = Math.max(0, frames.current + (dt > 0.046 ? 1 : -1));
    if (frames.current > 36) {
      degrade();
      frames.current = 0;
    }
    const { goal, zoom, city } = useStore.getState();
    const opts = useStore.getState();
    const mode = walk ? "walk" : fly ? "fly" : tour ? "tour" : "orbit";
    const plan = neighborhood(city);
    const lens = camera as T.PerspectiveCamera;
    const fov = walk ? 69 : fly ? 56 : 45;
    if (Math.abs(lens.fov - fov) > 0.01) {
      lens.fov = T.MathUtils.damp(lens.fov, fov, 6, dt);
      lens.updateProjectionMatrix();
    }
    if (flying.current !== mode) {
      const wasManual = flying.current === "fly" || flying.current === "walk";
      flying.current = mode;
      velocity.current.set(0, 0, 0);
      settling.current = walk;
      if (walk) look.current.set(0.073, -1.72, 0, "YXZ");
      else look.current.setFromQuaternion(camera.quaternion, "YXZ");
      if (wasManual && !manual)
        c.target.copy(
          camera
            .getWorldDirection(new T.Vector3())
            .multiplyScalar(6)
            .add(camera.position),
        );
      if (tour) tourPhase.current = 0;
    }
    const dir = camera.position.clone().sub(c.target);
    if (goal) {
      const target = new T.Vector3(goal.x, goal.y, goal.z);
      const pos = goal.reset
        ? new T.Vector3(30.45, 22, 72).multiplyScalar(
            Math.max(0.65, Math.min(3, Math.sqrt(city.lots.length / 576))),
          )
        : new T.Vector3(
            dir.x,
            Math.max(dir.y, Math.hypot(dir.x, dir.z) * 0.55),
            dir.z,
          )
            .setLength(goal.d)
            .add(target);
      if (goal.reset) {
        target.y = Math.max(9, (pos.y * 9) / 22);
        target.x = (-1.55 * pos.y) / 22;
      }
      const a = 1 - Math.exp(-Math.min(0.1, dt) * 4.6);
      c.target.lerp(target, a);
      camera.position.lerp(pos, a);
      if (camera.position.distanceTo(pos) < 0.025) set({ goal: undefined });
    } else if (manual) {
      const k = (key: string) =>
        Number(!opts.panel && keys.current.has("Key" + key));
      const delta = Math.min(dt, 0.085);
      const rotation = new T.Quaternion().setFromEuler(look.current);
      if (settling.current) {
        // Descend over the road before approaching the door.
        const staged = walkOrigin.clone();
        const far =
          Math.hypot(
            camera.position.x - staged.x,
            camera.position.z - staged.z,
          ) > 1;
        if (far) {
          staged.y = Math.max(camera.position.y, 17);
          staged.z = 7.45;
        }
        camera.position.lerp(staged, 1 - Math.exp(-delta * 5));
        if (camera.position.distanceTo(walkOrigin) < 0.036)
          settling.current = false;
      } else {
        const direction = new T.Vector3(k("D") - k("A"), 0, k("S") - k("W"));
        if (walk)
          direction.applyAxisAngle(new T.Vector3(0, 1, 0), look.current.y);
        else {
          direction.applyQuaternion(rotation);
          direction.y += k("E") - k("Q");
        }
        direction
          .normalize()
          .multiplyScalar(
            (walk ? 1.04 : 11) *
              (keys.current.has("ShiftLeft") ? 2.35 : 1) *
              opts.speed,
          );
        velocity.current.lerp(
          direction,
          1 - Math.exp(-delta * (walk ? 12 : 6)),
        );
        const move = velocity.current.clone().multiplyScalar(delta);
        const steps = Math.max(1, Math.ceil(move.length() / 0.055));
        move.divideScalar(steps);
        const p = camera.position;
        for (let i = 0; i < steps; i++)
          for (const axis of ["x", "z", "y"] as const) {
            const q = p.clone();
            q[axis] += move[axis];
            if (walk) {
              const floor = ground(q.x, q.z, city.r);
              if (floor === null) continue;
              q.y = floor + 0.244;
            } else q.y = Math.max(0.21, q.y);
            if (!plan.blocked(q.x, q.y, q.z, walk)) p.copy(q);
          }
      }
      camera.quaternion.slerp(
        rotation,
        1 - Math.exp(-delta * (settling.current ? 4 : 22)),
      );
      c.target.copy(
        camera.getWorldDirection(new T.Vector3()).add(camera.position),
      );
      const doorway =
        walk && !settling.current
          ? entrance(city.lots, camera.position)
          : undefined;
      if (doorway !== opts.doorway) set({ doorway });
    } else if (zoom) {
      camera.position.copy(c.target).add(dir.multiplyScalar(zoom));
      set({ zoom: 0 });
    } else if (tour && city.districts.length) {
      tourPhase.current += Math.min(dt, 0.15) * 0.093;
      const phase = tourPhase.current;
      const route = city.districts.slice(0, Math.min(5, city.districts.length));
      const i = phase / 0.96,
        from = route[Math.floor(i) % route.length].peak,
        to = route[Math.floor(i + 1) % route.length].peak;
      const blend = 0.5 - 0.5 * Math.cos(Math.PI * (i % 1));
      const target = new T.Vector3().lerpVectors(
        new T.Vector3(from.x, from.h * 0.48, from.z),
        new T.Vector3(to.x, to.h * 0.48, to.z),
        blend,
      );
      const radius = 36 + 19 * Math.cos(phase * 1.4);
      const pos = new T.Vector3(
        target.x + Math.sin(phase + 0.45) * radius,
        26 + 6 * Math.cos(phase * 1.8),
        target.z + Math.cos(phase + 0.45) * radius,
      );
      const weight = 1 - Math.exp(-dt * 1.2);
      c.target.lerp(target, weight);
      camera.position.lerp(pos, weight);
    }
    if (!manual) {
      camera.position.y = Math.max(0.75, camera.position.y);
      while (
        camera.position.y < 32 &&
        plan.blocked(
          camera.position.x,
          camera.position.y,
          camera.position.z,
          false,
        )
      )
        camera.position.y += 0.14;
      c.update();
    }
    const point = document.getElementById("map-focus");
    const marker = document.getElementById("map-camera");
    const prev = projection.current;
    const first = document.getElementById("pin-0");
    const matrix = new T.Matrix4().multiplyMatrices(
      camera.projectionMatrix,
      camera.matrixWorldInverse,
    );
    if (
      prev.matrix.equals(matrix) &&
      prev.target.equals(c.target) &&
      prev.width === size.width &&
      prev.height === size.height &&
      prev.city === city &&
      prev.first === first &&
      prev.marker === marker &&
      prev.walk === walk &&
      prev.selected === opts.selected
    )
      return;
    prev.matrix.copy(matrix);
    prev.target.copy(c.target);
    Object.assign(prev, {
      width: size.width,
      height: size.height,
      city,
      first,
      marker,
      walk,
      selected: opts.selected,
    });
    const limit = city.r * 16 + 8;
    if (point) {
      point.setAttribute("cx", String(c.target.x));
      point.setAttribute("cy", String(c.target.z));
    }
    const view = camera.getWorldDirection(new T.Vector3());
    if (marker)
      marker.setAttribute(
        "transform",
        "translate(" +
          T.MathUtils.clamp(camera.position.x, -limit, limit + 16) +
          " " +
          T.MathUtils.clamp(camera.position.z, -limit, limit) +
          ") rotate(" +
          (Math.atan2(view.x, -view.z) * 180) / Math.PI +
          ")",
      );
    const placed: number[][] = [];
    city.districts.slice(0, 9).forEach(({ peak }, i) => {
      const label = document.getElementById("pin-" + i);
      if (!label) return;
      const p = new T.Vector3(
        peak.x,
        peak.h + (peak.h > 23 ? 3.9 : 1),
        peak.z,
      ).project(camera);
      const x = ((p.x + 1) * size.width) / 2,
        y = ((1 - p.y) * size.height) / 2;
      const hidden =
        walk ||
        camera.position.distanceTo(new T.Vector3(peak.x, peak.h, peak.z)) >
          Math.max(135, city.r * 38) ||
        p.z > 1 ||
        p.z < 0 ||
        x < (size.width > 820 ? 164 : 99) ||
        x > size.width - 99 ||
        y < 128 ||
        y > size.height - 74 ||
        (size.width <= 820 && y < 165) ||
        (size.width > 820 &&
          ((x < 445 && y < 507) ||
            (x > size.width - 335 && y < 325) ||
            (x < 360 && y > size.height - 164))) ||
        placed.some(([a, b]) => Math.abs(a - x) < 153 && Math.abs(b - y) < 84);
      label.style.opacity = hidden ? "0" : "1";
      label.style.pointerEvents = hidden ? "none" : "auto";
      label.tabIndex = hidden ? -1 : 0;
      if (!hidden) {
        placed.push([x, y]);
        label.style.left = x + "px";
        label.style.top = y + "px";
      }
    });
  });
  return (
    <OrbitControls
      ref={controls}
      target={[-1.55, 9, 0]}

      enabled={!manual}
      enableDamping
      dampingFactor={0.075}
      zoomSpeed={0.85}
      minDistance={1}
      maxDistance={370}
      maxPolarAngle={Math.PI * (fly ? 0.98 : 0.495)}
      rotateSpeed={fly ? -0.42 : 0.66}
      onStart={() => set({ goal: undefined, tour: false })}
    />
  );
}
export default function World({ targets }: { targets: Lot[] }) {
  const quality = useStore((s) => s.quality),
    rain = useStore((s) => s.rain);
  const [auto, setAuto] = useState(2);
  const tier =
    quality === "Auto"
      ? auto
      : { Low: 0, Medium: 1, High: 2, Ultra: 3 }[quality];
  const low = tier === 0;
  return (
    <Canvas
      shadows={{ type: T.PCFShadowMap }}
      dpr={Math.min(window.devicePixelRatio, [0.75, 0.95, 1.5, 2][tier])}
      camera={{ fov: 45, near: 0.027, far: 900, position: [30.45, 22, 72] }}
      fallback={
        <p>WebGL 2 is required for the city. Use search to explore files.</p>
      }
    >
      <Atmosphere tier={tier} />
      {rain && <Rain />}
      <City tier={tier} targets={targets} />
      <Life low={low} />
      <Camera
        degrade={() => {
          if (quality === "Auto") setAuto((v) => Math.max(0, v - 1));
        }}
      />
    </Canvas>
  );
}
