import { normalizeVietnamese } from '../agent/vietnameseNormalizer.js';
import type { EmbeddingProvider } from '../agent/embeddingProvider.js';
import { VersionedRetrievalCache } from '../agent/versionedRetrievalCache.js';
import { matchesLocation } from '../geography/vietnam.js';
import { KnowledgeVectorRepository, type KgQuery } from './kgVectorRepository.js';
import { RecommendationService } from './recommendationService.js';
import { RegisteredCatalogService, fold, hotelRoomViewTier, validateCatalogFilters, type CatalogFilters } from './registeredCatalogService.js';

type CatalogSearchResult = Awaited<ReturnType<RegisteredCatalogService['search']>>;
export type HybridCatalogSearch = Omit<CatalogSearchResult,'items'> & {
  items:Array<CatalogSearchResult['items'][number] & {retrievalEvidence?:string[]}>;
  retrieval:{channels:string[];candidateCount:number;vectorStatus:'USED'|'DISABLED'|'UNAVAILABLE';cached?:boolean};
};
const words=(text:string)=>[...new Set(normalizeVietnamese(text).normalized.split(/[^a-z0-9]+/).filter(x=>x.length>=3))].slice(0,14);
const MIN_VECTOR_SIMILARITY=0.12;

/** Hard constraints run before and after retrieval. Recommendation retains final ranking authority. */
export class HybridCatalogService {
  private vectors?: KnowledgeVectorRepository;
  private readonly cache = new VersionedRetrievalCache<HybridCatalogSearch>(64, 60_000);
  constructor(private readonly catalog:RegisteredCatalogService, private readonly query?:KgQuery,
    private readonly embedding?:EmbeddingProvider){if(query)this.vectors=new KnowledgeVectorRepository(query);}
  get cacheHits(){return this.cache.hits;}
  async search(category:'hotel'|'restaurant'|'places', rawFilters:CatalogFilters, text:string):Promise<HybridCatalogSearch>{
    const filters=validateCatalogFilters(rawFilters);
    const clipped=text.slice(0,220);
    const terms=words(clipped);
    const cacheKey=JSON.stringify({category,filters,q:normalizeVietnamese(clipped).normalized});
    const {value,cached}=await this.cache.getOrLoad(
      cacheKey,
      async()=>(await this.catalog.versionStamp()).stamp,
      async()=>this.executeSearch(category,filters,clipped,terms),
    );
    return cached?{...value,retrieval:{...value.retrieval,cached:true}}:value;
  }
  private async executeSearch(category:'hotel'|'restaurant'|'places',filters:CatalogFilters,clipped:string,terms:string[]):Promise<HybridCatalogSearch>{
    const all=await this.catalog.eligible();
    const hard=all.filter(p=>{
      if(category==='places'?!['attraction','tour'].includes(p.category):p.category!==category)return false;
      if(!this.catalog.matchesClassification(p,filters))return false;
      if(filters.city&&!filters.locationId&&!matchesLocation(p,filters.city))return false;
      const listing=this.catalog.publicListing(p);
      if(filters.maxPriceFrom!==undefined&&(listing.priceFrom===null||listing.priceFrom>filters.maxPriceFrom))return false;
      if(filters.roomView||filters.nearBeach){if(hotelRoomViewTier(p,filters.roomView,filters.nearBeach)===0)return false;}
      if(filters.amenities?.length&&!filters.amenities.every(a=>(p.amenities||[]).some((x:string)=>fold(x).includes(fold(a)))))return false;
      if(filters.excludedKeywords?.length&&filters.excludedKeywords.some(k=>fold([p.name,p.summary,String(p.description||'').slice(0,240),...(p.amenities||[])].join(' ')).includes(fold(k))))return false;
      if(filters.verifiedAvailabilityRequired)return false;
      return true;
    }).slice(0,240);
    if(!hard.length)return{...(await this.catalog.search(category,filters,{eligibleCatalog:[]})),retrieval:{channels:[],candidateCount:0,vectorStatus:'DISABLED'}};
    const allowed=new Map(hard.map(p=>[p.id,p]));
    const existing=RecommendationService.recommendPlaces(hard,{destinationCity:filters.city||'all',dailyBudgetPerPerson:0,preferences:filters.preferences||[]}).map(x=>x.place.id);
    const rankings:Array<{channel:string;ids:string[]}>=[{channel:'RECOMMENDATION',ids:existing}];
    if(terms.length){
      const lexical=hard.map(p=>{
        const blob=normalizeVietnamese([p.name,String(p.summary||'').slice(0,160),String(p.description||'').slice(0,240),...(p.amenities||[]).slice(0,12)].join(' ')).normalized;
        return{id:p.id,score:terms.filter(w=>blob.includes(w)).length};
      }).filter(x=>x.score>0).sort((a,b)=>b.score-a.score||a.id.localeCompare(b.id)).map(x=>x.id);
      rankings.push({channel:'LEXICAL',ids:lexical});
    }
    let vectorStatus:HybridCatalogSearch['retrieval']['vectorStatus']=this.embedding&&this.vectors?(terms.length?'UNAVAILABLE':'DISABLED'):'DISABLED';
    if(this.embedding&&this.vectors&&terms.length){
      try{
        const vector=await this.embedding.embedQuery(clipped);
        const hits=await this.vectors.search({vector,locationId:filters.locationId,
          nodeTypes:category==='hotel'?['Hotel']:category==='restaurant'?['Restaurant']:['Attraction','Place'],limit:15});
        const relevantHits=hits.filter((h:any)=>typeof h.similarity!=='number'||h.similarity>=MIN_VECTOR_SIMILARITY);
        rankings.push({channel:'VECTOR',ids:relevantHits.map((h:any)=>h.entity_id).filter((id:string)=>allowed.has(id))});
        vectorStatus='USED';
      }catch{vectorStatus='UNAVAILABLE';}
    }
    if(this.query&&filters.locationId&&terms.length){
      try{
        const hits=await this.query(`SELECT DISTINCT n.entity_id FROM public.knowledge_graph_nodes n
          JOIN public.knowledge_graph_edges e ON e.from_node=n.id AND e.edge_type IN ('HAS_AMENITY','OFFERS_ACTIVITY','NEAR')
          JOIN public.knowledge_graph_nodes a ON a.id=e.to_node AND a.node_type IN ('Amenity','Activity','Attraction','Place')
          JOIN public.places p ON p.id=n.entity_id LEFT JOIN public.businesses b ON b.id=p.business_id
          WHERE n.location_id=$1 AND n.publication_status='APPROVED' AND e.publication_status='APPROVED'
            AND p.status='APPROVED' AND (p.business_id IS NULL OR b.status='ACTIVE')
            AND n.source_version=(extract(epoch FROM p.updated_at)*1000000)::bigint
            AND e.source_version=n.source_version
            AND position(public.hotel_normalize_vi(a.title) in $2::text)>0 LIMIT 24`,
          [filters.locationId,normalizeVietnamese(clipped).normalized]);
        rankings.push({channel:'GRAPH',ids:hits.map((h:any)=>h.entity_id).filter((id:string)=>allowed.has(id))});
      }catch{/* Graph table unavailable: recommendation and lexical remain available. */}
    }
    const score=new Map<string,number>();
    const relevance=new Map<string,number>();
    for(const rank of rankings){const seen=new Set<string>();rank.ids.slice(0,80).forEach((id,i)=>{
      if(!allowed.has(id)||seen.has(id))return;seen.add(id);const contribution=1/(60+i+1);
      score.set(id,(score.get(id)||0)+contribution);
      if(rank.channel!=='RECOMMENDATION')relevance.set(id,(relevance.get(id)||0)+contribution);
    });}
    const shortlist=[...score].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0])).slice(0,12).map(([id])=>allowed.get(id)!);
    const maxRelevance=Math.max(0,...relevance.values());
    const bonuses=new Map([...relevance].map(([id,value])=>[id,maxRelevance>0?0.04*value/maxRelevance:0]));
    const result=await this.catalog.search(category,filters,{eligibleCatalog:shortlist,hybridBonusById:bonuses});
    const items=result.items.map(item=>({
      ...item,
      retrievalEvidence:rankings.filter(rank=>rank.channel!=='RECOMMENDATION'&&rank.ids.includes(item.id))
        .map(rank=>rank.channel==='GRAPH'?'Tiện ích trong dữ liệu TravelGo đã công bố':
          rank.channel==='VECTOR'?'Nội dung tương đồng với yêu cầu':'Mô tả khớp từ khóa bạn nêu').slice(0,3),
    }));
    return{...result,
      items,
      retrieval:{channels:rankings.filter(x=>x.ids.length).map(x=>x.channel),candidateCount:hard.length,vectorStatus}};
  }
}
