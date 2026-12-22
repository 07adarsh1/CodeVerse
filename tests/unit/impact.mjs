import test from "node:test";
import assert from "node:assert/strict";
import { impact } from "../../src/collaboration/impact.ts";
const repo = { files: [{ path: "a.ts" }, { path: "b.ts" }, { path: "c.ts" }] };
const scene = {
  base: repo,
  target: repo,
  delta: [{ before: repo.files[0], after: repo.files[0] }],
};
function sample(text, dep) {
  return new Map(
    ["a", "b", "c"].map((name) => {
      const path = name + ".ts";
      return [
        path,
        {
          text,
          facts: {
            path,
            imports: name === "a" ? [dep] : name === "b" ? ["./a"] : [],
            symbols: [
              { name: "demo", kind: "class", exported: true, start: 0, end: 3 },
            ],
          },
        },
      ];
    }),
  );
}
test("impact reports incoming dependents, changed exports, added and removed edges and new cycles", () => {
  const report = impact(scene, sample("old", "./c"), sample("new", "./b"));
  assert.deepEqual(report["Potential dependents"], ["b.ts"]);
  assert.match(report["Changed declarations"][0], /export class demo/);
  assert.deepEqual(report["Removed resolved links"], ["a.ts → c.ts"]);
  assert.deepEqual(report["New links closing cycles"], ["a.ts → b.ts ↝ a.ts"]);
});
test("missing source isn't an added edge", () => {
  const report = impact(scene, new Map(), sample("new", "./b"));
  assert.deepEqual(report["Added resolved links"], []);
  assert.deepEqual(report["Changed declarations"], []);
});
