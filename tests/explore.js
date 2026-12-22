import { chromium } from "playwright";
import assert from "node:assert/strict";
import { preview } from "vite";
const server = await preview({ preview: { host: "127.0.0.1", port: 4183 } });
let b;
try {
  b = await chromium.launch({
    channel: process.env.CHROME_CHANNEL || "chrome",
    args: ["--enable-unsafe-swiftshader"],
  });
  const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await p.goto(server.resolvedUrls.local[0] + "#explore");
  const button = (name) => p.getByRole("button", { name, exact: true });
  await p.waitForSelector("canvas");
  await button("Real time").click();
  assert.equal(await button("Real time").getAttribute("aria-pressed"), "true");
  await button("Manual").click();
  await p.locator(".clock input").fill("720");
  await button("Cycle").click();
  await p.keyboard.press("/");
  await p.locator("dialog input").fill("src/layout01.ts");
  await p.keyboard.press("Enter");
  await p.locator("pre code").waitFor();
  await p.waitForTimeout(800);
  await p.keyboard.press("Escape");
  assert.ok(Number(await p.locator(".clock input").inputValue()) > 724);
  await button("Manual").click();
  await button("Labels").click();
  assert.equal(await p.locator(".pin").count(), 0);
  await button("Labels").click();
  await p.getByTitle("Reset view").click();
  await p.waitForTimeout(1850);
  const camera = () => p.locator("#map-camera").getAttribute("transform");
  const original = await camera();
  await p.getByTitle("Zoom in").click();
  await p.waitForTimeout(450);
  assert.notEqual(await camera(), original);
  await p.getByTitle("Zoom out").click();
  const map = await p.getByLabel("City map").boundingBox();
  await p.mouse.click(map.x + map.width * 0.35, map.y + map.height / 2);
  await p.waitForTimeout(450);
  assert.ok(
    Math.abs(Number(await p.locator("#map-focus").getAttribute("cx"))) > 2,
  );
  await p.getByTitle("Reset view").click();
  await p.waitForTimeout(2000);
  await button("Walk").click();
  await p.locator(".hint button").waitFor();
  const marker = () => p.locator("#map-camera").getAttribute("transform");
  const start = await marker();
  await p.locator(".clock input").fill("725");
  await p.keyboard.down("w");
  await p.waitForTimeout(980);
  await p.keyboard.up("w");
  await p.waitForTimeout(450);
  const moved = await marker();
  const x = (m) => parseFloat(m.split("(")[1]);
  assert.ok(x(moved) - x(start) > 0.55, [moved, start]);
  await p.mouse.move(680, 400);
  await p.mouse.down();
  await p.mouse.move(492, 415, { steps: 8 });
  await p.mouse.up();
  await p.waitForTimeout(500);
  assert.notEqual(
    (await marker()).split("rotate")[1],
    moved.split("rotate")[1],
  );
  await p.keyboard.press("f");
  await p.locator("aside pre code").waitFor();
  await p.keyboard.press("Escape");
  await button("Drone").click();
  const drone = await marker();
  await p.keyboard.down("d");
  await p.waitForTimeout(700);
  await p.keyboard.up("d");
  assert.notEqual(await marker(), drone);
  await button("Tour").click();
  await p.waitForTimeout(3200);
  const tour = await marker();
  await p.waitForTimeout(700);
  assert.notEqual(await marker(), tour);
  await button("Orbit").click();
  await p.getByTitle("Settings").click();
  for (const q of ["Low", "Medium", "High", "Ultra", "Auto"]) {
    await button(q).click();
    await p.waitForTimeout(220);
  }
  for (const k of ["Shadows", "Water reflections", "Foliage", "Boats"]) {
    await button(k).click();
    assert.equal(await button(k).getAttribute("aria-pressed"), "false");
    await button(k).click();
  }
  for (const input of await p.locator("dialog input").all())
    await input.fill("0.5");
  await p.keyboard.press("Escape");
  await p.setViewportSize({ width: 390, height: 844 });
  await p.waitForTimeout(500);
  assert.ok(
    await p.evaluate(
      () => document.querySelector("nav").scrollWidth <= innerWidth,
    ),
  );
  assert.deepEqual(errors, []);
  console.log(
    "Walk, mouse look, entrance, Drone, Tour, settings and mobile checks passed",
  );
} finally {
  await b?.close();
  await server.close();
}
