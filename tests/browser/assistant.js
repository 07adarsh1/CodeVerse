import { fork } from "node:child_process";
import { once } from "node:events";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import assert from "node:assert/strict";
const child = fork("server/private.mjs", [], {
  silent: true,
  execArgv: ["--import", "./tests/fixtures/ai-upstream.js"],
  env: {
    ...process.env,
    CODEVERSE_REPO: "test/atlas,test/private",
    CODEVERSE_TOKEN: "test-only-github",
    AI_ENABLED: "true",
    AI_PROVIDER: "groq",
    GROQ_API_KEY: "mock-groq-only",
    AI_ALLOW_PRIVATE_REPOS: "true",
  },
});
let browser, p;
const seen = [];
child.on("message", (msg) => seen.push(msg));
try {
  const [line] = await once(child.stdout, "data");
  const url = new URL(line.toString().trim().split(" ").pop());
  browser = await chromium.launch({
    channel: process.env.CHROME_CHANNEL || "chrome",
    args: ["--enable-unsafe-swiftshader", "--enable-precise-memory-info"],
  });
  p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  p.setDefaultTimeout(14000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("request", (r) => {
    if (
      !r.url().startsWith(url.origin + "/") ||
      /mock-groq-only|test-only-github/.test(
        JSON.stringify(r.headers()) + r.postData(),
      )
    )
      errors.push("unsafe request");
  });
  const title = (t) => p.getByTitle(t, { exact: true }).click();
  const box = p.getByLabel("Ask CodeVerse", { exact: true });
  const panel = p.locator(".aiPanel");
  const capture = async (name) => {
    if (!process.argv.includes("--capture")) return;
    await mkdir("test-results/assistant", { recursive: true });
    await p.mouse.move(3, 3);
    await p.waitForTimeout(500);
    await p.screenshot({ path: "test-results/assistant/" + name + ".png" });
  };
  const ask = async (q) => {
    await box.fill(q);
    await title("Send question");
  };
  const ready = async () => {
    await panel.locator(".aiMarkdown").last().waitFor();
    await panel.locator("form button[title='Send question']").waitFor();
  };
  async function load(name) {
    await title("Import repository");
    await p
      .locator("dialog input")
      .first()
      .fill("https://github.com/test/" + name);
    await p.getByText("Build city").click();
    await p.locator("dialog").waitFor({ state: "detached" });
  }
  async function measure(label) {
    const data = await p.evaluate(
      () =>
        new Promise((resolve) => {
          const times = [];
          function frame(t) {
            times.push(t);
            if (t - times[0] < 3000) return requestAnimationFrame(frame);
            const gaps = times
              .slice(1)
              .map((x, i) => x - times[i])
              .sort((a, b) => a - b);
            resolve({
              fps: (gaps.length * 1000) / (t - times[0]),
              p95: gaps[Math.floor(gaps.length * 0.95)],
              heapMiB: performance.memory.usedJSHeapSize / 1048576,
            });
          }
          requestAnimationFrame(frame);
        }),
    );
    console.log(label, data);
  }
  await p.goto(url.href);
  await p.locator("canvas").waitFor();
  assert.equal(
    (await p.request.post(url.origin + "/ai/chat", { data: {} })).status(),
    403,
  );
  await title("AI assistant");
  await panel.getByText(/AI is off/).waitFor();
  await title("Close assistant");
  await load("atlas");
  await title("Search files");
  await p.locator("dialog input").first().fill("src/reader.ts");
  await p.keyboard.press("Enter");
  await p.locator(".inspector pre").waitFor();
  await p.getByText("Ask AI about this file").click();
  await box.waitFor();
  await p.waitForTimeout(1800);
  await measure("open");
  await ask("Trace the reader and suggest what to review.");
  await panel.locator(".aiPartial").filter({ hasText: "Reader" }).waitFor();
  await measure("streaming");
  assert.ok(await p.getByTitle("Stop generation").isVisible());
  await ready();
  await panel.getByText("Highlight", { exact: true }).click();
  await capture("assistant");
  const range = panel.locator(".aiMarkdown .aiRef").first();
  assert.match(await range.innerText(), /^\[S\d+:L2‑L3\]$/);
  await range.click();
  await p.locator(".inspector pre").waitFor();
  await title("Expand assistant");
  await ask("unsafe");
  await ready();
  assert.equal(await panel.locator("img,script,a").count(), 0);
  assert.equal(
    await panel.locator(".aiMarkdown").last().locator(".aiRef").count(),
    1,
  );
  assert.equal(seen.filter((m) => m.request).at(-1).history, 1);
  await title("Clear conversation");
  await ask("cancel");
  await panel.locator(".aiPartial").filter({ hasText: "Reader" }).waitFor();
  await title("Stop generation");
  await p.waitForTimeout(400);
  assert.ok(seen.some((m) => m.aborted));
  await title("Clear conversation");
  await ask("limit");
  await panel
    .getByRole("alert")
    .filter({ hasText: /quota exhausted/ })
    .waitFor();
  await title("Clear conversation");
  await box.fill("reader");
  await title("Send question");
  await ready();
  await title("Regenerate");
  await ready();
  await title("Clear conversation");
  await title("Close assistant");
  await p.keyboard.press("Escape");
  await title("Time Machine");
  await p
    .locator(".machine .commit b")
    .filter({ hasText: "Snapshot 3" })
    .waitFor();
  await p.locator(".machine").getByText("Ask AI", { exact: true }).click();
  await ask("cancel reader");
  await panel.locator(".aiPartial").filter({ hasText: "Reader" }).waitFor();
  await title("Previous commit");
  await p.locator(".aiScope").filter({ hasText: "test/atlas" }).waitFor();
  await p
    .locator(".machine .commit b")
    .filter({ hasText: "Snapshot 2" })
    .waitFor();
  assert.equal(await panel.locator("article").count(), 0);
  await p.waitForTimeout(400);
  assert.equal(seen.filter((m) => m.aborted).length, 2);
  await ask("reader");
  await ready();
  assert.ok(
    seen
      .filter((m) => m.request)
      .at(-1)
      .sha.startsWith("2"),
  );
  assert.equal(seen.filter((m) => m.request).at(-1).history, 0);
  await title("Close time machine");
  await title("Close assistant");
  await title("Pull requests");
  await p.getByText("#8 Improve reader").click();
  await p.getByText("PR city", { exact: true }).click();
  await p.getByText("Analyze impact · up to 40 files per side").click();
  await p.getByText("Impact · static sample").waitFor();
  await p.getByText("Ask AI to review").click();
  await title("Send question");
  await ready();
  await panel.getByText(/PR #8 · Files verified/).waitFor();
  await capture("review");
  await title("Close workspace");
  await load("private");
  await box.waitFor();
  await box.fill("What does the reader do?");
  assert.ok(await p.getByTitle("Send question").isDisabled());
  await panel.locator("input[type=checkbox]").check();
  await title("Send question");
  await ready();
  assert.ok(!(await panel.locator("input[type=checkbox]").isChecked()));
  await p.setViewportSize({ width: 390, height: 844 });
  const rect = await panel.boundingBox();
  assert.ok(rect.x >= 0 && rect.x + rect.width <= 391);
  await capture("mobile");
  assert.equal(
    await p.evaluate(() => localStorage.length + sessionStorage.length),
    0,
  );
  assert.deepEqual(errors, []);
  console.log("Assistant browser checks passed");
} catch (e) {
  console.error(
    await p
      ?.locator(".aiPanel")
      .innerText({ timeout: 1000 })
      .catch(() => "Panel unavailable"),
  );
  throw e;
} finally {
  await browser?.close();
  child.kill();
}
