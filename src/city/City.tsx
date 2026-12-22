import * as T from "three";
import { useRef, useLayoutEffect, useEffect, useMemo, useState } from "react";
import { useFrame } from "@react-three/fiber";
import { Line } from "@react-three/drei";

import { focus, useStore, set, type Transition } from "../state";
import { hash, type City as Plan, type Lot } from "./model";
import { River } from "./Atmosphere";

import { neighborhood } from "./navigation";
import { heights, finishMaterial, shapeGeometry, landscape } from "./materials";
import { structure } from "./streets";
import type { Batch, Shape, Part } from "./architecture";
import type { ThreeEvent } from "@react-three/fiber";
function Hills({ r }: { r: number }) {
  const geometry = useMemo(() => {
    const g = new T.PlaneGeometry(950, 950, 168, 168);
    g.rotateX(-Math.PI / 2);
    const v = g.attributes.position;
    const colors = [];
    const edge = 16 * r + 9;
    for (let i = 0; i < v.count; i++) {
      const x = v.getX(i) - 6,
        z = v.getZ(i);
      const boundary = Math.max(Math.abs(x) - 20, Math.abs(z)) - edge;
      const wave =
        Math.sin(x * 0.036 + Math.cos(z * 0.07)) +
        Math.sin(z * 0.052 + x * 0.03) +
        Math.cos(x * 0.037 - z * 0.021);
      const k = (hash("hill" + i) % 100) / 100;
      const ridge = T.MathUtils.smoothstep(boundary, 0, 106);
      const h = -0.67 + ridge * (7 + wave * 2.12 + k * 0.23);
      v.setY(i, h);
      const c = new T.Color("#486652").lerp(
        new T.Color("#708058"),
        k * 0.5 + Math.max(h, 0) / 70,
      );
      colors.push(c.r, c.g, c.b);
    }
    g.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
    g.computeVertexNormals();
    return g;
  }, [r]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <mesh geometry={geometry} receiveShadow>
      <meshStandardMaterial
        vertexColors
        roughness={0.96}
        onBeforeCompile={landscape}
      />
    </mesh>
  );
}

