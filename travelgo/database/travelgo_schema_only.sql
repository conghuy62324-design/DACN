--
-- PostgreSQL database dump
--

-- Dumped from database version 15.8
-- Dumped by pg_dump version 15.8

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: agent_reliability; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA agent_reliability;


--
-- Name: tiger; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA tiger;


--
-- Name: tiger_data; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA tiger_data;


--
-- Name: topology; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA topology;


--
-- Name: SCHEMA topology; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON SCHEMA topology IS 'PostGIS Topology schema';


--
-- Name: fuzzystrmatch; Type: EXTENSION; Schema: -; Owner: -
--

CREATE EXTENSION IF NOT EXISTS fuzzystrmatch WITH SCHEMA public;


--
-- Name: EXTENSION fuzzystrmatch; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON EXTENSION fuzzystrmatch IS 'determine similarities and distance between strings';


--
-- Name: postgis; Type: EXTENSION; Schema: -; Owner: -
--

CREATE EXTENSION IF NOT EXISTS postgis WITH SCHEMA public;


--
-- Name: EXTENSION postgis; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON EXTENSION postgis IS 'PostGIS geometry and geography spatial types and functions';


--
-- Name: postgis_tiger_geocoder; Type: EXTENSION; Schema: -; Owner: -
--

CREATE EXTENSION IF NOT EXISTS postgis_tiger_geocoder WITH SCHEMA tiger;


--
-- Name: EXTENSION postgis_tiger_geocoder; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON EXTENSION postgis_tiger_geocoder IS 'PostGIS tiger geocoder and reverse geocoder';


--
-- Name: postgis_topology; Type: EXTENSION; Schema: -; Owner: -
--

CREATE EXTENSION IF NOT EXISTS postgis_topology WITH SCHEMA topology;


--
-- Name: EXTENSION postgis_topology; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON EXTENSION postgis_topology IS 'PostGIS topology spatial types and functions';


--
-- Name: claim_provider(bytea, uuid, uuid); Type: FUNCTION; Schema: agent_reliability; Owner: -
--

CREATE FUNCTION agent_reliability.claim_provider(p_key bytea, p_owner uuid, p_token uuid) RETURNS smallint
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
DECLARE
  settings agent_reliability.settings%ROWTYPE;
  at_time timestamptz;
  next_slot smallint;
BEGIN
  SELECT * INTO STRICT settings FROM agent_reliability.settings;
  IF settings.key_fingerprint IS NULL OR settings.key_fingerprint IS DISTINCT FROM p_key
    OR p_owner IS NULL OR p_token IS NULL THEN
    RAISE EXCEPTION 'agent coordination configuration invalid';
  END IF;
  -- Registry lock is held for this statement only. Contention returns busy without waiting.
  IF NOT pg_try_advisory_xact_lock(2141021, 1) THEN RETURN NULL; END IF;
  at_time := clock_timestamp();
  IF (SELECT count(*) FROM agent_reliability.provider_leases WHERE expires_at > at_time) >= settings.model_slots THEN
    RETURN NULL;
  END IF;

  SELECT candidate.slot::smallint INTO next_slot
  FROM generate_series(1, settings.model_slots) AS candidate(slot)
  WHERE NOT EXISTS (
    SELECT 1 FROM agent_reliability.provider_leases AS l WHERE l.slot = candidate.slot AND l.expires_at > at_time
  )
  ORDER BY candidate.slot LIMIT 1;
  IF next_slot IS NULL THEN RETURN NULL; END IF;

  INSERT INTO agent_reliability.provider_leases AS l (slot, owner_token, lease_token, expires_at)
    VALUES (next_slot, p_owner, p_token, at_time + interval '60 seconds')
    ON CONFLICT (slot) DO UPDATE SET owner_token = EXCLUDED.owner_token, lease_token = EXCLUDED.lease_token,
      expires_at = EXCLUDED.expires_at WHERE l.expires_at <= at_time;
  IF NOT FOUND THEN RETURN NULL; END IF;
  RETURN next_slot;
END;
$$;


--
-- Name: consume(bytea, bytea, bytea); Type: FUNCTION; Schema: agent_reliability; Owner: -
--

CREATE FUNCTION agent_reliability.consume(p_key bytea, p_owner bytea, p_request bytea) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
DECLARE
  settings agent_reliability.settings%ROWTYPE;
  at_time timestamptz;
BEGIN
  SELECT * INTO STRICT settings FROM agent_reliability.settings;
  IF settings.key_fingerprint IS NULL OR settings.key_fingerprint IS DISTINCT FROM p_key
    OR octet_length(p_owner) IS DISTINCT FROM 32
    OR (p_request IS NOT NULL AND octet_length(p_request) <> 32) THEN
    RAISE EXCEPTION 'agent coordination configuration invalid';
  END IF;

  -- Serialize admission and replay check for one pseudonymous principal.
  PERFORM pg_advisory_xact_lock(hashtextextended(encode(p_owner, 'hex'), 2141021));
  at_time := clock_timestamp();
  IF p_request IS NOT NULL AND EXISTS (
    SELECT 1 FROM agent_reliability.request_claims
    WHERE owner_key = p_owner AND request_key = p_request AND expires_at > at_time
  ) THEN
    RETURN 'REPLAY';
  END IF;

  INSERT INTO agent_reliability.quota_windows AS w (owner_key, expires_at, used)
    VALUES (p_owner, at_time + make_interval(secs => settings.window_seconds), 1)
    ON CONFLICT (owner_key) DO UPDATE
    SET used = CASE WHEN w.expires_at <= at_time THEN 1 ELSE w.used + 1 END,
        expires_at = CASE WHEN w.expires_at <= at_time THEN EXCLUDED.expires_at ELSE w.expires_at END
    WHERE w.expires_at <= at_time OR w.used < settings.quota_cap;
  IF NOT FOUND THEN RETURN 'LIMIT'; END IF;

  IF p_request IS NOT NULL THEN
    INSERT INTO agent_reliability.request_claims AS r (owner_key, request_key, expires_at)
      VALUES (p_owner, p_request, at_time + make_interval(secs => greatest(settings.window_seconds, 900)))
      ON CONFLICT (owner_key, request_key) DO UPDATE SET expires_at = EXCLUDED.expires_at;
  END IF;
  RETURN 'ACCEPTED';
END;
$$;


--
-- Name: finish_provider(bytea, smallint, uuid, uuid); Type: FUNCTION; Schema: agent_reliability; Owner: -
--

CREATE FUNCTION agent_reliability.finish_provider(p_key bytea, p_slot smallint, p_owner uuid, p_token uuid) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM agent_reliability.settings WHERE key_fingerprint = p_key) THEN
    RAISE EXCEPTION 'agent coordination configuration invalid';
  END IF;
  DELETE FROM agent_reliability.provider_leases
  WHERE slot = p_slot AND owner_token = p_owner AND lease_token = p_token AND expires_at > clock_timestamp();
  RETURN FOUND;
END;
$$;


--
-- Name: prune(integer); Type: FUNCTION; Schema: agent_reliability; Owner: -
--

CREATE FUNCTION agent_reliability.prune(p_limit integer) RETURNS TABLE(quota_rows integer, request_rows integer, lease_rows integer)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
DECLARE at_time timestamptz := clock_timestamp();
BEGIN
  IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 500 THEN RAISE EXCEPTION 'agent cleanup limit invalid'; END IF;
  WITH victims AS (
    SELECT owner_key FROM agent_reliability.quota_windows
    WHERE expires_at <= at_time ORDER BY expires_at, owner_key LIMIT p_limit FOR UPDATE SKIP LOCKED
  )
  DELETE FROM agent_reliability.quota_windows AS w USING victims v WHERE w.owner_key = v.owner_key;
  GET DIAGNOSTICS quota_rows = ROW_COUNT;
  WITH victims AS (
    SELECT owner_key,request_key FROM agent_reliability.request_claims
    WHERE expires_at <= at_time ORDER BY expires_at,owner_key,request_key LIMIT p_limit FOR UPDATE SKIP LOCKED
  )
  DELETE FROM agent_reliability.request_claims AS r USING victims v
    WHERE (r.owner_key,r.request_key) = (v.owner_key,v.request_key);
  GET DIAGNOSTICS request_rows = ROW_COUNT;
  WITH victims AS (
    SELECT slot FROM agent_reliability.provider_leases
    WHERE expires_at <= at_time ORDER BY expires_at,slot LIMIT p_limit FOR UPDATE SKIP LOCKED
  )
  DELETE FROM agent_reliability.provider_leases AS l USING victims v WHERE l.slot = v.slot;
  GET DIAGNOSTICS lease_rows = ROW_COUNT;
  RETURN NEXT;
END;
$$;


