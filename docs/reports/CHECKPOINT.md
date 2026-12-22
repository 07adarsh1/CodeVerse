# CodeVerse checkpoint review

The working tree contained both phases and no previous Git commit. Historical reports cover [the living city](LIVING_CITY.md) and [repository intelligence](REPOSITORY_INTELLIGENCE.md). The comparisons here use production builds made before and after this review. There is no reconstructed Phase 1 build.

## Rendering and indexing

The earlier 25-frame test reported 56.43 → 32.57 FPS at 576 files. The sustained drop did not reproduce in three longer runs of the unmodified Phase 2 app (56.70–57.75 FPS at that size). The original measurements are too short to identify a cause.

Run `node tests/performance/benchmark.js repeat --review` after building. The test uses Chrome 159 on Intel UHD Graphics via D3D11, 1024 × 720, High quality, manual golden-hour lighting and the reset camera. Synthetic tree order is 32, 576, 2400, 2400, 576, 32, 32, 576, 2400. Each import settles for three seconds. A sample covers at least 2.5 seconds of animation timestamps. For larger trees the test measures idle, indexing with the dialog closed, and idle after stopping. The four fetch consumers receive synthetic TypeScript with 70 functions and one import per response, delayed by 120 ms. Each active window completed 72–76 responses. Geometry uses synthetic file sizes independent of the source payload. These timings exclude real GitHub latency.

| Files | Phase | Pre-review FPS (three runs) | Checkpoint FPS (three runs) | Median FPS before → after | Median p95 interval in ms before → after |
| ---: | --- | --- | --- | --- | --- |
| 32 | Idle | 113.24, 115.60, 118.46 | 129.32, 132.66, 132.72 | 115.60 → 132.66 | 11.4 → 9.1 |
| 576 | Idle | 56.93, 57.75, 56.70 | 65.09, 54.17, 64.77 | 56.93 → 64.77 | 35.8 → 30.7 |
| 576 | Indexing | 56.98, 58.51, 56.60 | 66.12, 64.24, 65.71 | 56.98 → 65.71 | 35.4 → 29.8 |
| 576 | Stopped | 57.58, 57.57, 58.74 | 64.53, 63.85, 64.54 | 57.58 → 64.53 | 36.1 → 31.7 |
| 2400 | Idle | 35.51, 37.11, 39.44 | 45.14, 45.39, 42.74 | 37.11 → 45.14 | 37.6 → 45.9 |
| 2400 | Indexing | 37.05, 36.78, 37.77 | 44.10, 44.07, 44.94 | 37.05 → 44.10 | 29.1 → 44.3 |
| 2400 | Stopped | 36.30, 38.24, 38.38 | 44.79, 45.43, 45.06 | 38.24 → 45.06 | 31.6 → 46.8 |

Frame pacing at 2,400 files needs further investigation. Median throughput improved but the 95th percentile interval increased. Browser timestamps include scheduling variability and do not isolate GPU time. Hardware load, thermal state and display scheduling were not controlled. No sustained performance claim applies to mobile GPUs, moving cameras, the 6,000-file ceiling or the cost of displaying the full analytics panel.

A second checkpoint-only test used three fresh sessions with 10-second windows at 2,400 files (`node tests/performance/benchmark.js extended --extended`). FPS in idle, active, stopped order was 30.74 / 23.79 / 22.48, then 26.12 / 28.17 / 33.92, then 33.29 / 33.52 / 32.39. Each active window served 270–280 responses. The slowest run remained slow after stopping. These results show substantial variance and do not isolate indexing as the cause. Sustained performance can fall below 30 FPS on this setup.

## Fixes and resource checks

