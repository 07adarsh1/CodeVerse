import { createAssistant } from "./ai-server.mjs";
import { collaborationPath } from "./collaboration-path.mjs";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
const repos = new Set(
    (process.env.CODEVERSE_REPO || "")
      .split(",")
      .map((r) => r.trim().toLowerCase()),
  ),
  token = process.env.CODEVERSE_TOKEN;
if (
  (!token && process.env.AI_ENABLED !== "true") ||
  [...repos].some(
    (repo) => !/^[-\w]+\/[\w.-]+$/.test(repo) || /\/\.+$/.test(repo),
  )
)
  throw Error("Set CODEVERSE_REPO and CODEVERSE_TOKEN in this process");
const key = randomUUID(),
  host = "127.0.0.1:4179";
const assistant = createAssistant(process.env, repos, key);
const server = createServer(async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
  );
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("X-Content-Type-Options", "nosniff");
  const reject = () => {
    res.writeHead(403);
    res.end();
  };
  if (req.headers.host !== host) return reject();
  try {
    if (
      ["/private", "/ai/status", "/ai/chat"].includes(req.url) &&
      req.method === "POST"
    ) {
      if (
        req.headers.origin !== "http://" + host ||
        req.headers["x-codeverse"] !== key
      )
        return reject();
      if (req.url !== "/private") return await assistant.handle(req, res);
      let body = "";
      for await (const chunk of req) {
        body += chunk;
        if (body.length > 4096) return reject();
      }
      const { name, path } = JSON.parse(body);
      if (
        typeof path !== "string" ||
        typeof name !== "string" ||
        !repos.has(name.toLowerCase()) ||
        (!collaborationPath(path) &&
          !/^(?:|\/(?:branches|tags|commits)\?per_page=50&page=\d+|\/commits\?sha=[a-f0-9]{40}&per_page=30&page=\d{1,2}(?:&since=\d{4}-\d\d-\d\dT00:00:00Z)?(?:&until=\d{4}-\d\d-\d\dT23:59:59Z)?|\/commits\?per_page=1&sha=[a-f0-9]{40}&path=[\w%.'!()*~-]+|\/commits\/[\w.%~-]+|\/git\/trees\/[a-f0-9]{40}(?:\?recursive=1)?|\/git\/blobs\/[a-f0-9]{40})$/.test(
            path,
          )) ||
        (path.startsWith("/commits/") &&
          (path === "/commits/." || path.includes("..") || /%2e/i.test(path)))
      )
        return reject();
      const raw = path.startsWith("/git/blobs/");
      const ctrl = new AbortController();
      res.on("close", () => ctrl.abort());
      const upstream = await fetch(
        "https://api.github.com/repos/" + name + path,
        {
          redirect: "error",
          signal: AbortSignal.any([ctrl.signal, AbortSignal.timeout(18000)]),
          headers: {
            ...(token ? { Authorization: "Bearer " + token } : {}),
            Accept: raw
              ? "application/vnd.github.raw+json"
              : "application/vnd.github+json",
          },
        },
      );
      for (const k of [
        "x-ratelimit-limit",
        "x-ratelimit-reset",
        "retry-after",
        "x-ratelimit-remaining",
      ])
        if (upstream.headers.has(k)) res.setHeader(k, upstream.headers.get(k));
      // Never relay upstream diagnostics, which can include request details.
      if (!upstream.ok) {
        const secondary =
          upstream.status === 403 &&
          /rate limit|abuse detection/i.test(await upstream.text());
        res.writeHead(upstream.status, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            message: secondary ? "GitHub rate limit" : "GitHub request failed",
          }),
        );
        return;
      }
      const bytes = await upstream.arrayBuffer();
      res.writeHead(upstream.status, {
        "Content-Type": raw ? "application/octet-stream" : "application/json",
      });
      if (upstream.ok) assistant.remember(name, path, Buffer.from(bytes));
      res.end(Buffer.from(bytes));
      return;
    }
    const file = req.url === "/" ? "/index.html" : req.url;
    if (!/^\/(index\.html|assets\/[\w.-]+)$/.test(file)) return reject();
    const data = await readFile("dist" + file);
    res.setHeader(
      "Content-Type",
      {
        html: "text/html",
        js: "text/javascript",
        css: "text/css",
        wasm: "application/wasm",
        woff2: "font/woff2",
      }[file.split(".").pop()] || "application/octet-stream",
    );
    res.end(data);
  } catch {
    res.writeHead(502);
    res.end();
  }
});
server.requestTimeout = 20000;
server.headersTimeout = 15000;
server.maxConnections = 48;
server.listen(4179, "127.0.0.1", () =>
  console.log("Local session http://" + host + "/#session=" + key),
);
