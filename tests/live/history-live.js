// Capture public repository states using GitHub REST responses. No source is downloaded.
import { preview } from "vite";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
const name = "pmndrs/zustand",
  api = "https://api.github.com/repos/" + name;
const cache = new Map();
async function read(url) {
  if (!cache.has(url)) {
    const r = await fetch(url);
    if (!r.ok) throw Error("GitHub HTTP " + r.status + " " + url);
    cache.set(url, { json: await r.json(), link: r.headers.get("link") });
  }
  return cache.get(url);
}
const latest = (await read(api + "/commits/HEAD")).json.sha;
const first = await read(
  api + "/commits?sha=" + latest + "&per_page=30&page=1",
);
const last = Number(first.link.match(/&page=(\d+)>; rel="last"/)?.[1]);
assert.ok(last > 2);
const sample = async (page) =>
  (await read(api + "/commits?sha=" + latest + "&per_page=30&page=" + page))
    .json;
const early = (await sample(last)).at(-1).sha,
  mid = (await sample(Math.floor(last / 2)))[0].sha;
const folder = "test-results/history";
await mkdir(folder, { recursive: true });
const server = await preview({ preview: { host: "127.0.0.1", port: 4184 } });
let b;
try {
  b = await chromium.launch({
    channel: process.env.CHROME_CHANNEL || "chrome",
    args: ["--enable-unsafe-swiftshader"],
  });
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.route(api + "**", async (r) => {
    try {
      await r.fulfill({ json: (await read(r.request().url())).json });
    } catch (e) {
      console.error(e.message);
      await r.abort().catch(() => {});
    }
  });
  const title = (t) => p.getByTitle(t, { exact: true }).click();
  const ready = async (id) => {
    await p.waitForFunction(
      (sha) =>
        document.querySelector(".commit small")?.title === sha &&
        !document.querySelector(".meta")?.innerText.includes("Cancel") &&
        !document.querySelector(".commit b")?.innerText.includes("Preview"),
      id,
    );
    assert.equal(await p.locator(".machine [role=alert]").count(), 0);
  };
  const change = async (id) => {
    await title("History and filters");
    await p.getByLabel("Branch, tag or SHA").fill(id);
    await p.getByText("Apply", { exact: true }).click();
    await ready(id);
  };
  const shot = async (file, id) => {
    await p.mouse.move(2, 2);
    await p.waitForTimeout(1400);
    await p.screenshot({ path: folder + "/" + file + ".png" });
    console.log(file, id, await p.locator(".machine .meta").innerText());
  };
  await p.goto(server.resolvedUrls.local[0] + "#explore");
  await p.locator("canvas").waitFor();
  await title("Import repository");
  await p.locator("dialog input").fill("https://github.com/" + name);
  await p.getByText("Build city").click();
  await p.locator("dialog").waitFor({ state: "detached" });
  await title("Time Machine");
  await ready(latest);
  await shot("latest", latest);
  await change(early);
  await shot("early", early);
  await change(mid);
  await shot("intermediate", mid);
  await title("Compare commits");
  await p.getByText("Pin current as base").click();
  await p.getByText("Clear comparison").waitFor();
  await change(latest);
  await shot("comparison", latest);
  assert.deepEqual(errors, []);
  console.log("API responses", cache.size);
} finally {
  await b?.close();
  await server.close();
}
