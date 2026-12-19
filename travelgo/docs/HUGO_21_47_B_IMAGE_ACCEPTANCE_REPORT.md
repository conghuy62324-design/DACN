# TASK21.47-B — Final image build and security acceptance

01/12/2026 ICT. **Verdict: PASS for the three source-matched release images, with one documented MEDIUM dependency advisory.** This is image acceptance only: no staging database, SQL apply, stack run, Qwen/Worker activation, VPS or public deployment occurred. The prior `BLOCKED_RESOURCE` preflight was superseded after the owner freed RAM.

## Provenance and resource gate

- Clean detached checkout: `C:\Users\Danh\Downloads\HCH\DACN_RELEASE_2147`; HEAD `6b65a7d2d56158ba6c6cf6b31cb9d10932fca0c4`; tree `ed5c14de29d019b8c34f93e36106c66a9ed7488f`; `git status --porcelain` empty before and after. Remote `main` still equals that merge commit. The 22 migration SQL files remain in the merged tree unchanged; migration 22 SHA-256 is `915f18550888e8ea2e43bf6875318114027dc84437f5e70df58095cf87070d7f`.
- Before building: Windows RAM **5.41 GiB free / 15.82 GiB total**, C: **155.19 GiB free**; Docker Linux Engine 29.8.2, `x86_64`, **12 CPUs**, Docker VM memory limit **7.67 GiB**; Compose v5.5.1. The 6–8 GiB in the brief was a planning range, not a benchmarked hard minimum. Sequential builds were admitted with live RAM/demo checks. After API: ~4.74 GiB free; after frontend: ~4.10 GiB free and 154.94 GiB disk free; after gateway: ~4.18 GiB free. All build exits were 0; no OOM was reported.
- Build context was exactly the clean checkout's `travelgo` directory. `.dockerignore` excluded private workspaces, `.env*`, `node_modules`, backend tests and offline evaluation. Build logs show API context **1.84 MB** and frontend context **15.62 MB**. Release-specific tags were used; protected demo image tags were untouched. No image was pushed.

| Target and tag | Build | Docker local image ID / OCI index SHA-256 | Image manifest SHA-256 | Config SHA-256 | Size | Platform |
| --- | --- | --- | --- | --- | ---: | --- |
| API `hugo-2147b-api:6b65a7d` | PASS | `55f2a0a7481e29f581788f57bf1d797adcd9cc4eb5ed50adb021d805e8de8e91` | `61db8c787e836ce4afebaa7bd2d756f779fec753db70aff3058daa6b51d862ba` | `cb6a5b62be0cce93d1e726017079706a8f61d0adab83d81b5508852e0e6a0ec2` | 320.4 MiB | `linux/amd64` |
| Frontend `hugo-2147b-frontend:6b65a7d` | PASS | `47ce734a36a01f782e44b3eedf674da1ee3a096de2de5f11e5834274890fea40` | `75af93bf34b6c40983ed31ada8f5cd803ccf054413ce8423c8441b3bb1137860` | `246871e132e622581c24f309ff7b2544c40012ef960e242fa4e1f5a233db119c` | 129.5 MiB | `linux/amd64` |
| Gateway `hugo-2147b-gateway:6b65a7d` | PASS | `97f9e38967718d8ad5352bdbb774f7c848b672262dcd59f1f641ee8f5b3eb685` | `7d2fce85c93f1649d063941db2503d1ccde7bf243e3afa38daf340bb2d3803b2` | `f65295ede87a735eb9bf001ac0290cf29c7319300510b66b8554e90fc8d96dda` | 100.6 MiB | `linux/amd64` |

Docker's local `RepoDigests` contain names with the same index SHA-256 values, but these images were **not published**; these are local content identities, not verified registry receipts. Build logs also recorded attestation manifests. Every image has source revision/tree labels equal to the approved merge/tree. Frontend was built with `DEMO_HOTEL_UI=true` and `GPU_STAGING_READ_ONLY=true`; inspected labels `org.hugo.frontend.hotel_ui=true` and `org.hugo.frontend.staging_read_only=true` both match.

## Runtime contents and image configuration

