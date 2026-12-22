import { AccessError } from "../github/quota";
import { create } from "zustand";
import { useStore, focus, set } from "../state";
import { graph, grammar, type Facts } from "./analysis";
import { readSource } from "../github/github";
import type { FileNode } from "../city/model";

export type Match = { path: string; line: number; label: string };
type Result = { facts: Facts; matches: Match[] };
function createIndex() {
  const { city, repo } = useStore.getState();
  const facts = new Map<string, Facts>(),
    failures = new Set<string>(),
    pending = new Map<number, (r: Result | { error: string }) => void>();
  let worker: Worker | undefined,
    id = 0,
    bytes = 0,
    controller = new AbortController(),
    running = false,
    disposed = false;
  const paths = city.lots.map((f) => f.path);
  let modules = 0,
    dirty = true,
    network = graph([], []);
  function send(data: object) {
    if (!worker) {
      worker = new Worker(new URL("./indexer.worker.ts", import.meta.url), {
        type: "module",
      });
      worker.onerror = () => {
        for (const resolve of pending.values())
          resolve({ error: "Worker failed" });
        controller.abort();
        facts.clear();
        modules = 0;
        dirty = true;
        bytes = 0;
        error = "Worker stopped. Restart indexing.";
        notify();
        pending.clear();
        worker?.terminate();
        worker = undefined;
      };
      worker.onmessage = (e) => {
        pending.get(e.data.id)?.(e.data);
        pending.delete(e.data.id);
      };
    }
    return new Promise<Result>((resolve, reject) => {
      pending.set(++id, (r) =>
        "error" in r ? reject(Error(r.error)) : resolve(r),
      );
      worker!.postMessage({ id, ...data });
    });
  }
  let timer = 0;
  function notify() {
    if (!disposed && !timer)
      timer = window.setTimeout(() => {
        timer = 0;
        if (!disposed) useIndex.setState((s) => ({ version: s.version + 1 }));
      }, 120);
  }
  let error = "";
  // Opening the same file during a batch must not double-charge its index budget.
  const analyzing = new Map<string, Promise<void>>();
  function add(file: FileNode, text: string) {
    const task = analyzing.get(file.path);
    if (task) return task;
    const result = analyzeFile(file, text).finally(() =>
      analyzing.delete(file.path),
    );
    analyzing.set(file.path, result);
    return result;
  }
  async function analyzeFile(file: FileNode, text: string) {
    if (disposed || facts.has(file.path)) return;
    if (bytes + text.length > 24000000) {
      failures.add(file.path);
      controller.abort();
      error = "24M character index budget reached. Import a smaller directory.";
      notify();
      return;
    }
    bytes += text.length;
    try {
      const result = await send({ path: file.path, text });
      if (result.facts.module) modules++;
      facts.set(file.path, result.facts);
      failures.delete(file.path);
      dirty = true;
    } catch (e) {
      bytes = Math.max(0, bytes - text.length);
      failures.add(file.path);
      error = String(e);
    }
    notify();
  }
  async function run() {
    if (running) return;
    running = true;
    controller = new AbortController();
    error = "";
    notify();
    const signal = controller.signal;
    const queue = city.lots
      .filter((f) => !facts.has(f.path))
      .sort(
        (a, b) =>
          Number(b.path.endsWith("go.mod")) -
            Number(a.path.endsWith("go.mod")) ||
          Number(!!grammar(b.path)) - Number(!!grammar(a.path)),
      );
    async function consume() {
      while (!disposed && !signal.aborted && queue.length && bytes < 24000000) {
        const f = queue.shift()!;
        try {
          await add(f, await readSource(repo, f, signal));
        } catch (e) {
          if (!signal.aborted) {
            failures.add(f.path);
            if (e instanceof AccessError) {
              error = String(e);
              controller.abort();
            }
            notify();
          }
        }
      }
    }
    await Promise.all(Array.from({ length: 4 }, consume));
    running = false;
    notify();
  }
  return {
    repo,
    get modules() {
      return modules;
    },
    facts,
    failures,
    run,
    add,
    get running() {
      return running;
    },
    get error() {
      return error;
    },
    stop: () => controller.abort(),
    dispose() {
      disposed = true;
      controller.abort();
      worker?.terminate();
      clearTimeout(timer);
      for (const resolve of pending.values())
        resolve({ error: "Index closed" });
      pending.clear();
    },
    async search(query: string, kind: string, paths: string[]) {
      try {
        return (await send({ query, kind, paths })).matches;
      } catch (e) {
        error = String(e);
        return [];
      }
    },
    network() {
      if (dirty) {
        network = graph(paths, [...facts.values()]);
        dirty = false;
      }
      return network;
    },
  };
}
export const useIndex = create(() => ({
  index: createIndex(),
  version: 0,
  line: 0,
}));
useStore.subscribe((s, prev) => {
  if (s.repo !== prev.repo) {
    useIndex.getState().index.dispose();
    useIndex.setState({ index: createIndex(), line: 0, version: 0 });
  }
  if (s.selected !== prev.selected) useIndex.setState({ line: 0 });
});
export function jump(path: string, line = 1) {
  const f = useStore.getState().city.lots.find((l) => l.path === path);
  if (f) {
    focus(f);
    set({ panel: null });
    useIndex.setState({ line });
  }
}
