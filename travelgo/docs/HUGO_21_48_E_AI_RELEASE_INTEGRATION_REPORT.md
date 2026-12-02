# TASK21.48-E — Location and LLM-first AI release integration

02/12/2026 ICT. **Source commit complete; remote PR and conditional merge pending at the time this section was written.** This is Git release integration only. Candidate SQL, native PostgreSQL, licensed geographic data, GPU inference and image acceptance remain NOT RUN.

## Baseline, inventory and owner preservation

Approved remote `main` was checked by `git ls-remote` and fetched without changing the working tree: commit `04948c7f1e4bc436831bb69a368b049494cfeebc`, tree `11bbd014813ba274333857a136f23c05db1d6529`. The original DACN branch was `release/21.46-local-ai-gpu-stage` at `fa89034b629819c8a3cf9c6b063d0dd692fe0499`; its tree was **identical** to approved `main`. The new branch `release/21.48-location-llm-first` was created from approved `origin/main` in DACN without a forced checkout. Hashes of all **94** existing modified/untracked files matched before and after this branch change and after the source commit; the private local inventory is `.git/task2148e-preinventory.json`. No existing staged file was present. `DACN_RELEASE_2147` and `DACN_WEB_REVIEW` were not edited.

Source commit **`84501ecc0a485845cda28d172039736e323c776f`**, tree **`e617dcea60a3e57a73539584d4664942d654fb18`**, contains **exactly 26 files**: 16 application source, 6 tests, 4 unapplied candidate SQL. `git diff --cached --check` passed, and the staged list matched the explicit 26-file allowlist with zero extra/missing paths. The source/test/SQL working-byte SHA-256 manifest is kept locally at `.git/task2148e-code-hashes.json` (manifest SHA-256 `ad15af05242d37e49aa4840608da89e17d17565b0b68a6ac0c0eecc3913c7d5b`); line-ending normalization by Git changes Git blob bytes for some files, so this manifest identifies the pre-stage working bytes rather than Git blob IDs.

| Category | Exact release paths |
| --- | --- |
| Agent source (10) | `backend/src/agent/{nativeHotelConversation,nativeHotelTools,travelConsultation,vietnameseNormalizer,travelKnowledge,modelAdvisory,boundedTravelOrchestration,coreProvider,limits,postgresAgentLimits}.ts` |
| Hotel source (3) | `backend/src/hotels/{commercialSearch,management,locationIntelligence}.ts` |
| Route (1) | `backend/src/routes/hotelRoutes.ts` |
| Services (2) | `backend/src/services/{agentCoreService,travelKnowledgeService}.ts` |
| Tests (6) | `backend/src/tests/{locationIntelligence,locationFoundation,modelAdvisory,boundedTravelOrchestration,travelToolIntelligence,travelToolServiceWiring}.test.ts` |
| Candidate SQL (4) | `database/20261201_geographic_anchors.{candidate,rollback}.sql`; `database/gpu_stage_2144/04_model_trial_ordinals.{candidate,rollback}.sql` |
| Documentation for final candidate (5) | `docs/HUGO_21_48_LOC_LOCATION_INTELLIGENCE_REPORT.md`, `docs/HUGO_21_48_AI_LLM_FIRST_REPORT.md`, `docs/HUGO_21_48_D_GIT_RELEASE_REPORT.md`, `docs/TRAVELGO_AI_AGENT_CORE_MASTER_REPORT.md`, this report (all paths beneath `travelgo/`) |

No local launcher, private artifact, evidence log, `dist`, `node_modules`, model weight, database dump or unrelated owner document is on this allowlist. This inventory is the complete proposed PR file scope: **31 files** after the documentation commit.

## Architecture, SQL and security review

The combined diff keeps one `AgentCoreService`: planning model call → at most three server-validated read-only tools → optional synthesis model call. The source bounds model calls to two per turn, candidate time to 19 seconds, and provider input to 12,288 bytes. Each staging inference enters `PostgresAgentLimits.providerCall` with its own lease/token and ordinal; the `04` candidate shares the existing durable **24-call** counter and rejects replay, invalid lease and an ordinal-2 call without ordinal 1. There is no automatic quota refund/reset or hidden model retry. The model cannot select arbitrary SQL, URLs, listing IDs or Trip/Booking mutations. Consent/session ownership, source freshness and the pinned model/digest/readiness checks remain. `LLM_FIRST_ORCHESTRATION_ENABLED` and `GEOGRAPHIC_ANCHORS_ENABLED` require explicit `true`; production defaults and Qwen/Review Worker remain OFF. The existing local demo provider path is not activated by the new GPU-stage-only flag.

