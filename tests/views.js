import { chromium } from "playwright";
import { preview } from "vite";
const server = await preview({ preview: { host: "127.0.0.1", port: 4190 } });
let b;
try {
  b = await chromium.launch({
    channel: process.env.CHROME_CHANNEL || "chrome",
    args: ["--enable-unsafe-swiftshader"],
  });
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  p.on("pageerror", (e) => {
    throw e;
  });
  p.on("console", (m) => {
    if (m.type() === "error") console.log(m.text().slice(-1300));
  });
  await p.goto(server.resolvedUrls.local[0] + "#explore");
  await p.waitForSelector("canvas");
  await p.getByTitle("Settings").click();
  await p.getByText("High", { exact: true }).click();
  await p.keyboard.press("Escape");
  const save = async (name) => {
    await p.mouse.move(2, 2);
    await p.evaluate(() => document.activeElement.blur());
    await p.waitForTimeout(850);
    await p.screenshot({
      path:
        (process.argv.includes("--check") ? ".check-views/" : "docs/") +
        name +
        ".png",
    });
    console.log("saved", name);
  };
  for (const mode of ["aerial", "street"]) {
    if (mode === "street") {
      await p.getByText("Walk", { exact: true }).click();
      await p.waitForTimeout(3900);
      console.log(await p.locator(".hint").innerText());
    }
    for (const [key, t] of [
      ["sunrise", 427],
      ["day", 750],
      ["sunset", 1110],
      ["night", 0],
    ]) {
      await p.locator(".clock input").fill(String(t));
      await save(mode + "-" + key);
    }
  }
  await p.locator(".clock input").fill("700");
  await p.keyboard.down("w");
  await p.waitForTimeout(1650);
  await p.keyboard.up("w");
  await save("walking");
  await p.getByText("Tour", { exact: true }).click();
  await p.waitForTimeout(5200);
  await save("tour");
} finally {
  await b?.close();
  await server.close();
}
