# LOCAL-UX-AI-FIX — one runtime permission delta

The owner requested repair of consent and existing local demo features. Read-only audit on 29/11/2026 found `local_demo_runtime` has SELECT but no write privileges on the following five existing tables in the **new isolated** `hugo_2142_local_demo` database. The earlier LOCAL-DEMO packet did not include them. The current API therefore cannot persist consent; frontend currently hides the API failure.

Requested one-time authorization, scoped to project `hugo_2142_local_demo_20261129`, database `hugo_2142_local_demo`, sentinel `hugotravel-2142-local-demo-v1`, existing role `local_demo_runtime` only:

```sql
GRANT INSERT, UPDATE ON public.user_telemetry_consents TO local_demo_runtime;
GRANT INSERT, DELETE ON public.user_events TO local_demo_runtime;
GRANT INSERT, DELETE ON public.recommendation_requests TO local_demo_runtime;
GRANT INSERT ON public.recommendation_candidates TO local_demo_runtime;
GRANT INSERT ON public.recommendation_visible_impressions TO local_demo_runtime;
```

Purpose: account-scoped consent choices; analytics events only when analytics is enabled; account-scoped deletion on refusal; existing recommendation request/candidate/ack flow. No grants to any protected DB or production role, no DDL or migration, no account/password rotation, no reseed. Existing service code validates the authenticated user ID and consent before operations. Verify grants and test Customer A/B isolation after approval. Application source/build changes are already authorized by this task; the SQL above is the only new runtime write scope needing approval.
