# TASK21.43 — Local source review and AI deployment readiness

30/11/2026 ICT. Review base: `main` commit `7312c5f376e30e59cb1dad8274606a3fb9edb39f` (PR #2). This review covers the current working-tree delta and new files after that merge. It does not promote the local demo or earlier offline results to production acceptance. The demo remains at `https://demo.localhost:18445/`.

## Findings, in priority order

1. **Git packaging risk fixed locally.** Before this task, `git ls-files --others --exclude-standard` exposed 17,793 files; 17,701 were under `_task2142a1_build_20261129/`, including build/source tarballs and copied historical evidence with credential-related filenames. No contents were printed or uploaded. Root `.gitignore` now excludes the four exact TASK21.42 local workspace directories. `git check-ignore -v` confirms the tarball, copied evidence and local private account file are excluded. This does not delete or change any artifact. A future package must still use an explicit path allowlist and a secret scan; never stage the tree wholesale.
2. **GPU proposal is not an executable release recipe.** `docker-compose.qwen-gpu.example.yml` is explicitly a proposal and lacks the gateway bind/config/TLS and security details present in `docker-compose.production.example.yml`. Use the latter only as a *candidate* after source/image and host review; do not deploy the proposal as-is. The current runbook predates some TASK21.42 local additions and must be reconciled against the selected revision and schema22 before staging.
3. **Frontend/Hotel flag alignment needs a release decision.** `deploy/Dockerfile` now compiles the frontend with `DEMO_HOTEL_UI=false` by default, mapped to `VITE_HOTEL_DOMAIN_ENABLED`. The production Compose candidate can later turn backend Hotel read ON through `TRAVELGO_HOTEL_READ_ENABLED`, but that runtime switch cannot change an already built SPA. The eventual image build must explicitly choose and verify the frontend Hotel flag for the intended staging profile. No current demo failure was observed; no source flag was changed in this review.
4. **Qwen and Worker are prepared, not activated.** The local model manifest checks exact project/database/app role/model digest/endpoint/expiry, and the Worker manifest checks exact project/database/dedicated role/scope/expiry. SQL extension 23 defines the persistent 24-call claim function; extension 24 defines a passwordless restricted Worker role and grants. Neither extension is in migrations 01–22 or applied. The 6 GiB free-host-RAM threshold is an *operator preflight gate* in the authorization packet, not a check performed by `assertLocalDemoModelActivation`; a future runbook must enforce it before any activation. The fake-query unit test does not establish PostgreSQL concurrency, ACL, restart or cancellation behavior.
5. **Authenticated advanced AI acceptance remains pending.** The prior Agent POST was rejected by automatic approval review. No browser tool or approved authenticated runner is exposed in this session. Conversation is ON as an unaccepted trial; Decision, Planning, Cost, Qwen and Review Worker remain OFF. No Stage 2 transition or new runtime PASS is claimed.

No concrete new business-logic regression was reproduced from the reviewed delta. Therefore this task changed only `.gitignore` and documentation; it did not refactor or rebuild services.

## Source delta inventory and disposition

`READY_FOR_REVIEW` means suitable for a deliberate source PR review, **not** production-ready or runtime-accepted.

| Disposition | Paths / scope | Review conclusion |
| --- | --- | --- |
| READY_FOR_REVIEW | `backend/src/agent/{geographicEvidence,naturalIntent,travelConsultant,verifiedHistory,vietnameseConversation,vietnameseNormalizer}.ts`; `backend/src/services/agentCoreService.ts`; `backend/src/agent/coreProvider.ts`, `ollamaReadiness.ts`, `postgresAgentLimits.ts`; `backend/src/config/deploymentIdentity.ts`; `backend/src/hotels/{postgresStore,stayConfirmation}.ts`; `backend/src/scripts/{migrate,smokeHotelLockMigration}.ts`; `backend/src/{server,utils/testDatabaseGuard,workers/reviewWorker}.ts` | Tracked source delta; review exact diff for generalized fixes, identity guards, model fencing and Hotel integration. TypeScript passes. Runtime gates below still apply. |
| READY_FOR_REVIEW | `frontend/src/components/agent/AgentCorePanel.tsx`, `frontend/src/components/common/TelemetryConsent.tsx`, `frontend/src/context/TelemetryContext.tsx`, `frontend/src/services/agentCoreClient.ts`; `deploy/Dockerfile`; changed Agent/Planner/Trip tests | Messenger UI, fail-closed consent, 15-minute inactivity behavior, frontend metadata check and build flag are reviewable source. Browser UX still unverified. |
| READY_FOR_REVIEW | New `backend/src/tests/{agentInactivityUx,localAiCapability,localAiIntelligence,localDemoActivation,vietnameseDatesUx}.test.ts` and `backend/src/evaluation/localAi{CapabilityHoldout,IntegrationHoldout,IntelligenceBenchmark}.ts` | Preserve offline fixtures and historical failures; review test data and expected outputs before Git inclusion. |
| PENDING_RUNTIME_ACCEPTANCE | Conversation/Decision/Planning/Cost source, `coreProvider.ts`, `postgresAgentLimits.ts`, `workers/reviewWorker.ts`, Messenger/consent UI | Offline TypeScript/unit evidence is insufficient for authenticated conversation, real PostgreSQL counter/ACL and browser acceptance. |
| REQUIRES_FIX | Staging packaging of `docker-compose.qwen-gpu.example.yml`; production frontend Hotel build flag coordination | Reconcile exact release Compose, frontend image flag, gateway/TLS, image digests and schema22 before any staging deployment. These are release configuration gaps, not changes to the running demo. |
| LOCAL_ONLY | `START_HUGO_LOCAL.ps1`, `STOP_HUGO_LOCAL.ps1`, `STATUS_HUGO_LOCAL.ps1`; `_task2142_local_demo_20261129/` (Compose, synthetic fixture tooling, local TLS); `_task2142a1_{build,closure,identity}_20261129/` | Keep for the owner and evidence. Four task directories are now Git ignored. Evaluate launchers separately if a future local developer package is requested. |
| PRIVATE_DO_NOT_COMMIT | `_task2142_local_demo_20261129/private/`, task build/source tarballs, copied evidence and private checkpoints in task workspaces | Never include credentials, JWTs, private keys, account guide, DB backups or copied private evidence. Ignore rules are defense in depth, not a substitute for explicit staging. |
| READY_FOR_REVIEW, with evidence audit | New `travelgo/database/local_demo_extensions/20261129_{23,24}_*.sql`, TASK21.42 reports/evidence, `docs/HUGO_WEB_INTEGRATION_REVIEW.md`, `travelgo/docs/HUGO_WEB_INTEGRATION_REVIEW.md` | SQL is **local-demo-only and unapplied**; reports may contain private path names or stale verdicts. Review exact future PR list and scrub secrets before publication. |

Tracked changed files: 28 before this review, plus `.gitignore` changed here. Task directories accounted for 17,730 of the prior 17,793 untracked files. No `git add`, commit, push or merge was performed.

## AI architecture readiness

| Component | Source / offline evidence | Missing before production |
| --- | --- | --- |
| Agent Core, verified context, PostgreSQL shared quota | Current source and earlier local model-OFF HTTP evidence; session `persisted:false`, single backend. | Current-revision authenticated multi-turn, restart/cross-account, privacy and browser acceptance. |
| Conversation Intelligence | Source present, newer eligible synthetic holdout 13/13; trial flag ON. | Actual authenticated dialogue quality and data attribution. |
| Personalized Decision | Source present, V55 17/17 and eligible holdout 13/13; OFF. | Stage 1 PASS, then real comparison/price/amenity evidence. |
| Intelligent Planning | Source present, V56 23/23; OFF. | Sequential runtime, Planner preview and separate Trip write authority. |
| Travel Cost | Source present, eligible holdout 13/13; OFF. | Real price/quote/estimate distinction and combined module runtime. |
| Native Hotel, room and review facts | Registered/native read path, synthetic catalog and prior isolated HTTP evidence; ON in demo. | Production publication rights, Hotel/room/stock/promo parity and enabled SPA image. |
| Restaurant/attraction catalog and Travel Planner | Existing registered catalog and native Planner; prior synthetic evidence. | Current-revision authenticated multi-service flow and approved production data. |
| Qwen provider | Exact tag/digest/context and local endpoint guards in source; OFF, zero actual calls. | GPU host and 6 GiB RAM preflight, real digest/residency/offload/latency/cancellation, native DB cap. |
| Review Intelligence / Worker | Source, scoped SQL proposal and prior isolated Worker evidence; local and production Worker OFF. | Dedicated role applied only on approved target, effective ACL, published attribution/invalidation, retry/heartbeat/soak. |

The source keeps one Agent backend and authoritative native services. This review found no reason to add another parser or Agent module. Disabled long-term memory, adaptive language and external retrieval remain outside this activation.

## Read-only resources and verification

At the review sample, `docker stats --no-stream` reported backend **42.01 MiB / 768 MiB**, frontend **11.82 MiB / 256 MiB**, gateway **14.05 MiB / 256 MiB**, PostgreSQL **36.62 MiB / 768 MiB**; all showed 0% CPU at that instant. Sum of these four container readings is about **104.5 MiB idle**. Configured memory limits total **2 GiB**; actual load is not inferred from the limits. Docker Engine reported 8.23 GB total VM memory and 12 CPUs. Windows reported **5.98 GiB free / 15.82 GiB total** at this sample. This is a general read-only resource measurement, **not a Qwen activation preflight**; it is slightly below the packet's 6 GiB free-RAM threshold. GPU/VRAM were not rechecked, and no Qwen call occurred. Docker Desktop/backend process working sets are separate host observations and cannot be simply added to `docker stats` as unique overhead.

No obvious idle-container memory issue justifies stopping protected services or changing DB tuning. Before GPU staging, measure under actual concurrent frontend/API/DB/model load, then set limits from peaks plus margin. Keep model concurrency 1 and existing resource gates.

Verification: backend `tsc --noEmit` PASS; frontend `tsc --noEmit` PASS; targeted `localDemoActivation.test.ts` plus `agentInactivityUx.test.ts` **5/5 PASS** without demo DB access. No historical offline benchmark was rerun, no authenticated Agent POST was attempted, and no SQL was applied. `git check-ignore -v` verified task artifacts are excluded; `git diff --check` and final STATUS are recorded at handover.

## Recommended next task

Perform a deliberate source-package review with explicit file allowlist, secret scan and image build-flag decision. In parallel, prepare a **newly authorized isolated Linux GPU staging identity/host** and native validation plan from [GPU checklist](HUGO_21_43_GPU_STAGING_READINESS_CHECKLIST.md). Keep Qwen/Worker and later advanced flags OFF until their actual runtime gates pass. Authenticated browser acceptance remains deferred under `BLOCKED_POLICY`; it cannot be replaced by offline tests.
