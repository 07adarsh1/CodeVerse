# CodeVerse

**[Open CodeVerse](https://codeverse-taupe-two.vercel.app/) · [Connect private repositories](https://github.com/apps/codeverse-by-07adarsh1/installations/new) · [Run locally](#run-locally) · [Deploy on Vercel](docs/VERCEL.md)**

Explore a GitHub repository as a 3D city. Top-level folders become districts, files become buildings and file size determines height. Select a building to read the source, trace its imports or see what changed between commits.

[![The atlas/horizon demonstration city at golden hour, with district labels, a river, a minimap and camera controls](docs/screenshots/city.jpg)](https://codeverse-taupe-two.vercel.app/)

*The built-in `atlas/horizon` demo uses synthetic files. The source, history and pull request screenshots below use the public [Zustand repository](https://github.com/pmndrs/zustand).*

## Explore your first repository

1. [Open CodeVerse](https://codeverse-taupe-two.vercel.app/) and paste `https://github.com/pmndrs/zustand`. Public exploration works without an account. Choose **Open demo** to try the controls without contacting GitHub.
2. Choose **Build city** to open the default revision. Use **Options** first to select a branch, tag, commit or directory. For large projects, start with a folder such as `src`.
3. Press **/** and search for `vanilla.ts`. Open the result to fly to the file and inspect the code at the selected commit.
4. Open **Analytics** and choose **Index repository** to enable broader source search and dependency analysis. Indexing uses GitHub requests and can be stopped and resumed in the same tab.

[![CodeVerse landing page with the repository URL field, demo launcher and interactive city illustration](docs/screenshots/landing.jpg)](https://codeverse-taupe-two.vercel.app/)

### Private repositories

1. [Install the CodeVerse GitHub App](https://github.com/apps/codeverse-by-07adarsh1/installations/new) on your account or organization. Choose **Only select repositories** and select the projects you want to explore.
2. Return to [CodeVerse](https://codeverse-taupe-two.vercel.app/) and choose **Sign in with GitHub**. Installation controls which repositories the app can access. Sign-in identifies the user requesting access.
3. Paste the private repository URL and select **Build city**. If the repository is unavailable, check your own permissions and whether the organization approved the installation.

The app requests read-only access to contents, metadata and pull requests. The hosted service keeps GitHub tokens in encrypted server-side sessions. **Hosted AI is disabled for private repositories**, including comparisons where either side is private.

### Ask about public code

Sign in before importing a public repository, then open **Ask AI**. Try asking *Where is the store created, and how does it notify subscribers?* Expand **Retrieved evidence** to open the cited lines and check the answer against the selected revision.

Questions, recent conversation and selected repository evidence are sent to Groq. Avoid including secrets or confidential material. Answers can be incomplete or incorrect. The assistant cannot write to GitHub. [Assistant design and limits](docs/reports/ASSISTANT.md)

## From a file to its dependencies

**Files** opens the folder tree. Selecting a file in the tree, search results or city opens the same inspector. Search within the source, jump to a symbol or double-click an identifier to look for a unique indexed definition. **Last change to this file** requests commit information from GitHub.

![Zustand file tree and TypeScript inspector open at src/vanilla.ts](docs/screenshots/source.jpg)

| [Dependency explorer](docs/screenshots/graph.jpg) | [Repository analytics](docs/screenshots/analytics.jpg) |
| --- | --- |
| ![A resolved import between two synthetic TypeScript modules](docs/screenshots/graph.jpg) | ![Analytics for the indexed demo, showing file coverage, language sizes and largest files](docs/screenshots/analytics.jpg) |
| **Graph** follows incoming and outgoing dependencies. Choose **View outgoing links in city** to draw resolved imports. | **Analytics** separates whole-tree totals from metrics calculated on indexed or parsed source. |

Both panels above use the demo. Tree-sitter runs in a worker with JavaScript, TypeScript, TSX, Python, Java, Go and Rust grammars. Static resolution can miss dynamic imports and project-specific aliases. Check coverage before interpreting counts. [Analysis methods and limitations](docs/reports/REPOSITORY_INTELLIGENCE.md)

## Travel through Git history

Open **History** on an imported repository to launch the Time Machine. Scrub the timeline or press Play. **History and filters** selects a revision or UTC date range. **Load older** extends the loaded history. The first and last controls refer to that loaded range. The day–night clock runs independently.

| [First Zustand commit](https://github.com/pmndrs/zustand/commit/1315ab61921ba6143086b01dc58b49cac4c4feaf) | [Later snapshot](https://github.com/pmndrs/zustand/commit/599b8d288c51ce2b395bbeb27f2f6f53bef2fbc9) |
| --- | --- |
| ![Zustand at its first commit with nine files](docs/screenshots/early.jpg) | ![Zustand at commit 599b8d2 with 101 files](docs/screenshots/latest.jpg) |

To reproduce the comparison below, select `b3dc3d64b25335b64516042d8502b8f35cf6ee27`, open **Compare commits** and choose **Pin current as base**. Switch to `599b8d288c51ce2b395bbeb27f2f6f53bef2fbc9`. Select a changed building for its diff.

![Zustand comparison showing added, removed, modified and renamed files across the city](docs/screenshots/comparison.jpg)

Switching commits clears the source selection and index. Reindex to search the new snapshot. **Historical analytics** labels sampled activity. Closing the timeline keeps the selected revision. [Time Machine guide](docs/reports/TIME_MACHINE.md)

## Review pull requests and contributors

Open **Pulls** and select a pull request. **PR city** compares the merge base with the pinned head. **Direct base diff** uses the current base branch tip instead. Choose **Analyze impact** to sample both revisions, then **Exit city** to return to your previous snapshot.

![Zustand pull request 3624 with its changed files and merge-base comparison](docs/screenshots/pr.jpg)

Open **People** and choose **Sample 10 commits** to map recent authors, edit frequency or shared activity. These samples describe recorded contributions. They cannot establish ownership. [Collaboration guide](docs/reports/COLLABORATION.md)

## City controls

| Control | Action |
| --- | --- |
| Drag / right-drag | Orbit / pan. Use one or two fingers on a touchscreen. |
| Wheel, pinch or zoom buttons | Move closer or farther away. |
| **Districts**, labels or minimap | Jump to a folder. |
| **Walk** | Move with WASD, drag to look and press F near an entrance to open the file. |
| **Drone** | Fly with WASD, descend with Q and climb with E. Hold Shift to accelerate. |
| **Tour** | Follow an aerial route. Drag to resume manual control. |
| **/**, arrow keys, Enter | Search and open a matching file, symbol or line. |
| **Imports** | Toggle outgoing connections for the selected file. |
| **Escape** | Close the dialog or leave inspection or flight. |
| **Time of day** | Follow local time, play an accelerated cycle or scrub manually. |
| **Settings** | Adjust quality, shadows, reflections, weather, vegetation and street activity. |

## Run locally

Use Node.js 24 or 26, npm and a browser with WebGL 2 for the city. No credentials are required for the demo or anonymous public imports.

```sh
npm ci
npm run dev
```

Open the URL printed by Vite. Append `#explore` to start in the explorer. **Import repo** switches projects. The CodeVerse mark returns home and **Resume city** reopens the active project in the same tab. Reloading clears the in-memory workspace.

### Optional local gateway

Vite development and preview serve the frontend only. For authenticated GitHub reads or local Groq access on a trusted machine, run `npm run build`, then copy [.env.example](.env.example) to the ignored `.env.local`.

| Variable | Purpose |
| --- | --- |
| `CODEVERSE_REPO` | Comma-separated allowlist of `owner/project` names. Include both repositories for fork comparisons. |
| `CODEVERSE_TOKEN` | Optional fine-grained token with read access to contents and, for reviews, pull requests. |
| `AI_ENABLED`, `GROQ_API_KEY` | Set the flag to `true` and supply a server-side key for public repository questions. |
| `AI_ALLOW_PRIVATE_REPOS` | Leave at `false`. The hosted backend always rejects private AI requests. |

Run `npm run assistant` to load the local environment and start the gateway on `127.0.0.1:4179`. Open the printed session link. Treat it as a credential. Keep it out of logs and screenshots, avoid port forwarding and stop the process when finished. Never commit credentials or use a `VITE_` prefix for secrets.

### Deploy

Follow the [Vercel setup and verification guide](docs/VERCEL.md) for GitHub App authorization, encrypted Redis sessions, shared quotas and Groq streaming. Deploy the whole repository for these features. Serving just `dist/` supports anonymous exploration only.

## Coverage and limits

- **Import** retries truncated Git trees directory by directory and rejects incomplete results or scopes above 6,000 files. Submodule commits are omitted. Hosted requests also have [response size limits](docs/VERCEL.md#security-and-limits).
- **Source** previews are limited to 300,000 bytes. Files containing null bytes are skipped. Syntax highlighting applies to supported grammars below 100,000 characters.
- **Metrics** include assets in file and byte counts. Language shares group bytes by extension and may differ from GitHub Linguist. The city draws up to 80 dependency curves.
- **Quota** is shared across features. History prefetch requires more than 12 known remaining requests. On exhaustion, playback pauses. Revisit cached snapshots or choose **Retry snapshot** after the cooldown. Some parent statistics and rename hints may be unavailable offline.

## Architecture

The frontend lives in [src](src/). The [Vercel entry point](api/codeverse.mjs) and [local gateway](server/private.mjs) share the [server modules](server/). Keep credentials and provider calls on the server.

| Directory | Contents |
| --- | --- |
| [src/city](src/city/) | City layout, rendering, navigation and simulation |
| [src/ui](src/ui/) and [src/styles](src/styles/) | Landing page, shared interface and styles |
| [src/github](src/github/) | Sign-in controls, repository client and quota handling |
| [src/analysis](src/analysis/) | Source inspection, parsing worker, search and graph analysis |
| [src/history](src/history/) and [src/collaboration](src/collaboration/) | Snapshots, comparisons, pull requests and contributor activity |
| [src/assistant](src/assistant/) | Question context, answer display and citations |
| [tests](tests/) | Unit, browser, live and performance checks with shared fixtures |
| [docs](docs/) | Deployment, screenshots, [engineering reports](docs/reports/) and [historical work logs](docs/progress/) |

<details>
<summary>Implementation details</summary>

| Layer | Implementation |
| --- | --- |
| Repository data | [GitHub client](src/github/github.ts) pins trees and file reads to a commit. The [hosted gateway](api/codeverse.mjs) handles sign-in and authenticated requests. |
| Layout | [Model](src/city/model.ts) groups top-level districts into blocks of 16 lots. [Urban geometry](src/city/urban.ts) keeps streets, file positions and the minimap aligned. |
| Rendering | [City](src/city/City.tsx) batches geometry by material and block. [Architecture](src/city/architecture.ts) generates facades and rooftops. [Atmosphere](src/city/Atmosphere.tsx) handles light, clouds and river reflections. |
| Simulation | [Traffic](src/city/mobility.ts) and [pedestrians](src/city/walkers.ts) use the street network. [Life](src/city/Life.tsx) updates pooled instances outside React. |
| Interface | React, TypeScript and Zustand coordinate the workspace. [World](src/city/World.tsx) manages React Three Fiber, Drei controls and adaptive quality. |

[Living city and benchmarks](docs/reports/LIVING_CITY.md) · [Checkpoint review](docs/reports/CHECKPOINT.md) · [History implementation log](docs/progress/phase3-progress.md)

</details>

## Verification

```sh
npm test
npm run lint
npm run typecheck
npm run build
```

Run browser checks sequentially after building. Most use installed Chrome. For bundled Chromium, run `npx playwright install chromium` and set `CHROME_CHANNEL=chromium`.

```sh
npm run smoke
npm run test:landing
npm run integration
npm run timeline
npm run collaboration
npm run test:assistant
node tests/browser/hosted.js
node tests/browser/explore.js
node tests/browser/private.js
```

The hosted browser check simulates provider responses. The local gateway tests need port 4179 free. For live GitHub checks, use `npm run live` or `npm run history-live`. The latter refreshes images under `test-results/history/`.

<details>
<summary>Rendering and memory checks</summary>

```sh
node tests/performance/retention.js
node tests/performance/views.js
node tests/performance/benchmark.js repeat --review
node tests/performance/benchmark.js extended --extended
```

</details>

## License

[MIT](LICENSE). See the [third-party asset notices](docs/reports/LIVING_CITY.md#assets-and-licenses) and [worker and grammar notices](public/assets/worker-licenses.txt). Vite writes dependency notices to `dist/assets/licenses.txt`. Imported code remains subject to its repository’s license.