Merged runtime filesystem was inspected by creating temporary **unstarted, network-disabled** containers, exporting their filesystems and removing only those temporary inspection containers. API: 5,619 files, `dist/server.js`, exactly 22 migrations, no compiled `dist/tests`, `dist/evaluation` or application source tree. Runtime dependency versions sampled: `sequelize 6.37.8`, `express 4.22.3`, `pg 8.23.1`, transitive `uuid 8.3.2`. API runs as `node` with `node dist/server.js`. Frontend: 1,250 files, expected `index.html` and 180 JavaScript assets; built assets contain the GPU staging read-only notice. Gateway: 978 files, Nginx base runtime; the staging gateway template is a separate reviewed Compose bind mount and was not started here. Frontend/gateway use the Nginx image default user/entrypoint and `nginx -g 'daemon off;'` command.

Filename inspection found **0** `.env`, private workspace, `.git`, TLS private-key, database dump or backup files in the merged runtime filesystems. Image history and configured environment names showed no secret-value patterns; Trivy image/config secret scan below found 0 secrets. This inspection does not prove absence of every possible secret string, and no secret values were printed. The temporary runtime export tar files and scanner JSON/logs are local `%TEMP%` artifacts, outside Git.

## Fresh image security scan

Trivy **0.76.2** vulnerability DB v2 was refreshed before image scanning and refreshed again after the later Windows restart. Final DB: `UpdatedAt=2026-12-01 01:08:25 UTC`, `NextUpdate=2026-12-02 01:08:25 UTC`, `DownloadedAt=2026-12-01 02:48:10 UTC`. The final scan used the exact Docker image IDs above, `--image-src docker`, OS and library vulnerability scanning, filesystem and image-config secret scanning, offline analysis and the refreshed DB. All three scans exited 0 and produced nonempty JSON results.

| Image | Secret | OS HIGH/CRITICAL | Library HIGH/CRITICAL | Other findings |
| --- | ---: | ---: | ---: | --- |
| API | 0 | 0 | 0 | **1 MEDIUM** library finding |
| Frontend | 0 | 0 | 0 | 0 |
| Gateway | 0 | 0 | 0 | 0 |

API residual advisory: **CVE-2026-41907**, `uuid 8.3.2` (transitive via Sequelize), MEDIUM; scanner lists fixed versions `11.1.1`, `12.0.1` or `13.0.1`. Reachability through this application's use of Sequelize is **not established**. It is recorded as a nonblocking MEDIUM under this task's no-unresolved-release-blocking finding criterion, not suppressed or silently fixed. A dependency compatibility and call-path review belongs to a separate source change. No HIGH or CRITICAL finding remains in these images. Source-only Trivy/Gitleaks evidence from TASK21.46 was not substituted for these image scans.

## Demo preservation and scope limits

After **each** build, `STATUS_HUGO_LOCAL.ps1` reported website/API HTTP 200 and demo PostgreSQL healthy; container inventories before and after the build sequence showed the same seven original demo/protected IDs. A later Windows host restart at **01/12/2026 09:40:55 ICT** reset container uptime without changing their IDs or reporting OOM. The agent did not initiate that restart; its cause and any brief availability gap are outside the evidence. After restart, the same images/IDs persisted, all seven containers were running, demo PostgreSQL and protected DB containers were healthy, and `https://demo.localhost:18445/` still returned HTTP 200. This proves current service/data-volume attachment and identity preservation, **not uninterrupted uptime or a row-by-row database equality check**. Agent Core ON; Qwen and Review Worker OFF.

After the host restart, Windows RAM was **2.64 GiB free**, then fluctuated between **1.45 and 1.75 GiB free** at final checks; disk was about **141.73 GiB free**. The disk change from preflight was observed but not attributed to these builds; Docker-reported image/build-cache growth was much smaller. The current low RAM is a blocker to additional local build or runtime work, although the completed image scan evidence remains valid. No Docker prune, protected container/image/volume deletion, DB reset, application source edit, Git commit/push or staging deployment was performed. The release checkout remains clean and remote `main` unchanged.

**TASK21.48 readiness:** three release images and image security inspection are complete with one documented MEDIUM advisory. Staging PostGIS image selection, effective PostgreSQL ACL, bootstrap/migration, native Agent coordination, model cap, Qwen inference, Worker jobs and authenticated staging HTTP remain separate gates. A named GPU host and explicit target/bootstrap authorization are still required. Do not call the system LIVE READY or Production Ready.
