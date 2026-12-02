# TASK21.48-F — Release image acceptance and local GPU readiness

02/12/2026 ICT. **API IMAGE ACCEPTANCE: BLOCKED_RESOURCE.** No image was built or scanned from the merged revision. This is an execution preflight and read-only compatibility result, not image, staging, real-Qwen or LIVE READY acceptance.

## Exact release and preservation

Remote `main` is `ff80c668865a8a63d8930907a4f2d55d5b7fd52b`, tree `71ca433c7d1a33aa33fdf67fc3215d20410e9723`. Local DACN remains on `release/21.48-location-llm-first` at `be778c3d7755e01600925efdc7275801bc51a756`, with the same tree. Dirty owner documents, launchers and local evidence were left intact; no file was staged. Protected worktrees `DACN_RELEASE_2147` and `DACN_WEB_REVIEW` were not touched. A fresh local dirty-file SHA-256 inventory of 66 files is stored only in `.git/task2148f-preinventory.json` (inventory SHA-256 `b5d0d5d0991e1005eaf2fe5aff1d2187a013787597cda019e7ecc1d01b92421b`). No reset, stash, clean, new checkout or project folder was used.

## Fresh resource and demo preflight

Windows physical memory: **16,202 MiB total, 4,494 MiB available**; CPU i5-12400F, sampled load **13.5%**; C: free **146.9 GiB**. Required RAM gate is **6,144 MiB**, shortfall **1,650 MiB**. Docker Engine 29.8.2 and Compose v5.5.1 are available, Linux/x86_64; Docker VM reports **8,232,128,512 bytes (~7.67 GiB)**. Docker reports images 5.125 GB, local volumes 875 MB and build cache 6.266 GB. WSL2 default distribution is `docker-desktop` version 2. Heavy API build, Trivy DB refresh/scan, and optional GPU probe were **not started**. Owner was asked once to free RAM; no owner process was closed and the guard was not lowered. A new preflight is required before each later heavy operation.

Seven existing containers and ten Docker volumes were inventoried locally in `.git/task2148f-docker-inventory.json` (SHA-256 `d00f5ff930987f93e3cc7a47ad2e447314bcb40bec9ac4120de4de370ddff976`). Demo backend `7f24a24bf2e9`, frontend `cb2427ab0ec0`, gateway `a1cf59a64a04` remained running; demo PostgreSQL `93487ea015cb`, protected staging `27c79f807d50`, and original PostgreSQL `2264485f3905` reported **healthy**. Port 18445 was listening. A normal HTTPS request using Windows Schannel did **not** return HTTP 200: certificate revocation check failed with `CRYPT_E_NO_REVOCATION_CHECK`. Therefore **demo HTTPS HEALTH NOT VERIFIED** in this task. Certificate verification/revocation was not disabled and TLS, DNS, trust, services, databases and volumes were not changed. Container/port status is not an HTTP acceptance substitute.

## Exact build context and API image

The merged `travelgo/deploy/Dockerfile`, `travelgo/.dockerignore`, backend lockfile, frontend lockfile, frontend source and gateway templates have zero Git diff from TASK21.47-B's accepted source. The Dockerfile uses digest-pinned Node, Nginx and PostGIS bases; target `api` builds TypeScript with `npm ci`, prunes dev dependencies, copies only `dist`, production `node_modules` and 22 runtime migrations, runs as `node` and starts `node dist/server.js`. `.dockerignore` excludes `.env*`, local dependencies, tests and evaluation source. The new geographic and ordinal candidate SQL are **not** copied into the API image by this contract; they must be delivered as separately reviewed operator artifacts and never auto-applied at startup.

