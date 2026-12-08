# TASK21.43 — Linux GPU staging readiness checklist

30/11/2026 ICT. **Planning only.** No host is approved/provisioned, no VPS/domain purchased, no public deployment, no Qwen inference or Worker activation. The current local demo and protected databases are outside this checklist's target.

| Gate | Exact check on a future approved staging host | Evidence now |
| --- | --- | --- |
| Identity and platform | Owner-approved host/project, Linux distribution/kernel and `linux/amd64` CPU architecture; dedicated synthetic DB name/sentinel/roles/ports/volumes/networks. Pin source commit/tree, migration 01–22 checksums and image manifest. | No host provided; current `main` is `7312c5f376e30e59cb1dad8274606a3fb9edb39f` with unmerged local delta. |
| CPU/RAM/disk | Measure idle and loaded CPU, host free RAM, swap, disk and I/O. Require at least **6 GiB free host RAM** before Qwen trial, plus realistic margin for API, DB and model. Do not stop protected or owner processes to manufacture headroom. | Local general sample 5.98 GiB free, not a GPU preflight; staging NOT RUN. |
| GPU/driver | Verify NVIDIA driver, GPU model/VRAM, free VRAM and utilization; NVIDIA Container Toolkit and Docker GPU device reservation. Check visible GPU inside Ollama container and actual offload during inference. | Historical local RTX 4060 8 GB evidence only; staging NOT RUN. |
| Docker/images | Docker Engine/Compose, digest-pinned reviewed API/frontend/gateway/PostGIS/Ollama images on target architecture; scan images and npm dependencies again at exact digests. Choose `docker-compose.production.example.yml` as a candidate to reconcile; `docker-compose.qwen-gpu.example.yml` is a proposal, not a ready release file. | Local A1 image scans and Compose evidence are revision/host scoped; current source delta has no new release images. |
| Private topology | Gateway alone binds approved ingress; backend/frontend/PostgreSQL/Ollama/Worker remain on internal networks. In the production candidate backend shares Ollama's network namespace and talks to `127.0.0.1:11434`; gateway API upstream is `ollama:5000`. Verify no DB/Ollama public port, host firewall and private operator path. | Configuration reviewed; target network and ingress NOT RUN. |
| Database | Fresh approved PostgreSQL/PostGIS DB and volume; exact sentinel, ledger 22/22 and role ACL before any migration or fixture. Migrator, app, Agent coordination and Worker roles are separate. No protected DB reuse. | Local demo ledger and protected DB evidence are not staging proof. |
| Frontend/Hotel | Build SPA with intentional `DEMO_HOTEL_UI`/`VITE_HOTEL_DOMAIN_ENABLED` value coordinated with backend Hotel read flag; verify actual generated image/routes. Synthetic catalog must remain isolated; production publication rights separate. | Build flag defaults false; cross-image alignment pending. |
| Model identity and endpoint | Existing Qwen tag `qwen3:4b-instruct-2507-q4_K_M`, digest `0edcdef34593eac1aa2be9c7d06c432dcf81945adca5eca2f27662c18f168ba0`, context 16384, concurrency 1. Verify installed and resident identity via `/api/tags` and `/api/ps`, then actual GPU offload. No download in this task. | Source guard present; no staging call. |
| Secrets/TLS | Separate private env files for API, DB and Worker; no JWT/key/password in Git, logs or reports. Review file ACL/mounts and rotation. Public HTTPS requires owned DNS, valid chain, renewal and rollback; local development CA is not a public certificate. | Candidate config only; public DNS/TLS NOT RUN. |
| Backup/restore | Defined persistent DB, media and model volumes; encrypted backup destination/recipient, backup age, recovery operator, restore rehearsal and measured RPO/RTO on exact staging revision. | Prior synthetic restore evidence only. |
| Monitoring/rollback | API/DB/Ollama health, GPU/VRAM/RAM/CPU/disk, Agent latency/timeouts/quota, Worker heartbeat/backlog, TLS expiry and backup age; private logs with secrets/chat redacted. Capture pre/post health and return to model OFF/Worker OFF without dropping DB or volumes. | Runbook outline exists; staging checks NOT RUN. |

## Qwen native acceptance, after separate resource and target approval

1. Confirm exact model digest, 16384 context, one concurrent request, host RAM and VRAM headroom. Record cold/warm and end-to-end p50/p95 with sample counts, GPU offload and peak resources. Keep fallback model OFF path measurable.
2. On the **new approved staging DB**, inspect effective `agent_state_runtime` ACL and identity. The local-only SQL `20261129_23_model_trial_cap.sql` is **not** part of migrations 01–22 and must not be blindly applied to staging. If an analogous staging counter is authorized, validate real PostgreSQL admission: cumulative 24-call cap, concurrent claims, replay behavior, restart persistence, cap after failure, cancellation and provider-slot fencing. Fake-query unit tests are insufficient.
3. Measure timeout propagation and verify that a provider operation ignoring abort still occupies its lease until it settles; verify no stale response escapes. Count all real calls, including warm-up. Do not reset counter or change principal to extend the trial.
4. Compare model OFF and ON on the same sealed Vietnamese scenarios, grounding to authoritative hotel/room/review/Planner facts. No invented price, stock, promotion or Booking authority. Browser/authenticated acceptance remains a separate gate.

## Review Worker native acceptance, after separate role and target approval

1. `20261129_24_review_worker_role.sql` is local-demo-only and **unapplied**. A staging equivalent needs exact DB/sentinel/role preflight, dedicated credential, restricted schema/table/function grants, `NOINHERIT`, no raw `users`/`reviews`/`bookings` read, no outbox DELETE and no unrelated public-table access. Verify **effective PostgreSQL ACL**, not only role DDL text.
2. Run a bounded synthetic published-review job through the real Worker: sanitized input, correct target/revision and published attribution, insight write, invalidation after review change, retry, lease/heartbeat, restart recovery and graceful cancellation. Reject cross-scope rows and confirm no external knowledge refresh.
3. Keep production Worker OFF until staged evidence, monitoring, cleanup and rollback have passed. No Worker job or SQL extension was run in TASK21.43.

## Exit condition

No `LIVE READY` claim follows from this checklist. A future approved host, reconciled current-source package, exact image digests, PostgreSQL native results, Qwen GPU results, Worker results, HTTPS/backup/monitoring and authenticated browser acceptance are all still required. Do not begin VPS work until the owner separately approves local acceptance and staging scope.

Host setup references: [NVIDIA Container Toolkit install/configuration](https://docs.nvidia.com/datacenter/cloud-native/container-toolkit/install-guide.html) and [Docker Compose GPU reservation requirements](https://docs.docker.com/compose/how-tos/gpu-support/). Select versions compatible with the eventual approved Linux host; no installation was performed here.
