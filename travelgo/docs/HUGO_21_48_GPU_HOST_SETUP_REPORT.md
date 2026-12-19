# TASK21.48 — GPU host setup and staging target

01/12/2026 ICT. **Phase A–E selection readiness: PASS. Host provisioning: BLOCKED_OWNER_DECISION. GPU passthrough and native staging runtime: NOT RUN. TASK21.48 is not a full runtime PASS.** This is a read-only source/config review and an execution plan. No provider account, purchase, host connection, image transfer, model download, database operation or deployment was performed.

## Baseline and evidence boundary

Clean release checkout `C:\Users\Danh\Downloads\HCH\DACN_RELEASE_2147` still has HEAD `6b65a7d2d56158ba6c6cf6b31cb9d10932fca0c4`, tree `ed5c14de29d019b8c34f93e36106c66a9ed7488f`, and empty `git status --short`. TASK21.47-B accepted three local `linux/amd64` images after refreshed Trivy DB scanning: zero secrets, zero HIGH/CRITICAL, and one API MEDIUM advisory, `CVE-2026-41907` in transitive `uuid 8.3.2`, with call-path reachability unknown. The images were **not published**. The 22 migration files are in the accepted release; no staging migration was applied here. Source/config evidence below is from the clean release checkout, not a running staging host. The current local demo and protected databases were left untouched.

Final read-only preservation check: all seven existing demo/protected containers were running; demo and the two protected PostgreSQL containers reported healthy. HTTPS returned **200** when `demo.localhost:18445` was explicitly resolved to `127.0.0.1` using curl with certificate verification retained. Ordinary Windows hostname resolution for `demo.localhost` failed in this shell, so that check does not establish normal browser name resolution. No hosts/DNS, certificate, container or database configuration was changed.

## Phase A — exact Qwen contract

