import { createStore } from "zustand/vanilla";

export class AccessError extends Error {
  kind: "authentication" | "permission" | "quota";
  constructor(kind: AccessError["kind"], message: string) {
    super(message);
    this.kind = kind;
  }
}

type Budget = {
  remaining?: number;
  limit?: number;
  reset?: number;
  until?: number;
};
export const quota = createStore<Budget>(() => ({}));
const clock = (ms: number) => new Date(ms).toLocaleTimeString();
export function refreshQuota() {
  const { reset, until } = quota.getState();
  if (reset && reset <= Date.now())
    quota.setState({ reset: undefined, remaining: undefined });
  if (until && until <= Date.now()) {
    quota.setState({ until: undefined });
    if (!reset && quota.getState().remaining === 0)
      quota.setState({ remaining: undefined });
  }
}
export function blocked() {
  refreshQuota();
  return !!quota.getState().until;
}
export function checkBudget() {
  if (blocked())
    throw new AccessError(
      "quota",
      "GitHub rate limit reached. Retry after " +
        clock(quota.getState().until!) +
        ".",
    );
}

function numeric(headers: Headers, key: string) {
  const value = headers.get(key);
  if (value && /^\d+$/.test(value) && Number.isSafeInteger(+value))
    return +value;
}

// One REST budget per tab. Raw public downloads have a separate origin.
export async function observe(res: Response, rest: boolean) {
  const h = res.headers;
  const remaining = numeric(h, "x-ratelimit-remaining");
  const limit = numeric(h, "x-ratelimit-limit");
  const reset = (numeric(h, "x-ratelimit-reset") || 0) * 1000;
  const retry = h.get("retry-after");
  const now = Date.now();
  const delay =
    retry && /^\d+$/.test(retry)
      ? Number(retry) * 1000
      : Date.parse(retry || "") - now;
  const denied = res.status === 403;
  const limited =
    res.status === 429 ||
    (denied &&
      (remaining === 0 ||
        !!retry ||
        /rate limit|abuse detection/i.test(await res.text())));
  const primary = remaining === 0 && reset > now;
  const until =
    Math.max(primary ? reset : 0, delay > 0 ? now + delay : 0) ||
    (res.status === 429 && reset > now && remaining === undefined
      ? reset
      : now + 60000);
  if (rest) {
    refreshQuota();
    const prev = quota.getState();
    // Concurrent responses can arrive out of order.
    const stale = reset && (reset <= now || reset < (prev.reset || 0));
    if (!stale && (remaining !== undefined || limit !== undefined || reset)) {
      quota.setState({
        reset: reset || prev.reset,
        limit: limit ?? prev.limit,
        remaining:
          remaining === undefined
            ? prev.remaining
            : reset && reset === prev.reset
              ? Math.min(prev.remaining ?? Infinity, remaining)
              : remaining,
      });
    }
    if (limited || (!stale && remaining === 0 && res.ok))
      quota.setState({ until: Math.max(prev.until || 0, until) });
  }
  if (limited)
    throw new AccessError(
      "quota",
      "GitHub rate limit reached. " +
        (delay > 0 && until === now + delay
          ? "Retry in " + Math.ceil(delay / 1000) + " seconds."
          : "Retry after " + clock(until) + "."),
    );
  if (res.status === 401)
    throw new AccessError(
      "authentication",
      "GitHub authentication failed. Check the server credential and reopen the session.",
    );
  if (denied)
    throw new AccessError(
      "permission",
      "Access denied. Check repository permissions and GitHub App or server access.",
    );
}
