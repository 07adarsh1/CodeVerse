import { once } from "node:events";
import { spawn } from "node:child_process";
import { chromium } from "playwright";
import assert from "node:assert/strict";
const stub = `globalThis.fetch=async (url,opts)=>{
 if(opts.headers.Authorization!=="Bearer dummy-test-only")throw Error("blocked")
 if(url==="https://api.github.com/repos/test/public")return Response.json({private:false,default_branch:"main"},{headers:{"x-ratelimit-remaining":"4999","x-ratelimit-limit":"5000","x-ratelimit-reset":String(Math.ceil(Date.now()/1000)+3600)}})
 if(!url.startsWith("https://api.github.com/repos/test/"))throw Error("blocked")
 const id="a".repeat(40)
 if(url.includes("/pulls?"))return Response.json([{number:9,title:"Private change",state:"open",labels:[]}])
 if(url.includes("/contributors?"))return Response.json([{login:"fixture-user",contributions:2}])
 if(url.includes("/commits?sha="))return Response.json([{sha:id,commit:{message:"Private revision",author:{name:"Fixture"},committer:{date:"2026-01-01T00:00:00Z"}},parents:[]}])
 if(url.includes("/blobs/"))return new Response("export function hidden(){}")
 return Response.json(url.includes("/trees/")?{tree:[{type:"blob",path:"lib/a.ts",sha:id,size:26}]}:url.includes("/commits?")?[{sha:id,commit:{committer:{date:"2026-01-01"},message:"fixture change"}}]:url.includes("/commits/")?{sha:id}:{private:true,default_branch:"main"})
}`;
const child = spawn(
  process.execPath,
  [
    "--import",
    "data:text/javascript," + encodeURIComponent(stub),
    "server/private.mjs",
  ],
  {
    env: {
      ...process.env,
      CODEVERSE_REPO: "test/secret,test/public",
      CODEVERSE_TOKEN: "dummy-test-only",
    },
  },
);
let browser;
try {
  const [line] = await once(child.stdout, "data");
  const url = new URL(line.toString().trim().split(" ").pop());
  browser = await chromium.launch({
    channel: process.env.CHROME_CHANNEL || "chrome",
    args: ["--enable-unsafe-swiftshader"],
  });
  const p = await browser.newPage();
  const issues = [];
  p.on("pageerror", (e) => issues.push(e.message));
  p.on("request", (r) => {
    if (
      !r.url().startsWith(url.origin + "/") ||
      JSON.stringify(r.headers()).includes("dummy-test-only")
    )
      issues.push("Unexpected request");
  });
  const response = await p.goto(url.href);
  assert.match(
    response.headers()["content-security-policy"],
    /default-src 'self'/,
  );
  assert.equal(response.headers()["cache-control"], "no-store");

  await p.locator(".brand img").evaluate((image) => image.decode());
  await p.getByTitle("Import repository").click();
  assert.equal(p.url(), url.origin + "/");
  await p.locator("dialog input").fill("https://github.com/test/secret");
  await p.getByText("Build city").click();
  await p.locator("dialog").waitFor({ state: "detached" });
  await p.getByTitle("Pull requests").click();
  await p.getByText("#9 Private change").waitFor();
  await p.getByTitle("Contributors").click();
  await p.getByText("@fixture-user ↗").waitFor();
  await p.getByTitle("Close workspace").click();
  await p.getByTitle("Time Machine").click();
  await p
    .locator(".commit b")
    .filter({ hasText: "Private revision" })
    .waitFor();
  await p.getByText(/1 commit · Complete history/).waitFor();
  await p.getByTitle("Close time machine").click();
  await p.getByTitle("Search files").click();
  await p.locator(".results button").click();
  await p.locator("pre code").filter({ hasText: "hidden" }).waitFor();
  await p.getByLabel("Symbols").waitFor();
  await p.getByText("Last change to this file").click();
  await p.getByText(/fixture change/).waitFor();
  assert.equal(
    await p.evaluate(() => localStorage.length + sessionStorage.length),
    0,
  );
  await p.keyboard.press("Escape");
  await p.getByTitle("Import repository").click();
  await p
    .locator("dialog input")
    .first()
    .fill("https://github.com/test/public");
  await p.getByText("Build city").click();
  await p.locator("dialog").waitFor({ state: "detached" });
  await p
    .locator(".apiBudget")
    .filter({ hasText: /4999 \/ 5000 remaining.*resets/ })
    .waitFor();
  assert.deepEqual(issues, []);
  console.log("Local authenticated browser flow passed with stub upstream");
} finally {
  await browser?.close();
  child.kill();
}
