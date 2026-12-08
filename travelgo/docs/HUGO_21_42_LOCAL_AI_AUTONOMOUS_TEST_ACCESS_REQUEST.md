# One access request for TASK21.42 autonomous runtime acceptance

30/11/2026 ICT. The owner has authorized sequential testing of four advanced modules in the existing local demo, but the execution route remains blocked by tool policy. This request is for **tool-level access**, not another chat-level approval of project scope.

## Exact blocker

The previous `exec_command` that attempted to read synthetic credentials from the Git-ignored private account file and send authenticated `POST /api/auth/login` and `POST /api/agent/core/chat` to `https://demo.localhost:18445` was rejected by automatic approval review with the stated reason **“blocked by policy.”** The review did not expose a finer policy code. PowerShell's separate hostname resolution failure did not grant another route. Current enabled tools expose no browser/computer automation tool for local pages. Existing Agent tests use synthetic/in-process doubles or isolated local HTTP servers; they do not exercise the running demo backend with its real session, database and account permissions.

## Single requested capability

Preferred: enable an **approved browser automation tool** for this session, restricted to `https://demo.localhost:18445` (and its loopback redirect), using only the five existing synthetic accounts from `_task2142_local_demo_20261129/private/ACCOUNTS_README.md`. Allow login, consent and Agent chat through the actual UI, plus the already authorized demo-only Partner/Customer/Admin actions needed to check price, stock, promotion, review and Planner freshness. The tool must not expose passwords, JWTs, cookies or raw private data in transcripts/artifacts. Do not visit public sites or other localhost services. Respect the existing PostgreSQL quota and 15-minute session TTL.

If browser automation cannot be provided, approve one **named, existing authenticated integration runner** for this exact demo origin and synthetic credentials, with a documented invocation that automatic review permits. It must call the real `POST /api/auth/login` and `POST /api/agent/core/chat` (and only already authorized demo business routes where needed), return redacted result fields/IDs, and never print secrets or use protected databases. No new runner is to be created as a workaround for the rejected command.

The tool/policy owner should confirm which route is available and how to invoke it. A plain chat approval alone cannot override the automatic command review or add a missing browser tool. Until an approved route exists, Stage 1 remains an unaccepted trial; Stages 2–4 and combined acceptance remain NOT RUN. The demo stays online with Conversation ON and all later advanced flags, Qwen and Worker OFF.
