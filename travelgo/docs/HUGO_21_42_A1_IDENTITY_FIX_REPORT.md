# TASK21.42-A1-IDENTITY-FIX — local candidate and blocked smoke

29 November 2026 ICT. **Verdict: guard tests and API image scan passed; HTTP acceptance blocked at immutable migration 22.** This is an uncommitted local candidate, not the approved merged source or a remote release. No registry push, VPS deployment, Qwen call, or production Worker run occurred.

## Source identity and root cause

Approved `main` remains `5fb820d3d762d0e661eb9ad82dfe1824c32b9dc3`, tree `ab57c6e8d889c40b2503abed4f1a1b1f57cb5de0`. The A1 smoke target was rejected by hardcoded migration, Hotel and Agent database identity rules. The candidate adds one compiled exact smoke identity and manifest policy, then connects migration, Hotel read and Agent coordination to actual database name, sentinel, role, privilege and ledger checks. It also binds the smoke API to its private Compose network and removes local Agent quota fallback for this profile. Existing legacy/protected checks remain in place.

Exact source paths and SHA-256 are in [source lock](evidence/task2142a-20261129/identity-fix-source-lock.json). Eight backend source paths changed, including the new `config/deploymentIdentity.ts` and `tests/deploymentIdentity2142a.test.ts`. The candidate build context has 651 files and fingerprint `cba6d9a33325bfa2f00566e72582b6dc451a6b00ce423992a11e4a14652f8ed0`. The source backup TAR SHA-256 is `12452229bc7eee493d0d088a153130c2152db5a36ac3859d1fee7a94477a0fb7`. The tracked diff SHA-256 is `6a4e27b9a772be3b865fda8f9906cb5f37a0a7eb363ebe6`; the TAR includes the two new untracked source files. Frontend (319 files), deploy (2), and migration SQL (22) inputs are byte-identical to the A1 build context. Migration 22 remains `915f18550888e8ea2e43bf6875318114027dc84437f5e70df58095cf87070d7f`.

## G01–G14 before image build or database creation

| Gate | Result | Evidence |
|---|---|---|
| G01 | PASS offline | Existing 21.41 boundary suite 18/18 and Agent coordination suite 11/11. |
| G02 | PASS offline | Exact manifest/profile test. |
| G03 | PASS offline | Wrong database rejected. |
| G04 | PASS offline | Wrong sentinel rejected. |
| G05 | PASS offline | Wrong role rejected. |
| G06 | PASS offline | Unexpected host/mode rejected. |
| G07 | PASS offline | Wrong migration ledger/checksum rejected. |
| G08 | PASS offline | Elevated/writable Hotel runtime rejected. |
| G09 | PASS offline | Production rejects test-only manifest/mode. |
| G10 | PASS offline | Missing/invalid manifest and expiry rejected. |
| G11 | PASS offline | HotelStay pilot write flag rejected. |
| G12 | PASS offline | Child-process test confirms no process-local Agent fallback. |
| G13 | PASS offline | TypeScript build and 29 existing targeted checks. |
| G14 | PASS source | 22/22 raw migration inputs match baseline; migration 22 SHA above. |

New guard suite: 13/13 source tests and 13/13 compiled tests. `npm run build` and `git diff --check` passed. These are offline results, not runtime acceptance.

## Image and security

Only the affected API target was rebuilt, tagged `hugo-2142a1-api:identity-fix-cba6d9a`. OCI index `sha256:78f4b066a1fb900c9d7ad5361c891989291e621d0d4430a3e5ad78b2a62580e8`, manifest `sha256:465718abd6cb9a215142cfb9f23a6f6b92d07bee1088359a2db36343a26aafb0`, config `sha256:ea8baf915a631160acfcb63fe46f38db7f811b56e93d9e972551f23cf5702aee`, 337,611,414 bytes, Linux amd64, user `node`. BuildKit provenance and SBOM were generated; base Node index pin remained `sha256:1314fb30ec37592d5845e5a160d522c0e680972aa534549940b8d73bde88481a`. The BuildKit provenance includes the baseline VCS revision because the candidate has no commit; the explicit source fingerprint identifies the actual local build inputs.

