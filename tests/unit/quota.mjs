import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { request, readSource, shareSources } from "../../src/github/github.ts";
import { quota, blocked, observe } from "../../src/github/quota.ts";
const signal = new AbortController().signal;
const reset = Math.floor(Date.now() / 1000) + 3600;
function headers(left) {
  return {
    "x-ratelimit-limit": "60",
    "x-ratelimit-remaining": String(left),
    "x-ratelimit-reset": String(reset),
  };
}
afterEach(() => quota.setState({}, true));

test("anonymous REST reads coalesce, support independent abort and ignore late higher counts", async (t) => {
  const c = new AbortController();
  const mock = t.mock.method(globalThis, "fetch", async (url, opts) => {
    assert.equal(url, "https://api.github.com/repos/a/b");
    assert.equal(opts.headers, undefined);
    return Response.json({ id: 123 }, { headers: headers(5) });
  });
  const one = request("a/b", "", c.signal),
    two = request("a/b", "", signal),
    three = request("a/b", "", signal);
  c.abort();
  await assert.rejects(one, /abort/i);
  for (const r of [two, three])
    assert.deepEqual(await (await r).json(), { id: 123 });
  assert.equal(mock.mock.callCount(), 1);
  await observe(new Response("", { headers: headers(10) }), true);
  assert.equal(quota.getState().remaining, 5);
  assert.equal(quota.getState().limit, 60);
});

test("last successful response is usable, further REST calls stop until reset", async (t) => {
  const mock = t.mock.method(
    globalThis,
    "fetch",
    async () => new Response("ok", { headers: headers(0) }),
  );
  assert.equal(await (await request("a/b", "", signal)).text(), "ok");
  await assert.rejects(request("a/b", "", signal), { kind: "quota" });
  assert.equal(mock.mock.callCount(), 1);
  t.mock.method(Date, "now", () => reset * 1000 + 10);
  assert.equal(blocked(), false);
  assert.equal(quota.getState().remaining, undefined);
  await request("a/b", "", signal);
  assert.equal(mock.mock.callCount(), 2);
});

test("distinguishes normal reset headers on denied reads from secondary limits and bad credentials", async () => {
  for (const [status, body, kind] of [
    [401, "", "authentication"],
    [403, "forbidden", "permission"],
    [403, "secondary rate limit", "quota"],
  ]) {
    await assert.rejects(
      observe(new Response(body, { status, headers: headers(31) }), true),
      { kind },
    );
    assert.equal(blocked(), kind === "quota");
  }
  assert.ok(quota.getState().until < reset * 1000);
});

test("blob cache survives historical moves and stays isolated between imports", async (t) => {
  const a = { name: "a/b", sha: "abc" },
    b = { ...a, sha: "def" },
    file = { sha: "blob", path: "a.ts", size: 3 };
  const mock = t.mock.method(
    globalThis,
    "fetch",
    async () => new Response("abc"),
  );
  await readSource(a, file, signal);
  shareSources(a, b);
  assert.equal(await readSource(b, { ...file, path: "new.ts" }, signal), "abc");
  assert.equal(mock.mock.callCount(), 1);
  await readSource({ ...b }, file, signal);
  assert.equal(mock.mock.callCount(), 2);
});
