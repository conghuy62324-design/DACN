import { HttpError } from '../utils/httpError.js';
import { assertVector, type EmbeddingVector } from '../agent/embeddingProvider.js';

export type KgQuery = (sql: string, bind: unknown[]) => Promise<any[]>;
const uuid = (value: unknown) => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
const invalid = () => new HttpError(400, 'Truy vấn KG/vector không hợp lệ.', 'KG_QUERY_INVALID');
export const vectorLiteral = (values: number[]) => '[' + values.join(',') + ']';

// Always recheck canonical publication state; node flags and embeddings alone confer no visibility.
const liveNode = (alias: string) => `(
  ${alias}.publication_status='APPROVED' AND (${alias}.valid_until IS NULL OR ${alias}.valid_until>now()) AND
  ((${alias}.source='places' AND EXISTS (
    SELECT 1 FROM public.places p LEFT JOIN public.businesses b ON b.id=p.business_id
    WHERE p.id=${alias}.entity_id AND p.status='APPROVED' AND (p.business_id IS NULL OR b.status='ACTIVE')
      AND (extract(epoch FROM p.updated_at)*1000000)::bigint=${alias}.source_version))
   OR (${alias}.source='verified_travel_knowledge' AND EXISTS (
    SELECT 1 FROM public.verified_travel_knowledge k WHERE k.id=${alias}.entity_id
      AND k.status='APPROVED' AND k.public_use AND k.version=${alias}.source_version
      AND k.reviewed_at<=now() AND (k.expires_at IS NULL OR k.expires_at>now())
      AND (k.place_id IS NULL OR EXISTS(SELECT 1 FROM public.places kp
        LEFT JOIN public.businesses kb ON kb.id=kp.business_id WHERE kp.id=k.place_id
          AND kp.status='APPROVED' AND (kp.business_id IS NULL OR kb.status='ACTIVE')))))
   OR (${alias}.source='tours' AND EXISTS (
    SELECT 1 FROM public.tours t JOIN public.businesses b ON b.id=t.business_id
    WHERE t.id=${alias}.entity_id AND t.status='APPROVED' AND b.status='ACTIVE'
      AND (extract(epoch FROM t.updated_at)*1000000)::bigint=${alias}.source_version))
   OR ${alias}.source='controlled_vocabulary')
)`;

export class KnowledgeGraphRepository {
  constructor(private readonly query: KgQuery) {}
  async byEntity(nodeType: string, entityId: string) {
    if (!/^(Place|Attraction|Hotel|Restaurant|Tour|Ticket|TravelKnowledge)$/.test(nodeType) || !uuid(entityId)) throw invalid();
    return (await this.query(`SELECT n.id,n.node_type,n.entity_id,n.location_id,n.title,n.source_ref,n.evidence_ref
      FROM public.knowledge_graph_nodes n WHERE n.node_type=$1 AND n.entity_id=$2::uuid AND ${liveNode('n')} LIMIT 1`, [nodeType,entityId]))[0] || null;
  }
  async direct(nodeId: string, edgeTypes?: string[], limit = 20) {
    if (!uuid(nodeId) || !Number.isInteger(limit) || limit<1 || limit>30 || edgeTypes?.some(t=>!/^(LOCATED_IN|NEAR|HAS_AMENITY|OFFERS_ACTIVITY|INCLUDES_PLACE|PART_OF_TOUR|RELATED_TO)$/.test(t))) throw invalid();
    return this.query(`SELECT e.edge_type,e.evidence_ref,e.verification_status,n.id,n.node_type,n.entity_id,n.title,n.location_id
      FROM public.knowledge_graph_edges e JOIN public.knowledge_graph_nodes n ON n.id=e.to_node
      JOIN public.knowledge_graph_nodes origin ON origin.id=e.from_node
      WHERE e.from_node=$1::uuid AND ($2::text[] IS NULL OR e.edge_type=ANY($2::text[]))
       AND e.publication_status='APPROVED' AND (e.valid_until IS NULL OR e.valid_until>now())
       AND ${liveNode('origin')} AND ${liveNode('n')}
      ORDER BY e.edge_type,n.title,n.id LIMIT $3`,[nodeId,edgeTypes||null,limit]);
  }
  async traverse(startId: string, depth = 2, limit = 30) {
    if (!uuid(startId) || !Number.isInteger(depth) || depth<1 || depth>3 || !Number.isInteger(limit) || limit<1 || limit>50) throw invalid();
    return this.query(`WITH RECURSIVE walk(node_id,depth,path) AS (
      SELECT n.id,0,ARRAY[n.id] FROM public.knowledge_graph_nodes n WHERE n.id=$1::uuid AND ${liveNode('n')}
      UNION ALL
      SELECT e.to_node,w.depth+1,w.path||e.to_node FROM walk w
      JOIN LATERAL (SELECT * FROM public.knowledge_graph_edges
        WHERE from_node=w.node_id AND publication_status='APPROVED'
        ORDER BY id LIMIT 20) e ON true
      JOIN public.knowledge_graph_nodes n ON n.id=e.to_node
      WHERE w.depth<$2 AND NOT e.to_node=ANY(w.path)
        AND e.publication_status='APPROVED' AND (e.valid_until IS NULL OR e.valid_until>now())
        AND ${liveNode('n')}
    ) SELECT DISTINCT ON (n.id) n.id,n.node_type,n.entity_id,n.title,n.location_id,w.depth
      FROM walk w JOIN public.knowledge_graph_nodes n ON n.id=w.node_id
      WHERE w.depth>0 ORDER BY n.id,w.depth LIMIT $3`,[startId,depth,limit]);
  }
  async nearby(placeId: string, radiusMeters = 5000, limit = 10) {
    if (!uuid(placeId) || !Number.isInteger(radiusMeters) || radiusMeters<100 || radiusMeters>50000 || !Number.isInteger(limit) || limit<1 || limit>20) throw invalid();
    return this.query(`SELECT p.id,p.name,p.category,p.city,
      round(ST_Distance(p.location::geography,origin.location::geography))::integer AS distance_meters
      FROM public.places origin JOIN public.places p ON p.id<>origin.id
      LEFT JOIN public.businesses ob ON ob.id=origin.business_id
      LEFT JOIN public.businesses b ON b.id=p.business_id
      WHERE origin.id=$1::uuid AND origin.status='APPROVED' AND p.status='APPROVED'
       AND (origin.business_id IS NULL OR ob.status='ACTIVE')
       AND (p.business_id IS NULL OR b.status='ACTIVE') AND origin.location IS NOT NULL AND p.location IS NOT NULL
       AND ST_DWithin(p.location::geography,origin.location::geography,$2)
      ORDER BY p.location <-> origin.location,p.id LIMIT $3`,[placeId,radiusMeters,limit]);
  }
  async knowledgeForLocation(locationId: string, limit = 20) {
    if (!/^[a-z0-9:-]{2,120}$/.test(locationId) || !Number.isInteger(limit) || limit<1 || limit>30) throw invalid();
    return this.query(`SELECT k.entity_id,k.id,k.title,e.evidence_ref FROM public.knowledge_graph_nodes d
      JOIN public.knowledge_graph_edges e ON e.to_node=d.id AND e.edge_type='LOCATED_IN'
      JOIN public.knowledge_graph_nodes k ON k.id=e.from_node AND k.node_type='TravelKnowledge'
      WHERE d.node_type='Destination' AND d.location_id=$1
       AND e.publication_status='APPROVED' AND (e.valid_until IS NULL OR e.valid_until>now())
       AND ${liveNode('d')} AND ${liveNode('k')}
      ORDER BY k.id LIMIT $2`,[locationId,limit]);
  }
}

