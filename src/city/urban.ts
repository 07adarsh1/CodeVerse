// World coordinates shared by the parcels, waterfront, camera and map.
export const bend = (z: number) => 2.6 + 4.2 * Math.sin(0.115 * z - 2.5);
export const bank = (z: number, side: number) =>
  bend(z) +
  (side < 0
    ? 10.9 + 0.54 * Math.sin(0.24 * z)
    : 21.65 + 0.55 * Math.cos(0.21 * z));
export const block = (i: number) => i * 16 + (i > 0 ? 16 : 0);

export type Point = { x: number; z: number };
export const world = (u: number, z: number) => ({ x: u + bend(z), z });
export const front = (f: Point) => ({ x: f.x, z: f.z + 1.08 });
export const plazaCenter = { x: bend(29) + 13.55, z: 29 };
export const bridgeAt = (z: number) => 8 + 32 * Math.round((z - 8) / 32);
export const spanOf = (r: number) => 16 * r + 8;
export const edgeDelta = (n: number) => Math.abs(n - 16 * Math.round(n / 16));
