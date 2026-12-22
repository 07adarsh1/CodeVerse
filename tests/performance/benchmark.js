import { chromium } from "playwright";
import { preview } from "vite";
import { mkdir, writeFile } from "node:fs/promises";
const tag = process.argv[2] || "repeat";
if (!/^[a-zA-Z0-9_-]+$/.test(tag)) throw Error("Invalid benchmark name");
await mkdir("test-results/benchmarks", { recursive: true });
const extended = process.argv.includes("--extended");
const review = extended || process.argv.includes("--review");

const server = await preview({ preview: { host: "127.0.0.1", port: 4188 } });
let browser;
try {
  browser = await chromium.launch({
    channel: process.env.CHROME_CHANNEL || "chrome",
    args: ["--enable-unsafe-swiftshader", "--enable-precise-memory-info"],
  });
  const page = await browser.newPage({
    viewport: { width: 1024, height: 720 },
  });
  page.setDefaultTimeout(120000);
  page.on("pageerror", (e) => console.log(e.message));
  await page.addInitScript(() => {
    const proto = WebGL2RenderingContext.prototype;
    let draws = 0,
      tris = 0;
    window.samples = [];
    window.resources = {};
    for (const type of ["Buffer", "Texture", "Program", "Framebuffer"]) {
      window.resources[type] = 0;
      for (const [method, delta] of [
        ["create", 1],
        ["delete", -1],
      ]) {
        const name = method + type,
          fn = proto[name];
        proto[name] = function (...args) {
          window.resources[type] += delta;
          return fn.apply(this, args);
        };
      }
    }
    for (const name of [
      "drawArrays",
      "drawElements",
      "drawArraysInstanced",
      "drawElementsInstanced",
    ]) {
      const fn = proto[name];
      proto[name] = function (...a) {
        draws++;
        if (a[0] === 4)
          tris +=
            ((name.includes("Arrays") ? a[2] : a[1]) *
              (name.includes("Instanced") ? a.at(-1) : 1)) /
            3;
        return fn.apply(this, a);
      };
    }
    const sample = () => {
      if (draws) window.samples.push({ draws, tris, t: performance.now() });
      draws = tris = 0;
      requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
  });
  let count = 0;
  await page.route("https://api.github.com/**", (route) => {
    const url = route.request().url();
    return route.fulfill({
      json: url.includes("trees")
        ? {
            tree: Array.from({ length: count }, (_, i) => ({
              type: "blob",
              path: "module" + Math.floor(i / 64) + "/file" + i + ".ts",
              size: 300 + ((i * 971) % 11000) + (i === 0 ? 55000 : 0),
            })),
          }
        : url.includes("commits")
          ? { sha: "sample" }
          : { full_name: "fixture/repo" + count },
    });
  });
  let completed = 0;
  if (review)
    await page.route("https://raw.githubusercontent.com/**", async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 120));
      const body =
        'import "./file0";\n' +
        Array.from(
          { length: 70 },
          (_, i) => "export function value" + i + "(x:number){return x+1}",
        ).join("\n");
      await route
        .fulfill({ body })
        .then(() => completed++)
        .catch(() => {});
    });
  await page.goto(server.resolvedUrls.local[0] + "#explore");
  await page.waitForFunction(() => window.samples.length >= 3);
  const data = await page.evaluate(() => {
    const gl = document.querySelector("canvas").getContext("webgl2");
    return {
      renderer: gl.getParameter(
        gl.getExtension("WEBGL_debug_renderer_info").UNMASKED_RENDERER_WEBGL,
      ),
      firstFrame: window.samples[0].t,
      results: [],
    };
  });
  data.chrome = browser.version();
  console.log(data);
  await page.getByTitle("Settings").click();
  await page.getByText("High", { exact: true }).click();
  await page.keyboard.press("Escape");
  for (count of extended
    ? [2400]
    : review
      ? [32, 576, 2400, 2400, 576, 32, 32, 576, 2400]
      : [32, 576, 2400]) {
    await page.getByTitle("Import repository").click();
    await page
      .locator("dialog input")
      .fill("https://github.com/fixture/repo" + count);
    await page.evaluate(() => {
      window.startImport = performance.now();
    });
    await page.getByText("Build city").click();
    await page.locator("dialog").waitFor({ state: "detached" });
    const imported = await page.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() =>
            requestAnimationFrame(() =>
              resolve(performance.now() - window.startImport),
            ),
          ),
        ),
    );
    await page.waitForTimeout(3000);
    const sample = async (active) => {
      const start = completed;
      const stats = await page.evaluate(
        async ({ review, extended }) => {
          window.samples = [];
          do {
            await new Promise(requestAnimationFrame);
          } while (
            review
              ? window.samples.length < 2 ||
                window.samples.at(-1).t - window.samples[0].t <
                  (extended ? 10000 : 2500)
              : window.samples.length < 25
          );
          const frames = window.samples;
          const ms = (frames.at(-1).t - frames[0].t) / (frames.length - 1);
          const times = frames
            .slice(1)
            .map((f, i) => f.t - frames[i].t)
            .sort((a, b) => a - b);
          const avg = (k) =>
            Math.round(frames.reduce((s, f) => s + f[k], 0) / frames.length);
          return {
            fps: +(1000 / ms).toFixed(2),
            ms: +ms.toFixed(2),
            p95: +times[Math.floor(times.length * 0.95)].toFixed(2),
            draws: avg("draws"),
            tris: avg("tris"),
            heapMiB: Math.round(performance.memory.usedJSHeapSize / 1048576),
            resources: window.resources,
          };
        },
        { review, extended },
      );
      if (active && completed - start < 4) throw Error("No indexing activity");
      const row = {
        count,
        importMs: Math.round(imported),
        active,
        completed: completed - start,
        ...stats,
      };
      console.log(row);
      data.results.push(row);
      await writeFile("test-results/benchmarks/" + tag + ".json", JSON.stringify(data, null, 2));
    };
    await sample(false);
    if (review && count >= 576) {
      await page.getByTitle("Search files").click();
      await page.getByText("Index repository").click();
      await page.keyboard.press("Escape");
      await page.waitForTimeout(600);
      await sample(true);
      await page.getByTitle("Search files").click();
      await page.getByText("Stop indexing").click();
      await page.keyboard.press("Escape");
      await page.waitForTimeout(800);
      await sample(false);
    }
  }
} finally {
  await browser?.close();
  await server.close();
}
