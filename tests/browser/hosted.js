import { chromium } from "playwright";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const origin = "https://cv.test";
const config = JSON.parse(await readFile("vercel.json", "utf8"));
const headers = Object.fromEntries(
  config.headers[0].headers.map(({ key, value }) => [key, value]),
);
const browser = await chromium.launch({
  channel: process.env.CHROME_CHANNEL || "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  p.setDefaultTimeout(15000);
  const failures = [];
  p.on("pageerror", (e) => failures.push(e.message));
  let signed = false;
  const seen = [];
  await p.route("**/*", async (r) => {
    const req = r.request();
    const u = new URL(req.url());
    if (u.origin !== origin) {
      failures.push("off-site request");
      return r.abort();
    }
    if (u.pathname !== "/api/codeverse") {
      const file = u.pathname === "/" ? "/index.html" : u.pathname;
      assert.ok(file === "/index.html" || file.startsWith("/assets/"));
      return r.fulfill({ path: "dist" + file, headers });
    }
    const action = u.searchParams.get("action");
    seen.push(action);
    if (action === "session")
      return r.fulfill({
        json: signed ? { login: "test", csrf: "test-csrf" } : {},
      });
    if (req.headers().origin !== origin)
      failures.push("missing origin " + action);
    if (action === "login") {
      signed = true;
      return r.fulfill({ status: 303, headers: { Location: origin + "/" } });
    }
    if (req.headers()["x-codeverse"] !== "test-csrf")
      failures.push("missing session proof");
    if (action === "logout") {
      signed = false;
      return r.fulfill({ json: {} });
    }
    if (action === "status")
      return r.fulfill({
        json: { model: "test", refresh: [], remaining: 4, restricted: false },
      });
    if (action === "chat")
      return r.fulfill({
        contentType: "application/x-ndjson",
        body: '{"refs":[],"remaining":3}\n{"text":"Stream received"}\n{"done":true}\n',
      });
    const { path } = req.postDataJSON();
    if (path.startsWith("/git/blobs/"))
      return r.fulfill({ body: "export const demo=1;" });
    return r.fulfill({
      json: !path
        ? { full_name: "sample/app", private: false }
        : path.startsWith("/commits/")
          ? { sha: "a".repeat(40) }
          : {
              tree: [
                { type: "blob", path: "app.ts", size: 20, sha: "b".repeat(40) },
              ],
            },
    });
  });
  await p.goto(origin);
  const title = (t) => p.getByTitle(t, { exact: true }).click();
  await title("Sign in with GitHub");
  await p.getByTitle("Sign out @test").waitFor();
  await p
    .getByLabel("GitHub repository URL")
    .fill("https://github.com/sample/app");
  await p.getByText("Build city").click();
  await title("AI assistant");
  await p.getByLabel("Ask CodeVerse", { exact: true }).fill("Explain app.ts");
  await title("Send question");
  await p.getByText("Stream received").waitFor();
  await title("Sign out @test");
  await p.getByTitle("Sign in with GitHub").waitFor();
  assert.ok(seen.includes("chat") && seen.includes("github") && !signed);
  assert.deepEqual(failures, []);
  console.log(
    "Hosted UI with simulated HTTPS endpoints: sign-in, import, stream and logout passed",
  );
} finally {
  await browser.close();
}
