# TASK21.44 — clean release candidate and GPU staging package

30/11/2026 ICT. **PACKAGE FOR OWNER REVIEW — NOT DEPLOYABLE, NOT PRODUCTION READY.** Local demo: `https://demo.localhost:18445/`. No Git staging/commit/push/merge, staging stack/DB/SQL, Qwen call or Worker activation occurred.

## Exact baseline and package

`main` HEAD is `7312c5f376e30e59cb1dad8274606a3fb9edb39f`; Git tree is `3dd34ff28fd5493a3c7b1405c238baf05fbf6068`. No tracked source or migration file was deleted. The explicit future Git **delta allowlist** contains **39 files** (21 backend, 4 frontend, 8 tests, 3 evaluation, 2 deployment, 1 `.gitignore`) with SHA-256 fingerprint `4df25a21799dd979a393ea1e2d9063bfd5fa4d66fa9121c064940d6f4082782e`. Every exact path/hash is in [allowlist](HUGO_21_44_RELEASE_FILE_ALLOWLIST.md) and [machine manifest](evidence/task2144-release-allowlist.json). The index was not staged. This delta does not include this report or other documentation; owner may approve a separately sanitized documentation group.

Four exact TASK21.42 local workspaces remain Git ignored and on disk. Exclude their private credentials, account guide, TLS keys, checkpoints, DB archives, tarballs and copied historical evidence. Exclude local demo SQL 23/24 from GPU staging migrations. Three local launchers remain untracked and local-only pending portable review. `git ls-files --others --exclude-standard` now shows 70 nonignored paths, including the candidate reports; none was staged.

`travelgo/.dockerignore` is an allowlist-style Docker context restriction for backend/frontend package files, source, public assets, migrations and select deploy files; it excludes root task workspaces, docs/evidence, env files and node_modules. Docker build context must be `travelgo/`, never DACN root. **Context contents and final image layers still require inspection after an actual build.** `deploy/Dockerfile` now removes compiled `dist/tests` and `dist/evaluation` from the API runtime image, and exposes `org.hugo.frontend.hotel_ui` as an image label for build-profile verification. No runtime service was recreated by this source edit.

## Secret and dependency findings

No approved secret-scanner binary or cached Trivy image was available in this session. The previous 41-file Trivy 0.76.2 result is **not evidence for this 39-file delta**. A read-only, path-only heuristic search across all 39 allowlisted files found **0 matches** for PEM private-key headers, credential-bearing PostgreSQL URLs, JWT-like literals, Windows user-home paths and quoted secret assignments. The heuristic is not a full secret scan; **Git integration remains blocked until an approved scanner checks the exact candidate**. It did not inspect excluded private artifacts or print values. New report/Compose documentation must be included in a final scan if approved for Git.

Current `npm audit --omit=dev --json` returned backend **2 moderate** (`sequelize`, `uuid`) and frontend **2 moderate** (`react-router`, `react-router-dom`); each has **0 high / 0 critical**. These match the prior moderate-only baseline in count, but exact advisory/version remediation has not been approved. No dependency upgrade was made. **Image/OS vulnerability scan NOT RUN** for new digests; no zero-vulnerability claim.

## Hotel build and static Compose validation

Frontend source gates Hotel pages, Partner management and Admin layout on `VITE_HOTEL_DOMAIN_ENABLED`. Runtime backend flag cannot alter a built SPA. A local production frontend build with `VITE_HOTEL_DOMAIN_ENABLED=true` **PASSED** (`tsc` and Vite); the generated Hotel Management chunk lacked the disabled-module branch text. The proposed image build uses `--build-arg DEMO_HOTEL_UI=true`, then checks label `org.hugo.frontend.hotel_ui=true`. Production Dockerfile default remains `false`; the running demo image was not rebuilt. Backend candidate sets Hotel read `true`, Native Hotel `true`, HotelStay write `false`; these flags are **configuration intent** until the staging identity guard is implemented.

