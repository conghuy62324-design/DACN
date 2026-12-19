# TASK21.49-A — Local release closure

Date: 2026-12-03 (Asia/Saigon). **PARTIAL / BLOCKED; not release approved.**

Owner direction supersedes previous VPS plans: finish TravelGo locally. No VPS, hosting, domain, tunnel, SEO, public deployment, Qwen inference, model download or unified database migration was performed.

## Actual baseline and preservation

- Local HEAD: `08bdd3ece23231e474e87ec3c66337257d309f15`.
- Branch remains `release/21.48-hotel-ai-contract`.
- Remote main verified with `git ls-remote`: `9a2bd8e90b99f6b1004a6f8ba07c4b95862aab0b`.
- Local HEAD and cached origin/main share tree `7c08f35897d966d0c590a7ec72b7f883bebe7b26`.
- Initial inventory: 137 dirty/untracked files, 69 handoff candidate paths, **68 unrelated owner paths** (not the historical 67). Index empty.
- 68/68 unrelated paths retain their initial SHA-256. In particular, AgentCorePanel.tsx was not edited or selected for release.
- 68/69 initial candidate hashes matched; the Master Report has a later VPS sizing addendum. Preserve that owner content; a future commit must select only AUTH/closure report hunks.
- 14 pre-existing containers remain present, 7 running, including 3 healthy PostgreSQL containers. Volume name inventory unchanged. Disposable acceptance containers/networks and anonymous database volumes were removed by the runner after each attempt.
- No command targeted protected databases, mounted protected database volumes, or changed owner applications. No Docker/WSL restart or Defender change. No Ollama process was present in the process-name check; no Ollama endpoint was contacted.

Private execution evidence is under `.git/task2149a/`: `preinventory.json`, `candidate-hashes.json`, `preservation.json`, build logs, native logs, scanner JSON, container/volume inventories, `build-artifacts.json`, and final hash manifest. These local evidence files are not staged.

## Resource evidence and execution

| Operation | Windows available RAM (MiB) | Result |
|---|---:|---|
| Initial measurement | 6755 | Gate open; 133.79 GiB free disk |
| Backend build | 6266 | PASS before final owner-script correction |
| Frontend build | 6299 | PASS current frontend working source |
| Initial 69-path source Trivy scan | 6432 | PASS, zero secret findings |
| Entire extracted archive Trivy scan | 6428 | PASS, zero secret findings |
| First native start | 6520 | Temporary PostgreSQL startup race; cleaned up |
| Second native start | 6340 | Upgrade PASS; fresh install rejected identity |
| During native execution | 6061 | Below gate; no independent heavy operation launched |
| After cleanup | 6124 | 20 MiB shortfall; further heavy operations blocked |
| Final resource check | 5857 | **287 MiB shortfall**, 133.63 GiB free disk |

Builds, scans and disposable PostgreSQL runs were sequential. The 6144 MiB guard was not lowered. No owner application was closed to recover RAM.

## Source changes made in this execution

1. `runIsolatedMutableVpsAcceptance.sh`: use stdin for psql variable expansion when assigning ephemeral role passwords. `psql -c` does not interpolate those variables.
2. Same runner: Git Bash bind-mount path conversion with `cygpath`, and disable automatic MSYS container-path rewriting. Existing WSL contains only docker-desktop; no distro was installed or restarted.
3. Same runner: wait for TCP PostgreSQL readiness, avoiding the temporary socket-only initialization server. The first run reached that temporary server and lost its connection when initialization restarted PostgreSQL.
4. Same runner: mask backend `.env` with an empty read-only file and provide an ephemeral migration JWT key. The failed fresh-install attempt loaded owner-local model-enable flags via `dotenv.config()`, causing the exact mutable identity guard to reject it. Only conflicting flag names were inspected; credential values were not printed. The owner's `.env` was not changed.
5. `nativeMutableVpsAcceptance.mjs`: add savepoint rollback between expected SQL authorization failures so PostgreSQL's aborted-transaction state cannot invalidate subsequent RLS assertions.
6. `provisionPrincipalOwner.ts`: change the user-row locking query to `FOR UPDATE OF u`. The previous unqualified lock also targeted the nullable side of a LEFT JOIN, which PostgreSQL rejects. This is a source-review correction, **not a native-tested fix**.

Shell `bash -n` and Node `--check` passed after runner edits. Final runner execution and the owner-script rebuild are blocked by RAM. No migration, production ACL, model identity, quota, protected data or runtime permission was changed.

## Builds and focused tests

Actual package scripts were inspected: backend build is `tsc`; frontend build is `tsc && vite build`. Both completed successfully before the last owner-script edit. Frontend Vite transformed 1872 modules. SHA-256 inventory of 621 generated files is saved in `build-artifacts.json`; these artifacts predate the owner-script correction and are not final release artifacts.

The builds used the existing working tree, including preserved owner changes. They do not establish that a future selectively staged snapshot builds independently.

Both package-lock files are version 3, with root dependencies and devDependencies matching their package.json. Existing installations resolved the builds. No `npm ci` clean-install acceptance was performed, so installed dependency reproducibility is not independently certified.

Newly executed focused results:

| Suite | Command after backend build | Result |
|---|---|---|
| mutableVpsIdentity | Node with public-release-offline.cjs preload, dist/tests/mutableVpsIdentity.test.js | 2/2 |
| gpuStageIdentity | Same preload, dist/tests/gpuStageIdentity.test.js | 7/7 |
| deploymentIdentity2142a | Same preload, dist/tests/deploymentIdentity2142a.test.js | 13/13 |
| authOtpPolicy | Same preload, dist/tests/authOtpPolicy.test.js | 4/4 |
| rbac | Same preload, dist/tests/rbac.test.js | PASS script |
| webFoundation | Same preload, dist/tests/webFoundation.test.js | PASS script |
| authOtpView | Existing backend tsx CLI against frontend/tests/authOtpView.test.ts | 3/3 |
| boundedToolCardsContract | Same tsx CLI against frontend/tests/boundedToolCardsContract.test.ts | 16/16 |

The first frontend test invocation with Node strip-types failed because it cannot load the imported TSX component. Running with the already-installed tsx loader succeeded. Static UI tests are not browser acceptance. Historical AUTH-B/B-RESUME/C results remain historical and are not counted above.

## Migrations and native acceptance

- Migration23: `93564b02779c2c1323d7c97d4bf2820e668751fcfc0e32301a74ad7c5712bae4`.
- Migration24: `c9433cb2fde7938dc58f92cc7ad492fcc553c0298273dc1f6078f5873c1920a6`.
- Working-source 24-file ledger: `25b2e53f01f1adc525188a4000da7e03dbb39b177176673a139009ec737e6578`.
- Historical working-source 22-file ledger: `c0831cd8a990aa60ef3aa7a98e8ddc612f88f86b1f78f86e36abfeb959b833b2`.
- SQL02 unchanged: `b1a46be2f73095b320977a8428b9c704c0fa979d1c2bda0ade08197c1ce1fd12`.
- Historical migrations01–22 unchanged in this execution and have no Git content diff. The first 18 use CRLF working bytes, explicitly required by the baseline `.gitattributes`; Git blobs use LF. Comparing raw Git blob hashes directly to checkout hashes is therefore not a valid preservation check. Preserve the existing attributes on Windows and Linux.

