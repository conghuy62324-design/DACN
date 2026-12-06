# TASK21.48-C — Local source integration and worktree consolidation

01/12/2026 ICT. **Local source integration and offline acceptance: PASS. Native PostgreSQL/GPU runtime: NOT RUN.** Owner authorized local commits, exact six-file integration, conditional fast-forward, documentation reconciliation and conditional cleanup. No push, remote merge, VPS, model download, SQL apply, image build or deployment occurred.

## Git and provenance

| Item | Receipt |
| --- | --- |
| Approved release baseline | Commit `6b65a7d2d56158ba6c6cf6b31cb9d10932fca0c4`, tree `ed5c14de29d019b8c34f93e36106c66a9ed7488f`. |
| Primary DACN before | `release/21.46-local-ai-gpu-stage` at `c780b12c2f1e535c151793b436c0a752902494d0`, same approved tree; Git proved it is an ancestor of the approved merge. Index empty. |
| Source commit | `a3c3f88513be1499f6f645b9e8607d574435d95e`, tree `40c9794eec3fe30ca17a9dd489d96630c8e6eefb`. Created in existing `DACN_TASK2148A` with **exactly six** source/config/test paths, then DACN was fast-forwarded through the approved baseline to this commit. No source cherry-pick or file overwrite was needed. |
| DACN documentation integration commit | `47964708515519e82baa62097eda38f8ce4bd650`, tree `8fa4dea0c1abcc84029dcb2390a809c4ea86a2a8`. Contains only the A report, B report and reconciled Master Report; existing TASK21.47-B/21.48 history was retained. |
| Candidate worktree preservation commit | `15aff585cf19522d83a2c7f6aceeee3d73bfffc5` on retained `task/21.48-a-qwen-stage` branch. Preserves its original A report and unique Master section exactly before cleanup; source commit remains its parent. |
| Local branch at report preparation | `release/21.46-local-ai-gpu-stage` at `47964708515519e82baa62097eda38f8ce4bd650`, tree `8fa4dea0c1abcc84029dcb2390a809c4ea86a2a8`. The final report-closure commit changes HEAD/tree; its exact IDs are given in the owner handover because a report cannot contain the SHA of the commit that contains itself. |
| Remote `origin/main` read-only query | `6b65a7d2d56158ba6c6cf6b31cb9d10932fca0c4` at this check. Local source/docs commits have **not** been pushed. |

The worktree inventory before integration contained DACN, clean `DACN_RELEASE_2147`, `DACN_TASK2148A`, and `DACN_WEB_REVIEW`. Only `DACN_TASK2148A` is eligible for conditional removal. The release and web-review worktrees, all branches and all Docker resources remain protected.

## Exact six-path verification

SHA-256 below hashes UTF-8 text after normalizing CRLF to LF. Each value is **identical** in DACN and the approved task worktree. Git's source commit also records identical blob content. The two new files acquired Windows CRLF working-tree bytes in DACN, so their raw disk-byte SHA-256 differs from the original LF candidate; this is line-ending conversion, not a source-content change.

| Path under `travelgo/` | Normalized SHA-256 |
| --- | --- |
| `backend/src/agent/coreProvider.ts` | `1a0949688879eff59639fc5640c289f2a6cf468c146516fafc478f488a244801` |
| `backend/src/agent/postgresAgentLimits.ts` | `1013d8a9557655423e8f1cfb25052679b23702ec3ea1c311b88ae6346683fd33` |
| `backend/src/config/gpuStageIdentity.ts` | `3a70525defab7ffdcf2aa11cd0d46ee4594658440fbde6eecd7b19ad1c90f837` |
| `backend/src/agent/coreModelIdentity.ts` | `91c1285dd72e75632ec5c2f61e791546ea410f326f573b25cc2d77cfb99fa6c9` |
| `backend/src/tests/gpuStageModelActivation.test.ts` | `c5403f8f3bc523993718a0d8474edf97364907110e203dd7cfb788ab34c8c40d` |
| `deploy/compose.gpu-staging.model-trial.override.yml` | `1e9e7fbb794b3d95a149bfe7da1d82a9f0b1d01e2b8a357bfe4b24f23ecbdf6e` |

## Post-integration gates

