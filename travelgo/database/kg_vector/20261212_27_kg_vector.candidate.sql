-- TASK21.58 candidate. Apply only to a newly created disposable test database.
-- Migration 26 is reserved by database/gemini_budget. The pinned Local Gemini
-- 01-25 ledger must be upgraded separately before this joins the main runner.
BEGIN;
DO $$ BEGIN
 IF current_database() !~ '^travelgo_kg_disposable_[a-z0-9_]+$' OR
    (SELECT shobj_description(oid,'pg_database') FROM pg_database WHERE datname=current_database())
      IS DISTINCT FROM 'travelgo-kg-vector-disposable-v1' THEN
  RAISE EXCEPTION 'KG_VECTOR_DISPOSABLE_TARGET_REQUIRED';
 END IF;
 IF to_regclass('agent_reliability.gemini_budget_settings') IS NULL THEN
  RAISE EXCEPTION 'GEMINI_BUDGET_26_REQUIRED';
 END IF;
END $$;
CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE public.knowledge_graph_nodes (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 node_type varchar(32) NOT NULL CHECK(node_type IN
   ('Destination','Province','City','Place','Attraction','Hotel','Restaurant','Tour','Ticket',
    'Activity','Amenity','TravelInterest','TravelKnowledge','AccessibilityFeature')),
 entity_id uuid, location_id varchar(120), natural_key varchar(160),
 source varchar(40) NOT NULL CHECK(source IN ('places','tours','tour_places','verified_travel_knowledge','controlled_vocabulary')),
 source_version bigint NOT NULL CHECK(source_version>=1),
 source_ref varchar(160) NOT NULL, evidence_ref varchar(160) NOT NULL,
 publication_status varchar(12) NOT NULL CHECK(publication_status IN ('APPROVED','REVOKED')),
 verification_status varchar(16) NOT NULL CHECK(verification_status IN ('VERIFIED','UNVERIFIED')),
 confidence numeric(4,3) CHECK(confidence BETWEEN 0 AND 1),
 title varchar(255) NOT NULL CHECK(length(trim(title))>0),
 valid_until timestamptz, updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK(entity_id IS NOT NULL OR natural_key IS NOT NULL),
 CHECK(node_type NOT IN ('Hotel','Restaurant','Attraction','Place','Tour','Ticket','TravelKnowledge') OR entity_id IS NOT NULL)
);
CREATE UNIQUE INDEX kg_node_canonical ON public.knowledge_graph_nodes(node_type,entity_id) WHERE entity_id IS NOT NULL;
CREATE UNIQUE INDEX kg_node_natural ON public.knowledge_graph_nodes(node_type,natural_key) WHERE entity_id IS NULL;
CREATE INDEX kg_node_location ON public.knowledge_graph_nodes(location_id,node_type) WHERE publication_status='APPROVED';

CREATE TABLE public.knowledge_graph_edges (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 from_node uuid NOT NULL REFERENCES public.knowledge_graph_nodes(id) ON DELETE CASCADE,
 to_node uuid NOT NULL REFERENCES public.knowledge_graph_nodes(id) ON DELETE CASCADE,
 edge_type varchar(40) NOT NULL CHECK(edge_type IN
   ('LOCATED_IN','NEAR','HAS_AMENITY','OFFERS_ACTIVITY','SUITABLE_FOR','MATCHES_INTEREST',
    'INCLUDES_PLACE','PART_OF_TOUR','HAS_TICKET','RELATED_TO','HAS_ACCESSIBILITY_FEATURE')),
 source varchar(40) NOT NULL, source_version bigint NOT NULL CHECK(source_version>=1),
 source_ref varchar(160) NOT NULL, evidence_ref varchar(160) NOT NULL,
 publication_status varchar(12) NOT NULL CHECK(publication_status IN ('APPROVED','REVOKED')),
 verification_status varchar(16) NOT NULL CHECK(verification_status IN ('VERIFIED','UNVERIFIED')),
 confidence numeric(4,3) CHECK(confidence BETWEEN 0 AND 1),
 valid_until timestamptz, updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(from_node,to_node,edge_type,source_ref), CHECK(from_node<>to_node)
);
CREATE INDEX kg_edge_from ON public.knowledge_graph_edges(from_node,edge_type) WHERE publication_status='APPROVED';
CREATE INDEX kg_edge_to ON public.knowledge_graph_edges(to_node,edge_type) WHERE publication_status='APPROVED';

