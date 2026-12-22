import { test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { gateway } from "../../api/codeverse.mjs";
import { database, digest, vault, sharedLimits } from "../../server/store.mjs";

test("Vercel Redis uses the paired REST credential and rejects incomplete configuration", async (t) => {
  const managed = {
    KV_REST_API_URL: "https://test.upstash.io",
    KV_REST_API_TOKEN: "mock-write",
    KV_REST_API_READ_ONLY_TOKEN: "mock-read",
  };
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url, managed.KV_REST_API_URL);
    assert.equal(options.headers.authorization, "Bearer mock-write");
    assert.equal(options.redirect, "error");
    return Response.json({ result: "PONG" });
  });
  assert.equal(await database(managed)("PING"), "PONG");
  assert.equal(
    await database({
      UPSTASH_REDIS_REST_URL: managed.KV_REST_API_URL,
      UPSTASH_REDIS_REST_TOKEN: "mock-write",
    })("PING"),
    "PONG",
  );
  assert.throws(() =>
    database({
      ...managed,
      KV_REST_API_TOKEN: "",
      UPSTASH_REDIS_REST_TOKEN: "unrelated",
    }),
  );
  assert.throws(() =>
    database({ ...managed, KV_REST_API_URL: "https://notupstash.io" }),
  );
});

const origin = "https://example.test",
  host = "example.test";
const env = {
  CODEVERSE_ORIGIN: origin,
  GITHUB_CLIENT_ID: "client",
  GITHUB_CLIENT_SECRET: "client-test-only",
  CODEVERSE_SESSION_KEY: "42".repeat(32),
  GROQ_API_KEY: "provider-test-only",
  AI_ENABLED: "true",
  AI_ALLOW_PRIVATE_REPOS: "true",
};
const name = "test/project",
  sha = "a".repeat(40),
  blob = "b".repeat(40);
const chat = {
  snapshots: [{ name, sha }],
  question: "Explain",
  history: [],
  context: "",
  picks: [{ side: 0, path: "a.ts", line: 1 }],
};