Verified Trivy 0.76.2 found 0 critical, 0 high, 1 medium (`CVE-2026-41907`, `uuid` 8.3.2), 0 low/unknown in this **new digest**. [Candidate manifest](evidence/task2142a-20261129/release-image-manifest.identity-fix.json), [Trivy JSON](evidence/task2142a-20261129/identity-fix-api-trivy.json), and local `api-build-metadata.json`/`api-build.log` record index, manifest, config, RootFS and scan. The unchanged frontend, gateway and PostGIS images retain their A1 digests and [historical A1 manifest](evidence/task2142a-20261129/release-image-manifest.a1.json).

## Native attempt and blocker

Preflight: Windows free RAM 3.21 GiB of 15.82 GiB; Docker VM 7.67 GiB; C: free 159.2 GiB. Protected original PostgreSQL, protected staging PostgreSQL and pgAdmin stayed running. Only project `hugo_2142a_smoke_20261129` was created, with a fresh unexposed PostgreSQL service. The exact target was `hugo_2142a_smoke`, sentinel `hugotravel-2142a-smoke-v1`. Manifest, fixture IDs/allowed tables, roles, forecast 36 of maximum 200 row operations, TLS and credentials were prepared before the first seed; no fixture was seeded.

The non-superuser dedicated migrator passed actual name, sentinel and session role checks and applied migrations 01–21. Native database evidence then showed 61 public tables, 21 ledger entries, and the exact sentinel. Migration 22 failed and rolled back with `must be member of role "hotel_lock_owner"`. Its immutable SQL creates `hotel_lock_owner` and later transfers `hotel_lock.authorize` ownership to it in the same transaction. The dedicated migrator has `CREATEROLE` but is not a member of the newly created role; PostgreSQL refuses the transfer. The rollback left `hotel_lock_owner` absent. The runner did not skip or rewrite the SQL, and no protected database was queried. Evidence: [migration log](../../_task2142a1_identity_20261129/migration-22.log), [native rollback check](evidence/task2142a-20261129/identity-fix-native-rollback.txt).

**S01** PostgreSQL health passed for the fresh service. **S02** failed at 21/22. **S03–S16 were not run** because Hotel runtime requires the complete 22 checksum ledger. Native Hotel and Agent acceptance are not claimed. Fixture/runtime DML was **0/200**; migration/bootstrap operations are outside that budget. The window used 2.33 minutes, below 90 minutes.

## Cleanup and next source decision

The project container, volume and network IDs/Compose labels were checked before `compose down --volumes`; [post-cleanup inventory](evidence/task2142a-20261129/identity-fix-postcleanup-resources.json) shows zero smoke containers, volumes and networks. The original 5432 container, protected 15452 container and pgAdmin remain running. No API/frontend/gateway process or temporary credential is in use.

Automatic approval review rejected both a scoped directory deletion and explicit file deletions for the eight private local credential/TLS files under `_task2142a1_identity_20261129/private`. They are **retained on disk**; the smoke database and network that used them are gone. Keep that folder out of any source review/commit and remove it manually when the approval policy permits. No secret values are included in this report.

The next review should create a **new forward-only, migration-compatible smoke schema step** that provisions the lock owner before ownership transfer, with its own checksum and an updated exact ledger policy. Historical migration 22 must stay byte-identical; simply recording its checksum while executing altered SQL would make the ledger misleading. Review the new migration and role grants, rebuild/scan the API if its policy changes, then rerun G01–G14 and S01–S16 on a new isolated database. This candidate needs source review and a commit/PR decision; suggested message: `Guard exact 21.42 smoke deployment identity`. Do not commit the private task directory. A2 remains `BLOCKED_HOST_NOT_PROVIDED`; Qwen stays OFF with pinned `qwen3:4b-instruct-2507-q4_K_M`, digest `0edcdef34593eac1aa2be9c7d06c432dcf81945adca5eca2f27662c18f168ba0`, context 16,384 and concurrency 1.