function resources(city: Plan) {
  const field = heights(city);
  const geometry = new Map<Shape, T.BufferGeometry>(),
    reduced = new Map<Shape, T.BufferGeometry>(),
    materials = new Map<string, T.Material>();
  return {
    update(next: Plan) {
      const fresh = heights(next);
      field.tex.image.data!.set(fresh.tex.image.data!);
      field.tex.needsUpdate = true;
      fresh.tex.dispose();
    },
    get({ shape, finish }: Batch) {
      const key = shape + finish;
      if (!geometry.has(shape)) geometry.set(shape, shapeGeometry(shape));
      if (!materials.has(key))
        materials.set(key, finishMaterial(finish, shape, field));
      if (["soft", "leaf", "oval"].includes(shape) && !reduced.has(shape))
        reduced.set(shape, shapeGeometry(shape, true));
      return {
        geo: geometry.get(shape)!,
        material: materials.get(key)!,
        simple: reduced.get(shape),
      };
    },
    dispose() {
      geometry.forEach((g) => g.dispose());
      reduced.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      field.tex.dispose();
    },
  };
}
function batches(city: Plan, transition?: Transition) {
  const groups = new Map<string, Batch>();
  function include(source: Batch) {
    for (const part of source.parts) {
      const cell =
        city.r <= 3 || source.shape === "street"
          ? "all"
          : Math.floor(part.x / 128) + "," + Math.floor(part.z / 128);
      const id =
        source.shape + source.finish + Number(source.near) + ":" + cell;
      let b = groups.get(id);
      if (!b) {
        b = { ...source, parts: [] };
        groups.set(id, b);
      }
      b.parts.push(part);
    }
  }
  for (const source of neighborhood(city).batches) include(source);
  for (const lot of transition?.removed || [])
    for (const source of structure(lot).batches.values()) include(source);
  return [...groups];
}
const obj = new T.Object3D();
function transform(mesh: T.InstancedMesh, p: Part, i: number, k: number) {
  obj.position.set(p.x, 0.1 + (p.y - 0.1) * k, p.z);
  obj.rotation.set(0, p.yaw, p.roll);
  obj.scale.set(p.w, p.h * k, p.d);
  obj.updateMatrix();
  mesh.setMatrixAt(i, obj.matrix);
}
function Instances({
  batch,
  assets,
  tier,
  transition,
  small,
  hover,
}: {
  batch: Batch;
  assets: ReturnType<typeof resources>;
  tier: number;
  transition?: Transition;
  small: boolean;
  hover: (l?: Lot) => void;
}) {
  const greenery = useStore((s) => s.greenery);
  const { geo, material, simple } = assets.get(batch);
  const { shape, near, finish, parts } = batch;
  const capacity = T.MathUtils.ceilPowerOfTwo(parts.length);
  const mesh = useMemo(
    () => new T.InstancedMesh(geo, material, capacity),
    [geo, material, capacity],
  );
  useEffect(() => () => mesh.dispose(), [mesh]);
  const previous = useRef<{ mesh: T.InstancedMesh; parts: Part[] } | undefined>(
    undefined,
  );
  const animation = useRef({
    elapsed: 1,
    end: 0,
    items: [] as { i: number; start: number; remove: boolean }[],
  });
  useLayoutEffect(() => {
    mesh.castShadow = !near && ["curtain", "foliage", "stone"].includes(finish);
    mesh.receiveShadow = shape !== "disc";
    mesh.frustumCulled = shape !== "street";
    if (finish === "pool") mesh.renderOrder = 2;
    const a = animation.current;
    a.elapsed = 0;
    a.end = parts.length;
    a.items = [];
    const old = previous.current;
    const color = new T.Color();
    let dirty = false;
    parts.forEach((p, i) => {
      const start = p.owner && transition?.from.get(p.owner);
      const remove = start === -1;
      if (remove) a.end = Math.min(i, a.end);
      if (start !== undefined)
        a.items.push({ i, start: remove ? 1 : Math.max(0.001, start), remove });
      if (old?.mesh !== mesh || old.parts[i] !== p || start !== undefined) {
        transform(mesh, p, i, 1);
        if (shape !== "disc") mesh.setColorAt(i, color.set(p.color));
        dirty = true;
      }
    });
    previous.current = { mesh, parts };
    mesh.count = parts.length;
    if (dirty) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    mesh.computeBoundingSphere();
    return () => {
      // Finish interrupted tweens before reusing an unchanged slot.
      for (const { i } of a.items) transform(mesh, parts[i], i, 1);
      if (a.items.length) mesh.instanceMatrix.needsUpdate = true;
    };
  }, [batch, mesh, transition]);
  useFrame(({ camera, scene }, dt) => {
    const a = animation.current;
    if (a.items.length) {
      a.elapsed = Math.min(1, a.elapsed + Math.min(0.08, dt) / 0.56);
      const k = a.elapsed * a.elapsed * (3 - 2 * a.elapsed);
      for (const { i, start, remove } of a.items)
        transform(
          mesh,
          parts[i],
          i,
          remove ? Math.max(0.001, 1 - k) : start + (1 - start) * k,
        );
      mesh.instanceMatrix.needsUpdate = true;
      const light = scene.children.find(
        (o) => o instanceof T.DirectionalLight,
      ) as T.DirectionalLight | undefined;
      if (light) light.shadow.needsUpdate = true;
      if (a.elapsed === 1) {
        mesh.count = a.end;
        a.items = [];
        mesh.computeBoundingSphere();
      }
    }
    const far =
      camera.position.distanceTo(mesh.boundingSphere!.center) >
      (small ? 112 : 100);
    mesh.visible =
      mesh.count > 0 &&
      (!near || (tier > 0 && !far)) &&
      (greenery || finish !== "foliage");
    if (simple)
      mesh.geometry =
        far ||
        tier < 2 ||
        (shape === "leaf" && tier < 3 && camera.position.y > 9)
          ? simple
          : geo;
  });
  function file(e: ThreeEvent<MouseEvent | PointerEvent>) {
    const lot = parts[e.instanceId!]?.file;
    if (lot && transition?.from.get(lot) !== -1) {
      e.stopPropagation();
      return lot;
    }
  }
  return (
    <primitive
      object={mesh}
      {...(finish === "curtain"
        ? {
            onClick: (e: ThreeEvent<MouseEvent>) => {
              const f = file(e);
              if (f && e.delta < 5) focus(f);
            },
            onPointerMove: (e: ThreeEvent<PointerEvent>) => hover(file(e)),
            onPointerOut: () => hover(undefined),
          }
        : {})}
    />
  );
}
function TintLayer({ city, ai = false }: { city: Plan; ai?: boolean }) {
  const colors = useStore((s) => (ai ? s.aiTint : s.tint));
  const lots = useMemo(
    () => (colors ? city.lots.filter((f) => colors.has(f.path)) : []),
    [colors, city],
  );
  const ref = useRef<T.InstancedMesh>(null!);
  useLayoutEffect(() => {
    if (!ref.current || !colors) return;
    lots.forEach((f, i) => {
      obj.rotation.set(0, 0, 0);
      obj.position.set(f.x, f.h / 2 + 0.27, f.z);
      obj.scale.set(
        ai ? 2.82 : 2.72,
        f.h + (ai ? 0.61 : 0.43),
        ai ? 2.82 : 2.72,
      );
      obj.updateMatrix();
      ref.current.setMatrixAt(i, obj.matrix);
      ref.current.setColorAt(i, new T.Color(colors.get(f.path)!));
    });
    ref.current.instanceMatrix.needsUpdate = true;
    ref.current.instanceColor!.needsUpdate = true;
    ref.current.computeBoundingSphere();
  }, [lots, colors]);
  return lots.length ? (
    <instancedMesh
      ref={ref}
      args={[undefined, undefined, lots.length]}
      raycast={() => null}
    >
      <boxGeometry />
      <meshBasicMaterial
        transparent
        opacity={0.52}
        depthWrite={false}
        toneMapped={false}
      />
    </instancedMesh>
  ) : null;
}
function Highlights({ city }: { city: Plan }) {
  const comparison = useStore((s) => s.comparison);
  const lots = useMemo(() => {
    if (!comparison) return [];
    const changed = new Map(comparison.delta.map((d) => [d.after?.path, d]));
    const gone = new Map(comparison.delta.map((d) => [d.before?.path, d]));
    return [
      ...city.lots.flatMap((f) =>
        changed.has(f.path) ? [{ f, c: changed.get(f.path)! }] : [],
      ),
      ...comparison.ghosts.map((f) => ({ f, c: gone.get(f.path)! })),
    ];
  }, [city, comparison]);
  const ref = useRef<T.InstancedMesh>(null!);
  useLayoutEffect(() => {
    if (!ref.current) return;
    lots.forEach(({ f, c }, i) => {
      obj.rotation.set(0, 0, 0);
      obj.position.set(f.x, f.h / 2 + 0.24, f.z);
      obj.scale.set(2.66, f.h + 0.32, 2.66);
      obj.updateMatrix();
      ref.current.setMatrixAt(i, obj.matrix);
      ref.current.setColorAt(
        i,
        new T.Color(
          c.kind === "removed"
            ? "#de736d"
            : c.kind === "added"
              ? "#67c698"
              : "#ffbf50",
        ),
      );
    });
    ref.current.instanceMatrix.needsUpdate = true;
    ref.current.instanceColor!.needsUpdate = true;
    ref.current.computeBoundingSphere();
  }, [lots]);
  return lots.length ? (
    <instancedMesh
      ref={ref}
      args={[undefined, undefined, lots.length]}
      onClick={(e) => {
        e.stopPropagation();
        if (e.delta >= 5) return;
        const { c, f } = lots[e.instanceId!];
        if (c.after) focus(f);
        else set({ difference: c, selected: undefined });
      }}
    >
      <boxGeometry />
      <meshBasicMaterial
        transparent
        opacity={0.42}
        depthWrite={false}
        toneMapped={false}
      />
    </instancedMesh>
  ) : null;
}

