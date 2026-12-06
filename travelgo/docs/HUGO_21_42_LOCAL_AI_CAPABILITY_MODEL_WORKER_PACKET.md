# Combined local Qwen and Review Worker authorization packet — 29/11/2026 ICT

**Preparation only. Neither component is authorized or running.** This is one combined decision for the owner after resource and implementation gates pass. Existing local demo, database, accounts and website remain available.

## Exact target and scope

| Item | Required boundary |
|---|---|
| Docker project | `hugo_2142_local_demo_20261129` only, loopback gateway `demo.localhost:18445` |
| Database | `hugo_2142_local_demo`, sentinel `hugotravel-2142-local-demo-v1`, new dedicated least-privilege Worker role; no host PostgreSQL port |
| Qwen | Existing local `qwen3:4b-instruct-2507-q4_K_M`, digest `0edcdef34593eac1aa2be9c7d06c432dcf81945adca5eca2f27662c18f168ba0`; context 16384, concurrency 1; no download or remote provider |
| Trial | At most 24 owner-approved inference calls total, at most one model call per Agent turn, existing PostgreSQL shared request quota unchanged; 15-second provider timeout and 30-second lease deadline; cancellation and fencing must be proven |
| Worker | One local-only process, exact database/sentinel/role check; `review_insight_jobs`, `review_insights`, `review_processing_events`, `review_worker_state` only as needed; no `users` or raw `reviews` SELECT, no pruning, no external refresh |
| Resources | Fresh preflight at activation: at least 6 GiB free host RAM and sufficient free VRAM for model plus desktop load. Previous sample was 3.12 GiB RAM free and 6,058 MiB VRAM free, so gate currently fails. No stopping protected containers or owner apps to force it. |

## Required implementation and evidence before activation

1. `localDemoIdentity.ts` currently **rejects** all model flags, and `reviewWorker.ts` supports only production or old test identity. Implement exact local-demo branches with negative tests for wrong project, database, sentinel, role, elevated role, missing or excessive privileges, and expired/missing activation manifest. Keep production and smoke branches unchanged.
2. Set only `AGENT_CORE_LLM_ENABLED`, `LLM_LIVE_ENABLED`, `LLM_USAGE_APPROVED`, `LLM_PROVIDER=ollama`, `OLLAMA_LOCAL_ONLY_CONFIRMED`, exact `OLLAMA_MODEL` and `OLLAMA_MODEL_DIGEST`, and if separately tested `AI_NATIVE_CONSULTATION_MODEL_ENABLED`, in the private demo profile. Keep `persisted:false`, bounded fact IDs, validated schema, one Agent backend and PostgreSQL quota. Never accept model-generated price, inventory or write commands.
3. Add a persistent total-call cap of **24** with a fail-closed counter in the demo DB; a process env counter is insufficient across restarts. Prove no second call after timeout/retry, caller cancellation, global lease contention and result fencing. Record latency, memory and fallback without raw customer chat.
4. Create the Worker role in the demo database only with exact table/function grants, revoke default PUBLIC privileges as needed, inspect actual role privileges, then run one bounded synthetic review job. Prove failure on protected databases and that Review AI updates only approved published synthetic evidence. Worker OFF if memory gate fails.
5. Run model OFF and ON on the same fixed multi-turn set, compare context retention, unnecessary clarification, grounded facts, response usefulness and task completion, including Partner price freshness. Roll back only these demo flags/processes if ON degrades or resources fall below threshold.

**Stop/fallback:** Disable demo model flags and local Worker, recreate only affected demo services, verify Agent Core model-OFF still answers and website remains online. Do not delete database/volumes. Production Worker remains OFF. No VPS/public deployment.

Approval must cover the exact local-demo guard implementation, dedicated Worker role/grants, persistent 24-call cap, resource-gated trial and demo-only activation together. No approval is implied by this prepared packet.
