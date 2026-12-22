import { RequestError } from "../server/ai-evidence.mjs";
import { repository } from "../server/repository.mjs";
import { database, digest, random, throttle, vault } from "../server/store.mjs";

const sid = "__Host-cv",
  stateCookie = "__Host-cv-login";
const cookie = (name, value, seconds) =>
  name +
  "=" +
  value +
  "; Max-Age=" +
  seconds +
  "; Path=/; HttpOnly; Secure; SameSite=Lax";
const readCookie = (req, name) =>
  new RegExp("(?:^|; *)" + name + "=([a-zA-Z0-9_-]{43})(?:;|$)").exec(
    req.headers.cookie || "",
  )?.[1];
function reply(res, status, value) {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(value));
}
function redirect(res, url) {
  res.writeHead(303, { Location: url });
  res.end();
}
async function payload(req) {
  if (!/^application\/json(?:;|$)/i.test(req.headers["content-type"] || ""))
    throw new RequestError(415, "JSON required.");
  let value = req.body;
  if (value === undefined) {
    const parts = [];
    let length = 0;
    for await (const part of req) {
      length += part.length;
      if (length > 32768) throw new RequestError(413, "Request too large.");
      parts.push(part);
    }
    value = Buffer.concat(parts);
  }
  const text = Buffer.isBuffer(value)
    ? value.toString()
    : typeof value === "string"
      ? value
      : JSON.stringify(value);
  if (Buffer.byteLength(text) > 32768)
    throw new RequestError(413, "Request too large.");
  const body = JSON.parse(text);
  if (!body || Array.isArray(body) || typeof body !== "object")
    throw new RequestError(400, "Invalid request.");
  return body;
}
async function github(url, options) {
  const r = await fetch(url, {
    ...options,
    redirect: "error",
    signal: AbortSignal.timeout(12000),
  });
  if (!r.ok) throw Error();
  return r.json();
}
export function gateway(env, connect = database) {
  return async function handle(req, res) {
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("X-Content-Type-Options", "nosniff");
    const origin = env.CODEVERSE_ORIGIN;
    const params = new URL(req.url, "https://localhost").searchParams;
    const action = params.get("action");
    const callback = action === null && req.method === "GET";
    try {
      if (
        !origin ||
        !env.GITHUB_CLIENT_ID ||
        !env.GITHUB_CLIENT_SECRET ||
        !origin.startsWith("https://") ||
        new URL(origin).origin !== origin
      )
        throw Error();
      if (req.headers.host !== new URL(origin).host)
        throw new RequestError(403, "Unknown deployment.");
      if (
        !callback &&
        action !== "session" &&
        (req.method !== "POST" || req.headers.origin !== origin)
      )
        throw new RequestError(403, "Request rejected.");
      const db = connect(env),
        store = vault(db, env.CODEVERSE_SESSION_KEY);
      const id = readCookie(req, sid);
      const sessionKey = id ? "cv:session:" + digest(id) : null;
      const callbackURL = origin + "/api/codeverse";
      if (action === "login") {
        await throttle(db, "login", 120);
        const state = random(),
          verifier = random(),
          binding = random();
        await store.put(
          "cv:login:" + digest(binding),
          { state, verifier },
          600,
        );
        res.setHeader("Set-Cookie", cookie(stateCookie, binding, 600));
        const query = new URLSearchParams({
          client_id: env.GITHUB_CLIENT_ID,
          redirect_uri: callbackURL,
          state,
          code_challenge: digest(verifier),
          code_challenge_method: "S256",
        });
        return redirect(
          res,
          "https://github.com/login/oauth/authorize?" + query,
        );
      }
      if (callback) {
        const binding = readCookie(req, stateCookie);
        if (!binding || !params.get("code")) throw Error();
        const login = await store.read("cv:login:" + digest(binding), true);
        if (!login || login.state !== params.get("state")) throw Error();
        const auth = await github(
          "https://github.com/login/oauth/access_token",
          {
            method: "POST",
            headers: { Accept: "application/json" },
            body: new URLSearchParams({
              client_id: env.GITHUB_CLIENT_ID,
              client_secret: env.GITHUB_CLIENT_SECRET,
              code: params.get("code"),
              redirect_uri: callbackURL,
              code_verifier: login.verifier,
            }),
          },
        );
        if (!auth.access_token || auth.token_type !== "bearer" || auth.scope)
          throw Error();
        const profile = await github("https://api.github.com/user", {
          headers: { Authorization: "Bearer " + auth.access_token },
        });
        if (
          !Number.isSafeInteger(profile.id) ||
          typeof profile.login !== "string"
        )
          throw Error();
        const next = random(),
          ttl = Math.min(14400, Number(auth.expires_in || 14400));
        if (!Number.isInteger(ttl) || ttl < 1) throw Error();
        if (sessionKey) await db("DEL", sessionKey);
        await store.put(
          "cv:session:" + digest(next),
          {
            id: profile.id,
            login: profile.login,
            token: auth.access_token,
            csrf: random(),
          },
          ttl,
        );
        res.setHeader("Set-Cookie", [
          cookie(stateCookie, "", 0),
          cookie(sid, next, ttl),
        ]);
        return redirect(res, origin + "/");
      }
      const user = sessionKey ? await store.read(sessionKey) : null;
      if (action === "session" && req.method === "GET")
        return reply(
          res,
          200,
          user ? { login: user.login, csrf: user.csrf } : {},
        );
      if (!user) throw new RequestError(401, "Session expired. Sign in again.");
      if (req.headers["x-codeverse"] !== user.csrf)
        throw new RequestError(403, "Session changed. Reload the page.");
      if (action === "logout") {
        await db("DEL", sessionKey);
        res.setHeader("Set-Cookie", cookie(sid, "", 0));
        return reply(res, 200, {});
      }
      await repository(req, res, action, await payload(req), user, env, db);
    } catch (err) {
      if (res.headersSent || res.destroyed) return res.end();
      if (callback) return redirect(res, "/?login=failed");
      if (err instanceof RequestError) {
        if (err.retry) res.setHeader("Retry-After", String(err.retry));
        return reply(res, err.status, { error: err.message, retry: err.retry });
      }
      return reply(res, 503, {
        error: "Service unavailable. Check the deployment configuration.",
      });
    }
  };
}
export default gateway(process.env);
