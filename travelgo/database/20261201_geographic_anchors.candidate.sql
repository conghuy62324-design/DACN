-- REVIEW CANDIDATE ONLY. Exact GPU staging target; never apply in TASK21.48-AI-C.
-- Requires approved PostGIS and migration 18's hotel_normalize_vi(). Geographic data is separate from bookable places.
SET ROLE stage_2144_migrator;
BEGIN;
SET LOCAL search_path=public,pg_catalog;
DO $$ BEGIN
 IF current_database()<>'hugo_2144_gpu_stage' OR current_user<>'stage_2144_migrator' OR
    (SELECT shobj_description(oid,'pg_database') FROM pg_database WHERE datname=current_database())<>'hugotravel-2144-gpu-stage-v1' OR
    (SELECT count(*) FROM public.schema_migrations)<>24 OR
    (SELECT checksum FROM public.schema_migrations WHERE filename='20261128_22_hotelstay_lock_pilot.sql')<>'915f18550888e8ea2e43bf6875318114027dc84437f5e70df58095cf87070d7f' OR
    (SELECT checksum FROM public.schema_migrations WHERE filename='20261202_23_auth_email_otp.sql')<>'93564b02779c2c1323d7c97d4bf2820e668751fcfc0e32301a74ad7c5712bae4' OR
    (SELECT checksum FROM public.schema_migrations WHERE filename='20261202_24_admin_team.sql')<>'c9433cb2fde7938dc58f92cc7ad492fcc553c0298273dc1f6078f5873c1920a6' OR
    to_regclass('public.geographic_anchors') IS NOT NULL OR
    to_regprocedure('public.hotel_normalize_vi(text)') IS NULL OR
    NOT EXISTS(SELECT 1 FROM pg_extension WHERE extname='postgis') THEN
   RAISE EXCEPTION 'GPU_STAGE_GEOGRAPHIC_TARGET_REJECTED'; END IF;
END $$;
CREATE TABLE geographic_anchors (
 id uuid PRIMARY KEY,
 source_system text NOT NULL CHECK(source_system IN ('TRAVELGO_VERIFIED','OSM_LICENSED_EXTRACT')),
 source_feature_id text NOT NULL CHECK(length(source_feature_id) BETWEEN 1 AND 200),
 source_version text NOT NULL CHECK(length(source_version) BETWEEN 1 AND 120),
 source_url text,
 license_id text NOT NULL CHECK(length(license_id) BETWEEN 1 AND 100),
 attribution text NOT NULL CHECK(length(attribution) BETWEEN 1 AND 500),
 name text NOT NULL CHECK(length(name) BETWEEN 2 AND 200),
 normalized_name text GENERATED ALWAYS AS (hotel_normalize_vi(name)) STORED,
 aliases text[] NOT NULL DEFAULT '{}',
 kind text NOT NULL CHECK(kind IN ('STREET','ADDRESS','WARD','AREA','LAKE','BEACH','LANDMARK','MARKET','ATTRACTION','OTHER')),
 province_code text NOT NULL CHECK(province_code ~ '^[0-9]{2}$'),
 tourism_destination_id text,
 geometry geometry(Geometry,4326) NOT NULL,
 verification_status text NOT NULL DEFAULT 'DRAFT' CHECK(verification_status IN ('DRAFT','VERIFIED','REVOKED')),
 precision_note text NOT NULL CHECK(length(precision_note) BETWEEN 1 AND 200),
 provenance jsonb NOT NULL DEFAULT '{}'::jsonb CHECK(jsonb_typeof(provenance)='object'),
 verified_by uuid REFERENCES users(id),
 verified_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(source_system,source_feature_id,source_version),
 CHECK(cardinality(aliases)<=20),
 CHECK(ST_GeometryType(geometry) IN ('ST_Point','ST_LineString','ST_MultiLineString','ST_Polygon','ST_MultiPolygon')),
 CHECK(ST_IsValid(geometry) AND NOT ST_IsEmpty(geometry) AND ST_NDims(geometry)=2 AND ST_NPoints(geometry)<=20000),
 CHECK(ST_XMin(geometry)>=-180 AND ST_XMax(geometry)<=180 AND ST_YMin(geometry)>=-90 AND ST_YMax(geometry)<=90),
 CHECK(verification_status<>'VERIFIED' OR (verified_by IS NOT NULL AND verified_at IS NOT NULL))
);
CREATE INDEX geographic_anchors_name_scope ON geographic_anchors(province_code,normalized_name) WHERE verification_status='VERIFIED';
CREATE UNIQUE INDEX geographic_anchors_one_verified_source ON geographic_anchors(source_system,source_feature_id) WHERE verification_status='VERIFIED';
CREATE INDEX geographic_anchors_aliases ON geographic_anchors USING gin(aliases) WHERE verification_status='VERIFIED';
CREATE INDEX geographic_anchors_geom ON geographic_anchors USING gist(geometry) WHERE verification_status='VERIFIED';
CREATE INDEX geographic_anchors_geog ON geographic_anchors USING gist((geometry::geography)) WHERE verification_status='VERIFIED';
CREATE FUNCTION geographic_anchor_revision() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.geometry IS DISTINCT FROM OLD.geometry OR NEW.name IS DISTINCT FROM OLD.name OR
    NEW.aliases IS DISTINCT FROM OLD.aliases OR NEW.province_code IS DISTINCT FROM OLD.province_code OR
    NEW.tourism_destination_id IS DISTINCT FROM OLD.tourism_destination_id OR NEW.source_feature_id IS DISTINCT FROM OLD.source_feature_id OR
    NEW.source_system IS DISTINCT FROM OLD.source_system OR NEW.source_url IS DISTINCT FROM OLD.source_url OR
    NEW.license_id IS DISTINCT FROM OLD.license_id OR NEW.attribution IS DISTINCT FROM OLD.attribution OR
    NEW.provenance IS DISTINCT FROM OLD.provenance OR NEW.precision_note IS DISTINCT FROM OLD.precision_note OR
    NEW.source_version IS DISTINCT FROM OLD.source_version THEN
   IF NEW.source_version=OLD.source_version THEN RAISE EXCEPTION 'GEOGRAPHIC_SOURCE_VERSION_REQUIRED'; END IF;
   NEW.verification_status='DRAFT'; NEW.verified_by=NULL; NEW.verified_at=NULL;
 END IF;
 NEW.updated_at=now(); RETURN NEW;
END $$;
CREATE TRIGGER geographic_anchor_revision BEFORE UPDATE ON geographic_anchors FOR EACH ROW EXECUTE FUNCTION geographic_anchor_revision();
COMMENT ON TABLE geographic_anchors IS 'Candidate only: licensed geographic features, never hotel inventory or booking authority.';
REVOKE ALL ON public.geographic_anchors FROM PUBLIC;
GRANT SELECT ON public.geographic_anchors TO stage_2144_runtime;
COMMIT;
RESET ROLE;
