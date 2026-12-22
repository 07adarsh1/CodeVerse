import { allowedPath } from "../github-path.mjs";
import { excluded, RequestError } from "../ai-evidence.mjs";
import { createAssistant } from "../ai-server.mjs";
import { sharedLimits, throttle } from "./store.mjs";

function validate(name, path) {
  if (
    typeof name !== "string" ||
    !/^[-\w]+\/[\w.-]+$/.test(name) ||
    name.length > 150 ||
    /\/\.+$/.test(name) ||
    !allowedPath(path)
  )
    throw new RequestError(400, "Invalid repository request.");
}

export async function repository(req, res, action, body, user, env, db) {
  const ctrl = new AbortController();
  res.on("close", () => ctrl.abort());
  const signal = AbortSignal.any([ctrl.signal, AbortSignal.timeout(24000)]);
  const read = async (name, path, max = 4200000) => {
    validate(name, path);
    const raw = path.startsWith("/git/blobs/");
    const r = await fetch("https://api.github.com/repos/" + name + path, {
      headers: {
        Authorization: "Bearer " + user.token,
        Accept: raw
          ? "application/vnd.github.raw+json"
          : "application/vnd.github+json",
      },
      redirect: "error",
      signal,
    });
    for (const h of [
      "x-ratelimit-limit",
      "x-ratelimit-remaining",
      "x-ratelimit-reset",
      "retry-after",
    ])
      if (r.headers.has(h)) res.setHeader(h, r.headers.get(h));
    if (!r.ok) {
      const limited =
        r.status === 429 ||
        (r.status === 403 &&
          (r.headers.has("retry-after") ||
            r.headers.get("x-ratelimit-remaining") === "0" ||
            /rate limit|abuse detection/i.test(await r.text())));
      throw new RequestError(
        limited ? 429 : r.status,
        limited
          ? "GitHub rate limit reached."
          : "GitHub access failed. Check repository access or sign in again.",
      );
    }
    const chunks = [];
    let size = 0;
    for await (const chunk of r.body) {
      size += chunk.length;
      if (size > max)
        throw new RequestError(
          413,
          "GitHub response too large for the hosted service.",
        );
      chunks.push(chunk);
    }
    return Buffer.concat(chunks);
  };
  await throttle(db, user.id, 180);
  if (action === "github") {
    const data = await read(body.name, body.path);
    res.writeHead(200, {
      "Content-Type": body.path.startsWith("/git/blobs/")
        ? "application/octet-stream"
        : "application/json",
    });
    return res.end(data);
  }
  if (!["chat", "status"].includes(action))
    throw new RequestError(404, "Unknown endpoint.");
  if (env.AI_ENABLED !== "true" || !env.GROQ_API_KEY)
    throw new RequestError(503, "The site owner has not enabled AI.");
  await throttle(db, "assistant:" + user.id, 20);
  const { snapshots, picks } = body;
  if (!Array.isArray(snapshots) || !snapshots.length || snapshots.length > 2)
    throw new RequestError(400, "Missing snapshots.");
  const names = new Set();
  for (const snap of snapshots) {
    validate(snap?.name, "");
    if (typeof snap.sha !== "string" || !/^[a-f0-9]{40}$/.test(snap.sha))
      throw new RequestError(400, "Invalid snapshot.");
    names.add(snap.name.toLowerCase());
  }
  const assistant = createAssistant(
    { ...env, CODEVERSE_TOKEN: user.token, AI_ALLOW_PRIVATE_REPOS: "false" },
    names,
    user.csrf,
    { body, limits: (config) => sharedLimits(db, config, user.id) },
  );
  // Revalidate both sides on every call, including after a visibility change.
  for (const name of names) {
    const bytes = await read(name, "");
    const info = JSON.parse(bytes);
    if (
      info.private !== false ||
      info.visibility !== "public" ||
      info.full_name?.toLowerCase() !== name
    )
      throw new RequestError(
        403,
        "AI is available only for public repositories.",
      );
    assistant.remember(name, "", bytes);
  }
  if (action === "chat") {
    if (!Array.isArray(picks) || picks.length > 10)
      throw new RequestError(400, "Invalid file selection.");
    for (const [side, { name, sha }] of snapshots.entries()) {
      const path = "/git/trees/" + sha + "?recursive=1";
      const bytes = await read(name, path, 8000000);
      const tree = JSON.parse(bytes);
      if (
        tree.truncated ||
        !Array.isArray(tree.tree) ||
        tree.tree.length > 30000
      )
        throw new RequestError(
          413,
          "Incomplete tree. AI cannot verify this snapshot.",
        );
      assistant.remember(name, path, bytes);
      const blobs = new Map(
        tree.tree.filter((f) => f.type === "blob").map((f) => [f.path, f]),
      );
      for (const p of picks.filter((p) => p?.side === side)) {
        const file = blobs.get(p.path);
        if (!file || excluded(p.path) || !/^[a-f0-9]{40}$/.test(file.sha))
          throw new RequestError(403, "File unavailable for AI.");
        if (file.size > 300000) continue;
        const blob = "/git/blobs/" + file.sha;
        assistant.remember(name, blob, await read(name, blob, 300000));
      }
    }
  }
  req.url = "/ai/" + action;
  return assistant.handle(req, res);
}
