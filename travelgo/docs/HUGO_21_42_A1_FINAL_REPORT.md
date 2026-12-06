# TASK21.42-A1-FINAL · 29/11/2026 ICT

**Build and security scan COMPLETE for four exact merged-source images. HTTP smoke NOT RUN. A1 acceptance remains PARTIAL because the approved new database identity conflicts with immutable source guards; A2 remains BLOCKED_HOST_NOT_PROVIDED. No LIVE READY claim.**

## Source and Docker preflight

- DACN `main` at `5fb820d3d762d0e661eb9ad82dfe1824c32b9dc3`, approved tree `ab57c6e8d889c40b2503abed4f1a1b1f57cb5de0`; local and remote matched at A1 start. All 22 migration SQL working files normalize to the approved Git blobs, and all 22 raw SQL files match the isolated export. The clean, Docker-relevant build context has 649 files, 18,491,743 bytes, no `.env`, `node_modules`, `.local`, dumps or key files. Its tar SHA-256 is `6e28b2a511e15a610d0a458d49731ec254ebc5dfd41da83f3f8756d465e9eda9`. Full Git archive SHA-256 was `99d01787e9695731a4d5518fb74f05176b573971e64133f019abe7548e3294e7`; only the minimal context went to Buildx. Dockerfile Git blob SHA-256 `c679b06f9ddf5094248ee643019c0d0f087c48c35af248b3c44e558cb3c82f68`; exported CRLF file bytes `7ce12b7accc6eb1dbace975d1a8fc7ab1aca6830824ca9689861281b1f69a07a`. SQL raw bytes did not drift.

  [Per-file migration hashes and approved blob comparison](evidence/task2142a-20261129/migration-source-hashes.json) record the 22/22 source result; no live ledger query was made.
- Docker Desktop Linux Engine `29.8.2`, `x86_64`, Buildx `v0.37.2`, Linux VM 7,851 MiB RAM; Windows C: initially about 165.9 GB free. The owner opened Docker Desktop. It auto-started **protected original PostgreSQL** `2264485f3905...` on 5432, **protected staging PostgreSQL** `27c79f807d50...` on 15452 and existing pgAdmin `7766679a8908...` on 5050. Isolated integration `ac892eaf...` on 15457 remained stopped. No restart policy, container, volume, database or protected port was changed. RAM fluctuated from about 1.4 to 3.2 GiB free on Windows; no smoke stack was started during that pressure. [Sanitized Docker inventory after build](evidence/task2142a-20261129/docker-after-build.json).
- Base OCI index pins were unchanged. Resolved amd64 manifests: Node `sha256:12f54cafa58d0e96554ae05871e29663ff7241836377dc9a7916449b8adb062c`, nginx `sha256:54845972134f849c623fe5cfbedee7e1d35a5708c84a4f36bf9471a9b7aa673d`, PostGIS `sha256:0c9df051ceb1ae23d4bd55eadc7a7aecf3765c571be77c0c1a4f97acc851f977`. The Dockerfile pins their parent indexes; [manifest](evidence/task2142a-20261129/release-image-manifest.a1.json) retains both levels.

## Four final images

Each target was built sequentially for `linux/amd64` with `--load --provenance=mode=max --sbom=true` from the same clean context. Build logs and Buildx metadata are retained next to the manifest. Docker Desktop's containerd store reports the local image ID as the OCI **index** digest; the platform manifest and config digests are distinct. No registry push occurred and `registryDigest` is null.

| Target | Local image ID / OCI index | amd64 OCI manifest | Size | Runtime user | RootFS |
|---|---|---|---:|---|---|
| API | `sha256:34751a4b613bd7e773ee6d7d7466e02a4b8000bf82c90c5670e6b4e0d9a9c2a4` | `sha256:ccfac4507841325e05eca3e594a91c7a9a52244d1078dbec627f7b01d8181476` | 337,582,358 B | `node` | 10 diff IDs in manifest |
| Frontend | `sha256:c3413669a9ded8a1522a40ac02c41190fa76964b7646837c21aed7d4271b7573` | `sha256:158a813b482471d81d9087d3f7a1fb017d65ae6206b48103da3ca0fc6f163ff7` | 135,645,062 B | image default (nginx master) | 11 diff IDs |
| Gateway | `sha256:1681f132c4e4bc11bc2c4e06e90f84d8423509c10e8186563a984a5ab0b9c522` | `sha256:309f4710e1ee119950d192a0b78606c9d26324ed3006fbe9060be2ca24c65eac` | 105,434,361 B | image default (nginx master) | 9 diff IDs |
| PostgreSQL/PostGIS **distribution** | `sha256:c04e4454350dc4e05d0b75b774dd6281296d1e591f0ed8c053e2bb137c1c73fe` | `sha256:8d12d61c02ddff10afed193ae5c23ffdabfdeddda579cb9cd76105cfab6dcf96` | 703,203,224 B | image default (entrypoint drops to postgres) | 1 flattened diff ID |

The four image sizes sum to 1,281,865,005 B before shared-layer savings. Runtime startup/user-switch and packaged SQL ledger need live container checks in the smoke phase; image inspection established architecture, declared user, config and RootFS identities. The intermediate `postgis` target was not promoted.

## Security scan and dependency review