| Item | Source/config evidence and status |
| --- | --- |
| Model identity | **Pinned in source:** `qwen3:4b-instruct-2507-q4_K_M`, Ollama model manifest digest `0edcdef34593eac1aa2be9c7d06c432dcf81945adca5eca2f27662c18f168ba0`. This is the chosen candidate; no alternate model shortlist is needed. [Ollama registry](https://registry.ollama.com/library/qwen3/tags) lists the same tag/digest prefix and 2.5 GB size. |
| Family, parameters, quantization, format, license | Qwen3 4B Instruct 2507, about **4.02B parameters**, `Q4_K_M` quantization, Ollama's GGUF/GGML model distribution, Apache-2.0 according to the [model page](https://registry.ollama.com/library/qwen3:4b-instruct-2507-q4_K_M) and [Qwen model card](https://huggingface.co/Qwen/Qwen3-4B-Instruct-2507). The precise bytes of the pinned local weights blob were not inspected in this task. |
| Engine/source | **Implemented:** local Ollama HTTP `/api/chat` via `CoreOllamaProvider`; exact model and digest checked using Ollama `/api/tags` and `/api/ps`. Download source for a later approved model trial is the exact official Ollama tag; no weights were downloaded here. |
| Context and output | Source request uses `num_ctx=16384`, `temperature=0`, `num_predict=2048`; native consultation output is limited to 256. The Ollama registry advertises a larger native context, but **16,384** is the application's configured limit. `serializeCoreRequest` checks **12,288 bytes** of serialized input/body, not a measured tokenizer token count; `LIVE_LIMITS` declares 12,288 input / 2,048 output tokens. Do not equate those two limits. |
| Concurrency and GPU | Candidate Compose sets Ollama parallelism and loaded models to **1**. Base Compose has no GPU reservation or weights mount. A separate, unapplied model-trial override requests one NVIDIA GPU and mounts an approved external Ollama model volume read-only. No mandatory GPU offload fraction, CPU fallback performance or actual VRAM/RAM usage has been measured. |
| Weight/cache capacity | Official tag size is about **2.5 GB** plus Ollama metadata/cache and runtime overhead. As a rough, unbenchmarked illustration, FP16 KV cache for 16K at the published Qwen3 4B architecture can be on the order of **2.25 GiB** before compute buffers; actual Ollama allocation and offload must be observed with `nvidia-smi` and Ollama metrics on the selected host. This is not a minimum-VRAM proof. |
| 24-call trial cap | **Prepared SQL, not applied:** `database/gpu_stage_2144/03_model_trial_cap.sql` defines persistent `claim_stage_model_trial` capped at 24, with replay claims and lease checks. `postgresAgentLimits.ts` currently calls only `claim_local_model_trial` for local demo; the staging SQL function is **not wired** into provider-call admission. Native counter/ACL/restart tests remain NOT RUN. |
| Provider wiring | **Runtime blocker:** `configuredCoreProvider` returns `UnconfiguredLlmProvider` for `gpu-stage-2144` unconditionally. Staging flags are OFF and identity guards reject unauthorized model flags. A separately approved, bounded source/config change must connect the stage provider and persistent cap before Qwen trial; GPU purchase alone cannot enable it. |
| Timeout, retry, fallback, health | Core provider has a 15-second abort deadline and a 2-second Ollama readiness deadline; checks version, installed tag/digest, resident model, 16K context and expiration. It validates structured response and fails closed on timeout/unavailable/invalid output. The direct provider code makes one inference fetch; there is no proven transparent retry or seamless model fallback. Ollama container `ollama list` health does **not** prove model residency or inference quality. |

Vietnamese conversation and reasoning quality on GPU staging remain **unverified**. Offline Agent/Core results are not Qwen inference acceptance.

## Phase B — staging topology and resources

Source: `deploy/compose.gpu-staging.candidate.yml` plus optional `deploy/compose.gpu-staging.model-trial.override.yml`. Memory figures are configured **limits**, not measured consumption. There are no per-service CPU limits; CPU shares below are rough planning allowances, not Compose reservations.

| Service | CPU planning allowance | Compose RAM limit | Network/volume/health and current gate |
| --- | ---: | ---: | --- |
| Gateway | ~0.5–1 vCPU | 256 MiB | Edge + internal app; loopback HTTPS bind `127.0.0.1:18446:443`; private TLS directory; `unless-stopped`. Depends on healthy API/frontend; no own healthcheck. |
| Frontend | ~0.5–1 vCPU | 256 MiB | Internal app; HTTP healthcheck; `unless-stopped`. Accepted image has Hotel UI and staging read-only labels true. |
| API/backend | ~1–2 vCPU | 1,536 MiB | Shares Ollama network namespace; media volume and private identity bind; HTTP healthcheck; `unless-stopped`. Model and business-write flags OFF. |
| PostgreSQL/PostGIS | ~2–3 vCPU | 4 GiB | Internal data network only, `postgres_data` persistent volume, readiness check, `unless-stopped`. PostGIS base image digest still must be reviewed; staging DB/ACL not created. |
| Ollama | ~2–4 vCPU during inference | 10 GiB | Internal app + data; `ollama list` healthcheck; `unless-stopped`. Base runtime service is configured, but Qwen model use is OFF; optional GPU/model-volume override remains unapplied. |
| Review Worker | ~0.5–1 vCPU | 768 MiB | `review-worker` profile, data network only, `restart: no`, flags OFF; later separate native acceptance. |

Base memory-limit sum is **16 GiB**; including optional worker **16.75 GiB**. Approximate CPU allowances overlap in time and do not establish an 8-vCPU guarantee. Persistent storage must hold PostgreSQL and media volumes, an approved model volume, images and logs; off-host backup storage and restore testing are absent from Compose. PostGIS and Ollama image identities are additional dependencies that did **not** receive the three-image TASK21.47-B acceptance. Networks `app` and `data` are internal; only gateway binds a host port, and that bind defaults to loopback. A private VPN/tunnel or another approved ingress path, firewall and hostname-valid TLS are required before remote access. Do not reuse local-demo CA or secrets. Linux `amd64`, compatible NVIDIA driver, NVIDIA Container Toolkit, Docker Engine/Compose and real GPU passthrough must be verified. [Docker GPU Compose](https://docs.docker.com/compose/how-tos/gpu-support/) and [NVIDIA toolkit guide](https://docs.nvidia.com/datacenter/cloud-native/container-toolkit/latest/install-guide.html) document these requirements.

## Phase C — host choice

The [expanded decision sheet](HUGO_21_47_GPU_HOST_DECISION.md) compares **A: T4 16 GB / 8 vCPU / 24 GiB / 150 GB** for a limited trial; **B: L4 24 GB / 8 vCPU / 32 GiB / 200 GB** as the recommended balanced shortlist; and **C: L40S 48 GB / 16 vCPU / 64 GiB / 300 GB** as a production-oriented reference only. Each uses one configured model call at a time, not a verified throughput guarantee. NVIDIA's published memory specifications support only the GPU capacities: [T4](https://www.nvidia.com/content/dam/en-zz/Solutions/Data-Center/tesla-t4/t4-tensor-core-datasheet-951643.pdf), [L4](https://www.nvidia.com/en-us/data-center/l4/), [L40S](https://www.nvidia.com/en-us/data-center/l40s/). Actual provider price **TBD**. Calculate compute hours plus persistent disk, backups/snapshots, egress and tax; verify restart, stop billing, backups, private ingress and GPU runtime with the named provider before selecting a plan. No claim of production sizing is made.

## Phase D — release image transfer, after host approval

Reuse the three TASK21.47-B images where possible. Their local OCI index SHA-256 identities are API `55f2a0a7481e29f581788f57bf1d797adcd9cc4eb5ed50adb021d805e8de8e91`, frontend `47ce734a36a01f782e44b3eedf674da1ee3a096de2de5f11e5834274890fea40`, gateway `97f9e38967718d8ad5352bdbb774f7c848b672262dcd59f1f641ee8f5b3eb685`. These are **local** content IDs, not published registry receipts. [TASK21.47-B](HUGO_21_47_B_IMAGE_ACCEPTANCE_REPORT.md) records the platform manifest/config IDs and source labels.

| Route | Benefit | Security/cost/check |
| --- | --- | --- |
| Private registry, preferred if available | Pull immutable, access-controlled digests on host. | Requires later push approval, credentials outside Git, HTTPS, registry/storage/egress price. Check pulled platform manifest/config and scan; do not assume a local index is a registry digest. |
| Offline `docker save` archive | No registry account; transport over an approved encrypted channel. | Large archive and transfer time/disk. Hash archive SHA-256 before and after transfer; load only on approved host; compare `linux/amd64` config, rootfs/layer identities, source labels and frontend flags. OCI index/attestation representation can differ after save/load, so distinguish changed index packaging from changed platform content; rescan if content identity differs. No archive exists yet. |
| Rebuild exact merged source on host | Fallback if transfer is impractical. | New image identities and build cost; verify commit/tree, build arguments and private exclusion, then repeat full secret/vulnerability/image acceptance. Do **not** inherit TASK21.47-B PASS automatically. |

For every route, preserve commit/tree, `linux/amd64`, manifest/config identity where representation permits, source labels, `org.hugo.frontend.hotel_ui=true` and `org.hugo.frontend.staging_read_only=true`. Verify separately reviewed PostGIS and Ollama image digests before any Compose start. No export, push, transfer or rebuild occurred here.

## Phase E — host acceptance sequence after owner selection

1. Record named provider, plan, region, billing terms and exact owner-approved host identity. Receive SSH/access credentials through a private approved channel; never place keys/tokens/passwords in chat, Git or reports.
2. Read-only check Linux `amd64`, CPU, free/total RAM, disks/mounts and persistent storage with `uname -m`, `lscpu`, `free -h`, `df -h`, `lsblk`; compare advertised GPU/VRAM and driver with `nvidia-smi`. Check Docker Engine/Compose, daemon data path and NVIDIA Container Toolkit versions.
3. With separate host-test approval, run one disposable, pinned vendor-supported GPU container test through Docker/Compose, verify device availability inside it and remove only that test resource. Check Docker GPU reservation `capabilities: [gpu]`; record actual GPU memory and errors.
4. Check private SSH, firewall, loopback gateway bind, internal app/data networks, approved ingress method, TLS hostname/SAN and expiry. Do not open public API/PostgreSQL/Ollama ports.
5. Verify persistent disk/snapshot terms and documented off-host backup/restore procedure, power-cycle/restart behavior and service recovery in an authorized window. Snapshot availability is not a restore PASS.
6. Only after host PASS and later target/image/SQL approvals, transfer images and begin TASK21.49 native database identity, migration 22/22, ACL and HTTP; TASK21.50 Qwen provider/cap and inference; TASK21.51 Worker; TASK21.52 advanced modules. Keep business writes OFF under staging policy.

## Actual blockers and owner input

- **Owner decision:** select a concrete host/provider/plan/region and provide GPU/VRAM, vCPU/RAM/disk, quote and billing terms, private access and ingress/TLS approach. Option **B** is the recommended shortlist if its current quote is acceptable.
- **Host evidence:** no host yet; GPU passthrough, native DB, HTTPS, backup/restore and runtime tests are NOT RUN.
- **Qwen wiring:** stage provider is explicitly disabled; 24-call SQL is prepared but unapplied and unwired. A bounded, separately reviewed source/config/SQL change and native cap/lease/restart acceptance are needed before model use.
- **Dependencies:** PostGIS/Ollama image digests and model weights volume need separate review; no model download or GPU trial occurred.
- **Security:** `CVE-2026-41907` MEDIUM in API transitive `uuid 8.3.2`; reachability unknown. Review before production, or earlier if staging exposure evidence warrants. No dependency override or suppression here.

**No LIVE READY or Production Ready claim.** Local demo, protected databases and all existing volumes remain outside this task.
