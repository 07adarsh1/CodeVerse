import { useEffect } from "react";
import { useStore } from "zustand";
import { quota, refreshQuota } from "./quota";

export function ApiBudget() {
  const { remaining, limit, reset, until } = useStore(quota);
  useEffect(() => {
    const next = Math.min(reset || Infinity, until || Infinity);
    if (!Number.isFinite(next)) return;
    const timer = setTimeout(refreshQuota, Math.max(0, next - Date.now() + 20));
    return () => clearTimeout(timer);
  }, [reset, until]);
  if (remaining === undefined && !until && !reset && !limit) return null;
  return (
    <small className="apiBudget">
      GitHub API {remaining !== undefined ? remaining : "—"}
      {limit !== undefined && " / " + limit} remaining
      {reset && " · resets " + new Date(reset).toLocaleTimeString()}
      {until &&
        until !== reset &&
        " · limited until " + new Date(until).toLocaleTimeString()}
      {!until && !reset && remaining === undefined && " · retry available"}
    </small>
  );
}