Portable Trivy `0.76.2` was downloaded from its [official GitHub release](https://github.com/aquasecurity/trivy/releases/tag/v0.76.2). The official checksum file SHA-256 was `802e4ac1418ed967cd3c4b901f4f71ca00b7363ede67778665a22d9f13f58c83`; the Windows ZIP matched its listed SHA-256 `691f737a7e5566a673c3a74dab9160552ec32101e953b659e5c77443d16dddb6`. Vulnerability DB updated `2026-11-28T13:03:49Z`, downloaded `2026-11-28T18:26:06Z`. Every **new** final image was scanned from Docker with all severities, no ignore file and no finding suppression.

| Image | Critical | High | Moderate | Remaining finding |
|---|---:|---:|---:|---|
| API | 0 | 0 | 1 | `CVE-2026-41907`, `uuid` 8.3.2, fixed upstream in 11.1.1/12.0.1/13.0.1; retained for review |
| Frontend | 0 | 0 | 0 | none in final runtime image |
| Gateway | 0 | 0 | 0 | none |
| PostgreSQL distribution | 0 | 0 | 0 | none; old intermediate finding is not this artifact |

Production npm audits still report backend 2 moderate (`sequelize` via `uuid`) and frontend 2 moderate (`react-router-dom` via `react-router`), 0 high/critical. Installed Sequelize 6.37.8 calls `uuid` 8.3.2 via `v4()` in observed library paths; the advisory concerns `v3/v5/v6` with a supplied buffer. This narrows observed exposure but does not erase the finding. Frontend is a Vite SPA with no observed SSR hydration path; the SSR advisory has no observed runtime path. `<Link>`/`useNavigate` are used, so the open-redirect advisory remains relevant to review of dynamic targets. No major dependency update was made, and no moderate finding was suppressed. Raw Trivy JSON, build logs, metadata and full RootFS arrays are in [A1 image manifest and receipts](evidence/task2142a-20261129/release-image-manifest.a1.json).

## HTTP smoke S01–S16: preflight blocker

The owner approved a fresh project `hugo_2142a_smoke_20261129`, DB `hugo_2142a_smoke`, sentinel `hugotravel-2142a-smoke-v1`, two project volumes, three project networks and gateway loopback ports 18084/18444. No such project container, volume or network existed at preflight or after builds; ports were unoccupied. **No smoke clock was started, no synthetic DB was created, and no migration or fixture mutation occurred.** Cleanup proof is the same zero-project-resource inventory; protected resources stayed present.

Exact merged source cannot pass the approved identity unchanged:

1. `backend/src/scripts/migrate.ts` accepts the 21.41 staging DB/role/sentinel only, or a loopback `test/dev` database with the older `hugotravel-isolated-test-database-v1` sentinel. It cannot apply 01–22 to the approved new name/sentinel through its guarded path. Migration 22 also has a separate exact integration-target gate.
2. `backend/src/hotels/postgresStore.ts` accepts an isolated Hotel runtime only with the older sentinel; production-read requires `hugotravel-production-v1`. The approved new sentinel is neither. Therefore S09–S10 cannot pass with the exact approved images.
3. `backend/src/agent/postgresAgentLimits.ts` pins test coordination to the older database, port 15457, role `agent_p12_runtime` and older sentinel. It rejects the approved new DB/role/path, so S11–S13 cannot establish the requested shared quota/replay evidence.

Applying SQL by hand or changing the DB comment to an older sentinel would skip the reviewed identity path or violate the approved packet. The new task also forbids loosening guards to obtain PASS. Thus **S01–S16 remain NOT RUN / BLOCKED_SOURCE_IDENTITY**; no HTTP or browser verdict was inferred. A targeted source-delta proposal or a different approved scope is needed before writable smoke setup. B04/B05 remain BLOCKED_POLICY. There is no fixture manifest because no fixture seed was authorized to start without a viable guarded path; the 200-operation cap remains unused (0/200).

## A2 handoff and remaining gates

The four local OCI indexes are available only on this Docker host. Private registry promotion and registry digests are **NOT RUN**. For A2, choose either a private registry with a fresh digest scan after transfer or a verified OCI archive transfer that preserves the index/manifest, provenance and SBOM. Do not treat a local image ID as a remote registry digest. Candidate measurement host remains Linux amd64, 8 vCPU, 24–32 GiB RAM (prefer 32), dedicated 12–16 GiB VRAM, 150–200 GiB persistent storage, compatible NVIDIA driver/container toolkit, private SSH/VPN and independent backup storage. The four images alone total about 1.28 GB before sharing; allow additional space for the exact Qwen model, Ollama cache, PostgreSQL, media, logs, backups and rollback copies. Verify the model's actual file size on the approved host before sizing storage; no Qwen download or local call occurred.

Pinned model: `qwen3:4b-instruct-2507-q4_K_M`, digest `0edcdef34593eac1aa2be9c7d06c432dcf81945adca5eca2f27662c18f168ba0`, context 16,384, initial concurrency 1. A2 remains `BLOCKED_HOST_NOT_PROVIDED`. Production Qwen/Worker OFF; one Agent backend, `persisted:false`, P12 PARTIAL. P17 source consolidation PASS, but merged-source HTTP smoke is still open. No VPS/domain purchase, public deployment, registry push, source commit/push or protected DB write occurred.
