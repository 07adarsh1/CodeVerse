import type { Collaboration } from "./collaboration";
export type Run = (
  label: string,
  fn: (signal: AbortSignal) => Promise<void>,
) => void;
export type Tools = { client: Collaboration; run: Run };
export function Pager({
  page,
  more,
  go,
}: {
  page: number;
  more: boolean;
  go: (n: number) => void;
}) {
  return (
    <div className="deskRow">
      <button disabled={page <= 1} onClick={() => go(page - 1)}>
        Previous
      </button>
      Page {page}
      <button disabled={!more} onClick={() => go(page + 1)}>
        Next
      </button>
    </div>
  );
}
