# TASK21.42-LOCAL-AI-CAPABILITY — 29/11/2026 ICT

**Demo is running:** https://demo.localhost:18445/; Agent: https://demo.localhost:18445/assistant. Agent Core ON; Qwen OFF; local Review Worker OFF. The API alone was rebuilt/recreated. Frontend, gateway, demo Postgres, media and all protected databases/volumes were left intact. No commit, push, merge or public deployment.

## Capability inventory

All paths below are relative to `travelgo/backend/src`. ON/OFF means actual local demo profile, not existence of source code. “Offline” evidence is synthetic and does not prove Qwen or live database quality.

| Capability | Source | Flag / state | Dependencies and evidence | Remaining limit |
|---|---|---|---|---|
| Vietnamese normalization, intent, geography, dates, slots | `agent/vietnameseNormalizer.ts`, `naturalIntent.ts`, `geographicEvidence.ts`, `vietnameseConversation.ts` | NATURAL_CHAT_V3 ON | No model; geographic registry and verified session proof; local capability 4/4 and CORE_INTENT_V2 22/22 | Open-ended phrasing still limited |
| Context, owner/revision/consent, timeout | `services/agentCoreService.ts`, `agent/verifiedHistory.ts` | ON | Per-owner session, persisted:false, PostgreSQL quota; earlier HTTP owner regression PASS | Referent resolution still incomplete |
| Native hotel and registered catalog | `agent/nativeHotelTools.ts`, `services/registeredCatalogService.ts` | Native Hotel ON | Authoritative Hotel read/quote/inventory and catalog DB; prior HTTP hotel grounding PASS | Registered catalog and native room data have different detail depth |
| Grounded consultation and recommendations | `agent/travelConsultant.ts`, `advisoryReasoning.ts`, `naturalGrounding.ts`, `personalizedGrounding.ts` | ON | Catalog facts, verified slots, optional review insights; offline advisory tests PASS | Limited natural explanation with model OFF; no unsupported review sentiment |
| Semantic conversation composition | `agent/conversationSemantics.ts` | `CONVERSATIONAL_INTELLIGENCE_ENABLED` OFF | Model-free; V54 10/10 and V62 20/20 offline PASS | New independent holdout exposed child-count loss when enabled with decision mode |
| Decision engine | `agent/decisionIntelligence.ts` | `PERSONALIZED_DECISION_ENABLED` OFF | Model-free, catalog/review evidence; V55 17/17 offline PASS | Combined ON path failed context criterion; no demo activation |
| Time-aware planning | `agent/planningIntelligence.ts`, `utils/plannerScheduling.ts` | `INTELLIGENT_PLANNING_ENABLED` OFF | Model-free Planner source; V56 has 2 failing Core confirmation/scenario cases | Keep OFF until saved preview and scenario digest paths pass |
| Standard Planner and cost estimates | `services/agentCoreService.ts`, `agent/costIntelligence.ts` | Standard Planner ON; `TRAVEL_COST_INTELLIGENCE_ENABLED` OFF | DB catalog, bounded group-cost assumptions; existing planner tests | Estimates are not live booking quotes; advanced cost bridge unaccepted |
| Adaptive personal vocabulary | `agent/adaptiveLanguage.ts`, `services/languageMemoryService.ts` | `ADAPTIVE_LANGUAGE_ENABLED` OFF | Personal consent and DB mappings; V53/V62 offline evidence | Persistence/consent integration not activated in demo |
| Long-term customer memory | `services/customerMemoryService.ts` | `AI_LONG_TERM_MEMORY_ENABLED` OFF | Opt-in DB and owner isolation; old synthetic tests | Requires explicit privacy/product review before enabling |
| Published review processing/insights | `services/reviewProcessingService.ts`, `reviewInsightService.ts`, `workers/reviewWorker.ts` | `REVIEW_INSIGHTS_ENABLED`, `REVIEW_PERSISTENT_WORKER_ENABLED` OFF | Jobs, evidence-scoped DB and dedicated Worker role | Worker lacks local-demo identity branch and memory gate fails |
| Approved knowledge | `services/travelKnowledgeService.ts` | `TRAVEL_KNOWLEDGE_ENABLED` OFF | Approved knowledge DB | No live refresh/activation in local demo |
| Travel web retrieval | `services/travelWebService.ts` | `TRAVEL_WEB_ENABLED` OFF | External provider and separate permissions | Outside local demo scope |
| Qwen provider | `agent/coreProvider.ts`, `ollamaReadiness.ts`, `postgresAgentLimits.ts` | `AGENT_CORE_LLM_ENABLED`, `LLM_LIVE_ENABLED`, `AI_NATIVE_CONSULTATION_MODEL_ENABLED` OFF | Exact local digest, typed schemas, fact-ID selection, 15s timeout, Postgres lease; provider-double tests only | `localDemoIdentity.ts` rejects model flags; previous 3.12 GiB free RAM < 6 GiB guard; actual inference not run |

