# TASK21.42-LOCAL-AI-INTEGRATION-CLOSURE — 29/11/2026 ICT

**Local demo:** https://demo.localhost:18445/; Agent https://demo.localhost:18445/assistant. Website remains running. Agent Core ON, Qwen OFF, Review Worker OFF, advanced conversation/decision/planning/cost flags OFF in the actual demo profile. This is **not** full AI or GPU acceptance. No commit/push/merge, VPS, public deployment, database reset, volume deletion or protected-database write.

## Integration fixes

The only authoritative travel slots are `s.proof` (verified values, optional values and SET states), with `s.natural` holding pending questions and `s.consultant.dialogue` holding bounded conversational references/preferences. The optional semantic projection was replacing the parser's entire current-turn canonical patch. That dropped an explicit child count when conversation and decision modules were ON. It now merges only independent parser-proven dates, transport, adults and children into the semantic patch; semantic price correction still keeps listing money separate from trip budget. `conversationV62` 20/20 and `planningV56` 23/23 pass after this change. Session owner/revision, 15-minute inactivity and `persisted:false` were not changed.

The two old Planner failures came from a synthetic test request saying `2 người` and then expecting save-preview authority. Current safety policy correctly treats that as total party and asks for adults/children. The fixture now says `2 người lớn`; saved preview, immutable scenario, additional-day digest/freshness and confirmation checks pass. No production Planner behavior was loosened.

The prior restaurant holdout fixture used names beginning `DEMO`, which `catalogVisible` intentionally rejects outside its old staging profile. That historical **12/16 baseline and 11/16 advanced** remains unchanged. A separate eligible synthetic fixture verifies hotel → restaurant → attraction completion without bypassing publication rules. Ordinal referent checks compare against the **actual displayed ranking order**, then re-read by exact listing ID. With that valid ground truth, the new independent offline holdout (`backend/src/evaluation/localAiIntegrationHoldout.ts`) scores **13/13 across 6 scenarios / 12 turns** for baseline, conversation only, decision only, planning only, cost only and conversation+decision. This small offline set does not establish all natural-language quality or actual website Agent POST behavior. It does verify second-result hotel/review references, retained adults+children+budget, restaurant and attraction routing, and no invented model response in these cases.

## Source gates prepared under the conditional packet

`localDemoModelActivation.ts` now requires an exact local-demo mode/project/database/app role, PostgreSQL shared state, all provider approval flags, exact Qwen name and digest, Docker host-gateway endpoint, and a separate manifest with exact identity, maximum 24 calls and at most two hours' remaining validity. Missing or mismatched fields fail closed. `localOllamaUrl` permits `host.docker.internal` **only** through this local-demo activation path; existing non-demo endpoints remain loopback-only. The provider keeps 16384 context, one call per turn, 15-second timeout, typed schemas, bounded fact IDs and no tool/write authority.

`PostgresAgentLimits` reserves one trial call after obtaining the existing global provider lease and before inference. The proposed versioned demo-only SQL extension `database/local_demo_extensions/20261129_23_model_trial_cap.sql` implements an atomic, persistent 24-call counter and unique claim token. A rejected or canceled reservation can consume a call but cannot exceed 24 actual attempts. The SQL is **prepared, not applied**; concurrency, restart and retry have only a fake-query offline test, not actual PostgreSQL proof. Migration 01–22 remain unchanged.

`localDemoWorkerActivation.ts` and `reviewWorker.ts` add a separate exact demo Worker manifest/role/scope/expiry and fail-closed ACL check. The proposed `database/local_demo_extensions/20261129_24_review_worker_role.sql` grants sanitized review views, jobs, insights, events, state and the queue function to `local_demo_review_worker`, with no direct users/reviews/bookings read and no pruning. The role script is **prepared, not applied**; effective ACL, one bounded job, heartbeat, retry, room attribution and invalidation have **not** been verified on the demo database. Production Worker remains OFF. Offline activation/ACL tests 4/4 pass; agent PostgreSQL coordination 11/11 and existing Review Worker B suite pass.

## Resource and activation verdict

Fresh preflight before possible activation: Windows free RAM **2.17 GiB / 15.82 GiB**, GPU free VRAM **6,066 MiB / 8,188 MiB**, GPU utilization **62%**. Required free RAM is **6 GiB**. Verdict: **BLOCKED_RESOURCE**. Qwen actual calls **0**; Worker actual jobs **0**. The model/Worker manifests were not created, SQL extensions and role were not applied, and private demo flags remain OFF. No memory guard was lowered and no owner/protected process was stopped. A later activation also needs actual DB ACL/counter checks and Docker-to-host network evidence before any inference.

## Flag and test matrix

| Mode | New offline holdout | Other targeted evidence | Demo state |
|---|---:|---|---|
| Baseline model OFF | 13/13 | H09/H12/H13/H15 4/4 | ON |
| Conversation only | 13/13 | V54 10/10, V62 20/20 | OFF pending runtime acceptance |
| Decision only | 13/13 | V55 17/17 | OFF pending runtime acceptance |
| Planning only | 13/13 | V56 23/23 | OFF pending runtime acceptance |
| Cost only | 13/13 | V61B targeted offline suite PASS | OFF pending runtime acceptance |
| Conversation + decision | 13/13 | Child-count regression fixed | OFF pending runtime acceptance |
| Qwen ON / Review Worker ON | NOT RUN | Resource and actual DB gates fail/not applied | OFF |

Backend TypeScript build, Docker API build, local guard tests, existing provider contract and PostgreSQL coordination tests pass. Only the demo API image/backend was recreated. Frontend, gateway and demo Postgres/volumes were not recreated by this task. `STATUS_HUGO_LOCAL.ps1` reports all four services online and Postgres healthy; `/assistant` returns HTTPS 200 with SSL verification result 0.

## Website synchronization and owner checks

Anonymous live `/api/places?limit=100` returned **6 hotels, 2 restaurants and 3 attractions**. The authoritative native Hotel read/quote contract is unchanged. This task did **not** exercise Partner price/stock/promotion writes or Customer review moderation, nor re-check AI after those writes. Authenticated Agent HTTP remains **NOT RUN/BLOCKED_POLICY**: the previous private-request command was rejected by automatic command approval review, and this task did not try another route around it. Browser desktop/mobile acceptance remains for the owner.

Use the existing synthetic accounts in `_task2142_local_demo_20261129/private/ACCOUNTS_README.md`. At `/assistant`, try: `Tìm chỗ ở Đà Lạt` → `Cái thứ hai có hồ bơi chứ?`; new chat `Kiếm khách sạn Đà Lạt` → `Nhận xét khách sạn thứ hai ra sao?`; new chat `Đi Đà Lạt từ Sài Gòn, 2 người lớn và 1 bé` → `Ngân sách cả nhóm 5 triệu`; new chat `Tìm khách sạn Đà Lạt` → `Giờ tìm nhà hàng ở cùng thành phố` → `Tìm điểm tham quan ở đó luôn`; and `Lập lịch trình từ Hà Nội đến Đà Lạt, đi 10/12/2026 đến 12/12/2026 bằng xe máy, 2 người lớn, ngân sách cả nhóm 7 triệu` → `Lưu lịch trình` (preview only; confirm separately if desired). Compare hotel/room prices with `/hotels`; use Partner controls manually if you want to check freshness. Do not expect Qwen prose or automatic review insights while those components are OFF.

From DACN root: `.\STATUS_HUGO_LOCAL.ps1`, `.\START_HUGO_LOCAL.ps1`, `.\STOP_HUGO_LOCAL.ps1`. The website remains running for manual inspection. No VPS transition until owner accepts local demo.
