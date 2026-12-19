# TASK21.42 local AI runtime trial — consolidated owner decision

29/11/2026 ICT. **Prepared for approval; not executed.** The existing local demo stays online with Agent Core ON and all optional advanced flags, Qwen and Review Worker OFF.

## Exact scope requested

Authorize a sequential, reversible trial of these four existing flags in the private profile of Docker project `hugo_2142_local_demo_20261129` only:

1. `CONVERSATIONAL_INTELLIGENCE_ENABLED=true` alone.
2. If the owner accepts step 1, `PERSONALIZED_DECISION_ENABLED=true` with Conversation ON.
3. If the owner accepts those, try `INTELLIGENT_PLANNING_ENABLED=true` for Planner conversations.
4. Try `TRAVEL_COST_INTELLIGENCE_ENABLED=true` last, only for clearly scoped cost questions.

Each step changes only `_task2142_local_demo_20261129/private/backend.env` and recreates only the demo backend. Keep the current private file as a local, ACL-restricted rollback copy. The frontend, gateway, demo Postgres, volumes, accounts, bookings/trips and protected databases are not reset. Qwen and both Review Workers remain OFF. No SQL extension or role is applied. No commit, push, merge or VPS deployment.

## Trial gate and evidence

Before each step, record `STATUS_HUGO_LOCAL.ps1`, exact current flags and HTTPS 200. The owner signs in with a synthetic Customer through the browser and starts a **new** Agent session after backend recreate. The owner checks the fixed conversations in `HUGO_21_42_LOCAL_AI_RUNTIME_FINAL_REPORT.md`, including child count, origin/destination, ordinal referents, price scope, restaurant/attraction and Planner preview. No automated authenticated POST is attempted while `BLOCKED_POLICY` remains. Record for each turn the displayed intent, verified context, whether a question repeated known data, actual listing/room facts, usefulness and completion; avoid copying passwords or unrelated private data into evidence.

Advance to the next flag only after the owner reports that the current step is acceptable and no factual or session regression appeared. A health failure, lost child/date/budget, wrong listing ID, invented price/inventory, stale review claim, unexpected write or owner rejection triggers immediate rollback of only the new flag and backend recreate. Verify STATUS and HTTPS after rollback. The last accepted flag state may remain on for owner use; all other flags stay OFF. The owner may request return to baseline at any time.

The earlier 13/13 synthetic offline holdout and module tests justify a **trial**, not a runtime PASS. The previous authenticated request-file command was rejected by automatic approval review; this packet does not authorize bypassing that restriction. Owner browser evidence is the acceptance route. Existing PostgreSQL request quota remains in force and is never reset.

## Separate Qwen and Worker gate

The owner previously conditionally approved the technical packet `HUGO_21_42_LOCAL_AI_CAPABILITY_MODEL_WORKER_PACKET.md`. This trial does **not** activate Qwen or Worker. Their source gates and SQL extensions remain prepared. Activation requires a changed-resource preflight with at least 6 GiB free host RAM, exact demo database/role/sentinel and effective ACL checks, persistent counter verification, local endpoint connectivity, cancellation/fencing checks and a bounded synthetic Worker job. Current last measured RAM was 2.17 GiB, so the resource gate failed. Do not repeat preflight until resources change or activation is genuinely ready.

**Single owner decision requested:** approve this exact sequential local flag trial with browser acceptance and rollback. If not approved, keep the current baseline demo running for manual review. No approval is needed for the already completed read-only status checks or this prepared packet.