Do not build from the dirty DACN directory. The exact merged Git tree can be selected by BuildKit Git context with immutable commit checksum and `subdir=travelgo`, once RAM passes; verify BuildKit's reported context and labels before accepting the result. `git ls-tree` found the Dockerfile, `.dockerignore`, both package lockfiles, backend TypeScript config and all 22 runtime migration SQL files in the merged tree. The tracked Dockerfile blob is `537205cf0d11f7933527d9660ac09524ead8f171`; `.dockerignore` blob is `fe7b60abfe69d352818aafcdee61a659656a0528`. Proposed local tag: `hugo-2148f-api:ff80c66`, platform `linux/amd64`, truthful revision `ff80c668865a8a63d8930907a4f2d55d5b7fd52b` and tree `71ca433c7d1a33aa33fdf67fc3215d20410e9723`. This command was **not executed**. API image ID, manifest/config digest, size, runtime inventory and dependency versions for this revision are **NOT AVAILABLE**. Old `hugo-2147b-api:6b65a7d` cannot stand in for it.

Trivy was not found on the current PATH or the checked local cache paths; TASK21.47-B's refreshed 01/12 database is not fresh evidence for a 02/12 image. No current image vulnerability or secret scan exists. The historical transitive `uuid 8.3.2` MEDIUM `CVE-2026-41907` remains open; its presence in the future image must be checked with a refreshed scanner DB. Zero HIGH/CRITICAL and zero secrets from older images do not transfer to the unbuilt API image.

## Frontend/gateway reuse verdict

The accepted `hugo-2147b-frontend:6b65a7d` and `hugo-2147b-gateway:6b65a7d` images remain locally present with original revision/tree labels and `linux/amd64`. Their Dockerfiles, lockfiles, frontend source and gateway templates have zero diff against the merged revision. The frontend has `DEMO_HOTEL_UI=true` and `GPU_STAGING_READ_ONLY=true` labels. Gateway runtime compatibility and fresh security scans are still unverified.

**Frontend reuse for the new LLM-first path is BLOCKED by a concrete response-contract mismatch.** `AgentCoreService` wraps any nonempty `result.cards` from bounded orchestration as `result:{type:'registered_options',items:...}`. Tool adapters can emit `nearby_hotels` cards with `placeId/name` and other tool cards with review/cost/knowledge fields. Existing `frontend/src/services/agentCoreClient.ts` validates every `registered_options` item as a catalog listing with UUID `id`, `source` and `priceFrom`, then throws `Catalog response invalid` otherwise. The assistant panel calls this validator before showing the response. This was found by source inspection; no authenticated runtime reproduction was performed. It needs a scoped backend/frontend contract correction and tests in a separate authorized source task before frontend reuse or hotel-first browser acceptance. The gateway may be reusable after exact config and fresh scan; it was not accepted here.

## PostGIS, Ollama and GPU

Compose defines a `gpu-stage-2144` five-service base with private app/data networks, loopback-only HTTPS gateway, no published PostgreSQL/Ollama port, isolated stage database/identity file, and Qwen/Worker OFF. Optional model-trial override requests one NVIDIA GPU and an existing approved model volume. Base service memory limits total **16,384 MiB** (gateway 256 + frontend 256 + backend 1,536 + PostgreSQL 4,096 + Ollama 10,240), over the Docker VM's ~7,851 MiB. Limits are ceilings, not measured usage, but this is a concrete local capacity mismatch; exact unchanged staging contract cannot be accepted on the current Docker allocation. No limits were reduced.

PostGIS `postgis/postgis:15-3.7-alpine@sha256:7f7b453e0bde9dd7aa874585e5cea15704ed6e4d9fd9a1f48976267be99710a5` exists locally. Compose still requires a reviewed `HUGO_2144_POSTGIS_IMAGE` value. No Ollama container image was found locally, and Compose requires a reviewed `HUGO_2144_OLLAMA_IMAGE`; no floating tag or new version was selected. Neither dependency has a fresh TASK21.48-F image scan. Model weights volume and staging DB volume were not created.

