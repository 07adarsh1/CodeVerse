# CodeVerse

Explore a GitHub repository as a navigable WebGL city. Each building represents a file. Select one to read its source and trace resolved imports through the skyline.

![CodeVerse showing the generated atlas/horizon demo at sunset](docs/aerial-sunset.png)

[Daylight](docs/aerial-day.png) | [Golden hour](docs/aerial-sunset.png) | [Midnight](docs/aerial-night.png)

[Checkpoint review, benchmarks and remaining issues](docs/CHECKPOINT.md)

[Living city report, performance measurements and street views](docs/LIVING_CITY.md)

The demo city, **atlas/horizon**, is a generated demonstration. Its files and file contents are synthetic. The app calculates its statistics from those contents. Imports default to HEAD. Expand **Revision and directory** to browse branches, tags or commits, enter an exact revision or restrict the city to a subdirectory.

[Repository intelligence report, coverage and verification](docs/REPOSITORY_INTELLIGENCE.md)

## Review collaboration

Import a repository and open **Pulls** in the sidebar or mobile menu. Search the loaded page or open a PR number directly. **PR city** compares the merge base to the pinned head. **Direct base diff** resolves the current base branch tip instead. Select a building for its diff or run **Analyze impact** to sample both revisions. **Exit city** restores the previous repository snapshot.

Open **People** and select **Sample 10 commits** to color buildings. Change the overlay between latest recorded author, frequency and shared activity. The Time Machine history drawer also filters loaded commits by contributor. Samples show activity, never ownership.

[Phase 4 screenshots, verification and coverage](docs/COLLABORATION.md)

## Quick start

Use Node.js 24 or 26, npm and a WebGL 2 browser. Development and verification used Node.js 26.15.

```sh
npm ci
npm run dev
```

Open the URL printed by Vite. Choose **How it works** for a three-step guide or **Open demo** to enter the 3D explorer. Switch the legend below the drawing to see files, folders and imports. The callout opens the corresponding demo location. The drawing illustrates a subset of the demo and uses a simplified street plan.