The existing exact identity was retained: database/project `hugo_2148_mutable_vps_demo`, sentinel `hugotravel-2148-mutable-vps-demo-v1`, host `postgres:5432`, migrator/runtime/Auth/team role contract unchanged. Docker used an internal disposable network, no published ports, and no protected volumes.

New evidence: **01–22 → 23 → 24 final-byte SQL upgrade PASS** on the isolated upgrade database. The runner reported 24 ledger entries. This was an operator SQL upgrade, not mutable runtime authorization acceptance.

Fresh-target SQL00 bootstrap and SQL01 extension steps completed. The actual migration CLI then exited with `MUTABLE_VPS_IDENTITY_REJECTED`, before applying fresh migrations. SQL02 and the native HTTP/ACL suite were not reached. The environment-isolation fix is syntax-checked but has not been rerun.

Remaining execution concerns before native rerun:

- Windows node_modules contains only the Windows sharp native binary. The current runner mounts it into Linux Node. Provide isolated Linux dependencies from the exact lockfile before claiming Linux app acceptance; do not modify owner dependencies or reuse an unverified image dependency tree.
- Verify cleanup ownership for any additional dependency volume/container and reserve it solely for this run.
- Complete actual current-source Auth registration/verification/login/resend/reset/expiry/replay, cross-account/race, status/session and mail-recovery tests; no new native Auth result was obtained here.
- Exercise synthetic owner verification/approval/identity/singleton/concurrent/idempotent/password/session/audit matrix after rebuilding the lock-query fix.
- Complete Admin Team HTTP matrix and all eight independent permission checks. Keep MANAGE_TRAVEL_KNOWLEDGE and VIEW_AUDIT_LOGS disabled and independent SUPER_ADMIN publication guards intact.
- The current expired-invitation fixture also marks the invitation revoked: separate expiry from revocation before calling expiry coverage complete.
- The review-queue check only rejects HTTP 403; a 503 does not prove functioning moderation. Add genuine enabled workflow acceptance.
- Complete hotel edit/submit/admin approval/public visibility, trip update, CMS mutations and review moderation. Existing draft-hotel and direct synthetic classic-place fixtures do not establish the full hotel publication chain.

No real principal owner was provisioned. No actual Gmail delivery occurred. Desktop/mobile browser acceptance was not started: there is no accepted isolated API/database, and RAM is below guard. No protected demo was used as a substitute.

## Secret scanning, package and Git

Verified Trivy 0.76.2 binary SHA-256: `dd07adf881a72b54d1a922191d62fa939938df2155be85a727da93b67b24e617`.

Ran `trivy fs --scanners secret --quiet --format json` against a private snapshot of all 69 current candidate files: exit 0, **zero secrets**. This snapshot predates the runner and owner-script fixes and this report. A final current-byte source scan remains required.

Reused the existing archive, SHA-256 `7f6ab7fef7b876a010c1577e8fbc543c34e36716c8ff9fa92542cd62bcb427c6`. Checked archive path names and extracted all contents into private evidence storage; scanned the entire extraction, including restore scripts, manifests, patches and payload: exit 0, **zero secrets**. No package was rebuilt. Keep it as a historical artifact, **not the current release candidate or an approved transfer artifact**: its original warning remains, its runner is stale, and runtime acceptance is incomplete. The old guide's payload-only scan instruction does not satisfy final release scanning.

No regex-only release PASS. No private owner directories were broadly scanned. Scanner contents/results were summarized by counts without credential values.

`git diff --check` passed. Index remains empty; no staged snapshot/additions exist to scan. No release branch creation, commit, push, PR or merge was performed because final build and native authorization gates are incomplete. No force operation, reset, stash, clean, duplicate project or worktree was used.

The refreshed local allowlist includes the original 69 paths plus this report (70 paths). Full path/hash evidence accompanies this report below; old handoff hashes are preserved in the initial evidence. Future staging must exclude unrelated Master Report hunks and validate the actual staged snapshot and additions with Trivy before creating the scoped draft PR.

## Owner setup after acceptance and private SMTP approval

Do not execute now. After native/browser acceptance and separately approved real-mail acceptance:

1. Privately configure fresh SMTP credentials using SMTP_HOST, SMTP_PORT (465 or 587), SMTP_REQUIRE_TLS=true, SMTP_USER, SMTP_APP_PASSWORD and MAIL_FROM. Keep the Gmail App Password separate from the TravelGo login password; do not reuse credentials from chat/images.
2. Configure the exact reviewed mutable manifest, runtime roles, private proxy, OTP/Admin HMAC keys and default-off feature flags through private environment configuration. Use a valid HTTPS ADMIN_INVITE_BASE_URL ending in `/admin-invite`.
3. Register/login `[private email]` through the normal application and prove mailbox ownership with delivered OTP. Preserve an existing real account/password; never set verification manually or promote by email string.
4. Obtain the verified user's UUID on the approved target. Privately create an approval JSON with exactly `id`, `project`, `database`, `sentinel`, `userId`, `email`, `approvalReference`, `expiresAt`. Values: id `TASK21.48-AUTH-C-OWNER-BOOTSTRAP`, project/database `hugo_2148_mutable_vps_demo`, sentinel `hugotravel-2148-mutable-vps-demo-v1`, actual UUID, official email, a unique approved reference, expiry within 30 minutes.
5. Set TRAVELGO_OWNER_EMAIL and the absolute TRAVELGO_OWNER_BOOTSTRAP_APPROVAL_FILE privately. From backend, use the exact migrator identity and run `node dist/scripts/provisionPrincipalOwner.js --apply` only after rebuilding and native acceptance. Remove the expired approval artifact afterward under the operator's ownership policy.
6. Re-login with password plus OTP. Verify singleton SUPER_ADMIN, unchanged password, revoked prior session, owner protection, and secret-free audit. No owner provisioning occurs automatically at API startup.

## TASK21.49-B minimum unified Local AI scope

Design only; no new Agent, commercial catalog, synchronization service or database migration was implemented.

The current mutable identity explicitly refuses model flags. GPU stage pins a separate database/roles and loopback Ollama endpoint. `postgresAgentLimits.ts` recognizes smoke/local-demo/GPU identities but has no mutable-profile agent-state role contract. Merely changing DB_NAME or enabling model flags is insufficient and must continue to fail closed.

Minimum reviewed implementation:

