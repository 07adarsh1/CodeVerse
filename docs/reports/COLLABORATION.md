# Phase 4 · Reviewing changes and contributions

This checkpoint extends the GitHub and city systems at `5a31371`. All repository operations are reads.

## Walkthrough and evidence

[Pull request city](images/collaboration/pull-request.png) · [Side-by-side source](images/collaboration/comparison.png) · [Sampled activity](images/collaboration/contributors.png)

In Chrome, the [Zustand review #3615](https://github.com/pmndrs/zustand/pull/3615) matched both files reported by GitHub. The reviewed merge base was `e76346b36`, the fork tip was `f85bc20fa`, and GitHub reported 145 added lines and zero deletions. The browser read the two revisions of `src/middleware/persist.ts` from their respective repositories. Ten sampled commits at the imported SHA mapped to nine present paths. Nine commits were linked to dai-shi and one to dbritto-dev. These are observations from the captured sample.

[Slugify review #78](https://github.com/sindresorhus/slugify/pull/78) matched four modified files between `7c318bd1a` and `9f31d620a`. The imported default tip was already at `99b35c2b0`, illustrating why comparing with the latest branch can produce a different answer. Both public PRs were open and came from forks. Closed and merged cases used local fixtures.

## Design and boundaries

- **Access.** The local gateway checks the existing session capability, origin, host, repository allowlist and exact read routes. Grant pull-request read access for private review. Every fork must be authorized independently. Deleted forks, unavailable trees and denied refs can prevent visualization. The reported file list remains separate. Private gateway tests used dummy credentials. No live private repository was tested.
- **Data loading.** Lists, profiles and reviews come in pages of 20. The title, author, label and number filter applies to the current page. An exact number opens a PR directly. Closed and merged views filter GitHub’s closed feed, so even an empty page can have a next page. PR metadata and the first 100 file entries load on selection. Further file pages are explicit, up to 3,000 entries. Reviews show submitted state, reviewer, time and review body when available. Inline conversation threads are outside this view.
- **Snapshot correctness.** The PR view resolves the merge base of GitHub’s supplied base and head SHAs. It compares immutable trees and uses GitHub rename hints. A verified label requires matching counts, scoped paths, statuses, move names and available head blob IDs. This checks the file manifest, not GitHub’s exact patch text. A changed PR during pagination, a large PR, unsupported submodules, cross-scope moves or a different historical merge base can produce an unverified result. The direct view separately resolves the current base branch ref. Both views identify the actual endpoints. The original city and repository are restored on exit. PR and timeline comparisons use the same display slot. Switching closes the previous comparison. Source indexing restarts when the repository snapshot changes.
- **Rendering.** The existing comparison engine creates green additions, amber edits and moves, and red deletion ghosts. Optional dimming and contributor colors use a separate instanced mesh. No building material or time-of-day state is edited. Source previews inherit the 300 KB file limit and the existing bounded line diff. Side-by-side mode aligns change blocks. PR descriptions and review text are rendered as text. Only highlighter output is used for code markup. External avatar downloads are disabled in authenticated sessions.
- **Impact.** Explicit analysis uses the existing Tree-sitter worker and path resolver. It prioritizes changed files among up to 40 supported candidates and 4 MB per revision. Identical path and blob pairs reuse results. Counts include go.mod resolution inputs. Added and removed links require comparable source coverage at their origin. Return paths in the sampled graph identify new links closing cycles, capped at 30 links. A single cycle can be represented by multiple links. Only the first 100 items per result group are displayed. Unique-neighbor rankings combine both sides. Potential dependents are direct incoming neighbors. A path rename can appear as removed and added links. Declaration comparisons group exact node text by kind, name and export flag. Formatting changes, aliases, dynamic imports, partial parses and missing files can affect results. Empty groups are inconclusive outside the sample.
- **Activity.** Contributor profile totals are independent of the pinned commit sample. The panel starts at the SHA selected when opened. Up to 60 commits load in batches of ten with one detail read per commit. The first commit-file response is used and lists of 300 or more are flagged. Each file or immediate directory counts once per commit. Records use commit author identities and committer timestamps. Unlinked Git names include a commit prefix and may split the same person. Shared activity means multiple sampled identities. Colors repeat after eight authors. Samples follow recorded paths without tracing renames, co-authors or blame. Paths missing from the displayed snapshot have no building. The timeline author filter works on its loaded history, independently of this sample.
- **Resources.** The collaboration client retains up to 32 recent responses for 60 seconds. File and activity responses are reduced to the fields needed by the view. History clients retain eight recent trees each for the original repository and one current fork. Existing quota checks, cancellation, request sharing and in-memory source caches remain in use. Closing the workspace cancels outstanding reads and releases its client.

## Reproduce

After `npm ci`, run `npm test`, `npm run typecheck`, `npm run lint`, `npm run build` and `npm run collaboration`. Chrome is the default. Use `CHROME_CHANNEL=chromium` for Playwright Chromium. The offline browser test uses synthetic data. Add `-- --capture-fixture` for fixture images. The optional `node tests/browser/collaboration.js --live` uses anonymous REST calls via an in-process Node relay, passes quota headers to the browser and writes fresh screenshots under `test-results/collaboration/`. It depends on the current repositories having suitable open PRs. Run only with adequate quota. No credentials are required.

## Verification and performance

41 Node tests passed. TypeScript, ESLint for the app and scripts, and the production build passed. Vite still warns about large chunks including the 3D world. Browser scripts passed for collaboration, private gateway, timeline, smoke, indexing, exploration, worker retention and ten lighting/navigation captures. The retention script recorded one worker across six imports. The final split-view scroll and dimming changes were checked in a new production build with the collaboration, timeline and private scripts. No hardware matrix or real private repository was tested.

The [impact screenshot](images/collaboration/fixture-impact.png) and [long-file split view](images/collaboration/fixture-split.png) show a synthetic test repository. The fixture introduces an import that closes a cycle. The real captures above precede the final optional dimming control and the split-view scroll adjustment. The offline test checks the visible location of the first addition after switching views.

Measurements used Chrome at 1440 × 900, default adaptive graphics, the test launch flags in tests/browser/collaboration.js and a stationary camera per sampled interval. The test records requestAnimationFrame timestamps for three seconds after 750 ms of settling. Heap is a single browser JS heap reading, excluding GPU memory. The camera position and file counts differ across views. These measurements describe the observed sessions and do not establish overlay overhead.

| Run | Layer | FPS | p95 interval (ms) | JS heap (MiB) |
| --- | --- | ---: | ---: | ---: |
| Zustand 1 | PR | 58.0 | 16.9 | 74.2 |
| Zustand 1 | Contributors | 53.4 | 33.4 | 61.9 |
| Zustand 2 | PR | 60.0 | 16.8 | 71.4 |
| Zustand 2 | Contributors | 53.0 | 33.3 | 37.4 |
| Final fixture, concurrent view capture | PR | 26.5 | 66.7 | 66.6 |
| Final fixture, isolated | PR | 50.1 | 33.4 | 63.0 |
| Final fixture, isolated | Contributors | 53.4 | 33.3 | 67.3 |

The slow PR run overlapped a separate rendering suite. The isolated repeat recovered, but contention was not independently profiled. Screenshots, tests and raw API results are separate. No API response dumps, repository indexes or credentials are included.
