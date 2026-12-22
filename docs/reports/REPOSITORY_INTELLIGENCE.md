# CodeVerse · Phase 2 implementation report

This is a historical phase report. See the [checkpoint review](CHECKPOINT.md) for later fixes, verification and benchmark results.


## Explore a snapshot

Follow the [setup instructions](../../README.md). Enter a public GitHub project URL, optionally choose a branch, tag or commit and enter a directory. The importer resolves the revision once, then uses its SHA for the Git tree, source, links and file history. Revision lists request 50 entries per page. A manual ref also works for names beyond the current page. Districts shows visibility, description, revision, repository stars and forks, and the selected commit. Repository metadata can change independently of the pinned snapshot.

Use the header's File tree, Dependencies and Analytics buttons. Press / for search. Selecting a lot or following a result opens the inspector. Selecting a file expands its ancestor directories in the tree. Source has line numbers, highlighting for recognized languages under 100,000 characters, line search, a symbol picker, an optional last-change lookup and a commit-pinned link. Double-click a name to try a unique match in that file or in the indexed exports of directly resolved targets.

**Index repository** is optional and may issue a request for every remaining eligible blob. Without it, only opened files contribute source-derived facts. Stop interrupts batch requests. Restart skips successful files. Switching projects terminates the worker and discards the old index. Reloading clears the session. The generated atlas/horizon city remains synthetic.

## Implementation and limits

- **GitHub** — `src/github/github.ts` validates project roots. A truncated recursive result triggers directory traversal, restricting descent to the chosen scope. Further truncation or more than 6,000 blobs produces an error. This avoids silent sampling. The initial recursive request can still be large. Submodule commits are excluded. The importer reports HTTP failures, access errors and retry/reset guidance when GitHub supplies it. Reopen the dialog to retry. Quotas and missing CORS headers can still interrupt imports.
- **Worker** — `src/analysis/indexer.ts` owns one in-memory snapshot per active repository and commit. Facts use full paths within that snapshot. The preview cache uses repository identity, SHA and blob identity, with a 200-entry bound. Batch fetches use four consumers. A selected preview can run independently. The index has a 24 million UTF-16 code unit budget. Each preview accepts up to 300,000 bytes of UTF-8 without NULs. Invalid, binary, oversized and failed files can leave coverage gaps. These limits bound source volume, not total heap. Parsing in progress may finish after stopping the batch.
- **Parsing** — `src/analysis/indexer.worker.ts` loads packaged Tree-sitter WebAssembly grammars on demand. It serializes parser use and handles symbol and text matching. Other UTF-8 files still contribute text search and nonblank lines. The main thread controls the scene and computes derived metrics and the cached dependency graph. The rendering and simulation modules are unchanged. Index changes are batched and the world component is memoized.
- **Search** — Paths always work. Choose an indexed search category, language and directory. Use arrows and Enter to navigate. Text results show the first matching line per file. Indexed hits are capped at 5,000 per query, with a visible notice. Narrow filters for more precision. Use Find in file to cycle through matching lines.
- **Graph** — `src/analysis/analysis.ts` records distinct static import specifiers per source. Resolved links target paths in the imported tree. External classification is inferred from package syntax and known library prefixes. Unresolved indicates insufficient evidence for a local target or external classification. Directory scoping can hide local targets. Incoming edges depend on indexing callers. Select a root, switch between directions and use upstream/downstream to follow breadth-first paths. A cycle through the active root shows one return path. The diagram previews six direct neighbors, with additional results in the list. The optional city overlay draws up to 80 outgoing links.
- **Analytics** — Counts of files, directories, sizes and language bytes use the imported scope. Language is extension-based. Nonblank lines cover indexed text, including documents. Code lines use parsed text after removing recognized comments and blanks. Docstrings may count. Function, method, class and type counts use named syntax constructs. Branch counts are a partial complexity indicator based on decision nodes. Coupling counts distinct resolved neighbors in either direction. Partial parses are flagged and included. No health score or bug diagnosis is inferred.

## Language coverage

| Language | Static resolution | Important gaps |
| --- | --- | --- |
| TypeScript, TSX, JavaScript, JSX | Relative paths, common extensions, index files, literal require and dynamic import, re-exports | Workspace aliases, compiler options, conditional package exports, dynamic expressions and CommonJS exports |
| Python | Dotted and relative imports, package initializers and conventional src roots | Runtime paths, namespace packages, re-exports and dynamic imports. Public visibility uses naming conventions |
| Java | Unique matching package and class path | Wildcards, static members, implicit imports and build classpaths |
| Go | Indexed go.mod module prefixes mapped to package source files excluding test files | Build tags, replacements and platform constraints. Package edges can fan out to multiple files |
| Rust | Simple mod, crate, self, super and use paths | Grouped imports, macros, generated code, workspace aliases and conditional compilation |

