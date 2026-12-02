# TASK21.48-D — Final Git release integration

01/12/2026 ICT. **Git release integration: PASS. Native staging/GPU runtime: NOT RUN.** Owner authorized exact release-branch push, PR creation and conditional GitHub PR merge. No force push, direct push to main, admin override, image build/scan/publish, SQL apply, model activation, VPS or deployment occurred.

## Exact candidate and checks

| Check | Result |
| --- | --- |
| Remote baseline before push/merge | `origin/main = 6b65a7d2d56158ba6c6cf6b31cb9d10932fca0c4`. Local candidate HEAD `fa89034b629819c8a3cf9c6b063d0dd692fe0499`, tree `11bbd014813ba274333857a136f23c05db1d6529`. Git merge-base confirmed baseline ancestry. |
| Exact three commits | `a3c3f88513be1499f6f645b9e8607d574435d95e` (source) → `47964708515519e82baa62097eda38f8ce4bd650` (A/B/Master docs) → `fa89034b629819c8a3cf9c6b063d0dd692fe0499` (C report). PR lists exactly these three in that order. |
| Exact changed-file scope | **10 files:** six approved backend source/config/test and optional Compose paths; A/B/C reports plus Master Report. GitHub PR file list and local committed diff agree. No binary, unexpected path, private approval artifact, credential file or migration was included. |
| Committed-delta security | `git diff --check` PASS; focused committed-patch pattern scan found **0** obvious private-key/credential patterns and **0** sensitive filenames. This targeted scan is not a new Docker image secret/vulnerability scan. Existing API MEDIUM `CVE-2026-41907` in transitive `uuid 8.3.2` remains tracked; call-path reachability unknown. No unresolved HIGH/CRITICAL finding was reported in the prior TASK21.47-B images, but its API image acceptance does not transfer to new source. |
| Migrations and SQL | **22/22** migration SHA-256 hashes match the clean release checkout; prepared `03_model_trial_cap.sql` has no committed delta. Nothing was applied to any database. |
| Offline evidence inherited from exact source | TASK21.48-C fresh TypeScript build PASS and **47/47** focused offline/simulated tests PASS. Source commit `a3c3f885` is unchanged in this PR. Native PostgreSQL or real Qwen acceptance is not inferred. |
| GitHub policy | `main` protection required PR; force pushes disabled. Required status checks: none configured. Required approving reviews: 0. No active rulesets were returned. PR was `MERGEABLE/CLEAN`, with no status checks reported, immediately before merge. No protection override was used. |

## Remote branch, PR and merge receipt

- New remote branch `release/21.48-qwen-stage-wiring` was created at **exact** candidate `fa89034b629819c8a3cf9c6b063d0dd692fe0499`; no existing release branch was overwritten. It remains present.
- [PR #4](https://github.com/conghuy62324-design/DACN/pull/4) targeted `main`, described the default-OFF model/Worker state, persistent 24-call admission, offline evidence, image handoff and native blockers. GitHub reported 3 commits, 10 changed files, base `6b65a7d`, head `fa89034`, and clean mergeability.
- GitHub PR merge used the **merge-commit** method with the approved head SHA as an API guard. Merge commit: **`04948c7f1e4bc436831bb69a368b049494cfeebc`**.
- Post-merge read-back: `origin/main = 04948c7f1e4bc436831bb69a368b049494cfeebc`; merge parents are **`6b65a7d2d56158ba6c6cf6b31cb9d10932fca0c4`** and **`fa89034b629819c8a3cf9c6b063d0dd692fe0499`**. Remote main tree is **`11bbd014813ba274333857a136f23c05db1d6529`**, exactly the approved candidate tree. The three approved commits are reachable through the second parent. PR state is merged/closed.

No local fetch, checkout or merge was used to move the active DACN branch. It remains `release/21.46-local-ai-gpu-stage` at `fa89034b629819c8a3cf9c6b063d0dd692fe0499` with the same candidate tree. The TASK21.48-D report and Master update are **local documentation only** and are not part of PR #4; no follow-up PR was created for this receipt.

## Owner data and demo preservation

The 64 pre-existing modified/untracked DACN files outside the committed candidate retained their SHA-256 hashes from the start through the merge check (**64/64**); active dirty files were not used as the remote candidate. `DACN_RELEASE_2147` and `DACN_WEB_REVIEW` remain intact. Seven existing demo/protected containers were running at the final read-only check, and demo/protected PostgreSQL containers were healthy. `https://demo.localhost:18445/` returned HTTPS **200** when the hostname was explicitly resolved to loopback with TLS verification retained. Ordinary browser hostname resolution was not verified in this task. Container uptime at this check was about 14 minutes; no uninterrupted-uptime or row-by-row database-equality claim is made. No protected service was restarted by this task.

## Image and runtime handoff

**API:** build and scan a new `linux/amd64` image from the exact integrated remote revision `04948c7f`/tree `11bbd014`; refresh the scanner vulnerability database, check secrets, OS/library findings, architecture, labels and runtime contents. The TASK21.47-B API image `55f2a0a7481e29f581788f57bf1d797adcd9cc4eb5ed50adb021d805e8de8e91` belongs to the previous source and is not accepted for the new API. Keep the MEDIUM uuid advisory visible.

**Frontend/gateway:** owner-approved component provenance permits consideration of exact prior immutable identities `47ce734a36a01f782e44b3eedf674da1ee3a096de2de5f11e5834274890fea40` and `97f9e38967718d8ad5352bdbb774f7c848b672262dcd59f1f641ee8f5b3eb685`. Their frontend subtree, Dockerfile stages/base digest declarations, lockfiles, shared build inputs, frontend build arguments, gateway template and runtime gateway configuration were unchanged by this 10-file delta. Their original source revision/tree labels remain **`6b65a7d`/`ed5c14d`**; do not relabel them as new builds. Verify immutable image/config identities and refresh security scans before deployment. Rebuild either component if equivalence or scan freshness cannot be demonstrated.

**PostGIS/Ollama:** exact base image digest review and separate security acceptance remain open. No image was built, rescanned, published or transferred in this task.

**Native blockers:** no owner-selected GPU host, no named staging database or effective ACL/SQL-cap/restart evidence, no GPU passthrough, no real Qwen inference or authenticated staging HTTP. Qwen and Review Worker remain OFF. Next authorized direction is GPU host provisioning and acceptance, then native staging gates. **Not LIVE READY or Production Ready.**