Windows reports NVIDIA GeForce RTX 4060, driver **560.94**, **8,188 MiB VRAM total**; a later read-only sample showed **7,382 MiB free** and 1% utilization (an earlier sample was 6,673 MiB free, 45%). Host Ollama metadata lists `qwen3:4b-instruct-2507-q4_K_M`, ID prefix `0edcdef34593`, 2.5 GB. This is a metadata match to the pinned digest prefix, not a full weight/manifest or inference check. Docker advertises an `nvidia` runtime; no approved local disposable probe image exists, so **GPU passthrough NOT RUN**. Windows `nvidia-smi` and Docker runtime registration alone do not prove container GPU access or 16K Qwen fit with the full stack.

## Hotel-first deadline and handoff

Owner targets controlled VPS deployment on **03/12/2026** and assessment on **Friday 04/12/2026**. Prioritize real Vietnamese hotel conversation, destination discovery, verified street/landmark resolution, nearby hotels, fresh approved partner listings, price/rooms/amenities/reviews, comparison, budget and multi-turn context. LLM handles semantic understanding/tool selection/natural synthesis; backend retains facts, permissions and calculations. Existing flight, restaurant and itinerary tools remain in source; expansion is deferred. Synthetic listings must be marked as demo data. No scripted response set is a substitute for real-model acceptance.

Freeze a separate Hotel-first real-model manifest before inference: H-F01 open-ended destination discovery with no budget; H-F02 natural relaxation preferences; H-F03 street-only nearby hotel; H-F04 landmark-only nearby hotel; H-F05 later budget/party/nights; H-F06 cheaper alternative; H-F07 specific amenities; H-F08 change destination while retaining budget; H-F09 compare two hotels; H-F10 newly approved partner hotel appears without retraining. Expected outcomes must be drawn from a verified staging catalog and frozen before model output. Keep historical H01–H10 unchanged. All H-F cases and H01–H10 are **NOT RUN** with the real model.

Minimum remaining path for Thursday's controlled VPS demo: (1) resource-gated exact API build and fresh image scans; (2) repair and verify Core card contract in a separately authorized source change, rebuild affected image(s); (3) select/approve exact host, pricing and private access; (4) native isolated PostGIS/SQL/ACL/counter/HTTP acceptance; (5) real Qwen Hotel-first evaluation with 24-call cap; (6) HTTPS, authentication, backup/restore, resource and external access checks. Friday assessment readiness is **NOT ESTABLISHED**. Do not claim production readiness from controlled demo evidence.

TASK21.49 order remains: approve isolated target; verify identity; bootstrap 00; PostGIS 01; migrations 01–22; ACL 02; model cap SQL03; ordinal SQL04; geographic candidate after its dependencies; effective ACL/spatial/concurrent cap/replay/restart tests; authenticated model-OFF HTTP. None of these SQL or model actions were performed here.

| Gate | Verdict |
| --- | --- |
| A. API image acceptance | **BLOCKED_RESOURCE**: 4,494 MiB < 6,144 MiB; no build/scan |
| B. Frontend/gateway reuse | **Frontend BLOCKED_CONTRACT** on `ff80c66` (repaired in `TASK21.48-F-FIX`, requires frontend image rebuild); gateway PENDING scan/config |
| C. Local GPU readiness | Host GPU/driver/runtime detected; container passthrough **NOT RUN** |
| D. Staging resource compatibility | **BLOCKED_CAPACITY** for unchanged 16 GiB limit envelope on 7.67 GiB Docker VM |
| E. Native database acceptance | **NOT RUN** |
| F. Real Qwen acceptance | **NOT RUN** |

No image push, deployment, SQL apply, model load, protected service restart, Git commit/push/merge or VPS purchase occurred.

## TASK21.48-F-FIX addendum — Hotel-first AI response contract closure (02/12/2026 ICT)

