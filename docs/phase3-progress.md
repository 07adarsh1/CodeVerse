# Phase 3 progress

## Baseline · 38b98bc
- Completed inspection of repository loading, scene batches, simulation, navigation, selection and worker lifetime. The starting tree was clean.
- Files modified so far include this log only.
- Tests pending for this phase. No earlier Phase 3 milestones exist.
- Known constraints include GitHub quotas, the 6,000-blob scope limit and snapshot-local indexes.
- Next implement pinned history, lazy tree retrieval, direct tree comparison and stable parcels. Then verify rendering, timeline controls, comparison and analytics, and complete end-to-end checks before a local-only commit.

## Milestone 1 · History data and stable parcels
- Completed 30-entry pinned pages with UTC date bounds, bounded snapshot and metadata caches, merge parents, tree reuse, rename evidence, direct endpoint changes and stable lot allocation.
- Modified src/history.ts, github.ts, model.ts, private.mjs, tests/history.mjs and package manifests. Added diff for the upcoming file viewer.
- TypeScript passed. All 27 unit tests passed. npm audit reported no known vulnerabilities.
- Pending timeline, rendering, diff UI and live verification. Exact-blob moves are inferred and ambiguous copies remain separate.
- Next reuse district geometry across snapshots and animate changed instance matrices.

## Milestone 2 · Scene reuse
- Completed stable batch keys, reusable instance capacities and materials, cached street grid and building parts, matrix tweens, comparison hit targets and empty scope guards.
- Modified src/City.tsx, architecture.ts, streets.ts, state.ts, Overview.tsx, Intelligence.tsx and World.tsx.
- All 27 unit tests, production build and existing browser smoke passed.
- Pending actual history controls and transition testing. Street occupancy changes can rebuild the street grid. Scene simulation still reinitializes on a new city.
- Next implement cancellable timeline navigation and atomically switch the active repository and lot map.

## Milestone 3 · Timeline
- Completed history controls, UTC filters, branch/tag and revision browsing, partial coverage, playback, first-parent counts, cancellation, prefetch and atomic source/index switching.
- Modified src/App.tsx, TimeMachine.tsx, timeline.ts, time.css and tests/timeline.js. HistoryDiff.tsx and HistoryMetrics.tsx have unconnected drafts.
- Production build and browser fixture passed, including 33 commits, a merge, pinned source, aborted scrub, play/pause and date range. The mock date comparison was corrected to compare parsed dates. Sampled playback reached 38.8 FPS with 107.9 MiB JS heap.
- Pending comparison controls, metrics, real screenshots, gateway and regression tests. Quotas may limit coverage.
- Next integrate comparison selection and the two draft components.

## Milestone 4 · Comparison and sampled analytics
- Added pinned A vs B comparisons, clickable change overlays, bounded highlighted line diffs, per-snapshot file/byte trends, language bytes, commit, contributor and changed-path rankings.
- Modified src/TimeMachine.tsx, HistoryMetrics.tsx, HistoryDiff.tsx, App.tsx, time.css and tests/timeline.js, private.js and history-live.js.
- Build, lint, TypeScript and both fixture browser flows passed. Playback with synthetic 543–575-file snapshots measured 38.1 FPS and 107.3 MiB heap. Private history used only mock credentials.
- Remaining work includes reviewing live captures, interrupted playback and empty-scope behavior, checking the full suite and documenting known limits. Renames with edits require first-parent evidence.
- Next inspect the Zustand captures and verify comparison, quota and loading behavior on the integrated build.

## Milestone 5 · Regression and live verification
- Captured four real Zustand snapshots and comparison views in docs/phase3. Kept simulation pools alive at fixed road radius, limited ghost lookup cost, tested reverse renames and non-ancestors, and extended browser coverage to branches, HTTP 429, empty trees and mobile.
- Modified src/Life.tsx, City.tsx, state.ts, history.ts, TimeMachine.tsx, time.css and timeline/history tests.
- 29 unit checks and the existing production, smoke, six live source samples, private, intelligence, retention, explore, views and timeline checks passed. A follow-up timeline run reached 44.1 FPS. The Phase 2 partial Zustand parse persists.
- Pending final validation of a one-request prefetch guard and visible rename evidence, documentation and local commit. No push authorized.
- Next run final suites including the new speculative-budget test, inspect staged changes and record the report.

## Milestone 6 · Verified local delivery
- Completed quota-aware single-request prefetch, explicit move evidence, final capture review, documentation and final checks. Files include src/history.ts, TimeMachine.tsx, HistoryDiff.tsx, tests/history.mjs, private.js, README.md, docs/TIME_MACHINE.md and docs/phase3/*.png.
- All 30 Node tests, TypeScript, ESLint, production build, npm audit and browser suites passed. The six live language samples, octocat import and public Zustand history ran. The private gateway used only a stub upstream. Timeline playback measured 43.37 FPS and 68.94 MiB heap at pause. The retention run had one worker after each switch.
- Known limits include history and snapshot bounds, inferred moves, partial analysis, diff limits, dependency loader warnings and hardware-dependent timings. See the implementation report for details.
- No implementation tasks remain. The next step is to verify the local commit with git log and leave it unpushed until explicit approval.
