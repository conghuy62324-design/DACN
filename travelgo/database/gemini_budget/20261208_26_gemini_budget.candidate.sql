-- Candidate migration 26. REVIEW ONLY: do not apply to protected databases or add to the pinned 01-25 ledger yet.
-- Operator must set enabled=true, positive caps, price rates and the dedicated EXECUTE ACL after approval.
BEGIN;
DO $$ BEGIN
 IF current_database() !~ '^travelgo_kg_disposable_[a-z0-9_]+$' OR
    (SELECT shobj_description(oid,'pg_database') FROM pg_database WHERE datname=current_database())
      IS DISTINCT FROM 'travelgo-kg-vector-disposable-v1' THEN
  RAISE EXCEPTION 'GEMINI_BUDGET_DISPOSABLE_TARGET_REQUIRED';
 END IF;
END $$;
CREATE TABLE agent_reliability.gemini_budget_settings (
  singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
  enabled boolean NOT NULL DEFAULT false,
  global_calls_per_day integer NOT NULL DEFAULT 1 CHECK(global_calls_per_day BETWEEN 1 AND 100000),
  user_calls_per_day integer NOT NULL DEFAULT 1 CHECK(user_calls_per_day BETWEEN 1 AND 1000),
  global_reserved_tokens_per_day bigint NOT NULL DEFAULT 14336 CHECK(global_reserved_tokens_per_day >= 14336),
  global_cost_cap_micro_usd bigint NOT NULL DEFAULT 1 CHECK(global_cost_cap_micro_usd >= 1),
  input_micro_usd_per_million bigint NOT NULL DEFAULT 0 CHECK(input_micro_usd_per_million >= 0),
  output_micro_usd_per_million bigint NOT NULL DEFAULT 0 CHECK(output_micro_usd_per_million >= 0)
);
INSERT INTO agent_reliability.gemini_budget_settings DEFAULT VALUES;
CREATE TABLE agent_reliability.gemini_daily_usage (
  scope_key bytea NOT NULL CHECK(octet_length(scope_key)=32),
  usage_day date NOT NULL,
  calls integer NOT NULL DEFAULT 0,
  reserved_tokens bigint NOT NULL DEFAULT 0,
  reserved_cost_micro_usd bigint NOT NULL DEFAULT 0,
  input_tokens bigint NOT NULL DEFAULT 0,
  output_tokens bigint NOT NULL DEFAULT 0,
  actual_cost_micro_usd bigint NOT NULL DEFAULT 0,
  PRIMARY KEY(scope_key,usage_day)
);
CREATE TABLE agent_reliability.gemini_call_claims (
  owner_key bytea NOT NULL CHECK(octet_length(owner_key)=32),
  request_key bytea NOT NULL CHECK(octet_length(request_key)=32),
  usage_day date NOT NULL,
  recorded boolean NOT NULL DEFAULT false,
  PRIMARY KEY(owner_key,request_key)
);

CREATE FUNCTION agent_reliability.reserve_gemini_call(p_key bytea,p_owner bytea,p_request bytea,p_tokens integer)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE c agent_reliability.gemini_budget_settings%ROWTYPE; today date:= (clock_timestamp() AT TIME ZONE 'UTC')::date;
  global_key bytea:=decode(repeat('00',32),'hex'); worst_cost bigint;
