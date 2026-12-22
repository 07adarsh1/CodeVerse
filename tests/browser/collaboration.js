import { chromium } from "playwright";
import { preview } from "vite";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
const live = process.argv.includes("--live");
const server = await preview({ preview: { host: "127.0.0.1", port: 4197 } });
const browser = await chromium.launch({
  channel: process.env.CHROME_CHANNEL || "chrome",
  args: ["--enable-unsafe-swiftshader", "--enable-precise-memory-info"],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on("pageerror", (e) => {
  errors.push(e.message);
  console.error(e.message);
});
const sha = (i) => i.toString(16).padStart(40, "0");
const commits = [3, 2, 1].map((i) => ({
  sha: sha(i),
  author: i > 1 ? { login: i === 2 ? "Ada" : "Jo" } : null,
  commit: {
    message: "Commit " + i,
    author: { name: "Ada" },
    committer: { date: "2025-01-0" + i + "T00:00:00Z" },
  },
  parents: i > 1 ? [{ sha: sha(i - 1) }] : [],
  files: [{ filename: "src/a.ts" }, { filename: "src/b.ts" }],
}));
const files = [
  { filename: "src/a.ts", status: "modified" },
  {
    filename: "src/new.ts",
    previous_filename: "src/old.ts",
    status: "renamed",
  },
  { filename: "src/delete.md", status: "removed" },
  { filename: "src/create.md", status: "added" },
];
const pulls = [1, 2, 3].map((n) => ({
  number: n,
  title: "Review " + n,
  user: { login: "Ada" },
  labels: [{ name: "design" }],
  state: n === 1 ? "open" : "closed",
  merged_at: n === 3 ? "2025-01-01" : null,
  head: { ref: "topic", repo: { full_name: "fork/project" }, sha: sha(4) },
  base: { ref: "main", sha: sha(3) },
  additions: 5,
  deletions: 2,
  changed_files: 4,
  body: "<img src=x onerror=alert(1)>",
}));
const file = (path, num) => ({ type: "blob", path, sha: sha(num), size: 300 });
const calls = [];
if (!live) {
  await page.route("https://api.github.com/**", async (route) => {
    const u = new URL(route.request().url()),
      path = u.pathname.split("/").slice(4).join("/");
    calls.push(path);
    let json;
    if (!path) json = { full_name: "base/project", default_branch: "main" };
    else if (path === "commits/HEAD" || path === "commits/main")
      json = commits[0];
    else if (path === "commits") json = commits;
    else if (path.startsWith("commits/"))
      json = commits.find((c) => path.endsWith(c.sha));
    else if (path === "pulls")
      json = pulls.filter((p) => p.state === u.searchParams.get("state"));
    else if (path.endsWith("/files")) json = files;
    else if (path.endsWith("/reviews"))
      json = [
        {
          state: "APPROVED",
          body: "<script>throw 1</script>",
          user: { login: "Jo" },
        },
      ];
    else if (path.startsWith("pulls/"))
      json = pulls[Number(path.split("/")[1]) - 1];
    else if (path.startsWith("compare/"))
      json = { merge_base_commit: { sha: sha(2) } };
    else if (path === "contributors")
      json = [{ login: "Ada", contributions: 4 }];
    else if (path.startsWith("git/trees/")) {
      const fork = u.pathname.includes("/fork/");
      json = {
        tree: [
          file("src/a.ts", fork ? 11 : 10),
          file("src/b.ts", 12),
          file(fork ? "src/new.ts" : "src/old.ts", fork ? 14 : 13),
          file(fork ? "src/create.md" : "src/delete.md", fork ? 15 : 16),
          ...Array.from({ length: 260 }, (_, i) => ({
            ...file("dir" + Math.floor(i / 30) + "/" + i + ".md", 100 + i),
            size: 500 + i * 43,
          })),
        ],
      };
    }
    if (!json) return route.fulfill({ status: 404 });
    await route.fulfill({ json });
  });
  await page.route("https://raw.githubusercontent.com/**", async (route) => {
    const url = route.request().url();
    calls.push(url);
    await route.fulfill({
      body: url.endsWith("/a.ts")
        ? "// Example source for the browser fixture\n".repeat(70) +
          (url.includes("/fork/")
            ? 'import "./b"; export function changed(){return 2}'
            : "export function changed(){return 1}")
        : url.endsWith("/b.ts")
          ? 'import "./a";'
          : "export class Name {}",
    });
  });
} else {
  const cache = new Map();
  await page.route("https://api.github.com/**", async (route) => {
    const url = route.request().url();
    try {
      if (!cache.has(url)) {
        const r = await fetch(url);
        const left = r.headers.get("x-ratelimit-remaining");
        console.log(url, r.status, left);
        assert.ok(Number(left) > 8);
        cache.set(url, {
          status: r.status,
          json: await r.json(),
          headers: {
            "access-control-expose-headers":
              "x-ratelimit-remaining,x-ratelimit-limit,x-ratelimit-reset",
            "x-ratelimit-remaining": left,
            "x-ratelimit-limit": r.headers.get("x-ratelimit-limit"),
            "x-ratelimit-reset": r.headers.get("x-ratelimit-reset"),
          },
        });
      }
      await route.fulfill(cache.get(url));
    } catch (e) {
      errors.push(e.message);
      await route.abort();
    }
  });
}
const title = (t) => page.getByTitle(t, { exact: true }).click();
const click = (name) => page.getByRole("button", { name, exact: true }).click();
const desk = page.locator(".desk");
const shot = async (name) => {
  if (!live) return;
  await desk.evaluate((d) => (d.scrollTop = 0));
  await page.mouse.move(1, 1);
  await page.waitForTimeout(900);
  await page.screenshot({
    path: "test-results/collaboration/" + name + ".png",
  });
};
async function measure(mode) {
  await page.waitForTimeout(750);
  console.log(
    mode,
    await page.evaluate(
      () =>
        new Promise((resolve) => {
          const frames = [];
          function tick(t) {
            frames.push(t);
            if (t - frames[0] < 3000) return requestAnimationFrame(tick);
            const gaps = frames
              .slice(1)
              .map((v, i) => v - frames[i])
              .sort((a, b) => a - b);
            resolve({
              fps: (1000 * gaps.length) / (t - frames[0]),
              p95: gaps[Math.floor(gaps.length * 0.95)],
              heapMiB: performance.memory.usedJSHeapSize / 1048576,
            });
          }
          requestAnimationFrame(tick);
        }),
    ),
  );
}
try {
  if (live || process.argv.includes("--capture-fixture"))
    await mkdir("test-results/collaboration", { recursive: true });
  await page.goto(server.resolvedUrls.local[0] + "#explore");
  await page.waitForSelector("canvas");
  async function load(name) {
    await title("Import repository");
    await page
      .locator("dialog input")
      .first()
      .fill("https://github.com/" + name);
    await page.getByText("Build city").click();
    await page.locator("dialog").waitFor({ state: "detached" });
  }
  await load(live ? "pmndrs/zustand" : "base/project");
  await title("Pull requests");
  if (!live) {
    await page.getByLabel("PR status").selectOption("closed");
    await desk.getByText("#2 Review 2").click();
    await desk.getByText(/closed · Ada/).waitFor();
    await click("← All requests");
    await page.getByLabel("PR status").selectOption("merged");
    await desk.getByText("#3 Review 3").click();
    await desk.getByText(/merged · Ada/).waitFor();
    await click("← All requests");
    await page.getByLabel("PR status").selectOption("open");
    await desk.getByText("#1 Review 1").waitFor();
  }
  await desk.locator("button.cardRow").first().click();
  if (!live) {
    await desk.getByText("Description & dates").click();
    assert.equal(await desk.locator("img").count(), 0);
    await desk.getByText("Reviews", { exact: true }).click();
    await click("Load reviews");
    await desk.getByText(/APPROVED/).waitFor();
    assert.equal(await desk.locator("script").count(), 0);
  }
  await click("PR city");
  await desk.locator("h4").first().waitFor({ timeout: 15000 });
  console.log(await desk.innerText().then((t) => t.slice(-600)));
  await shot("pull-request");
  await measure("pull");
  if (!live) {
    await desk.getByText(/PR files verified/).waitFor();
    for (const kind of ["added", "removed", "modified", "renamed"])
      assert.equal(await desk.locator("button." + kind).count(), 1);
    await click("Dim unchanged buildings");
    assert.equal(
      await desk
        .getByText("Dim unchanged buildings")
        .getAttribute("aria-pressed"),
      "true",
    );
    await click("Dim unchanged buildings");
    await click("Analyze impact · up to 40 files per side");
    await desk.getByText("New links closing cycles · 1").waitFor();
    await desk.getByText("Changed declarations · 1").waitFor();
    if (process.argv.includes("--capture-fixture")) {
      await desk.getByText("New links closing cycles · 1").click();
      await desk.getByText("Changed declarations · 1").click();
      await desk.getByText("Added resolved links · 1").scrollIntoViewIfNeeded();
      await page.screenshot({
        path: "test-results/collaboration/fixture-impact.png",
      });
    }
  }
  await desk.locator("button.modified").first().click();
  await click("Side by side");
  await page.locator(".diff .plus").first().waitFor({ timeout: 12000 });
  if (!live) {
    assert.ok(
      calls.some((c) => c.includes("/fork/project/" + sha(4) + "/src/a.ts")),
    );
    assert.ok(
      calls.some((c) => c.includes("/base/project/" + sha(2) + "/src/a.ts")),
    );
  }
  assert.ok(
    await page
      .locator(".diff .plus")
      .first()
      .evaluate((el) => {
        const box = el.closest("pre").getBoundingClientRect();
        const rect = el.getBoundingClientRect();
        return rect.top >= box.top && rect.top < box.bottom;
      }),
  );
  if (!live && process.argv.includes("--capture-fixture")) {
    await page.waitForTimeout(1100);
    await page.screenshot({
      path: "test-results/collaboration/fixture-split.png",
    });
  }
  await shot("comparison");
  await title("Close comparison file");
  if (!live) {
    await click("Direct base diff");
    await desk.getByText(/Direct base → head/).waitFor();
  }
  await title("Contributors");
  assert.equal(
    await page.locator(".repo span").innerText(),
    live ? "pmndrs/zustand" : "base/project",
  );
  await click("Sample 10 commits");
  await desk.getByText(/Activity ·/).waitFor();
  await desk.locator("fieldset:not([disabled])").waitFor();
  console.log((await desk.innerText()).slice(0, 550));
  await shot("contributors");
  await measure("contributors");
  await page.getByLabel("Contribution view").selectOption("Frequency");
  await page.getByLabel("Contribution view").selectOption("Shared");
  if (!live) {
    await desk.getByText(/2 city matches/).waitFor();
    await page.getByLabel("Contributor filter").selectOption("@Ada");
    await desk.getByText("Frequent files · top 20").click();
    await desk.getByText(/× src\/a.ts/).click();
    await page.locator(".credit").filter({ hasText: "Latest @Jo" }).waitFor();
    await page.keyboard.press("Escape");
    await title("Time Machine");
    await title("History and filters");
    await page.getByLabel("Timeline contributor").selectOption("@Ada");
    await page.locator(".commit b").filter({ hasText: "Commit 2" }).waitFor();
    await title("Close time machine");
    await page.setViewportSize({ width: 390, height: 844 });
    const bounds = await desk.boundingBox();
    assert.ok(bounds.x + bounds.width <= 391);
  } else if (!process.argv.includes("--zustand-only")) {
    await load("sindresorhus/slugify");
    await title("Pull requests");
    await desk.locator("button.cardRow").first().click();
    await click("PR city");
    await desk.locator("h4").first().waitFor({ timeout: 15000 });
    console.log((await desk.innerText()).slice(-450));
  }
  assert.deepEqual(errors, []);
  console.log("Phase 4 browser checks passed");
} catch (e) {
  console.error(
    (await desk.innerText({ timeout: 1000 }).catch(() => "")).slice(-900),
    errors,
  );
  throw e;
} finally {
  await browser.close();
  await server.close();
}
