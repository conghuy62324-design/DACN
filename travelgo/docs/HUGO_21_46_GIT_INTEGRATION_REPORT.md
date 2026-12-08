# TASK21.46 — Controlled Git integration checkpoint

30/11/2026 ICT. Release candidate has been pushed for review as **draft PR [#3](https://github.com/conghuy62324-design/DACN/pull/3)**. It has not been merged or deployed. This execution report is local only and is outside the approved 57-file package.

## Git identity and exact scope

- Repository: `https://github.com/conghuy62324-design/DACN.git`.
- Local and remote `main` baseline: `7312c5f376e30e59cb1dad8274606a3fb9edb39f`; baseline tree: `3dd34ff28fd5493a3c7b1405c238baf05fbf6068`. No main push or rewrite occurred.
- Branch: `release/21.46-local-ai-gpu-stage`, created from that baseline. Remote branch head and PR head both equal `c780b12c2f1e535c151793b436c0a752902494d0`.
- The 57 approved paths and individual Windows worktree SHA-256 values matched `travelgo/docs/evidence/task2145-release-manifest.json` before staging. Groups: 48 source/guards, 4 prepared staging SQL, 5 sanitized docs. Baseline-to-candidate diff is exactly 57 paths, with no extra/missing path, deletion or binary artifact. Git index is empty after commits; other owner worktree changes remain on disk.
- Approved Windows worktree source/SQL fingerprint: `26568cac965d187f254f067bc791c858300d830ebcef55ea505ca8008aaafeeb`. Documentation fingerprint: `4e87680107ba006df3a026db0428dfa11365ed964be15305a43a90bb12a5c7a3`.
- Git `core.autocrlf=true` normalized CRLF to LF in 20 approved files. Every committed blob was compared with its approved raw bytes and, where needed, the exact CRLF-to-LF conversion; **zero other byte differences**. Portable committed-blob source/SQL fingerprint: `6c94add01409064230e2a9ee8ad6eb4047bec571e0d78c8919f661e3cc0193ec`; documentation fingerprint: `4cf551a3cc3c13378b0bf8e9740b4b94d1f9603b2d5f6ecee5a4fae2c2a76d55`. The final Git tree below is the authoritative committed identity.

| Group | Commit | Tree | Files |
| --- | --- | --- | ---: |
| `feat: consolidate local AI improvements and staging identity guards` | `46a08d55ba06e457359151f0fb19c97fd06090e9` | `f3447df18630ae3e23c43dae61b1adbc10b1d593` | 48 |
| `chore: prepare isolated GPU staging bootstrap and privilege boundaries` | `bc1916b80a28e6a664c90e30c2ded2b83bf76444` | `fb516004c9736786809763b880f9c80bf60921d6` | 4 |
| `docs: record GPU staging release review and deployment gates` | `c780b12c2f1e535c151793b436c0a752902494d0` | `ed5c14de29d019b8c34f93e36106c66a9ed7488f` | 5 |

Final candidate tree: **`ed5c14de29d019b8c34f93e36106c66a9ed7488f`**. `git diff --check` passed. The original 22 migration files are unchanged; ledger/checksum verification remained 22/22, including migration 22 SHA-256 `915f18550888e8ea2e43bf6875318114027dc84437f5e70df58095cf87070d7f`. Historical TASK21.44 manifest was retained. The four ignored TASK21.42 workspaces, `DACN_WEB_REVIEW`, local launchers, private checkpoints, credentials and database/volume artifacts were not staged or removed.

## Security review and PR

- Trivy **0.76.2** scanned exact byte-identical copies of all 57 approved worktree files and reconstructed committed blobs with `fs --scanners secret --offline-scan --skip-db-update --skip-java-db-update`: **0 secret findings**, exit 0 in both scans.
- Gitleaks **8.30.1** scanned the same copies with redaction: **0 findings**, exit 0 in both scans. No private source was uploaded. The unchanged historical generic-key test-fixture false positive outside the release delta retains the TASK21.45 disposition; these delta scans do not assert that all Git history is clean.
- [Draft PR #3](https://github.com/conghuy62324-design/DACN/pull/3), `HuGo Travel: AI improvements and isolated GPU staging readiness`, is OPEN/DRAFT against `main`; GitHub reports base `7312c5f376e30e59cb1dad8274606a3fb9edb39f`, head `c780b12c2f1e535c151793b436c0a752902494d0` and 57 files. The PR describes Messenger UI, consent, 15-minute inactivity timeout, Vietnamese date/context/origin/destination fixes, Conversation integration, Native Hotel, isolated staging identity/read-only UI, prepared SQL, offline 29/29, scans and pending gates.

## Runtime and release gates

- Existing local demo remains ONLINE at `https://demo.localhost:18445/`; `STATUS_HUGO_LOCAL.ps1` reported website/API HTTP 200 and demo PostgreSQL healthy. Agent Core and Native Hotel are ON; Conversation is ON as an unaccepted trial. Decision, Planning, Cost, Qwen and Review Worker remain OFF. Five synthetic accounts and current booking/trip/consent data were retained. No demo rebuild/recreate, database reset or volume cleanup occurred.
- New candidate API/frontend/gateway image builds and image/OS vulnerability scans are **NOT RUN**; no source-matched image digests exist. Prior image evidence is not evidence for this tree.
- The four staging bootstrap SQL files are **prepared only, not applied**. No staging database or stack was created. Effective PostgreSQL ACL, migration/bootstrap and native Agent coordination acceptance are **NOT RUN**. Staging Hotel UI is read-only; HotelStay writes remain OFF.
- Qwen actual calls: **0**. Review Worker actual jobs: **0**. Native model trial counter, restart/cancellation and Worker role/job acceptance remain pending. Qwen provider is not yet connected to the native trial cap.
- Authenticated Agent POST remains `BLOCKED_POLICY`; advanced-module and combined runtime acceptance remain incomplete. Offline 29/29 does not establish runtime PASS.
- No PR merge, main push, staging execution, VPS/domain purchase or public deployment. This is a reviewable release candidate, **not LIVE READY**.
