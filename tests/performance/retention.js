import { preview } from "vite";
import { chromium } from "playwright";
import assert from "node:assert/strict";
const server = await preview({ preview: { host: "127.0.0.1", port: 4185 } });
let b;
try {
  b = await chromium.launch({
    channel: process.env.CHROME_CHANNEL || "chrome",
    args: ["--enable-unsafe-swiftshader"],
  });
  const p = await b.newPage({ viewport: { width: 1024, height: 720 } });
  const cdp = await p.context().newCDPSession(p);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const tree = Array.from({ length: 576 }, (_, i) => ({
    type: "blob",
    size: 100,
    path: "dir" + Math.floor(i / 64) + "/f" + i + ".ts",
  }));
  await p.route("https://api.github.com/**", (r) =>
    r.fulfill({
      json: r.request().url().includes("/trees/")
        ? { tree }
        : r.request().url().includes("/commits/")
          ? { sha: "test" }
          : { full_name: "demo/sample" },
    }),
  );
  await p.route("https://raw.githubusercontent.com/**", (r) =>
    r.fulfill({ body: "export const value=1;" }).catch(() => {}),
  );
  await p.goto(server.resolvedUrls.local[0] + "#explore");
  for (let i = 0; i < 6; i++) {
    await p.getByTitle("Import repository").click();
    await p.locator("dialog input").fill("https://github.com/demo/sample");
    await p.getByText("Build city").click();
    await p.locator("dialog").waitFor({ state: "detached" });
    await p.getByTitle("Search files").click();
    await p.getByText("Index repository").click();
    await p
      .locator(".coverage")
      .filter({ hasText: /[1-9]\d+ \/ 576/ })
      .waitFor();
    await p.keyboard.press("Escape");
    await p.waitForTimeout(450);
    await cdp.send("HeapProfiler.collectGarbage");
    const { usedSize } = await cdp.send("Runtime.getHeapUsage");
    console.log(
      i + 1,
      (usedSize / 1048576).toFixed(1),
      "MiB",
      p.workers().length,
      "workers",
    );
    assert.equal(p.workers().length, 1);
  }
  assert.deepEqual(errors, []);
} finally {
  await b?.close();
  await server.close();
}