1. Define one explicit unified Local deployment identity/approval extension around the existing website database. Review exact sentinel, ledger, role mapping and model activation together; preserve all existing GPU-stage restrictions. Do not copy protected data or change migration25 without separate approval.
2. Bind the existing native hotel tools/read service to a dedicated commercial read-only connection on that same database. Grant only required approved-catalog views/tables, no Auth/owner/invitation data, DML, elevated membership or broad schema grants. Enforce default_transaction_read_only and startup effective-role probes. LLM tools must not inherit the writable website runtime connection.
3. Pass server-authenticated user identity to the existing Agent. Retain consent version, conversation/session ownership, cross-user denial and revocation; never accept client-provided role/owner identity.
4. Extend existing PostgreSQL Agent coordination with an exact separate state role and restricted function execution. Reuse existing consent/session/quota storage and durable model counter; no direct commercial writes. Preserve the durable 24-call cap, 2 model calls/turn and 3 read-only tools/turn.
5. Reuse geographic anchors and existing nativeHotelTools/HotelReadAdapter provenance. Accepted hotel changes must become visible to both website and AI through current approved-state queries. Preserve sourceVersion, asOf/expiry, coordinates, availability UNKNOWN and nonbinding pricing evidence; no fabricated room availability or prices.
6. Review Windows-host Ollama connectivity explicitly. Container loopback does not reach Windows Ollama; an approved host.docker.internal route or constrained internal proxy needs a new exact endpoint contract and host firewall scope. Do not globally loosen GPU endpoint guards or expose PostgreSQL/Ollama publicly. Use environment configuration, model OFF by default and provider readiness/concurrency guards.
7. Test the single chain with isolated synthetic data: Partner creates/edits/submits → Admin approves → public website sees eligible hotel → existing AI tool reads latest approved data; pending/rejected/unpublished hotels excluded. Include unauthorized writes, consent/session isolation, quota persistence across restart and model-off behavior.
8. After separate approval, verify the existing Qwen model/digest and perform real-model acceptance. Preserve `qwen3:4b-instruct-2507-q4_K_M`, digest `0edcdef34593eac1aa2be9c7d06c432dcf81945adca5eca2f27662c18f168ba0`, natural-language orchestration/advisory text, Location Intelligence and multi-turn context. No fixed evaluation answers, model download, context/quota changes, restaurant or flight expansion.

Resource/portability constraints: Windows RAM guard remains 6144 MiB, recommended 7000–8000 MiB free before heavy work. This host did not sustain the guard through native setup. Preserve lockfiles, .gitattributes and exact migration ledger; private environment files, database backup/restore and model installation are separate portability requirements. An IDE is not required for runtime. No 8 GB laptop deployment or Qwen performance claim is made.

## Final verdicts

| Gate | Verdict | Evidence / remaining requirement |
|---|---|---|
| A. FINAL SOURCE BUILD | PARTIAL | Both builds passed; final owner-script correction needs rebuild; scoped snapshot build not established |
| B. SOURCE SECRET SCAN | PARTIAL | Initial 69-path snapshot and entire original archive zero findings; final edits/reports scan blocked |
| C. MIGRATION AND IDENTITY | PARTIAL | Exact source ledger and final-byte upgrade PASS; fresh install failed identity, fix not rerun |
| D. NATIVE ACL | BLOCKED | Fresh target incomplete; SQL02/runtime matrix not reached |
| E. AUTH HTTP | BLOCKED | No current native HTTP acceptance |
| F. PRINCIPAL OWNER | BLOCKED | Static locking fix pending build/native tests; real owner untouched |
| G. ADMIN TEAM | BLOCKED | Current native matrix not reached |
| H. BUSINESS WORKFLOWS | BLOCKED | Current native workflows not reached; harness coverage gaps documented |
| I. BROWSER | BLOCKED | RAM shortfall and no accepted isolated API/database |
| J. STAGED SECRET SCAN | NOT RUN | Index empty |
| K. GIT RELEASE CANDIDATE | BLOCKED | Required gates incomplete; no commit/tree/PR created |
| L. REAL SMTP | NOT RUN | Separate approval and private fresh SMTP configuration required |
| M. UNIFIED LOCAL AI | PARTIAL | Source-grounded minimum scope documented; implementation intentionally deferred |
| N. REAL QWEN | NOT RUN | Explicitly OFF for this task |

Stop for owner review. Resume the remaining closure gates only with adequate resources; TASK21.49-B is the next integration milestone, not a substitute for unfinished authorization acceptance. No LIVE READY claim.

## Final non-report source hashes

These 67 hashes describe final working bytes, including unexecuted fixes; they are not a final scan/build certificate. Report hashes and all 70 paths are in the private final manifest.

