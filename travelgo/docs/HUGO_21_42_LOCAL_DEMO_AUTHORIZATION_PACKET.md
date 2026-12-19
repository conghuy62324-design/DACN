# TASK21.42-LOCAL-DEMO — one consolidated authorization packet

29/11/2026 ICT. PR #2 is merged into `main` at `7312c5f376e30e59cb1dad8274606a3fb9edb39f`, tree `3dd34ff28fd5493a3c7b1405c238baf05fbf6068`; migrations 01–22 match their committed blobs. This packet requests **one approval** for the fresh persistent local demo. It grants no access to existing databases.

## Why new scope is necessary

The A1 smoke identity is hard-coded to its now-cleaned project/database/sentinel, expires after at most 90 minutes, requires a read-only Hotel role, and rejects Booking writes, Worker and catalog demo mode. HotelStay writes and Agent coordination have separate exact test-target/time guards. Reusing old smoke credentials or removing these guards would be unsafe and would not satisfy a persistent manual demo. A dedicated local-only profile and isolated database are required.

## Exact target and safety boundary requested

| Item | Proposed scope |
|---|---|
| Docker Compose project | `hugo_2142_local_demo_20261129` only; create new labeled containers/networks/volumes, never touch other projects. |
| PostgreSQL database and sentinel | New `hugo_2142_local_demo` on new project PostGIS volume; `hugotravel-2142-local-demo-v1` stored as database comment and checked on every relevant connection. No PostgreSQL host port. |
| Browser ports | Bind only `127.0.0.1:18085` HTTP redirect and `127.0.0.1:18445` HTTPS on the gateway; verify no collision before creation. No public bind. |
| Services | One API, merged frontend, gateway, PostGIS. Optional one isolated Review Worker only if fresh memory preflight permits; no production Worker or external Knowledge refresh. No Ollama/Qwen service. |
| Data persistence | New project-prefixed `postgres_data` and `media` volumes persist across START/STOP/restart. No automatic `down --volumes`, global prune or cleanup until owner says so. |
| Roles | Fresh dedicated bootstrap/migrator role, application demo runtime with only required table privileges, execute-only Agent coordination role, and `hotel_lock_owner` as migration 22 requires. No runtime SUPERUSER/CREATEROLE/BYPASSRLS or lock-owner membership. Lock migrator after setup. |
| Credentials | Generate new random PostgreSQL/JWT/Agent/TLS and synthetic account secrets into `_task2142_local_demo_20261129/private/`, Git-ignored with current-user ACL. Do not reuse the 19 retained old private files, any real account, or protected `.env`. Provide owner a private account table. |
| Lifetime | Keep stack running for owner inspection and keep database/media on STOP. No 90-minute smoke expiry; exact project/database/sentinel/source guards and loopback ingress replace the temporary smoke window. Manual owner actions use normal authentication, authorization and rate limits. |

The protected original 5432, staging 15452, integration 15457, their containers/volumes, 27 Trips, Memory, Knowledge, media, owner account and `DACN_WEB_REVIEW` remain outside scope. No reads/writes to those databases for setup or acceptance. Preflight must confirm expected protected container IDs and free resources without changing them.

## Source and artifact scope requested

Add a separate exact `local-demo-2142` deployment identity with test-only manifest, ledger 22/22 and DB/sentinel/role verification. Extend only the necessary guarded branches for migration 22 role handoff, Hotel read/write capability, Agent PostgreSQL coordination, and HotelStay synthetic unpaid Booking in the new database. Preserve production and A1 smoke behavior; do not change historical SQL. Add focused tests for wrong target, wrong role/sentinel, expired/missing manifest, privilege overreach, and no fallback. Build/scan a new API image only if its source changes. Reuse merged frontend/gateway/PostGIS images only if their inputs and digest still match. No source commit or remote push for demo work without separate approval.

