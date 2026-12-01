# TASK21.48-B — Source consolidation and integration review

01/12/2026 ICT. **Review verdict: READY_FOR_OWNER_INTEGRATION_APPROVAL, with native runtime gates still open.** This task performed review, repeatable offline checks and documentation only. No source integration, commit, push, merge, checkout, reset, stash, worktree cleanup, image build, SQL apply or service change occurred.

## Baseline, inventory and overlap

| Worktree | Git state | Role |
| --- | --- | --- |
| `C:\Users\Danh\Downloads\HCH\DACN` | `release/21.46-local-ai-gpu-stage` at `c780b12c2f1e535c151793b436c0a752902494d0`; tree `ed5c14de29d019b8c34f93e36106c66a9ed7488f`; **3 modified tracked docs and 62 untracked entries before this report** | Owner's primary working folder; preserve all local changes. |
| `C:\Users\Danh\Downloads\HCH\DACN_RELEASE_2147` | Detached at approved `6b65a7d2d56158ba6c6cf6b31cb9d10932fca0c4`; same tree; status empty | Clean release/image provenance checkout; do not edit. |
| `C:\Users\Danh\Downloads\HCH\DACN_TASK2148A` | `task/21.48-a-qwen-stage` at approved release commit/tree; **5 modified tracked + 3 untracked** | Exact TASK21.48-A candidate, uncommitted. |
| `C:\Users\Danh\Downloads\HCH\DACN_WEB_REVIEW` | `integration/web-backend` at `ed76e3588b4b766859bfdaf9ef995df8edc62bfb` | Historical review worktree; outside cleanup scope. |

`c780b12` is the first parent/ancestor of the approved merge commit `6b65a7d`; their **tree IDs are identical**. Thus DACN's committed source is identical to the release baseline. In DACN, none of the six candidate source/config/test paths is modified or untracked. Four existing candidate source files differ only in the TASK21.48-A worktree; two are new and absent from DACN. A binary patch of the four tracked source/config changes passed `git apply --check` against DACN when written as an exact temporary patch file. The two new source/test paths were checked absent. No source conflict is currently detected; recheck immediately before integration because the owner working folder can change.

**Documentation overlap:** `TRAVELGO_AI_AGENT_CORE_MASTER_REPORT.md` is modified in **both** worktrees. DACN has the later TASK21.47-B/21.48 sections; TASK21.48-A has its own new section on an older document baseline. Do **not** copy the worktree's whole Master Report into DACN. Append/reconcile the TASK21.48-A and B summaries into DACN's existing Master Report. DACN also has modified continuation/handoff and 62 unrelated untracked entries; exclude them from any automatic staging. The TASK21.48-A report is new in the task worktree and absent in DACN; the TASK21.48-B report is this new file in DACN.

## Exact candidate inventory

| TASK21.48-A path under `travelgo/` | Status | Integration treatment |
| --- | --- | --- |
| `backend/src/agent/coreProvider.ts` | Modified tracked | Source commit; conditional stage provider after identity and approval checks. |
| `backend/src/agent/postgresAgentLimits.ts` | Modified tracked | Source commit; stage SQL admission before model callback, fail closed. |
| `backend/src/config/gpuStageIdentity.ts` | Modified tracked | Source commit; exact model/role/DSN/private approval guard. |
| `deploy/compose.gpu-staging.model-trial.override.yml` | Modified tracked | Source commit; optional explicit activation and read-only approval mount. |
| `backend/src/agent/coreModelIdentity.ts` | New untracked | Source commit; pinned tag/digest shared by provider and guard. |
| `backend/src/tests/gpuStageModelActivation.test.ts` | New untracked | Source commit; focused offline safety cases. |
| `docs/HUGO_21_48_A_QWEN_STAGE_WIRING_REPORT.md` | New untracked | Documentation commit after exact-file review; copy only this document if approved. |
| `docs/TRAVELGO_AI_AGENT_CORE_MASTER_REPORT.md` | Modified tracked | **Overlap.** Reconcile new TASK21.48-A section into DACN's existing file; never overwrite. |

No other TASK21.48-A tracked or untracked files appeared in `git status --porcelain=v1 --untracked-files=all`. No migration, SQL, frontend, gateway or base Compose file changed. The candidate is eight worktree entries, **not** eight files to copy wholesale.

## Source and safety review