CREATE TABLE public.knowledge_embeddings (
 node_id uuid NOT NULL REFERENCES public.knowledge_graph_nodes(id) ON DELETE CASCADE,
 chunk_id varchar(48) NOT NULL DEFAULT 'main',
 embedding_model varchar(120) NOT NULL, embedding_version varchar(40) NOT NULL,
 dimension integer NOT NULL CHECK(dimension BETWEEN 1 AND 3072),
 embedding vector NOT NULL,
 content_hash char(64) NOT NULL CHECK(content_hash ~ '^[0-9a-f]{64}$'),
 source_version bigint NOT NULL CHECK(source_version>=1),
 publication_status varchar(12) NOT NULL CHECK(publication_status IN ('APPROVED','REVOKED')),
 indexed_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(node_id,chunk_id,embedding_model,embedding_version),
 CHECK(vector_dims(embedding)=dimension)
);
CREATE INDEX kg_embedding_model ON public.knowledge_embeddings(embedding_model,embedding_version,dimension)
 WHERE publication_status='APPROVED';

CREATE TABLE public.knowledge_graph_sync_jobs (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 entity_type varchar(32) NOT NULL CHECK(entity_type IN ('place','knowledge','tour')),
 entity_id uuid NOT NULL, source_version bigint NOT NULL CHECK(source_version>=1),
 status varchar(12) NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','LEASED','DONE','FAILED')),
 attempts integer NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 8),
 available_at timestamptz NOT NULL DEFAULT now(), leased_until timestamptz,
 last_error varchar(120), created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(entity_type,entity_id)
);
CREATE INDEX kg_job_pending ON public.knowledge_graph_sync_jobs(status,available_at,id) WHERE status IN ('PENDING','LEASED');

-- Durable outbox only. No external call inside publication transactions.
CREATE FUNCTION public.enqueue_kg_sync() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
 SET search_path=pg_catalog,public AS $$
DECLARE kind varchar(32); row_id uuid; revision bigint;
BEGIN
 kind:=CASE TG_TABLE_NAME WHEN 'places' THEN 'place' WHEN 'verified_travel_knowledge' THEN 'knowledge' ELSE 'tour' END;
 row_id:=NEW.id;
 revision:=CASE WHEN kind='knowledge' THEN (to_jsonb(NEW)->>'version')::bigint
   ELSE greatest(1,(extract(epoch FROM coalesce(NEW.updated_at,clock_timestamp()))*1000000)::bigint) END;
 INSERT INTO public.knowledge_graph_sync_jobs(entity_type,entity_id,source_version)
 VALUES(kind,row_id,revision)
 ON CONFLICT(entity_type,entity_id) DO UPDATE SET
   source_version=greatest(knowledge_graph_sync_jobs.source_version,EXCLUDED.source_version),
   status='PENDING', attempts=0, available_at=now(), leased_until=NULL, updated_at=now();
 RETURN NEW;
END $$;
CREATE FUNCTION public.touch_kg_source_updated_at() RETURNS trigger LANGUAGE plpgsql
 SET search_path=pg_catalog,public AS $$
BEGIN NEW.updated_at:=clock_timestamp(); RETURN NEW; END $$;
CREATE TRIGGER kg_place_touch BEFORE UPDATE OF name,category,summary,description,city,province,
 address,latitude,longitude,price_from,amenities,status ON public.places
 FOR EACH ROW EXECUTE FUNCTION public.touch_kg_source_updated_at();
CREATE TRIGGER kg_tour_touch BEFORE UPDATE OF title,summary,description,destination_city,
 price_vnd,capacity,available_capacity,status ON public.tours
 FOR EACH ROW EXECUTE FUNCTION public.touch_kg_source_updated_at();
CREATE TRIGGER kg_place_outbox AFTER INSERT OR UPDATE OF name,category,summary,description,city,province,
 address,latitude,longitude,price_from,amenities,status,updated_at ON public.places
 FOR EACH ROW EXECUTE FUNCTION public.enqueue_kg_sync();
CREATE TRIGGER kg_knowledge_outbox AFTER INSERT OR UPDATE OF location_id,place_id,topic,title,content,
 status,public_use,version,expires_at,updated_at ON public.verified_travel_knowledge
 FOR EACH ROW EXECUTE FUNCTION public.enqueue_kg_sync();
CREATE TRIGGER kg_tour_outbox AFTER INSERT OR UPDATE OF title,summary,description,destination_city,
 price_vnd,capacity,available_capacity,status,updated_at ON public.tours
 FOR EACH ROW EXECUTE FUNCTION public.enqueue_kg_sync();
