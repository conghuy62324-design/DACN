import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {resolveStoredGeographicAnchor,spatialHotelHits,spatialHotelPage,chooseRadius,disabledExternalAnchorProvider,type ShapeAnchor,type SpatialHit} from '../hotels/locationIntelligence.js';
import {NativeHotelTools} from '../agent/nativeHotelTools.js';
import {locationsWithCatalog} from '../geography/vietnam.js';
import {readNativeHotelTurn} from '../agent/nativeHotelConversation.js';
import {managementHotels} from '../routes/hotelRoutes.js';
import {verifyCoordinate} from '../hotels/management.js';

const id=(n:number)=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const line:ShapeAnchor={id:id(1),name:'Đường SYNTHETIC',locationId:'destination:da-lat',source:'OSM_LICENSED_EXTRACT',verification:'VERIFIED',precision:'GEOMETRY',geometryType:'LINESTRING',sourceVersion:'osm-v1',licenseId:'ODbL-1.0',attribution:'© OpenStreetMap contributors'};
const enabled=async<T>(work:()=>Promise<T>)=>{const prior=process.env.GEOGRAPHIC_ANCHORS_ENABLED;process.env.GEOGRAPHIC_ANCHORS_ENABLED='true';try{return await work();}finally{if(prior===undefined)delete process.env.GEOGRAPHIC_ANCHORS_ENABLED;else process.env.GEOGRAPHIC_ANCHORS_ENABLED=prior;}};
const shapeRow=(geometry_type:string,extra:Record<string,unknown>={})=>({id:id(1),name:'Đường SYNTHETIC',source_system:'OSM_LICENSED_EXTRACT',source_version:'osm-v1',license_id:'ODbL-1.0',attribution:'© OpenStreetMap contributors',geometry_type,srid:4326,valid:true,...extra});

test('licensed geometry resolves line, multi-line and polygon types without a midpoint',()=>enabled(async()=>{
 for(const type of ['ST_LineString','ST_MultiLineString','ST_Polygon','ST_MultiPolygon','ST_Point']){
  const result=await resolveStoredGeographicAnchor({kind:'STREET',text:'SYNTHETIC'},'destination:da-lat',async()=>[shapeRow(type)]);
  assert.equal(result.status,'RESOLVED');
  if(result.status==='RESOLVED')assert.equal(result.anchor.precision,'GEOMETRY');
 }
}));

test('invalid geometry, SRID, unknown provenance and duplicate names fail closed',()=>enabled(async()=>{
 const mention={kind:'PLACE' as const,text:'Hồ SYNTHETIC'};
 for(const row of [shapeRow('ST_GeometryCollection'),shapeRow('ST_Polygon',{srid:3857}),shapeRow('ST_Polygon',{valid:false}),shapeRow('ST_Polygon',{license_id:''})]){
  assert.equal((await resolveStoredGeographicAnchor(mention,'destination:da-lat',async()=>[row])).status,'UNVERIFIED');
 }
 assert.equal((await resolveStoredGeographicAnchor(mention,'destination:da-lat',async()=>[shapeRow('ST_Point'),shapeRow('ST_Point',{id:id(2)})])).status,'AMBIGUOUS');
}));

