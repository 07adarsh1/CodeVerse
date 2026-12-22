import { chromium } from "playwright";
import { preview } from "vite";
import assert from "node:assert/strict";
const server = await preview({ preview: { host: "127.0.0.1", port: 4187 } });
let browser;
try {
  browser = await chromium.launch({
    channel: process.env.CHROME_CHANNEL || "chrome",
    args: ["--enable-unsafe-swiftshader", "--enable-precise-memory-info"],
  });
  const p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  p.setDefaultTimeout(18000);
  const errors = [];
  p.on("pageerror", (e) => {
    errors.push(e.message);
    console.error(e.message);
  });
  const sha = (i) => String(i).padStart(40, "a");
  const commits = Array.from({ length: 33 }, (_, i) => ({
    sha: sha(i),
    commit: {
      message: "Revision " + i,
      author: { name: i % 2 ? "Ada" : "Sam" },
      committer: { date: new Date(Date.UTC(2025, 0, 1 + i)).toISOString() },
    },
    parents:
      i === 0
        ? []
        : i === 31
          ? [{ sha: sha(30) }, { sha: sha(23) }]
          : [{ sha: sha(i - 1) }],
    files:
      i === 32
        ? [
            {
              status: "renamed",
              filename: "new.ts",
              previous_filename: "old.ts",
            },
          ]
        : [],
  }));
  let limitOnce = true,
    requests = 0;
  let slow = false,
    cancelled = 0;
  p.on("requestfailed", (r) => {
    if (r.url().includes("trees/")) cancelled++;
  });
  await p.route("https://api.github.com/**", async (route) => {
    requests++;
    const url = new URL(route.request().url()),
      key = url.pathname.split("/").pop();
    const idx = commits.findIndex((c) => c.sha === key);
    let json = { full_name: "demo/project", default_branch: "main" };
    if (key === "HEAD" || key === "main") json = commits.at(-1);
    else if (key === "release") json = commits[25];
    else if (key === "branches") json = [{ name: "main" }];
    else if (key === "tags") json = [{ name: "release" }];
    else if (key === "commits") {
      const end = commits.findIndex(
        (c) => c.sha === url.searchParams.get("sha"),
      );
      const start = (Number(url.searchParams.get("page")) - 1) * 30;
      json = commits
        .slice(0, end + 1)
        .reverse()
        .filter(
          (c) =>
            !url.searchParams.get("since") ||
            Date.parse(c.commit.committer.date) >=
              Date.parse(url.searchParams.get("since")),
        )
        .slice(start, start + 30);
    } else if (url.pathname.includes("trees/")) {
      if (idx === 13 && limitOnce) {
        limitOnce = false;
        return route.fulfill({
          status: 429,
          headers: {
            "retry-after": "6",
            "access-control-expose-headers": "retry-after",
          },
        });
      }
      if (idx === 9) return route.fulfill({ json: { tree: [] } });
      if (slow && idx === 12)
        await new Promise((resolve) => setTimeout(resolve, 1600));
      const file = (path, id, size = 100) => ({
        path,
        type: "blob",
        sha: sha(id),
        size,
      });
      json = {
        tree: [
          file("src/code.ts", idx + 100, 1000 + idx * 240),
          file(idx === 32 ? "new.ts" : "old.ts", idx === 32 ? 72 : 71),
          file(idx === 32 ? "created.ts" : "removed.ts", idx === 32 ? 75 : 74),
          ...Array.from({ length: 540 + idx }, (_, k) =>
            file(
              "pkg" + Math.floor(k / 64) + "/file" + k + ".ts",
              k + 200,
              500 + ((k * 463) % 7800),
            ),
          ),
        ],
      };
    } else if (idx >= 0) json = commits[idx];
    await route.fulfill({ json }).catch(() => {});
  });
  await p.route("https://raw.githubusercontent.com/**", (route) =>
    route.fulfill({
      body:
        "export const revision = " +
        commits.findIndex((c) => route.request().url().includes(c.sha)) +
        ";",
    }),
  );
  const title = (t) => p.getByTitle(t, { exact: true }).click();
  const ready = async (i) => {
    await p.waitForFunction(
      (i) =>
        document.querySelector(".commit b")?.textContent === "Revision " + i &&
        !document.querySelector(".meta")?.textContent.includes("Cancel"),
      i,
    );
  };
  try {
    await p.goto(server.resolvedUrls.local[0] + "#explore");
    await p.locator("canvas").waitFor();
    await title("Import repository");
    await p.locator("dialog input").fill("https://github.com/demo/project");
    await p.getByText("Build city").click();
    await p.locator("dialog").waitFor({ state: "detached" });
    await title("Time Machine");
    await ready(32);
    await p.getByText("Load older").click();
    await p.getByText(/33 commits · Complete history/).waitFor();
    await title("Previous commit");
    await ready(31);
    assert.match(await p.locator(".commit small").innerText(), /Merge/);
    await title("Search files");
    await p.locator("dialog input").fill("src/code.ts");
    await p.keyboard.press("Enter");
    await p.locator("pre code").filter({ hasText: "31" }).waitFor();
    await p.keyboard.press("Escape");
    slow = true;
    await p.getByLabel("Commit timeline").fill("12");
    await p.waitForTimeout(350);
    await p.getByLabel("Commit timeline").fill("17");
    await ready(17);
    await p.waitForTimeout(1650);
    await ready(17);
    assert.ok(cancelled > 0);
    await title("First available");
    await ready(0);
    await p.getByLabel("Playback speed").selectOption("3");
    await p.evaluate(() => {
      window.frames3 = [];
      function tick() {
        window.frames3.push(performance.now());
        requestAnimationFrame(tick);
      }
      requestAnimationFrame(tick);
    });
    await title("Play history");
    await p.waitForFunction(
      () =>
        Number(
          document.querySelector(".commit b")?.textContent.split(" ").at(-1),
        ) >= 6,
    );
    await title("Pause history");
    console.log(
      await p.evaluate(() => {
        const t = window.frames3;
        const gaps = t
          .slice(1)
          .map((v, i) => v - t[i])
          .sort((a, b) => a - b);
        return {
          fps: ((t.length - 1) * 1000) / (t.at(-1) - t[0]),
          p95: gaps[Math.floor(0.95 * gaps.length)],
          heapMiB: performance.memory.usedJSHeapSize / 1048576,
        };
      }),
    );
    await title("Latest available");
    await ready(32);
    await title("Compare commits");
    await p.getByLabel("Choose base commit").selectOption(sha(31));
    await p
      .locator(".historyDrawer .entry.renamed")
      .filter({ hasText: "new.ts" })
      .waitFor();
    await p
      .locator(".historyDrawer .entry.modified")
      .filter({ hasText: "code.ts" })
      .click();
    await p.locator(".diff .minus").filter({ hasText: "31" }).waitFor();
    await p.locator(".diff .plus").filter({ hasText: "32" }).waitFor();
    await title("Close comparison file");
    await title("Compare commits");
    await p
      .locator(".historyDrawer .entry.removed")
      .filter({ hasText: "removed.ts" })
      .click();
    await p.locator(".diff .minus").filter({ hasText: "31" }).waitFor();
    await title("Close comparison file");
    await title("Historical analytics");
    await p.getByText(/Sampled .* loaded commits/).waitFor();
    assert.ok((await p.locator(".trend").count()) > 4);
    await title("History and filters");
    await p.getByText("Tags", { exact: true }).click();
    await p.getByLabel("History ref").selectOption("release");
    await p.getByLabel("From UTC").fill("2025-01-21");
    await p.getByText("Apply", { exact: true }).click();
    await ready(25);
    await p.getByText(/6 commits · Complete range/).waitFor();
    await title("History and filters");
    await p.getByText("Branches", { exact: true }).click();
    await p.getByLabel("History ref").selectOption("main");
    await p.getByLabel("From UTC").fill("");
    await p.getByText("Apply", { exact: true }).click();
    await ready(32);
    await title("Compare commits");
    await p.getByText("Clear comparison").click();
    await title("Close drawer");
    slow = false;
    await p.getByLabel("Commit timeline").fill("9");
    await ready(12);
    await title("Play history");
    await p
      .locator(".machine [role=alert]")
      .filter({ hasText: "Retry in 6 seconds" })
      .waitFor();
    await ready(12);
    await p.getByTitle("Play history").waitFor();
    assert.equal(await p.getByLabel("Commit timeline").inputValue(), "9");
    const stopped = requests;
    await title("Previous commit");
    await ready(11);
    await title("Play history");
    await ready(12);
    const retry = p.getByRole("button", { name: "Retry snapshot" });
    await retry.waitFor();
    assert.ok(await retry.isDisabled());
    assert.equal(requests, stopped);
    await retry.click();
    await ready(13);
    assert.equal(requests, stopped + 1);
    await p.getByLabel("Commit timeline").fill("6");
    await ready(9);
    assert.equal(await p.locator(".map rect").count(), 0);
    await title("Latest available");
    await ready(32);
    assert.ok((await p.locator(".map rect").count()) > 540);
    await p.setViewportSize({ width: 390, height: 844 });
    const bounds = await p.locator(".machine").boundingBox();
    assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= 391);
    await title("Close time machine");
    assert.deepEqual(errors, []);
    console.log("Timeline checks passed");
  } catch (e) {
    console.error(
      await p
        .locator(".machine")
        .innerText({ timeout: 1000 })
        .catch(() => "No timeline"),
    );
    throw e;
  }
} finally {
  await browser?.close();
  await server.close();
}