function fixture() {
  const records = new Map();
  const db = async (op, k, ...args) => {
    if (op === "EVAL") return 1;
    if (op === "MGET") return [null, null];
    if (op === "ZREM") return 1;
    if (op === "SET") {
      records.set(k, args[0]);
      return "OK";
    }
    const v = records.get(k);
    if (op === "GETDEL" || op === "DEL") records.delete(k);
    return v;
  };
  const id = "f".repeat(43);
  const cookie = "__Host-cv=" + id;
  async function call(action, body = {}, headers = {}) {
    const req = {
      url:
        "/api/codeverse" +
        (action.startsWith("?") ? action : "?action=" + action),
      method: action === "session" || action.startsWith("?") ? "GET" : "POST",
      headers: {
        host,
        origin,
        cookie,
        "x-codeverse": "csrf",
        "content-type": "application/json",
        ...headers,
      },
      body,
    };
    const res = Object.assign(new EventEmitter(), {
      text: "",
      headers: {},
      setHeader(k, v) {
        this.headers[k] = v;
      },
      writeHead(status, headers) {
        this.status = status;
        Object.assign(this.headers, headers);
        this.headersSent = true;
      },
      write(chunk) {
        this.text += chunk;
      },
      end(chunk = "") {
        this.text += chunk;
      },
    });
    await gateway(env, () => db)(req, res);
    return res;
  }
  const seed = () =>
    vault(db, env.CODEVERSE_SESSION_KEY).put(
      "cv:session:" + digest(id),
      { id: 27, login: "alice", csrf: "csrf", token: "github-test-only" },
      180,
    );
  return { db, records, call, seed };
}
test("GitHub PKCE binds a one-use state to the initiating browser and keeps tokens off the wire", async (t) => {
  const { call, records } = fixture();
  const start = await call("login");
  const auth = new URL(start.headers.Location);
  const cookie = start.headers["Set-Cookie"].split(";")[0];
  assert.equal(auth.searchParams.get("code_challenge_method"), "S256");
  const query = "?code=fake&state=" + auth.searchParams.get("state");
  assert.equal((await call(query)).headers.Location, "/?login=failed");
  t.mock.method(globalThis, "fetch", async (url, init) => {
    if (url.endsWith("/access_token")) {
      assert.equal(
        digest(init.body.get("code_verifier")),
        auth.searchParams.get("code_challenge"),
      );
      return Response.json({
        access_token: "github-test-only",
        token_type: "bearer",
      });
    }
    assert.equal(url, "https://api.github.com/user");
    return Response.json({ login: "alice", id: 27 });
  });
  const result = await call(query, {}, { cookie });
  assert.equal(result.headers.Location, origin + "/");
  assert.equal(
    (await call(query, {}, { cookie })).headers.Location,
    "/?login=failed",
  );
  const session = result.headers["Set-Cookie"][1];
  assert.match(session, /HttpOnly; Secure; SameSite=Lax/);
  const profile = await call("session", {}, { cookie: session.split(";")[0] });
  assert.equal(JSON.parse(profile.text).login, "alice");
  assert.ok(
    ![profile.text, session, ...records.values()]
      .join("")
      .includes("github-test-only"),
  );
});
test("origin, CSRF, logged out requests, invalid paths and logout", async () => {
  const { call, seed } = fixture();
  assert.equal((await call("github")).status, 401);
  await seed();
  for (const h of [
    { origin: "https://elsewhere.test" },
    { host: "other.test" },
    { "x-codeverse": "wrong" },
  ])
    assert.equal((await call("github", {}, h)).status, 403);
  assert.equal((await call("github", { name, path: "/outside" })).status, 400);
  assert.equal((await call("logout")).status, 200);
  assert.equal((await call("github")).status, 401);
});
test("encrypted records cannot be swapped between sessions", async () => {
  const { db, records } = fixture();
  const store = vault(db, env.CODEVERSE_SESSION_KEY);
  await store.put("a", { id: 1 }, 90);
  records.set("b", records.get("a"));
  await assert.rejects(() => store.read("b"));
});
test("hosted private reads allowed but private AI denied on either side, including after status", async (t) => {
  const { seed, call } = fixture();
  await seed();
  let restricted = false,
    groq = 0;
  t.mock.method(globalThis, "fetch", async (url, init) => {
    if (url.startsWith("https://api.groq.com/")) {
      groq++;
      assert.ok(init.body.includes("export const publicValue"));
      return new Response(
        'data: {"choices":[{"delta":{"content":"ok [S1:L1]"}}]}\n\ndata: [DONE]\n\n',
      );
    }
    assert.equal(init.headers.Authorization, "Bearer github-test-only");
    if (url.includes("/git/trees/"))
      return Response.json({
        tree: [{ path: "a.ts", type: "blob", sha: blob, size: 24 }],
      });
    if (url.includes("/git/blobs/"))
      return new Response("export const publicValue=1");
    const priv = restricted || url.endsWith("secret");
    return Response.json({
      private: priv,
      visibility: priv ? "private" : "public",
      full_name: name,
    });
  });
  assert.equal((await call("status", chat)).status, 200);
  const answer = await call("chat", chat);
  assert.match(answer.text, /S1:L1/);
  assert.match(answer.text, /"done":true/);
  assert.equal(
    (
      await call("chat", {
        ...chat,
        snapshots: [...chat.snapshots, { name: "test/secret", sha }],
      })
    ).status,
    403,
  );
  restricted = true;
  assert.equal((await call("github", { name, path: "" })).status, 200);
  assert.equal((await call("chat", { ...chat, consent: true })).status, 403);
  assert.equal(groq, 1);
});
test("shared quotas and expired leases fail closed on denial and outages", async () => {
  const config = {
    daily: 10,
    global: 20,
    output: 50,
    tokens: 500,
    concurrent: 1,
  };
  const denied = sharedLimits(async () => 0, config, 27);
  await assert.rejects(denied.acquire(), (e) => e.status === 429);
  await assert.rejects(denied.reserve("", 10), (e) => e.status === 429);
  await assert.rejects(
    sharedLimits(
      async () => {
        throw Error("offline");
      },
      config,
      27,
    ).reserve("", 10),
  );
});