- `configuredCoreProvider` defaults to `UnconfiguredLlmProvider` for staging. The stage path requires the compiled project/database identity manifest and a separate activation file with exact project, sentinel, pinned `qwen3:4b-instruct-2507-q4_K_M` digest, `maxCalls:24` and a remaining window of at most two hours. The stage guard requires all model flags, production mode, exact runtime/agent roles, PostgreSQL shared-state DSN, local Ollama endpoint and Worker OFF. Base Compose still keeps Qwen and Worker OFF; only the optional override requests activation.
- `PostgresAgentLimits.providerCall` claims a provider lease, then invokes `claim_stage_model_trial` with the same token, and only then calls the model callback. `LIMIT`, `REPLAY`, invalid lease, missing SQL function, query error and unknown response stop before inference; `finish_provider` fences output after work. `agentCoreService` routes the model call through `limits.providerCall` and allows at most one model invocation per turn. The local-demo cap path remains separate.
- Prepared `database/gpu_stage_2144/03_model_trial_cap.sql` is unchanged and **not applied**. Its function checks key fingerprint and live lease, serializes a durable 24-call counter, and returns `REPLAY` for a duplicate token. Native transaction isolation, ACL and restart behavior are not established by source review. A failed model call can consume an admitted trial slot; this conservative accounting is intentional.
- The private approval file is **not present** in the candidate and no real secret was added. Review of the exact eight candidate paths found no private-key block or obvious credential assignment; the test contains only a synthetic DSN string. This is a targeted static check, not a full secret scan. The later operator must store the real approval file outside Git with restricted host permissions; the source checks its contents and expiry but does not enforce host filesystem ACL.

**Source review verdict:** the two blockers identified in TASK21.48 are addressed in code, with fail-closed behavior at the application boundary. This is suitable for a controlled integration review. It is **not** native PostgreSQL/GPU acceptance and does not authorize runtime activation.

## Verification receipt

TASK21.48-A recorded a successful TypeScript build. Review confirmed generated `dist` outputs were written **after** the corresponding source/test files and the source has not changed since that build. In this task the five compiled offline suites were rerun from the existing worktree without creating a new folder: stage activation **3/3**, stage identity **7/7**, local-demo activation **4/4**, coordination **11/11**, simulated native consultation **22/22**; **47/47**, all exits 0. The base plus optional Compose override previously passed `docker compose config --quiet` with synthetic placeholders. A fresh TypeScript build was not repeated; it remains the TASK21.48-A build receipt. `git diff --check` is clean. All **22/22** migration SQL files have SHA-256 hashes identical between TASK21.48-A and the clean release checkout, and prepared cap SQL has no diff.

The new tests use a fake query function for cap ordering and a shared in-memory count across adapter recreation. They do **not** prove PostgreSQL persistence across a real process/database restart, SQL function privileges, two-process contention, model residency or Qwen quality.

## Proposed integration after owner approval

1. Freeze and recheck the exact eight TASK21.48-A entries, DACN status, six-path hash comparison, 22 migration hashes and targeted secret review. Keep the 62 pre-existing untracked entries and modified continuation/handoff outside the integration scope.
2. In the **existing TASK21.48-A worktree**, stage only the **six source/config/test paths** in the table and make one candidate source commit, proposed message `feat(ai): gate GPU staging Qwen on durable trial cap`. Do not stage the worktree Master Report or A report in this source commit.
3. In DACN, review the current dirty docs, then fast-forward the current local branch from `c780b12` to approved merge `6b65a7d` only if the same-tree update still preserves every local modification. Recheck clean index and source-path absence. No force checkout, reset or stash.
4. Integrate the **exact six-file source commit** into DACN by a reviewed patch/cherry-pick path that passes a dry-run check and touches only those paths. The tracked four-file patch already passed `git apply --check` against DACN; the two new paths are absent. Prefer one reviewed source commit in DACN after tests. Recheck status and 22 migration hashes, rerun TypeScript build and focused tests.
5. Bring the single A report into DACN, keep this B report, and append the A/B summaries to **DACN's current Master Report**. Review the full Master diff before a separate documentation commit. Exclude unrelated owner files; if the existing Master delta cannot be isolated safely, leave documentation uncommitted for a separate reviewed staging step.
6. Stop before push/PR/merge unless the owner separately authorizes them. No source or docs are committed under TASK21.48-B.

The above is a **commit proposal**, not an approval request to execute now. The owner approval needed next is one consolidated decision authorizing the exact six-file source commit and integration into DACN, the A/B documentation reconciliation/commit scope, and any later cleanup. The owner need not authorize a VPS, SQL apply or Qwen run as part of this decision.

## Worktrees and image impact

`DACN_TASK2148A` can be removed **only after** every uncommitted source/test/doc delta is present in reviewed Git commits or intentionally preserved in DACN, the integrated tree/tests/hashes are verified, and the owner approves cleanup. `DACN_RELEASE_2147` should remain until its image provenance is archived and the new API image acceptance is complete; it is currently clean. `DACN_WEB_REVIEW` remains protected. No worktree, branch or folder was removed.

The **API image must be rebuilt and rescanned** from the eventual integrated commit/tree because its runtime source changed; the old API image's TASK21.47-B PASS cannot carry forward. Frontend and gateway code did not change, so their platform contents may be reusable **only if** the release process explicitly accepts component-level provenance with their old source revision/tree labels and verifies identical content/config. TASK21.47-B required all three image labels to match the approved full source commit/tree. If that strict rule continues for the new candidate, **all three images need new labels/identities and full image acceptance**, even though frontend/gateway source is unchanged. No local image build is planned while RAM remains constrained.

**Runtime state:** Qwen OFF, Review Worker OFF; staging SQL and GPU tests NOT RUN. No LIVE READY claim.