test('shape search measures against actual line geometry and allows adjacent streets',()=>enabled(async()=>{
 const calls:string[]=[];
 const read=async(sql:string)=>{calls.push(sql);if(sql.includes('SELECT id FROM geographic_anchors'))return[{id:id(1)}];if(sql.includes('ST_DWithin'))return[{placeId:id(2),distanceMeters:210,coordinateStatus:'VERIFIED'},{placeId:id(3),distanceMeters:330,coordinateStatus:'PARTNER_PROVIDED'}];return[];};
 const result=await spatialHotelHits(line,500,read,async work=>work({} as any));
 assert.deepEqual(result.map(r=>r.placeId),[id(2),id(3)]);
 const sql=calls.find(x=>x.includes('ST_DWithin'))!;
 assert.match(sql,/g\.geometry::geography/);
 assert.match(sql,/a\.location && ST_Expand\(g\.geometry/);
 assert.doesNotMatch(sql,/street_key=/);
 assert.match(sql,/ST_DWithin\(a\.location::geography,g\.geometry::geography,\$3\)/);
}));

test('polygon reports inside separately from boundary distance',()=>enabled(async()=>{
 const polygon={...line,geometryType:'MULTIPOLYGON' as const};
 const calls:string[]=[];
 const read=async(sql:string)=>{calls.push(sql);if(sql.includes('SELECT id FROM geographic_anchors'))return[{id:id(1)}];if(sql.includes('ST_DWithin'))return[{placeId:id(2),distanceMeters:0,coordinateStatus:'VERIFIED',relation:'INSIDE',boundaryDistanceMeters:180},{placeId:id(3),distanceMeters:90,coordinateStatus:'VERIFIED',relation:'NEAR',boundaryDistanceMeters:90}];return[];};
 const result=await spatialHotelHits(polygon,100,read,async work=>work({} as any));
 assert.equal(result[0].relation,'INSIDE');assert.equal(result[0].boundaryDistanceMeters,180);
 assert.match(calls.at(-1)!,/ST_Covers\(g\.geometry,a\.location\)/);
 assert.match(calls.at(-1)!,/ST_Boundary\(g\.geometry\)::geography/);
}));

test('strict radius and candidate ceiling do not become false no-results',()=>enabled(async()=>{
 const rows=Array.from({length:61},(_,i)=>({placeId:id(i+2),distanceMeters:10+i,coordinateStatus:'VERIFIED'}));
 const read=async(sql:string)=>sql.includes('SELECT id FROM geographic_anchors')?[{id:id(1)}]:sql.includes('ST_DWithin')?rows:[];
 await assert.rejects(()=>spatialHotelHits(line,500,read,async work=>work({} as any)),(e:any)=>e.code==='LOCATION_SCOPE_LIMIT');
 const hits:SpatialHit[]=[{placeId:id(2),distanceMeters:499.9,coordinateStatus:'VERIFIED'},{placeId:id(3),distanceMeters:500.1,coordinateStatus:'VERIFIED'}];
 assert.deepEqual(chooseRadius(hits,500).hits.map(h=>h.placeId),[id(2)]);
}));

test('commercially filtered nearest page advances to next bounded spatial page',()=>enabled(async()=>{
 const rows=Array.from({length:61},(_,i)=>({placeId:id(i+2),distanceMeters:10+i,coordinateStatus:'VERIFIED'}));
 const read=async(sql:string,bind?:any[])=>sql.includes('SELECT id FROM geographic_anchors')?[{id:id(1)}]:sql.includes('ST_DWithin')?rows.slice(Number(bind?.[8]??0)):[];
 const first=await spatialHotelPage(line,500,0,read,async work=>work({} as any));
 const second=await spatialHotelPage(line,500,60,read,async work=>work({} as any));
 assert.equal(first.hits.length,60);assert.equal(first.hasMore,true);
 assert.deepEqual(second.hits.map(h=>h.placeId),[id(62)]);assert.equal(second.hasMore,false);
 const offsets:number[]=[],searched:string[][]=[];
 const now=Date.now();
 const searchReader=(async(_criteria:any,_synthetic:boolean,ids?:readonly string[])=>{
  searched.push([...(ids??[])]);
  return{items:[],total:0,asOf:new Date(now).toISOString(),validUntil:new Date(now+30000).toISOString(),sourceVersion:'synthetic-v1',scope:'PUBLIC'} as any;
 }) as any;
 const tools=new NativeHotelTools(false,()=>now,searchReader);
 await tools.search({id:id(90),roles:['CUSTOMER']} as any,{locationId:'destination:da-lat'},[],{
  requestedRadiusMeters:500,spatialLookup:async(_radius,offset)=>{offsets.push(offset);return offset===0?first:second;}
 });
 assert.deepEqual(offsets,[0,60]);assert.equal(searched[0].length,60);assert.deepEqual(searched[1],[id(62)]);
}));

test('published catalog can supply a new area without parser code or restart',()=>{
 const dynamic=locationsWithCatalog([{city:'Mộc Châu',province:'Sơn La'}]);
 const decision=readNativeHotelTurn('Tôi muốn đi Mộc Châu, tìm khách sạn',undefined,undefined,dynamic);
 assert.equal(decision.state.query.locationId,'area:14:moc-chau');
 assert.equal(decision.handled,true);
});

test('referential address retains a known anchor and asks when no anchor exists',()=>{
 const missing=readNativeHotelTurn('Có khách sạn nào quanh địa chỉ này không?');
 assert.equal(missing.handled,true);assert.match(missing.question??'',/địa chỉ|mốc/);
 const first=readNativeHotelTurn('Tìm khách sạn gần Hồ SYNTHETIC ở Đà Lạt');
 assert.equal(first.state.locationMention?.text,'Hồ SYNTHETIC');
 const follow=readNativeHotelTurn('Có khách sạn nào quanh địa chỉ này không?',first.state);
 assert.deepEqual(follow.state.locationMention,first.state.locationMention);
});

test('only admin route exposes coordinate verification and evidence is mandatory',async()=>{
 const paths=(admin:boolean)=>managementHotels(admin).stack.flatMap((layer:any)=>layer.route?[layer.route.path]:[]);
 assert.ok(paths(true).includes('/:id/verify-coordinate'));
 assert.ok(!paths(false).includes('/:id/verify-coordinate'));
 await assert.rejects(()=>verifyCoordinate(id(9),id(2),{evidence:'',reason:'review'},{} as any));
 await assert.rejects(()=>verifyCoordinate(id(9),id(2),{evidence:'source',reason:''},{} as any));
});

test('existing hotel-address trigger handles content revision; candidate remains unapplied',()=>{
 const migration=readFileSync(join(__dirname,'../../../database/migrations/20261118_18_hotel_domain_foundation.sql'),'utf8');
 const candidate=readFileSync(join(__dirname,'../../../database/20261201_geographic_anchors.candidate.sql'),'utf8');
 assert.match(migration,/hotel_addresses'.*'hotel_room_types'/);
 assert.match(migration,/CREATE TRIGGER hotel_revision AFTER INSERT OR UPDATE OR DELETE/);
 assert.match(migration,/WHEN tab IN \('hotel_addresses','hotel_room_types','hotel_media'\) THEN 'content'/);
 assert.match(candidate,/ST_GeometryType\(geometry\).*ST_LineString/);
 assert.match(candidate,/ST_IsValid\(geometry\)/);
 assert.match(candidate,/CREATE INDEX geographic_anchors_geog/);
});

test('disabled external provider makes no network request or place claim',async()=>{
 const result=await disabledExternalAnchorProvider.resolve({kind:'PLACE',text:'Mốc SYNTHETIC'},'destination:da-lat',false);
 assert.equal(result.status,'NOT_FOUND');
});