| Path | SHA-256 |
|---|---|
| `travelgo/.env.example` | `3dfd5e37db5e04bed4fb773c3679a8b4a32437fa6dfa187eb99631a3b8466025` |
| `travelgo/backend/package-lock.json` | `cb500765840ac8a803dc8dafd3b08c4f7c46064662db52035c48ac4ca6a3b02a` |
| `travelgo/backend/package.json` | `e0a081e3c651e1494b4eec8a9d2cdbe3ab095d6b5c1ee6400e148d247bbc4a7d` |
| `travelgo/backend/scripts/nativeMutableVpsAcceptance.mjs` | `854f167028609397a3e239fda08dcd9b3ca657df5f5dab3d9d51d9bd972c9fc4` |
| `travelgo/backend/scripts/runIsolatedMutableVpsAcceptance.sh` | `504936d247411c09084bfc60cc031343326e86391fb89e98aba9eba6207addd6` |
| `travelgo/backend/src/config/deploymentIdentity.ts` | `23cdd0643cf61d5e7ec293b6cfd62900387ab3e021e5973abd5efa5e0271e3b2` |
| `travelgo/backend/src/config/gpuStageIdentity.ts` | `ec67cefbb2e85d5472b8a95f6aa8b396dd04e5516c3dd0a58d1d3235e030e15d` |
| `travelgo/backend/src/config/localDemoIdentity.ts` | `de90ca66a17917f250eac83bc4dc6bb1fd79999c27e6a6b04206ba9acab7aa93` |
| `travelgo/backend/src/config/mutableVpsIdentity.ts` | `74bdd2de3744fa75ddcea839e945780d0f2237c14ae0b07673f6abdf4df35e33` |
| `travelgo/backend/src/controllers/authController.ts` | `78ba1702e2674a3cf58aaf557e280989cf11642870584c8ab2285eaad07d3df5` |
| `travelgo/backend/src/middlewares/authMiddleware.ts` | `64851eac5b6bd078c73acbe087f4654cfbfc4e96e2fac4be999a8bcd8ea40c93` |
| `travelgo/backend/src/middlewares/errorHandler.ts` | `6161449c9dad86c7482710798c041eeace76298c29c371a28ecf9c69be8fa0dd` |
| `travelgo/backend/src/models/UserRole.ts` | `c6d523829fc7a9263eb6b1e8395279aff22312756c1cd808495564ab6922239e` |
| `travelgo/backend/src/routes/adminRoutes.ts` | `d247797ccd6bfa1387e118ecee7e7ce92db60012b1e3a799a30db94d0755b684` |
| `travelgo/backend/src/routes/adminTeamRoutes.ts` | `7c3285bb2fa9bc627fc4a12786d876ac9bdf2310a471c64806c7fddd68e1887b` |
| `travelgo/backend/src/routes/api.ts` | `0bfab4418f1f8362f14991c42a74229c0d48d8f9e87c9eb0bda7052cd1baa4ed` |
| `travelgo/backend/src/routes/authRoutes.ts` | `b7b9d36a3e3587dac6bf8db27386a9418e794bb08af99a67cb4c2d03478bb35b` |
| `travelgo/backend/src/routes/bookingRoutes.ts` | `f33e8e2678e527e8360b48ffa3f107090e9fe8497a7afedbfaa4a004aeef3964` |
| `travelgo/backend/src/routes/hotelRoutes.ts` | `8a91fada921a1a6accdbeb2919e0892949ba23e9919be34750a555434f4dc919` |
| `travelgo/backend/src/routes/reviewRoutes.ts` | `48692e318f18d42f6ad063ec9457e26157465fd7f9a5162767ce2bafb4cb9501` |
| `travelgo/backend/src/routes/statsRoutes.ts` | `4cd465d84c80e18bb8e980024b828c553b32229866b1c32822484e6b637f1556` |
| `travelgo/backend/src/routes/webFoundationRoutes.ts` | `c5cd73e49973de1c04b671a031f8024a50fb03a64cc642169f49d3406c2e4017` |
| `travelgo/backend/src/scripts/migrate.ts` | `1cf66fe5a93bb7022ab6802ee5bb2d0e5be92531f83831a67c2cb9111a356630` |
| `travelgo/backend/src/scripts/provisionPrincipalOwner.ts` | `ca95989f217c37e932c58c669b9c31a3e5da87264a7218c025d85ab1c250b403` |
| `travelgo/backend/src/scripts/smokeHotelLockMigration.ts` | `1d2635cd2b2cf9f8c8a5abb3656d806804a0528a7604b9c46a22e2f6a7a2eaef` |
| `travelgo/backend/src/server.ts` | `5a44ca53cb87452dbd6099294a1895e860dccb26a2adb28fc7b8025d59585602` |
| `travelgo/backend/src/services/adminTeamMail.ts` | `22b13bbb3606fdedd6312b2e00ed923df1f1034cd4a7533019b3f9573130d1ef` |
| `travelgo/backend/src/services/adminTeamService.ts` | `9571657eccec0d07e94b324dbf17d824466bdd1e660913d8addacb73530267b5` |
| `travelgo/backend/src/services/authOtpMail.ts` | `770fe1ea8f6bc21debb1e6ddcafd0a6afb2627c392402ba75b00875340ec7082` |
| `travelgo/backend/src/services/authOtpPolicy.ts` | `51acfd9c2ce26342249a427379105a99a28733f62fe447485769cf2ddafcf11e` |
| `travelgo/backend/src/services/authOtpService.ts` | `6048008d33f6a4556e87fd8c343f07e62d6fcd43ba3c8863216838917211a0fe` |
| `travelgo/backend/src/services/authService.ts` | `214ca946e3d5e084d8277fd2511b55833899613519e68de1623bc8811a6b46b2` |
| `travelgo/backend/src/services/tokenService.ts` | `ca6a3a2aa99165eacd603508dbf81d90cecb428b0d2e082d11ba878d117bf8a0` |
| `travelgo/backend/src/tests/authOtpPolicy.test.ts` | `5a6ec22dce7152161905c2060ba219599569829bc0cc6466b76e154c16feeb9e` |
| `travelgo/backend/src/tests/deploymentIdentity2142a.test.ts` | `32fa0b30362ff12fef68a7dab92a95f49b0db313665546918a929495fb187434` |
| `travelgo/backend/src/tests/gpuStageIdentity.test.ts` | `f554eb3cecf8d9d4a9c7c12559c3cb354e4e64fc83246165bb2cd69a8e75803b` |
| `travelgo/backend/src/tests/mutableVpsIdentity.test.ts` | `aab4202ffbda7e614e4f3d829a5c2813488434344e1e0e606c85742af62b1b0e` |
| `travelgo/backend/src/types/auth.ts` | `1be468547552310d769a0bc4f4c7cfefac7bc89bd9e75c36e541437eeecb1795` |
| `travelgo/backend/src/web/accountSecurity.ts` | `ad981433b3728fbdde7c4315efbf154ce0f509e648f6fa9937e488e16ddb96f8` |
| `travelgo/database/20261201_geographic_anchors.candidate.sql` | `0170d3d584df26e081d0140a0257a8d68e0915931ad85937f309df4087e44d3c` |
| `travelgo/database/gpu_stage_2144/00_operator_bootstrap.sql` | `850c561e031b289fedfb08fc2809e5428a82919e111fbb3df21034cff81fe3ee` |
| `travelgo/database/gpu_stage_2144/01_operator_extension.sql` | `a124b33eb24e5187ad5a5d28a0559556ad27be666f68a2032ad6ccdfd316cd4c` |
| `travelgo/database/gpu_stage_2144/02_post_migration_acl.sql` | `687ea4d09f5908bd6aeed266bfdaa573016862493ee4e78d1b39ab4872883409` |
| `travelgo/database/gpu_stage_2144/03_model_trial_cap.sql` | `25eb17da70ff74dbc58950a5307d183d2084ff8770d3c5e88ec5c4e55a1f5ed6` |
| `travelgo/database/gpu_stage_2144/04_model_trial_ordinals.candidate.sql` | `cd34c6200c44b7f35331eab05a3d37ab18fbfde0f22bf0159caa2d32afed021b` |
| `travelgo/database/gpu_stage_2144/05_auth_role_acl.candidate.sql` | `cae8993e145e2f7a8d8bba1cb220a88c517deb75cb322216e73721af5ee6fc4f` |
| `travelgo/database/migrations/20261202_23_auth_email_otp.sql` | `93564b02779c2c1323d7c97d4bf2820e668751fcfc0e32301a74ad7c5712bae4` |
| `travelgo/database/migrations/20261202_24_admin_team.sql` | `c9433cb2fde7938dc58f92cc7ad492fcc553c0298273dc1f6078f5873c1920a6` |
| `travelgo/database/mutable_vps_2148/00_operator_bootstrap.candidate.sql` | `67e8620bc03f2c55dc2f52919e010d1cacc8a742a1347465054232c5a7503094` |
| `travelgo/database/mutable_vps_2148/01_operator_extension.candidate.sql` | `4c6a1599d9bd7ef0ab6a6f61a46cce9b09b20fee9d2ba83043fce72640004c9b` |
| `travelgo/database/mutable_vps_2148/02_post_migration_acl.candidate.sql` | `b1a46be2f73095b320977a8428b9c704c0fa979d1c2bda0ade08197c1ce1fd12` |
| `travelgo/deploy/compose.gpu-staging.candidate.yml` | `e30af1a96f8266ef810999e13cc2a86785a3dc044e5145d527490bb943542670` |
| `travelgo/deploy/compose.mutable-vps-demo.candidate.yml` | `9b9f0e901d6a7be04f68c17128c9ad40d9cfacea2ff81fca82f178b90af564b8` |
| `travelgo/frontend/src/components/account/AccountShell.tsx` | `9b725dec9ce311609abdd988d75f1e4d776c47e9a8459cce155a9051ba1e210e` |
| `travelgo/frontend/src/components/account/OtpChallengeForm.tsx` | `d6c6afddbe0abb4ee849a1d9bf4822ed5f7198d19cf6449c3aee28b0bd1c6478` |
| `travelgo/frontend/src/context/AuthContext.tsx` | `e33ecdb37cf8518a6362760eb217e31d824bf5a97162171371d050d1bfa93d67` |
| `travelgo/frontend/src/layouts/AdminLayout.tsx` | `4f104ba433021702e2bdb739a405b8a4b2cce59d6cd452432f1cde612b70dafe` |
| `travelgo/frontend/src/pages/AdminInvitationPage.tsx` | `cb3b622950bd901724d60947190de39117ddc60b171cc359cdada0690af33030` |
| `travelgo/frontend/src/pages/ForgotPasswordPage.tsx` | `1ab157d2ea2f19a5b9492eb7fb854301d24cb60bac9893cb3c0a9211e88e0b7e` |
| `travelgo/frontend/src/pages/LoginPage.tsx` | `b9aa69b55a30a96d982734e1327563a6d5e355ce202991ce31aa6349dfa82899` |
| `travelgo/frontend/src/pages/RegisterPage.tsx` | `341b6ed55e7a9c9ea9cbbf66551b294daa6a776254a8c14c2f6a84ef3072ea4d` |
| `travelgo/frontend/src/pages/admin/AdminTeamPage.tsx` | `ad9cd5cde585b17b87a8056f3ba2344793949fdb1e780d114d37a3fcb48c4fc0` |
| `travelgo/frontend/src/router/AppRouter.tsx` | `10663046074e731ef1b2e34ce1abbe57f7b25ca1012d7789f7fdcaa3e6449e27` |
| `travelgo/frontend/src/services/adminTeamService.ts` | `bf624878eeb7866902ae7d2c864d407ffaaf7589dcb7124c085830fc4d61f485` |
| `travelgo/frontend/src/services/authService.ts` | `37815e980f34d3bba17b0404247451eaf00076491201a4830caf46ac7d173b70` |
| `travelgo/frontend/src/types/index.ts` | `f0a2077b166ee56c4483412be96e6bf216af17a4600202cf837ab1ae0493b54d` |
| `travelgo/frontend/tests/authOtpView.test.ts` | `25807b968940f2c5316c8ed2ccd4b4fd002d58f55299d70d022109c361887c0f` |


