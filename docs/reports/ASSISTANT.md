# Phase 5 · CodeVerse assistant

Built on Phase 4 commit `db414b5373f5935f41a55b04e36b5eb1a402315e`. This feature is opt-in and restricted to the local session. No new runtime dependencies were added.

## Using it

Follow the [local setup](../../README.md#optional-local-gateway) and [configuration example](../../.env.example). Run `npm run build` before `npm run assistant`. The latter loads the optional ignored `.env.local` on the server. Keep the server on loopback. The default provider is Groq and the preferred model is [openai/gpt-oss-120b](https://console.groq.com/docs/model/openai/gpt-oss-120b). A different compatible streaming chat model can be set with `GROQ_MODEL`.

- Ask a question in the header, repository overview or file inspector. Index the repository first for broader symbol, text and dependency coverage. Opening individual files also builds the current index.
- In Time Machine, select a commit for historical context. Pin a base and move to another commit for a comparison. In Pull requests, load the PR city. Run **Analyze impact** before **Ask AI to review** to include sampled dependency and declaration findings. Direct base comparisons and unverified comparisons remain labeled separately.
- Follow a validated reference to open the source and focus the building. Base-only evidence opens its comparison diff. The evidence list shows the excerpt range or identifies path-only evidence. **Highlight** marks cited target files. **Linked** marks up to 100 resolved neighbors. **Tour** visits target files in citation order, falling back to supplied targets when there are no citations. **Clear marks** affects only this layer. Closing the assistant discards the conversation. Collapsing keeps it in memory.
- Enter submits and Shift+Enter inserts a line break. A response can be stopped, regenerated or copied. Private consent is consumed by each generation, including regeneration.

## Evidence and security

The browser ranks the selection, paths, indexed Tree-sitter declarations, a worker content match, resolved neighbors, common entry points and changed paths. It requests at most five candidate excerpts, including before/after pairs and a deletion where possible. File reads reuse the existing authorization, immutable blob cache, cancellation and GitHub rate budget. PR review uses the Phase 4 comparison, PR title, verification state and optional impact summary. The assistant does not retrieve entire discussion threads. Repository-wide analysis is sampled. No automatic full index or history download is triggered.

The local gateway requires the exact host, same origin, POST, a session capability and a configured repository allowlist. It validates both snapshot identities against observed GitHub trees. Visibility is derived from GitHub metadata with a five-minute refresh interval. Private or internal access requires `AI_ALLOW_PRIVATE_REPOS=true` and explicit consent. Authorized forks must be listed separately. The server uses its own observed blob bytes for the specified repository, revision and path. Files beyond the cache may be path-only. A missing, oversized or truncated manifest blocks AI for that snapshot. Other application features continue independently.

The gateway retains at most 12 complete recursive trees of up to 30,000 entries and 8 MB each, and 64 blobs of up to 300 KB each. It selects up to 20 lines of at most 200 characters per line and budgets roughly 1,100 bytes per excerpt. The tab retains up to eight turns and sends up to three abbreviated, completed turns when budget allows. Repository, commit, comparison or PR changes reset the conversation scope and cancel active requests. The app does not persist assistant conversations or private code to disk. Any data sent to the provider is subject to its policies.

The API key stays in the server environment. The client cannot choose provider URLs, models, instructions or tools. The server separates fixed instructions from untrusted data, omits sensitive filenames and redacts common credential patterns and configured secrets. Stream parsing accepts only text deltas and suppresses configured key strings even across chunks. Errors omit raw provider diagnostics. The renderer uses React text nodes, a restricted Markdown subset and escaped syntax highlighting. No remote images, arbitrary links, commands, file writes or review publishing are provided.

**Trust boundary.** This remains a trusted single-user tool. The local launcher displays a session link in the terminal. Protect it and avoid sharing terminal output. Anyone with control of the local browser can submit arbitrary questions and observations. The private flag, excerpt lookup and budgets are enforced by the server. Redaction cannot detect every secret, and model instructions cannot guarantee freedom from prompt injection or hallucinations. The app verifies reference destinations and line bounds, not the truth of generated prose. Check source before acting on advice.

## Budgets and failure handling

| Setting | Default |
| --- | ---: |
| AI_MAX_REQUESTS_PER_USER_PER_DAY | 20 |
| AI_MAX_GLOBAL_REQUESTS_PER_DAY | 200 |
| AI_MAX_GLOBAL_TOKENS_PER_DAY | 2,000,000 |
| AI_MAX_INPUT_TOKENS | 8,000 |
| AI_MAX_OUTPUT_TOKENS | 2,000 |
| AI_MAX_CONCURRENT_REQUESTS | 2 |

Limits are application safeguards. Groq can impose separate [rate limits](https://console.groq.com/docs/rate-limits). One gateway session shares a counter across tabs. Process-local counters reset at UTC midnight or restart. The separate [Vercel gateway](../VERCEL.md) uses GitHub identities and shared quotas. Hosted AI is limited to public repositories. The input estimate uses serialized UTF-8 bytes plus 256 for framing, which conservatively limits ordinary prompts and is not a provider tokenizer. Every provider attempt reserves the input estimate and full completion allowance, including retries and cancelled calls.

The server caps JSON bodies at 32 KiB and questions at 2,400 characters. It uses a 60-second deadline and the browser allows 75 seconds including retrieval. A transient 5xx response without Retry-After can be retried once before output. Quota errors and Retry-After trigger cooldown. Partial responses are labeled incomplete and excluded from follow-up context.

## Verification

The screenshots use **synthetic repositories and simulated Groq responses**. No Groq key was configured, so live model access, quality, billing and latency were not verified. Private access used fixtures only.

[Desktop assistant](images/assistant/assistant.png) · [PR review](images/assistant/review.png) · [Mobile consent](images/assistant/mobile.png)

52 Node tests passed, including 11 new assistant tests. TypeScript, app ESLint, server/test ESLint and the production build passed. Vite still reports the large world chunk. The separate assistant JS bundle was 15.35 kB minified and 6.70 kB gzipped. No server environment variable names, provider endpoint or fixture credentials were found in the built JavaScript.

The assistant browser test uses a real local HTTP gateway with mocked upstreams. It covers disabled access, streaming and stop, citation clicks, literal HTML and invalid references, quota recovery, regeneration, in-flight revision cancellation, isolated historical context, two-sided PR impact evidence and single-use private consent. Use `npm run test:assistant` after building, or append `-- --capture` to update the screenshots.

All nine browser scripts passed during the phase. The original smoke, indexing, private gateway, PR and timeline suites passed before the final AI preflight update. The final production build passed the assistant, exploration, retention and ten-view rendering suites. The retention test saw one worker across six imports and ended at 45.4 MiB of JS heap. The full network-dependent history capture and live sample refresh scripts were not used for this offline regression run.

### Rendering measurements

Chrome, 1440 × 900, 182-file synthetic repository, default adaptive graphics, same selected building and stationary camera. The test samples requestAnimationFrame over three seconds per state and checks that generation is still in progress at the end of the streaming interval. Heap readings are single JS heap samples and exclude GPU memory.

| Run | Panel | FPS | p95 frame interval | JS heap |
| --- | --- | ---: | ---: | ---: |
| Before final access preflight | Open | 59.7 | 16.9 ms | 77.5 MiB |
| Before final access preflight | Streaming | 58.4 | 16.9 ms | 58.0 MiB |
| Final production build | Open | 66.9 | 34.7 ms | 40.4 MiB |
| Final production build | Streaming | 66.9 | 34.6 ms | 52.3 MiB |

These short runs compare open and streaming states within each session. Machine conditions and frame pacing varied across sessions. They do not establish device-wide performance or isolated GPU cost.