export class KnowledgeVectorRepository {
  constructor(private readonly query: KgQuery) {}
  async upsert(nodeId: string, sourceVersion: number, vector: EmbeddingVector, chunkId = 'main') {
    if (!uuid(nodeId) || !Number.isSafeInteger(sourceVersion) || sourceVersion<1 || !/^[a-z0-9_-]{1,48}$/.test(chunkId) ||
      !/^[A-Za-z0-9._/-]{1,120}$/.test(vector.model) || !/^[A-Za-z0-9._/-]{1,40}$/.test(vector.version) ||
      !/^[0-9a-f]{64}$/.test(vector.contentHash)) throw invalid();
    assertVector(vector.values, vector.dimension);
    return this.query(`INSERT INTO public.knowledge_embeddings
      (node_id,chunk_id,embedding_model,embedding_version,dimension,embedding,content_hash,source_version,publication_status)
      SELECT n.id,$2,$3,$4,$5,$6::vector,$7,$8,'APPROVED'
      FROM public.knowledge_graph_nodes n WHERE n.id=$1::uuid AND n.source_version=$8 AND ${liveNode('n')}
      ON CONFLICT(node_id,chunk_id,embedding_model,embedding_version) DO UPDATE SET
        dimension=EXCLUDED.dimension,embedding=EXCLUDED.embedding,content_hash=EXCLUDED.content_hash,
        source_version=EXCLUDED.source_version,publication_status='APPROVED',indexed_at=now()
      WHERE knowledge_embeddings.content_hash<>EXCLUDED.content_hash OR knowledge_embeddings.source_version<>EXCLUDED.source_version
        OR knowledge_embeddings.publication_status<>'APPROVED'
      RETURNING node_id`,[nodeId,chunkId,vector.model,vector.version,vector.dimension,vectorLiteral(vector.values),vector.contentHash,sourceVersion]);
  }
  async invalidate(nodeId: string) {
    if (!uuid(nodeId)) throw invalid();
    return this.query(`UPDATE public.knowledge_embeddings SET publication_status='REVOKED'
      WHERE node_id=$1::uuid AND publication_status='APPROVED' RETURNING node_id`,[nodeId]);
  }
  async search(input: {vector: EmbeddingVector; locationId?: string; nodeTypes?: string[]; limit?: number}) {
    const {vector,locationId,nodeTypes,limit=10}=input;
    assertVector(vector.values,vector.dimension);
    if (!Number.isInteger(limit)||limit<1||limit>20||locationId!==undefined&&(typeof locationId!=='string'||locationId.length>120)||
      nodeTypes?.some(t=>!/^(Hotel|Restaurant|Attraction|Place|Tour|TravelKnowledge)$/.test(t))) throw invalid();
    return this.query(`SELECT n.id,n.node_type,n.entity_id,n.title,n.location_id,e.content_hash,
      1-(e.embedding <=> $1::vector) AS similarity
      FROM public.knowledge_embeddings e JOIN public.knowledge_graph_nodes n ON n.id=e.node_id
      WHERE e.embedding_model=$2 AND e.embedding_version=$3 AND e.dimension=$4
       AND e.publication_status='APPROVED' AND e.source_version=n.source_version
       AND ($5::varchar IS NULL OR n.location_id=$5) AND ($6::varchar[] IS NULL OR n.node_type=ANY($6::varchar[]))
       AND ${liveNode('n')}
      ORDER BY e.embedding <=> $1::vector,n.id LIMIT $7`,[vectorLiteral(vector.values),vector.model,vector.version,vector.dimension,locationId||null,nodeTypes||null,limit]);
  }
}
