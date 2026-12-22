import { useState } from "react";
import { LogOut } from "lucide-react";
import { Github } from "./GithubMark";
import { account, endpoint, hosted, session } from "./github";

export function Account({ compact = false }: { compact?: boolean }) {
  const [failed, error] = useState(false);
  if (!hosted) return null;
  async function logout() {
    try {
      const r = await fetch(endpoint("logout"), {
        method: "POST",
        headers: { "X-CodeVerse": session! },
        cache: "no-store",
        redirect: "error",
      });
      if (!r.ok && r.status !== 401) throw Error();
      const channel = new BroadcastChannel("cv-session");
      channel.postMessage("logout");
      channel.close();
      location.replace("/");
    } catch {
      error(true);
    }
  }
  return (
    <div className="account">
      {account ? (
        <button
          type="button"
          title={"Sign out @" + account}
          aria-label={"Sign out @" + account}
          onClick={logout}
        >
          <LogOut />
          {!compact && <span>Sign out @{account}</span>}
        </button>
      ) : (
        <form method="post" action={endpoint("login")}>
          <button title="Sign in with GitHub" aria-label="Sign in with GitHub">
            <Github />
            {!compact && <span>Sign in with GitHub</span>}
          </button>
        </form>
      )}
      {(failed || (location.search === "?login=failed" && !account)) && (
        <p role="alert">
          {failed
            ? "Could not sign out. Retry."
            : "GitHub sign-in failed. Please retry."}
        </p>
      )}
    </div>
  );
}