## TASK21.49-A-FINAL execution addendum ? 2026-12-04 ICT

This addendum supersedes the earlier blocker status where new native evidence exists. It does not turn the release into PASS.

- Baseline remained local HEAD `08bdd3ece23231e474e87ec3c66337257d309f15`, tree `7c08f35897d966d0c590a7ec72b7f883bebe7b26`, on `release/21.48-hotel-ai-contract`. The Git index stayed empty. Initial FINAL inventory had 144 dirty paths; all 70 prior allowlist paths matched their previous hash. A necessary Hotel identity fix added `backend/src/hotels/postgresStore.ts` to the candidate. All 74 initially unrelated dirty paths were byte-for-byte unchanged at the last check. No release branch, commit, push or PR exists.
- Resource gate opened at 6649 MiB, 133.91 GiB free disk. Backend rebuilt after `FOR UPDATE OF u` with 6682 MiB available, and rebuilt again after Hotel/Team source fixes at 6365/6651 MiB. Linux `npm ci` used the exact backend lockfile in a task-owned volume; Node 22.23.5 and Sharp 0.35.5 loaded on Linux. Windows node_modules were not overwritten. A later native run started at 6473 MiB and completed its 24 migrations; the final check measured **5842 MiB available, 302 MiB below the 6144 MiB guard**, with 143.3 GiB free disk. No more heavy operation was started.
- The runner now uses an owner-labeled disposable network, containers and dependency volume, tests Linux native dependencies, and supports `--fresh-only`. It reused the prior exact-ledger upgrade result rather than rerunning that expensive gate. Fresh isolated SQL00 ? SQL01 ? migrations01?24 ? SQL02 completed in multiple runs. No protected volume or public PostgreSQL port was used. Cleanup left zero task-owned running containers or volumes; the 14 pre-existing containers and protected database services remained intact.
- A concrete source defect was fixed: Hotel startup validation lacked the mutable 24-migration identity. `postgresStore.ts` now checks its exact manifest, row, sentinel, NOINHERIT, membership, ACL and 24-file ledger before allowing the existing writable Hotel runtime. Native group 1 passed after this fix. GPU-stage guards were not changed.
- The native harness was corrected to use actual current Auth routes/status codes, Linux Sharp, true loopback client addresses, a request timeout, separate unrevoked expiry and revocation cases, and an enabled review queue. Previous hanging behavior came from trusting a default export shape without a request timeout. Owner's local .env remains masked. It uses only synthetic accounts and in-memory mail doubles.
- Native group 1 **PASS**: exact target/24 ledger, NOINHERIT, transaction-local Auth/team roles, direct HMAC denials, role/SQL/RLS negative tests. Native group 2 **PASS**: synthetic Principal Owner registration/verified mailbox, expired/missing approval and unauthorized bootstrap denial, concurrent singleton, idempotence, second-owner rejection, password preservation, old-session revocation and owner status. The earlier owner LEFT JOIN row-lock fix was exercised against PostgreSQL. No real owner was provisioned.
- Native group 3 **PASS** in attempt 6 and 7: deferred permission rejection, mail-double failure recovery, manual revocation, independently expired *unrevoked* invitation rejection, wrong recipient, concurrent accept with one winner, replay rejection, `granted_by`, and stale-session invalidation. A real ACL defect was found and corrected narrowly: Team needed a column-scoped `users.updated_at` UPDATE grant plus an RLS policy restricted to ordinary user/partner rows for `FOR UPDATE OF u`. Team cannot update role or password columns. SQL02 changed from its original pinned hash; its current hash is recorded in the final manifest. No historical migration changed.
- Group 4 **FAIL / incomplete**: read surfaces with only VIEW_ANALYTICS returned expected 403 for the other permissions, but the owner PATCH to grant all eight returned HTTP 500, PostgreSQL SQLSTATE `42501`. The exact failing SQL permission was not isolated. An experiment replacing `user_roles FOR UPDATE` with `FOR SHARE` produced the same 42501; the experiment was reverted in source. The last compiled dist still contains the experimental FOR SHARE bytes, so **current source needs a fresh backend build and native rerun**. No broad grant was made to hide the defect. The eight positive checks and remaining Owner/Admin matrix are not PASS.
- Business acceptance after group 4 was not reached. The harness now contains draft Hotel edit/room/image/submit/moderation/public visibility, Trip create/update/ownership and CMS mutations, but these additions have not run to completion. Review moderation state change, actual Booking price/status/history and desktop/mobile browser acceptance remain open. Auth resend/reset/expiry/race/timing and mail-timeout recovery are also not fully covered by the newly executed native groups. Historical results remain historical.
- Final scoped build is **BLOCKED**: the isolated release snapshot was not built, the last source revert is not compiled, and the frontend build from this earlier checkpoint is not a final scoped build. Final current-byte source Trivy scan and staged snapshot/additions scan are **NOT RUN**. The original archive scan is historical and the archive remains stale. Index empty; no draft PR. Real SMTP, unified Local AI implementation and real Qwen remain NOT RUN.

