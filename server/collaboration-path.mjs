// Only read endpoints used by the review and contributor panels.
export function collaborationPath(path) {
  return (
    /^\/pulls\?state=(open|closed|all)&per_page=20&page=[1-9]\d{0,4}$/.test(
      path,
    ) ||
    /^\/pulls\/[1-9]\d{0,9}(?:\/files\?per_page=100&page=(?:[1-9]|[12]\d|30)|\/reviews\?per_page=20&page=[1-9]\d{0,3})?$/.test(
      path,
    ) ||
    /^\/compare\/[a-f0-9]{40}\.\.\.[a-f0-9]{40}\?per_page=1$/.test(path) ||
    /^\/contributors\?per_page=20&page=[1-9]\d{0,4}$/.test(path)
  );
}