Navigation uses names and static paths. It cannot establish type identity, lexical binding, overload resolution or complete reachability. Exports include visibility conventions. Parser recovery can produce incomplete symbols or references even for valid code.

## Security decisions

Public exploration requires no credentials. For [hosted sign-in](../VERCEL.md), use the GitHub App. The optional local gateway runs `server/private.mjs` on a trusted loopback interface. Configure a repository-scoped, read-only token server-side as described in the README. The gateway checks host, origin, a random per-process session capability, repository and endpoint, rejects upstream redirects, and uses no-store responses. The browser removes the capability fragment from the URL and keeps it in memory. Protect the printed link, terminal history and browser environment. Anyone with the link and local access could use that session. This service has no multi-user accounts or hosted OAuth flow.

No application code persists source to local storage, IndexedDB or disk. Requests use no-store and omit browser credentials. These controls cannot protect a compromised host, browser extension, debug trace or OS swap. Source is text for local parsers and Highlight.js. React escapes plain values. The only HTML source sink receives Highlight.js output. Repository modules, manifests and scripts are never executed. The WebAssembly loader uses fixed bundled grammar URLs. Vite reports Node module externalization and eval warnings in the Tree-sitter runtime loader, plus a chunk-size warning for the lazy 3D world. A strict content security policy may require additional compatibility work.

## Verification

The original nine tests passed before changes. All 20 tests in the expanded suite passed. TypeScript, ESLint, the production build, the intelligence browser suite and simulated private browser flow passed. Run `npm test`, `npm run typecheck`, `npm run lint` and `npm run build`. After building, use installed Chrome with CHROME_CHANNEL set to chrome. Run `npm run smoke` with LIVE_GITHUB set to 1, `node tests/browser/explore.js`, `npm run integration` and `node tests/browser/private.js`. The gateway checks require port 4179 free. They exercise a mock credential and stub upstream, including origin, session, repository and path restrictions. No real private credential was used. The browser fixtures verify malicious markup remains text, cross-repository reset, indexing, search, navigation and graph counts. The development worker also loaded successfully under Vite.

### Live GitHub samples

`npm run live` imports the tree and analyzes **one** file per repository. Parse + graph timing excludes grammar loading, uses Node on this workstation and includes resolving the sample against the tree. Total timing includes import, source and grammar load. Results vary with caches, network and revision. These are smoke checks, not full-repository accuracy measurements.

| Repository and short SHA | Files | Sample | Symbols | Parse + graph | Total |
| --- | ---: | --- | ---: | ---: | ---: |
| pmndrs/zustand e76346b | 101 | src/vanilla.ts | 24, partial | 41 ms | 863 ms |
| expressjs/express 43fca52 | 216 | lib/application.js | 44 | 30 ms | 1,579 ms |
| junit-team/junit4 890f3c9 | 619 | src/main/java/org/junit/Assert.java | 89 | 37 ms | 2,017 ms |
| pallets/flask 49943b5 | 236 | src/flask/app.py | 41 | 64 ms | 476 ms |
| golang/example 7f05d21 | 71 | hello/hello.go | 2 | 8 ms | 407 ms |
| rust-lang/regex fde4946 | 456 | src/lib.rs | 1 | 9 ms | 461 ms |

Zustand's valid TypeScript produced error nodes in the grammar. This is a coverage limitation. Its recovered symbols are provisional. The browser smoke test also imported octocat/Hello-World and opened README earlier in the session. On the final live repeat, the 60-request unauthenticated allowance was exhausted. The optional live test timed out waiting for successful import. An independent API check returned HTTP 403 with zero remaining and Chrome showed the rate-limit message and reset time. The six live samples above were collected before exhaustion.

### Performance

The Chrome integration test starts indexing after opening one demo file. It reached 576/576 in 1.062 seconds on the final build without GitHub traffic. The 315 resolved demo imports matched the fixture. Real projects incur fetch time, quota constraints, larger files and different grammar costs.

The [render benchmark](benchmarks/phase2.json) runs `node tests/performance/benchmark.js phase2` at 1024 × 720 on High with synthetic trees and no background indexing. Chrome 159 used Intel UHD Graphics via D3D11. The first sampled frame appeared at 3.69 seconds. Each steady-state sample covers only 25 frames.

| Files | Import through two frames | FPS | JS heap |
| ---: | ---: | ---: | ---: |
| 32 | 666 ms | 43.56 | 40 MiB |
| 576 | 703 ms | 32.57 | 54 MiB |
| 2,400 | 781 ms | 37.13 | 74 MiB |

The short benchmark varies with GPU load and visibility. It does not measure simultaneous large-project indexing or guarantee sustained frame rates.