| Final gate | Verdict |
|---|---|
| Resource | BLOCKED: 302 MiB below guard at final check |
| Final scoped backend/frontend build | BLOCKED |
| Fresh migrations and identity | PASS on disposable target |
| Native ACL | PARTIAL: group 1 PASS, full matrix incomplete |
| Auth HTTP | PARTIAL: register/verify/password+OTP demonstrated; remaining security matrix incomplete |
| Principal Owner | PASS for synthetic native matrix only |
| Admin Team | PARTIAL: group 3 PASS; permission update fails 42501 |
| Eight permissions | PARTIAL: negative boundary checked, eight positive checks not reached |
| Hotel/Trip/Booking/CMS/Review | NOT RUN to completion |
| Desktop/mobile browser | NOT RUN |
| Exact final source scan | NOT RUN |
| Staged scan | NOT RUN; index empty |
| Git candidate/draft PR | BLOCKED; no commit/tree/URL |
| Protected data and owner files | PASS for preservation checks |
| Real SMTP | NOT RUN |
| Unified Local AI | NOT RUN; earlier minimum design preserved |
| Real Qwen | NOT RUN |

Stop at the resource guard. The next native action is to identify the exact `42501` SQL operation with classified, secret-free instrumentation on a disposable target, fix only its needed ACL, rebuild the current source and rerun affected native groups. Browser, scoped snapshot, final scans and Git integration follow only if their gates pass. No LIVE READY claim.

Resource recheck before handoff: 5872 MiB available, 272 MiB short of the 6144 MiB guard. No further heavy test was started.

## TASK21.49-A-RESOLVE adaptive-resource checkpoint (2026-12-04 ICT)

Owner replaced the general 6144 MiB development threshold with task-specific guards. The disposable native runner now requires 4096 MiB available and at least 2048 MiB commit headroom; its database identity, ACL, RLS and security checks are unchanged. Initial Windows measurements: 3077 MiB available, 19169 MiB committed of 30026 MiB limit, 13824 MiB pagefile allocated, 407 MiB pagefile peak. Later available RAM was 3442 MiB, still 654 MiB below the native guard. Pagefile peak observed later was 521 MiB. The completed backend build process peak was not sampled, so no peak-RAM claim is made.

The two previous speculative user_roles lock changes were restored before this attempt. A classified 42501 diagnostic was added to Admin Team transactions: it records the failing SQL text with placeholders, the verified effective role and SQLSTATE, without bind values or credentials. The exact failing SQL and missing privilege remain UNCONFIRMED until the disposable native run. Backend TypeScript build PASS on current source; focused mutable identity test PASS 2/2. A fresh 68-file source-only snapshot matched the working tree 68/68 by SHA-256 and Trivy 0.76.2 secret scan found 0 secrets. Private evidence: `.git/task2149a/resolve-source-scan/` and `resolve-source-trivy.json`. The snapshot does not include the newly edited reports and is not a staged scan.

Native PostgreSQL acceptance, frontend build and browser E2E were not started below their respective 4096/4096/5120 MiB guards. Groups 1-3 retain their prior historical PASS; group 4 and later Auth/business cases remain open. No ACL/RLS relaxation, protected DB change, real owner/SMTP/Qwen, stage, commit, push or PR. Not release approved or LIVE READY.

## TASK21.49-A-RESUME targeted Admin and low-memory acceptance (2026-12-04 ICT)

RAM first measured 3785 MiB available, 19254/30026 MiB committed, pagefile current/peak 513/539 MiB. The owner kept Goose Goose Duck and manually freed other application memory; native preflights subsequently measured 4891-5586 MiB. During a sampled backend build, minimum available RAM was 3133 MiB, maximum committed memory 19894 MiB, and maximum pagefile usage 513 MiB; this sampling does not establish a native-process peak. Latest observation: 5482 MiB available, 16101/30026 MiB committed and pagefile peak 553 MiB. Docker/WSL and protected containers were not restarted or stopped.

The disposable exact24 target reproduced Admin PATCH 42501. Classified evidence in `.git/task2149a/resume-targeted-native.log` recorded effective role `vps_demo_team` and the exact failing `SELECT role FROM user_roles WHERE user_id=$1 AND role IN ('ADMIN','SUPER_ADMIN') FOR UPDATE`. The role has SELECT/DELETE but no UPDATE on `user_roles`; RLS is active. Team membership mutations already share the transaction advisory lock. Removed only the redundant row lock in permission change and revoke; no grant, RLS, database identity or migration changed. Targeted groups 1-4 then PASS with exit 0. An additional business 42501 was traced to Sequelize `UserRole.findOrCreate` creating `pg_temp.testfunc` under runtime without a TEMP grant (`InitTempTableNamespace`). Partner approval now uses an atomic `INSERT ... ON CONFLICT(user_id,role) DO NOTHING` inside the existing transaction. No TEMP grant was added.

Current backend TypeScript and frontend `tsc && vite build` both PASS. The final disposable `--fresh-only` native matrix is **ALL_PASS 11/11, exit 0**: exact identity/ACL, synthetic Principal Owner, invitation lifecycle, all eight persisted operative Admin permissions plus deferred/Owner denial and stale session, Partner/Hotel create-edit-media-submit-moderation-publication, Trip ownership/update, CMS mutation/denial, classic Booking transition, verified Review create-hide-republish with unauthorized denial, role-preserving Admin revoke, password reset/replay/session invalidation and generic response shape, and simulated OTP mail-timeout recovery. Private final log: `.git/task2149a/resume-native-final-matrix.log`; it includes persisted-permission and failed-update invariants. The runner removed its labeled containers, volume and network after each run. Historical 22->23->24 upgrade was reused because migration23/24 SHA-256 and exact24 ledger did not change.

The harness fixture was updated to current Hotel address/time/public 409 contracts, Trip `title` response, and supported restaurant Booking input; these corrections did not weaken validation. Review moderation and Auth reset/mail-double checks were added. Current source inventory has 69 scoped paths including `partnerApplicationService.ts`; all 69 snapshot hashes match and Trivy 0.76.2 secret scan found zero findings (`.git/task2149a/resume-current-source-inventory.json`, `resume-current-source-trivy.json`). This is a source-only scan before these report edits, not a staged snapshot/additions scan.

Remaining gates: complete current-profile Auth resend/verify race, exact rate/expiry and response-timing cases not exercised in the 11-group matrix (historical AUTH-B PASS remains historical); desktop/mobile browser acceptance against this exact24 API and PostgreSQL is NOT RUN; exact selectively scoped release snapshot build and staged Trivy scans are NOT RUN. Real SMTP, real Owner provisioning and Qwen remain OFF per owner instruction. Git index is empty; no release commit, push, draft PR or main merge. No LIVE READY claim.

Follow-up within RESUME: the same fresh disposable exact24 runner reached **ALL_PASS 14/14, exit 0** (`.git/task2149a/resume-native-rate.log`), adding concurrent registration verify-vs-resend exactly-one-winner, expired login OTP rejection and exact ten-attempt hourly login limit. Its source and migration bytes were unchanged; only the acceptance harness gained those assertions. The test-only browser hold was prepared but removed unexecuted when RAM fell to 3992-4046 MiB, below the 5120 MiB browser guard; no browser PASS is claimed. Source and report bytes changed after the earlier 69/72-path scans, so those scans are historical until the final candidate rescan. Current-profile email issue limit, timing-side-channel analysis, desktop/mobile browser, scoped release snapshot build and staged scans remain open. No Git release action.

