import {createHash} from 'node:crypto';

const sha=(value:unknown)=>createHash('sha256').update(JSON.stringify(value)).digest('hex');

/** Canonical version fingerprint for eligible catalog rows. */
export function placeRowsVersionStamp(rows:readonly any[]):string{
 return sha(rows.map(p=>[
  p?.id??null,
  p?.status??null,
  p?.updatedAt??p?.updated_at??null,
  p?.approvedAt??p?.approved_at??null,
  p?.priceFrom??p?.price_from??null,
  p?.catalogPriceAvailable??null,
  p?.rating??null,
  p?.reviewCount??p?.review_count??null,
  p?.hotelStarRating??null,
  p?.business?.status??p?.businessStatus??null,
  p?.amenities??null,
  Array.isArray(p?.hotelRooms)?p.hotelRooms.map((r:any)=>[r.id,r.view,r.minRateVnd,r.mealPlan]):null,
 ]));
}

/** Canonical version fingerprint for approved knowledge rows. */
export function knowledgeRowsVersionStamp(rows:readonly any[]):string{
 return sha(rows.map(k=>[
  k?.id??null,
  k?.status??null,
  k?.publicUse??null,
  k?.version??null,
  k?.reviewedAt??null,
  k?.expiresAt??null,
  k?.provenance?.evidenceHash??null,
 ]));
}

/** Canonical version fingerprint for public Tour/Ticket/Blog rows. */
export function publishedRowsVersionStamp(rows:readonly any[]):string{
 return sha(rows.map(r=>[
  r?.id??null,
  r?.status??null,
  r?.updatedAt??r?.updated_at??null,
  r?.priceVND??r?.price??null,
  r?.availableSeats??null,
  r?.validUntil??null,
  r?.rating??null,
  r?.reviewCount??null,
  r?.title??null,
  r?.summary??r?.excerpt??r?.operator??null,
 ]));
}

/**
 * Bounded TTL retrieval cache that ALWAYS checks the live data version before reusing a cached value.
 */
export class VersionedRetrievalCache<T>{
 private readonly entries=new Map<string,{version:string;expiresAt:number;value:T}>();
 private hitCount=0;
 private missCount=0;
 constructor(private readonly maxEntries=96,private readonly ttlMs=60_000,private readonly now:()=>number=Date.now){}
 get hits(){return this.hitCount;}
 get misses(){return this.missCount;}
 clear(){this.entries.clear();}
 async getOrLoad(key:string,getVersion:()=>Promise<string>,load:(version:string)=>Promise<T>):Promise<{value:T;cached:boolean;version:string}>{
  const currentVersion=await getVersion();
  const timestamp=this.now();
  const existing=this.entries.get(key);
  if(existing){
   if(existing.expiresAt>timestamp&&existing.version===currentVersion){
    this.entries.delete(key);
    this.entries.set(key,existing);
    this.hitCount++;
    return{value:structuredClone(existing.value),cached:true,version:currentVersion};
   }
   this.entries.delete(key);
  }
  this.missCount++;
  const fresh=await load(currentVersion);
  if(this.entries.size>=this.maxEntries){
   const oldest=this.entries.keys().next().value;
   if(oldest!==undefined)this.entries.delete(oldest);
  }
  this.entries.set(key,{version:currentVersion,expiresAt:timestamp+this.ttlMs,value:structuredClone(fresh)});
  return{value:fresh,cached:false,version:currentVersion};
 }
}

/**
 * Bounded TTL response cache that re-verifies every underlying data source version before skipping duplicate model calls.
 */
export class VersionedResponseCache<T>{
 private readonly entries=new Map<string,{expiresAt:number;value:T;verify:()=>Promise<boolean>}>();
 private hitCount=0;
 constructor(private readonly maxEntries=64,private readonly ttlMs=60_000,private readonly now:()=>number=Date.now){}
 get hits(){return this.hitCount;}
 clear(){this.entries.clear();}
 async tryReuse(key:string):Promise<T|undefined>{
  const entry=this.entries.get(key);
  if(!entry)return undefined;
  if(entry.expiresAt<=this.now()){
   this.entries.delete(key);
   return undefined;
  }
  let valid=false;
  try{valid=await entry.verify();}catch{valid=false;}
  if(!valid){
   this.entries.delete(key);
   return undefined;
  }
  this.entries.delete(key);
  this.entries.set(key,entry);
  this.hitCount++;
  return structuredClone(entry.value);
 }
 store(key:string,value:T,verify:()=>Promise<boolean>):void{
  if(this.entries.size>=this.maxEntries){
   const oldest=this.entries.keys().next().value;
   if(oldest!==undefined)this.entries.delete(oldest);
  }
  this.entries.set(key,{expiresAt:this.now()+this.ttlMs,value:structuredClone(value),verify});
 }
}
