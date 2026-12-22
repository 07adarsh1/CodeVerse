import { chromium } from "playwright";
import { preview } from "vite";
import assert from "node:assert/strict";

const server = await preview({ preview: { host: "127.0.0.1", port: 4192 } });
let browser;
try {
  browser = await chromium.launch({
    channel: process.env.CHROME_CHANNEL || "chrome",
    args: ["--enable-unsafe-swiftshader"],
  });
  const page = await browser.newPage();
  const errors = [],
    requests = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => requests.push(r.url()));
  const title = (t) => page.getByTitle(t, { exact: true });
  const button = (name) => page.getByRole("button", { name, exact: true });
  const name = page.getByLabel("GitHub repository URL", { exact: true });
  await page.goto(server.resolvedUrls.local[0]);
  await name.waitFor();
  await page.evaluate(() => document.fonts.ready);
  assert.ok(!requests.some((url) => /github\.com|\/World-|\.wasm/.test(url)));
  for (const [width, height] of [
    [320, 640],
    [390, 844],
    [768, 1024],
    [1280, 720],
    [1440, 900],
  ]) {
    await page.setViewportSize({ width, height });
    const rect = await page.locator(".planNote").boundingBox();
    assert.ok(
      rect.x >= 0 && rect.x + rect.width <= width,
      "plan link fits " + width,
    );
    assert.equal(
      await page.locator("main").evaluate((m) => m.scrollWidth),
      width,
    );
  }
  await button("How it works").click();
  await button("Next").click();
  await page.getByText("Folders become districts").waitFor();
  await button("Next").click();
  await page.getByText("Imports become connections").waitFor();
  await button("Done").click();
  await page.locator(".legend button").nth(1).click();
  await page.locator(".planNote").filter({ hasText: "src/" }).waitFor();
  await page.locator(".legend button").nth(2).click();
  await page.locator(".planNote").click();
  await page.locator(".inspector pre code").waitFor();
  assert.equal(await page.locator(".imports").innerText(), "src/index00.ts");
  await title("CodeVerse home").click();
  await name.fill("invalid");
  await button("Build city").click();
  await page.getByRole("alert").waitFor();
  await button("pmndrs/zustand").click();
  await button("Options").click();
  assert.equal(
    await page.locator("dialog input").first().inputValue(),
    "https://github.com/pmndrs/zustand",
  );
  await page.keyboard.press("Escape");
  await page.route("https://api.github.com/repos/fixture/**", async (r) => {
    const url = r.request().url();
    if (url.endsWith("/wait")) {
      await new Promise((done) => setTimeout(done, 800));
      return r.abort().catch(() => {});
    }
    if (url.endsWith("/limited"))
      return r.fulfill({
        status: 429,
        headers: {
          "access-control-allow-origin": "*",
          "retry-after": "1",
          "access-control-expose-headers": "retry-after",
        },
      });
    return r.fulfill({
      json: url.includes("/trees/")
        ? { tree: [{ type: "blob", size: 36, path: "src/test.ts" }] }
        : url.includes("/commits/")
          ? { sha: "f".repeat(40) }
          : { full_name: "fixture/project", default_branch: "main" },
    });
  });
  await name.fill("https://github.com/fixture/wait");
  await button("Build city").click();
  await button("Cancel").click();
  assert.ok(await name.isEnabled());
  await name.fill("https://github.com/fixture/project");
  await button("Build city").click();
  await page
    .locator(".repo span")
    .filter({ hasText: "fixture/project" })
    .waitFor();
  await page.goBack();
  await button("Resume city").click();
  await page
    .locator(".repo span")
    .filter({ hasText: "fixture/project" })
    .waitFor();
  await title("CodeVerse home").click();
  await name.fill("https://github.com/fixture/limited");
  await button("Build city").click();
  await page.getByRole("alert").filter({ hasText: "Retry" }).waitFor();
  assert.deepEqual(errors, []);
  console.log(
    "Landing, guide, demo imports, mobile, options, cancellation, resume and quota checks passed",
  );
} finally {
  await browser?.close();
  await server.close();
}
