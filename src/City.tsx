import * as T from "three";
import { useEffect, useMemo, useState } from "react";
import { useFrame } from "@react-three/fiber";
import { Line } from "@react-three/drei";

import { focus, useStore } from "./state";
import { hash, type City as Plan, type Lot } from "./model";
import { River } from "./Atmosphere";

import { neighborhood } from "./navigation";
import { heights, finishMaterial, shapeGeometry, landscape } from "./materials";
import type { Batch, Shape } from "./architecture";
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

function makeScene(city: Plan) {
  const field = heights(city);
  const geometry = new Map<Shape, T.BufferGeometry>();
  const materials = new Map<string, T.Material>();
  const reduced = new Map<Shape, T.BufferGeometry>();
  const meshes: {
    mesh: T.InstancedMesh;
    batch: Batch;
    geo: T.BufferGeometry;
    simple?: T.BufferGeometry;
  }[] = [];
  const obj = new T.Object3D();
  for (const source of neighborhood(city).batches) {
    const { shape, finish, near } = source;
    const key = shape + finish;
    const geo = geometry.get(shape) ?? shapeGeometry(shape);
    const material = materials.get(key) ?? finishMaterial(finish, shape, field);
    if (["soft", "leaf", "oval"].includes(shape) && !reduced.has(shape))
      reduced.set(shape, shapeGeometry(shape, true));
    geometry.set(shape, geo);
    materials.set(key, material);
    // Cull distant blocks independently on large imports.
    const groups = new Map<string, Batch>();
    for (const part of source.parts) {
      const cell =
        city.r <= 3 || shape === "street"
          ? "all"
          : Math.floor(part.x / 128) + "," + Math.floor(part.z / 128);
      let batch = groups.get(cell);
      if (!batch) {
        batch = { ...source, parts: [] };
        groups.set(cell, batch);
      }
      batch.parts.push(part);
    }
    for (const batch of groups.values()) {
      const mesh = new T.InstancedMesh(geo, material, batch.parts.length);
      mesh.castShadow =
        !near &&
        (finish === "curtain" || finish === "foliage" || finish === "stone");
      mesh.receiveShadow = shape !== "disc";
      if (shape === "street") mesh.frustumCulled = false;
      if (finish === "pool") mesh.renderOrder = 2;
      batch.parts.forEach((p, i) => {
        obj.position.set(p.x, p.y, p.z);
        obj.rotation.set(0, p.yaw, p.roll);
        obj.scale.set(p.w, p.h, p.d);
        obj.updateMatrix();
        mesh.setMatrixAt(i, obj.matrix);
        if (shape !== "disc") mesh.setColorAt(i, new T.Color(p.color));
      });
      mesh.computeBoundingSphere();
      meshes.push({ mesh, batch, geo, simple: reduced.get(shape) });
    }
  }
  return {
    meshes,
    dispose: () => {
      for (const { mesh } of meshes) mesh.dispose();
      geometry.forEach((g) => g.dispose());
      reduced.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      field.tex.dispose();
    },
  };
}
export function City({ tier, targets }: { tier: number; targets: Lot[] }) {
  const low = tier === 0;
  const reflection = useStore((s) => s.reflection);
  const greenery = useStore((s) => s.greenery);
  const city = useStore((s) => s.city),
    selected = useStore((s) => s.selected);
  const scene = useMemo(() => makeScene(city), [city]);
  const [hover, setHover] = useState<Lot>();
  useEffect(() => scene.dispose, [scene]);
  useFrame(({ camera }) => {
    for (const { batch, mesh, geo, simple } of scene.meshes) {
      const far =
        camera.position.distanceTo(mesh.boundingSphere!.center) >
        (city.r <= 3 ? 112 : 100);
      mesh.visible =
        (!batch.near || (!low && !far)) &&
        (greenery || batch.finish !== "foliage");
      if (simple)
        mesh.geometry =
          far ||
          tier < 2 ||
          (batch.shape === "leaf" && tier < 3 && camera.position.y > 9)
            ? simple
            : geo;
    }
  });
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
      {scene.meshes.map(({ mesh, batch }) => (
        <primitive
          key={mesh.uuid}
          object={mesh}
          {...(batch.finish === "curtain"
            ? {
                onClick: (e: ThreeEvent<MouseEvent>) => {
                  e.stopPropagation();
                  if (e.delta < 5) focus(batch.parts[e.instanceId!].file!);
                },
                onPointerMove: (e: ThreeEvent<PointerEvent>) => {
                  e.stopPropagation();
                  setHover(batch.parts[e.instanceId!].file);
                },
                onPointerOut: () => setHover(undefined),
              }
            : {})}
        />
      ))}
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
