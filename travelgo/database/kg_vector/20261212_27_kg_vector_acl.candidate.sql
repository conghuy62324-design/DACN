-- Operator-only ACL after migration 27 on a disposable test database.
-- Create kg_index_worker separately with a generated secret; never use app/Auth roles.
DO $$ BEGIN
 IF current_database() !~ '^travelgo_kg_disposable_[a-z0-9_]+$' OR
    (SELECT shobj_description(oid,'pg_database') FROM pg_database WHERE datname=current_database())
       IS DISTINCT FROM 'travelgo-kg-vector-disposable-v1' OR
    to_regrole('kg_index_worker') IS NULL THEN
  RAISE EXCEPTION 'KG_INDEX_DISPOSABLE_ROLE_REQUIRED';
 END IF;
END $$;
GRANT USAGE ON SCHEMA public TO kg_index_worker;
GRANT SELECT(id,name,category,city,summary,description,amenities,status,business_id,updated_at)
 ON public.places TO kg_index_worker;
GRANT SELECT(id,status) ON public.businesses TO kg_index_worker;
GRANT SELECT(id,place_id,name,description,view,amenities,status)
 ON public.hotel_room_types TO kg_index_worker;
GRANT SELECT(id,location_id,place_id,title,content,version,expires_at,status,public_use,reviewed_at)
 ON public.verified_travel_knowledge TO kg_index_worker;
GRANT SELECT(id,title,summary,description,destination_city,status,business_id,updated_at)
 ON public.tours TO kg_index_worker;
GRANT SELECT(tour_id,place_id,day_number,sort_order) ON public.tour_places TO kg_index_worker;
GRANT SELECT,INSERT,UPDATE ON public.knowledge_graph_nodes,public.knowledge_graph_edges,
 public.knowledge_embeddings,public.knowledge_graph_sync_jobs TO kg_index_worker;
GRANT USAGE,SELECT ON SEQUENCE public.knowledge_graph_sync_jobs_id_seq TO kg_index_worker;

-- Catalog AI remains read only; it can read only public graph/vector metadata.
DO $$ BEGIN
 IF to_regrole('local_gemini_ai_readonly') IS NOT NULL THEN
  GRANT SELECT ON public.knowledge_graph_nodes,public.knowledge_graph_edges,
   public.knowledge_embeddings TO local_gemini_ai_readonly;
 END IF;
END $$;
REVOKE ALL ON FUNCTION public.enqueue_kg_sync() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.enqueue_kg_tour_places() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.enqueue_kg_business() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.enqueue_kg_hotel_room() FROM PUBLIC;