- **Root cause:** `AgentCoreService` wrapped nonempty `result.cards` from `runBoundedTravelOrchestration` as `result: { type: 'registered_options', items: ... }`, while `agentCoreClient.ts` validated every `registered_options` item as a catalog listing with UUID `id`, `source` and `priceFrom`. Orchestration cards from `nearby_hotels`, `catalog_hotels` (native), `review_insights`, `cost_advice`, `approved_knowledge`, `destination_discovery`, `booking_preview`, `plan_itinerary`, and `replan_itinerary` use distinct schemas (`placeId`, `COST_ESTIMATE`, `BOOKING_PREVIEW`, `ITINERARY_PREVIEW`, etc.), and `booking_preview` spread `...preview` after `type: 'BOOKING_PREVIEW'`, overwriting `type` with `'booking_preview'`.
- **Reproduction:** Running `readCoreResponse` against `{ type: 'registered_options', items: [{ placeId, name, ... }] }` threw `Catalog response invalid`, and against `{ type: 'bounded_tool_cards', items: ... }` before wiring threw `Unknown Core result`.
- **Backend changes:**
  - `travelgo/backend/src/agent/boundedTravelOrchestration.ts`: typed `BoundedToolCard = { tool: ReadTool; card: unknown }` and wrapped each emitted card with `{ tool: name, card }`.
  - `travelgo/backend/src/services/agentCoreService.ts`: emitted `result: { type: 'bounded_tool_cards', items: result.cards }`; enriched `catalog_hotels` (native) and `nearby_hotels` cards with `address`, `propertyAmenities`, `distanceBasis`, `asOf`, `validUntil`, `sourceVersion`, and `isDemo`; fixed `booking_preview` card spread order so `type: 'BOOKING_PREVIEW'` is preserved.
- **Frontend changes:**
  - `travelgo/frontend/src/utils/boundedToolCards.ts` (**new**): strict fail-closed parser/projector `parseBoundedToolCards` for all 12 card-emitting tools (`catalog_hotels`, `catalog_restaurants`, `catalog_places`, `compare_listings`, `nearby_hotels`, `approved_knowledge`, `destination_discovery`, `review_insights`, `cost_advice`, `booking_preview`, `plan_itinerary`, `replan_itinerary`), preserving missing price/availability (`null` / `UNKNOWN`), strict `nearby_hotels` distance/coordinate provenance (`AERIAL_GEO_METERS`, `VERIFIED` | `PARTNER_PROVIDED`), and zero fabricated UUIDs.
  - `travelgo/frontend/src/services/agentCoreClient.ts`: wired `case 'bounded_tool_cards'` into `readCoreResponse` while preserving all legacy `registered_options`, `comparison`, `listing_details`, `booking_preview`, `itinerary`, `trip`, and `knowledge_options` contracts.
  - `travelgo/frontend/src/components/agent/BoundedToolCards.tsx` (**new**) & `AgentCorePanel.tsx`: Hotel-first rendering of native/nearby hotel cards (address, distance & basis, room/price, availability, amenities, provenance), comparison table, review insights, cost advice, destination knowledge, booking preview, and itinerary preview without overwriting `t.data.reply`.
- **Focused verification & resource gate:**
  - Windows RAM check: **6,867 MiB free / 16,202 MiB total** (above the 6,144 MiB gate).
  - `cd travelgo/frontend && node --import ./tests/agentG2.loader.cjs --experimental-strip-types tests/boundedToolCardsContract.test.ts`: **16/16 PASS** (reproduction + all 15 contract cases).
  - `cd travelgo/backend && node --import tsx --test src/tests/travelToolServiceWiring.test.ts src/tests/boundedTravelOrchestration.test.ts src/tests/travelToolIntelligence.test.ts src/tests/modelAdvisory.test.ts`: **25/25 PASS**.
  - `cd travelgo/backend && npm run build` (`tsc`): **PASS**.
  - `cd travelgo/frontend && npm run build` (`tsc && vite build`): **PASS** (1,867 modules, 3.53s).
  - `agentCore.test.ts` (feature-off baseline check): 39 PASS / 3 FAIL on pre-existing date/provider cases (27, 35, 38); not modified.
- **Remaining blockers & image impact:** Both **API image** and **frontend image** must be rebuilt and scanned from the new approved merged revision once Git integration completes (gateway source is unchanged). Native PostgreSQL/PostGIS, container GPU passthrough, and real Qwen Hotel-first E2E remain **NOT RUN**.