Paste a repository URL such as \`https://github.com/pmndrs/zustand\` and choose **Build city**. Use **Options** for revision and directory selection. From the explorer, choose **Import repo** to switch projects. The CodeVerse mark returns to the landing page. **Resume city** reopens the current repository in the same tab. Opening a demo example replaces the current repository. Reloading clears in-memory state.

Append \`#explore\` to open the explorer directly. Authenticated local session links continue to open the explorer automatically.

For public access no account, token, database or environment file is required. Requests go directly from the browser to GitHub. Never put a personal token in a client bundle or Vite environment variable.

## Optional Groq assistant

AI is disabled by default. The Vite development and preview servers have no AI endpoint. Use the trusted local gateway for local questions or follow the [Vercel production guide](docs/VERCEL.md) for GitHub sign-in and public repository AI.

1. Install dependencies with `npm ci`, then run `npm run build`.
2. Copy [.env.example](.env.example) to the ignored `.env.local` in the project root. Set `AI_ENABLED=true` and `CODEVERSE_REPO=owner/project`. For a fork comparison include both repository names separated by commas.
3. Supply `GROQ_API_KEY` in the server process environment, or via a locally protected `.env.local`. Use a secret manager where possible. Never use a `VITE_` prefix. `GROQ_MODEL` defaults to [openai/gpt-oss-120b](https://console.groq.com/docs/model/openai/gpt-oss-120b). Availability depends on your account.
4. Run `npm run assistant`. Open the local session link in the terminal, import an approved repository and select **Ask AI** in the header. Keep the link private. Stop the process when finished.
5. Public repositories can use anonymous GitHub access. For private repositories configure read-only `CODEVERSE_TOKEN` as described below. Only enable `AI_ALLOW_PRIVATE_REPOS=true` if authorized to send that repository to Groq. Each private question also requires consent in the panel.

**Data sharing.** A question sends excerpts, paths, selected analysis, revision identifiers and recent conversation to Groq. Redaction is best effort. Never submit secrets. No AI request can write to GitHub. See the [Phase 5 report, limits and verification](docs/ASSISTANT.md).

## Repository Time Machine

Import a real repository, then open **Time Machine** (the history icon in the header). The generated demo has no Git history. Use **History and filters** to choose a branch, tag, SHA or UTC date interval. **Load older** extends the visible window. First and latest always refer to the loaded range. Play starts at its oldest commit if the newest is selected. Scrub or pause to stop playback. The environment clock is independent.

Open **Compare commits** and **Pin current as base**, then move the timeline or switch branches. Alternatively, choose a loaded base or enter a revision directly. The current city is the target. Click a colored building or choose its entry in the comparison drawer to inspect a diff. **Clear comparison** returns to normal inspection. **Historical analytics** reports the coverage of samples and activity counts.

Changing commits clears the old source selection and index. Reindex the selected snapshot for full source search. Closing the time machine keeps the active snapshot. Reopening starts history at that commit. See the [Phase 3 report with screenshots](docs/TIME_MACHINE.md) and [implementation log](docs/phase3-progress.md).

## Analyzing repositories

Use **File tree** in the header or press **/** to open search. Selecting a file retrieves its source and indexes it. Choose **Index repository** in Search, Dependencies or Analytics to fetch other eligible files. Stop and resume in the same tab. Use the scope field on import to reduce API traffic.

- In the inspector, search within the file with Enter and Shift+Enter, jump to a symbol or double-click an identifier to try a unique indexed definition. **Last change to this file** makes an extra API request.
- **Dependencies** shows direct or transitive links and lets you switch the root. Use **View outgoing links in city** for the optional overlay.
- **Analytics** reports counts for the imported tree and separate metrics for indexed text and parsed files. A partial parse can miss constructs.

## Authenticated public and private access on a trusted local machine

Build first with `npm run build`. In a separate terminal set `CODEVERSE_REPO` to `owner/project` or a comma-separated allowlist such as `owner/project,org/library` and supply `CODEVERSE_TOKEN` through a secret manager or masked prompt. Use a fine-grained GitHub token with read access to contents for the approved repositories. For reviews, grant read access to pull requests and explicitly allowlist any authorized fork needed for head reads. Run `node private.mjs` from the project root. Open the printed session link and import the matching URL. Reopen that link after refreshing. Close the tab and stop the process to end access. Clear the environment variable afterward.

Treat the session link as a credential. Keep it out of shared logs and screenshots. Do not forward the port or run on a shared machine. This optional single-user service binds to 127.0.0.1 on port 4179. It serves the production build and proxies only allowed GitHub reads. The GitHub token stays in the server process.

## Explore

| Control | Action |

| --- | --- |

| Left drag or single-finger drag | Orbit around the current focus |

| Right drag or two-finger drag | Pan |

| Wheel, pinch or zoom buttons | Zoom |

| Walk | Drag to look, move with WASD, and use F at the nearest entrance to open a file |
| Drone | Use WASD to move, Q and E to descend and climb, and drag to turn. Hold Shift to accelerate |

| Tour | Follow an aerial route between district landmarks. Drag to resume manual control |

| Building or search result | Focus the camera and inspect the file |

| / | Search paths and indexed symbols or text. Arrow keys and Enter open a match |

| Districts, floating labels or desktop minimap | Jump to part of the city |

| Imports | Trace resolved outgoing imports of the selected file. Choose a result in the inspector to follow it |

| Escape | Close the dialog or leave inspection and flight |

| Time panel | Choose system time, a roughly 144-second full cycle or manual scrubbing |

| Settings | Choose Auto, Low, Medium, High or Ultra. Adjust activity, movement, shadows, reflections, vegetation and weather |

## How it works

- **Data** — `src/github.ts` validates project URLs and reads repository metadata, the selected commit and its recursive Git tree. Source previews use the same commit SHA. File content is fetched on selection or explicit indexing. Closing the inspector or changing files cancels its request.

- **Layout** — `src/model.ts` groups paths by top-level folder, with root files in a separate district. It assigns neighboring blocks to each group and packs 16 lots per block. The streets, minimap and file coordinates share a river bend defined in `src/urban.ts`. A seeded path hash controls facade variation. Language affects trim and floor spacing. Height grows with byte size relative to the largest file. Imported trees use a compressed scale to preserve small buildings next to large assets.

- **Rendering** — React Three Fiber manages Three.js. `src/architecture.ts` builds facades, setbacks, balconies and rooftop equipment. `src/streets.ts` adds landscaped streets, bridges and quays. `src/City.tsx` groups geometry by material and block, maps facade instances back to files, and substitutes simpler meshes at a distance. `src/materials.ts` combines standard PBR materials with procedural glazing. A height map approximates neighboring skyline reflections and ambient occlusion. The river uses a separate reflected view of the scene. `src/Atmosphere.tsx` drives sky shaders, moving clouds, the directional light, emissive windows, rain and a planar river reflection. `src/World.tsx` coordinates Drei controls, camera transitions, projected labels and adaptive quality.

- **Simulation** - `src/mobility.ts` and `src/walkers.ts` coordinate traffic, crossings, boats and pedestrians on the street network. `src/Life.tsx` updates pooled instances outside React. `src/navigation.ts` indexes structural geometry and walkable surfaces.
- **Interface** — Zustand connects the scene and React controls. Tailwind utilities and CSS style the panels. Search provides a keyboard route to every file. Vite loads the renderer and Highlight.js separately.

- **Metrics** — File counts and total bytes cover Git blobs, including assets. Language percentages group those bytes by extension, with the four largest recognized groups shown separately. This can differ from GitHub Linguist. Stars and forks appear in **Districts** for imported repositories.

## Scope and limits

The importer retries truncated trees directory by directory and rejects incomplete results or scopes above **6,000 files** to avoid silently omitting files or overwhelming the browser. The import dialog, repository overview and Time Machine show GitHub’s remaining requests, total and local reset time when supplied. The local session uses the same server credential for every allowed repository, including public repositories. Other repositories are denied. Without that session the app uses anonymous public access.

The REST budget is shared across features within a tab. GitHub may also count usage outside this tab. Time Machine prefetch requires more than 12 known remaining requests. On exhaustion, playback pauses. Use Play to revisit cached snapshots or Retry snapshot after the cooldown. Without a server deadline the app waits one minute. Missing parent statistics and edited rename hints may be unavailable during cached playback. Trees, history pages and source previews are bounded in memory and cleared on reload. Submodule commits are omitted. Nested paths are searchable within their top-level district.

Previews are limited to 300,000 bytes. Binary files containing null bytes are skipped. Supported grammars receive syntax highlighting below 100,000 characters. Use the GitHub link in the inspector for larger files.

Tree-sitter runs in a dedicated worker with bundled WebAssembly grammars for JS, TS, TSX, Python, Java, Go and Rust. The analysis module resolves static references against the selected tree. At most 80 curves are drawn. See the [limitations and measurements](docs/REPOSITORY_INTELLIGENCE.md).

## Verify and deploy

For hosted authentication and AI, deploy the entire repository using the [Vercel production guide](docs/VERCEL.md). Static hosting supports anonymous exploration only.

```sh
npm test
npm run lint
npm run typecheck
npm run build
npx playwright install chromium
npm run smoke
npm run test:landing
npm run integration
npm run timeline
node tests/explore.js
node tests/private.js
node tests/retention.js
node tests/views.js --check
node tests/benchmark.js repeat --review
node tests/benchmark.js extended --extended
npm run live
npm run preview
```

The integration, rendering and retention scripts default to installed Chrome. Set `CHROME_CHANNEL=chromium` for Playwright Chromium. Run the scripts sequentially. The browser smoke test starts its own local production preview. Set `CHROME_CHANNEL=chrome` to use installed Chrome instead of Playwright Chromium. Set `LIVE_GITHUB=1` to also import `octocat/Hello-World` and check its README. The default tests use fixtures and the demo. The live command contacts GitHub. After a production build, `npm run history-live` also contacts GitHub and refreshes the four Zustand screenshots under `docs/phase3/`. Gateway tests use a mock token and stub server responses and need port 4179 free.

Deploy the generated `dist/` directory to any static HTTPS host at the domain root. For hosting under a subpath, set Vite's `base` before building. The lazy 3D bundle exceeds Vite's default size advisory. Lower graphics quality reduces rendering cost on slower devices.

## License

The project uses the MIT license. Vite writes dependency notices to `dist/assets/licenses.txt`. [Worker and grammar notices](public/assets/worker-licenses.txt) ship alongside it. See [third-party notices](docs/LIVING_CITY.md#assets-and-licenses). Imported code remains subject to the source repository's license.
