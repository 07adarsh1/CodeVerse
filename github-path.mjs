import { collaborationPath } from "./collaboration-path.mjs";
export function allowedPath(path) {
  return (
    typeof path === "string" &&
    path.length <= 2500 &&
    !(
      (!collaborationPath(path) &&
        !/^(?:|\/(?:branches|tags|commits)\?per_page=50&page=\d+|\/commits\?sha=[a-f0-9]{40}&per_page=30&page=\d{1,2}(?:&since=\d{4}-\d\d-\d\dT00:00:00Z)?(?:&until=\d{4}-\d\d-\d\dT23:59:59Z)?|\/commits\?per_page=1&sha=[a-f0-9]{40}&path=[\w%.'!()*~-]+|\/commits\/[\w.%~-]+|\/git\/trees\/[a-f0-9]{40}(?:\?recursive=1)?|\/git\/blobs\/[a-f0-9]{40})$/.test(
          path,
        )) ||
      (path.startsWith("/commits/") &&
        (path === "/commits/." || path.includes("..") || /%2e/i.test(path)))
    )
  );
}