Final RESUME closure check: all 72 candidate source/config/SQL/test/report paths were copied to a private exact-byte snapshot and SHA-256 matched 72/72; Trivy 0.76.2 secret scan found 0 findings. The final report edit is included in a subsequent refreshed scan, recorded at `.git/task2149a/resume-final-candidate-inventory.json` and `.git/task2149a/resume-final-candidate-trivy.json`. This is not a staged scan: Git index remains empty. Latest available RAM was 4480 MiB, 640 MiB below the 5120 MiB browser guard; committed memory 17009/30026 MiB and pagefile current/peak 350/553 MiB. Browser desktop/mobile, current-profile email issue limit and response timing, exact scoped release build, and staged snapshot/additions scan remain open. No commit, push, draft PR or LIVE READY claim.

## TASK21.49-A-CLOSE current-profile Auth and scoped build (2026-12-04 ICT)

The previous exact24 production-source native matrix remains 14/14 PASS; production source, ACL, identity and historical migrations are unchanged. A separate fresh disposable exact24 run of the existing harness added current-profile Auth checks. Reset admission from one IP accepted 20 synthetic unknown-address requests and rejected request 21 with `AUTH_OTP_RATE_LIMIT`; the PostgreSQL rate counter persisted at 20. Registration issued one code and four resends to one synthetic account, then rejected the sixth issue with the same 429. The harness modeled each 61-second cooldown passage by advancing only the disposable challenge fixture timestamp; production cooldown and rate limits were unchanged. A separate synthetic account registered successfully. These two added Auth groups PASS. Private evidence: `.git/task2149a/close-auth-timing-native.log`. Labeled disposable containers, network and volume were removed; protected services were untouched.

The same run measured forgot-password response timing with 10 known and 10 unknown requests per mail-double mode, each on a fresh synthetic account/IP. Median known vs unknown: mail success 29.5 vs 17.6 ms (difference 11.9 ms), failure 29.2 vs 14.5 ms (14.7 ms), controlled 50-ms timeout 85.5 vs 14.7 ms (70.8 ms). Known p95 was 39.5/38.2/102 ms; unknown p95 was 19.8/16.4/20.4 ms. Both account classes returned HTTP 200 and the same public response keys, but the repeated timing separation is an **account-enumeration timing defect**. In the current implementation, known-account requests synchronously create an OTP challenge and await mail delivery, whereas unknown-account requests return after lookup. A correct durable asynchronous mail path requires a separately reviewed design/schema change; migration25 is forbidden in this milestone. No arbitrary delay or unreliable in-memory mail queue was added. Auth timing acceptance **FAIL** and release remains blocked.

An independently scoped build snapshot under `.git/task2149a/close-release-build-snapshot/` used Git baseline commit `08bdd3e` / tree `7c08f35` plus the reviewed candidate overlay; package dependencies came from both exact lockfiles. Backend TypeScript and frontend TypeScript/Vite builds PASS. Focused backend identity/Auth tests 26/26, RBAC script PASS, frontend OTP/Admin view tests 3/3. Private hash manifest `.git/task2149a/close-build-manifest.json` records 69 source path hash `586f43ba5e24c940a624e298002043a47dfdf3da6ae5b10af1df7d9b453793f7`, backend output hash `f5b20180cb78bfb444da734eeec8154806cc4ae32d7529b4afbe74fd4ff4af3a` and frontend output hash `8171145018bcd9446e7c77007bb782850fdfc0c75bd48dc624cdc357c2fc402d`. The snapshot covers the build-relevant tree, not a staged Git tree. Desktop/mobile browser E2E: 0 PASS / 0 FAIL, NOT RUN below the 5120 MiB guard. Latest measured available RAM after native: 4583 MiB; initial CLOSE 4973 MiB, committed 16658/30026 MiB, pagefile current/peak 298/553 MiB. Process peak RAM was not sampled.

Candidate count remains 72 paths, including three existing reports; the refreshed exact-byte source/report scan follows this addendum. Git index remains empty. Exact staged snapshot/additions scans, staged-tree equality and Git integration are NOT RUN because Auth timing and browser gates remain open. No release branch/commit/push/draft PR, real SMTP/Owner/Qwen, protected database write or LIVE READY claim. Historical migration23/24 bytes remain unchanged.

CLOSE scan verification: the final 72-path private candidate snapshot matched working-tree SHA-256 hashes 72/72; Trivy 0.76.2 secret findings 0. Private manifest/scan: `.git/task2149a/close-final-candidate-inventory.json` and `close-final-candidate-trivy.json`. This report addition is included in the subsequent final rescan. The prior preservation inventory had 7 changed hashes, all within the 72-path candidate; noncandidate mismatches 0. Final resource recheck: 4222 MiB available, 898 MiB below browser guard; committed 17306/30026 MiB, pagefile 383 MiB current / 553 MiB observed peak. Seven protected containers remained running, three PostgreSQL containers healthy, and no labeled acceptance resources remained.

## TASK21.49-A-SECURITY checkpoint (2026-12-04 ICT)

The account-enumeration timing defect was the synchronous known-account OTP creation and SMTP send in `/password/forgot`. Existing Review and TravelWeb jobs had incompatible identity and ACL contracts, so narrowly scoped migration25 adds PostgreSQL Auth recovery jobs and worker heartbeat. Migrations01–24 remain byte-for-byte unchanged. Mutable VPS alone applies exact25; legacy exact22 local demo and separate GPU-stage identities retain their prior ledgers. The GPU-stage reset endpoint fails closed with generic 503 until a separately reviewed queue deployment exists. No protected database received migration25.

Both eligible and unknown reset submissions now use durable bounded admission before a generic public response. A separate `vps_demo_auth_worker` with restricted Auth-only membership leases jobs using `FOR UPDATE SKIP LOCKED`, checks current eligibility, and sends mail outside HTTP. It retries with bounded backoff and reuses the same six-digit code after ambiguous SMTP results. The challenge stores only the existing HMAC; the queue stores AES-256-GCM encrypted delivery material with a separate worker key, cleared at terminal state. Terminal metadata expires after 24 hours; active/retained limits are 1000/10000. A missing worker heartbeat, queue failure or capacity failure returns generic 503. Duplicate mail remains possible after ambiguous SMTP acknowledgement; exactly-once delivery is not claimed. Worker key loss or rotation requires an explicit handling procedure before production use. No real SMTP was sent.

Controlled 30 randomized known/unknown pairs per normal, failure and 50-ms timeout mode met the predeclared absolute paired-median 8-ms criterion: +0.9 ms (bootstrap 95% CI -0.4 to +1.1), -0.5 ms (-0.8 to +0.8), and +0.7 ms (-0.7 to +1.0). Cooldown 90 pairs: +1.1 ms (-1.5 to +1.5). Known timeout-versus-normal median shift -0.1 ms met the 12-ms criterion. Earlier failing 11.9/14.7/70.8-ms differences remain above. Worker-unavailable/queue-pressure response shapes were checked, but full timing distributions for suspended/ineligible, queue pressure and worker unavailable were not measured; absolute indistinguishability is not claimed. Private timing evidence: `.git/task2149a/security-queue-final.log`.

