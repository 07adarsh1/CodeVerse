import { chromium } from "playwright";
import { preview } from "vite";
import assert from "node:assert/strict";

const server = await preview({ preview: { host: "127.0.0.1", port: 4175 } });
let browser;
try {
  browser = await chromium.launch({
    channel: process.env.CHROME_CHANNEL || undefined,
    args: ["--enable-unsafe-swiftshader"],
  });
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (
      m.type() === "error" &&
      !(
        m.location().url === "https://api.github.com/repos/fixture/limited" &&
        m.text().includes("429")
      )
    )
      errors.push(m.text());
  });
  await page.goto(server.resolvedUrls.local[0] + "#explore");
  await page.locator("canvas").waitFor();
  await page.waitForFunction(() => document.getElementById("pin-0")?.style.top);
  await page.mouse.click(760, 320);
  await page.locator("aside").waitFor();
  await page.keyboard.press("Escape");
  await page.keyboard.press("/");
  await page.locator("dialog input").fill("src/layout01.ts");
  await page.keyboard.press("Enter");
  await page.locator("pre code").waitFor();
  await page.locator(".linkToggle").click();
  assert.equal(await page.locator(".imports").innerText(), "src/index00.ts");
  await page.keyboard.press("Escape");
  await page.getByTitle("Reset view").click();
  await page.locator("input[type=range]").fill("0");
  await page.getByText("Night", { exact: true }).waitFor();
  await page.getByText("Cycle", { exact: true }).click();
  await page.waitForFunction(
    () => document.querySelector("strong").textContent !== "00:00",
  );
  await page.getByTitle("Settings").click();
  await page.getByText("Rain", { exact: true }).click();
  await page.getByText("Low", { exact: true }).click();
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForFunction(
    () => document.querySelector(".overview button").ariaExpanded === "false",
  );
  await page.getByTitle("Repository tools").click();
  await page.getByTitle("File tree").click();
  await page.locator(".tree").waitFor();
  assert.equal(await page.locator(".tools").isVisible(), false);
  await page.getByTitle("Close file tree").click();
  await page.getByTitle("Time of day controls").click();
  await page.getByLabel("Time of day", { exact: true }).fill("720");
  await page.getByText("Daylight", { exact: true }).waitFor();
  await page.getByTitle("Time of day controls").click();
  assert.ok(
    await page.evaluate(() => {
      const elements = document.querySelectorAll(
        "header, .overview, .clock, .zoom, .layers, nav",
      );
      const rects = Array.from(elements, (el) => el.getBoundingClientRect());
      return rects.every(
        (a, i) =>
          a.left >= 0 &&
          a.right <= innerWidth &&
          rects
            .slice(i + 1)
            .every(
              (b) =>
                a.right <= b.left ||
                a.left >= b.right ||
                a.bottom <= b.top ||
                a.top >= b.bottom,
            ),
      );
    }),
  );
  await page.getByTitle("Import repository").click();
  await page.locator("dialog input").fill("invalid");
  await page.getByText("Build city").click();
  await page.getByRole("alert").waitFor();
  // Exercise the same mobile UI even when the public quota is exhausted.
  await page.route("https://api.github.com/repos/fixture/limited", (r) =>
    r.fulfill({
      status: 429,
      headers: {
        "retry-after": "17",
        "access-control-allow-origin": "*",
        "access-control-expose-headers": "retry-after",
      },
    }),
  );
  await page.locator("dialog input").fill("https://github.com/fixture/limited");
  await page.getByText("Build city").click();
  await page
    .getByRole("alert")
    .filter({ hasText: "Retry in 17 seconds" })
    .waitFor();
  if (process.env.LIVE_GITHUB) {
    await page.reload();
    await page.getByTitle("Import repository").click();
    await page
      .locator("dialog input")
      .fill("https://github.com/octocat/Hello-World");
    await page.getByText("Build city").click();
    await page.locator("dialog").waitFor({ state: "detached" });
    await page.keyboard.press("/");
    await page.locator(".results button").first().click();
    await page.waitForFunction(() =>
      document.querySelector("pre")?.textContent.includes("Hello World"),
    );
  }
  assert.deepEqual(errors, []);
  console.log("Browser smoke test passed");
} finally {
  await browser?.close();
  await server.close();
}
