# Phase 4 progress

## Audit · 5a31371

- Reviewed Git history, Phase 3 report, pinned history client, graph worker, API budget, private allowlist and instanced comparison overlay. Started on clean main.
- Plan and next steps: read-only API and evidence checks, sampled identities, worker impact analysis, integrated city controls, browser and live verification, local checkpoint.
- Pending checks include availability of fork trees and GitHub's file list limits. No push authorized.

## GitHub adapters

- Added collaboration.ts, collaboration-path.mjs, history.ts linked authors, private.mjs allowlist and tests/collaboration.mjs. Four adapter tests and typecheck passed.
- Merge-base comparison checks file evidence and falls back to labeled snapshot results. Private forks need separate authorization. Missing identities stay separate per commit.
- Next wire the worker and city UI, then run integration, performance and live checks.

## Workspace integration

- Added CollabPanel, People, impact, collaboration.css. Integrated in App, main, state, City, HistoryDiff, Inspector, TimeMachine and analysis. TypeScript and lint passed.
- PR review uses bounded worker parsing and pinned trees. Contributor layers are optional and path based. Timeline author filtering applies to loaded pages.
- Next test fixture changes and recovery, run live public checks and inspect captures before committing. No browser verification yet.

## Integration and live checks

- Tested GitHub REST responses and fork sources for Zustand #3615 and slugify #78. Both manifests matched. Captured docs/phase4/*.png. Verified contributor activity from ten pinned Zustand commits.
- Browser fixture covers PR status and review data, malicious markup, city changes, worker impacts, split diff, sampling, profile filter and timeline. Added tests/phase4.js, tests/impact.mjs, tests/private.js checks and npm run collaboration. Extended tests/collaboration.mjs for cancellation and pagination.
- Fixed header movement, added current-tip resolution, split out ReviewControls.tsx and added optional dimming. First capture showed the diff opening above the edit when switching layouts. Corrected the scroll offset and added a long-file assertion.
- 41 unit tests, TypeScript and both lint checks passed. Public quota at last live response was 9. Next run final production build and revised fixture and confirm remaining browser suites before committing. Avoid more live reads until reset.

## Verified checkpoint

- Final build passed with the existing chunk-size warning. All eight browser suites passed. Rechecked collaboration, timeline and private gateway after the final UI changes. The isolated rerun confirmed first-edit visibility and captured synthetic impact and split-view examples.
- README.md and docs/COLLABORATION.md document controls, security, coverage, live verification, measurements and limitations. Three public captures and two labeled fixture captures are under docs/phase4.
- No further implementation pending for this checkpoint. Next step after the local commit is user review. Push only after explicit approval.
