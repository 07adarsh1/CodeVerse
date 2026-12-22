// Test-only process. Neither provider nor GitHub traffic leaves this process.
const sha = (n) =>
  n.toString(16).padStart(40, "0").split("").reverse().join("");
const meta = (n) => ({
  sha: sha(n),
  parents: n > 1 ? [{ sha: sha(n - 1) }] : [],
  commit: {
    message: "Snapshot " + n,
    committer: { date: "2025-01-0" + n + "T00:00:00Z" },
    author: { name: "Sam" },
  },
});
const file = (path, id, size = 6000) => ({
  type: "blob",
  path,
  sha: sha(id),
  size,
});
const source = (n) =>
  n === 15
    ? "export const parse = (value: string) => value.trim()"
    : 'import { parse } from "./parser"\nexport function read(input: string) {\n  return parse(input) // revision ' +
      n +
      "\n}\n// api_key = synthetic-sensitive";
globalThis.fetch = async (url, opts) => {
  if (url.startsWith("https://api.github.com/repos/test/")) {
    if (opts.headers.Authorization !== "Bearer test-only-github")
      throw Error("missing auth");
    const path = new URL(url).pathname.split("/").slice(4).join("/");
    if (!path)
      return Response.json({
        private: url.includes("private"),
        default_branch: "main",
      });
    const pr = {
      number: 8,
      title: "Improve reader",
      state: "open",
      labels: [],
      changed_files: 1,
      user: { login: "fixture" },
      additions: 1,
      deletions: 1,
      review_comments: 0,
      base: { sha: sha(2), ref: "main" },
      head: { sha: sha(3), ref: "improve", repo: { full_name: "test/atlas" } },
    };
    if (path === "pulls") return Response.json([pr]);
    if (path === "pulls/8") return Response.json(pr);
    if (path === "pulls/8/files")
      return Response.json([
        { filename: "src/reader.ts", status: "modified", sha: sha(3) },
      ]);
    if (path.startsWith("compare/"))
      return Response.json({ merge_base_commit: { sha: sha(2) } });
    if (path === "commits/HEAD") return Response.json(meta(3));
    if (path === "commits") return Response.json([meta(3), meta(2), meta(1)]);
    if (path.startsWith("git/trees/")) {
      const n = parseInt([...path.split("/").at(-1)].reverse().join(""), 16);
      return Response.json({
        tree: [
          file("src/reader.ts", n, 16000),
          file("src/parser.ts", 15, 12000),
          ...Array.from({ length: 180 }, (_, i) =>
            file(
              "pkg" + Math.floor(i / 20) + "/notes-" + i + ".md",
              100 + i,
              100 + i * 60,
            ),
          ),
        ],
      });
    }
    if (path.startsWith("git/blobs/"))
      return new Response(
        source(parseInt([...path.split("/").at(-1)].reverse().join(""), 16)),
      );
    return new Response("", { status: 404 });
  }
  if (
    url !== "https://api.groq.com/openai/v1/chat/completions" ||
    opts.headers.Authorization !== "Bearer mock-groq-only" ||
    opts.body.includes("synthetic-sensitive")
  )
    throw Error("unauthorized or unredacted");
  const data = JSON.parse(JSON.parse(opts.body).messages[1].content);
  const q = data.question;
  if (
    q.includes("Review this pull") &&
    (!data.observations.includes("verified PR manifest") ||
      !data.observations.includes("Sampled PR impact") ||
      !data.evidence.some(
        (e) => e.side === 1 && e.lines.join(" ").includes("revision 2"),
      ))
  )
    throw Error("missing comparison evidence");
  process.send?.({
    request: true,
    history: data.history.length,
    sha: data.snapshots[0].sha,
  });
  if (q === "limit")
    return new Response("", { status: 429, headers: { "retry-after": "2" } });
  const r = data.evidence.find((f) => f.path === "src/reader.ts");
  if (
    !r ||
    !r.lines
      .join(" ")
      .includes(
        "revision " +
          parseInt([...data.snapshots[0].sha].reverse().join(""), 16),
      )
  )
    throw Error("wrong evidence");
  const text =
    "### Reader entry point\n**Observed** · The reader delegates string handling to the parser. [" +
    r.id +
    ":L2‑L3, S99:L1]\n\n```ts\nreturn parse(input)\n```\n**Inference** · Check how callers handle whitespace and empty input before changing the contract.\n\nLocal fixture · simulated Groq response." +
    (q === "unsafe" ? "\n<img src=x onerror=alert(1)> [S99:L1] [S1:L400]" : "");
  const chunks = text.match(/[^]{1,5}/g);
  return new Response(
    new ReadableStream({
      start(c) {
        const enc = new TextEncoder();
        let ended = false;
        const timer = setInterval(
          () => {
            if (chunks.length)
              c.enqueue(
                enc.encode(
                  "data: " +
                    JSON.stringify({
                      choices: [{ delta: { content: chunks.shift() } }],
                    }) +
                    "\n\n",
                ),
              );
            else {
              clearInterval(timer);
              ended = true;
              c.enqueue(enc.encode("data: [DONE]\n\n"));
              c.close();
            }
          },
          q.startsWith("Trace") ? 105 : q.startsWith("cancel") ? 150 : 5,
        );
        opts.signal.addEventListener("abort", () => {
          if (!ended) {
            clearInterval(timer);
            process.send?.({ aborted: true });
            c.close();
          }
        });
      },
    }),
  );
};