[GPU staging package](HUGO_21_44_GPU_STAGING_PACKAGE.md) specifies the new project/DB/sentinel/roles and the [static Compose candidate](../deploy/compose.gpu-staging.candidate.yml). `docker compose config --no-interpolate --no-env-resolution --no-path-resolution --quiet` passed. A second config render with nonsecret placeholders confirmed six services; backend shares Ollama's namespace, gateway upstream is `ollama`, no DB/Ollama/API host port is declared, Qwen/Worker default OFF. Gateway binds a private loopback port by default. **No network or staging container was created.**

**Deployment blocker:** source guards for migration, Hotel read and Agent coordination do not yet accept the proposed isolated `gpu-stage-2144` identity. Current source requires older exact smoke/demo or production sentinel/roles. The Compose is intentionally fail-closed and must not be run until new exact staging guard and negative tests are reviewed. Do not copy the demo sentinel, rename SQL 23/24 mechanically or weaken production checks.

## Migration and model/Worker gates

Migrations 01–22: **22/22 working-file Git blobs match `HEAD`**, no migration diff. Migration 22 SHA-256 is `915f18550888e8ea2e43bf6875318114027dc84437f5e70df58095cf87070d7f`. The sorted `filename SHA-256` ledger fingerprint is `c0831cd8a990aa60ef3aa7a98e8ddc612f88f86b1f78f86e36abfeb959b833b2`. No migration or SQL extension was applied.

Qwen exact model/digest/context/concurrency remain the prior candidate, OFF. No model download/call. The 24-call cap and Worker role SQL files are **demo-only prepared designs**, not applied to any DB. Staging equivalents need exact target, least-privilege effective ACL, real PostgreSQL atomic cap/concurrency/restart evidence, provider fencing/cancellation, and Worker published-review attribution/invalidation/retry/heartbeat. Prior fake-query tests are not native PostgreSQL acceptance. Authenticated Agent POST remains `BLOCKED_POLICY`; Conversation is ON trial without runtime PASS, Decision/Planning/Cost OFF.

## Verification and image status

- Backend/frontend TypeScript and targeted guard/timeout tests were PASS in TASK21.43; no TypeScript source changed afterward in this task. The fresh frontend Hotel-ON production build passed. `git diff --check`, allowlist hashes, migration blobs and static Compose config were checked in this task.
- Docker Linux Engine was initially stopped. Docker Desktop was started using the existing installation to preserve the local demo; existing containers restarted, without Compose staging. Immediately after restart Windows free RAM was **1.04 GiB**. This is insufficient prudent headroom for a new multistage Docker build while preserving the demo. **API/frontend/gateway image builds NOT RUN**; index/manifest/config digests, sizes and exact image contents **do not exist yet** for this candidate. Trivy image scan **NOT RUN**. No global prune or container cleanup occurred.
- Resource values are transient observations, not Qwen preflight. The 6 GiB model gate was not considered passed. Final `STATUS_HUGO_LOCAL.ps1` check: four demo containers UP, Postgres HEALTHY, website/API ONLINE HTTP 200 at `https://demo.localhost:18445/`; Agent Core ON, Qwen OFF, Review Worker OFF.

## Proposed commit groups and one owner review decision

1. **Source and guards:** the 39-file allowlist, with a separately reviewed staging identity implementation before calling this a runnable release package. This group includes `.gitignore`, application/frontend source, tests/evaluation and deployment candidate.
2. **Sanitized documentation:** these three TASK21.44 documents and the path/hash manifest, plus only explicitly selected prior reports if wanted. Re-scan the exact doc set for private paths, host IDs and credentials before Git inclusion.

Owner approval before any Git action should identify the exact file/hash manifest and commit groups, allow an approved secret scan, and decide the new staging identity/roles/SQL design and image build window. No blanket `git add .` or `git add -A`. Separate approval is required for any host/database provisioning, migration, Qwen/Worker trial or public deployment. Recommended next technical task: implement the exact staging identity guards and native negative tests, then rebuild/scan candidate images when Docker/RAM headroom allows. Local demo and prior verdicts remain intact.