--
-- Name: anonymize_reviews_before_user_delete(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.anonymize_reviews_before_user_delete() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  UPDATE reviews
  SET user_name = 'Người dùng đã xóa',
      user_avatar = NULL,
      ai_usage_allowed = false,
      consent_policy_version = NULL,
      updated_at = CURRENT_TIMESTAMP
  WHERE user_id = OLD.id;
  RETURN OLD;
END;
$$;


--
-- Name: hotel_address_derive(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.hotel_address_derive() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 NEW.full_address=concat_ws(', ',nullif(trim(concat_ws(' ',NEW.house_number,NEW.street_name)),''),nullif(NEW.ward_or_commune,''),nullif(NEW.administrative_area,''),NEW.province_or_city);
 NEW.normalized_address=hotel_normalize_vi(NEW.full_address); RETURN NEW;
END $$;


--
-- Name: hotel_all_nights_guard(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.hotel_all_nights_guard() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE item_id uuid; item hotel_booking_items%ROWTYPE; stay hotel_booking_stays%ROWTYPE; booking_status text; covered integer;
BEGIN
 IF TG_TABLE_NAME='hotel_booking_items' THEN item_id=NEW.id;
 ELSIF TG_OP='DELETE' THEN item_id=OLD.booking_item_id; ELSE item_id=NEW.booking_item_id; END IF;
 SELECT * INTO item FROM hotel_booking_items WHERE id=item_id; IF NOT FOUND THEN RETURN NULL; END IF;
 SELECT * INTO STRICT stay FROM hotel_booking_stays WHERE booking_id=item.booking_id;
 SELECT b.booking_status::text INTO STRICT booking_status FROM bookings b WHERE b.id=item.booking_id;
 SELECT count(*) INTO covered FROM hotel_room_allocations WHERE booking_item_id=item_id AND state='ACTIVE';
 IF booking_status IN ('PENDING','CONFIRMED','COMPLETED') AND covered<>stay.check_out-stay.check_in THEN RAISE EXCEPTION 'HOTEL_ALLOCATION_ALL_NIGHTS_REQUIRED'; END IF;
 IF booking_status IN ('CANCELLED','REJECTED') AND covered<>0 THEN RAISE EXCEPTION 'HOTEL_CANCEL_ALLOCATION_NOT_RELEASED'; END IF;
 RETURN NULL;
END $$;


--
-- Name: hotel_allocate_inventory(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.hotel_allocate_inventory() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE item hotel_booking_items%ROWTYPE; stay hotel_booking_stays%ROWTYPE; booking_status text;
BEGIN
 IF TG_OP='DELETE' THEN
  IF OLD.state='ACTIVE' THEN RAISE EXCEPTION 'HOTEL_ACTIVE_ALLOCATION_DELETE_DENIED'; END IF;
  RETURN OLD;
 END IF;
 SELECT * INTO STRICT item FROM hotel_booking_items WHERE id=NEW.booking_item_id;
 SELECT * INTO STRICT stay FROM hotel_booking_stays WHERE booking_id=item.booking_id;
 SELECT b.booking_status::text INTO STRICT booking_status FROM bookings b WHERE b.id=item.booking_id FOR SHARE;
 IF NEW.quantity<>item.quantity OR NEW.stay_date<stay.check_in OR NEW.stay_date>=stay.check_out THEN RAISE EXCEPTION 'HOTEL_ALLOCATION_STAY_MISMATCH'; END IF;
 IF TG_OP='INSERT' THEN
  IF NEW.state<>'ACTIVE' OR booking_status NOT IN ('PENDING','CONFIRMED') THEN RAISE EXCEPTION 'HOTEL_ALLOCATION_STATE_INVALID'; END IF;
  UPDATE hotel_room_inventory SET allocated_quantity=allocated_quantity+NEW.quantity
   WHERE room_type_id=NEW.room_type_id AND stay_date=NEW.stay_date AND NOT closed AND sellable_quantity-allocated_quantity>=NEW.quantity;
  IF NOT FOUND THEN RAISE EXCEPTION 'HOTEL_INVENTORY_UNAVAILABLE'; END IF;
 ELSE
  IF (NEW.id,NEW.booking_item_id,NEW.room_type_id,NEW.stay_date,NEW.quantity) IS DISTINCT FROM (OLD.id,OLD.booking_item_id,OLD.room_type_id,OLD.stay_date,OLD.quantity) THEN RAISE EXCEPTION 'HOTEL_ALLOCATION_IDENTITY_IMMUTABLE'; END IF;
  IF NEW.state IS DISTINCT FROM OLD.state THEN
   IF OLD.state<>'ACTIVE' OR NEW.state<>'RELEASED' OR booking_status NOT IN ('CANCELLED','REJECTED') THEN RAISE EXCEPTION 'HOTEL_ALLOCATION_RELEASE_DENIED'; END IF;
   UPDATE hotel_room_inventory SET allocated_quantity=allocated_quantity-OLD.quantity WHERE room_type_id=OLD.room_type_id AND stay_date=OLD.stay_date AND allocated_quantity>=OLD.quantity;
   IF NOT FOUND THEN RAISE EXCEPTION 'HOTEL_ALLOCATION_COUNTER_MISMATCH'; END IF;
  ELSIF NEW IS DISTINCT FROM OLD THEN RAISE EXCEPTION 'HOTEL_ALLOCATION_IMMUTABLE'; END IF;
 END IF; RETURN NEW;
END $$;


--
-- Name: hotel_booking_complete_guard(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.hotel_booking_complete_guard() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE target uuid; stay hotel_booking_stays%ROWTYPE; item_count integer; items_total numeric; broken integer;
BEGIN
 IF TG_TABLE_NAME='bookings' THEN target=NEW.id; ELSE target=NEW.booking_id; END IF;
 SELECT * INTO stay FROM hotel_booking_stays WHERE booking_id=target; IF NOT FOUND THEN RETURN NULL; END IF;
 SELECT count(*),sum(total_vnd) INTO item_count,items_total FROM hotel_booking_items WHERE booking_id=target;
 IF item_count=0 OR items_total<>stay.total_vnd THEN RAISE EXCEPTION 'HOTEL_BOOKING_TOTAL_OR_ITEMS_MISMATCH'; END IF;
 SELECT count(*) INTO broken FROM hotel_booking_items i JOIN bookings b ON b.id=i.booking_id
 WHERE i.booking_id=target AND (jsonb_array_length(i.occupancy)<>i.quantity OR
  (SELECT count(*) FROM hotel_room_allocations a WHERE a.booking_item_id=i.id AND a.state='ACTIVE') <>
   CASE WHEN b.booking_status IN ('CANCELLED','REJECTED') THEN 0 ELSE stay.check_out-stay.check_in END);
 IF broken>0 THEN RAISE EXCEPTION 'HOTEL_BOOKING_ALLOCATION_INCOMPLETE'; END IF;
 IF NOT EXISTS(SELECT 1 FROM bookings b WHERE b.id=target AND b.place_id=stay.place_id AND b.business_id=stay.business_id AND b.service_type='hotel' AND b.total_amount=stay.total_vnd) THEN
  RAISE EXCEPTION 'HOTEL_BOOKING_EXISTING_TOTAL_OR_IDENTITY_MISMATCH';
 END IF; RETURN NULL;
END $$;


--
-- Name: hotel_booking_identity_guard(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.hotel_booking_identity_guard() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM bookings b JOIN hotel_profiles h ON h.place_id=NEW.place_id
  WHERE b.id=NEW.booking_id AND b.place_id=NEW.place_id AND b.business_id=NEW.business_id AND h.business_id=NEW.business_id AND b.service_type='hotel') THEN
  RAISE EXCEPTION 'HOTEL_BOOKING_IDENTITY_MISMATCH';
 END IF;
 IF TG_OP='UPDATE' AND NEW IS DISTINCT FROM OLD THEN RAISE EXCEPTION 'HOTEL_BOOKING_SNAPSHOT_IMMUTABLE'; END IF;
 RETURN NEW;
END $$;


--
-- Name: hotel_child_revision(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.hotel_child_revision() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE target uuid;
BEGIN
 IF TG_OP='DELETE' THEN target=OLD.place_id; ELSE target=NEW.place_id; END IF;
 IF TG_OP='UPDATE' AND NEW.place_id<>OLD.place_id THEN RAISE EXCEPTION 'HOTEL_CHILD_SCOPE_IMMUTABLE'; END IF;
 IF TG_ARGV[0]='content' THEN UPDATE hotel_profiles SET content_version=content_version+1 WHERE place_id=target;
 ELSE UPDATE hotel_profiles SET commercial_version=commercial_version+1 WHERE place_id=target; END IF;
 RETURN NULL;
END $$;


--
-- Name: hotel_item_immutable(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.hotel_item_immutable() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN RAISE EXCEPTION 'HOTEL_BOOKING_ITEM_IMMUTABLE'; END $$;


--
-- Name: hotel_normalize_vi(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.hotel_normalize_vi(value text) RETURNS text
    LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
    AS $$
 SELECT trim(regexp_replace(regexp_replace(translate(lower(normalize(value,NFD)),'đ','d'),U&'[\0300-\036f]','','g'),'[^a-z0-9]+',' ','g'))
$$;


--
-- Name: hotel_place_identity_guard(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.hotel_place_identity_guard() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM hotel_profiles WHERE place_id=OLD.id) AND
    (NEW.category IS DISTINCT FROM OLD.category OR NEW.business_id IS DISTINCT FROM OLD.business_id) THEN
  RAISE EXCEPTION 'HOTEL_PROFILE_IDENTITY_REQUIRES_EXPLICIT_MIGRATION';
 END IF; RETURN NEW;
END $$;


--
-- Name: hotel_profile_identity_guard(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.hotel_profile_identity_guard() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 IF TG_OP='UPDATE' AND (NEW.place_id<>OLD.place_id OR NEW.business_id<>OLD.business_id) THEN
  RAISE EXCEPTION 'HOTEL_IDENTITY_IMMUTABLE';
 END IF;
 IF NOT EXISTS(SELECT 1 FROM places WHERE id=NEW.place_id AND category='hotel' AND business_id=NEW.business_id) THEN
  RAISE EXCEPTION 'HOTEL_PLACE_BUSINESS_MISMATCH';
 END IF;
 NEW.updated_at=now(); RETURN NEW;
END $$;


--
-- Name: hotel_profile_revision(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.hotel_profile_revision() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 IF (to_jsonb(NEW)-ARRAY['content_version','approved_content_version','commercial_version','updated_at','published_snapshot']) IS DISTINCT FROM
    (to_jsonb(OLD)-ARRAY['content_version','approved_content_version','commercial_version','updated_at','published_snapshot']) THEN
  NEW.content_version=OLD.content_version+1;
 END IF; RETURN NEW;
END $$;


--
-- Name: hotel_review_attribution_guard(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.hotel_review_attribution_guard() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM reviews r JOIN hotel_booking_items i ON i.id=NEW.booking_item_id
  JOIN hotel_booking_stays s ON s.booking_id=i.booking_id JOIN bookings b ON b.id=s.booking_id
  WHERE r.id=NEW.review_id AND r.booking_id=b.id AND r.user_id=b.user_id AND r.target_type IN ('place','hotel')
    AND r.target_id=i.place_id::text AND b.booking_status='COMPLETED' AND s.check_out<=(now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date) THEN
  RAISE EXCEPTION 'HOTEL_REVIEW_STAY_NOT_VERIFIED';
 END IF; RETURN NEW;
END $$;


--
-- Name: hotel_row_version(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.hotel_row_version() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 IF TG_OP='UPDATE' THEN NEW.version=OLD.version+1; ELSE NEW.version=1; END IF;
 NEW.updated_at=now(); RETURN NEW;
END $$;


--
-- Name: queue_place_review_insights(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.queue_place_review_insights(target text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $_$
BEGIN
 IF target ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' THEN
  INSERT INTO review_insight_jobs(place_id) SELECT id FROM places WHERE id=target::uuid
  ON CONFLICT(place_id) DO UPDATE SET revision=review_insight_jobs.revision+1,updated_at=now(),
   state='PENDING',attempts=0,last_error=NULL,next_attempt_at=now(),lease_token=NULL,lease_until=NULL;
  DELETE FROM review_insights WHERE place_id=target::uuid;
 END IF;
END $_$;


--
-- Name: review_ai_revision(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.review_ai_revision() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
 IF TG_OP='INSERT' THEN SELECT coalesce(max(review_revision),0)+1 INTO NEW.ai_revision FROM review_processing_events WHERE review_id=NEW.id;
 ELSE NEW.ai_revision=OLD.ai_revision+1; END IF;
 RETURN NEW;
END $$;


--
-- Name: review_ai_safe_text(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.review_ai_safe_text(raw text) RETURNS text
    LANGUAGE sql IMMUTABLE
    AS $$
 SELECT left(regexp_replace(regexp_replace(regexp_replace(coalesce(raw,''),
  '[[:alnum:]_.+%-]+@[[:alnum:].-]+\.[[:alpha:]]{2,}',' ','gi'),
  '(\+?[0-9][ .-]*){8,}',' ','g'),
  '(eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+|Bearer[[:space:]]+[^[:space:]]+)',' ','gi'),2000)
$$;


--
-- Name: review_attribution_changed(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.review_attribution_changed() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
 UPDATE reviews SET updated_at=now() WHERE id=COALESCE(NEW.review_id,OLD.review_id);
 RETURN NULL;
END $$;


--
-- Name: review_insight_change(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.review_insight_change() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE target text; rid uuid; rev bigint; kind text; place_rev bigint;
BEGIN
 IF TG_OP='DELETE' THEN target=OLD.target_id;rid=OLD.id;rev=OLD.ai_revision+1;kind='DELETED';
 ELSE target=NEW.target_id;rid=NEW.id;rev=NEW.ai_revision;
  kind=CASE WHEN TG_OP='INSERT' THEN 'CREATED'
   WHEN pg_trigger_depth()>1 THEN 'ATTRIBUTION'
   WHEN NEW.ai_usage_allowed IS DISTINCT FROM OLD.ai_usage_allowed THEN 'CONSENT'
   WHEN NEW.moderation_status IS DISTINCT FROM OLD.moderation_status THEN 'MODERATION' ELSE 'EDITED' END;
 END IF;
 IF TG_OP='UPDATE' AND OLD.target_id IS DISTINCT FROM NEW.target_id THEN PERFORM queue_place_review_insights(OLD.target_id); END IF;
 IF (TG_OP='DELETE' AND OLD.target_type IN ('place','hotel')) OR (TG_OP<>'DELETE' AND NEW.target_type IN ('place','hotel')) THEN
  PERFORM queue_place_review_insights(target);
  SELECT revision INTO place_rev FROM review_insight_jobs WHERE place_id=target::uuid;
  IF place_rev IS NOT NULL THEN
   INSERT INTO review_processing_events(review_id,review_revision,event_kind,place_id,place_revision)
    VALUES(rid,rev,kind,target::uuid,place_rev) ON CONFLICT DO NOTHING;
  END IF;
 END IF;
 RETURN NULL;
END $$;


--
-- Name: web_immutable_revision(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.web_immutable_revision() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 -- Allow only FK anonymization after actual account deletion. Content, version,
 -- reason and timestamps stay immutable; nulling a live author's ID is rejected.
 IF OLD.actor_user_id IS NOT NULL AND NEW.actor_user_id IS NULL
    AND (to_jsonb(NEW)-'actor_user_id')=(to_jsonb(OLD)-'actor_user_id')
    AND NOT EXISTS(SELECT 1 FROM users WHERE id=OLD.actor_user_id) THEN
  RETURN NEW;
 END IF;
 RAISE EXCEPTION 'CMS_REVISION_IMMUTABLE';
END $$;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: provider_leases; Type: TABLE; Schema: agent_reliability; Owner: -
--

CREATE TABLE agent_reliability.provider_leases (
    slot smallint NOT NULL,
    owner_token uuid NOT NULL,
    lease_token uuid NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    CONSTRAINT provider_leases_slot_check CHECK (((slot >= 1) AND (slot <= 8)))
);


--
-- Name: quota_windows; Type: TABLE; Schema: agent_reliability; Owner: -
--

CREATE TABLE agent_reliability.quota_windows (
    owner_key bytea NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    used integer NOT NULL,
    CONSTRAINT quota_windows_owner_key_check CHECK ((octet_length(owner_key) = 32)),
    CONSTRAINT quota_windows_used_check CHECK (((used >= 1) AND (used <= 1000)))
);


--
-- Name: request_claims; Type: TABLE; Schema: agent_reliability; Owner: -
--

CREATE TABLE agent_reliability.request_claims (
    owner_key bytea NOT NULL,
    request_key bytea NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    CONSTRAINT request_claims_owner_key_check CHECK ((octet_length(owner_key) = 32)),
    CONSTRAINT request_claims_request_key_check CHECK ((octet_length(request_key) = 32))
);


--
-- Name: settings; Type: TABLE; Schema: agent_reliability; Owner: -
--

CREATE TABLE agent_reliability.settings (
    singleton boolean DEFAULT true NOT NULL,
    quota_cap integer DEFAULT 20 NOT NULL,
    window_seconds integer DEFAULT 3600 NOT NULL,
    model_slots integer DEFAULT 1 NOT NULL,
    key_fingerprint bytea,
    CONSTRAINT settings_key_fingerprint_check CHECK ((octet_length(key_fingerprint) = 32)),
    CONSTRAINT settings_model_slots_check CHECK (((model_slots >= 1) AND (model_slots <= 8))),
    CONSTRAINT settings_quota_cap_check CHECK (((quota_cap >= 1) AND (quota_cap <= 1000))),
    CONSTRAINT settings_singleton_check CHECK (singleton),
    CONSTRAINT settings_window_seconds_check CHECK (((window_seconds >= 60) AND (window_seconds <= 86400)))
);


--
-- Name: admin_invitations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.admin_invitations (
    id uuid NOT NULL,
    email text NOT NULL,
    permissions text[] NOT NULL,
    token_hmac bytea NOT NULL,
    invited_by uuid NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    accepted_at timestamp with time zone,
    accepted_by uuid,
    revoked_at timestamp with time zone,
    CONSTRAINT admin_invitations_check CHECK ((NOT ((accepted_at IS NOT NULL) AND (revoked_at IS NOT NULL)))),
    CONSTRAINT admin_invitations_email_check CHECK ((((length(email) >= 3) AND (length(email) <= 255)) AND (email = lower(email)))),
    CONSTRAINT admin_invitations_permissions_check CHECK (((array_length(permissions, 1) >= 1) AND (array_length(permissions, 1) <= 10))),
    CONSTRAINT admin_invitations_token_hmac_check CHECK ((octet_length(token_hmac) = 32))
);


--
-- Name: admin_permissions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.admin_permissions (
    user_id uuid NOT NULL,
    permission text NOT NULL,
    granted_by uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT admin_permissions_permission_check CHECK ((permission = ANY (ARRAY['MANAGE_CUSTOMERS'::text, 'MANAGE_PARTNERS'::text, 'MANAGE_HOTELS'::text, 'APPROVE_HOTELS'::text, 'MANAGE_BOOKINGS'::text, 'MANAGE_REVIEWS'::text, 'MANAGE_TRAVEL_KNOWLEDGE'::text, 'MANAGE_WEBSITE_CONTENT'::text, 'VIEW_ANALYTICS'::text, 'VIEW_AUDIT_LOGS'::text])))
);


--
-- Name: ai_model_registry; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ai_model_registry (
    model_version character varying(100) NOT NULL,
    model_type character varying(40) NOT NULL,
    status character varying(20) DEFAULT 'DRAFT'::character varying NOT NULL,
    artifact_checksum character(64) NOT NULL,
    dataset_version character varying(100) NOT NULL,
    metrics jsonb DEFAULT '{}'::jsonb NOT NULL,
    feature_config jsonb DEFAULT '{}'::jsonb NOT NULL,
    activated_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT ai_model_registry_feature_config_check CHECK ((jsonb_typeof(feature_config) = 'object'::text)),
    CONSTRAINT ai_model_registry_metrics_check CHECK ((jsonb_typeof(metrics) = 'object'::text)),
    CONSTRAINT ai_model_registry_model_type_check CHECK (((model_type)::text = ANY ((ARRAY['REVIEW_INTELLIGENCE'::character varying, 'QUALITY_SCORER'::character varying, 'RECOMMENDER'::character varying, 'ITINERARY'::character varying])::text[]))),
    CONSTRAINT ai_model_registry_status_check CHECK (((status)::text = ANY ((ARRAY['DRAFT'::character varying, 'SHADOW'::character varying, 'ACTIVE'::character varying, 'RETIRED'::character varying])::text[])))
);


--
-- Name: audit_logs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.audit_logs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    actor_user_id uuid,
    action character varying(100) NOT NULL,
    entity_type character varying(100) NOT NULL,
    entity_id character varying(100) NOT NULL,
    previous_data jsonb,
    new_data jsonb,
    reason text,
    ip_address character varying(64),
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: auth_otp_challenges; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.auth_otp_challenges (
    id uuid NOT NULL,
    user_id uuid NOT NULL,
    email text NOT NULL,
    purpose text NOT NULL,
    session_version integer DEFAULT 0 NOT NULL,
    code_hmac bytea NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    attempts smallint DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    last_sent_at timestamp with time zone DEFAULT now() NOT NULL,
    consumed_at timestamp with time zone,
    revoked_at timestamp with time zone,
    CONSTRAINT auth_otp_challenges_attempts_check CHECK (((attempts >= 0) AND (attempts <= 5))),
    CONSTRAINT auth_otp_challenges_code_hmac_check CHECK ((octet_length(code_hmac) = 32)),
    CONSTRAINT auth_otp_challenges_purpose_check CHECK ((purpose = ANY (ARRAY['registration'::text, 'login'::text, 'password_reset'::text])))
);


--
-- Name: auth_otp_rate_limits; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.auth_otp_rate_limits (
    key_hmac bytea NOT NULL,
    window_start timestamp with time zone NOT NULL,
    event_count integer NOT NULL,
    CONSTRAINT auth_otp_rate_limits_event_count_check CHECK (((event_count >= 0) AND (event_count <= 100000))),
    CONSTRAINT auth_otp_rate_limits_key_hmac_check CHECK ((octet_length(key_hmac) = 32))
);


--
-- Name: auth_password_reset_grants; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.auth_password_reset_grants (
    id uuid NOT NULL,
    user_id uuid NOT NULL,
    session_version integer NOT NULL,
    grant_hmac bytea NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    consumed_at timestamp with time zone,
    CONSTRAINT auth_password_reset_grants_grant_hmac_check CHECK ((octet_length(grant_hmac) = 32))
);


--
-- Name: blog_comments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.blog_comments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    blog_id uuid NOT NULL,
    user_id uuid,
    user_name character varying(120) NOT NULL,
    comment text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    author_avatar text,
    image_url text
);


--
-- Name: blog_posts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.blog_posts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    title character varying(255) NOT NULL,
    slug character varying(255) NOT NULL,
    excerpt text NOT NULL,
    content text NOT NULL,
    destination_name character varying(120) NOT NULL,
    place_id uuid,
    author_id uuid,
    author_name character varying(120) NOT NULL,
    author_avatar text,
    cover_image text NOT NULL,
    cost_estimate character varying(100),
    trip_duration character varying(50),
    tags jsonb DEFAULT '[]'::jsonb,
    likes_count integer DEFAULT 0,
    is_featured boolean DEFAULT false,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    business_id uuid,
    status character varying(30) DEFAULT 'APPROVED'::character varying NOT NULL,
    CONSTRAINT blog_posts_status_check CHECK (((status)::text = ANY ((ARRAY['DRAFT'::character varying, 'PENDING'::character varying, 'APPROVED'::character varying, 'REJECTED'::character varying, 'SUSPENDED'::character varying])::text[])))
);


--
-- Name: booking_status_history; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.booking_status_history (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    booking_id uuid NOT NULL,
    old_status character varying(30),
    new_status character varying(30) NOT NULL,
    actor_user_id uuid,
    reason text,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: bookings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.bookings (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    booking_code character varying(30) NOT NULL,
    user_id uuid,
    service_type character varying(50) NOT NULL,
    service_id character varying(100) NOT NULL,
    service_name character varying(255) NOT NULL,
    customer_name character varying(120) NOT NULL,
    customer_email character varying(255) NOT NULL,
    customer_phone character varying(20) NOT NULL,
    booking_date date NOT NULL,
    return_date date,
    adults_count integer DEFAULT 1,
    children_count integer DEFAULT 0,
    unit_price numeric(15,2) NOT NULL,
    total_amount numeric(15,2) NOT NULL,
    payment_status character varying(30) DEFAULT 'unpaid'::character varying,
    booking_status character varying(30) DEFAULT 'PENDING'::character varying,
    notes text,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    business_id uuid,
    place_id uuid,
    tour_id uuid,
    ticket_id uuid,
    quantity integer DEFAULT 1 NOT NULL,
    discount_amount numeric(15,2) DEFAULT 0 NOT NULL,
    idempotency_key character varying(120),
    recommendation_request_id uuid,
    recommendation_item_id character varying(120),
    recommendation_item_type character varying(30),
    request_fingerprint character varying(64),
    payment_expires_at timestamp with time zone,
    CONSTRAINT bookings_payment_status_check CHECK (((payment_status)::text = ANY ((ARRAY['unpaid'::character varying, 'paid'::character varying, 'refunded'::character varying])::text[]))),
    CONSTRAINT bookings_quantity_check CHECK (((quantity > 0) AND (unit_price >= (0)::numeric) AND (total_amount >= (0)::numeric) AND (discount_amount >= (0)::numeric))),
    CONSTRAINT bookings_recommendation_attribution_check CHECK ((((recommendation_item_id IS NULL) AND (recommendation_item_type IS NULL) AND (recommendation_request_id IS NULL)) OR ((recommendation_item_id IS NOT NULL) AND ((recommendation_item_type)::text = ANY ((ARRAY['place'::character varying, 'hotel'::character varying, 'restaurant'::character varying, 'tour'::character varying, 'ticket'::character varying])::text[]))))),
    CONSTRAINT bookings_request_fingerprint_check CHECK (((request_fingerprint IS NULL) OR ((request_fingerprint)::text ~ '^[0-9a-f]{64}$'::text))),
    CONSTRAINT bookings_service_type_check CHECK (((service_type)::text = ANY ((ARRAY['tour'::character varying, 'hotel'::character varying, 'restaurant'::character varying, 'ticket'::character varying])::text[]))),
    CONSTRAINT bookings_status_phase3_check CHECK (((booking_status)::text = ANY ((ARRAY['PENDING'::character varying, 'CONFIRMED'::character varying, 'CANCELLED'::character varying, 'COMPLETED'::character varying, 'REJECTED'::character varying])::text[])))
);


--
-- Name: business_members; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.business_members (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    business_id uuid NOT NULL,
    user_id uuid NOT NULL,
    permissions jsonb DEFAULT '["MANAGE_BUSINESS", "MANAGE_BOOKINGS"]'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: businesses; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.businesses (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name character varying(255) NOT NULL,
    type character varying(30) NOT NULL,
    email character varying(255) NOT NULL,
    phone character varying(20) NOT NULL,
    address text NOT NULL,
    city character varying(120) NOT NULL,
    latitude numeric(10,7),
    longitude numeric(10,7),
    status character varying(20) DEFAULT 'ACTIVE'::character varying NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT businesses_status_check CHECK (((status)::text = ANY ((ARRAY['ACTIVE'::character varying, 'SUSPENDED'::character varying])::text[]))),
    CONSTRAINT businesses_type_check CHECK (((type)::text = ANY ((ARRAY['HOTEL'::character varying, 'HOMESTAY'::character varying, 'RESORT'::character varying, 'RESTAURANT'::character varying, 'TOUR_OPERATOR'::character varying])::text[])))
);


--
-- Name: cms_documents; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cms_documents (
    id uuid NOT NULL,
    kind text NOT NULL,
    key text NOT NULL,
    version integer NOT NULL,
    published_version integer,
    status text DEFAULT 'DRAFT'::text NOT NULL,
    "position" integer DEFAULT 0 NOT NULL,
    published_position integer DEFAULT 0 NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT cms_documents_check CHECK (((published_version IS NULL) OR ((published_version >= 1) AND (published_version <= version)))),
    CONSTRAINT cms_documents_key_check CHECK (((length(key) >= 1) AND (length(key) <= 80))),
    CONSTRAINT cms_documents_kind_check CHECK ((kind = ANY (ARRAY['BANNER'::text, 'SECTION'::text, 'SETTINGS'::text]))),
    CONSTRAINT cms_documents_position_check CHECK (("position" >= 0)),
    CONSTRAINT cms_documents_published_position_check CHECK ((published_position >= 0)),
    CONSTRAINT cms_documents_status_check CHECK ((status = ANY (ARRAY['DRAFT'::text, 'PUBLISHED'::text, 'SCHEDULED'::text, 'ARCHIVED'::text]))),
    CONSTRAINT cms_documents_version_check CHECK ((version > 0))
);


--
-- Name: cms_featured_hotels; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cms_featured_hotels (
    document_id uuid NOT NULL,
    version integer NOT NULL,
    place_id uuid NOT NULL,
    "position" integer NOT NULL,
    CONSTRAINT cms_featured_hotels_position_check CHECK ((("position" >= 0) AND ("position" <= 11)))
);


--
-- Name: cms_revisions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cms_revisions (
    document_id uuid NOT NULL,
    version integer NOT NULL,
    content jsonb NOT NULL,
    actor_user_id uuid,
    reason text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT cms_revisions_content_check CHECK ((jsonb_typeof(content) = 'object'::text)),
    CONSTRAINT cms_revisions_reason_check CHECK (((length(TRIM(BOTH FROM reason)) >= 1) AND (length(TRIM(BOTH FROM reason)) <= 1000))),
    CONSTRAINT cms_revisions_version_check CHECK ((version > 0))
);


--
-- Name: community_post_comments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.community_post_comments (
    id uuid NOT NULL,
    post_id uuid NOT NULL,
    user_id uuid,
    author_name character varying(120) NOT NULL,
    comment text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    author_avatar text,
    image_url text
);


--
-- Name: community_posts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.community_posts (
    id uuid NOT NULL,
    user_id uuid,
    author_name character varying(120) NOT NULL,
    post_type character varying(30) DEFAULT 'EXPERIENCE'::character varying NOT NULL,
    title character varying(240) NOT NULL,
    content text NOT NULL,
    destination_name character varying(120),
    images jsonb DEFAULT '[]'::jsonb NOT NULL,
    tags jsonb DEFAULT '[]'::jsonb NOT NULL,
    likes_count integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    author_avatar text,
    excerpt text,
    start_date character varying(30),
    trip_duration character varying(60),
    cost_estimate character varying(80)
);


--
-- Name: customer_memory_settings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.customer_memory_settings (
    customer_id uuid NOT NULL,
    enabled boolean DEFAULT false NOT NULL,
    allow_new boolean DEFAULT false NOT NULL,
    policy_version character varying(32),
    consented_at timestamp with time zone,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT customer_memory_settings_check CHECK (((NOT enabled) OR (((policy_version)::text = 'TRAVELGO_MEMORY_V1'::text) AND (consented_at IS NOT NULL))))
);


--
-- Name: customer_travel_preferences; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.customer_travel_preferences (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    customer_id uuid NOT NULL,
    type character varying(30) NOT NULL,
    value jsonb NOT NULL,
    source character varying(20) NOT NULL,
    status character varying(10) DEFAULT 'ACTIVE'::character varying NOT NULL,
    scope character varying(30) DEFAULT 'TRAVEL_ADVICE'::character varying NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT customer_travel_preferences_check CHECK (((((type)::text = 'quality'::text) AND (value = ANY (ARRAY['"quiet"'::jsonb, '"clean"'::jsonb, '"value"'::jsonb]))) OR (((type)::text = 'interest'::text) AND (value = ANY (ARRAY['"nature"'::jsonb, '"culture"'::jsonb, '"food"'::jsonb, '"relax"'::jsonb]))) OR (((type)::text = 'transportation'::text) AND (value = ANY (ARRAY['"car"'::jsonb, '"motorbike"'::jsonb]))) OR (((type)::text = 'pace'::text) AND (value = ANY (ARRAY['"relaxed"'::jsonb, '"balanced"'::jsonb, '"packed"'::jsonb]))))),
    CONSTRAINT customer_travel_preferences_scope_check CHECK (((scope)::text = 'TRAVEL_ADVICE'::text)),
    CONSTRAINT customer_travel_preferences_source_check CHECK (((source)::text = ANY ((ARRAY['DECLARED'::character varying, 'CONFIRMED'::character varying])::text[]))),
    CONSTRAINT customer_travel_preferences_status_check CHECK (((status)::text = ANY ((ARRAY['ACTIVE'::character varying, 'INACTIVE'::character varying])::text[])))
);


--
-- Name: direct_conversations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.direct_conversations (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    customer_id uuid NOT NULL,
    business_id uuid NOT NULL,
    place_id uuid,
    tour_id uuid,
    subject character varying(240) DEFAULT 'Hỗ trợ đặt dịch vụ'::character varying NOT NULL,
    last_message_at timestamp with time zone DEFAULT now() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: direct_messages; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.direct_messages (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    conversation_id uuid NOT NULL,
    sender_id uuid NOT NULL,
    sender_role character varying(20) NOT NULL,
    sender_name character varying(120) NOT NULL,
    body text NOT NULL,
    read_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT direct_messages_body_check CHECK (((char_length(btrim(body)) >= 1) AND (char_length(btrim(body)) <= 2000))),
    CONSTRAINT direct_messages_sender_role_check CHECK (((sender_role)::text = ANY ((ARRAY['CUSTOMER'::character varying, 'PARTNER'::character varying])::text[])))
);


--
-- Name: email_outbox; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.email_outbox (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    to_email character varying(255) NOT NULL,
    subject character varying(300) NOT NULL,
    template character varying(60) NOT NULL,
    html_body text NOT NULL,
    text_body text,
    status character varying(20) DEFAULT 'LOGGED'::character varying NOT NULL,
    provider character varying(40) DEFAULT 'LOCAL_OUTBOX'::character varying NOT NULL,
    error_message text,
    related_entity_type character varying(40),
    related_entity_id character varying(80),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT email_outbox_status_check CHECK (((status)::text = ANY ((ARRAY['SENT'::character varying, 'LOGGED'::character varying, 'FAILED'::character varying])::text[])))
);


--
-- Name: hotel_addresses; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.hotel_addresses (
    place_id uuid NOT NULL,
    house_number text,
    street_name text,
    ward_or_commune text,
    administrative_area text,
    province_code text NOT NULL,
    province_or_city text NOT NULL,
    tourism_destination_id text,
    full_address text NOT NULL,
    normalized_address text NOT NULL,
    street_key text GENERATED ALWAYS AS (regexp_replace(public.hotel_normalize_vi(street_name), '^(duong|d|street) +'::text, ''::text)) STORED,
    ward_key text GENERATED ALWAYS AS (regexp_replace(regexp_replace(public.hotel_normalize_vi(ward_or_commune), '^p +'::text, 'phuong '::text), '^x +'::text, 'xa '::text)) STORED,
    search_document tsvector GENERATED ALWAYS AS (to_tsvector('simple'::regconfig, public.hotel_normalize_vi(full_address))) STORED,
    latitude double precision,
    longitude double precision,
    location public.geometry(Point,4326) GENERATED ALWAYS AS (
CASE
    WHEN ((latitude IS NOT NULL) AND (longitude IS NOT NULL)) THEN public.st_setsrid(public.st_makepoint(longitude, latitude), 4326)
    ELSE NULL::public.geometry
END) STORED,
    coordinate_status text DEFAULT 'UNKNOWN'::text NOT NULL,
    coordinate_verified_at timestamp with time zone,
    coordinate_evidence text,
    source text NOT NULL,
    version bigint DEFAULT 1 NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT hotel_addresses_check CHECK (((latitude IS NULL) = (longitude IS NULL))),
    CONSTRAINT hotel_addresses_check1 CHECK ((((coordinate_status = 'UNKNOWN'::text) AND (latitude IS NULL) AND (coordinate_verified_at IS NULL) AND (coordinate_evidence IS NULL)) OR ((coordinate_status = 'PARTNER_PROVIDED'::text) AND (latitude IS NOT NULL) AND (coordinate_verified_at IS NULL) AND (coordinate_evidence IS NULL)) OR ((coordinate_status = 'VERIFIED'::text) AND (latitude IS NOT NULL) AND (coordinate_verified_at IS NOT NULL) AND (NULLIF(TRIM(BOTH FROM coordinate_evidence), ''::text) IS NOT NULL)))),
    CONSTRAINT hotel_addresses_coordinate_status_check CHECK ((coordinate_status = ANY (ARRAY['UNKNOWN'::text, 'PARTNER_PROVIDED'::text, 'VERIFIED'::text]))),
    CONSTRAINT hotel_addresses_latitude_check CHECK (((latitude >= ('-90'::integer)::double precision) AND (latitude <= (90)::double precision))),
    CONSTRAINT hotel_addresses_longitude_check CHECK (((longitude >= ('-180'::integer)::double precision) AND (longitude <= (180)::double precision))),
    CONSTRAINT hotel_addresses_source_check CHECK (((length(TRIM(BOTH FROM source)) >= 1) AND (length(TRIM(BOTH FROM source)) <= 200))),
    CONSTRAINT hotel_addresses_version_check CHECK ((version > 0))
);


--
-- Name: hotel_booking_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.hotel_booking_items (
    id uuid NOT NULL,
    booking_id uuid NOT NULL,
    place_id uuid NOT NULL,
    room_type_id uuid NOT NULL,
    rate_plan_id uuid NOT NULL,
    quantity integer NOT NULL,
    occupancy jsonb NOT NULL,
    total_vnd bigint NOT NULL,
    quote_snapshot jsonb NOT NULL,
    CONSTRAINT hotel_booking_items_occupancy_check CHECK ((jsonb_typeof(occupancy) = 'array'::text)),
    CONSTRAINT hotel_booking_items_quantity_check CHECK (((quantity >= 1) AND (quantity <= 10))),
    CONSTRAINT hotel_booking_items_quote_snapshot_check CHECK ((jsonb_typeof(quote_snapshot) = 'object'::text)),
    CONSTRAINT hotel_booking_items_total_vnd_check CHECK (((total_vnd >= 0) AND (total_vnd <= '9999999999999'::bigint)))
);


--
-- Name: hotel_booking_stays; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.hotel_booking_stays (
    booking_id uuid NOT NULL,
    place_id uuid NOT NULL,
    business_id uuid NOT NULL,
    contract text DEFAULT 'HOTEL_ROOM_NIGHT_V1'::text NOT NULL,
    currency character(3) DEFAULT 'VND'::bpchar NOT NULL,
    check_in date NOT NULL,
    check_out date NOT NULL,
    total_vnd bigint NOT NULL,
    source_version character(64) NOT NULL,
    quote_snapshot jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT hotel_booking_stays_check CHECK (((check_out > check_in) AND ((check_out - check_in) <= 90))),
    CONSTRAINT hotel_booking_stays_contract_check CHECK ((contract = 'HOTEL_ROOM_NIGHT_V1'::text)),
    CONSTRAINT hotel_booking_stays_currency_check CHECK ((currency = 'VND'::bpchar)),
    CONSTRAINT hotel_booking_stays_quote_snapshot_check CHECK ((jsonb_typeof(quote_snapshot) = 'object'::text)),
    CONSTRAINT hotel_booking_stays_source_version_check CHECK ((source_version ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT hotel_booking_stays_total_vnd_check CHECK (((total_vnd >= 0) AND (total_vnd <= '9999999999999'::bigint)))
);


--
-- Name: hotel_media; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.hotel_media (
    id uuid NOT NULL,
    place_id uuid NOT NULL,
    room_type_id uuid,
    storage_key text NOT NULL,
    mime_type text NOT NULL,
    size_bytes bigint NOT NULL,
    checksum_sha256 character(64) NOT NULL,
    rights text DEFAULT 'UNVERIFIED'::text NOT NULL,
    rights_evidence text,
    status text DEFAULT 'PENDING'::text NOT NULL,
    "position" integer NOT NULL,
    alt_text character varying(500) DEFAULT ''::character varying NOT NULL,
    version bigint DEFAULT 1 NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT hotel_media_check CHECK (((status <> 'APPROVED'::text) OR ((rights <> 'UNVERIFIED'::text) AND (NULLIF(TRIM(BOTH FROM rights_evidence), ''::text) IS NOT NULL)))),
    CONSTRAINT hotel_media_checksum_sha256_check CHECK ((checksum_sha256 ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT hotel_media_mime_type_check CHECK ((mime_type = ANY (ARRAY['image/jpeg'::text, 'image/png'::text, 'image/webp'::text, 'image/avif'::text]))),
    CONSTRAINT hotel_media_position_check CHECK (("position" >= 0)),
    CONSTRAINT hotel_media_rights_check CHECK ((rights = ANY (ARRAY['UNVERIFIED'::text, 'OWNED'::text, 'PARTNER_CONFIRMED'::text]))),
    CONSTRAINT hotel_media_size_bytes_check CHECK (((size_bytes >= 1) AND (size_bytes <= 10485760))),
    CONSTRAINT hotel_media_status_check CHECK ((status = ANY (ARRAY['PENDING'::text, 'APPROVED'::text, 'REJECTED'::text]))),
    CONSTRAINT hotel_media_storage_key_check CHECK (((storage_key ~ '^hotels/[a-zA-Z0-9/_\.-]+$'::text) AND (storage_key !~ '(^|/)\.\.(/|$)'::text))),
    CONSTRAINT hotel_media_version_check CHECK ((version > 0))
);


--
-- Name: hotel_profiles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.hotel_profiles (
    place_id uuid NOT NULL,
    business_id uuid NOT NULL,
    content_version bigint DEFAULT 1 NOT NULL,
    approved_content_version bigint,
    commercial_version bigint DEFAULT 1 NOT NULL,
    check_in_time time without time zone DEFAULT '14:00:00'::time without time zone NOT NULL,
    check_out_time time without time zone DEFAULT '12:00:00'::time without time zone NOT NULL,
    time_zone text DEFAULT 'Asia/Ho_Chi_Minh'::text NOT NULL,
    services jsonb DEFAULT '[]'::jsonb NOT NULL,
    policies jsonb DEFAULT '{}'::jsonb NOT NULL,
    published_snapshot jsonb,
    star_rating smallint,
    star_verified_at timestamp with time zone,
    star_evidence text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT hotel_profiles_check CHECK (((approved_content_version > 0) AND (approved_content_version <= content_version))),
    CONSTRAINT hotel_profiles_check1 CHECK ((((star_rating IS NULL) AND (star_verified_at IS NULL) AND (star_evidence IS NULL)) OR ((star_rating IS NOT NULL) AND (star_verified_at IS NOT NULL) AND (NULLIF(TRIM(BOTH FROM star_evidence), ''::text) IS NOT NULL)))),
    CONSTRAINT hotel_profiles_commercial_version_check CHECK ((commercial_version > 0)),
    CONSTRAINT hotel_profiles_content_version_check CHECK ((content_version > 0)),
    CONSTRAINT hotel_profiles_policies_check CHECK ((jsonb_typeof(policies) = 'object'::text)),
    CONSTRAINT hotel_profiles_published_snapshot_check CHECK (((published_snapshot IS NULL) OR (jsonb_typeof(published_snapshot) = 'object'::text))),
    CONSTRAINT hotel_profiles_services_check CHECK ((jsonb_typeof(services) = 'array'::text)),
    CONSTRAINT hotel_profiles_star_rating_check CHECK (((star_rating >= 1) AND (star_rating <= 5))),
    CONSTRAINT hotel_profiles_time_zone_check CHECK ((time_zone = 'Asia/Ho_Chi_Minh'::text))
);


--
-- Name: TABLE hotel_profiles; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.hotel_profiles IS 'Feature OFF until migration, publication adapter, canonical Place projection and legacy Booking bypass protection are accepted.';


--
-- Name: hotel_promotions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.hotel_promotions (
    id uuid NOT NULL,
    place_id uuid NOT NULL,
    room_type_id uuid,
    rate_plan_id uuid,
    name character varying(160) NOT NULL,
    description text DEFAULT ''::text NOT NULL,
    currency character(3) DEFAULT 'VND'::bpchar NOT NULL,
    kind text NOT NULL,
    value bigint NOT NULL,
    max_discount_vnd bigint,
    booking_starts_at timestamp with time zone NOT NULL,
    booking_ends_at timestamp with time zone NOT NULL,
    stay_from date NOT NULL,
    stay_until date NOT NULL,
    min_nights smallint NOT NULL,
    status text DEFAULT 'DRAFT'::text NOT NULL,
    version bigint DEFAULT 1 NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT hotel_promotions_check CHECK (((rate_plan_id IS NULL) OR (room_type_id IS NOT NULL))),
    CONSTRAINT hotel_promotions_check1 CHECK (((booking_ends_at > booking_starts_at) AND (stay_until > stay_from))),
    CONSTRAINT hotel_promotions_check2 CHECK ((((kind = 'PERCENT_BPS'::text) AND (value <= 10000)) OR ((kind = 'FIXED_STAY'::text) AND (value <= '1000000000000'::bigint)))),
    CONSTRAINT hotel_promotions_currency_check CHECK ((currency = 'VND'::bpchar)),
    CONSTRAINT hotel_promotions_kind_check CHECK ((kind = ANY (ARRAY['PERCENT_BPS'::text, 'FIXED_STAY'::text]))),
    CONSTRAINT hotel_promotions_max_discount_vnd_check CHECK (((max_discount_vnd >= 1) AND (max_discount_vnd <= '1000000000000'::bigint))),
    CONSTRAINT hotel_promotions_min_nights_check CHECK (((min_nights >= 1) AND (min_nights <= 90))),
    CONSTRAINT hotel_promotions_status_check CHECK ((status = ANY (ARRAY['DRAFT'::text, 'ACTIVE'::text, 'ARCHIVED'::text]))),
    CONSTRAINT hotel_promotions_value_check CHECK ((value > 0)),
    CONSTRAINT hotel_promotions_version_check CHECK ((version > 0))
);


--
-- Name: hotel_rate_calendar; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.hotel_rate_calendar (
    rate_plan_id uuid NOT NULL,
    room_type_id uuid NOT NULL,
    place_id uuid NOT NULL,
    stay_date date NOT NULL,
    amount_vnd bigint NOT NULL,
    closed boolean DEFAULT false NOT NULL,
    version bigint DEFAULT 1 NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT hotel_rate_calendar_amount_vnd_check CHECK (((amount_vnd >= 0) AND (amount_vnd <= '1000000000000'::bigint))),
    CONSTRAINT hotel_rate_calendar_version_check CHECK ((version > 0))
);


--
-- Name: hotel_rate_plans; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.hotel_rate_plans (
    id uuid NOT NULL,
    place_id uuid NOT NULL,
    room_type_id uuid NOT NULL,
    name character varying(160) NOT NULL,
    currency character(3) DEFAULT 'VND'::bpchar NOT NULL,
    price_basis text DEFAULT 'PER_ROOM_NIGHT'::text NOT NULL,
    base_amount_vnd bigint NOT NULL,
    valid_from date NOT NULL,
    valid_until date NOT NULL,
    min_nights smallint DEFAULT 1 NOT NULL,
    max_nights smallint DEFAULT 90 NOT NULL,
    included_adults smallint NOT NULL,
    extra_adult_vnd_per_night bigint,
    child_policy text DEFAULT 'UNKNOWN'::text NOT NULL,
    child_bands jsonb DEFAULT '[]'::jsonb NOT NULL,
    meal_plan text NOT NULL,
    cancellation jsonb NOT NULL,
    tax jsonb NOT NULL,
    fees jsonb DEFAULT '[]'::jsonb NOT NULL,
    mandatory_fees_known boolean DEFAULT false NOT NULL,
    status text DEFAULT 'DRAFT'::text NOT NULL,
    version bigint DEFAULT 1 NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT hotel_rate_plans_base_amount_vnd_check CHECK (((base_amount_vnd >= 0) AND (base_amount_vnd <= '1000000000000'::bigint))),
    CONSTRAINT hotel_rate_plans_cancellation_check CHECK ((jsonb_typeof(cancellation) = 'object'::text)),
    CONSTRAINT hotel_rate_plans_check CHECK (((valid_until > valid_from) AND (max_nights >= min_nights))),
    CONSTRAINT hotel_rate_plans_child_bands_check CHECK ((jsonb_typeof(child_bands) = 'array'::text)),
    CONSTRAINT hotel_rate_plans_child_policy_check CHECK ((child_policy = ANY (ARRAY['NOT_ALLOWED'::text, 'INCLUDED'::text, 'BANDS_REQUIRED'::text, 'UNKNOWN'::text]))),
    CONSTRAINT hotel_rate_plans_currency_check CHECK ((currency = 'VND'::bpchar)),
    CONSTRAINT hotel_rate_plans_extra_adult_vnd_per_night_check CHECK (((extra_adult_vnd_per_night >= 0) AND (extra_adult_vnd_per_night <= '1000000000000'::bigint))),
    CONSTRAINT hotel_rate_plans_fees_check CHECK ((jsonb_typeof(fees) = 'array'::text)),
    CONSTRAINT hotel_rate_plans_included_adults_check CHECK (((included_adults >= 1) AND (included_adults <= 20))),
    CONSTRAINT hotel_rate_plans_max_nights_check CHECK (((max_nights >= 1) AND (max_nights <= 90))),
    CONSTRAINT hotel_rate_plans_meal_plan_check CHECK ((meal_plan = ANY (ARRAY['ROOM_ONLY'::text, 'BREAKFAST_INCLUDED'::text]))),
    CONSTRAINT hotel_rate_plans_min_nights_check CHECK (((min_nights >= 1) AND (min_nights <= 90))),
    CONSTRAINT hotel_rate_plans_price_basis_check CHECK ((price_basis = 'PER_ROOM_NIGHT'::text)),
    CONSTRAINT hotel_rate_plans_status_check CHECK ((status = ANY (ARRAY['DRAFT'::text, 'ACTIVE'::text, 'ARCHIVED'::text]))),
    CONSTRAINT hotel_rate_plans_tax_check CHECK ((jsonb_typeof(tax) = 'object'::text)),
    CONSTRAINT hotel_rate_plans_version_check CHECK ((version > 0))
);


--
-- Name: hotel_review_stays; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.hotel_review_stays (
    review_id uuid NOT NULL,
    booking_item_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: TABLE hotel_review_stays; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.hotel_review_stays IS 'Attribution only. Existing ReviewService eligibility, moderation, consent and ReviewInsightService remain authoritative.';


--
-- Name: hotel_room_allocations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.hotel_room_allocations (
    id uuid NOT NULL,
    booking_item_id uuid NOT NULL,
    room_type_id uuid NOT NULL,
    stay_date date NOT NULL,
    quantity integer NOT NULL,
    state text DEFAULT 'ACTIVE'::text NOT NULL,
    released_at timestamp with time zone,
    release_reason text,
    CONSTRAINT hotel_room_allocations_check CHECK ((((state = 'ACTIVE'::text) AND (released_at IS NULL) AND (release_reason IS NULL)) OR ((state = 'RELEASED'::text) AND (released_at IS NOT NULL) AND (NULLIF(TRIM(BOTH FROM release_reason), ''::text) IS NOT NULL)))),
    CONSTRAINT hotel_room_allocations_quantity_check CHECK (((quantity >= 1) AND (quantity <= 10))),
    CONSTRAINT hotel_room_allocations_state_check CHECK ((state = ANY (ARRAY['ACTIVE'::text, 'RELEASED'::text])))
);


--
-- Name: hotel_room_inventory; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.hotel_room_inventory (
    room_type_id uuid NOT NULL,
    place_id uuid NOT NULL,
    stay_date date NOT NULL,
    sellable_quantity integer NOT NULL,
    allocated_quantity integer DEFAULT 0 NOT NULL,
    closed boolean DEFAULT false NOT NULL,
    version bigint DEFAULT 1 NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT hotel_room_inventory_allocated_quantity_check CHECK ((allocated_quantity >= 0)),
    CONSTRAINT hotel_room_inventory_check CHECK ((allocated_quantity <= sellable_quantity)),
    CONSTRAINT hotel_room_inventory_sellable_quantity_check CHECK (((sellable_quantity >= 0) AND (sellable_quantity <= 100000))),
    CONSTRAINT hotel_room_inventory_version_check CHECK ((version > 0))
);


--
-- Name: hotel_room_types; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.hotel_room_types (
    id uuid NOT NULL,
    place_id uuid NOT NULL,
    name character varying(160) NOT NULL,
    description text NOT NULL,
    area_m2 numeric(8,2),
    bedrooms smallint,
    bathrooms smallint,
    beds jsonb NOT NULL,
    extra_bed_available boolean,
    max_occupancy smallint NOT NULL,
    max_adults smallint NOT NULL,
    max_children smallint NOT NULL,
    view text DEFAULT 'UNKNOWN'::text NOT NULL,
    balcony boolean,
    has_window boolean,
    kitchen boolean,
    private_bathroom boolean,
    amenities text[] DEFAULT '{}'::text[] NOT NULL,
    status text DEFAULT 'DRAFT'::text NOT NULL,
    version bigint DEFAULT 1 NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT hotel_room_types_amenities_check CHECK ((amenities <@ ARRAY['WIFI'::text, 'TV'::text, 'AIR_CONDITIONING'::text, 'REFRIGERATOR'::text, 'MINIBAR'::text, 'BATHTUB'::text, 'SHOWER'::text, 'HAIR_DRYER'::text, 'KITCHEN'::text, 'BALCONY'::text, 'WORK_DESK'::text, 'PRIVATE_POOL'::text, 'SAFE'::text, 'TOWELS'::text, 'ACCESSIBLE_BATHROOM'::text])),
    CONSTRAINT hotel_room_types_area_m2_check CHECK (((area_m2 > (0)::numeric) AND (area_m2 <= (10000)::numeric))),
    CONSTRAINT hotel_room_types_bathrooms_check CHECK (((bathrooms >= 0) AND (bathrooms <= 30))),
    CONSTRAINT hotel_room_types_bedrooms_check CHECK (((bedrooms >= 0) AND (bedrooms <= 30))),
    CONSTRAINT hotel_room_types_beds_check CHECK (((jsonb_typeof(beds) = 'array'::text) AND ((jsonb_array_length(beds) >= 1) AND (jsonb_array_length(beds) <= 8)))),
    CONSTRAINT hotel_room_types_check CHECK (((max_adults <= max_occupancy) AND (max_children <= max_occupancy))),
    CONSTRAINT hotel_room_types_max_adults_check CHECK (((max_adults >= 1) AND (max_adults <= 20))),
    CONSTRAINT hotel_room_types_max_children_check CHECK (((max_children >= 0) AND (max_children <= 10))),
    CONSTRAINT hotel_room_types_max_occupancy_check CHECK (((max_occupancy >= 1) AND (max_occupancy <= 30))),
    CONSTRAINT hotel_room_types_status_check CHECK ((status = ANY (ARRAY['DRAFT'::text, 'ACTIVE'::text, 'ARCHIVED'::text]))),
    CONSTRAINT hotel_room_types_version_check CHECK ((version > 0)),
    CONSTRAINT hotel_room_types_view_check CHECK ((view = ANY (ARRAY['SEA'::text, 'MOUNTAIN'::text, 'CITY'::text, 'GARDEN'::text, 'LAKE'::text, 'POOL'::text, 'NONE'::text, 'UNKNOWN'::text])))
);


--
-- Name: language_contributions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.language_contributions (
    candidate_id uuid NOT NULL,
    customer_id uuid NOT NULL,
    consent_version character varying(60) NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT language_contributions_consent_version_check CHECK (((consent_version)::text = 'TRAVELGO_LANGUAGE_CONTRIBUTION_V1'::text))
);


--
-- Name: language_feedback_events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.language_feedback_events (
    id uuid NOT NULL,
    customer_id uuid NOT NULL,
    kind character varying(20) NOT NULL,
    outcome character varying(12) NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    expires_at timestamp with time zone DEFAULT (now() + '90 days'::interval) NOT NULL,
    CONSTRAINT language_feedback_events_kind_check CHECK (((kind)::text = ANY ((ARRAY['LANGUAGE'::character varying, 'INTENT'::character varying, 'REFERENT'::character varying, 'CRITERIA'::character varying, 'HELPFULNESS'::character varying, 'DATA_GAP'::character varying])::text[]))),
    CONSTRAINT language_feedback_events_outcome_check CHECK (((outcome)::text = ANY ((ARRAY['CORRECT'::character varying, 'INCORRECT'::character varying, 'UNKNOWN'::character varying])::text[])))
);


--
-- Name: language_learning_settings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.language_learning_settings (
    customer_id uuid NOT NULL,
    enabled boolean DEFAULT false NOT NULL,
    allow_new boolean DEFAULT false NOT NULL,
    contribution_enabled boolean DEFAULT false NOT NULL,
    policy_version character varying(60),
    contribution_policy character varying(60),
    revision integer DEFAULT 1 NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT language_learning_settings_check CHECK (((NOT enabled) OR ((policy_version)::text = 'TRAVELGO_LANGUAGE_MEMORY_V1'::text))),
    CONSTRAINT language_learning_settings_check1 CHECK (((NOT contribution_enabled) OR ((contribution_policy)::text = 'TRAVELGO_LANGUAGE_CONTRIBUTION_V1'::text))),
    CONSTRAINT language_learning_settings_revision_check CHECK ((revision > 0))
);


--
-- Name: language_lexicon_versions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.language_lexicon_versions (
    candidate_id uuid NOT NULL,
    version integer NOT NULL,
    snapshot jsonb NOT NULL,
    actor_id uuid,
    reason character varying(240) NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: partner_applications; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.partner_applications (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    representative_name character varying(120) NOT NULL,
    business_name character varying(255) NOT NULL,
    business_type character varying(30) NOT NULL,
    email character varying(255) NOT NULL,
    phone character varying(20) NOT NULL,
    address text NOT NULL,
    city character varying(120) NOT NULL,
    latitude numeric(10,7),
    longitude numeric(10,7),
    image_urls jsonb DEFAULT '[]'::jsonb NOT NULL,
    verification_details jsonb DEFAULT '{}'::jsonb NOT NULL,
    status character varying(30) DEFAULT 'PENDING'::character varying NOT NULL,
    decision_reason text,
    reviewed_by uuid,
    reviewed_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT partner_applications_business_type_check CHECK (((business_type)::text = ANY ((ARRAY['HOTEL'::character varying, 'HOMESTAY'::character varying, 'RESORT'::character varying, 'RESTAURANT'::character varying, 'TOUR_OPERATOR'::character varying])::text[]))),
    CONSTRAINT partner_applications_status_check CHECK (((status)::text = ANY ((ARRAY['PENDING'::character varying, 'APPROVED'::character varying, 'REJECTED'::character varying, 'NEEDS_MORE_INFO'::character varying, 'SUSPENDED'::character varying])::text[])))
);


--
-- Name: partner_review_replies; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.partner_review_replies (
    review_id uuid NOT NULL,
    business_id uuid NOT NULL,
    actor_user_id uuid,
    text text,
    deleted_at timestamp with time zone,
    version integer NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT partner_review_replies_check CHECK (((text IS NULL) = (deleted_at IS NOT NULL))),
    CONSTRAINT partner_review_replies_text_check CHECK (((length(TRIM(BOTH FROM text)) >= 1) AND (length(TRIM(BOTH FROM text)) <= 2000))),
    CONSTRAINT partner_review_replies_version_check CHECK ((version > 0))
);


--
-- Name: payment_transactions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.payment_transactions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    booking_id uuid NOT NULL,
    user_id uuid NOT NULL,
    provider character varying(20) NOT NULL,
    transaction_ref character varying(80) NOT NULL,
    amount_vnd bigint NOT NULL,
    currency character(3) DEFAULT 'VND'::bpchar NOT NULL,
    status character varying(20) DEFAULT 'PENDING'::character varying NOT NULL,
    signature character varying(128) NOT NULL,
    qr_payload text NOT NULL,
    bank_code character varying(40),
    paid_at timestamp with time zone,
    expires_at timestamp with time zone NOT NULL,
    metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT payment_transactions_amount_vnd_check CHECK ((amount_vnd >= 0)),
    CONSTRAINT payment_transactions_provider_check CHECK (((provider)::text = ANY ((ARRAY['VNPAY'::character varying, 'MOMO'::character varying])::text[]))),
    CONSTRAINT payment_transactions_status_check CHECK (((status)::text = ANY ((ARRAY['PENDING'::character varying, 'PAID'::character varying, 'FAILED'::character varying, 'EXPIRED'::character varying, 'CANCELLED'::character varying])::text[])))
);


--
-- Name: personal_language_mappings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.personal_language_mappings (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    customer_id uuid NOT NULL,
    expression character varying(48) NOT NULL,
    normalized_expression character varying(48) NOT NULL,
    concept_id character varying(160) NOT NULL,
    concept_type character varying(40) NOT NULL,
    domain character varying(40) NOT NULL,
    scope character varying(10) DEFAULT 'PERSONAL'::character varying NOT NULL,
    source character varying(30) DEFAULT 'USER_CONFIRMED'::character varying NOT NULL,
    status character varying(12) DEFAULT 'ACTIVE'::character varying NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    expires_at timestamp with time zone DEFAULT (now() + '90 days'::interval) NOT NULL,
    CONSTRAINT personal_language_mappings_scope_check CHECK (((scope)::text = 'PERSONAL'::text)),
    CONSTRAINT personal_language_mappings_source_check CHECK (((source)::text = 'USER_CONFIRMED'::text)),
    CONSTRAINT personal_language_mappings_status_check CHECK (((status)::text = ANY ((ARRAY['ACTIVE'::character varying, 'REVOKED'::character varying])::text[]))),
    CONSTRAINT personal_language_mappings_version_check CHECK ((version > 0))
);


--
-- Name: places; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.places (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name character varying(255) NOT NULL,
    slug character varying(255) NOT NULL,
    category character varying(50) NOT NULL,
    summary text NOT NULL,
    description text,
    city character varying(100) NOT NULL,
    province character varying(100) NOT NULL,
    address text NOT NULL,
    latitude double precision NOT NULL,
    longitude double precision NOT NULL,
    location public.geometry(Point,4326),
    price_from numeric(15,2) DEFAULT 0,
    rating numeric(3,2) DEFAULT 5.00,
    review_count integer DEFAULT 0,
    bayesian_rating numeric(3,2) DEFAULT 5.00,
    duration character varying(50),
    hero_image text NOT NULL,
    gallery_images jsonb DEFAULT '[]'::jsonb,
    highlights jsonb DEFAULT '[]'::jsonb,
    amenities jsonb DEFAULT '[]'::jsonb,
    itinerary jsonb DEFAULT '[]'::jsonb,
    is_featured boolean DEFAULT false,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    business_id uuid,
    district character varying(120),
    opening_hours jsonb DEFAULT '{}'::jsonb NOT NULL,
    contact_info jsonb DEFAULT '{}'::jsonb NOT NULL,
    status character varying(30) DEFAULT 'APPROVED'::character varying NOT NULL,
    catalog_metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
    approved_at timestamp with time zone,
    CONSTRAINT places_category_check CHECK (((category)::text = ANY ((ARRAY['tour'::character varying, 'attraction'::character varying, 'hotel'::character varying, 'restaurant'::character varying])::text[]))),
    CONSTRAINT places_status_check CHECK (((status)::text = ANY ((ARRAY['DRAFT'::character varying, 'PENDING'::character varying, 'APPROVED'::character varying, 'REJECTED'::character varying, 'SUSPENDED'::character varying])::text[])))
);


--
-- Name: platform_owner; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.platform_owner (
    singleton boolean DEFAULT true NOT NULL,
    user_id uuid NOT NULL,
    provisioned_at timestamp with time zone DEFAULT now() NOT NULL,
    approved_reference text NOT NULL,
    CONSTRAINT platform_owner_approved_reference_check CHECK (((length(approved_reference) >= 8) AND (length(approved_reference) <= 120))),
    CONSTRAINT platform_owner_singleton_check CHECK (singleton)
);


--
-- Name: recommendation_candidates; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.recommendation_candidates (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    request_id uuid NOT NULL,
    item_id character varying(120) NOT NULL,
    item_type character varying(30) NOT NULL,
    eligible boolean NOT NULL,
    eligibility_code character varying(80) NOT NULL,
    returned boolean DEFAULT true NOT NULL,
    rank_position integer,
    score numeric(8,6),
    score_breakdown jsonb DEFAULT '{}'::jsonb NOT NULL,
    reason_codes jsonb DEFAULT '[]'::jsonb NOT NULL,
    policy_version character varying(100) NOT NULL,
    model_version character varying(100) NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT recommendation_candidates_breakdown_check CHECK (((jsonb_typeof(score_breakdown) = 'object'::text) AND (octet_length((score_breakdown)::text) <= 2048))),
    CONSTRAINT recommendation_candidates_item_type_check CHECK (((item_type)::text = ANY ((ARRAY['place'::character varying, 'hotel'::character varying, 'restaurant'::character varying, 'tour'::character varying, 'ticket'::character varying, 'blog'::character varying])::text[]))),
    CONSTRAINT recommendation_candidates_rank_check CHECK ((((returned = false) AND (rank_position IS NULL)) OR ((returned = true) AND (eligible = true) AND (rank_position > 0)))),
    CONSTRAINT recommendation_candidates_reasons_check CHECK (((jsonb_typeof(reason_codes) = 'array'::text) AND (octet_length((reason_codes)::text) <= 1024))),
    CONSTRAINT recommendation_candidates_score_check CHECK (((score IS NULL) OR ((score >= (0)::numeric) AND (score <= (1)::numeric))))
);


--
-- Name: recommendation_impressions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.recommendation_impressions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    request_id uuid NOT NULL,
    user_id uuid,
    session_id character varying(120) NOT NULL,
    item_id character varying(120) NOT NULL,
    item_type character varying(30) NOT NULL,
    rank_position integer NOT NULL,
    score numeric(6,5) NOT NULL,
    score_breakdown jsonb DEFAULT '{}'::jsonb NOT NULL,
    reason text,
    model_version character varying(100) NOT NULL,
    context jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT recommendation_impressions_context_check CHECK ((jsonb_typeof(context) = 'object'::text)),
    CONSTRAINT recommendation_impressions_item_type_check CHECK (((item_type)::text = ANY ((ARRAY['place'::character varying, 'hotel'::character varying, 'restaurant'::character varying, 'tour'::character varying, 'ticket'::character varying, 'blog'::character varying])::text[]))),
    CONSTRAINT recommendation_impressions_rank_position_check CHECK ((rank_position > 0)),
    CONSTRAINT recommendation_impressions_score_breakdown_check CHECK ((jsonb_typeof(score_breakdown) = 'object'::text)),
    CONSTRAINT recommendation_impressions_score_check CHECK (((score >= (0)::numeric) AND (score <= (1)::numeric))),
    CONSTRAINT recommendation_impressions_session_id_check CHECK (((char_length((session_id)::text) >= 8) AND (char_length((session_id)::text) <= 120)))
);


--
-- Name: recommendation_requests; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.recommendation_requests (
    request_id uuid NOT NULL,
    user_id uuid NOT NULL,
    session_id character varying(120) NOT NULL,
    ui_surface character varying(60) NOT NULL,
    filters jsonb DEFAULT '{}'::jsonb NOT NULL,
    explicit_preferences jsonb DEFAULT '[]'::jsonb NOT NULL,
    algorithm_version character varying(100) NOT NULL,
    policy_version character varying(100) NOT NULL,
    model_version character varying(100) NOT NULL,
    config_version character varying(100) NOT NULL,
    environment character varying(20) NOT NULL,
    analytics_consent boolean NOT NULL,
    personalization_consent boolean NOT NULL,
    experiment_key character varying(100),
    experiment_variant character varying(60) DEFAULT 'CONTROL'::character varying NOT NULL,
    assignment_probability numeric(6,5),
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    CONSTRAINT recommendation_requests_consent_check CHECK (((NOT personalization_consent) OR analytics_consent)),
    CONSTRAINT recommendation_requests_environment_check CHECK (((environment)::text = ANY ((ARRAY['production'::character varying, 'development'::character varying, 'test'::character varying])::text[]))),
    CONSTRAINT recommendation_requests_experiment_check CHECK ((((experiment_key IS NULL) AND ((experiment_variant)::text = 'CONTROL'::text) AND (assignment_probability IS NULL)) OR ((experiment_key IS NOT NULL) AND ((assignment_probability >= (0)::numeric) AND (assignment_probability <= (1)::numeric))))),
    CONSTRAINT recommendation_requests_filters_check CHECK (((jsonb_typeof(filters) = 'object'::text) AND (octet_length((filters)::text) <= 2048))),
    CONSTRAINT recommendation_requests_preferences_check CHECK (((jsonb_typeof(explicit_preferences) = 'array'::text) AND (octet_length((explicit_preferences)::text) <= 1024))),
    CONSTRAINT recommendation_requests_session_check CHECK (((char_length((session_id)::text) >= 8) AND (char_length((session_id)::text) <= 120)))
);


--
-- Name: recommendation_visible_impressions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.recommendation_visible_impressions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    client_ack_id uuid NOT NULL,
    request_id uuid NOT NULL,
    candidate_id uuid NOT NULL,
    user_id uuid NOT NULL,
    session_id character varying(120) NOT NULL,
    item_id character varying(120) NOT NULL,
    item_type character varying(30) NOT NULL,
    ui_surface character varying(60) NOT NULL,
    visibility_rule_version character varying(80) NOT NULL,
    visible_ratio numeric(4,3) NOT NULL,
    dwell_ms integer NOT NULL,
    visible_at timestamp with time zone NOT NULL,
    acknowledged_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    environment character varying(20) NOT NULL,
    personalization_allowed boolean NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    CONSTRAINT recommendation_visible_dwell_check CHECK (((dwell_ms >= 2000) AND (dwell_ms <= 3600000))),
    CONSTRAINT recommendation_visible_environment_check CHECK (((environment)::text = ANY ((ARRAY['production'::character varying, 'development'::character varying, 'test'::character varying])::text[]))),
    CONSTRAINT recommendation_visible_impressions_item_type_check CHECK (((item_type)::text = ANY ((ARRAY['place'::character varying, 'hotel'::character varying, 'restaurant'::character varying, 'tour'::character varying, 'ticket'::character varying, 'blog'::character varying])::text[]))),
    CONSTRAINT recommendation_visible_ratio_check CHECK (((visible_ratio >= 0.5) AND (visible_ratio <= (1)::numeric))),
    CONSTRAINT recommendation_visible_session_check CHECK (((char_length((session_id)::text) >= 8) AND (char_length((session_id)::text) <= 120)))
);


--
-- Name: review_ai_targets; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.review_ai_targets WITH (security_barrier='true') AS
 SELECT p.id AS place_id,
    p.category,
    (((p.status)::text = 'APPROVED'::text) AND ((p.business_id IS NULL) OR ((b.status)::text = 'ACTIVE'::text)) AND (((p.category)::text <> 'hotel'::text) OR (h.approved_content_version = h.content_version))) AS eligible,
    ((COALESCE((p.catalog_metadata ->> 'testOnly'::text), 'false'::text) = 'true'::text) OR (COALESCE((p.catalog_metadata ->> 'source'::text), ''::text) = 'DEMO'::text)) AS is_demo
   FROM ((public.places p
     LEFT JOIN public.businesses b ON ((b.id = p.business_id)))
     LEFT JOIN public.hotel_profiles h ON ((h.place_id = p.id)));


--
-- Name: reviews; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.reviews (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    target_type character varying(50) NOT NULL,
    target_id character varying(100) NOT NULL,
    user_id uuid,
    user_name character varying(120) NOT NULL,
    user_avatar text,
    rating numeric(2,1) NOT NULL,
    rating_service numeric(2,1),
    rating_price numeric(2,1),
    rating_location numeric(2,1),
    rating_experience numeric(2,1),
    comment text NOT NULL,
    images jsonb DEFAULT '[]'::jsonb,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    booking_id uuid,
    verification_status character varying(20) DEFAULT 'UNVERIFIED'::character varying NOT NULL,
    verified_at timestamp with time zone,
    moderation_status character varying(20) DEFAULT 'PUBLISHED'::character varying NOT NULL,
    moderation_reason text,
    moderated_by uuid,
    moderated_at timestamp with time zone,
    source character varying(30) DEFAULT 'LEGACY'::character varying NOT NULL,
    environment character varying(20) DEFAULT 'development'::character varying NOT NULL,
    criteria_provided jsonb DEFAULT '{"price": false, "service": false, "location": false, "experience": false}'::jsonb NOT NULL,
    ai_usage_allowed boolean DEFAULT false NOT NULL,
    consent_policy_version character varying(20),
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    ai_revision bigint DEFAULT 1 NOT NULL,
    CONSTRAINT reviews_ai_revision_check CHECK ((ai_revision > 0)),
    CONSTRAINT reviews_criteria_provided_check CHECK (((jsonb_typeof(criteria_provided) = 'object'::text) AND (criteria_provided ?& ARRAY['service'::text, 'price'::text, 'location'::text, 'experience'::text]) AND (((((criteria_provided - 'service'::text) - 'price'::text) - 'location'::text) - 'experience'::text) = '{}'::jsonb) AND (jsonb_typeof((criteria_provided -> 'service'::text)) = 'boolean'::text) AND (jsonb_typeof((criteria_provided -> 'price'::text)) = 'boolean'::text) AND (jsonb_typeof((criteria_provided -> 'location'::text)) = 'boolean'::text) AND (jsonb_typeof((criteria_provided -> 'experience'::text)) = 'boolean'::text))),
    CONSTRAINT reviews_environment_check CHECK (((environment)::text = ANY ((ARRAY['production'::character varying, 'development'::character varying, 'test'::character varying])::text[]))),
    CONSTRAINT reviews_moderation_status_check CHECK (((moderation_status)::text = ANY ((ARRAY['PENDING'::character varying, 'PUBLISHED'::character varying, 'HIDDEN'::character varying, 'REJECTED'::character varying])::text[]))),
    CONSTRAINT reviews_rating_check CHECK (((rating >= 1.0) AND (rating <= 5.0))),
    CONSTRAINT reviews_rating_experience_check CHECK (((rating_experience IS NULL) OR ((rating_experience >= (1)::numeric) AND (rating_experience <= (5)::numeric)))),
    CONSTRAINT reviews_rating_location_check CHECK (((rating_location IS NULL) OR ((rating_location >= (1)::numeric) AND (rating_location <= (5)::numeric)))),
    CONSTRAINT reviews_rating_price_check CHECK (((rating_price IS NULL) OR ((rating_price >= (1)::numeric) AND (rating_price <= (5)::numeric)))),
    CONSTRAINT reviews_rating_service_check CHECK (((rating_service IS NULL) OR ((rating_service >= (1)::numeric) AND (rating_service <= (5)::numeric)))),
    CONSTRAINT reviews_source_check CHECK (((source)::text = ANY ((ARRAY['LEGACY'::character varying, 'CUSTOMER_SUBMISSION'::character varying])::text[]))),
    CONSTRAINT reviews_target_type_check CHECK (((target_type)::text = ANY ((ARRAY['place'::character varying, 'hotel'::character varying, 'restaurant'::character varying, 'tour'::character varying])::text[]))),
    CONSTRAINT reviews_verification_provenance_check CHECK (((((verification_status)::text = 'VERIFIED'::text) AND (booking_id IS NOT NULL) AND (verified_at IS NOT NULL)) OR (((verification_status)::text = 'UNVERIFIED'::text) AND (verified_at IS NULL)))),
    CONSTRAINT reviews_verification_status_check CHECK (((verification_status)::text = ANY ((ARRAY['VERIFIED'::character varying, 'UNVERIFIED'::character varying])::text[])))
);


--
-- Name: user_telemetry_consents; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.user_telemetry_consents (
    user_id uuid NOT NULL,
    analytics_enabled boolean DEFAULT false NOT NULL,
    personalization_enabled boolean DEFAULT false NOT NULL,
    policy_version character varying(20) DEFAULT '1.0'::character varying NOT NULL,
    consented_at timestamp with time zone,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT user_telemetry_consents_personalization_requires_analytics CHECK (((NOT personalization_enabled) OR analytics_enabled))
);


--
-- Name: review_ai_inputs; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.review_ai_inputs WITH (security_barrier='true') AS
 SELECT r.id AS review_id,
    t.place_id,
    r.ai_revision,
    r.rating,
    r.verification_status,
    r.created_at,
    r.updated_at,
    t.category,
    t.is_demo,
        CASE
            WHEN (((r.verification_status)::text = 'VERIFIED'::text) AND ((b.booking_status)::text = 'COMPLETED'::text) AND (s.check_out <= ((now() AT TIME ZONE 'Asia/Ho_Chi_Minh'::text))::date) AND (r.booking_id = i.booking_id) AND (r.user_id = b.user_id) AND (i.place_id = t.place_id) AND (((i.quote_snapshot -> 'room'::text) ->> 'id'::text) = (i.room_type_id)::text)) THEN i.room_type_id
            ELSE NULL::uuid
        END AS room_type_id,
    public.review_ai_safe_text(r.comment) AS comment
   FROM (((((public.reviews r
     JOIN public.review_ai_targets t ON ((((t.place_id)::text = (r.target_id)::text) AND t.eligible)))
     LEFT JOIN public.hotel_review_stays a ON ((a.review_id = r.id)))
     LEFT JOIN public.hotel_booking_items i ON ((i.id = a.booking_item_id)))
     LEFT JOIN public.hotel_booking_stays s ON ((s.booking_id = i.booking_id)))
     LEFT JOIN public.bookings b ON ((b.id = s.booking_id)))
  WHERE (((r.target_type)::text = ANY ((ARRAY['place'::character varying, 'hotel'::character varying])::text[])) AND ((r.moderation_status)::text = 'PUBLISHED'::text) AND r.ai_usage_allowed AND (((r.consent_policy_version)::text = 'REVIEW_INSIGHTS_V1'::text) OR (((r.consent_policy_version)::text = '1.0'::text) AND (EXISTS ( SELECT 1
           FROM public.user_telemetry_consents c
          WHERE ((c.user_id = r.user_id) AND c.analytics_enabled AND c.personalization_enabled))))));


--
-- Name: review_insight_jobs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.review_insight_jobs (
    place_id uuid NOT NULL,
    revision bigint DEFAULT 1 NOT NULL,
    processed_revision bigint DEFAULT 0 NOT NULL,
    attempts integer DEFAULT 0 NOT NULL,
    last_error character varying(80),
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    state text DEFAULT 'PENDING'::text NOT NULL,
    claimed_revision bigint,
    lease_token uuid,
    lease_until timestamp with time zone,
    heartbeat_at timestamp with time zone,
    next_attempt_at timestamp with time zone DEFAULT now() NOT NULL,
    last_success_at timestamp with time zone,
    CONSTRAINT review_insight_jobs_state_check CHECK ((state = ANY (ARRAY['PENDING'::text, 'RUNNING'::text, 'COMPLETED'::text, 'FAILED'::text])))
);


--
-- Name: review_insights; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.review_insights (
    place_id uuid NOT NULL,
    source_revision bigint NOT NULL,
    method character varying(80) NOT NULL,
    status character varying(20) NOT NULL,
    data jsonb NOT NULL,
    computed_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT review_insights_data_check CHECK ((jsonb_typeof(data) = 'object'::text)),
    CONSTRAINT review_insights_status_check CHECK (((status)::text = ANY ((ARRAY['READY'::character varying, 'INSUFFICIENT'::character varying])::text[])))
);


--
-- Name: review_processing_events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.review_processing_events (
    review_id uuid NOT NULL,
    review_revision bigint NOT NULL,
    event_kind text NOT NULL,
    processing_version text DEFAULT 'REVIEW_SCOPED_V4'::text NOT NULL,
    place_id uuid NOT NULL,
    place_revision bigint NOT NULL,
    state text DEFAULT 'PENDING'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    processed_at timestamp with time zone,
    CONSTRAINT review_processing_events_event_kind_check CHECK ((event_kind = ANY (ARRAY['CREATED'::text, 'EDITED'::text, 'MODERATION'::text, 'CONSENT'::text, 'ATTRIBUTION'::text, 'DELETED'::text, 'RECONCILE'::text]))),
    CONSTRAINT review_processing_events_review_revision_check CHECK ((review_revision > 0)),
    CONSTRAINT review_processing_events_state_check CHECK ((state = ANY (ARRAY['PENDING'::text, 'RUNNING'::text, 'COMPLETED'::text, 'FAILED'::text])))
);


--
-- Name: TABLE review_processing_events; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.review_processing_events IS 'Transactional review outbox, revision identity and tombstones only; no comment/customer/contact. Retain processed tombstones at most90days under bounded operator policy.';


--
-- Name: review_reports; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.review_reports (
    review_id uuid NOT NULL,
    reporter_id uuid NOT NULL,
    reason character varying(30) NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT review_reports_reason_check CHECK (((reason)::text = ANY ((ARRAY['SPAM'::character varying, 'ABUSE'::character varying, 'PRIVACY'::character varying, 'MISLEADING'::character varying])::text[])))
);


--
-- Name: review_worker_state; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.review_worker_state (
    state_key text NOT NULL,
    heartbeat_at timestamp with time zone,
    last_success_at timestamp with time zone,
    next_reconcile_at timestamp with time zone DEFAULT now() NOT NULL,
    reconcile_cursor uuid,
    reconcile_token uuid,
    reconcile_until timestamp with time zone,
    metrics jsonb DEFAULT '{}'::jsonb NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT review_worker_state_metrics_check CHECK ((jsonb_typeof(metrics) = 'object'::text))
);


--
-- Name: TABLE review_worker_state; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.review_worker_state IS 'Persistent bounded daily reconcile cursor/lease and worker heartbeat; timestamps UTC.';


--
-- Name: schema_migrations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.schema_migrations (
    filename character varying(255) NOT NULL,
    checksum character(64) NOT NULL,
    applied_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: shared_language_lexicon; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.shared_language_lexicon (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    expression character varying(48) NOT NULL,
    normalized_expression character varying(48) NOT NULL,
    concept_id character varying(160) NOT NULL,
    concept_type character varying(40) NOT NULL,
    domain character varying(40) NOT NULL,
    status character varying(12) DEFAULT 'CANDIDATE'::character varying NOT NULL,
    source character varying(30) DEFAULT 'USER_CONTRIBUTION'::character varying NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    reviewed_by uuid,
    reviewed_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    expires_at timestamp with time zone DEFAULT (now() + '30 days'::interval) NOT NULL,
    CONSTRAINT shared_language_lexicon_check CHECK ((((status)::text <> 'APPROVED'::text) OR ((reviewed_by IS NOT NULL) AND (reviewed_at IS NOT NULL)))),
    CONSTRAINT shared_language_lexicon_source_check CHECK (((source)::text = 'USER_CONTRIBUTION'::text)),
    CONSTRAINT shared_language_lexicon_status_check CHECK (((status)::text = ANY ((ARRAY['CANDIDATE'::character varying, 'APPROVED'::character varying, 'REJECTED'::character varying, 'REVOKED'::character varying])::text[]))),
    CONSTRAINT shared_language_lexicon_version_check CHECK ((version > 0))
);


--
-- Name: tickets; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.tickets (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    title character varying(255) NOT NULL,
    type character varying(50) NOT NULL,
    operator character varying(100) NOT NULL,
    departure_city character varying(100) NOT NULL,
    arrival_city character varying(100) NOT NULL,
    departure_time timestamp with time zone NOT NULL,
    arrival_time timestamp with time zone,
    duration character varying(50),
    price numeric(15,2) NOT NULL,
    original_price numeric(15,2),
    available_seats integer DEFAULT 50,
    features jsonb DEFAULT '[]'::jsonb,
    image_url text,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    business_id uuid,
    place_id uuid,
    tour_id uuid,
    capacity integer DEFAULT 50 NOT NULL,
    valid_from timestamp with time zone,
    valid_until timestamp with time zone,
    status character varying(20) DEFAULT 'ACTIVE'::character varying NOT NULL,
    CONSTRAINT tickets_capacity_check CHECK (((capacity >= 0) AND (available_seats >= 0) AND (available_seats <= capacity))),
    CONSTRAINT tickets_status_check CHECK (((status)::text = ANY ((ARRAY['ACTIVE'::character varying, 'INACTIVE'::character varying])::text[]))),
    CONSTRAINT tickets_type_check CHECK (((type)::text = ANY ((ARRAY['flight'::character varying, 'bus'::character varying, 'train'::character varying, 'tour'::character varying, 'sightseeing'::character varying])::text[])))
);


--
-- Name: tour_places; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.tour_places (
    tour_id uuid NOT NULL,
    place_id uuid NOT NULL,
    day_number integer,
    sort_order integer DEFAULT 0 NOT NULL
);


--
-- Name: tours; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.tours (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    business_id uuid NOT NULL,
    title character varying(255) NOT NULL,
    slug character varying(255) NOT NULL,
    destination_city character varying(120) NOT NULL,
    departure_city character varying(120) NOT NULL,
    duration_days integer NOT NULL,
    duration_nights integer DEFAULT 0 NOT NULL,
    category character varying(30) NOT NULL,
    summary text NOT NULL,
    description text NOT NULL,
    meeting_point text,
    hero_image text NOT NULL,
    gallery_images jsonb DEFAULT '[]'::jsonb NOT NULL,
    price_vnd numeric(15,2) NOT NULL,
    capacity integer DEFAULT 1 NOT NULL,
    available_capacity integer DEFAULT 1 NOT NULL,
    rating numeric(3,2) DEFAULT 0 NOT NULL,
    review_count integer DEFAULT 0 NOT NULL,
    inclusions jsonb DEFAULT '[]'::jsonb NOT NULL,
    exclusions jsonb DEFAULT '[]'::jsonb NOT NULL,
    highlights jsonb DEFAULT '[]'::jsonb NOT NULL,
    itinerary_days jsonb DEFAULT '[]'::jsonb NOT NULL,
    start_date date,
    end_date date,
    is_template boolean DEFAULT false NOT NULL,
    status character varying(30) DEFAULT 'DRAFT'::character varying NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT tours_available_capacity_check CHECK ((available_capacity >= 0)),
    CONSTRAINT tours_capacity_check CHECK ((capacity >= 0)),
    CONSTRAINT tours_category_check CHECK (((category)::text = ANY ((ARRAY['beach'::character varying, 'culture'::character varying, 'nature'::character varying, 'resort'::character varying, 'adventure'::character varying])::text[]))),
    CONSTRAINT tours_check CHECK ((available_capacity <= capacity)),
    CONSTRAINT tours_check1 CHECK (((end_date IS NULL) OR (start_date IS NULL) OR (end_date >= start_date))),
    CONSTRAINT tours_duration_days_check CHECK ((duration_days > 0)),
    CONSTRAINT tours_duration_nights_check CHECK ((duration_nights >= 0)),
    CONSTRAINT tours_price_vnd_check CHECK ((price_vnd >= (0)::numeric)),
    CONSTRAINT tours_status_check CHECK (((status)::text = ANY ((ARRAY['DRAFT'::character varying, 'PENDING'::character varying, 'APPROVED'::character varying, 'REJECTED'::character varying, 'SUSPENDED'::character varying])::text[])))
);


--
-- Name: travel_web_candidates; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.travel_web_candidates (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    source_id uuid NOT NULL,
    source_version integer NOT NULL,
    canonical_url character varying(600) NOT NULL,
    content_hash character(64) NOT NULL,
    extraction jsonb NOT NULL,
    quality character varying(20) NOT NULL,
    status character varying(20) DEFAULT 'DRAFT'::character varying NOT NULL,
    knowledge_id uuid,
    version integer DEFAULT 1 NOT NULL,
    reviewed_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT travel_web_candidates_extraction_check CHECK ((octet_length((extraction)::text) <= 100000)),
    CONSTRAINT travel_web_candidates_quality_check CHECK (((quality)::text = ANY ((ARRAY['UNREVIEWED'::character varying, 'INCOMPLETE'::character varying, 'CORROBORATED'::character varying, 'CONFLICTING'::character varying, 'STALE'::character varying])::text[]))),
    CONSTRAINT travel_web_candidates_status_check CHECK (((status)::text = ANY ((ARRAY['DRAFT'::character varying, 'APPROVED'::character varying, 'REJECTED'::character varying, 'STALE'::character varying])::text[])))
);


--
-- Name: travel_web_jobs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.travel_web_jobs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    source_id uuid NOT NULL,
    url character varying(600) NOT NULL,
    kind character varying(20) NOT NULL,
    next_due timestamp with time zone DEFAULT now() NOT NULL,
    lease_until timestamp with time zone,
    lease_token uuid,
    attempts integer DEFAULT 0 NOT NULL,
    etag character varying(200),
    last_modified character varying(100),
    last_error character varying(80),
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT travel_web_jobs_attempts_check CHECK ((attempts >= 0)),
    CONSTRAINT travel_web_jobs_kind_check CHECK (((kind)::text = ANY ((ARRAY['DISCOVER'::character varying, 'ARTICLE'::character varying])::text[])))
);


--
-- Name: travel_web_sources; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.travel_web_sources (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    domain character varying(253) NOT NULL,
    config jsonb NOT NULL,
    permission character varying(20) DEFAULT 'UNKNOWN'::character varying NOT NULL,
    review_status character varying(20) DEFAULT 'UNREVIEWED'::character varying NOT NULL,
    enabled boolean DEFAULT false NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    history jsonb DEFAULT '[]'::jsonb NOT NULL,
    last_success timestamp with time zone,
    last_attempt timestamp with time zone,
    last_error character varying(80),
    reviewed_by uuid,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT travel_web_sources_check CHECK (((NOT enabled) OR (((permission)::text = 'ALLOWED'::text) AND ((review_status)::text = 'APPROVED'::text) AND (reviewed_by IS NOT NULL)))),
    CONSTRAINT travel_web_sources_config_check CHECK ((octet_length((config)::text) <= 180000)),
    CONSTRAINT travel_web_sources_permission_check CHECK (((permission)::text = ANY ((ARRAY['UNKNOWN'::character varying, 'ALLOWED'::character varying, 'DENIED'::character varying])::text[]))),
    CONSTRAINT travel_web_sources_review_status_check CHECK (((review_status)::text = ANY ((ARRAY['UNREVIEWED'::character varying, 'APPROVED'::character varying, 'REVOKED'::character varying])::text[]))),
    CONSTRAINT travel_web_sources_version_check CHECK ((version > 0))
);


--
-- Name: trip_sessions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.trip_sessions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    name character varying(255) NOT NULL,
    destination_city character varying(120) NOT NULL,
    departure_city character varying(120) NOT NULL,
    start_date date NOT NULL,
    end_date date NOT NULL,
    days_count integer NOT NULL,
    total_budget_vnd numeric(15,2) DEFAULT 0 NOT NULL,
    estimated_cost_vnd numeric(15,2) DEFAULT 0 NOT NULL,
    actual_spent_vnd numeric(15,2) DEFAULT 0 NOT NULL,
    pacing character varying(20) DEFAULT 'balanced'::character varying NOT NULL,
    status character varying(20) DEFAULT 'upcoming'::character varying NOT NULL,
    preferences jsonb DEFAULT '[]'::jsonb NOT NULL,
    itinerary jsonb DEFAULT '[]'::jsonb NOT NULL,
    selected_place_ids jsonb DEFAULT '[]'::jsonb NOT NULL,
    selected_tour_ids jsonb DEFAULT '[]'::jsonb NOT NULL,
    checkins jsonb DEFAULT '[]'::jsonb NOT NULL,
    progress_percent integer DEFAULT 0 NOT NULL,
    notes text,
    is_public boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    planner_metadata jsonb,
    CONSTRAINT trip_sessions_check CHECK ((end_date >= start_date)),
    CONSTRAINT trip_sessions_days_count_check CHECK ((days_count > 0)),
    CONSTRAINT trip_sessions_pacing_check CHECK (((pacing)::text = ANY ((ARRAY['relaxed'::character varying, 'balanced'::character varying, 'packed'::character varying])::text[]))),
    CONSTRAINT trip_sessions_planner_metadata_check CHECK (((planner_metadata IS NULL) OR ((jsonb_typeof(planner_metadata) = 'object'::text) AND (octet_length((planner_metadata)::text) <= 32768)))),
    CONSTRAINT trip_sessions_progress_percent_check CHECK (((progress_percent >= 0) AND (progress_percent <= 100))),
    CONSTRAINT trip_sessions_status_check CHECK (((status)::text = ANY ((ARRAY['upcoming'::character varying, 'active'::character varying, 'completed'::character varying, 'cancelled'::character varying])::text[])))
);


--
-- Name: uploaded_media; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.uploaded_media (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    driver character varying(20) DEFAULT 'local'::character varying NOT NULL,
    storage_key text NOT NULL,
    public_url text NOT NULL,
    mime_type character varying(80) NOT NULL,
    size_bytes bigint NOT NULL,
    checksum_sha256 character(64) NOT NULL,
    purpose character varying(40) DEFAULT 'general'::character varying NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT uploaded_media_driver_check CHECK (((driver)::text = ANY ((ARRAY['local'::character varying, 's3'::character varying, 'cloudinary'::character varying])::text[]))),
    CONSTRAINT uploaded_media_size_bytes_check CHECK ((size_bytes > 0))
);


--
-- Name: user_events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.user_events (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid,
    session_id character varying(120) NOT NULL,
    request_id uuid,
    item_id character varying(120) NOT NULL,
    item_type character varying(30) NOT NULL,
    event_type character varying(40) NOT NULL,
    source character varying(50) DEFAULT 'organic'::character varying NOT NULL,
    context jsonb DEFAULT '{}'::jsonb NOT NULL,
    occurred_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    contract_version character varying(10) DEFAULT '1.0'::character varying NOT NULL,
    client_event_id uuid,
    environment character varying(20) DEFAULT 'development'::character varying NOT NULL,
    ui_surface character varying(60) DEFAULT 'legacy'::character varying NOT NULL,
    origin character varying(20) DEFAULT 'LEGACY'::character varying NOT NULL,
    personalization_allowed boolean DEFAULT false NOT NULL,
    expires_at timestamp with time zone,
    CONSTRAINT user_events_client_identity_check CHECK ((((origin)::text <> 'CLIENT'::text) OR ((client_event_id IS NOT NULL) AND (user_id IS NOT NULL)))),
    CONSTRAINT user_events_context_check CHECK ((jsonb_typeof(context) = 'object'::text)),
    CONSTRAINT user_events_context_size_check CHECK ((octet_length((context)::text) <= 2048)),
    CONSTRAINT user_events_contract_version_check CHECK (((contract_version)::text = '1.0'::text)),
    CONSTRAINT user_events_environment_check CHECK (((environment)::text = ANY ((ARRAY['production'::character varying, 'development'::character varying, 'test'::character varying])::text[]))),
    CONSTRAINT user_events_event_type_check CHECK (((event_type)::text = ANY ((ARRAY['SEARCH'::character varying, 'VIEW'::character varying, 'CLICK'::character varying, 'FAVORITE'::character varying, 'UNFAVORITE'::character varying, 'ADD_TO_TRIP'::character varying, 'REMOVE_FROM_TRIP'::character varying, 'BOOKING_CREATED'::character varying, 'BOOKING_CONFIRMED'::character varying, 'BOOKING_COMPLETED'::character varying, 'BOOKING_CANCELLED'::character varying, 'REVIEW_CREATED'::character varying, 'MAP_OPENED'::character varying, 'ROUTE_VIEWED'::character varying])::text[]))),
    CONSTRAINT user_events_item_id_check CHECK (((char_length((item_id)::text) >= 1) AND (char_length((item_id)::text) <= 120))),
    CONSTRAINT user_events_item_type_check CHECK (((item_type)::text = ANY ((ARRAY['place'::character varying, 'hotel'::character varying, 'restaurant'::character varying, 'tour'::character varying, 'ticket'::character varying, 'blog'::character varying, 'booking'::character varying, 'trip'::character varying])::text[]))),
    CONSTRAINT user_events_origin_check CHECK (((origin)::text = ANY ((ARRAY['CLIENT'::character varying, 'SERVER'::character varying, 'LEGACY'::character varying])::text[]))),
    CONSTRAINT user_events_retention_check CHECK ((((origin)::text = 'LEGACY'::text) OR (expires_at IS NOT NULL))),
    CONSTRAINT user_events_session_id_check CHECK (((char_length((session_id)::text) >= 8) AND (char_length((session_id)::text) <= 120)))
);


--
-- Name: user_favorites; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.user_favorites (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    place_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: user_profile_extras; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.user_profile_extras (
    user_id uuid NOT NULL,
    bio text,
    gender character varying(20),
    birth_date character varying(20),
    cover_url text,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: user_roles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.user_roles (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    role character varying(30) NOT NULL,
    granted_by uuid,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT user_roles_role_check CHECK (((role)::text = ANY ((ARRAY['CUSTOMER'::character varying, 'PARTNER'::character varying, 'ADMIN'::character varying, 'SUPER_ADMIN'::character varying])::text[])))
);


--
-- Name: user_travel_maps; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.user_travel_maps (
    user_id uuid NOT NULL,
    visited_provinces jsonb DEFAULT '[]'::jsonb NOT NULL,
    wishlist_provinces jsonb DEFAULT '[]'::jsonb NOT NULL,
    notes jsonb DEFAULT '{}'::jsonb NOT NULL,
    map_color character varying(20) DEFAULT '#f97316'::character varying NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: users; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.users (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    full_name character varying(120) NOT NULL,
    email character varying(255) NOT NULL,
    password_hash character varying(255) NOT NULL,
    phone character varying(20),
    role character varying(20) DEFAULT 'user'::character varying,
    avatar_url text,
    bio text,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    email_verified_at timestamp with time zone,
    CONSTRAINT users_role_check CHECK (((role)::text = ANY ((ARRAY['user'::character varying, 'admin'::character varying, 'partner'::character varying])::text[])))
);


--
-- Name: verified_travel_knowledge; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.verified_travel_knowledge (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    location_id character varying(120) NOT NULL,
    place_id uuid,
    topic character varying(30) NOT NULL,
    title character varying(160) NOT NULL,
    content text NOT NULL,
    source_type character varying(30) NOT NULL,
    source_url character varying(600),
    internal_source_id character varying(120),
    provenance jsonb NOT NULL,
    status character varying(20) DEFAULT 'DRAFT'::character varying NOT NULL,
    public_use boolean DEFAULT false NOT NULL,
    reviewed_at timestamp with time zone,
    valid_from timestamp with time zone,
    expires_at timestamp with time zone,
    version integer DEFAULT 1 NOT NULL,
    reviewed_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT verified_travel_knowledge_check CHECK ((((status)::text <> 'APPROVED'::text) OR ((reviewed_at IS NOT NULL) AND (reviewed_by IS NOT NULL) AND public_use))),
    CONSTRAINT verified_travel_knowledge_check1 CHECK (((expires_at IS NULL) OR (valid_from IS NULL) OR (expires_at > valid_from))),
    CONSTRAINT verified_travel_knowledge_check2 CHECK (((((source_type)::text = 'INTERNAL_CATALOG'::text) AND (internal_source_id IS NOT NULL) AND (place_id IS NOT NULL)) OR (((source_type)::text <> 'INTERNAL_CATALOG'::text) AND (source_url IS NOT NULL)))),
    CONSTRAINT verified_travel_knowledge_content_check CHECK (((length(content) >= 1) AND (length(content) <= 900))),
    CONSTRAINT verified_travel_knowledge_source_type_check CHECK (((source_type)::text = ANY ((ARRAY['INTERNAL_CATALOG'::character varying, 'OFFICIAL'::character varying, 'PARTNER_VERIFIED'::character varying, 'EXTERNAL_REVIEWED'::character varying])::text[]))),
    CONSTRAINT verified_travel_knowledge_status_check CHECK (((status)::text = ANY ((ARRAY['DRAFT'::character varying, 'APPROVED'::character varying, 'REVOKED'::character varying])::text[]))),
    CONSTRAINT verified_travel_knowledge_topic_check CHECK (((topic)::text = ANY ((ARRAY['overview'::character varying, 'experience'::character varying, 'culture'::character varying, 'family'::character varying, 'visit'::character varying, 'preparation'::character varying, 'hours'::character varying, 'rules'::character varying, 'cost'::character varying])::text[]))),
    CONSTRAINT verified_travel_knowledge_version_check CHECK ((version > 0))
);


--
-- Name: web_account_security; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.web_account_security (
    user_id uuid NOT NULL,
    status text DEFAULT 'ACTIVE'::text NOT NULL,
    status_reason text,
    version integer DEFAULT 1 NOT NULL,
    token_version integer DEFAULT 0 NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT web_account_security_status_check CHECK ((status = ANY (ARRAY['ACTIVE'::text, 'SUSPENDED'::text]))),
    CONSTRAINT web_account_security_status_reason_check CHECK ((length(status_reason) <= 1000)),
    CONSTRAINT web_account_security_token_version_check CHECK ((token_version >= 0)),
    CONSTRAINT web_account_security_version_check CHECK ((version > 0))
);


--
-- Name: web_media; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.web_media (
    id uuid NOT NULL,
    owner_user_id uuid,
    kind text NOT NULL,
    storage_key text NOT NULL,
    mime text DEFAULT 'image/webp'::text NOT NULL,
    bytes integer NOT NULL,
    sha256 character(64) NOT NULL,
    width integer NOT NULL,
    height integer NOT NULL,
    rights text NOT NULL,
    rights_evidence text NOT NULL,
    alt_text text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT web_media_alt_text_check CHECK (((length(TRIM(BOTH FROM alt_text)) >= 1) AND (length(TRIM(BOTH FROM alt_text)) <= 300))),
    CONSTRAINT web_media_bytes_check CHECK (((bytes >= 1) AND (bytes <= 10485760))),
    CONSTRAINT web_media_height_check CHECK (((height >= 16) AND (height <= 8000))),
    CONSTRAINT web_media_kind_check CHECK ((kind = ANY (ARRAY['CMS'::text, 'AVATAR'::text]))),
    CONSTRAINT web_media_mime_check CHECK ((mime = 'image/webp'::text)),
    CONSTRAINT web_media_rights_check CHECK ((rights = ANY (ARRAY['OWNED'::text, 'LICENSED'::text]))),
    CONSTRAINT web_media_rights_evidence_check CHECK (((length(TRIM(BOTH FROM rights_evidence)) >= 1) AND (length(TRIM(BOTH FROM rights_evidence)) <= 2000))),
    CONSTRAINT web_media_storage_key_check CHECK ((storage_key ~ '^(cms|avatars)/[a-f0-9-]{36}/[a-f0-9-]{36}\.webp$'::text)),
    CONSTRAINT web_media_width_check CHECK (((width >= 16) AND (width <= 8000)))
);


--
-- Name: web_notifications; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.web_notifications (
    id uuid NOT NULL,
    user_id uuid NOT NULL,
    type text NOT NULL,
    title text NOT NULL,
    body text NOT NULL,
    href text NOT NULL,
    read_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    event_key text NOT NULL,
    CONSTRAINT web_notifications_body_check CHECK ((length(body) <= 1000)),
    CONSTRAINT web_notifications_href_check CHECK (((href ~ '^/[^/]'::text) AND (href !~ '[[:cntrl:]\\]'::text))),
    CONSTRAINT web_notifications_title_check CHECK (((length(title) >= 1) AND (length(title) <= 160))),
    CONSTRAINT web_notifications_type_check CHECK ((type = ANY (ARRAY['ACCOUNT'::text, 'BOOKING'::text, 'PARTNER_APPLICATION'::text])))
);


--
-- Name: provider_leases provider_leases_lease_token_key; Type: CONSTRAINT; Schema: agent_reliability; Owner: -
--

ALTER TABLE ONLY agent_reliability.provider_leases
    ADD CONSTRAINT provider_leases_lease_token_key UNIQUE (lease_token);


--
-- Name: provider_leases provider_leases_pkey; Type: CONSTRAINT; Schema: agent_reliability; Owner: -
--

ALTER TABLE ONLY agent_reliability.provider_leases
    ADD CONSTRAINT provider_leases_pkey PRIMARY KEY (slot);


--
-- Name: quota_windows quota_windows_pkey; Type: CONSTRAINT; Schema: agent_reliability; Owner: -
--

ALTER TABLE ONLY agent_reliability.quota_windows
    ADD CONSTRAINT quota_windows_pkey PRIMARY KEY (owner_key);


--
-- Name: request_claims request_claims_pkey; Type: CONSTRAINT; Schema: agent_reliability; Owner: -
--

ALTER TABLE ONLY agent_reliability.request_claims
    ADD CONSTRAINT request_claims_pkey PRIMARY KEY (owner_key, request_key);


--
-- Name: settings settings_pkey; Type: CONSTRAINT; Schema: agent_reliability; Owner: -
--

ALTER TABLE ONLY agent_reliability.settings
    ADD CONSTRAINT settings_pkey PRIMARY KEY (singleton);


--
-- Name: admin_invitations admin_invitations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.admin_invitations
    ADD CONSTRAINT admin_invitations_pkey PRIMARY KEY (id);


--
-- Name: admin_invitations admin_invitations_token_hmac_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.admin_invitations
    ADD CONSTRAINT admin_invitations_token_hmac_key UNIQUE (token_hmac);


--
-- Name: admin_permissions admin_permissions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.admin_permissions
    ADD CONSTRAINT admin_permissions_pkey PRIMARY KEY (user_id, permission);


--
-- Name: ai_model_registry ai_model_registry_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ai_model_registry
    ADD CONSTRAINT ai_model_registry_pkey PRIMARY KEY (model_version);


--
-- Name: audit_logs audit_logs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_logs
    ADD CONSTRAINT audit_logs_pkey PRIMARY KEY (id);


--
-- Name: auth_otp_challenges auth_otp_challenges_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auth_otp_challenges
    ADD CONSTRAINT auth_otp_challenges_pkey PRIMARY KEY (id);


--
-- Name: auth_otp_rate_limits auth_otp_rate_limits_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auth_otp_rate_limits
    ADD CONSTRAINT auth_otp_rate_limits_pkey PRIMARY KEY (key_hmac);


--
-- Name: auth_password_reset_grants auth_password_reset_grants_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auth_password_reset_grants
    ADD CONSTRAINT auth_password_reset_grants_pkey PRIMARY KEY (id);


--
-- Name: blog_comments blog_comments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.blog_comments
    ADD CONSTRAINT blog_comments_pkey PRIMARY KEY (id);


--
-- Name: blog_posts blog_posts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.blog_posts
    ADD CONSTRAINT blog_posts_pkey PRIMARY KEY (id);


--
-- Name: blog_posts blog_posts_slug_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.blog_posts
    ADD CONSTRAINT blog_posts_slug_key UNIQUE (slug);


--
-- Name: booking_status_history booking_status_history_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.booking_status_history
    ADD CONSTRAINT booking_status_history_pkey PRIMARY KEY (id);


--
-- Name: bookings bookings_booking_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bookings
    ADD CONSTRAINT bookings_booking_code_key UNIQUE (booking_code);


--
-- Name: bookings bookings_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bookings
    ADD CONSTRAINT bookings_pkey PRIMARY KEY (id);


--
-- Name: business_members business_members_business_id_user_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.business_members
    ADD CONSTRAINT business_members_business_id_user_id_key UNIQUE (business_id, user_id);


--
-- Name: business_members business_members_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.business_members
    ADD CONSTRAINT business_members_pkey PRIMARY KEY (id);


--
-- Name: businesses businesses_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.businesses
    ADD CONSTRAINT businesses_pkey PRIMARY KEY (id);


--
-- Name: cms_documents cms_documents_kind_key_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cms_documents
    ADD CONSTRAINT cms_documents_kind_key_key UNIQUE (kind, key);


--
-- Name: cms_documents cms_documents_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cms_documents
    ADD CONSTRAINT cms_documents_pkey PRIMARY KEY (id);


--
-- Name: cms_featured_hotels cms_featured_hotels_document_id_version_position_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cms_featured_hotels
    ADD CONSTRAINT cms_featured_hotels_document_id_version_position_key UNIQUE (document_id, version, "position");


--
-- Name: cms_featured_hotels cms_featured_hotels_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cms_featured_hotels
    ADD CONSTRAINT cms_featured_hotels_pkey PRIMARY KEY (document_id, version, place_id);


--
-- Name: cms_revisions cms_revisions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cms_revisions
    ADD CONSTRAINT cms_revisions_pkey PRIMARY KEY (document_id, version);


--
-- Name: community_post_comments community_post_comments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.community_post_comments
    ADD CONSTRAINT community_post_comments_pkey PRIMARY KEY (id);


--
-- Name: community_posts community_posts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.community_posts
    ADD CONSTRAINT community_posts_pkey PRIMARY KEY (id);


--
-- Name: customer_memory_settings customer_memory_settings_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.customer_memory_settings
    ADD CONSTRAINT customer_memory_settings_pkey PRIMARY KEY (customer_id);


--
-- Name: customer_travel_preferences customer_travel_preferences_customer_id_type_value_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.customer_travel_preferences
    ADD CONSTRAINT customer_travel_preferences_customer_id_type_value_key UNIQUE (customer_id, type, value);


--
-- Name: customer_travel_preferences customer_travel_preferences_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.customer_travel_preferences
    ADD CONSTRAINT customer_travel_preferences_pkey PRIMARY KEY (id);


--
-- Name: direct_conversations direct_conversations_customer_id_business_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.direct_conversations
    ADD CONSTRAINT direct_conversations_customer_id_business_id_key UNIQUE (customer_id, business_id);


--
-- Name: direct_conversations direct_conversations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.direct_conversations
    ADD CONSTRAINT direct_conversations_pkey PRIMARY KEY (id);


--
-- Name: direct_messages direct_messages_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.direct_messages
    ADD CONSTRAINT direct_messages_pkey PRIMARY KEY (id);


--
-- Name: email_outbox email_outbox_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.email_outbox
    ADD CONSTRAINT email_outbox_pkey PRIMARY KEY (id);


--
-- Name: hotel_addresses hotel_addresses_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hotel_addresses
    ADD CONSTRAINT hotel_addresses_pkey PRIMARY KEY (place_id);


--
-- Name: hotel_booking_items hotel_booking_items_id_room_type_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hotel_booking_items
    ADD CONSTRAINT hotel_booking_items_id_room_type_id_key UNIQUE (id, room_type_id);


--
-- Name: hotel_booking_items hotel_booking_items_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hotel_booking_items
    ADD CONSTRAINT hotel_booking_items_pkey PRIMARY KEY (id);


--
-- Name: hotel_booking_stays hotel_booking_stays_booking_id_place_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hotel_booking_stays
    ADD CONSTRAINT hotel_booking_stays_booking_id_place_id_key UNIQUE (booking_id, place_id);


--
-- Name: hotel_booking_stays hotel_booking_stays_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hotel_booking_stays
    ADD CONSTRAINT hotel_booking_stays_pkey PRIMARY KEY (booking_id);


--
-- Name: hotel_media hotel_media_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hotel_media
    ADD CONSTRAINT hotel_media_pkey PRIMARY KEY (id);


--
-- Name: hotel_profiles hotel_profiles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hotel_profiles
    ADD CONSTRAINT hotel_profiles_pkey PRIMARY KEY (place_id);


--
-- Name: hotel_promotions hotel_promotions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hotel_promotions
    ADD CONSTRAINT hotel_promotions_pkey PRIMARY KEY (id);


--
-- Name: hotel_rate_calendar hotel_rate_calendar_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hotel_rate_calendar
    ADD CONSTRAINT hotel_rate_calendar_pkey PRIMARY KEY (rate_plan_id, stay_date);


--
-- Name: hotel_rate_plans hotel_rate_plans_id_room_type_id_place_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hotel_rate_plans
    ADD CONSTRAINT hotel_rate_plans_id_room_type_id_place_id_key UNIQUE (id, room_type_id, place_id);


--
-- Name: hotel_rate_plans hotel_rate_plans_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hotel_rate_plans
    ADD CONSTRAINT hotel_rate_plans_pkey PRIMARY KEY (id);


--
-- Name: hotel_review_stays hotel_review_stays_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hotel_review_stays
    ADD CONSTRAINT hotel_review_stays_pkey PRIMARY KEY (review_id);


--
-- Name: hotel_room_allocations hotel_room_allocations_booking_item_id_stay_date_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hotel_room_allocations
    ADD CONSTRAINT hotel_room_allocations_booking_item_id_stay_date_key UNIQUE (booking_item_id, stay_date);


--
-- Name: hotel_room_allocations hotel_room_allocations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hotel_room_allocations
    ADD CONSTRAINT hotel_room_allocations_pkey PRIMARY KEY (id);


--
-- Name: hotel_room_inventory hotel_room_inventory_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hotel_room_inventory
    ADD CONSTRAINT hotel_room_inventory_pkey PRIMARY KEY (room_type_id, stay_date);


--
-- Name: hotel_room_types hotel_room_types_id_place_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hotel_room_types
    ADD CONSTRAINT hotel_room_types_id_place_id_key UNIQUE (id, place_id);


--
-- Name: hotel_room_types hotel_room_types_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hotel_room_types
    ADD CONSTRAINT hotel_room_types_pkey PRIMARY KEY (id);


--
-- Name: language_contributions language_contributions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.language_contributions
    ADD CONSTRAINT language_contributions_pkey PRIMARY KEY (candidate_id, customer_id);


--
-- Name: language_feedback_events language_feedback_events_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.language_feedback_events
    ADD CONSTRAINT language_feedback_events_pkey PRIMARY KEY (id);


--
-- Name: language_learning_settings language_learning_settings_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.language_learning_settings
    ADD CONSTRAINT language_learning_settings_pkey PRIMARY KEY (customer_id);


--
-- Name: language_lexicon_versions language_lexicon_versions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.language_lexicon_versions
    ADD CONSTRAINT language_lexicon_versions_pkey PRIMARY KEY (candidate_id, version);


--
-- Name: partner_applications partner_applications_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.partner_applications
    ADD CONSTRAINT partner_applications_pkey PRIMARY KEY (id);


--
-- Name: partner_review_replies partner_review_replies_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.partner_review_replies
    ADD CONSTRAINT partner_review_replies_pkey PRIMARY KEY (review_id);


--
-- Name: payment_transactions payment_transactions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_transactions
    ADD CONSTRAINT payment_transactions_pkey PRIMARY KEY (id);


--
-- Name: payment_transactions payment_transactions_transaction_ref_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_transactions
    ADD CONSTRAINT payment_transactions_transaction_ref_key UNIQUE (transaction_ref);


--
-- Name: personal_language_mappings personal_language_mappings_customer_id_normalized_expressio_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.personal_language_mappings
    ADD CONSTRAINT personal_language_mappings_customer_id_normalized_expressio_key UNIQUE (customer_id, normalized_expression, domain);


--
-- Name: personal_language_mappings personal_language_mappings_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.personal_language_mappings
    ADD CONSTRAINT personal_language_mappings_pkey PRIMARY KEY (id);


--
-- Name: places places_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.places
    ADD CONSTRAINT places_pkey PRIMARY KEY (id);


--
-- Name: places places_slug_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.places
    ADD CONSTRAINT places_slug_key UNIQUE (slug);


--
-- Name: platform_owner platform_owner_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.platform_owner
    ADD CONSTRAINT platform_owner_pkey PRIMARY KEY (singleton);


--
-- Name: platform_owner platform_owner_user_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.platform_owner
    ADD CONSTRAINT platform_owner_user_id_key UNIQUE (user_id);


--
-- Name: recommendation_candidates recommendation_candidates_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recommendation_candidates
    ADD CONSTRAINT recommendation_candidates_pkey PRIMARY KEY (id);


--
-- Name: recommendation_candidates recommendation_candidates_request_id_item_type_item_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recommendation_candidates
    ADD CONSTRAINT recommendation_candidates_request_id_item_type_item_id_key UNIQUE (request_id, item_type, item_id);


--
-- Name: recommendation_candidates recommendation_candidates_request_id_rank_position_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recommendation_candidates
    ADD CONSTRAINT recommendation_candidates_request_id_rank_position_key UNIQUE (request_id, rank_position);


--
-- Name: recommendation_impressions recommendation_impressions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recommendation_impressions
    ADD CONSTRAINT recommendation_impressions_pkey PRIMARY KEY (id);


--
-- Name: recommendation_impressions recommendation_impressions_request_id_item_type_item_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recommendation_impressions
    ADD CONSTRAINT recommendation_impressions_request_id_item_type_item_id_key UNIQUE (request_id, item_type, item_id);


--
-- Name: recommendation_requests recommendation_requests_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recommendation_requests
    ADD CONSTRAINT recommendation_requests_pkey PRIMARY KEY (request_id);


--
-- Name: recommendation_visible_impressions recommendation_visible_impres_request_id_item_type_item_id__key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recommendation_visible_impressions
    ADD CONSTRAINT recommendation_visible_impres_request_id_item_type_item_id__key UNIQUE (request_id, item_type, item_id, visibility_rule_version);


--
-- Name: recommendation_visible_impressions recommendation_visible_impressions_client_ack_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recommendation_visible_impressions
    ADD CONSTRAINT recommendation_visible_impressions_client_ack_id_key UNIQUE (client_ack_id);


--
-- Name: recommendation_visible_impressions recommendation_visible_impressions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recommendation_visible_impressions
    ADD CONSTRAINT recommendation_visible_impressions_pkey PRIMARY KEY (id);


--
-- Name: review_insight_jobs review_insight_jobs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.review_insight_jobs
    ADD CONSTRAINT review_insight_jobs_pkey PRIMARY KEY (place_id);


--
-- Name: review_insights review_insights_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.review_insights
    ADD CONSTRAINT review_insights_pkey PRIMARY KEY (place_id);


--
-- Name: review_processing_events review_processing_events_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.review_processing_events
    ADD CONSTRAINT review_processing_events_pkey PRIMARY KEY (review_id, review_revision, event_kind, processing_version);


--
-- Name: review_reports review_reports_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.review_reports
    ADD CONSTRAINT review_reports_pkey PRIMARY KEY (review_id, reporter_id);


--
-- Name: review_worker_state review_worker_state_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.review_worker_state
    ADD CONSTRAINT review_worker_state_pkey PRIMARY KEY (state_key);


--
-- Name: reviews reviews_comment_length_check; Type: CHECK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE public.reviews
    ADD CONSTRAINT reviews_comment_length_check CHECK (((char_length(btrim(comment)) >= 10) AND (char_length(btrim(comment)) <= 2000))) NOT VALID;


--
-- Name: reviews reviews_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reviews
    ADD CONSTRAINT reviews_pkey PRIMARY KEY (id);


--
-- Name: schema_migrations schema_migrations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.schema_migrations
    ADD CONSTRAINT schema_migrations_pkey PRIMARY KEY (filename);


--
-- Name: shared_language_lexicon shared_language_lexicon_normalized_expression_domain_concep_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.shared_language_lexicon
    ADD CONSTRAINT shared_language_lexicon_normalized_expression_domain_concep_key UNIQUE (normalized_expression, domain, concept_id);


--
-- Name: shared_language_lexicon shared_language_lexicon_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.shared_language_lexicon
    ADD CONSTRAINT shared_language_lexicon_pkey PRIMARY KEY (id);


--
-- Name: tickets tickets_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tickets
    ADD CONSTRAINT tickets_pkey PRIMARY KEY (id);


--
-- Name: tour_places tour_places_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tour_places
    ADD CONSTRAINT tour_places_pkey PRIMARY KEY (tour_id, place_id);


--
-- Name: tours tours_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tours
    ADD CONSTRAINT tours_pkey PRIMARY KEY (id);


--
-- Name: tours tours_slug_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tours
    ADD CONSTRAINT tours_slug_key UNIQUE (slug);


--
-- Name: travel_web_candidates travel_web_candidates_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.travel_web_candidates
    ADD CONSTRAINT travel_web_candidates_pkey PRIMARY KEY (id);


--
-- Name: travel_web_candidates travel_web_candidates_source_id_source_version_canonical_ur_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.travel_web_candidates
    ADD CONSTRAINT travel_web_candidates_source_id_source_version_canonical_ur_key UNIQUE (source_id, source_version, canonical_url, content_hash);


--
-- Name: travel_web_jobs travel_web_jobs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.travel_web_jobs
    ADD CONSTRAINT travel_web_jobs_pkey PRIMARY KEY (id);


--
-- Name: travel_web_jobs travel_web_jobs_source_id_url_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.travel_web_jobs
    ADD CONSTRAINT travel_web_jobs_source_id_url_key UNIQUE (source_id, url);


--
-- Name: travel_web_sources travel_web_sources_domain_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.travel_web_sources
    ADD CONSTRAINT travel_web_sources_domain_key UNIQUE (domain);


--
-- Name: travel_web_sources travel_web_sources_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.travel_web_sources
    ADD CONSTRAINT travel_web_sources_pkey PRIMARY KEY (id);


--
-- Name: trip_sessions trip_sessions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.trip_sessions
    ADD CONSTRAINT trip_sessions_pkey PRIMARY KEY (id);


--
-- Name: uploaded_media uploaded_media_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.uploaded_media
    ADD CONSTRAINT uploaded_media_pkey PRIMARY KEY (id);


--
-- Name: user_events user_events_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_events
    ADD CONSTRAINT user_events_pkey PRIMARY KEY (id);


--
-- Name: user_favorites user_favorites_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_favorites
    ADD CONSTRAINT user_favorites_pkey PRIMARY KEY (id);


--
-- Name: user_favorites user_favorites_user_place_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_favorites
    ADD CONSTRAINT user_favorites_user_place_unique UNIQUE (user_id, place_id);


--
-- Name: user_profile_extras user_profile_extras_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_profile_extras
    ADD CONSTRAINT user_profile_extras_pkey PRIMARY KEY (user_id);


--
-- Name: user_roles user_roles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_roles
    ADD CONSTRAINT user_roles_pkey PRIMARY KEY (id);


--
-- Name: user_roles user_roles_user_id_role_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_roles
    ADD CONSTRAINT user_roles_user_id_role_key UNIQUE (user_id, role);


--
-- Name: user_telemetry_consents user_telemetry_consents_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_telemetry_consents
    ADD CONSTRAINT user_telemetry_consents_pkey PRIMARY KEY (user_id);


--
-- Name: user_travel_maps user_travel_maps_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_travel_maps
    ADD CONSTRAINT user_travel_maps_pkey PRIMARY KEY (user_id);


--
-- Name: users users_email_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_email_key UNIQUE (email);


--
-- Name: users users_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_pkey PRIMARY KEY (id);


--
-- Name: verified_travel_knowledge verified_travel_knowledge_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.verified_travel_knowledge
    ADD CONSTRAINT verified_travel_knowledge_pkey PRIMARY KEY (id);


--
-- Name: web_account_security web_account_security_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.web_account_security
    ADD CONSTRAINT web_account_security_pkey PRIMARY KEY (user_id);


--
-- Name: web_media web_media_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.web_media
    ADD CONSTRAINT web_media_pkey PRIMARY KEY (id);


--
-- Name: web_media web_media_storage_key_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.web_media
    ADD CONSTRAINT web_media_storage_key_key UNIQUE (storage_key);


--
-- Name: web_notifications web_notifications_event_key_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.web_notifications
    ADD CONSTRAINT web_notifications_event_key_key UNIQUE (event_key);


--
-- Name: web_notifications web_notifications_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.web_notifications
    ADD CONSTRAINT web_notifications_pkey PRIMARY KEY (id);


--
-- Name: provider_leases_expiry; Type: INDEX; Schema: agent_reliability; Owner: -
--

CREATE INDEX provider_leases_expiry ON agent_reliability.provider_leases USING btree (expires_at);


--
-- Name: quota_windows_expiry; Type: INDEX; Schema: agent_reliability; Owner: -
--

CREATE INDEX quota_windows_expiry ON agent_reliability.quota_windows USING btree (expires_at);


--
-- Name: request_claims_expiry; Type: INDEX; Schema: agent_reliability; Owner: -
--

CREATE INDEX request_claims_expiry ON agent_reliability.request_claims USING btree (expires_at);


--
-- Name: admin_invitations_email_created; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX admin_invitations_email_created ON public.admin_invitations USING btree (email, created_at DESC);


--
-- Name: admin_invitations_one_pending; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX admin_invitations_one_pending ON public.admin_invitations USING btree (email) WHERE ((accepted_at IS NULL) AND (revoked_at IS NULL));


--
-- Name: auth_otp_expiry; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX auth_otp_expiry ON public.auth_otp_challenges USING btree (expires_at);


--
-- Name: auth_otp_user_purpose; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX auth_otp_user_purpose ON public.auth_otp_challenges USING btree (user_id, purpose, created_at DESC);


--
-- Name: auth_reset_grants_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX auth_reset_grants_user ON public.auth_password_reset_grants USING btree (user_id, created_at DESC);


--
-- Name: cms_publication; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX cms_publication ON public.cms_documents USING btree (kind, status, "position", id) WHERE (published_version IS NOT NULL);


--
-- Name: hotel_address_area; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX hotel_address_area ON public.hotel_addresses USING btree (province_code, tourism_destination_id);


--
-- Name: hotel_address_location; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX hotel_address_location ON public.hotel_addresses USING gist (location);


--
-- Name: hotel_address_search; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX hotel_address_search ON public.hotel_addresses USING gin (search_document);


--
-- Name: hotel_address_street; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX hotel_address_street ON public.hotel_addresses USING btree (province_code, street_key);


--
-- Name: hotel_address_ward; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX hotel_address_ward ON public.hotel_addresses USING btree (province_code, ward_key);


--
-- Name: hotel_media_place_room; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX hotel_media_place_room ON public.hotel_media USING btree (place_id, room_type_id, "position");


--
-- Name: hotel_promotions_place; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX hotel_promotions_place ON public.hotel_promotions USING btree (place_id, status, booking_ends_at);


--
-- Name: hotel_rates_room; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX hotel_rates_room ON public.hotel_rate_plans USING btree (room_type_id, status, valid_from, valid_until);


--
-- Name: hotel_rooms_place; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX hotel_rooms_place ON public.hotel_room_types USING btree (place_id, status);


--
-- Name: idx_ai_model_registry_type_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_ai_model_registry_type_status ON public.ai_model_registry USING btree (model_type, status);


--
-- Name: idx_audit_logs_actor; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_audit_logs_actor ON public.audit_logs USING btree (actor_user_id, created_at DESC);


--
-- Name: idx_audit_logs_entity; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_audit_logs_entity ON public.audit_logs USING btree (entity_type, entity_id, created_at DESC);


--
-- Name: idx_blog_comments_blog_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_blog_comments_blog_id ON public.blog_comments USING btree (blog_id, created_at DESC);


--
-- Name: idx_blog_posts_business_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_blog_posts_business_status ON public.blog_posts USING btree (business_id, status);


--
-- Name: idx_blog_posts_status_created; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_blog_posts_status_created ON public.blog_posts USING btree (status, created_at DESC);


--
-- Name: idx_booking_history_booking_created; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_booking_history_booking_created ON public.booking_status_history USING btree (booking_id, created_at DESC);


--
-- Name: idx_bookings_business_created; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_bookings_business_created ON public.bookings USING btree (business_id, created_at DESC);


--
-- Name: idx_bookings_payment_expiry; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_bookings_payment_expiry ON public.bookings USING btree (payment_expires_at) WHERE (((booking_status)::text = 'PENDING'::text) AND ((payment_status)::text = 'unpaid'::text) AND (payment_expires_at IS NOT NULL));


--
-- Name: idx_bookings_place; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_bookings_place ON public.bookings USING btree (place_id);


--
-- Name: idx_bookings_recommendation_request; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_bookings_recommendation_request ON public.bookings USING btree (recommendation_request_id) WHERE (recommendation_request_id IS NOT NULL);


--
-- Name: idx_bookings_status_created; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_bookings_status_created ON public.bookings USING btree (booking_status, created_at DESC);


--
-- Name: idx_bookings_ticket; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_bookings_ticket ON public.bookings USING btree (ticket_id);


--
-- Name: idx_bookings_tour; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_bookings_tour ON public.bookings USING btree (tour_id);


--
-- Name: idx_bookings_user_created; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_bookings_user_created ON public.bookings USING btree (user_id, created_at DESC);


--
-- Name: idx_bookings_user_idempotency; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX idx_bookings_user_idempotency ON public.bookings USING btree (user_id, idempotency_key) WHERE (idempotency_key IS NOT NULL);


--
-- Name: idx_business_members_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_business_members_user ON public.business_members USING btree (user_id);


--
-- Name: idx_businesses_type_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_businesses_type_status ON public.businesses USING btree (type, status);


--
-- Name: idx_community_post_comments_post; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_community_post_comments_post ON public.community_post_comments USING btree (post_id, created_at DESC);


--
-- Name: idx_community_posts_created; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_community_posts_created ON public.community_posts USING btree (created_at DESC);


--
-- Name: idx_community_posts_dest; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_community_posts_dest ON public.community_posts USING btree (destination_name);


--
-- Name: idx_community_posts_type; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_community_posts_type ON public.community_posts USING btree (post_type);


--
-- Name: idx_customer_preferences_active; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_customer_preferences_active ON public.customer_travel_preferences USING btree (customer_id, status);


--
-- Name: idx_direct_conv_business; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_direct_conv_business ON public.direct_conversations USING btree (business_id, last_message_at DESC);


--
-- Name: idx_direct_conv_customer; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_direct_conv_customer ON public.direct_conversations USING btree (customer_id, last_message_at DESC);


--
-- Name: idx_direct_msg_conv; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_direct_msg_conv ON public.direct_messages USING btree (conversation_id, created_at);


--
-- Name: idx_email_outbox_created; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_email_outbox_created ON public.email_outbox USING btree (created_at DESC);


--
-- Name: idx_email_outbox_to; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_email_outbox_to ON public.email_outbox USING btree (to_email, created_at DESC);


--
-- Name: idx_partner_applications_one_active; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX idx_partner_applications_one_active ON public.partner_applications USING btree (user_id) WHERE ((status)::text = ANY ((ARRAY['PENDING'::character varying, 'NEEDS_MORE_INFO'::character varying])::text[]));


--
-- Name: idx_partner_applications_status_created; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_partner_applications_status_created ON public.partner_applications USING btree (status, created_at DESC);


--
-- Name: idx_partner_applications_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_partner_applications_user ON public.partner_applications USING btree (user_id);


--
-- Name: idx_partner_review_replies_review; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_partner_review_replies_review ON public.partner_review_replies USING btree (review_id);


--
-- Name: idx_payment_tx_booking; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_payment_tx_booking ON public.payment_transactions USING btree (booking_id, created_at DESC);


--
-- Name: idx_payment_tx_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_payment_tx_user ON public.payment_transactions USING btree (user_id, created_at DESC);


--
-- Name: idx_places_approved_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_places_approved_at ON public.places USING btree (approved_at DESC) WHERE ((status)::text = 'APPROVED'::text);


--
-- Name: idx_places_bayesian; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_places_bayesian ON public.places USING btree (bayesian_rating DESC);


--
-- Name: idx_places_business_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_places_business_status ON public.places USING btree (business_id, status);


--
-- Name: idx_places_catalog_metadata; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_places_catalog_metadata ON public.places USING gin (catalog_metadata);


--
-- Name: idx_places_category; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_places_category ON public.places USING btree (category);


--
-- Name: idx_places_city; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_places_city ON public.places USING btree (city);


--
-- Name: idx_places_location; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_places_location ON public.places USING gist (location);


--
-- Name: idx_places_status_created; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_places_status_created ON public.places USING btree (status, created_at DESC);


--
-- Name: idx_recommendation_candidates_item; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_recommendation_candidates_item ON public.recommendation_candidates USING btree (item_type, item_id);


--
-- Name: idx_recommendation_candidates_request_rank; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_recommendation_candidates_request_rank ON public.recommendation_candidates USING btree (request_id, rank_position);


--
-- Name: idx_recommendation_impressions_item; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_recommendation_impressions_item ON public.recommendation_impressions USING btree (item_type, item_id);


--
-- Name: idx_recommendation_impressions_model_time; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_recommendation_impressions_model_time ON public.recommendation_impressions USING btree (model_version, created_at DESC);


--
-- Name: idx_recommendation_impressions_session_time; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_recommendation_impressions_session_time ON public.recommendation_impressions USING btree (session_id, created_at DESC);


--
-- Name: idx_recommendation_impressions_user_time; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_recommendation_impressions_user_time ON public.recommendation_impressions USING btree (user_id, created_at DESC);


--
-- Name: idx_recommendation_requests_export; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_recommendation_requests_export ON public.recommendation_requests USING btree (environment, personalization_consent, created_at DESC) WHERE (personalization_consent = true);


--
-- Name: idx_recommendation_requests_retention; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_recommendation_requests_retention ON public.recommendation_requests USING btree (expires_at);


--
-- Name: idx_recommendation_requests_session_time; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_recommendation_requests_session_time ON public.recommendation_requests USING btree (session_id, created_at DESC);


--
-- Name: idx_recommendation_requests_user_time; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_recommendation_requests_user_time ON public.recommendation_requests USING btree (user_id, created_at DESC);


--
-- Name: idx_recommendation_visible_export; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_recommendation_visible_export ON public.recommendation_visible_impressions USING btree (environment, personalization_allowed, visible_at DESC) WHERE (personalization_allowed = true);


--
-- Name: idx_recommendation_visible_request; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_recommendation_visible_request ON public.recommendation_visible_impressions USING btree (request_id, item_type, item_id);


--
-- Name: idx_recommendation_visible_retention; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_recommendation_visible_retention ON public.recommendation_visible_impressions USING btree (expires_at);


--
-- Name: idx_recommendation_visible_user_time; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_recommendation_visible_user_time ON public.recommendation_visible_impressions USING btree (user_id, visible_at DESC);


--
-- Name: idx_review_reports_review; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_review_reports_review ON public.review_reports USING btree (review_id);


--
-- Name: idx_reviews_ai_export; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_reviews_ai_export ON public.reviews USING btree (environment, moderation_status, verification_status, created_at) WHERE (ai_usage_allowed = true);


--
-- Name: idx_reviews_target_moderation_created; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_reviews_target_moderation_created ON public.reviews USING btree (target_type, target_id, moderation_status, created_at DESC);


--
-- Name: idx_reviews_user_created; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_reviews_user_created ON public.reviews USING btree (user_id, created_at DESC) WHERE (user_id IS NOT NULL);


--
-- Name: idx_tickets_business_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_tickets_business_status ON public.tickets USING btree (business_id, status);


--
-- Name: idx_tickets_place; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_tickets_place ON public.tickets USING btree (place_id);


--
-- Name: idx_tickets_tour; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_tickets_tour ON public.tickets USING btree (tour_id);


--
-- Name: idx_tour_places_place; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_tour_places_place ON public.tour_places USING btree (place_id);


--
-- Name: idx_tours_business_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_tours_business_status ON public.tours USING btree (business_id, status);


--
-- Name: idx_tours_destination; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_tours_destination ON public.tours USING btree (destination_city);


--
-- Name: idx_tours_status_created; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_tours_status_created ON public.tours USING btree (status, created_at DESC);


--
-- Name: idx_trip_sessions_user_created; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_trip_sessions_user_created ON public.trip_sessions USING btree (user_id, created_at DESC);


--
-- Name: idx_trip_sessions_user_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_trip_sessions_user_status ON public.trip_sessions USING btree (user_id, status);


--
-- Name: idx_uploaded_media_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_uploaded_media_user ON public.uploaded_media USING btree (user_id, created_at DESC);


--
-- Name: idx_user_events_event_time; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_user_events_event_time ON public.user_events USING btree (event_type, occurred_at DESC);


--
-- Name: idx_user_events_expiry; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_user_events_expiry ON public.user_events USING btree (expires_at) WHERE (expires_at IS NOT NULL);


--
-- Name: idx_user_events_item_time; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_user_events_item_time ON public.user_events USING btree (item_type, item_id, occurred_at DESC);


--
-- Name: idx_user_events_request; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_user_events_request ON public.user_events USING btree (request_id) WHERE (request_id IS NOT NULL);


--
-- Name: idx_user_events_session_time; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_user_events_session_time ON public.user_events USING btree (session_id, occurred_at DESC);


--
-- Name: idx_user_events_training_eligibility; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_user_events_training_eligibility ON public.user_events USING btree (personalization_allowed, occurred_at DESC) WHERE (personalization_allowed = true);


--
-- Name: idx_user_events_user_time; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_user_events_user_time ON public.user_events USING btree (user_id, occurred_at DESC);


--
-- Name: idx_user_favorites_place; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_user_favorites_place ON public.user_favorites USING btree (place_id);


--
-- Name: idx_user_favorites_user_created; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_user_favorites_user_created ON public.user_favorites USING btree (user_id, created_at DESC);


--
-- Name: idx_user_telemetry_consents_updated; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_user_telemetry_consents_updated ON public.user_telemetry_consents USING btree (updated_at DESC);


--
-- Name: partner_reply_business; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX partner_reply_business ON public.partner_review_replies USING btree (business_id, updated_at DESC);


--
-- Name: personal_language_lookup; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX personal_language_lookup ON public.personal_language_mappings USING btree (customer_id, normalized_expression) WHERE ((status)::text = 'ACTIVE'::text);


--
-- Name: review_event_pending; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX review_event_pending ON public.review_processing_events USING btree (place_id, state, place_revision);


--
-- Name: review_job_due; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX review_job_due ON public.review_insight_jobs USING btree (state, next_attempt_at, lease_until);


--
-- Name: review_source_revision; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX review_source_revision ON public.reviews USING btree (target_id, ai_revision);


--
-- Name: shared_language_lookup; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX shared_language_lookup ON public.shared_language_lexicon USING btree (normalized_expression, domain) WHERE ((status)::text = 'APPROVED'::text);


--
-- Name: uq_reviews_booking; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_reviews_booking ON public.reviews USING btree (booking_id) WHERE (booking_id IS NOT NULL);


--
-- Name: uq_user_events_client_event_id; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_user_events_client_event_id ON public.user_events USING btree (client_event_id) WHERE (client_event_id IS NOT NULL);


--
-- Name: verified_knowledge_location_topic; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX verified_knowledge_location_topic ON public.verified_travel_knowledge USING btree (location_id, topic) WHERE (((status)::text = 'APPROVED'::text) AND public_use);


--
-- Name: web_jobs_due; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX web_jobs_due ON public.travel_web_jobs USING btree (next_due, lease_until);


--
-- Name: web_notification_unread; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX web_notification_unread ON public.web_notifications USING btree (user_id) WHERE (read_at IS NULL);


--
-- Name: web_notification_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX web_notification_user ON public.web_notifications USING btree (user_id, created_at DESC, id);


--
-- Name: web_security_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX web_security_status ON public.web_account_security USING btree (status, user_id);


--
-- Name: hotel_addresses hotel_address_derive; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER hotel_address_derive BEFORE INSERT OR UPDATE ON public.hotel_addresses FOR EACH ROW EXECUTE FUNCTION public.hotel_address_derive();


--
-- Name: hotel_room_allocations hotel_allocate_inventory; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER hotel_allocate_inventory BEFORE INSERT OR DELETE OR UPDATE ON public.hotel_room_allocations FOR EACH ROW EXECUTE FUNCTION public.hotel_allocate_inventory();


--
-- Name: hotel_room_allocations hotel_allocation_all_nights; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER hotel_allocation_all_nights AFTER INSERT OR DELETE OR UPDATE ON public.hotel_room_allocations DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.hotel_all_nights_guard();


--
-- Name: hotel_booking_stays hotel_booking_identity; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER hotel_booking_identity BEFORE INSERT OR UPDATE ON public.hotel_booking_stays FOR EACH ROW EXECUTE FUNCTION public.hotel_booking_identity_guard();


--
-- Name: bookings hotel_existing_booking_complete; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER hotel_existing_booking_complete AFTER UPDATE ON public.bookings DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.hotel_booking_complete_guard();


--
-- Name: hotel_booking_items hotel_item_all_nights; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER hotel_item_all_nights AFTER INSERT ON public.hotel_booking_items DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.hotel_all_nights_guard();


--
-- Name: hotel_booking_items hotel_item_immutable; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER hotel_item_immutable BEFORE UPDATE ON public.hotel_booking_items FOR EACH ROW EXECUTE FUNCTION public.hotel_item_immutable();


--
-- Name: hotel_booking_items hotel_items_complete; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER hotel_items_complete AFTER INSERT OR UPDATE ON public.hotel_booking_items DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.hotel_booking_complete_guard();


--
-- Name: places hotel_place_identity; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER hotel_place_identity BEFORE UPDATE OF category, business_id ON public.places FOR EACH ROW EXECUTE FUNCTION public.hotel_place_identity_guard();


--
-- Name: hotel_profiles hotel_profile_identity; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER hotel_profile_identity BEFORE INSERT OR UPDATE ON public.hotel_profiles FOR EACH ROW EXECUTE FUNCTION public.hotel_profile_identity_guard();


--
-- Name: hotel_profiles hotel_profile_revision; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER hotel_profile_revision BEFORE UPDATE ON public.hotel_profiles FOR EACH ROW EXECUTE FUNCTION public.hotel_profile_revision();


--
-- Name: hotel_review_stays hotel_review_attribution; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER hotel_review_attribution BEFORE INSERT OR UPDATE ON public.hotel_review_stays FOR EACH ROW EXECUTE FUNCTION public.hotel_review_attribution_guard();


--
-- Name: hotel_addresses hotel_revision; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER hotel_revision AFTER INSERT OR DELETE OR UPDATE ON public.hotel_addresses FOR EACH ROW EXECUTE FUNCTION public.hotel_child_revision('content');


--
-- Name: hotel_media hotel_revision; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER hotel_revision AFTER INSERT OR DELETE OR UPDATE ON public.hotel_media FOR EACH ROW EXECUTE FUNCTION public.hotel_child_revision('content');


--
-- Name: hotel_promotions hotel_revision; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER hotel_revision AFTER INSERT OR DELETE OR UPDATE ON public.hotel_promotions FOR EACH ROW EXECUTE FUNCTION public.hotel_child_revision('commercial');


--
-- Name: hotel_rate_calendar hotel_revision; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER hotel_revision AFTER INSERT OR DELETE OR UPDATE ON public.hotel_rate_calendar FOR EACH ROW EXECUTE FUNCTION public.hotel_child_revision('commercial');


--
-- Name: hotel_rate_plans hotel_revision; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER hotel_revision AFTER INSERT OR DELETE OR UPDATE ON public.hotel_rate_plans FOR EACH ROW EXECUTE FUNCTION public.hotel_child_revision('commercial');


--
-- Name: hotel_room_inventory hotel_revision; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER hotel_revision AFTER INSERT OR DELETE OR UPDATE ON public.hotel_room_inventory FOR EACH ROW EXECUTE FUNCTION public.hotel_child_revision('commercial');


--
-- Name: hotel_room_types hotel_revision; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER hotel_revision AFTER INSERT OR DELETE OR UPDATE ON public.hotel_room_types FOR EACH ROW EXECUTE FUNCTION public.hotel_child_revision('content');


--
-- Name: hotel_booking_stays hotel_stay_complete; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER hotel_stay_complete AFTER INSERT OR UPDATE ON public.hotel_booking_stays DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.hotel_booking_complete_guard();


--
-- Name: hotel_addresses hotel_version; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER hotel_version BEFORE INSERT OR UPDATE ON public.hotel_addresses FOR EACH ROW EXECUTE FUNCTION public.hotel_row_version();


--
-- Name: hotel_media hotel_version; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER hotel_version BEFORE INSERT OR UPDATE ON public.hotel_media FOR EACH ROW EXECUTE FUNCTION public.hotel_row_version();


--
-- Name: hotel_promotions hotel_version; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER hotel_version BEFORE INSERT OR UPDATE ON public.hotel_promotions FOR EACH ROW EXECUTE FUNCTION public.hotel_row_version();


--
-- Name: hotel_rate_calendar hotel_version; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER hotel_version BEFORE INSERT OR UPDATE ON public.hotel_rate_calendar FOR EACH ROW EXECUTE FUNCTION public.hotel_row_version();


--
-- Name: hotel_rate_plans hotel_version; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER hotel_version BEFORE INSERT OR UPDATE ON public.hotel_rate_plans FOR EACH ROW EXECUTE FUNCTION public.hotel_row_version();


--
-- Name: hotel_room_inventory hotel_version; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER hotel_version BEFORE INSERT OR UPDATE ON public.hotel_room_inventory FOR EACH ROW EXECUTE FUNCTION public.hotel_row_version();


--
-- Name: hotel_room_types hotel_version; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER hotel_version BEFORE INSERT OR UPDATE ON public.hotel_room_types FOR EACH ROW EXECUTE FUNCTION public.hotel_row_version();


--
-- Name: reviews review_ai_revision; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER review_ai_revision BEFORE INSERT OR UPDATE ON public.reviews FOR EACH ROW EXECUTE FUNCTION public.review_ai_revision();


--
-- Name: hotel_review_stays review_attribution_changed; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER review_attribution_changed AFTER INSERT OR DELETE OR UPDATE ON public.hotel_review_stays FOR EACH ROW EXECUTE FUNCTION public.review_attribution_changed();


--
-- Name: users trg_anonymize_reviews_before_user_delete; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_anonymize_reviews_before_user_delete BEFORE DELETE ON public.users FOR EACH ROW EXECUTE FUNCTION public.anonymize_reviews_before_user_delete();


--
-- Name: reviews trg_review_insight_change; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_review_insight_change AFTER INSERT OR DELETE OR UPDATE ON public.reviews FOR EACH ROW EXECUTE FUNCTION public.review_insight_change();


--
-- Name: cms_revisions web_revision_immutable; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER web_revision_immutable BEFORE UPDATE ON public.cms_revisions FOR EACH ROW EXECUTE FUNCTION public.web_immutable_revision();


--
-- Name: admin_invitations admin_invitations_accepted_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.admin_invitations
    ADD CONSTRAINT admin_invitations_accepted_by_fkey FOREIGN KEY (accepted_by) REFERENCES public.users(id) ON DELETE RESTRICT;


--
-- Name: admin_invitations admin_invitations_invited_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.admin_invitations
    ADD CONSTRAINT admin_invitations_invited_by_fkey FOREIGN KEY (invited_by) REFERENCES public.users(id) ON DELETE RESTRICT;


--
-- Name: admin_permissions admin_permissions_granted_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.admin_permissions
    ADD CONSTRAINT admin_permissions_granted_by_fkey FOREIGN KEY (granted_by) REFERENCES public.users(id) ON DELETE RESTRICT;


--
-- Name: admin_permissions admin_permissions_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.admin_permissions
    ADD CONSTRAINT admin_permissions_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: audit_logs audit_logs_actor_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_logs
    ADD CONSTRAINT audit_logs_actor_user_id_fkey FOREIGN KEY (actor_user_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: auth_otp_challenges auth_otp_challenges_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auth_otp_challenges
    ADD CONSTRAINT auth_otp_challenges_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: auth_password_reset_grants auth_password_reset_grants_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auth_password_reset_grants
    ADD CONSTRAINT auth_password_reset_grants_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: blog_comments blog_comments_blog_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.blog_comments
    ADD CONSTRAINT blog_comments_blog_id_fkey FOREIGN KEY (blog_id) REFERENCES public.blog_posts(id) ON DELETE CASCADE;


--
-- Name: blog_comments blog_comments_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.blog_comments
    ADD CONSTRAINT blog_comments_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: blog_posts blog_posts_author_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.blog_posts
    ADD CONSTRAINT blog_posts_author_id_fkey FOREIGN KEY (author_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: blog_posts blog_posts_business_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.blog_posts
    ADD CONSTRAINT blog_posts_business_id_fkey FOREIGN KEY (business_id) REFERENCES public.businesses(id) ON DELETE SET NULL;


--
-- Name: blog_posts blog_posts_place_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.blog_posts
    ADD CONSTRAINT blog_posts_place_id_fkey FOREIGN KEY (place_id) REFERENCES public.places(id) ON DELETE SET NULL;


--
-- Name: booking_status_history booking_status_history_actor_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.booking_status_history
    ADD CONSTRAINT booking_status_history_actor_user_id_fkey FOREIGN KEY (actor_user_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: booking_status_history booking_status_history_booking_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.booking_status_history
    ADD CONSTRAINT booking_status_history_booking_id_fkey FOREIGN KEY (booking_id) REFERENCES public.bookings(id) ON DELETE CASCADE;


--
-- Name: bookings bookings_business_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bookings
    ADD CONSTRAINT bookings_business_id_fkey FOREIGN KEY (business_id) REFERENCES public.businesses(id) ON DELETE SET NULL;


--
-- Name: bookings bookings_place_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bookings
    ADD CONSTRAINT bookings_place_id_fkey FOREIGN KEY (place_id) REFERENCES public.places(id) ON DELETE SET NULL;


--
-- Name: bookings bookings_recommendation_request_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bookings
    ADD CONSTRAINT bookings_recommendation_request_id_fkey FOREIGN KEY (recommendation_request_id) REFERENCES public.recommendation_requests(request_id) ON DELETE SET NULL;


--
-- Name: bookings bookings_ticket_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bookings
    ADD CONSTRAINT bookings_ticket_id_fkey FOREIGN KEY (ticket_id) REFERENCES public.tickets(id) ON DELETE SET NULL;


--
-- Name: bookings bookings_tour_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bookings
    ADD CONSTRAINT bookings_tour_id_fkey FOREIGN KEY (tour_id) REFERENCES public.tours(id) ON DELETE SET NULL;


--
-- Name: bookings bookings_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bookings
    ADD CONSTRAINT bookings_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: business_members business_members_business_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.business_members
    ADD CONSTRAINT business_members_business_id_fkey FOREIGN KEY (business_id) REFERENCES public.businesses(id) ON DELETE CASCADE;


--
-- Name: business_members business_members_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.business_members
    ADD CONSTRAINT business_members_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: cms_documents cms_current_revision; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cms_documents
    ADD CONSTRAINT cms_current_revision FOREIGN KEY (id, version) REFERENCES public.cms_revisions(document_id, version) DEFERRABLE INITIALLY DEFERRED;


--
-- Name: cms_featured_hotels cms_featured_hotels_document_id_version_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cms_featured_hotels
    ADD CONSTRAINT cms_featured_hotels_document_id_version_fkey FOREIGN KEY (document_id, version) REFERENCES public.cms_revisions(document_id, version);


--
-- Name: cms_featured_hotels cms_featured_hotels_place_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cms_featured_hotels
    ADD CONSTRAINT cms_featured_hotels_place_id_fkey FOREIGN KEY (place_id) REFERENCES public.hotel_profiles(place_id);


--
-- Name: cms_documents cms_published_revision; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cms_documents
    ADD CONSTRAINT cms_published_revision FOREIGN KEY (id, published_version) REFERENCES public.cms_revisions(document_id, version) DEFERRABLE INITIALLY DEFERRED;


--
-- Name: cms_revisions cms_revisions_actor_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cms_revisions
    ADD CONSTRAINT cms_revisions_actor_user_id_fkey FOREIGN KEY (actor_user_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: cms_revisions cms_revisions_document_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cms_revisions
    ADD CONSTRAINT cms_revisions_document_id_fkey FOREIGN KEY (document_id) REFERENCES public.cms_documents(id);


--
-- Name: community_post_comments community_post_comments_post_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.community_post_comments
    ADD CONSTRAINT community_post_comments_post_id_fkey FOREIGN KEY (post_id) REFERENCES public.community_posts(id) ON DELETE CASCADE;


--
-- Name: community_post_comments community_post_comments_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.community_post_comments
    ADD CONSTRAINT community_post_comments_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: community_posts community_posts_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.community_posts
    ADD CONSTRAINT community_posts_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: customer_memory_settings customer_memory_settings_customer_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.customer_memory_settings
    ADD CONSTRAINT customer_memory_settings_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: customer_travel_preferences customer_travel_preferences_customer_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.customer_travel_preferences
    ADD CONSTRAINT customer_travel_preferences_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: direct_conversations direct_conversations_business_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.direct_conversations
    ADD CONSTRAINT direct_conversations_business_id_fkey FOREIGN KEY (business_id) REFERENCES public.businesses(id) ON DELETE CASCADE;


--
-- Name: direct_conversations direct_conversations_customer_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.direct_conversations
    ADD CONSTRAINT direct_conversations_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: direct_conversations direct_conversations_place_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.direct_conversations
    ADD CONSTRAINT direct_conversations_place_id_fkey FOREIGN KEY (place_id) REFERENCES public.places(id) ON DELETE SET NULL;


--
-- Name: direct_conversations direct_conversations_tour_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.direct_conversations
    ADD CONSTRAINT direct_conversations_tour_id_fkey FOREIGN KEY (tour_id) REFERENCES public.tours(id) ON DELETE SET NULL;


--
-- Name: direct_messages direct_messages_conversation_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.direct_messages
    ADD CONSTRAINT direct_messages_conversation_id_fkey FOREIGN KEY (conversation_id) REFERENCES public.direct_conversations(id) ON DELETE CASCADE;


--
-- Name: direct_messages direct_messages_sender_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.direct_messages
    ADD CONSTRAINT direct_messages_sender_id_fkey FOREIGN KEY (sender_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: hotel_addresses hotel_addresses_place_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hotel_addresses
    ADD CONSTRAINT hotel_addresses_place_id_fkey FOREIGN KEY (place_id) REFERENCES public.hotel_profiles(place_id);


--
-- Name: hotel_booking_items hotel_booking_items_booking_id_place_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hotel_booking_items
    ADD CONSTRAINT hotel_booking_items_booking_id_place_id_fkey FOREIGN KEY (booking_id, place_id) REFERENCES public.hotel_booking_stays(booking_id, place_id);


--
-- Name: hotel_booking_items hotel_booking_items_rate_plan_id_room_type_id_place_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hotel_booking_items
    ADD CONSTRAINT hotel_booking_items_rate_plan_id_room_type_id_place_id_fkey FOREIGN KEY (rate_plan_id, room_type_id, place_id) REFERENCES public.hotel_rate_plans(id, room_type_id, place_id);


--
-- Name: hotel_booking_stays hotel_booking_stays_booking_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hotel_booking_stays
    ADD CONSTRAINT hotel_booking_stays_booking_id_fkey FOREIGN KEY (booking_id) REFERENCES public.bookings(id);


--
-- Name: hotel_booking_stays hotel_booking_stays_business_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hotel_booking_stays
    ADD CONSTRAINT hotel_booking_stays_business_id_fkey FOREIGN KEY (business_id) REFERENCES public.businesses(id);


--
-- Name: hotel_booking_stays hotel_booking_stays_place_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hotel_booking_stays
    ADD CONSTRAINT hotel_booking_stays_place_id_fkey FOREIGN KEY (place_id) REFERENCES public.hotel_profiles(place_id);


--
-- Name: hotel_media hotel_media_place_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hotel_media
    ADD CONSTRAINT hotel_media_place_id_fkey FOREIGN KEY (place_id) REFERENCES public.hotel_profiles(place_id);


--
-- Name: hotel_media hotel_media_room_type_id_place_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hotel_media
    ADD CONSTRAINT hotel_media_room_type_id_place_id_fkey FOREIGN KEY (room_type_id, place_id) REFERENCES public.hotel_room_types(id, place_id);


--
-- Name: hotel_profiles hotel_profiles_business_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hotel_profiles
    ADD CONSTRAINT hotel_profiles_business_id_fkey FOREIGN KEY (business_id) REFERENCES public.businesses(id);


--
-- Name: hotel_profiles hotel_profiles_place_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hotel_profiles
    ADD CONSTRAINT hotel_profiles_place_id_fkey FOREIGN KEY (place_id) REFERENCES public.places(id);


--
-- Name: hotel_promotions hotel_promotions_place_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hotel_promotions
    ADD CONSTRAINT hotel_promotions_place_id_fkey FOREIGN KEY (place_id) REFERENCES public.hotel_profiles(place_id);


--
-- Name: hotel_promotions hotel_promotions_rate_plan_id_room_type_id_place_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hotel_promotions
    ADD CONSTRAINT hotel_promotions_rate_plan_id_room_type_id_place_id_fkey FOREIGN KEY (rate_plan_id, room_type_id, place_id) REFERENCES public.hotel_rate_plans(id, room_type_id, place_id);


--
-- Name: hotel_promotions hotel_promotions_room_type_id_place_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hotel_promotions
    ADD CONSTRAINT hotel_promotions_room_type_id_place_id_fkey FOREIGN KEY (room_type_id, place_id) REFERENCES public.hotel_room_types(id, place_id);


--
-- Name: hotel_rate_calendar hotel_rate_calendar_rate_plan_id_room_type_id_place_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hotel_rate_calendar
    ADD CONSTRAINT hotel_rate_calendar_rate_plan_id_room_type_id_place_id_fkey FOREIGN KEY (rate_plan_id, room_type_id, place_id) REFERENCES public.hotel_rate_plans(id, room_type_id, place_id);


--
-- Name: hotel_rate_plans hotel_rate_plans_place_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hotel_rate_plans
    ADD CONSTRAINT hotel_rate_plans_place_id_fkey FOREIGN KEY (place_id) REFERENCES public.hotel_profiles(place_id);


--
-- Name: hotel_rate_plans hotel_rate_plans_room_type_id_place_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hotel_rate_plans
    ADD CONSTRAINT hotel_rate_plans_room_type_id_place_id_fkey FOREIGN KEY (room_type_id, place_id) REFERENCES public.hotel_room_types(id, place_id);


--
-- Name: hotel_review_stays hotel_review_stays_booking_item_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hotel_review_stays
    ADD CONSTRAINT hotel_review_stays_booking_item_id_fkey FOREIGN KEY (booking_item_id) REFERENCES public.hotel_booking_items(id);


--
-- Name: hotel_review_stays hotel_review_stays_review_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hotel_review_stays
    ADD CONSTRAINT hotel_review_stays_review_id_fkey FOREIGN KEY (review_id) REFERENCES public.reviews(id) ON DELETE CASCADE;


--
-- Name: hotel_room_allocations hotel_room_allocations_booking_item_id_room_type_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hotel_room_allocations
    ADD CONSTRAINT hotel_room_allocations_booking_item_id_room_type_id_fkey FOREIGN KEY (booking_item_id, room_type_id) REFERENCES public.hotel_booking_items(id, room_type_id);


--
-- Name: hotel_room_allocations hotel_room_allocations_room_type_id_stay_date_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hotel_room_allocations
    ADD CONSTRAINT hotel_room_allocations_room_type_id_stay_date_fkey FOREIGN KEY (room_type_id, stay_date) REFERENCES public.hotel_room_inventory(room_type_id, stay_date);


--
-- Name: hotel_room_inventory hotel_room_inventory_room_type_id_place_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hotel_room_inventory
    ADD CONSTRAINT hotel_room_inventory_room_type_id_place_id_fkey FOREIGN KEY (room_type_id, place_id) REFERENCES public.hotel_room_types(id, place_id);


--
-- Name: hotel_room_types hotel_room_types_place_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hotel_room_types
    ADD CONSTRAINT hotel_room_types_place_id_fkey FOREIGN KEY (place_id) REFERENCES public.hotel_profiles(place_id);


--
-- Name: language_contributions language_contributions_candidate_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.language_contributions
    ADD CONSTRAINT language_contributions_candidate_id_fkey FOREIGN KEY (candidate_id) REFERENCES public.shared_language_lexicon(id) ON DELETE CASCADE;


--
-- Name: language_contributions language_contributions_customer_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.language_contributions
    ADD CONSTRAINT language_contributions_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: language_feedback_events language_feedback_events_customer_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.language_feedback_events
    ADD CONSTRAINT language_feedback_events_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: language_learning_settings language_learning_settings_customer_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.language_learning_settings
    ADD CONSTRAINT language_learning_settings_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: language_lexicon_versions language_lexicon_versions_actor_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.language_lexicon_versions
    ADD CONSTRAINT language_lexicon_versions_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES public.users(id);


--
-- Name: language_lexicon_versions language_lexicon_versions_candidate_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.language_lexicon_versions
    ADD CONSTRAINT language_lexicon_versions_candidate_id_fkey FOREIGN KEY (candidate_id) REFERENCES public.shared_language_lexicon(id) ON DELETE CASCADE;


--
-- Name: partner_applications partner_applications_reviewed_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.partner_applications
    ADD CONSTRAINT partner_applications_reviewed_by_fkey FOREIGN KEY (reviewed_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: partner_applications partner_applications_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.partner_applications
    ADD CONSTRAINT partner_applications_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: partner_review_replies partner_review_replies_actor_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.partner_review_replies
    ADD CONSTRAINT partner_review_replies_actor_user_id_fkey FOREIGN KEY (actor_user_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: partner_review_replies partner_review_replies_business_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.partner_review_replies
    ADD CONSTRAINT partner_review_replies_business_id_fkey FOREIGN KEY (business_id) REFERENCES public.businesses(id) ON DELETE CASCADE;


--
-- Name: partner_review_replies partner_review_replies_review_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.partner_review_replies
    ADD CONSTRAINT partner_review_replies_review_id_fkey FOREIGN KEY (review_id) REFERENCES public.reviews(id) ON DELETE CASCADE;


--
-- Name: payment_transactions payment_transactions_booking_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_transactions
    ADD CONSTRAINT payment_transactions_booking_id_fkey FOREIGN KEY (booking_id) REFERENCES public.bookings(id) ON DELETE CASCADE;


--
-- Name: payment_transactions payment_transactions_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_transactions
    ADD CONSTRAINT payment_transactions_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: personal_language_mappings personal_language_mappings_customer_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.personal_language_mappings
    ADD CONSTRAINT personal_language_mappings_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: places places_business_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.places
    ADD CONSTRAINT places_business_id_fkey FOREIGN KEY (business_id) REFERENCES public.businesses(id) ON DELETE SET NULL;


--
-- Name: platform_owner platform_owner_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.platform_owner
    ADD CONSTRAINT platform_owner_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE RESTRICT;


--
-- Name: recommendation_candidates recommendation_candidates_request_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recommendation_candidates
    ADD CONSTRAINT recommendation_candidates_request_id_fkey FOREIGN KEY (request_id) REFERENCES public.recommendation_requests(request_id) ON DELETE CASCADE;


--
-- Name: recommendation_impressions recommendation_impressions_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recommendation_impressions
    ADD CONSTRAINT recommendation_impressions_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: recommendation_requests recommendation_requests_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recommendation_requests
    ADD CONSTRAINT recommendation_requests_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: recommendation_visible_impressions recommendation_visible_impressions_candidate_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recommendation_visible_impressions
    ADD CONSTRAINT recommendation_visible_impressions_candidate_id_fkey FOREIGN KEY (candidate_id) REFERENCES public.recommendation_candidates(id) ON DELETE CASCADE;


--
-- Name: recommendation_visible_impressions recommendation_visible_impressions_request_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recommendation_visible_impressions
    ADD CONSTRAINT recommendation_visible_impressions_request_id_fkey FOREIGN KEY (request_id) REFERENCES public.recommendation_requests(request_id) ON DELETE CASCADE;


--
-- Name: recommendation_visible_impressions recommendation_visible_impressions_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recommendation_visible_impressions
    ADD CONSTRAINT recommendation_visible_impressions_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: review_insight_jobs review_insight_jobs_place_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.review_insight_jobs
    ADD CONSTRAINT review_insight_jobs_place_id_fkey FOREIGN KEY (place_id) REFERENCES public.places(id) ON DELETE CASCADE;


--
-- Name: review_insights review_insights_place_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.review_insights
    ADD CONSTRAINT review_insights_place_id_fkey FOREIGN KEY (place_id) REFERENCES public.places(id) ON DELETE CASCADE;


--
-- Name: review_processing_events review_processing_events_place_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.review_processing_events
    ADD CONSTRAINT review_processing_events_place_id_fkey FOREIGN KEY (place_id) REFERENCES public.places(id) ON DELETE CASCADE;


--
-- Name: review_reports review_reports_reporter_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.review_reports
    ADD CONSTRAINT review_reports_reporter_id_fkey FOREIGN KEY (reporter_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: review_reports review_reports_review_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.review_reports
    ADD CONSTRAINT review_reports_review_id_fkey FOREIGN KEY (review_id) REFERENCES public.reviews(id) ON DELETE CASCADE;


--
-- Name: reviews reviews_booking_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reviews
    ADD CONSTRAINT reviews_booking_id_fkey FOREIGN KEY (booking_id) REFERENCES public.bookings(id) ON DELETE RESTRICT;


--
-- Name: reviews reviews_moderated_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reviews
    ADD CONSTRAINT reviews_moderated_by_fkey FOREIGN KEY (moderated_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: reviews reviews_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reviews
    ADD CONSTRAINT reviews_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: shared_language_lexicon shared_language_lexicon_reviewed_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.shared_language_lexicon
    ADD CONSTRAINT shared_language_lexicon_reviewed_by_fkey FOREIGN KEY (reviewed_by) REFERENCES public.users(id);


--
-- Name: tickets tickets_business_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tickets
    ADD CONSTRAINT tickets_business_id_fkey FOREIGN KEY (business_id) REFERENCES public.businesses(id) ON DELETE RESTRICT;


--
-- Name: tickets tickets_place_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tickets
    ADD CONSTRAINT tickets_place_id_fkey FOREIGN KEY (place_id) REFERENCES public.places(id) ON DELETE SET NULL;


--
-- Name: tickets tickets_tour_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tickets
    ADD CONSTRAINT tickets_tour_id_fkey FOREIGN KEY (tour_id) REFERENCES public.tours(id) ON DELETE SET NULL;


--
-- Name: tour_places tour_places_place_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tour_places
    ADD CONSTRAINT tour_places_place_id_fkey FOREIGN KEY (place_id) REFERENCES public.places(id) ON DELETE RESTRICT;


--
-- Name: tour_places tour_places_tour_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tour_places
    ADD CONSTRAINT tour_places_tour_id_fkey FOREIGN KEY (tour_id) REFERENCES public.tours(id) ON DELETE CASCADE;


--
-- Name: tours tours_business_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tours
    ADD CONSTRAINT tours_business_id_fkey FOREIGN KEY (business_id) REFERENCES public.businesses(id) ON DELETE RESTRICT;


--
-- Name: travel_web_candidates travel_web_candidates_knowledge_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.travel_web_candidates
    ADD CONSTRAINT travel_web_candidates_knowledge_id_fkey FOREIGN KEY (knowledge_id) REFERENCES public.verified_travel_knowledge(id);


--
-- Name: travel_web_candidates travel_web_candidates_reviewed_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.travel_web_candidates
    ADD CONSTRAINT travel_web_candidates_reviewed_by_fkey FOREIGN KEY (reviewed_by) REFERENCES public.users(id);


--
-- Name: travel_web_candidates travel_web_candidates_source_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.travel_web_candidates
    ADD CONSTRAINT travel_web_candidates_source_id_fkey FOREIGN KEY (source_id) REFERENCES public.travel_web_sources(id) ON DELETE CASCADE;


--
-- Name: travel_web_jobs travel_web_jobs_source_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.travel_web_jobs
    ADD CONSTRAINT travel_web_jobs_source_id_fkey FOREIGN KEY (source_id) REFERENCES public.travel_web_sources(id) ON DELETE CASCADE;


--
-- Name: travel_web_sources travel_web_sources_reviewed_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.travel_web_sources
    ADD CONSTRAINT travel_web_sources_reviewed_by_fkey FOREIGN KEY (reviewed_by) REFERENCES public.users(id);


--
-- Name: trip_sessions trip_sessions_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.trip_sessions
    ADD CONSTRAINT trip_sessions_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: uploaded_media uploaded_media_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.uploaded_media
    ADD CONSTRAINT uploaded_media_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: user_events user_events_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_events
    ADD CONSTRAINT user_events_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: user_favorites user_favorites_place_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_favorites
    ADD CONSTRAINT user_favorites_place_id_fkey FOREIGN KEY (place_id) REFERENCES public.places(id) ON DELETE CASCADE;


--
-- Name: user_favorites user_favorites_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_favorites
    ADD CONSTRAINT user_favorites_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: user_profile_extras user_profile_extras_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_profile_extras
    ADD CONSTRAINT user_profile_extras_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: user_roles user_roles_granted_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_roles
    ADD CONSTRAINT user_roles_granted_by_fkey FOREIGN KEY (granted_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: user_roles user_roles_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_roles
    ADD CONSTRAINT user_roles_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: user_telemetry_consents user_telemetry_consents_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_telemetry_consents
    ADD CONSTRAINT user_telemetry_consents_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: user_travel_maps user_travel_maps_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_travel_maps
    ADD CONSTRAINT user_travel_maps_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: verified_travel_knowledge verified_travel_knowledge_place_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.verified_travel_knowledge
    ADD CONSTRAINT verified_travel_knowledge_place_id_fkey FOREIGN KEY (place_id) REFERENCES public.places(id) ON DELETE CASCADE;


--
-- Name: verified_travel_knowledge verified_travel_knowledge_reviewed_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.verified_travel_knowledge
    ADD CONSTRAINT verified_travel_knowledge_reviewed_by_fkey FOREIGN KEY (reviewed_by) REFERENCES public.users(id);


--
-- Name: web_account_security web_account_security_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.web_account_security
    ADD CONSTRAINT web_account_security_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: web_media web_media_owner_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.web_media
    ADD CONSTRAINT web_media_owner_user_id_fkey FOREIGN KEY (owner_user_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: web_notifications web_notifications_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.web_notifications
    ADD CONSTRAINT web_notifications_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- PostgreSQL database dump complete
--

