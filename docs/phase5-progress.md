# Phase 5 progress

## Checkpoint

Verified clean main, tracking ref and GitHub main at db414b5373f5935f41a55b04e36b5eb1a402315e. Reviewed private gateway, quota and blob caches, index worker, comparison, impact, navigation and rendering. No Groq key configured.

Plan: add a loopback-only streaming adapter and bounded evidence store, then integrate snapshot-specific retrieval and navigation, then test the gateway, UI and regressions. Use existing dependencies. Private sharing requires both server permission and per-question consent. No push authorized.


## Gateway

- Added ai-server.mjs and ai-evidence.mjs, integrated private.mjs and local env configuration. Server tracks allowlisted trees and observed blobs, rechecks metadata and gates private requests. Only bounded, redacted evidence reaches a fixed provider endpoint. No tools.
- Six gateway unit tests passed including split SSE, redaction, budgets, consent, failure and retries. No key configured. Conservative budget uses serialized bytes plus framing and charges each attempted provider call. Reimport required for evicted or incomplete manifests.
- Next implement scoped retrieval, PR integration, navigation and chat. Browser cancellation and regression checks pending.

## Retrieval and UI

- Added assistant-context.ts, Assistant.tsx, AssistantAnswer.tsx and assistant.css. Connected App, state, Inspector, Overview, TimeMachine, CollabPanel, City and World. Integrated selection, graph, search, impact summaries and revision keys. Added isolated tint and validated tours. Markdown is a restricted text subset.
- Typecheck and ESLint passed. Next test browser streaming and stopped streams, effect cleanup, references, isolation, mobile layout, performance and baseline suites. Manual review of redaction and quota behavior pending.

## Recovery and regression pass

- Resumed from the clean Phase 4 parent with the Phase 5 working files intact. The first two assistant browser runs passed. Fixed source inspector overlap, added an active revision-switch cancellation test, verified two-sided PR evidence, and extended checks for independent base authorization and timeout recovery.
- Final production build, TypeScript, full lint and 52 Node tests passed. Existing timeline, collaboration, private, smoke and intelligence suites passed before interruption. Re-running the updated assistant fixture and unfinished exploration, retention and views suites. New tests live in tests/ai.mjs, tests/assistant-context.mjs, tests/ai-upstream.js and tests/assistant.js.
- README includes setup. Next capture final measurements, review screenshots, complete docs/ASSISTANT.md and check the staged file list for secrets and build artifacts. No configured Groq key. No live inference attempted.

## Verified local checkpoint

- All nine browser scripts passed across the phase. Final build passed assistant streaming, navigation, retention and ten rendering captures. Measured 66.9 FPS open and 66.9 FPS streaming during the final 3-second windows. See docs/ASSISTANT.md for repeat measurements, limits and reproduction.
- Reviewed three fixture captures in docs/phase5 and checked the production JS for accidental inclusion of server keys and provider credentials. README.md and .env.example document the local opt-in flow. No live Groq verification was possible without a key.
- Known limits include heuristic redaction, sampled evidence, bounded tree and source retention, process-local quotas and no public authentication. The next optional step is a live smoke test if a key is configured. Do not push the local checkpoint until the user approves.