- Only static city meshes cast directional shadows. The renderer now reuses their shadow map and invalidates it on time, camera position, scene, foliage or shadow-setting changes, including map recreation. Draw calls dropped from 66 to 59 on the smaller views and 225 to 191 at 2,400 files. Reflections, simulation, time transitions, navigation and adaptive quality remain enabled.
- Projected labels and minimap coordinates skip unchanged frames. Memoized overview and map panels avoid rebuilding thousands of SVG elements on unrelated app updates. Settings subscribe only to relevant values. Clock progression continues when the source inspector replaces the clock. Search, graph and analytics refresh less often than progress counters. The inspector caches line numbers.
- Terrain geometry is explicitly disposed when replaced. At 32 files, the instrumented WebGL buffer creation minus deletion counts were 117, 137, 137 before and 112, 112, 112 afterward. At 2,400 files they were 275, 255, 295 before and 260, 240, 260 afterward. Visibility and LOD history affect counts. These counters are proxies for live resources, not measurements of VRAM.
- Opening a file while it is being analyzed now shares the same parsing task. The retention test replaces six 576-file snapshots during indexing and requests garbage collection. One worker remained after each switch. Main-target JS heap samples were 24.9, 34.3, 34.3, 34.4, 34.7 and 35.4 MiB. The run does not exclude slow leaks, worker or GPU growth.

## Correctness and security

- Tested the six public source samples listed in the Phase 2 report. Node used authenticated GitHub REST reads because the anonymous quota returned 403 with zero remaining. The optional octocat browser flow also passed using live API responses fetched by Node. The Git credential remained outside the browser. Tests cover 429 Retry-After, quota reset, permission errors, 503, cancellation, pagination, pinned previews, fallback tree traversal and failure on further truncation.
- Both bundled TS and TSX grammars report an error around adjacent generic call signatures in Zustand's vanilla.ts at lines 46–48 (e76346b). Partial results remain marked. Static Java member imports now use their owner class and nested public methods no longer make a package-private class public. Invalid upward Python imports no longer resolve to unrelated files. CommonJS directory candidates include index.cjs. Aliases, overloads, generated code, cross-package configuration and dynamic loading remain incomplete. See the phase report for per-language caveats.
- The optional gateway restricts host, origin, session capability, repository and read endpoints. It rejects malformed paths and dot segments. A same-origin content security policy limits scripts, workers, connections and embedding. Chrome loaded the parser under this policy. The simulated private flow checked source, metadata, no-store, no client token, no cross-origin requests and empty Web Storage. Gateway tests use synthetic data. No user's private project was imported. The local session link grants access and must stay confidential. Shared hosting, compromised machines and malicious browser extensions remain outside this model.
- npm audit reported zero known vulnerabilities in the installed tree. npm ls reported a consistent direct dependency tree. Production notices for Inter and Lucide are included, and the project uses procedural geometry. Vite emits a dependency license file. Separate worker notices cover Web Tree-sitter, TypeScript and the packaged grammar set. The WASM distribution lists version ranges for upstream grammars, so their exact source revisions were not independently verified. webgl-constants lacks lockfile license metadata but its installed LICENSE is MIT. No third-party rights to imported code are conveyed.
- Vite still reports the large lazy World chunk and Node built-in externalization and eval warnings within the Web Tree-sitter loader. Grammar assets are fixed at build time. Imported code is parsed as text and never loaded as application modules.

## Verification scope

Run the [README checks](../../README.md) sequentially after installing dependencies. The checkpoint suite includes 24 unit tests, TypeScript, ESLint, a production build, browser smoke, navigation, private gateway, intelligence, retention, visual capture, benchmarking and live repository samples. Ten captures covered aerial and street perspectives at sunrise, day, sunset and night plus walking and touring. They were inspected visually. The scripted browser runs also exercised mobile layout, the minimap, labels, zoom, inspector, cycle, rain, quality presets, scene toggles, Walk, Drone, Tour, tree and search navigation, graph traversal, synthetic indexing, revision selection, malicious markup and repository reset. No exhaustive cross-browser or physical-device testing was performed. The phase reports retain further simulation, collision, coverage and import limits.
