# TASK21.44 — GPU staging package for review

30/11/2026 ICT. **Static candidate, not deployable yet.** No staging host, database, role, network, volume or model was created. Local demo and protected databases remain separate and untouched.

## Exact target proposed for a later owner decision

| Item | Proposed identity / boundary |
| --- | --- |
| Docker project | `hugo_2144_gpu_stage` |
| Database | `hugo_2144_gpu_stage`, on a new `postgres_data` volume; never the original 5432, protected 15452, integration 15457 or local demo DB |
| Sentinel | `hugotravel-2144-gpu-stage-v1`, set only by an approved bootstrap operator on that new database |
| Roles | `stage_2144_migrator` (bootstrap only), `stage_2144_runtime` (application), `stage_2144_agent_state` (coordination), `stage_2144_review_worker` (optional dedicated Worker). Exact grants and revocations require a separate reviewed SQL design. |
| Networks | Project `edge`, internal `app`, internal `data`. Gateway is the sole host ingress, default loopback `127.0.0.1:18446`; PostgreSQL/Ollama/API/frontend have no host port. |
| Secrets | Separate API, DB and Worker env files, TLS mount and approved external model volume outside Git. No values are supplied in this package. |

The candidate is [compose.gpu-staging.candidate.yml](../deploy/compose.gpu-staging.candidate.yml). Static `docker compose config --no-interpolate --no-env-resolution --no-path-resolution --quiet` passed. With nonsecret placeholder image/env paths, resolved config contained six services (`backend`, `frontend`, `gateway`, `ollama`, `postgres`, optional `review_worker`), backend `network_mode: service:ollama`, gateway API upstream `ollama`, Hotel read `true`, Qwen/Worker `false`. The backend can reach `postgres` through Ollama's `data` network; gateway can reach API port 5000 through Ollama's `app` address. **Static validation does not prove Linux DNS, namespace restart behavior, TLS, database privileges or GPU access.**

## Release blockers before any `compose up`

1. Current source has **no `gpu-stage-2144` identity branch**. `deploymentIdentity.ts` recognizes isolated smoke and local demo; `migrate.ts` has hardcoded earlier staging/smoke/demo targets; `postgresStore.ts` production Hotel read requires sentinel `hugotravel-production-v1`; `postgresAgentLimits.ts` production coordination expects that production sentinel/role. Thus the proposed distinct sentinel/roles would fail closed. Implement and review an exact staging identity guard across migration, Hotel reader, Agent coordination, Worker and write gates, with negative tests, *before* provisioning or running this Compose. Do not alias the new target to a protected identity or relax production guards.
2. The dedicated staging roles, ledger bootstrap, sentinel, schema22 lock ownership and synthetic catalog need an approved, bounded migration/fixture packet. No migrator service is included in the static Compose because the present migration runner cannot safely apply to this target. Existing migrations 01–22 are unchanged (22/22 worktree Git blobs match `HEAD`); the local-demo SQL 23/24 cannot be renamed and applied as staging migrations.
3. The frontend image must be built with `--build-arg DEMO_HOTEL_UI=true` and inspected for `org.hugo.frontend.hotel_ui=true`. The backend candidate sets Hotel read ON and HotelStay write OFF. The existing source guard cannot actually read the proposed sentinel yet; until blocker 1 is fixed, the Hotel flag alignment is **configuration intent only**, not working staging behavior. Production defaults remain OFF.
4. Exact Linux/amd64 image digests, final image contents, full secret scan, target host, TLS, model volume and approvals are absent. Docker Linux Engine was initially stopped and later restarted to preserve the local demo; available host RAM was then about 1.04 GiB. No new images were built or scanned. Existing Trivy receipts apply to older digests only.

## Build context and image plan

Use `travelgo/` as the build context **only after** verifying its strict `.dockerignore`: it permits the application package files, `backend/src`, `frontend/src/public`, migrations and selected deploy files; it excludes task workspaces, private env, docs/evidence, tarballs and node_modules. The exact future Git delta is in [release allowlist](HUGO_21_44_RELEASE_FILE_ALLOWLIST.md), with 39 path hashes. Recheck context immediately before build; never point Docker at DACN root or `_task2142*` snapshots.

`deploy/Dockerfile` now removes compiled `dist/tests` and `dist/evaluation` from the API runtime image and adds the frontend Hotel UI label; source tests/evaluation stay in the Git review package. Backend/Frontend/Gateway images would use the existing reviewed base image digest defaults and explicit `--platform linux/amd64`. Build the frontend with `DEMO_HOTEL_UI=true`; gateway image is needed if the selected release config/source differs from its previous digest. Record index, manifest and config digests, architecture, labels, build args, sizes, OS/npm dependency versions and exact source fingerprint. No image digest exists for this candidate yet.

Local frontend production build with `VITE_HOTEL_DOMAIN_ENABLED=true` **passed**; generated Hotel Management chunk lacked the disabled-module branch text. This verifies build-time flag compilation only. Backend and frontend TypeScript checks and a new image build/scan remain separate checks in the release report.

## Qwen and Review Worker preparation

Qwen candidate: `qwen3:4b-instruct-2507-q4_K_M`, digest `0edcdef34593eac1aa2be9c7d06c432dcf81945adca5eca2f27662c18f168ba0`, context 16,384, concurrency 1, loopback provider in Ollama namespace. Default flags stay OFF. Before a short-lived ON trial, require host/GPU resource preflight (at least 6 GiB free host RAM plus VRAM margin), exact installed/resident digest, Docker GPU visibility, internal networking, 15-second provider timeout, shared lease/fencing, cancellation and model-OFF fallback evidence. The 5.98 GiB TASK21.43 RAM sample was not an activation preflight and does not satisfy this gate.

Staging equivalent of `20261129_23_model_trial_cap.sql` requires exact stage target/sentinel and `stage_2144_agent_state` EXECUTE only on an atomic claim function. Validate a persistent **24-call cumulative cap**, concurrent requests, replay, failure accounting and restart persistence with real PostgreSQL. Staging equivalent of `20261129_24_review_worker_role.sql` requires `stage_2144_review_worker`, sanitized review inputs only, scoped queue/insight grants and effective ACL denials on raw reviews/users/bookings and unrelated tables. Run a bounded published-review job, attribution/invalidation, retry, heartbeat/restart and cancellation before any Worker ON decision. Both original SQL files remain **local-demo-only and unapplied**; no new SQL is created here.

## Handover gate

Owner review is requested as **one package**: approve exact 39-file source delta and documentation after secret scanning; decide the staging identity/role/SQL design and target host separately; then allow an image-build/scan rerun when Docker Engine and resources are available. Do not commit/push/merge or provision staging from this document. Authenticated Agent acceptance remains `BLOCKED_POLICY`; advanced Decision/Planning/Cost and Qwen/Worker remain OFF. Local demo stays running when its Docker Engine is available.