Git shows **no delta** for migration 01–22 or existing `03_model_trial_cap.sql` against approved `main`. The 22 local migration files match the clean `DACN_RELEASE_2147` checkout byte for byte. Eighteen working files have CRLF line endings while the corresponding Git blobs have LF; this is checkout normalization, not a migration content edit. Local SHA-256 for unchanged SQL03 is `0374137e23d53e99bf3721e4c88382ce7185b788bb69e8fb5597f69245ced27e`.

**Proposed later apply order, never executed here:** exact GPU-stage operator bootstrap `00` → approved PostGIS extension `01` → checksum-verified migrations 01–22 → post-migration ACL `02` → `03_model_trial_cap.sql` → `04_model_trial_ordinals.candidate.sql`. The geographic-anchor candidate may follow `02` independently of `03/04`, and must precede any enablement of the geometry flag. Geographic SQL checks stage DB/sentinel, 22-row ledger and migration-22 checksum, migrator role, PostGIS/normalizer and absent target table; it restricts geometry/SRID/verification state, creates scoped GiST/name/alias indexes, grants only `SELECT` to `stage_2144_runtime`, and its rollback refuses a nonempty table. SQL04 grants only function EXECUTE to `stage_2144_agent_state`; its rollback refuses existing v2 claims and does not refund quota. Native parse, effective ACL, transaction/rollback and concurrent cap behavior remain NOT RUN.

No generic secret scanner binary was installed. A bounded static scan of the 30 existing candidate files (before this report) found **no** PEM private key, embedded credential URI, cloud access key pattern or binary. Two lexical assignment hits were reviewed: `const tokens` in knowledge ranking and `const token` generated at runtime for a lease; neither is a hardcoded secret. The staged paths were inspected explicitly and contain no private credential filename. This is source hygiene evidence, not a Docker image secret/vulnerability scan. The prior transitive `uuid 8.3.2` MEDIUM `CVE-2026-41907` remains in the release risk register; no dependency was upgraded here. No release-blocking source/security finding was identified in this focused review.

## Offline evidence and native limits

The current 26-file SHA-256 inventory is frozen locally. Fresh light tests after the branch switch passed AI-C **7/7** (5 orchestration + 2 `AgentCoreService` wiring), AI-B **13/13**, advisory **5/5**, LOC **9/9**, LOC-B **11/11**, and the stage/provider suites **47/47**. The native-consultation-model suite also exited PASS. The AI-C TypeScript build and affected Hotel/Planner/Booking/Review suite results are inherited from the exact unchanged source tested on 02/12/2026; the present task did not rerun a heavy build because Windows available RAM was **5,673–5,947 MiB**, below the requested **6,144 MiB** gate by at least **197 MiB**. No changed application source was introduced in TASK21.48-E.

This does not make full regression green. The approved-baseline overlay and current source both retain **28** failures in `agentNaturalChat`/`agentAdvisoryV51`/`agentConsultantV5` (6 + 18 + 4). `costContextV591` retains **3** additional failures in both baseline and current; root causes remain unresolved. No expected value was edited, and historical real-Qwen failures were not replaced with mock PASS.

## Demo, images and native handoff

Docker Desktop Linux Engine was unavailable at the read-only check (`docker ps` could not connect). No process was found for Docker Desktop/backend, and ports **18445, 18446, 15432, 15452 and 15457** had no listener. Protected container identities, PostgreSQL health and HTTPS 200 therefore are **NOT VERIFIED** in this task. Codex did not stop or restart Docker, change TLS/DNS/trust, or write demo/protected data. Port absence does not establish database damage; it establishes that the demo website is not currently serving requests on localhost. This operational limitation is reported separately from Git release gates.

The prior API image is **not** an artifact of this combined source. Rebuild the API image only from the approved merged revision; verify immutable identity, architecture, truthful provenance labels, runtime contents, secrets and refreshed vulnerability scan. Frontend/gateway reuse is conditional on identical Dockerfiles, build inputs/args, dependencies, runtime configuration and fresh scan; keep their original revision labels if reused. PostGIS/Ollama images still need digest/security acceptance. No image was built, scanned or published in this task.

Local RTX 4060/8 GB is a possible later Qwen 4B trial host, not an accepted `gpu-stage-2144` runtime. The exact isolated stage database/sentinel, SQL03/04 application, role/ACL and durable-counter native checks, model activation approval, GPU resource gate, private network binding and licensed location data must be verified first. Docker is currently OFF, and no local stage or inference was started. The AI-C H01–H10 prompts remain frozen and **NOT RUN**. A separate Location set for later native acceptance should cover Đường Thùy Vân/Vũng Tàu, Hồ Xuân Hương/Đà Lạt, duplicate street names across areas, a newly approved partner address, and changing location while retaining budget/party/duration. Resolve expected listing IDs from approved runtime evidence; do not hardcode them or alter H01–H10.

## GitHub closure

Pending the documentation commit, remote push, PR checks and conditional merge. Append actual receipts below after those operations; closure-only edits may remain local without another PR.
