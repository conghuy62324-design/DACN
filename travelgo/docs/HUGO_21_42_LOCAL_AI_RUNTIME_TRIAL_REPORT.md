# TASK21.42-LOCAL-AI-RUNTIME-TRIAL — Stage 1 handover, 29/11/2026 ICT

**Stage 1 active for owner browser trial.** Website: https://demo.localhost:18445/; Agent: https://demo.localhost:18445/assistant; login: https://demo.localhost:18445/login. Only the backend in Docker project `hugo_2142_local_demo_20261129` was recreated. Website and demo database/volumes remain running. No source edit, build, SQL apply, credential change, commit/push/merge or VPS work.

## Baseline and exact delta

- Before activation, `STATUS_HUGO_LOCAL.ps1` showed backend/frontend/gateway/Postgres online, Postgres healthy; `/assistant` HTTPS 200 and TLS verify result 0. Docker backend labels verified project `hugo_2142_local_demo_20261129`, service `backend`; Native Hotel flag was ON and Agent Core model flag OFF. Windows free RAM measured **1.80 GiB / 15.82 GiB**. Qwen remains OFF; its 6 GiB guard was not lowered.
- Exact private rollback copy: `C:\Users\Danh\Downloads\HCH\DACN\_task2142_local_demo_20261129\private\backend.env.stage0-20261129.bak`. SHA-256 `F6CAC5BCD6893E3074665D39A4D93E3FF1F7E0CE59E61F89246182C7A831FFC8`. Copy matched original bytes before edit; ACL had only `DESKTOP-KU5UHNI\Danh`. Do not upload or print its contents.
- The **only** `backend.env` byte delta is the appended line `CONVERSATIONAL_INTELLIGENCE_ENABLED=true`. Prefix and exact suffix were verified against the backup. The private file and backup remain Git ignored. No other flag was added or changed.
- `docker compose -f _task2142_local_demo_20261129/compose.local.yml up -d --no-deps --force-recreate backend` recreated only the demo backend. Post-recreate container env confirms Conversation `true`, Decision/Planning/Cost unset (their source defaults are OFF), `AGENT_CORE_LLM_ENABLED=false`, `REVIEW_PERSISTENT_WORKER_ENABLED=false`, `AI_NATIVE_HOTELS_ENABLED=true`.
- Post-recreate `STATUS_HUGO_LOCAL.ps1`: all four services online, Postgres healthy, website/API HTTP 200. `/`, `/assistant` and `/api/hotels?limit=1` each returned HTTPS `200`, SSL verify result `0`. These prove availability and TLS, **not authenticated Agent conversation quality**.

## Actual module matrix

| Module | Stage 1 |
|---|---|
| Agent Core, verified session, consent, PostgreSQL shared quota, 15-minute inactivity | ON |
| Native Hotel/Hotel domain, standard Planner and registered catalog | ON |
| Conversation Intelligence | **ON — trial, not accepted yet** |
| Personalized Decision Intelligence | OFF |
| Intelligent Planning | OFF |
| Travel Cost Intelligence | OFF |
| Qwen local / native consultation model | OFF |
| Local Review Worker / Review AI insights | OFF |
| Adaptive Language, long-term memory, approved Knowledge, external Web retrieval | OFF |

Historical benchmarks stay unchanged: prior holdout 12/16 baseline and 11/16 advanced; later eligible synthetic offline holdout 13/13 across tested flag modes. No benchmark was rerun to claim Stage 1 runtime PASS. Authenticated automated Agent POST remains **BLOCKED_POLICY**; no alternate route was attempted.

## Owner manual acceptance — short browser script

Open the private account file `C:\Users\Danh\Downloads\HCH\DACN\_task2142_local_demo_20261129\private\ACCOUNTS_README.md`, sign in with a synthetic Customer at `/login`, then open `/assistant` and accept the existing consent. **Start a new conversation after this backend restart** because session memory is `persisted:false`. Keep the normal 20-requests/hour quota; Customer B may be used for a separate test, without resetting quotas.

### Chat A — direction, dates and context

1. `Từ HCM đi Vũng Tàu ngày 05/12/2026, 2 người lớn` — expect HCM as origin, Vũng Tàu as destination, 05/12 as start date; a targeted question for missing information is acceptable.
2. `Về 06/12/2026` — expect the previous origin, destination and adults to remain; end date becomes 06/12.
3. `Đổi điểm đến sang Đà Lạt` — expect only destination to change; origin/adults/dates remain. Any prior hotel focus from another destination must not be reused.

### Chat B — displayed hotel order, amenities and reviews

Start a **new** conversation.

1. `Tìm khách sạn ở Hà Nội từ 05/12/2026 đến 06/12/2026, 2 người lớn` — expect available demo hotel options or an explicit data/slot clarification; do not assume a price or stock that is absent.
2. `Khách sạn thứ hai có hồ bơi không?` — compare against the **second card actually shown**. If only one card appears, Agent should ask which hotel instead of inventing another. Property pool is not a private-room pool.
3. `Đánh giá khách sạn thứ hai thế nào?` — expect the same verified hotel ID and only published review facts/count that are available. Review AI insight is OFF, so a deep sentiment conclusion is not expected.

### Chat C — total guests, child count and money scope

Start a **new** conversation; Customer B can be used to spread normal quota use.

1. `Nhóm 4 khách có 2 bé, tìm khách sạn Đà Lạt` — expect a question about adults, **not** an automatic assumption of four adults.
2. `2 người lớn` — expect 2 adults and 2 children retained; Agent may ask child ages before a dated room quote.
3. `Ngân sách cả nhóm 5 triệu` — expect whole-trip budget 5,000,000 VND, without losing the guest composition.
4. `Mỗi đêm dưới 900k` — expect a question about nightly/room/stay unit or a correctly scoped filter; it must not replace the 5,000,000 VND whole-trip budget.

For each turn, record what the UI actually displayed: intent/tool if shown, verified adults/children/origin/destination/dates/budget, whether it repeated a known question, exact hotel card reference, whether facts match `/hotels`, usefulness and task completion. A short summary or screenshot without credentials is enough to report a failure. **No browser PASS is claimed yet.**

## Rollback and next stage

No rollback has occurred; Stage 1 remains ON for owner testing. If the backend becomes unhealthy, drops children/dates/budget, confuses origin/destination/hotel, invents a price/review/amenity, makes an unexpected write, or owner rejects quality, restore only the private flag file from the stage0 backup and recreate **backend only**:

```powershell
Set-Location 'C:\Users\Danh\Downloads\HCH\DACN'
Copy-Item -LiteralPath '.\_task2142_local_demo_20261129\private\backend.env.stage0-20261129.bak' -Destination '.\_task2142_local_demo_20261129\private\backend.env' -Force
docker compose -f '.\_task2142_local_demo_20261129\compose.local.yml' up -d --no-deps --force-recreate backend
.\STATUS_HUGO_LOCAL.ps1
```

This restores the exact baseline flags without rolling back source fixes or touching data/volumes. Stage 2 (`PERSONALIZED_DECISION_ENABLED`) is **not authorized to start until the owner explicitly reports Stage 1 acceptable** under the approved sequential packet. Qwen, Worker and SQL extensions remain untouched. Keep website running for manual acceptance.
