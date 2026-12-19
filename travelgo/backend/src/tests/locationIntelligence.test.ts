import assert from 'node:assert/strict';
import {test} from 'node:test';
import {locationMention,explicitRadius,chooseRadius,resolveInternalAnchor,spatialHotelHits,type LocationAnchor,type SpatialHit} from '../hotels/locationIntelligence.js';
import {readNativeHotelTurn} from '../agent/nativeHotelConversation.js';

const id=(n:number)=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const anchor:LocationAnchor={id:id(1),name:'Mốc SYNTHETIC',locationId:'destination:da-lat',latitude:11.94,longitude:108.44,source:'TRAVELGO_PLACE',verification:'VERIFIED',precision:'POINT'};

test('natural location extraction uses phrases, not named-city cases',()=>{
 assert.deepEqual(locationMention('Tìm khách sạn gần Hồ SYNTHETIC ở Đà Lạt'),{kind:'PLACE',text:'Hồ SYNTHETIC'});
 assert.deepEqual(locationMention('Tôi muốn đi Vũng Tàu, ở đường Thùy Vân'),{kind:'STREET',text:'Thùy Vân'});
 assert.deepEqual(locationMention('Tìm khách sạn cách Bãi SYNTHETIC không quá 1km'),{kind:'PLACE',text:'Bãi SYNTHETIC'});
 assert.equal(locationMention('Có khách sạn nào gần hơn không?'),undefined);
 assert.deepEqual(locationMention('Tìm nhà hàng gần khách sạn vừa chọn',id(9)),{kind:'SELECTED_HOTEL',text:id(9)});
 assert.deepEqual(locationMention('Tìm khách sạn gần số 12 Đường SYNTHETIC, Phường 1'),{kind:'ADDRESS',text:'12 Đường SYNTHETIC, Phường 1'});
 assert.equal(explicitRadius('cách mốc không quá 1,5km'),1500);
 assert.equal(explicitRadius('tìm gần mốc'),undefined);
});

test('strict radius never expands; adaptive chooses first occupied level',()=>{
 const hits:SpatialHit[]=[{placeId:id(2),distanceMeters:490,coordinateStatus:'VERIFIED'},{placeId:id(3),distanceMeters:1100,coordinateStatus:'PARTNER_PROVIDED'}];
 assert.deepEqual(chooseRadius(hits,500).hits.map(x=>x.placeId),[id(2)]);
 assert.equal(chooseRadius(hits,500).radiusMeters,500);
 assert.equal(chooseRadius(hits.filter(x=>x.distanceMeters>500)).radiusMeters,2000);
 assert.equal(chooseRadius([],undefined).radiusMeters,3000);
});

test('internal resolver keeps ambiguity and refuses unverified coordinates',async()=>{
 const row=(n:number,status:string,basis?:string)=>({id:id(n),name:'Hồ SYNTHETIC',city:'Đà Lạt',province:'Lâm Đồng',category:'attraction',catalog_metadata:{coordinateBasis:basis},place_latitude:11.94,place_longitude:108.44,coordinate_status:status});
 let response:any[]=[row(1,'UNKNOWN')];
 const read=async()=>response;
 assert.equal((await resolveInternalAnchor({kind:'PLACE',text:'Hồ SYNTHETIC'},'destination:da-lat',read)).status,'UNVERIFIED');
 response=[row(1,'UNKNOWN','VERIFIED')];
 assert.equal((await resolveInternalAnchor({kind:'PLACE',text:'Hồ SYNTHETIC'},'destination:da-lat',read)).status,'RESOLVED');
 response=[row(1,'UNKNOWN','VERIFIED'),row(2,'UNKNOWN','VERIFIED')];
 assert.equal((await resolveInternalAnchor({kind:'PLACE',text:'Hồ SYNTHETIC'},'destination:da-lat',read)).status,'AMBIGUOUS');
 assert.equal((await resolveInternalAnchor({kind:'STREET',text:'Đường SYNTHETIC'},'destination:da-lat',read)).status,'STREET_GEOMETRY_UNAVAILABLE');
});

test('a new approval, publication change and moved coordinate are read afresh',async()=>{
 let rows:any[]=[];
 const read=async()=>rows;
 const mention={kind:'PLACE' as const,text:'Hồ SYNTHETIC'};
 assert.equal((await resolveInternalAnchor(mention,'destination:da-lat',read)).status,'NOT_FOUND');
 rows=[{id:id(5),name:mention.text,city:'Đà Lạt',province:'Lâm Đồng',category:'attraction',catalog_metadata:{coordinateBasis:'VERIFIED'},place_latitude:11.94,place_longitude:108.44}];
 const first=await resolveInternalAnchor(mention,'destination:da-lat',read);
 assert.equal(first.status,'RESOLVED');
 rows=[{...rows[0],place_latitude:11.96}];
 const moved=await resolveInternalAnchor(mention,'destination:da-lat',read);
 assert.equal(moved.status,'RESOLVED');
 if(first.status==='RESOLVED'&&moved.status==='RESOLVED'&&first.anchor.precision==='POINT'&&moved.anchor.precision==='POINT')assert.notEqual(first.anchor.latitude,moved.anchor.latitude);
 rows=[];
 assert.equal((await resolveInternalAnchor(mention,'destination:da-lat',read)).status,'NOT_FOUND');
});

