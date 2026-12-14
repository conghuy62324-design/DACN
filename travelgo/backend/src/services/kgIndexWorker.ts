import { embeddingHash, assertEmbeddingText, type EmbeddingProvider } from '../agent/embeddingProvider.js';
import { resolveLocation } from '../geography/vietnam.js';
import { KnowledgeVectorRepository, type KgQuery } from './kgVectorRepository.js';

const placeTypes: Record<string,string> = {hotel:'Hotel',restaurant:'Restaurant',attraction:'Attraction',tour:'Place'};
const roomViewLabels: Record<string,string> = {
  SEA:'View biển',MOUNTAIN:'View núi',CITY:'View thành phố',GARDEN:'View vườn',LAKE:'View hồ',POOL:'View hồ bơi',
};
const safeLabel = (value: unknown, max = 160) => typeof value === 'string' && value.trim().length > 0 &&
  value.length <= max && !/(?:ignore\s+(?:all|previous|system)|system\s*prompt|bypass|bo qua (?:he thong|chi dan)|password|mat khau|mật khẩu|otp|api[_ -]?key|<[^>]*>|https?:\/\/|[\w.+-]+@[\w.-]+\.[a-z]{2,})/i.test(value);
const versionOf = (row: any) => Number(row.source_version);

/** One durable job at a time. The worker DSN must use a dedicated least-privilege index role. */
export class KnowledgeGraphIndexer {
  private vectors: KnowledgeVectorRepository;
  constructor(private readonly query: KgQuery, private readonly embedding?: EmbeddingProvider) {
    this.vectors = new KnowledgeVectorRepository(query);
  }
  async runOne(): Promise<'EMPTY'|'DONE'|'RETRY'> {
    const [job] = await this.query(`UPDATE public.knowledge_graph_sync_jobs SET status='LEASED',
      attempts=attempts+1,leased_until=now()+interval '30 seconds',updated_at=now()
      WHERE id=(SELECT id FROM public.knowledge_graph_sync_jobs
        WHERE (status='PENDING' OR status='LEASED' AND leased_until<now())
          AND available_at<=now() AND attempts<8 ORDER BY available_at,id
        FOR UPDATE SKIP LOCKED LIMIT 1)
      RETURNING id,entity_type,entity_id,source_version`,[]);
    if (!job) return 'EMPTY';
    try {
      if (job.entity_type==='place') await this.syncPlace(job.entity_id);
      else if (job.entity_type==='knowledge') await this.syncKnowledge(job.entity_id);
      else if (job.entity_type==='tour') await this.syncTour(job.entity_id);
      else throw new Error('KG_JOB_TYPE_INVALID');
      await this.query(`UPDATE public.knowledge_graph_sync_jobs SET status='DONE',leased_until=NULL,
        last_error=NULL,updated_at=now() WHERE id=$1 AND status='LEASED' AND source_version=$2`,[job.id,job.source_version]);
      return 'DONE';
    } catch (error) {
      const code=error instanceof Error && /^[A-Z_]{3,100}$/.test(error.message)?error.message:'KG_INDEX_FAILED';
      await this.query(`UPDATE public.knowledge_graph_sync_jobs SET
        status=CASE WHEN attempts>=8 THEN 'FAILED' ELSE 'PENDING' END,
        available_at=now()+least(300,power(2,attempts)) * interval '1 second',
        leased_until=NULL,last_error=$2,updated_at=now()
        WHERE id=$1 AND status='LEASED'`,[job.id,code]);
      return 'RETRY';
    }
  }
  private async revoke(source: string, entityId: string) {
    const nodes=await this.query(`UPDATE public.knowledge_graph_nodes SET publication_status='REVOKED',updated_at=now()
      WHERE source=$1 AND entity_id=$2::uuid AND publication_status='APPROVED' RETURNING id`,[source,entityId]);
    for (const n of nodes) {
      await this.vectors.invalidate(n.id);
      await this.query(`UPDATE public.knowledge_graph_edges SET publication_status='REVOKED',updated_at=now()
        WHERE from_node=$1::uuid OR to_node=$1::uuid`,[n.id]);
    }
  }
  private async node(input:{type:string;entityId:string;locationId:string|null;source:string;sourceVersion:number;title:string;validUntil?:Date|null}) {
    const [n]=await this.query(`INSERT INTO public.knowledge_graph_nodes
      (node_type,entity_id,location_id,source,source_version,source_ref,evidence_ref,
       publication_status,verification_status,title,valid_until)
      VALUES($1,$2::uuid,$3,$4,$5,$6,$7,'APPROVED','VERIFIED',$8,$9)
      ON CONFLICT(node_type,entity_id) WHERE entity_id IS NOT NULL DO UPDATE SET
       location_id=EXCLUDED.location_id,source_version=EXCLUDED.source_version,
       source_ref=EXCLUDED.source_ref,evidence_ref=EXCLUDED.evidence_ref,
       publication_status='APPROVED',title=EXCLUDED.title,valid_until=EXCLUDED.valid_until,updated_at=now()
      RETURNING id`,[input.type,input.entityId,input.locationId,input.source,input.sourceVersion,
        input.source+':'+input.entityId,input.source+':'+input.entityId,input.title,input.validUntil||null]);
    return n.id as string;
  }
  private async destination(locationId: string) {
    const loc=resolveLocation(locationId);
    if (!loc) return null;
    const [n]=await this.query(`INSERT INTO public.knowledge_graph_nodes
      (node_type,location_id,natural_key,source,source_version,source_ref,evidence_ref,
       publication_status,verification_status,title)
      VALUES('Destination',$1,$1,'controlled_vocabulary',1,$1,$1,'APPROVED','VERIFIED',$2)
      ON CONFLICT(node_type,natural_key) WHERE entity_id IS NULL DO UPDATE SET
       title=EXCLUDED.title,updated_at=now() RETURNING id`,[locationId,loc.catalogName]);
    return n.id as string;
  }
  private async edge(from: string,to: string,type: string,source: string,version: number,evidence: string,verification = 'VERIFIED') {
    await this.query(`INSERT INTO public.knowledge_graph_edges
      (from_node,to_node,edge_type,source,source_version,source_ref,evidence_ref,publication_status,verification_status)
      VALUES($1::uuid,$2::uuid,$3,$4,$5,$6,$6,'APPROVED',$7)
      ON CONFLICT(from_node,to_node,edge_type,source_ref) DO UPDATE SET
       source_version=EXCLUDED.source_version,publication_status='APPROVED',
       verification_status=EXCLUDED.verification_status,updated_at=now()`,
      [from,to,type,source,version,evidence,verification]);
  }
  private async clearOutgoing(nodeId: string) {
    await this.query(`UPDATE public.knowledge_graph_edges SET publication_status='REVOKED',updated_at=now()
      WHERE from_node=$1::uuid AND publication_status='APPROVED'`,[nodeId]);
  }
  private async index(nodeId: string, sourceVersion: number, content: string) {
    if (!this.embedding) return;
    try { assertEmbeddingText(content); } catch { return; }
    const hash=embeddingHash(content);
    const [existing]=await this.query(`SELECT 1 FROM public.knowledge_embeddings WHERE node_id=$1::uuid
      AND chunk_id='main' AND embedding_model=$2 AND embedding_version=$3
      AND source_version=$4 AND content_hash=$5 AND publication_status='APPROVED'`,
      [nodeId,this.embedding.model,this.embedding.version,sourceVersion,hash]);
    if (existing) return;
    const vector=await this.embedding.embedDocument(content);
    await this.vectors.upsert(nodeId,sourceVersion,vector);
  }
  async syncPlace(id: string, skipEmbedding = false) {
    const [p]=await this.query(`SELECT p.id,p.name,p.category,p.city,p.summary,p.description,p.amenities,
      p.status,b.status AS business_status,
      greatest(1,(extract(epoch FROM p.updated_at)*1000000)::bigint) AS source_version
      FROM public.places p LEFT JOIN public.businesses b ON b.id=p.business_id WHERE p.id=$1::uuid`,[id]);
    if (!p || p.status!=='APPROVED' || p.business_status && p.business_status!=='ACTIVE' || !placeTypes[p.category] || !safeLabel(p.name,255)) {
      await this.revoke('places',id); return;
    }
    const version=versionOf(p),locationId=resolveLocation(p.city)?.id||null;
    const activeRooms=p.category==='hotel'?await this.query(`SELECT name,description,view,amenities
      FROM public.hotel_room_types WHERE place_id=$1::uuid AND status='ACTIVE'
      ORDER BY name,id LIMIT 12`,[id]):[];
    const roomEvidence=activeRooms.flatMap((room:any)=>[
      roomViewLabels[String(room.view)]||null,
      ...(Array.isArray(room.amenities)?room.amenities.filter((value:unknown)=>safeLabel(value,80)).slice(0,8):[]),
    ]).filter((value:unknown):value is string=>typeof value==='string');
    const obsolete=await this.query(`UPDATE public.knowledge_graph_nodes SET publication_status='REVOKED',updated_at=now()
      WHERE source='places' AND entity_id=$1::uuid AND node_type<>$2 AND publication_status='APPROVED' RETURNING id`,[id,placeTypes[p.category]]);
    for(const old of obsolete){await this.vectors.invalidate(old.id);await this.clearOutgoing(old.id);}
    const nodeId=await this.node({type:placeTypes[p.category],entityId:id,locationId,source:'places',sourceVersion:version,title:p.name});
    await this.clearOutgoing(nodeId);
    if (locationId) { const dest=await this.destination(locationId); if(dest) await this.edge(nodeId,dest,'LOCATED_IN','places',version,'places:'+id+':city'); }
    const amenities=[...new Set([
      ...(Array.isArray(p.amenities)?p.amenities.filter((a:unknown)=>safeLabel(a,80)):[]),
      ...roomEvidence,
    ])].slice(0,16) as string[];
    for (const label of amenities) {
      const key=String(label).normalize('NFC').toLocaleLowerCase('vi-VN');
      const [a]=await this.query(`INSERT INTO public.knowledge_graph_nodes
        (node_type,natural_key,source,source_version,source_ref,evidence_ref,
         publication_status,verification_status,title)
        VALUES('Amenity',$1,'controlled_vocabulary',1,$1,$1,'APPROVED','UNVERIFIED',$2)
        ON CONFLICT(node_type,natural_key) WHERE entity_id IS NULL DO UPDATE SET updated_at=now() RETURNING id`,[key,label]);
      await this.edge(nodeId,a.id,'HAS_AMENITY','places',version,
        (roomEvidence.includes(label)?'hotel_room_types:':'places:')+id+':amenities','UNVERIFIED');
    }
    const roomText=activeRooms.flatMap((room:any)=>[room.name,room.description]).filter(x=>safeLabel(x,160)).slice(0,12);
    const content=[p.name,p.summary,p.description,...amenities,...roomText].filter(x=>safeLabel(x,900)).join(' ').slice(0,1800);
    if(!skipEmbedding)await this.index(nodeId,version,content);
  }
  async syncKnowledge(id: string) {
    const [k]=await this.query(`SELECT id,location_id,place_id,title,content,version,expires_at,status,public_use,
      reviewed_at FROM public.verified_travel_knowledge WHERE id=$1::uuid`,[id]);
    if (!k || k.status!=='APPROVED' || !k.public_use || !k.reviewed_at || k.expires_at && new Date(k.expires_at).getTime()<=Date.now() ||
      !safeLabel(k.title,160)) { await this.revoke('verified_travel_knowledge',id); return; }
    const nodeId=await this.node({type:'TravelKnowledge',entityId:id,locationId:k.location_id,source:'verified_travel_knowledge',
      sourceVersion:Number(k.version),title:k.title,validUntil:k.expires_at});
    await this.clearOutgoing(nodeId);
    const dest=await this.destination(k.location_id);
    if(dest)await this.edge(nodeId,dest,'LOCATED_IN','verified_travel_knowledge',Number(k.version),'verified_travel_knowledge:'+id+':location');
    if(k.place_id){
      const [place]=await this.query(`SELECT n.id FROM public.knowledge_graph_nodes n
        JOIN public.places p ON p.id=n.entity_id LEFT JOIN public.businesses b ON b.id=p.business_id
        WHERE n.source='places' AND n.entity_id=$1::uuid AND n.publication_status='APPROVED'
          AND p.status='APPROVED' AND (p.business_id IS NULL OR b.status='ACTIVE') LIMIT 1`,[k.place_id]);
      if(place)await this.edge(nodeId,place.id,'RELATED_TO','verified_travel_knowledge',Number(k.version),'verified_travel_knowledge:'+id+':place');
    }
    await this.index(nodeId,Number(k.version),[k.title,k.content].join(' '));
  }
  async syncTour(id: string) {
    const [t]=await this.query(`SELECT t.id,t.title,t.summary,t.description,t.destination_city,t.status,b.status AS business_status,
      greatest(1,(extract(epoch FROM t.updated_at)*1000000)::bigint) AS source_version
      FROM public.tours t JOIN public.businesses b ON b.id=t.business_id WHERE t.id=$1::uuid`,[id]);
    if(!t||t.status!=='APPROVED'||t.business_status!=='ACTIVE'||!safeLabel(t.title,255)){await this.revoke('tours',id);return;}
    const version=versionOf(t),locationId=resolveLocation(t.destination_city)?.id||null;
    const nodeId=await this.node({type:'Tour',entityId:id,locationId,source:'tours',sourceVersion:version,title:t.title});
    await this.clearOutgoing(nodeId);
    if(locationId){const dest=await this.destination(locationId);if(dest)await this.edge(nodeId,dest,'LOCATED_IN','tours',version,'tours:'+id+':destination');}
    const places=await this.query(`SELECT p.id FROM public.tour_places tp JOIN public.places p ON p.id=tp.place_id
      LEFT JOIN public.businesses b ON b.id=p.business_id WHERE tp.tour_id=$1::uuid AND p.status='APPROVED'
      AND (p.business_id IS NULL OR b.status='ACTIVE') ORDER BY tp.day_number,tp.sort_order,p.id LIMIT 20`,[id]);
    for(const p of places){
      await this.syncPlace(p.id,true);
      const [n]=await this.query(`SELECT id FROM public.knowledge_graph_nodes WHERE source='places'
        AND entity_id=$1::uuid AND publication_status='APPROVED' LIMIT 1`,[p.id]);
      if(n)await this.edge(nodeId,n.id,'INCLUDES_PLACE','tour_places',version,'tour_places:'+id+':'+p.id);
    }
    const content=[t.title,t.summary,t.description].filter(x=>safeLabel(x,900)).join(' ').slice(0,1800);
    await this.index(nodeId,version,content);
  }
}