## Changes and quality measurement

H09/H12/H13/H15 are now **known regression cases**, while the historical holdout remains **19/23** unchanged. General rules distinguish total guests from adults, clarify nightly versus trip money, treat service location without preposition as a search filter, and resolve a review referent only from a verified listing. New targeted tests cover variants and pass 4/4. They do not hard-code the original sentences as answers.

An independent frozen synthetic Agent Core holdout uses **7 two-turn scenarios / 14 turns** and scores intent, context, clarification, grounding, usefulness and completion. Baseline model-OFF scored **12/16** checks; advanced conversation+decision ON scored **11/16**. Both miss a second-listing referent and restaurant completion in the synthetic fixture. Advanced ON additionally loses a child count in a multi-turn request. This is a material regression, so both optional flags remain OFF. The holdout is in `backend/src/evaluation/localAiCapabilityHoldout.ts`; its cases were not used to tune implementation. The holdout's synthetic catalog and offline storage mean its restaurant failure is a quality signal, not proof of a live DB failure. More independent conversation coverage and browser review remain necessary.

`planningV56` passed its module checks but failed **2 Core integration checks**: saved-preview confirmation and additional-day scenario digest. Advanced planning remains OFF. The 4 regression tests, V54 10/10, V62 20/20, V55 17/17 and CORE_INTENT_V2 22/22 passed after the source change. Backend TypeScript build and Docker API build passed. The existing API image was replaced and only demo backend recreated.

## Website and authoritative data

The existing native Hotel path reads current Hotel services, rates and inventory; the registered catalog and Planner read demo database data. The new rules never convert a nightly amount into a trip budget or model-generated quote. Review answer uses verified count and explicitly says AI insight is OFF. No Partner price or inventory write was made in this task; current price-change propagation and room/review/restaurant/attraction/hour synchronization were **not reverified end-to-end**. Prior local demo evidence covers baseline catalog and native Hotel HTTP only. The independent synthetic holdout shows referent handling still needs improvement; no full AI readiness claim is made.

`STATUS_HUGO_LOCAL.ps1` reports backend/frontend/gateway/Postgres up, Postgres healthy and `/api/hotels?limit=1` HTTP 200. `curl` with normal certificate verification returned HTTP 200 and SSL verify result 0 for `/assistant` and `/api/hotels?limit=2`. No browser desktop/mobile acceptance was performed.

An authenticated Agent HTTP replay after deployment was attempted with synthetic Customer B, but PowerShell could not resolve `demo.localhost`; the follow-up command to pass credentials through a temporary private request file was rejected by automatic command approval review. No authenticated POST result is claimed. The API build, offline Core tests and anonymous HTTPS checks above are the completed verification for this deployment.

## Qwen and Worker decision

The installed Qwen digest was verified in the previous task; no new model download or inference occurred. The prior resource sample (3.12 GiB free RAM, 6,058 MiB free VRAM) remains below the 6 GiB RAM gate; no changed-machine evidence justified repeating preflight. Model activation also needs a demo identity guard change and a persistent 24-call cap. The current Review Worker rejects local-demo identity, so enabling its flag would fail; a dedicated role and exact guard are needed. One combined reviewable proposal is `HUGO_21_42_LOCAL_AI_CAPABILITY_MODEL_WORKER_PACKET.md`. This packet has **not** been approved or executed.

## Owner test and limitations

Use synthetic Customer from `_task2142_local_demo_20261129/private/ACCOUNTS_README.md` at `/assistant`. Suggested prompts: `Kiếm khách sạn Đà Lạt`; `4 khách, 2 bé`; then `2 người lớn`; `mỗi đêm dưới 900k`; `cho mình xem đánh giá nơi này` after selecting one actual hotel card; `khách sạn đó có hồ bơi không?`; `Tìm khách sạn ở Hà Nội`; compare price with `/hotels` and Partner dashboard after a manual demo-only price change. Expect clarification for ambiguous price units and references. Qwen language reasoning and automatic review insight remain unavailable. The current deterministic Agent can still ask unnecessary questions for list ordinals and may not retain all multi-turn information in optional advanced mode, which remains OFF.

Start/status/stop commands from DACN root are `.\START_HUGO_LOCAL.ps1`, `.\STATUS_HUGO_LOCAL.ps1`, `.\STOP_HUGO_LOCAL.ps1`. Website remains running for owner inspection; do not run STOP unless owner wants to pause it. No VPS work until owner accepts local demo.
