# TASK21.42-A — GPU VPS staging preparation · 29/11/2026 ICT

**A1 PARTIAL — source and host preparation complete; merged-source image build, Trivy scan and post-merge HTTP smoke remain open. A2 BLOCKED_HOST_NOT_PROVIDED. No GPU staging deployment or Qwen inference occurred.** This is a local preparation record, not a release or LIVE READY verdict.

## Verified source and protected boundaries

| Check | Result |
|---|---|
| Repository / branch | `C:\Users\Danh\Downloads\HCH\DACN`, `main`; local and `origin/main` both `5fb820d3d762d0e661eb9ad82dfe1824c32b9dc3` |
| Approved tree | `git cat-file -p HEAD` reports `ab57c6e8d889c40b2503abed4f1a1b1f57cb5de0` |
| SQL migration files | 22/22 working-file Git blobs equal `HEAD` blobs; raw SHA-256 values were measured for all 22. Migration 22 is `915f18550888e8ea2e43bf6875318114027dc84437f5e70df58095cf87070d7f`. This is source verification, not a query of a live migration ledger. |
| Lockfiles | backend `3db95e6c8c782618498a8421a9ea9e614d6e3182e2b0bd17e58c14bf36366a1b`; frontend `67e473ea0c929ca7d914afc25b4e6329e41c54448db990889d7bd208c6faaa44` (working-file SHA-256) |
| Local state | Existing uncommitted documentation and private `.env` left in place; `DACN_WEB_REVIEW` remains a separate worktree. No protected DB connection, migration, container, volume or secret copy was made. |

The encrypted private checkpoints and inventory were authenticated in TASK21.41-MERGE-FINAL. Their ciphertext was not reopened in this run; the approved Git commit is the source for A1 builds. The sealed scenario was checked directly in the preserved worktree.

Earlier reports and the RELEASE-CLOSURE candidate pins describe historical artifacts. They do **not** identify images built from this merge commit. Docker Desktop's Linux API pipe was unavailable; starting it could restart protected existing containers, so no daemon start was attempted. `trivy` is not installed locally. The only WSL distribution reported was `docker-desktop`. Ports 5432, 15452 and 15457 had no observed listening TCP socket at this preflight; that does not establish database contents or container state.

[Pending release image manifest](evidence/task2142a-20261129/release-image-manifest.pending.json) and [deployment package recipe](evidence/task2142a-20261129/deployment-package.md) bind the next build to this exact commit. The GPU Compose example passed a no-interpolation, no-secret `docker compose config --quiet` parse locally; no container was started.

## Four-image release package and promotion gate

Source: export exact `HEAD` into a fresh directory, verify tree and all 22 raw SQL hashes against this checkout, and build `linux/amd64` from `travelgo/deploy/Dockerfile`. Do not include the untracked reports, local `.env`, node modules or private checkpoint. Build targets are `api`, `frontend`, `gateway`, and **`postgis-distribution`**. The intermediate `postgis` target is not a release image. Base references in the Dockerfile are pinned to Node 22 Alpine `sha256:1314fb30ec37592d5845e5a160d522c0e680972aa534549940b8d73bde88481a`, nginx mainline Alpine `sha256:7fc0fb4af7bf006aeb31aea88069976060f8f0a0a86b667126742cc17f4e31ae`, and PostGIS 15/3.7 Alpine `sha256:7f7b453e0bde9dd7aa874585e5cea15704ed6e4d9fd9a1f48976267be99710a5`. Resolve and record their actual amd64 manifests at build time.

| Target | New OCI digest | Scan | Runtime identity to verify |
|---|---|---|---|
| API | NOT BUILT | NOT SCANNED | `node` UID, architecture, RootFS, migration contents |
| Frontend | NOT BUILT | NOT SCANNED | nginx user/process, static assets, architecture |
| Gateway | NOT BUILT | NOT SCANNED | nginx user/process, config, architecture |
| PostgreSQL/PostGIS distribution | NOT BUILT | NOT SCANNED | postgres UID/GID, `su-exec` entrypoint, PG 15.20/PostGIS 3.7.0, RootFS |

