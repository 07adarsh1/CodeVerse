import { setTimeout as sleep } from "node:timers/promises";
import { evidenceStore, RequestError, redact } from "./ai-evidence.mjs";

const endpoint = "https://api.groq.com/openai/v1/chat/completions";
const problem = (code, text, seconds) => {
  throw new RequestError(code, text, seconds);
};
const retrySeconds = (value) => {
  const seconds =
    Number(value) || Math.ceil((Date.parse(value) - Date.now()) / 1000);
  return seconds > 0 ? Math.ceil(seconds) : 60;
};
export function limiter(config) {
  let day = -1,
    requests = 0,
    tokens = 0,
    active = 0,
    waitUntil = 0;
  const users = new Map();
  function remaining(user) {
    const today = Math.floor(Date.now() / 86400000);
    if (day !== today) {
      day = today;
      users.clear();
      requests = tokens = 0;
    }
    return Math.min(
      config.global - requests,
      config.daily - (users.get(user) || 0),
    );
  }
  return {
    remaining,
    acquire() {
      if (active >= config.concurrent)
        problem(429, "Assistant is busy. Try again shortly.", 3);
      active++;
      return () => {
        active--;
      };
    },
    cooldown(seconds) {
      waitUntil = Date.now() + seconds * 1000;
    },
    reserve(user, input) {
      const left = remaining(user);
      if (waitUntil > Date.now())
        problem(
          429,
          "Groq quota exhausted.",
          Math.ceil((waitUntil - Date.now()) / 1000),
        );
      const amount = input + config.output;
      if (left <= 0 || tokens + amount > config.tokens)
        problem(
          429,
          "Daily AI budget exhausted.",
          Math.ceil(((day + 1) * 86400000 - Date.now()) / 1000),
        );
      requests++;
      tokens += amount;
      users.set(user, (users.get(user) || 0) + 1);
    },
  };
}

export async function streamText(response, emit, secrets) {
  const decoder = new TextDecoder();
  let buffer = "",
    pending = "",
    sent = 0,
    finished = false;
  const keys = secrets.filter(Boolean);
  function output(text, flush = false) {
    pending += text;
    for (const key of keys) pending = pending.replaceAll(key, "[redacted]");
    let hold = 0;
    // Never release a token fragment which could complete a configured key.
    if (!flush)
      for (const k of keys)
        for (let i = Math.min(pending.length, k.length - 1); i > hold; i--)
          if (pending.endsWith(k.slice(0, i))) {
            hold = i;
            break;
          }
    const safe = pending.slice(0, pending.length - hold);
    pending = pending.slice(safe.length);
    if (safe) {
      sent += safe.length;
      if (sent > 65536) problem(502, "Answer exceeded the stream limit.");
      emit(safe);
    }
  }
  for await (const chunk of response.body) {
    buffer += decoder.decode(chunk, { stream: true });
    if (buffer.length > 262144) problem(502, "Invalid provider stream.");
    const lines = buffer.split("\n");
    buffer = lines.pop();
    for (const line of lines) {
      if (!line.startsWith("data:")) continue;
      const data = line.slice(5).trim();
      if (data === "[DONE]") {
        finished = true;
        break;
      }
      const event = JSON.parse(data);
      if (event.error) problem(502, "Groq stopped the response.");
      const choice = event.choices?.[0];
      if (typeof choice?.delta?.content === "string")
        output(choice.delta.content);
      if (choice?.finish_reason === "length")
        problem(502, "Output limit reached. Ask a narrower question.");
    }
    if (finished) break;
  }
  output("", true);
  if (!finished || !sent) problem(502, "Incomplete response. Please retry.");
}

async function payload(req) {
  if (!/^application\/json(?:;|$)/i.test(req.headers["content-type"] || ""))
    problem(415, "JSON required.");
  const parts = [];
  let bytes = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    bytes += chunk.length;
    if (bytes > 32768) problem(413, "Request too large.");
    parts.push(chunk);
  }
  let data;
  try {
    data = JSON.parse(Buffer.concat(parts).toString("utf8"));
  } catch {
    problem(400, "Invalid JSON.");
  }
  if (!data || typeof data !== "object" || Array.isArray(data))
    problem(400, "Invalid assistant request.");
  return data;
}