| Gate | Actual result |
| --- | --- |
| Fresh backend TypeScript build from DACN source | **PASS**, exit 0; Windows free RAM at preflight 6,515,840 KiB. No old compiled output substituted for this build. |
| Stage activation / identity / local-demo / coordination / simulated consultation | **3/3 + 7/7 + 4/4 + 11/11 + 22/22 = 47/47 PASS**, all run against freshly built DACN `dist`. These are offline/simulated tests, not native PostgreSQL or Qwen inference. |
| Candidate Compose base + optional override syntax | **PASS** via `docker compose config --quiet` with synthetic placeholders; no service started. |
| Migration 01–22 | **22/22 SHA-256 parity** with clean release checkout. No migration was edited or applied. |
| Prepared cap SQL | Git diff unchanged and normalized text identical to clean release. Disk-byte hash differs between checkouts because of CRLF/LF conversion. No SQL was applied. |
| Default flags | Base Compose `AGENT_CORE_LLM_ENABLED=false`, `AI_NATIVE_CONSULTATION_MODEL_ENABLED=false`, `REVIEW_PERSISTENT_WORKER_ENABLED=false`, `TRAVEL_WEB_WORKER_ENABLED=false`. Optional trial override remains a separate later approval. |
| Secrets | Focused candidate pattern scan found 0 private-key blocks or obvious credential assignments. No private approval file exists in candidate. Test DSN is synthetic. This is not a full post-build image scan. |
| Owner local changes | **64/64** pre-existing DACN files outside the approved Master/A/B/C documentation scope retained their pre-integration SHA-256 after source and documentation commits. Continuation/handoff and unrelated untracked files were not staged. |
| Demo/protected service preservation | Seven existing containers still running; demo and protected PostgreSQL containers healthy; `https://demo.localhost:18445/` returned HTTP 200 using explicit loopback DNS resolution with TLS verification retained. No restart or volume change. |

`git diff --check` and the exact staged-file allowlists passed. Local demo provider behavior remains covered by its 4/4 regression suite; source review found no path around the stage cap in `agentCoreService`. The SQL claim's native lease/ACL/atomicity behavior remains unproven until the later named staging database.

## Component-level image provenance

TASK21.47-B images are local immutable identities from the **old** commit/tree. They were not retagged, relabeled or pushed.

| Component | TASK21.47-B local OCI index SHA-256 | New-source decision |
| --- | --- | --- |
| API | `55f2a0a7481e29f581788f57bf1d797adcd9cc4eb5ed50adb021d805e8de8e91` | **Rebuild and rescan required** from the eventual integrated release revision. Backend code changed; old API PASS does not transfer. |
| Frontend | `47ce734a36a01f782e44b3eedf674da1ee3a096de2de5f11e5834274890fea40` | Exact old image may be reused under owner-approved component provenance. `travelgo/frontend`, shared `deploy/Dockerfile`, `.dockerignore`, frontend Nginx config and build arguments (`DEMO_HOTEL_UI=true`, `GPU_STAGING_READ_ONLY=true`) are unchanged. Old labels remain original commit/tree; Hotel/read-only labels remain true. |
| Gateway | `97f9e38967718d8ad5352bdbb774f7c848b672262dcd59f1f641ee8f5b3eb685` | Exact old image may be reused under component provenance. Shared Dockerfile, gateway template and runtime Compose gateway configuration are unchanged. Old commit/tree labels remain. |

The unchanged frontend subtree Git object is `3f517f42bf1919e27c67dd18f6f03527e21f27ff`; unchanged Dockerfile object is `537205cf0d11f7933527d9660ac09524ead8f171`. The six-file source delta does not touch frontend/gateway build inputs. Reuse is an identity mapping from old component build to new release, **not** a claim that these images were built from the new commit. Refresh security-scan evidence and verify image/config digests, platform and runtime configuration again before any deployment. Track API MEDIUM `CVE-2026-41907` with unknown reachability. No image build or scan was run in TASK21.48-C.

## Cleanup and remaining gates

Before cleanup, candidate `git status` was made clean by committing its exact A report and unique Master section on the retained task branch. Its **318 ignored files were all generated `travelgo/backend/dist/` outputs** from the offline TypeScript build; no ignored approval file, key, environment file or database dump was found. There were no remaining uncommitted/untracked candidate files. The owner approval permits removal of only `C:\Users\Danh\Downloads\HCH\DACN_TASK2148A` after the report exists in DACN and checks above remain true. Cleanup outcome is recorded below.

**Cleanup outcome: PASS.** The exact approved path was resolved and checked as a real directory, the worktree had no tracked/untracked changes, all 318 ignored entries were generated backend `dist/` outputs, and `git worktree remove` succeeded **without force**. `DACN_TASK2148A` is absent from the post-cleanup worktree inventory. Its `task/21.48-a-qwen-stage` branch and commits `a3c3f885` / `15aff585` remain in Git. `DACN_RELEASE_2147` and `DACN_WEB_REVIEW` remain registered and untouched. The candidate's exact historical Master paragraph remains in commit `15aff585`; the reconciled A/B/C meaning is in DACN's Master Report.

Native blockers remain: no selected GPU host, no staging database or effective ACL test, prepared 24-call SQL not applied, no real two-process/restart cap acceptance, no GPU passthrough or Qwen inference, and no new API image/security scan. Qwen and Review Worker remain OFF. **No LIVE READY or Production Ready claim.**
