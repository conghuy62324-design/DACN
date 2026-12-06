# TASK21.48-A — Qwen staging provider and persistent cap wiring

01/12/2026 ICT. **Source implementation and focused OFFLINE checks: PASS. Native PostgreSQL cap/ACL/restart and real GPU/Qwen inference: NOT RUN.** This is a new task on isolated worktree `C:\Users\Danh\Downloads\HCH\DACN_TASK2148A`, branch `task/21.48-a-qwen-stage`, based on approved commit `6b65a7d2d56158ba6c6cf6b31cb9d10932fca0c4` and tree `ed5c14de29d019b8c34f93e36106c66a9ed7488f`. The clean `DACN_RELEASE_2147` checkout and owner main-workspace changes were not edited. No commit, push or merge was made.

## Implementation

| File in isolated worktree | Change |
| --- | --- |
| `backend/src/agent/coreModelIdentity.ts` | New single source for exact `qwen3:4b-instruct-2507-q4_K_M` tag and pinned digest `0edcdef34593eac1aa2be9c7d06c432dcf81945adca5eca2f27662c18f168ba0`. Existing `coreProvider.ts` exports remain compatible. |
| `backend/src/config/gpuStageIdentity.ts` | Stage model requires all four flags, exact stage project/database/roles, PostgreSQL shared state DSN and HMAC key shape, local Ollama endpoint, pinned tag/digest, Worker OFF and an exact private activation JSON with maxCalls 24 and expiry at most two hours away. `gpuStageManifest` verifies the compiled identity file first and rechecks model approval on each agent-state query. Other staging feature guards remain active. |
| `backend/src/agent/coreProvider.ts` | Stage branch returns `CoreOllamaProvider` only after stage identity and activation checks; otherwise unconfigured. It preserves the existing local-demo branch. Provider readiness still checks installed/resident digest and 16K context, with the existing 15-second deadline. |
| `backend/src/agent/postgresAgentLimits.ts` | Stage model admission selects `claim_stage_model_trial` after the provider lease claim and before any inference callback. Only `ACCEPTED` proceeds. `LIMIT` returns 429, `REPLAY` returns 409, DB/claim errors and unexpected values return 503. The existing finish/fencing path releases the slot and verifies the lease before output. Local-demo `claim_local_model_trial` behavior remains separate. |
| `deploy/compose.gpu-staging.model-trial.override.yml` | Optional override adds exact model flags/identity and a required read-only private approval-file mount to the already optional GPU/model-volume override. Base Compose remains Qwen OFF and Review Worker OFF. A later operator must explicitly select the override; an env file cannot silently override base Compose's OFF flags. |
| `backend/src/tests/gpuStageModelActivation.test.ts` | New focused tests for OFF/authorized path, wrong identity/digest/endpoint, missing/expired/invalid approval, lease → cap → inference → finish ordering, 24-call boundary across adapter recreation, replay, invalid lease/cap errors and no inference after rejection. |

The activation JSON must have **only** `id`, `project`, `database`, `sentinel`, `model`, `digest`, `maxCalls`, `expiresAt`. Its exact id is `TASK21.48-A-GPU-STAGING-MODEL-TRIAL`; it names the compiled stage project/database/sentinel, exact pinned model/digest and `maxCalls:24`. It is a future private operator artifact, not created or embedded in this source candidate. A valid file does not replace PostgreSQL identity/ACL or the durable cap. Expiry is rechecked when agent-state queries run. Model flags remain OFF in base Compose.

The prepared `database/gpu_stage_2144/03_model_trial_cap.sql` was **not changed or applied**. Its `claim_stage_model_trial` requires a matching key fingerprint and an unexpired provider lease, serializes a 24-call counter, and treats an existing token as `REPLAY`. The application sends the same generated lease token to `claim_provider` and `claim_stage_model_trial`. An absent SQL function, denied ACL, invalid lease, exhausted cap, query failure or failed finish prevents an inference result from being returned. The SQL must still be applied and its behavior validated on a named isolated staging database under a later approval.

## Focused verification

- Backend TypeScript build: **PASS** using existing local dependencies; no Docker build.
- New stage activation/admission tests: **3/3 PASS**.
- Existing GPU stage identity tests: **7/7 PASS**, including 22 source migration checksums.
- Existing local-demo activation tests: **4/4 PASS**.
- Existing PostgreSQL coordination offline tests: **11/11 PASS**.
- Existing native consultation **simulated provider, no model**: **22/22 PASS**.
- Candidate base + optional override `docker compose config --quiet` with synthetic placeholder variables: **PASS**. This parsed configuration only; no containers were started.
- `git diff --check`: PASS. No approved migration file changed.

The fake-query tests prove application ordering and rejection behavior, **not** PostgreSQL transaction isolation, effective ACL, cross-process concurrency or restart persistence. The existing 22/22 simulated-provider suite is not a real Qwen quality result. No authenticated staging HTTP, model residency, GPU passthrough or latency benchmark occurred.

## Release and native handoff

This source delta changes the API runtime and optional Compose override. The three TASK21.47-B image identities belong to the **previous source** and cannot be reused as acceptance for this candidate. After owner review and integration, rebuild the API image from the exact resulting commit/tree, refresh the vulnerability DB, rescan image secrets and OS/library vulnerabilities, inspect labels/platform/runtime contents, and document the existing MEDIUM `CVE-2026-41907` reachability question. Frontend and gateway source did not change here; their identity may remain reusable only if the final package/provenance checks confirm it.

Native acceptance on the later approved GPU staging host must verify: exact host/database/sentinel and 22/22 migration ledger; effective `stage_2144_agent_state` execute-only privileges; approved application of prepared cap SQL; atomic 24-call ceiling across two API processes and restart; same-token replay, expired/invalid lease, database outage and cancellation; no inference when cap claim fails; exact model tag/digest, residency/16K context, one concurrency slot, GPU memory, latency, Vietnamese grounded answers and safe timeout behavior. Host, image transfer, SQL apply and model-trial activation remain separate owner decisions.

**Current runtime:** local demo unchanged; staging Qwen OFF; Review Worker OFF; GPU host not selected. No model download, real inference, staging database, SQL apply, protected DB access, image build, deployment, commit, push or merge. No LIVE READY claim.
