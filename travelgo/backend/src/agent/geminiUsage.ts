import type {TravelProcessingMode} from './smartTravelRouting.js';

/** Non-enumerable transport metadata: never serialized to customers or model prompts. */
export const GEMINI_USAGE=Symbol('travelgo.gemini.usage');

const ALLOWED_TOOL_METRICS=new Set<string>([
 'resolve_location','nearby_hotels','catalog_hotels','catalog_restaurants','catalog_places',
 'catalog_tours','catalog_tickets','travel_blogs','travel_bundle','personal_context',
 'approved_knowledge','compare_listings','review_insights','cost_advice','plan_itinerary',
 'replan_itinerary','compare_itineraries','destination_discovery','booking_preview',
 'search_registered_hotels','search_registered_restaurants','search_places','get_listing_details',
 'compare_travel_options','plan_trip','get_trip','save_or_update_trip','adaptive_replan',
 'native_hotel_consultation','weather_forecast',
]);

export type GeminiUsageSnapshot={
 turns:number;
 modelCalls:number;
 toolCalls:number;
 inputTokens:number;
 outputTokens:number;
 totalTokens:number;
 payloadBytes:number;
 responseMs:number;
 avgResponseMs:number;
 retrievalCacheHits:number;
 responseCacheHits:number;
 byMode:Record<TravelProcessingMode,number>;
 toolCounts:Record<string,number>;
};

const safeNonNegInt=(v:unknown)=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0?v:0;

/**
 * Privacy-safe usage monitor: stores strictly numeric counters and whitelisted enum/tool names.
 * Never accepts or retains user prompts, model prose, user IDs, session tokens, contacts or preferences.
 */
export class GeminiUsageMonitor{
 private turns=0;
 private modelCalls=0;
 private toolCalls=0;
 private inputTokens=0;
 private outputTokens=0;
 private totalTokens=0;
 private payloadBytes=0;
 private responseMs=0;
 private retrievalCacheHits=0;
 private responseCacheHits=0;
 private readonly byMode:Record<TravelProcessingMode,number>={SIMPLE:0,ADVICE:0,PLAN:0,EDIT:0};
 private readonly toolCounts:Record<string,number>={};

 recordTurn(entry:{
  mode:TravelProcessingMode;
  modelCalls:number;
  toolCalls:number;
  tools?:readonly string[];
  inputTokens:number;
  outputTokens:number;
  totalTokens?:number;
  payloadBytes:number;
  responseMs:number;
  retrievalCacheHits?:number;
  responseCacheHit?:boolean;
 }):void{
  this.turns++;
  const mode:TravelProcessingMode=entry.mode==='SIMPLE'||entry.mode==='PLAN'||entry.mode==='EDIT'?entry.mode:'ADVICE';
  this.byMode[mode]++;
  this.modelCalls+=safeNonNegInt(entry.modelCalls);
  this.toolCalls+=safeNonNegInt(entry.toolCalls);
  const inTok=safeNonNegInt(entry.inputTokens);
  const outTok=safeNonNegInt(entry.outputTokens);
  const totTok=Math.max(inTok+outTok,safeNonNegInt(entry.totalTokens));
  this.inputTokens+=inTok;
  this.outputTokens+=outTok;
  this.totalTokens+=totTok;
  this.payloadBytes+=safeNonNegInt(entry.payloadBytes);
  this.responseMs+=safeNonNegInt(entry.responseMs);
  this.retrievalCacheHits+=safeNonNegInt(entry.retrievalCacheHits);
  if(entry.responseCacheHit)this.responseCacheHits++;
  if(Array.isArray(entry.tools)){
   for(const rawName of entry.tools.slice(0,8)){
    const key=ALLOWED_TOOL_METRICS.has(rawName)?rawName:'other';
    this.toolCounts[key]=(this.toolCounts[key]||0)+1;
   }
  }
 }

 snapshot(extraRetrievalHits=0):GeminiUsageSnapshot{
  const totalRetrievalHits=this.retrievalCacheHits+safeNonNegInt(extraRetrievalHits);
  return {
   turns:this.turns,
   modelCalls:this.modelCalls,
   toolCalls:this.toolCalls,
   inputTokens:this.inputTokens,
   outputTokens:this.outputTokens,
   totalTokens:this.totalTokens,
   payloadBytes:this.payloadBytes,
   responseMs:this.responseMs,
   avgResponseMs:this.turns>0?Math.round(this.responseMs/this.turns):0,
   retrievalCacheHits:totalRetrievalHits,
   responseCacheHits:this.responseCacheHits,
   byMode:{...this.byMode},
   toolCounts:{...this.toolCounts},
  };
 }
}