At a safe build host, save the source export SHA-256, Dockerfile and lockfile hashes, exact base manifest digests, Buildx version, command and build logs; build each target with provenance and SBOM enabled. Inspect each final OCI digest, config, architecture, user, RootFS diff IDs, size, labels and startup. Record `docker image inspect` plus Buildx metadata. Trivy must scan **each new final digest** across all severities, record scanner version, vulnerability DB timestamp, critical/high/moderate, fixability and runtime relevance. Then scan the immutable registry digest again before promotion. Do not reuse the old four RELEASE-CLOSURE digests as new pins and do not push to a public registry. A release image manifest can be filled only after these checks; unresolved critical/high findings need owner disposition.

## Production dependency audit · this run

`npm audit --omit=dev --json` against the existing merged backend/frontend lockfiles completed. Backend: 0 critical, 0 high, **2 moderate** (`uuid` advisory GHSA-w5hq-g745-h8pq, propagated through `sequelize`). Frontend: 0 critical, 0 high, **2 moderate** (`react-router` advisories GHSA-wrjc-x8rr-h8h6 and GHSA-337j-9hxr-rhxg, propagated through `react-router-dom`). npm reports major-version fix suggestions; no dependency or lockfile change was made without compatibility evidence. These package audit results do not substitute for image scanning. The SSR hydration advisory needs runtime relevance review; the open-redirect path needs frontend usage review. Preserve both findings until reviewed.

## Post-merge HTTP smoke approval packet

Status **NOT RUN**. Proposed new synthetic environment, requiring a new exact scope before any writable creation:

| Item | Proposed value / bound |
|---|---|
| Compose project | `hugo_2142a_smoke_20261129` |
| Database / sentinel | `hugo_2142a_smoke`, `hugotravel-2142a-smoke-v1`; create fresh DB/volume only |
| Container names | Compose-generated with this project prefix; capture exact IDs before running |
| Volumes / networks | project-prefixed `postgres_data`, `media`; `edge`, `app`, `data`; no external model volume for model-OFF smoke |
| Host binds | gateway only `127.0.0.1:18084` and `127.0.0.1:18444`; DB/Ollama never published |
| Roles | fresh bootstrap/migrator, `hotel_runtime`, `agent_state_runtime`; least privilege, no production credentials |
| Fixtures / operations | minimal synthetic login, health, SPA route, hotel read/quote, Agent model-OFF and replay; schema 01–22 with pilot disabled. No production customer data, booking write, Worker or Qwen. |
| Timebox / cleanup | proposed 90 minutes; stop and remove only exact project containers/networks/volumes after evidence capture, preserving source, scan receipts and redacted logs |
| Retained artifacts | identity manifest, migration checksums, HTTP results, redacted health/logs, cleanup proof; no test credentials or raw chat |

Before start: owner approval must name the exact host, project, writable DB/volume scope, fixture row allowance, operator and cleanup. Verify no collision with original 5432, protected 15452 or isolated 15457. This packet does not reuse an expired 21.41 window. HTTP results will not replace B04/B05 browser acceptance.

## GPU VPS selection and A2 approval packet

Candidate for measurement: Linux amd64, 8 vCPU, preferably 32 GiB RAM (minimum candidate 24 GiB), dedicated 12–16 GiB VRAM, 150–200 GiB persistent SSD/NVMe, NVIDIA driver/container toolkit, Docker Compose, private SSH/VPN and independent backup storage. This is a benchmark starting point, not confirmed production sizing. The owner should provide the intended provider/host ID, region, GPU model and whether dedicated or shared, measured free VRAM, host RAM, disk persistence and IOPS, driver/toolkit versions, network/egress terms, snapshot/backup options, total hourly/monthly GPU plus storage/egress cost, and who controls SSH, firewall and secrets. No host, domain or account was purchased or selected here.