CREATE FUNCTION public.enqueue_kg_tour_places() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
 SET search_path=pg_catalog,public AS $$
DECLARE tour uuid:=coalesce(NEW.tour_id,OLD.tour_id);
BEGIN
 -- Bump canonical tour version so old INCLUDES_PLACE edges fail the source check
 -- before the asynchronous worker processes the job.
 UPDATE public.tours SET updated_at=clock_timestamp() WHERE id=tour;
 RETURN coalesce(NEW,OLD);
END $$;
CREATE TRIGGER kg_tour_places_outbox AFTER INSERT OR UPDATE OR DELETE ON public.tour_places
 FOR EACH ROW EXECUTE FUNCTION public.enqueue_kg_tour_places();
CREATE FUNCTION public.enqueue_kg_business() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
 SET search_path=pg_catalog,public AS $$
BEGIN
 IF OLD.status IS DISTINCT FROM NEW.status THEN
  INSERT INTO public.knowledge_graph_sync_jobs(entity_type,entity_id,source_version)
   SELECT 'place',p.id,greatest(1,(extract(epoch FROM p.updated_at)*1000000)::bigint)
   FROM public.places p WHERE p.business_id=NEW.id
   ON CONFLICT(entity_type,entity_id) DO UPDATE SET source_version=EXCLUDED.source_version,status='PENDING',attempts=0,
      available_at=now(),leased_until=NULL,updated_at=now();
  INSERT INTO public.knowledge_graph_sync_jobs(entity_type,entity_id,source_version)
   SELECT 'tour',t.id,greatest(1,(extract(epoch FROM t.updated_at)*1000000)::bigint)
   FROM public.tours t WHERE t.business_id=NEW.id
   ON CONFLICT(entity_type,entity_id) DO UPDATE SET source_version=EXCLUDED.source_version,status='PENDING',attempts=0,
      available_at=now(),leased_until=NULL,updated_at=now();
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER kg_business_outbox AFTER UPDATE OF status ON public.businesses
 FOR EACH ROW EXECUTE FUNCTION public.enqueue_kg_business();

-- Published partner room changes affect hotel-view/amenity evidence. Bump the
-- canonical place revision so stale vectors/edges fail their read-time fence.
CREATE FUNCTION public.enqueue_kg_hotel_room() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
 SET search_path=pg_catalog,public AS $$
DECLARE current_place uuid;
BEGIN
 current_place:=CASE WHEN TG_OP='DELETE' THEN OLD.place_id ELSE NEW.place_id END;
 UPDATE public.places SET updated_at=clock_timestamp() WHERE id=current_place;
 IF TG_OP='UPDATE' AND OLD.place_id IS DISTINCT FROM NEW.place_id THEN
  UPDATE public.places SET updated_at=clock_timestamp() WHERE id=OLD.place_id;
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER kg_hotel_room_outbox AFTER INSERT OR UPDATE OF name,description,view,amenities,status,place_id OR DELETE
 ON public.hotel_room_types FOR EACH ROW EXECUTE FUNCTION public.enqueue_kg_hotel_room();

-- Initial backfill is queued, never embedded during migration.
INSERT INTO public.knowledge_graph_sync_jobs(entity_type,entity_id,source_version)
 SELECT 'place',p.id,greatest(1,(extract(epoch FROM p.updated_at)*1000000)::bigint)
 FROM public.places p LEFT JOIN public.businesses b ON b.id=p.business_id
 WHERE p.status='APPROVED' AND (p.business_id IS NULL OR b.status='ACTIVE');
INSERT INTO public.knowledge_graph_sync_jobs(entity_type,entity_id,source_version)
 SELECT 'tour',t.id,greatest(1,(extract(epoch FROM t.updated_at)*1000000)::bigint)
 FROM public.tours t JOIN public.businesses b ON b.id=t.business_id
 WHERE t.status='APPROVED' AND b.status='ACTIVE';
INSERT INTO public.knowledge_graph_sync_jobs(entity_type,entity_id,source_version)
 SELECT 'knowledge',k.id,k.version::bigint FROM public.verified_travel_knowledge k
 WHERE k.status='APPROVED' AND k.public_use AND k.reviewed_at<=now()
  AND (k.expires_at IS NULL OR k.expires_at>now());

-- Operator must create the least-privilege indexing role and grant only these
-- tables, approved source columns and function execution in a separate ACL step.
COMMIT;