export function createAssistant(env, repos, session, hosted) {
  const key = env.GROQ_API_KEY?.trim();
  const secrets = [key, env.CODEVERSE_TOKEN, session].filter(Boolean);
  const model = env.GROQ_MODEL || "openai/gpt-oss-120b";
  function integer(name, fallback, max) {
    const value = Number(env["AI_MAX_" + name] ?? fallback);
    return Number.isSafeInteger(value) && value > 0 && value <= max ? value : 0;
  }
  const config = {
    daily: integer("REQUESTS_PER_USER_PER_DAY", 20, 100000),
    global: integer("GLOBAL_REQUESTS_PER_DAY", 200, 1000000),
    tokens: integer("GLOBAL_TOKENS_PER_DAY", 2000000, 10000000000),
    input: integer("INPUT_TOKENS", 8000, 32000),
    output: integer("OUTPUT_TOKENS", 2000, 8192),
    concurrent: integer("CONCURRENT_REQUESTS", 2, 16),
  };
  const enabled =
    env.AI_ENABLED === "true" &&
    !!key &&
    (env.AI_PROVIDER || "groq") === "groq" &&
    Object.values(config).every(Boolean) &&
    /^[\w./-]{1,100}$/.test(model) &&
    redact(model, secrets) === model;
  const allowPrivate = env.AI_ALLOW_PRIVATE_REPOS === "true";
  const store = evidenceStore(repos, allowPrivate, secrets);
  const limits = hosted ? hosted.limits(config) : limiter(config);
  async function handle(req, res) {
    const controller = new AbortController();
    const signal = AbortSignal.any([
      controller.signal,
      AbortSignal.timeout(60000),
    ]);
    res.on("close", () => controller.abort());
    const json = (status, value) => {
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end(JSON.stringify(value));
    };
    const send = (data) => res.write(JSON.stringify(data) + "\n");
    let release;
    try {
      if (!enabled)
        problem(503, "AI disabled or missing server configuration.");
      const body = hosted ? hosted.body : await payload(req);
      if (req.url === "/ai/status") {
        const { restricted, refresh } = hosted
          ? { restricted: false, refresh: [] }
          : store.authorize(body.snapshots);
        return json(200, {
          model,
          remaining: await limits.remaining(session),
          restricted,
          allowPrivate,
          refresh,
        });
      }
      release = await limits.acquire();
      const { messages, refs, input } = store.prepare(body, config.input);
      let response;
      for (let attempt = 0; attempt < 2; attempt++) {
        signal.throwIfAborted();
        await limits.reserve(session, input);
        response = await fetch(endpoint, {
          method: "POST",
          redirect: "error",
          signal,
          headers: {
            "Content-Type": "application/json",
            Authorization: "Bearer " + key,
          },
          body: JSON.stringify({
            model,
            messages,
            stream: true,
            max_completion_tokens: config.output,
          }),
        });
        if (response.ok) break;
        const status = response.status;
        await response.body?.cancel();
        if (status === 429) {
          const seconds = retrySeconds(response.headers.get("retry-after"));
          await limits.cooldown(seconds);
          problem(429, "Groq quota exhausted.", seconds);
        }
        if (status === 401 || status === 403)
          problem(
            502,
            "Groq authorization failed. Check server credentials and model access.",
          );
        if (status >= 500 && !attempt && !response.headers.has("retry-after")) {
          await sleep(350, null, { signal });
          continue;
        }
        if (response.headers.has("retry-after"))
          await limits.cooldown(
            retrySeconds(response.headers.get("retry-after")),
          );
        problem(
          502,
          "Groq unavailable. Retry or check the configured model.",
          response.headers.has("retry-after")
            ? retrySeconds(response.headers.get("retry-after"))
            : undefined,
        );
      }
      res.writeHead(200, {
        "Content-Type": "application/x-ndjson; charset=utf-8",
      });
      send({ refs, remaining: await limits.remaining(session) });
      await streamText(response, (text) => send({ text }), secrets);
      send({ done: true });
      res.end();
    } catch (e) {
      if (res.destroyed) return;
      const err = signal.aborted
        ? new RequestError(504, "Assistant timed out.")
        : e instanceof RequestError
          ? e
          : new RequestError(502, "Assistant unavailable. Try again.");
      if (res.headersSent) {
        send({ error: err.message });
        res.end();
      } else {
        if (err.retry) res.setHeader("Retry-After", String(err.retry));
        json(err.status, {
          error: err.message,
          retry: err.retry,
          remaining: await limits.remaining(session),
        });
      }
    } finally {
      await release?.();
      controller.abort();
    }
  }
  return {
    handle,
    remember(name, path, bytes) {
      if (!enabled) return;
      try {
        store.remember(name, path, bytes);
      } catch {
        /* Missing evidence fails closed at authorization. */
      }
    },
  };
}
