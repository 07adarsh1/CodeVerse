import { chromium } from "playwright";
import { preview } from "vite";
import assert from "node:assert/strict";
const server = await preview({ preview: { host: "127.0.0.1", port: 4186 } });
const browser = await chromium.launch({
  channel: process.env.CHROME_CHANNEL || "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
const p = await browser.newPage({ viewport: { width: 1366, height: 850 } });
const errors = [];
p.on("pageerror", (e) => errors.push(e.message));
const title = (s) => p.getByTitle(s, { exact: true }).click();
const esc = () => p.keyboard.press("Escape");
try {
  await p.goto(server.resolvedUrls.local[0] + "#explore");
  await p.locator("canvas").waitFor();
  await title("File tree");
  await p.locator(".tree button").filter({ hasText: "src/" }).first().click();
  await p.locator(".tree button").filter({ hasText: "layout01.ts" }).click();
  await p.locator("pre code").waitFor();
  await p.getByLabel("Find in file").fill("value4");
  await p.getByLabel("Symbols").waitFor();
  assert.ok((await p.locator(".numbers").innerText()).includes("4"));
  await title("Analytics");
  const start = performance.now();
  await p.getByText("Index repository").click();
  await p
    .getByText("576 / 576 files indexed", { exact: false })
    .waitFor({ timeout: 60000 });
  console.log("Demo index ms", Math.round(performance.now() - start));
  assert.match(await p.locator(".intel").innerText(), /315 resolved/);
  await esc();
  await title("Dependencies");
  await p.locator(".results button").first().click();
  assert.equal(await p.getByLabel("Graph root").inputValue(), "src/index00.ts");
  await p.getByLabel("Relationship or search type").selectOption("Incoming");
  assert.equal(await p.locator(".results button").count(), 63);
  await esc();
  await title("Search files");
  await p.getByLabel("Relationship or search type").selectOption("Content");
  await p.locator("dialog input").fill("Sample documentation");
  await p.locator(".results mark").first().waitFor();
  await p.keyboard.press("ArrowDown");
  await p.keyboard.press("Enter");
  await p
    .locator("aside pre code")
    .filter({ hasText: "Sample documentation" })
    .waitFor();
  await title("Search files");
  await p.getByLabel("Relationship or search type").selectOption("Exports");
  await p.locator("dialog input").fill("value21");
  await p.locator(".results mark").first().waitFor();
  await p.keyboard.press("Enter");
  await p.locator("aside pre code").filter({ hasText: "value21" }).waitFor();
  await p.route("https://api.github.com/**", (route) => {
    const url = route.request().url();
    return route.fulfill({
      json: url.includes("tags?")
        ? [{ name: "beta" }]
        : url.includes("/commits/")
          ? { sha: "abc" }
          : url.includes("/trees/")
            ? { tree: [{ path: "x/app.js", type: "blob", size: 90 }] }
            : { full_name: "a/b" },
    });
  });
  await p.route("https://raw.githubusercontent.com/**", (route) =>
    route.fulfill({
      body: 'export const msg = "<img src=x onerror=alert(1)>"',
    }),
  );
  await title("Import repository");
  await p.locator("dialog input").fill("https://github.com/a/b");
  await p.getByText("Revision and directory").click();
  await p.getByLabel("Revision type").selectOption("tags");
  await p.getByText("Browse", { exact: true }).click();
  await p.getByLabel("Revision", { exact: true }).selectOption("beta");
  await p.getByText("Build city").click();
  await p.locator("dialog").waitFor({ state: "detached" });
  await title("Search files");
  assert.match(await p.locator(".coverage").innerText(), /0 \/ 1 files/);
  await p.locator(".results button").click();
  await p.locator("pre .hljs-string").waitFor();
  assert.equal(await p.locator("pre img").count(), 0);
  assert.deepEqual(errors, []);
  console.log("Intelligence browser checks passed");
} catch (e) {
  console.error((await p.locator("body").innerText()).slice(0, 950), errors);
  throw e;
} finally {
  await browser.close();
  await server.close();
}