export function City({ tier, targets }: { tier: number; targets: Lot[] }) {
  const reflection = useStore((s) => s.reflection),
    city = useStore((s) => s.city),
    selected = useStore((s) => s.selected),
    transition = useStore((s) => s.transition);
  const assets = useMemo(() => resources(city), [city.r]);
  useEffect(() => () => assets.dispose(), [assets]);
  const loaded = useRef(city);
  useLayoutEffect(() => {
    if (loaded.current.r === city.r && loaded.current !== city)
      assets.update(city);
    loaded.current = city;
  }, [assets, city]);
  const groups = useMemo(() => batches(city, transition), [city, transition]);
  const [hover, setHover] = useState<Lot>();
  useEffect(() => setHover(undefined), [city]);
  const active = selected ?? hover;
  return (
    <>
      <Hills r={city.r} />
      {reflection ? (
        <River length={(city.r * 2 + 1) * 16 + 120} tier={tier} />
      ) : (
        <mesh position={[18, -0.32, 0]} rotation-x={-Math.PI / 2}>
          <planeGeometry args={[38, city.r * 32 + 136]} />
          <meshStandardMaterial color="#326479" roughness={0.29} />
        </mesh>
      )}
      {groups.map(([key, batch]) => (
        <Instances
          key={key}
          batch={batch}
          assets={assets}
          small={city.r <= 3}
          tier={tier}
          transition={transition}
          hover={setHover}
        />
      ))}
      <Highlights city={city} />
      <TintLayer city={city} />
      <TintLayer city={city} ai />
      {active && (
        <mesh
          position={[active.x, active.h + 0.3, active.z]}
          rotation-x={-Math.PI / 2}
        >
          <ringGeometry args={[1.62, 1.7, 64]} />
          <meshBasicMaterial color="#a8d2ff" side={T.DoubleSide} />
        </mesh>
      )}
      {selected &&
        targets
          .slice(0, 80)
          .map((t) => (
            <Line
              key={t.path}
              points={new T.QuadraticBezierCurve3(
                new T.Vector3(selected.x, selected.h + 0.4, selected.z),
                new T.Vector3(
                  (selected.x + t.x) / 2,
                  Math.max(selected.h, t.h) + 6,
                  (selected.z + t.z) / 2,
                ),
                new T.Vector3(t.x, t.h + 0.4, t.z),
              ).getPoints(32)}
              color="#78baff"
              lineWidth={2}
              depthTest={false}
              renderOrder={8}
            />
          ))}
    </>
  );
}