Create three uncommitted root launchers: `START_HUGO_LOCAL.ps1`, `STOP_HUGO_LOCAL.ps1`, `STATUS_HUGO_LOCAL.ps1`. START checks Docker, exact project labels/ports/identity, starts only this project and reports actual URLs/health. STOP stops only this project without removing volumes. STATUS reports gateway/API/PostGIS/Agent/Worker health without secrets. Launcher paths are workspace-relative. Browser auto-open remains subject to the browser policy; owner can open the URL manually.

## Synthetic fixture and write budget requested

Provision a fresh dataset only in the new database: two Customers, two Hotel Partners with owned businesses, one real `SUPER_ADMIN` account (there is no separate `ADMIN` role), at least six Hotels across Hanoi/Da Nang/Hoi An, at least two room types per Hotel, varied approved rates/inventory/amenities/promotions, multiple synthetic reviews and completed historical bookings for review eligibility, restaurants/attractions/tours and sample itinerary data. Dates for live booking inventory must be after 29/11/2026. Media must be local synthetic placeholders or verified reusable assets, visibly marked DEMO/SYNTHETIC. No real customer data and no protected DB copy.

Allow up to **3,000 fixture/setup row operations** in one new demo database, counted with triggers and reported before owner use. If the fixture exceeds the cap, stop and ask again; do not silently raise it. After setup, allow normal authenticated owner testing of booking/cancel, trips, reviews, Partner price/inventory/promotion, Admin approval and Agent privacy flows in that same database until the owner requests STOP or cleanup. These interactive writes are not a 90-minute smoke test; record them separately and keep normal application authorization and idempotency. No payment capture, real reservation, real notifications or external writes.

Allow fixture/setup and owner-driven writes only to the new project's business tables needed for those flows: `users`, `user_roles`, `web_account_security`, `businesses`, `business_members`, `partner_applications`, `audit_logs`, `places`, `hotel_profiles`, `hotel_addresses`, `hotel_room_types`, `hotel_media`, `hotel_rate_plans`, `hotel_rate_calendar`, `hotel_room_inventory`, `hotel_promotions`, `bookings`, `booking_status_history`, `hotel_booking_stays`, `hotel_booking_items`, `hotel_room_allocations`, `hotel_review_stays`, `reviews`, `review_reports`, `review_insight_jobs`, `review_insights`, `review_processing_events`, `review_worker_state`, `trip_sessions`, `tours`, `tour_places`, `tickets`, `blog_posts`, `user_favorites`, `customer_memory_settings`, `customer_travel_preferences`, `language_learning_settings`, `personal_language_mappings`, `shared_language_lexicon`, `language_contributions`, `language_lexicon_versions`, `language_feedback_events`, `cms_documents`, `cms_revisions`, `cms_featured_hotels`, `web_media`, `web_notifications`, `partner_review_replies`, and coordination through existing `agent_reliability` functions. The migration ledger and role/bootstrap DDL are separate setup scope and must match raw migrations 01–22. External Knowledge refresh and `travel_web_*` jobs are excluded. If a required table outside this list is found, stop before writing it and report the delta.

## Acceptance and handover scope requested

Verify every account through actual local HTTP login and role-specific authorization; test at least one route each for Customer, Partner and `SUPER_ADMIN`. Confirm multiple Hotels and real quote/search, synthetic booking/cancel, itinerary and review flows, ownership isolation, Partner changes reflected in website/Agent, Admin approval, Agent Core privacy/reset and PostgreSQL quota. If any flow fails, state it plainly and leave the demo running for inspection when safe. Do not claim browser automation PASS; owner will inspect manually. Provide verified URL list, private account file, exact START/STOP/STATUS commands, fixture inventory and Vietnamese Agent test questions. Do not print credentials in Git, public reports or chat.

Current Windows free RAM was about 4.13 GiB with protected services running; this is below the prior 6 GiB Qwen preflight threshold. **Qwen stays OFF**, with Agent Core still available. Recheck memory before any optional local Worker; disable it if resources would threaten the protected services. No GPU VPS activity.

**Requested owner decision:** approve this complete new isolated project/profile/source/build/credential/fixture/runtime-write/optional local Worker scope as one package. Until approval, no new demo database or persistent stack will be created.