test('wrong-city anchor is excluded and selected-hotel ID must be valid',async()=>{
 const read=async()=>[{id:id(7),name:'Mốc SYNTHETIC',city:'Hà Nội',province:'Hà Nội',category:'attraction',catalog_metadata:{coordinateBasis:'VERIFIED'},place_latitude:21,place_longitude:105}];
 assert.equal((await resolveInternalAnchor({kind:'PLACE',text:'Mốc SYNTHETIC'},'destination:da-lat',read)).status,'NOT_FOUND');
 await assert.rejects(()=>resolveInternalAnchor({kind:'SELECTED_HOTEL',text:'made-up'},'destination:da-lat',read));
});

test('spatial SQL is bounded, parameterized, index-prefiltered, read-only and exact on geography',async()=>{
 const calls:{sql:string;bind:any[]}[]=[];
 const read=async(sql:string,bind:any[]=[])=>{
  calls.push({sql,bind});
  return sql.includes('ST_DWithin')?[{placeId:id(2),distanceMeters:499.9,coordinateStatus:'VERIFIED'},{placeId:id(3),distanceMeters:500.1,coordinateStatus:'PARTNER_PROVIDED'}]:[];
 };
 const hits=await spatialHotelHits(anchor,500,read,async work=>work({} as any));
 assert.deepEqual(hits.map(h=>h.placeId),[id(2)]);
 assert.match(calls[0].sql,/SET TRANSACTION READ ONLY/);
 assert.match(calls[2].sql,/a\.location && ST_MakeEnvelope/);
 assert.match(calls[2].sql,/ST_DWithin\(a\.location::geography/);
 assert.match(calls[2].sql,/ORDER BY "distanceMeters",p\.id LIMIT 61/);
 assert.equal(calls[2].bind[2],500);
 assert.ok(calls[2].bind[3]>0&&calls[2].bind[4]>0);
 assert.match(calls[2].sql,/p\.status='APPROVED'/);
 assert.match(calls[2].sql,/b\.status='ACTIVE'/);
 assert.match(calls[2].sql,/h\.approved_content_version=h\.content_version/);
 assert.match(calls[2].sql,/m\.rights<>'UNVERIFIED'/);
});

test('invalid anchor and excessive radius fail before a database read',async()=>{
 let reads=0;
 const read=async()=>{reads++;return[];};
 const transact=async(work:any)=>work({});
 await assert.rejects(()=>spatialHotelHits({...anchor,latitude:NaN},500,read,transact));
 await assert.rejects(()=>spatialHotelHits(anchor,20000,read,transact));
 assert.equal(reads,0);
});

test('native session previews street hotels, retains criteria, invalidates old destination',()=>{
 const first=readNativeHotelTurn('Tôi muốn đi Vũng Tàu, ở đường Thùy Vân');
 assert.equal(first.handled,true);
 assert.equal(first.state.query.locationId,'destination:vung-tau');
 assert.equal(first.state.query.streetName,'Thùy Vân');
 assert.ok(first.search);
 const second=readNativeHotelTurn('4 người, 3 ngày 2 đêm, ngân sách cả chuyến 6 triệu',first.state);
 assert.equal(second.state.criteria.partySize,4);
 assert.equal(second.state.criteria.nights,2);
 assert.equal(second.state.criteria.tripTotalMaxVnd,6000000);
 assert.equal(second.state.query.streetName,'Thùy Vân');
 const third=readNativeHotelTurn('Chuyển sang Đà Lạt, tìm khách sạn gần Hồ SYNTHETIC',second.state);
 assert.equal(third.state.query.locationId,'destination:da-lat');
 assert.equal(third.state.query.streetName,undefined);
 assert.equal(third.state.locationMention?.text,'Hồ SYNTHETIC');
 assert.equal(third.state.criteria.tripTotalMaxVnd,6000000);
});

test('strict radius persists across follow-ups and is cleared on destination change',()=>{
 const first=readNativeHotelTurn('Tìm khách sạn gần Hồ SYNTHETIC ở Đà Lạt, không quá 500 m');
 assert.equal(first.state.radiusMeters,500);
 assert.equal(first.state.locationMention?.text,'Hồ SYNTHETIC');
 const second=readNativeHotelTurn('2 người, 3 ngày 2 đêm',first.state);
 assert.equal(second.state.radiusMeters,500);
 const changed=readNativeHotelTurn('Chuyển sang Huế, tìm khách sạn gần Mốc MỚI',second.state);
 assert.equal(changed.state.radiusMeters,undefined);
 assert.equal(changed.state.locationMention?.text,'Mốc MỚI');
});
