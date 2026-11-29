# TASK21.42-A1-BOOTSTRAP-CLOSURE â€” local HTTP acceptance

29 November 2026 ICT. **A1 isolated HTTP acceptance: S01â€“S16 PASS after a documented fixture correction.** This is an uncommitted local source candidate. It is not a registry release, browser acceptance, GPU staging, or production approval. Main remains `5fb820d3d762d0e661eb9ad82dfe1824c32b9dc3`; Qwen and the production Worker stayed OFF.

## Root cause and execution design

Immutable migration 22 creates `hotel_lock_owner` unconditionally, so provisioning that role before migration is incompatible with the file. PostgreSQL 15 requires a new function owner to be a member role with `CREATE` on the schema. The first isolated attempt therefore rolled back at `ALTER FUNCTION OWNER`. After a temporary membership grant, the original PUBLIC `REVOKE` still left EXECUTE in the ACL because it ran as the migrator after ownership had changed.

The exact smoke runner now validates the raw migration 22 digest, absent preexisting lock role, new role attributes, membership, final owner, `SECURITY DEFINER`, disabled pilot, pgcrypto schema, final ACL, and revoked membership. It executes **all original SQL statements in their original order**, adding `GRANT hotel_lock_owner TO hugo_2142a_migrator` after the original role creation, `SET ROLE hotel_lock_owner` only around the original function PUBLIC `REVOKE`, `RESET ROLE`, and `REVOKE hotel_lock_owner FROM hugo_2142a_migrator` before the ledger insert and transaction commit. The runtime roles never receive membership. Failed checks roll the transaction back. [PostgreSQL 15 ALTER FUNCTION](https://www.postgresql.org/docs/15/sql-alterfunction.html) and [role membership](https://www.postgresql.org/docs/15/role-membership.html) document the relevant requirements.

The Hotel privilege audit now checks catalog object IDs. This lets a Hotel runtime role prove it has no writes in the Agent schema without receiving schema `USAGE`. The previous eight identity-fix source paths remain. Two new paths are `backend/src/scripts/smokeHotelLockMigration.ts` and `backend/src/tests/smokeHotelLockMigration.test.ts`. [Source lock](evidence/task2142a-20261129/bootstrap-closure-source-lock.json) lists all 10 exact paths and SHA-256 values; the 653 file candidate build context fingerprint is `9c5f7134b2ac5af79e7ca1b4d830a68a939bcc02122fa579d950c511855861b8`. The source TAR SHA-256 is `e7bc913479feb0089d075bc591cc43e145a77e932806123f92b37878fe054741`. The TAR contains the new untracked source files; the tracked diff is a secondary receipt. None was committed or pushed.

## Migration and security evidence

The new fresh cluster started at schema 0 and applied 01â€“21, then 22 as a separate explicit pilot opt-in. The 21â†’22 path passed. A deliberate conflicting `hotel_lock` schema made 22 fail after role creation; its transaction rollback left the ledger at 21 and `hotel_lock_owner` absent. The schema was then removed from this fresh synthetic database, 22 applied, and a second runner invocation skipped all 22 migrations. The ledger's 22 filenames and checksums match all 22 raw source files; migration 22 is still `915f18550888e8ea2e43bf6875318114027dc84437f5e70df58095cf87070d7f`. No ledger entry was inserted manually and no SQL file was rewritten. The exact bootstrap SQL SHA-256 was `401f965d59f6d88847c883037b38e59b744b8cb37f0154cd1c66087900c4de9b`; its output receipt is [here](evidence/task2142a-20261129/bootstrap-closure-bootstrap-receipt.txt). The runner source checksum and build fingerprint are in the source lock and image manifest.

The final native [identity receipt](evidence/task2142a-20261129/bootstrap-closure-native-identity.txt) and [runtime boundary receipt](evidence/task2142a-20261129/bootstrap-closure-runtime-boundaries.txt) show: exact database/sentinel; `hotel_lock_owner` NOLOGIN with no elevated attributes; migrator NOLOGIN/NOCREATEROLE; zero lock-owner membership for migrator, Hotel and Agent; `hotel_lock.authorize` owned by `hotel_lock_owner`, `SECURITY DEFINER`, no PUBLIC EXECUTE; pilot key and expiry NULL. `hotel_runtime` reads approved public tables, cannot write them, and has no Agent schema USAGE. `agent_state_runtime` executes coordination functions but has no direct Agent table access or user table read. All three protected containers retained their original IDs; no protected database was queried or mutated.

G01â€“G14 were rerun on the final source: 13/13 identity tests, 3/3 new migration helper tests, 18/18 legacy boundary checks, 11/11 Agent coordination checks, and TypeScript build PASS. This covers wrong target, sentinel, role, mode, manifest, ledger and privileges; production test override rejection; unauthorized/preexisting role; changed SQL; temporary grant/revoke; failed final ACL; Agent local-fallback rejection. The native role and ACL checks above are separate from these offline tests.

## Image artifact

Only API was rebuilt for the changed runtime/runner source. Final tag `hugo-2142a1-api:bootstrap-closure-9c5f713`: OCI index `sha256:6acfeb0b50b097f06df744c50304aae33ccbf0e7f3000fa1787e7810d0ffc93c`, manifest `sha256:17ca2319bed942ce3497c022801d11da03ebbcac0bed5cfd2b58ac893e65e3b4`, config `sha256:0bc1110749517a9605f82885a60b1a299ed421ff261c50661156d4c7477ecc66`, 337,626,459 bytes, Linux amd64, runtime user `node`. BuildKit provenance and SBOM were generated. Trivy 0.76.2 on **this digest** found 0 critical, 0 high, 1 medium (`CVE-2026-41907`, `uuid` 8.3.2), 0 low/unknown. Frontend, gateway and PostGIS input files stayed byte-identical to A1 and reused their recorded A1 image digests. The [closure image manifest](evidence/task2142a-20261129/release-image-manifest.bootstrap-closure.json) preserves links to both historical manifests. No image was pushed.

## HTTP S01â€“S16

| Check | Final result | Actual evidence |
|---|---|---|
| S01 PostgreSQL health | PASS | Fresh unexposed PostGIS service reported healthy. |
| S02 migration ledger | PASS | 22/22 native entries match raw SQL bytes. |
| S03 role boundaries | PASS | Read-only Hotel, execute-only Agent, locked migrator, no PUBLIC capability. |
| S04 API health | PASS | Backend internal `/api/health` 200; gateway deliberately hides it with 404. |
| S05 frontend | PASS | HTTPS `/` and SPA `/assistant` both 200. |
| S06 host loopback | PASS | `127.0.0.1:18084` redirects 308 to HTTPS `:18444`; HTTPS 200. No DB/Ollama port published. |
| S07 synthetic login | PASS | Exact synthetic Customer received a token, with no real account used. |
| S08 unauthorized | PASS | Unauthenticated Agent privacy returned 401 `AUTH_REQUIRED`. |
| S09 Hotel read/quote | PASS | One synthetic hotel returned from search; detail 200; one-night quote 500,000 VND. |
| S10 Website/Agent parity | PASS after fixture correction | First Agent request returned `no_results` because the synthetic address lacked its Hanoi destination ID. A scoped address update plus content reapproval corrected the fixture. The Agent's native Hotel search then returned the same hotel ID, source version and 500,000 VND price as the website. Original `no_results` receipt is preserved. |
| S11 model OFF | PASS | Agent Core privacy reported `modelConfigured:false`; no model service or call. |
| S12 replay | PASS | Repeated request ID returned 409 `AGENT_G2_REPLAY`. |
| S13 PostgreSQL quota | PASS | One PostgreSQL quota row persisted across backend restart; `used` increased 3â†’4, claims 3â†’4. |
| S14 HotelStay writes OFF | PASS | Authenticated prepare request returned 503 `HOTEL_STAY_WRITE_DISABLED`; pilot key/expiry stayed NULL. |
| S15 secret scan | PASS within scope | HTTP response scan and 495 log lines contained none of nine tested credential/token values. |
| S16 graceful cleanup | PASS | Two API drain start/completion pairs; zero project containers, volumes, networks after scoped cleanup. |

[Sanitized HTTP receipts](evidence/task2142a-20261129/bootstrap-closure-http-initial.json), [Agent parity](evidence/task2142a-20261129/bootstrap-closure-http-agent-parity.json), [post-restart](evidence/task2142a-20261129/bootstrap-closure-http-postrestart.json), [quota before](evidence/task2142a-20261129/bootstrap-closure-quota-before-restart.txt), [quota after](evidence/task2142a-20261129/bootstrap-closure-quota-after-restart.txt), [log scan](evidence/task2142a-20261129/bootstrap-closure-secret-scan.json), and [cleanup](evidence/task2142a-20261129/bootstrap-closure-postcleanup.json) support the table. HTTP evidence is not browser E2E evidence.

The fresh window lasted **15.19 minutes** of the allowed 90. `pg_stat_user_tables` recorded **30/200 fixture/runtime row operations** across the allowlisted fixture and Agent coordination tables, including trigger updates. Migration/bootstrap rows are excluded. No Booking, payment, review Worker, external Knowledge or model write occurred.

## Cleanup, private files and Git handoff

The exact project had four labeled containers, two labeled volumes and three labeled networks before cleanup; their counts and label verification are in the sanitized [precleanup receipt](evidence/task2142a-20261129/bootstrap-closure-precleanup-resource-ids.json). All are absent afterward. Original PostgreSQL 5432, protected staging 15452 and pgAdmin remain running at their prior IDs. No smoke credentials remain in use.

**RETAINED_PRIVATE_FILES:** the prior eight files under `_task2142a1_identity_20261129/private` were untouched. Eleven new files under `_task2142a1_closure_20261129/private_closure` remain, including temporary credentials/TLS and a token. Automatic approval review rejected deletion of the new token file with reason `blocked by policy`; no alternate shell or removal method was tried. Both folders are Git ignored and must be excluded from the approval package and removed only when the owner and approval policy permit. No secret values are in this report.

Proposed Git approval package: one source/tests commit containing the 10 exact backend files in the source lock; one documentation/evidence commit containing this report, the updated continuation/handoff/roadmap/matrix/runbook, the closure source/image manifests and sanitized receipts. Exclude `_task2142a1_build_20261129`, `_task2142a1_identity_20261129`, `_task2142a1_closure_20261129`, all `private` directories, raw logs, local checkpoints, and unrelated prior files. Suggested first commit message: `Guard exact smoke identity and migration 22 role handoff`; second: `Document A1 bootstrap closure acceptance`. Review on a branch and open a PR under branch protection; do not push directly to main. No commit, push or merge was performed here.

The exact [41-file approval allowlist and SHA-256 manifest](evidence/task2142a-20261129/bootstrap-closure-approval-package.json) was copied to a Git-ignored staging directory for inspection. It includes the 10 source paths, five updated state/runbook documents, this report, and 25 sanitized closure receipts/manifests; it includes zero private files or raw logs. Trivy 0.76.2 `fs --scanners secret` found **0 secret findings** in that staged package. The package is a review aid, not a commit or remote upload.

A1 local isolated HTTP acceptance is complete. A2 remains `BLOCKED_HOST_NOT_PROVIDED`: no approved GPU host/private access, registry or transfer destination, production catalog/media, public TLS, monitoring or browser acceptance. Qwen `qwen3:4b-instruct-2507-q4_K_M` remains OFF; pinned digest `0edcdef34593eac1aa2be9c7d06c432dcf81945adca5eca2f27662c18f168ba0`, context 16,384, concurrency 1. Do not call this LIVE READY.