BEGIN
  IF octet_length(p_owner)<>32 OR octet_length(p_request)<>32 OR p_tokens<>14336 OR
    NOT EXISTS(SELECT 1 FROM agent_reliability.settings WHERE key_fingerprint=p_key) THEN
    RAISE EXCEPTION 'gemini admission identity invalid';
  END IF;
  SELECT * INTO STRICT c FROM agent_reliability.gemini_budget_settings;
  IF NOT c.enabled OR c.input_micro_usd_per_million=0 OR c.output_micro_usd_per_million=0 THEN RETURN 'LIMIT'; END IF;
  worst_cost:=ceil((12288::numeric*c.input_micro_usd_per_million+2048::numeric*c.output_micro_usd_per_million)/1000000)::bigint;
  IF worst_cost<1 THEN worst_cost:=1; END IF;
  PERFORM pg_advisory_xact_lock(2141021,26);
  IF EXISTS(SELECT 1 FROM agent_reliability.gemini_call_claims WHERE owner_key=p_owner AND request_key=p_request) THEN RETURN 'REPLAY'; END IF;
  IF EXISTS(SELECT 1 FROM agent_reliability.gemini_daily_usage WHERE scope_key=global_key AND usage_day=today AND
    (calls>=c.global_calls_per_day OR reserved_tokens+p_tokens>c.global_reserved_tokens_per_day OR reserved_cost_micro_usd+worst_cost>c.global_cost_cap_micro_usd)) OR
    EXISTS(SELECT 1 FROM agent_reliability.gemini_daily_usage WHERE scope_key=p_owner AND usage_day=today AND calls>=c.user_calls_per_day)
  THEN RETURN 'LIMIT'; END IF;
  IF worst_cost>c.global_cost_cap_micro_usd OR p_tokens>c.global_reserved_tokens_per_day THEN RETURN 'LIMIT'; END IF;
  INSERT INTO agent_reliability.gemini_daily_usage(scope_key,usage_day,calls,reserved_tokens,reserved_cost_micro_usd)
    VALUES(global_key,today,1,p_tokens,worst_cost)
    ON CONFLICT(scope_key,usage_day) DO UPDATE SET calls=gemini_daily_usage.calls+1,
      reserved_tokens=gemini_daily_usage.reserved_tokens+EXCLUDED.reserved_tokens,
      reserved_cost_micro_usd=gemini_daily_usage.reserved_cost_micro_usd+EXCLUDED.reserved_cost_micro_usd;
  INSERT INTO agent_reliability.gemini_daily_usage(scope_key,usage_day,calls)
    VALUES(p_owner,today,1) ON CONFLICT(scope_key,usage_day) DO UPDATE SET calls=gemini_daily_usage.calls+1;
  INSERT INTO agent_reliability.gemini_call_claims(owner_key,request_key,usage_day) VALUES(p_owner,p_request,today);
  RETURN 'ACCEPTED';
END;
$$;

CREATE FUNCTION agent_reliability.record_gemini_usage(p_key bytea,p_owner bytea,p_request bytea,p_input integer,p_output integer)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE today date; c agent_reliability.gemini_budget_settings%ROWTYPE; actual bigint;
BEGIN
  IF octet_length(p_owner)<>32 OR octet_length(p_request)<>32 OR p_input<0 OR p_input>12288 OR
    p_output<0 OR p_output>2048 OR NOT EXISTS(SELECT 1 FROM agent_reliability.settings WHERE key_fingerprint=p_key) THEN RETURN false; END IF;
  UPDATE agent_reliability.gemini_call_claims SET recorded=true WHERE owner_key=p_owner AND request_key=p_request AND NOT recorded RETURNING usage_day INTO today;
  IF today IS NULL THEN RETURN false; END IF;
  SELECT * INTO STRICT c FROM agent_reliability.gemini_budget_settings;
  actual:=ceil((p_input::numeric*c.input_micro_usd_per_million+p_output::numeric*c.output_micro_usd_per_million)/1000000)::bigint;
  UPDATE agent_reliability.gemini_daily_usage SET input_tokens=input_tokens+p_input,output_tokens=output_tokens+p_output,
    actual_cost_micro_usd=actual_cost_micro_usd+actual WHERE scope_key=decode(repeat('00',32),'hex') AND usage_day=today;
  RETURN FOUND;
END;
$$;

REVOKE ALL ON agent_reliability.gemini_budget_settings,agent_reliability.gemini_daily_usage,agent_reliability.gemini_call_claims FROM PUBLIC;
REVOKE ALL ON FUNCTION agent_reliability.reserve_gemini_call(bytea,bytea,bytea,integer),
  agent_reliability.record_gemini_usage(bytea,bytea,bytea,integer,integer) FROM PUBLIC;
-- A dedicated ACL packet must grant EXECUTE only to the approved agent-state role.
COMMIT;