Backend and frontend builds passed after the production changes; focused backend 26/26 and frontend 4/4 passed. Fresh disposable exact25 native matrix 14/14 PASS (`security-native-final.log`); upgrade final bytes 22→23→24→25 PASS plus 14/14 (`security-upgrade-native.log`). Targeted queue checks cover retry, lease recovery, expiry, suspension, duplicate/concurrent admission, unavailable worker/DB and generic reset response. A real operating-system worker process restart was not separately tested. Browser desktop and mobile reached registration, verification, password login, invalid/valid OTP, and the asynchronous reset flow. The first browser attempt stopped at a test locator error; the corrected rerun reached synthetic Owner login but got HTTP 429 after shared-IP rate-limit use. Owner/Admin, invitation, Partner/Hotel, Trip, Booking, CMS and Review browser journeys remain NOT PASS. Private logs: `.git/task2149a/security-browser-playwright.log` and `security-browser-playwright-rerun.log`. The browser API, worker and PostGIS containers, dependency volume and both task-labeled networks were removed; protected resources remained untouched.

Release remains blocked by incomplete browser coverage and timing distributions. Current Git index is empty. Exact final source scan, staged snapshot/additions scan, independent final release-tree equality, commit, push and draft PR remain pending as of this checkpoint. No LIVE READY claim, Qwen, real Owner provision, or protected database mutation.

The 78-file candidate copy matched current source SHA-256 78/78. Trivy 0.76.2 source secret scan found zero secrets. Private inventory and scan: `.git/task2149a/security-final-candidate-inventory.json` and `security-final-candidate-trivy.json`. Git staging remains blocked; staged scans were not run.

Final source review found a retry-path defect: a leased job with encrypted OTP material skipped the account-status and token-version check. The worker now rechecks verified account, suspension and matching live challenge/session version before every retry; ineligible jobs clear ciphertext and revoke the challenge. A new disposable test suspended an account after the first controlled mail failure and confirmed the second attempt retired the job without mail. Targeted timing/queue tests PASS (`security-queue-retry-final.log`): 30 randomized pairs per mode gave paired medians +0.6/-0.7/-0.9 ms for normal/failure/timeout, 90 cooldown pairs -1.1 ms, timeout shift -1 ms. All stayed inside the original criteria. Backend rebuilt PASS, then the current-source fresh exact25 full native matrix passed 14/14 (`security-native-retry-final.log`). The prior exact migration upgrade bytes remain unchanged and its PASS evidence still applies.

The browser spec was reordered to exercise Owner first on a new target. Its next disposable hold expired after ten minutes before Playwright started; all labeled resources were automatically removed. A subsequent browser preflight measured 4467 MiB available, below the unchanged 5120 MiB browser guard, so no third browser test was started. The latest resource sample was 4982 MiB available and 16335/30026 MiB committed, with pagefile use 2.1% and observed peak 4%. Browser coverage and timing-condition gaps still block staged release work. No application was closed to free memory.

The existing private baseline-plus-candidate build snapshot was refreshed with all 78 current candidate paths and matched 78/78 hashes. Its backend TypeScript and frontend TypeScript/Vite builds PASS from the preinstalled exact lockfile dependencies; the backend produced 339 files and frontend 272 files. Private artifact and lock hashes: `.git/task2149a/security-build-manifest.json`. This is a source/build snapshot, not a staged Git tree. Final 78/78 source hashes and Trivy 0.76.2 zero-secret scan were refreshed after the retry fix; staged snapshot/additions scans remain NOT RUN because the release gates are open.

A final browser retry began above the 5120 MiB threshold (5178 MiB), but available RAM fell to 4656 MiB before the browser gate after disposable migration25 setup. The runner exited 86 and removed all task-labeled resources. No browser tests were started in that retry; the previous desktop/mobile results remain partial. Private preflight log: `.git/task2149a/security-browser-hold-fourth.log`.

## TASK21.49-A-FINALIZE source-only checkpoint (2026-12-04 ICT)

The 78 previously scanned candidate paths still matched 78/78 hashes at the start of FINALIZE. HEAD remained `08bdd3ece23231e474e87ec3c66337257d309f15` on `release/21.48-hotel-ai-contract`, index empty; noncandidate preservation mismatches 0. Available RAM was 2800 MiB, committed 20517/30026 MiB, pagefile 9.9% (observed peak 10.1%). The owner chose to keep applications open. No native or browser test was started below guard.

The acceptance runner and native harness now have an unexecuted, bounded browser-fixture mode that initializes disposable exact25 PostgreSQL, API and Auth worker, verifies readiness and immediately invokes one Playwright project/batch; it skips the previously repeated full native load matrix and cleans task-labeled resources on exit. A new Group B browser spec covers synthetic Owner/Admin invitation, eight operative permissions, two deferred denials, replacement, revoke, session invalidation and Owner protection. Existing Auth browser spec is selectable as a separate batch. Browser source discovery lists both desktop and mobile cases. Request count per Group B batch is planned below the unchanged per-email issue limit: fixture setup one OTP login per synthetic Owner/Admin, browser Owner three logins and Admin two. No rate limit or proxy guard was changed. These browser cases are **NOT RUN**, and Partner/Hotel, Trip, Booking, CMS and Review browser cases remain open.

The source-only remaining-security branch defines 30 randomized paired samples for suspended/ineligible, worker unavailable and queue pressure with the original absolute paired-median 8-ms criterion. It also coordinates a real restart of only the labeled disposable Auth worker while PostgreSQL stays running, checking pending-job durability, heartbeat/readiness, eligibility, retained OTP and terminal ciphertext cleanup. Syntax checks passed; these tests are **NOT RUN**. The new harness/test path makes the prior 78-file candidate inventory and Trivy scan stale for a final release snapshot; current candidate count and exact hash/scan must be refreshed when the 3072 MiB Trivy gate is met.

Worker key handling reviewed: keep the old AES-GCM key until every job containing encrypted code has completed or expired before rotation. If the key is lost, encrypted codes cannot be recovered; stop worker admission, retire affected jobs and revoke matching challenges using an approved operator procedure, then restart with a new key and require users to submit new recovery requests. Do not attempt to decrypt with the OTP HMAC key. No key was rotated and no protected database was changed. Native restart evidence, remaining timing distributions, full desktop/mobile business coverage, staged scans and Git release remain mandatory blockers. No LIVE READY claim.

The focused restart harness was extended to check unchanged OTP HMAC across a real worker restart, token-version invalidation, three-attempt retry bound and ciphertext clearing; it remains unexecuted. A new Admin browser spec brings the provisional candidate set to 79 paths. Its syntax/type discovery passed, and the refreshed 79/79 candidate copy had zero findings in Trivy 0.76.2 before this final report line. No production source or lockfile byte changed in FINALIZE, so the prior exact scoped build remains applicable. Git index remains empty.
