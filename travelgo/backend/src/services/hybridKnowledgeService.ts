import { rankApprovedKnowledge, usableKnowledge, type KnowledgeItem, type KnowledgeTopic } from '../agent/travelKnowledge.js';
import type { EmbeddingProvider } from '../agent/embeddingProvider.js';
import { normalizeVietnamese } from '../agent/vietnameseNormalizer.js';
import { VersionedRetrievalCache, knowledgeRowsVersionStamp } from '../agent/versionedRetrievalCache.js';
import { KnowledgeGraphRepository, KnowledgeVectorRepository, type KgQuery } from './kgVectorRepository.js';

export type RetrievalChannel = 'LEXICAL'|'VECTOR'|'GRAPH';
export type HybridKnowledgeResult = { items: KnowledgeItem[]; channels: RetrievalChannel[]; vectorStatus: 'USED'|'DISABLED'|'UNAVAILABLE'; cached?: boolean };
const MIN_VECTOR_SIMILARITY = 0.12;

/** RRF combines ranks, never raw lexical, cosine and graph scores. Final source gating happens before fusion. */
export function fuseKnowledgeRanks(allowed: KnowledgeItem[], rankings: Array<{channel:RetrievalChannel;ids:string[]}>, limit = 3) {
  const eligible=new Map(allowed.map(k=>[k.id,k]));
  const scores=new Map<string,{score:number;channels:Set<RetrievalChannel>}>();
  for(const ranking of rankings){
    const seen=new Set<string>();
    ranking.ids.slice(0,30).forEach((id,index)=>{
      if(seen.has(id)||!eligible.has(id))return;
      seen.add(id);
      const row=scores.get(id)||{score:0,channels:new Set<RetrievalChannel>()};
      row.score+=1/(60+index+1);
      row.channels.add(ranking.channel);
      scores.set(id,row);
    });
  }
  return [...scores.entries()].sort((a,b)=>b[1].score-a[1].score||a[0].localeCompare(b[0]))
    .slice(0,Math.max(1,Math.min(5,limit))).map(([id,rank])=>({item:eligible.get(id)!,channels:[...rank.channels]}));
}

/** Graph/vector IDs can only reorder currently approved KnowledgeItem records. */
export class HybridKnowledgeService {
  private graph?: KnowledgeGraphRepository;
  private vectors?: KnowledgeVectorRepository;
  private readonly cache = new VersionedRetrievalCache<HybridKnowledgeResult>(64, 60_000);
  constructor(query?: KgQuery, private readonly embedding?: EmbeddingProvider) {
    if(query){this.graph=new KnowledgeGraphRepository(query);this.vectors=new KnowledgeVectorRepository(query);}
  }
  get cacheHits(){return this.cache.hits;}
  async retrieve(input:{rows:KnowledgeItem[];query:string;locationId:string;now:number;eligibleIds:Set<string>;topic?:KnowledgeTopic;limit?:number}):Promise<HybridKnowledgeResult>{
    const limit=Math.max(1,Math.min(5,input.limit||3));
    const allowed=input.rows.filter(k=>k.locationId===input.locationId&&usableKnowledge(k,input.now,input.eligibleIds)&&(!input.topic||k.topic===input.topic));
    if(!allowed.length)return{items:[],channels:[],vectorStatus:'DISABLED'};
    const normalizedQuery=normalizeVietnamese(input.query.slice(0,220)).normalized;
    const cacheKey=JSON.stringify({locationId:input.locationId,topic:input.topic||null,q:normalizedQuery,limit});
    const {value,cached}=await this.cache.getOrLoad(
      cacheKey,
      async()=>knowledgeRowsVersionStamp(allowed),
      async()=>this.executeRetrieve(allowed,input.query.slice(0,220),normalizedQuery,input.locationId,input.now,input.eligibleIds,input.topic,limit),
    );
    return cached?{...value,cached:true}:value;
  }
  private async executeRetrieve(allowed:KnowledgeItem[],rawQuery:string,normalizedQuery:string,locationId:string,now:number,eligibleIds:Set<string>,topic:KnowledgeTopic|undefined,limit:number):Promise<HybridKnowledgeResult>{
    const lexical=rankApprovedKnowledge(allowed,rawQuery,now,eligibleIds,topic,5);
    const rankings:Array<{channel:RetrievalChannel;ids:string[]}>=[{channel:'LEXICAL',ids:lexical.map(k=>k.id)}];
    let vectorStatus:HybridKnowledgeResult['vectorStatus']=this.embedding&&this.vectors?(normalizedQuery?'UNAVAILABLE':'DISABLED'):'DISABLED';
    if(this.embedding&&this.vectors&&normalizedQuery){
      try{
        const vector=await this.embedding.embedQuery(rawQuery);
        const hits=await this.vectors.search({vector,locationId,nodeTypes:['TravelKnowledge'],limit:15});
        const relevantHits=hits.filter((h:any)=>typeof h.similarity!=='number'||h.similarity>=MIN_VECTOR_SIMILARITY);
        rankings.push({channel:'VECTOR',ids:relevantHits.map((h:any)=>h.entity_id).filter((id:string)=>allowed.some(k=>k.id===id))});
        vectorStatus='USED';
      }catch{vectorStatus='UNAVAILABLE';}
    }
    if(this.graph){
      try{
        const hits=await this.graph.knowledgeForLocation(locationId,15);
        const queryTerms=normalizedQuery.split(/[^a-z0-9]+/).filter(x=>x.length>=3);
        const orderedHits=queryTerms.length?[...hits].sort((a:any,b:any)=>{
          const sa=queryTerms.filter(t=>normalizeVietnamese(String(a.title||'')).normalized.includes(t)).length;
          const sb=queryTerms.filter(t=>normalizeVietnamese(String(b.title||'')).normalized.includes(t)).length;
          return sb-sa;
        }):hits;
        rankings.push({channel:'GRAPH',ids:orderedHits.map((h:any)=>h.entity_id).filter((id:string)=>allowed.some(k=>k.id===id))});
      }catch{/* Graph is optional; lexical stays authoritative. */}
    }
    const fused=fuseKnowledgeRanks(allowed,rankings,limit);
    return {items:fused.map(x=>x.item),channels:[...new Set(fused.flatMap(x=>x.channels))],vectorStatus};
  }
}