A2 authorization must identify the host, private access path, approved image registry and four **new scanned digests**, synthetic staging DB/volume and migration scope, role/secret injection method, loopback/private gateway access, model volume, backup target, 24-call inference cap, timebox and cleanup/retention. Stage one Agent backend with PostgreSQL shared quota, `persisted:false`, Worker OFF, external knowledge refresh OFF and HotelStay production write OFF. Keep PostgreSQL and Ollama private. Check host identity, OS/amd64, GPU/VRAM, RAM, driver, NVIDIA Container Toolkit, Docker GPU visibility, disk, firewall, SSH and backup before deployment. Run health/auth/API/frontend/native Hotel parity before enabling the model.

The existing approved model is `qwen3:4b-instruct-2507-q4_K_M`, digest `0edcdef34593eac1aa2be9c7d06c432dcf81945adca5eca2f27662c18f168ba0`, context 16,384 and initial concurrency 1. Reuse `coreProvider.ts`, `verifyOllamaReady.ts` and current resource gates. The sealed scenarios file remains in `DACN_WEB_REVIEW/travelgo/docs/evidence/ai-qwen-d-20261127/scenarios.json` and was verified at SHA-256 `f9e123527fddda7776ec786cc0119643b2daef7ca019c89e42cb87b749d05340`; do not modify it. If the exact model is absent on the host, arrange a separate approved model provisioning scope, storage estimate and checksum check. No model was downloaded in A1.

## A2 acceptance and monitoring plan

After the host and model scope is approved, use at most 24 actual calls including warm-up and targeted checks; keep one cumulative counter. Compare model OFF and ON on the same sealed Vietnamese questions: intent/constraints, context continuity, clarification, grounded fact IDs, hotel/room and review comparison, whole-trip budget, missing-data refusal, invalid output rejection, timeout/fallback and cancellation. Price, stock, promotion, address and booking state must come from authoritative services. Measure cold load, warm latency, prompt evaluation, generation, tokens/s, Agent end-to-end p50/p95 with sample count, RAM/VRAM before/peak/after and actual GPU offload. Verify cancellation stops GPU work and the global lease prevents overlap after expiry. Keep production Qwen OFF until a verdict; concurrency 2 requires separate headroom evidence and approval.

Prepare private health/metrics and alerts for API, PostgreSQL, Ollama, GPU/VRAM, RAM/CPU, disk, Agent latency, timeout/fallback, quota/lease, Worker heartbeat and backlog, backup age and TLS expiry. Logs should omit raw customer messages, tokens and secrets. Browser B04/B05 remain BLOCKED_POLICY; manual acceptance on approved staging still needs login/refresh/logout, quote/review, invalidation, Planner, consent/reset, partner/admin and authorized HotelStay confirm/cancel. Production catalog/media rights and representative backup/recovery remain separate release gates.

## Handoff verdict

- **A1 source/packet preparation:** complete locally. **A1 image build/scan/promotion:** blocked by stopped Docker daemon and missing Trivy; four new digests, sizes, RootFS and vulnerability verdicts are unknown. **Post-merge HTTP smoke:** NOT RUN pending exact synthetic scope.
- **A2:** `BLOCKED_HOST_NOT_PROVIDED`; no approved GPU host, deployment, model load or inference. P01 blocked, P02 partial, P12 partial; P17 source consolidation remains PASS as reported by TASK21.41-MERGE-FINAL. Historical image and Linux results retain their original scope. No claim of LIVE READY.

## A1 final continuation · 29/11/2026 ICT

Owner authorized Docker and official Trivy. Four images from the approved merge commit were built with provenance/SBOM and scanned: **0 critical/high across all four**, API 1 moderate. The earlier NOT BUILT rows above are the preauthorization snapshot; use [TASK21.42-A1-FINAL](HUGO_21_42_A1_FINAL_REPORT.md) and its [new image manifest](evidence/task2142a-20261129/release-image-manifest.a1.json) for current image identities. Docker auto-started protected 5432 and 15452 containers; they were not changed. HTTP smoke remains NOT RUN because the approved new DB/sentinel conflicts with hardcoded migration, Hotel and Agent coordination guards in exact merged source. No smoke resources were created. A2 remains `BLOCKED_HOST_NOT_PROVIDED`.
