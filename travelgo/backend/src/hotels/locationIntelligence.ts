import {Transaction} from 'sequelize';
import {sequelize} from '../config/database.js';
import {query} from './postgresStore.js';
import {hotelError,addressFold,uuid} from './validation.js';
import {geoFold,resolveLocation,destinationAddressIds,matchesLocation,geographicKeys} from '../geography/vietnam.js';
import {stageSyntheticCatalogEnabled} from '../services/catalogPolicy.js';

export type LocationMention={kind:'STREET'|'ADDRESS'|'PLACE'|'SELECTED_HOTEL';text:string};
export type PointAnchor={id:string;name:string;locationId:string;latitude:number;longitude:number;source:'TRAVELGO_HOTEL_ADDRESS'|'TRAVELGO_PLACE';verification:'VERIFIED';precision:'POINT';geometryType?:'POINT'};
export type ShapeAnchor={id:string;name:string;locationId:string;source:'TRAVELGO_VERIFIED'|'OSM_LICENSED_EXTRACT';verification:'VERIFIED';precision:'GEOMETRY';geometryType:'POINT'|'LINESTRING'|'MULTILINESTRING'|'POLYGON'|'MULTIPOLYGON';sourceVersion:string;licenseId:string;attribution:string};
export type LocationAnchor=PointAnchor|ShapeAnchor;
export type LocationResolution={status:'RESOLVED';anchor:LocationAnchor}|{status:'AMBIGUOUS'|'UNVERIFIED'|'NOT_FOUND'|'STREET_GEOMETRY_UNAVAILABLE';candidates?:string[]};
export type SpatialHit={placeId:string;distanceMeters:number;coordinateStatus:'VERIFIED'|'PARTNER_PROVIDED';relation?:'INSIDE'|'NEAR';boundaryDistanceMeters?:number};
export type SpatialSearch={hits:SpatialHit[];radiusMeters:number;distanceBasis:'POSTGIS_AERIAL_METERS'};
export type ExternalAnchorProvider={resolve:(mention:LocationMention,locationId:string,consent:boolean)=>Promise<LocationResolution>};
/** The default adapter cannot spend quota, send a query outside, or upgrade unverified data. */
export const disabledExternalAnchorProvider:ExternalAnchorProvider={async resolve(){return{status:'NOT_FOUND'};}};
type Read=(sql:string,bind?:any[],transaction?:Transaction)=>Promise<any[]>;
type ReadOnlyTransaction=<T>(work:(transaction:Transaction)=>Promise<T>)=>Promise<T>;
const geoAnchorsEnabled=()=>process.env.GEOGRAPHIC_ANCHORS_ENABLED==='true';
const geometryTypes:Record<string,ShapeAnchor['geometryType']>={'ST_Point':'POINT','ST_LineString':'LINESTRING','ST_MultiLineString':'MULTILINESTRING','ST_Polygon':'POLYGON','ST_MultiPolygon':'MULTIPOLYGON'};

/** Candidate table is read only when explicitly enabled after a reviewed migration/data load. */
export async function resolveStoredGeographicAnchor(mention:LocationMention,locationId:string,read:Read=query):Promise<LocationResolution>{
 if(!geoAnchorsEnabled())return{status:'NOT_FOUND'};
 const scope=resolveLocation(locationId);if(!scope||scope.kind==='all')hotelError('LOCATION_SCOPE_REQUIRED','Cần khu vực đã xác minh.');
 const name=addressFold(mention.text);if(!name||name.length>120)hotelError('LOCATION_ANCHOR_INVALID','Tên địa điểm không hợp lệ.');
 const rows=await read(`SELECT id,name,source_system,source_version,license_id,attribution,ST_GeometryType(geometry) AS geometry_type,ST_SRID(geometry) AS srid,ST_IsValid(geometry) AS valid
   FROM geographic_anchors WHERE verification_status='VERIFIED' AND province_code=$2
   AND ($3::text IS NULL OR tourism_destination_id=$3)
   AND ($4='STREET' AND kind='STREET' OR $4='ADDRESS' AND kind='ADDRESS' OR $4='PLACE' AND kind NOT IN ('STREET','ADDRESS'))
   AND (normalized_name=$1 OR $1=ANY(aliases) OR $4='STREET' AND regexp_replace(normalized_name,'^(duong|d|street) +','')=$1)
   ORDER BY id LIMIT 21`,[name,scope.provinceCode??scope.id,scope.kind==='destination'?scope.id:null,mention.kind]);
 if(rows.length>1)return{status:'AMBIGUOUS',candidates:rows.slice(0,5).map(r=>r.name)};
 if(!rows.length)return{status:'NOT_FOUND'};
 const r=rows[0],geometryType=geometryTypes[r.geometry_type];
 if(!geometryType||Number(r.srid)!==4326||r.valid!==true||!['TRAVELGO_VERIFIED','OSM_LICENSED_EXTRACT'].includes(r.source_system)||!r.source_version||!r.license_id||!r.attribution)return{status:'UNVERIFIED'};
 return{status:'RESOLVED',anchor:{id:uuid(r.id),name:r.name,locationId,source:r.source_system,verification:'VERIFIED',precision:'GEOMETRY',geometryType,sourceVersion:r.source_version,licenseId:r.license_id,attribution:r.attribution}};
}

/** Extract only an explicit location phrase. Names are data, never a coordinate source. */
export function locationMention(message:string,selectedHotelId?:string):LocationMention|undefined{
 const folded=geoFold(message);
 if(asksCloser(message))return;
 if(/\bgan (?:khach san|ks) (?:vua chon|da chon)\b/.test(folded)&&selectedHotelId)return{kind:'SELECTED_HOTEL',text:selectedHotelId};
 const street=/(?:^|[,; ]+)(?:ở|tại|gần|trên|quanh|o|tai|gan|tren)\s+(?:đường|duong)\s+([\p{L}\p{M}\d ./-]{2,100}?)(?=\s+(?:ở|tại|dưới|với|giá|có|không|o|tai|duoi|voi|gia|co|khong)(?:\s|$)|[,;.!?]|$)/iu.exec(message);
 if(street)return{kind:'STREET',text:street[1].trim()};
 const address=/(?:^|[,; ]+)(?:ở|tại|gần|o|tai|gan)\s+(?:số|so)\s+([\p{L}\p{M}\d ,./-]{3,120}?)(?=[;.!?]|$)/iu.exec(message);
 if(address)return{kind:'ADDRESS',text:address[1].trim()};
 const place=/(?:^|[,; ]+)(?:gần|quanh|cạnh|cách|gan|canh|cach)\s+([\p{L}\p{M}\d ./-]{2,100}?)(?=\s+(?:ở|tại|dưới|với|giá|có|không|o|tai|duoi|voi|gia|co|khong)(?:\s|$|[,;.!?])|[,;.!?]|$)/iu.exec(message);
 if(place)return{kind:'PLACE',text:place[1].trim()};
}
export function explicitRadius(message:string):number|undefined{
 const found=/(?:không quá|tối đa|trong vòng|bán kính|cách|khong qua|toi da|trong vong|ban kinh|cach)\s*(\d+(?:[.,]\d+)?)\s*(km|m)\b/iu.exec(message);
 if(!found)return;
 const meters=Number(found[1].replace(',','.'))*(found[2].toLowerCase()==='km'?1000:1);
 if(!Number.isFinite(meters)||meters<50||meters>10000)hotelError('LOCATION_RADIUS_INVALID','Bán kính cần từ 50 m đến 10 km.');
 return Math.round(meters);
}
export function asksCloser(message:string){return /\b(?:gan hon|sat hon|gan nhat)\b/.test(geoFold(message));}

/** Strictly internal, approved and verified point resolution. No provider call or guessed street centroid. */
export async function resolveInternalAnchor(mention:LocationMention,locationId:string,read:Read=query):Promise<LocationResolution>{
 const destination=resolveLocation(locationId);
 if(!destination||destination.kind==='all')hotelError('LOCATION_SCOPE_REQUIRED','Cần chọn khu vực để phân giải địa điểm.');
 if(mention.kind==='STREET'){
  const stored=await resolveStoredGeographicAnchor(mention,locationId,read);
  return stored.status==='NOT_FOUND'?{status:'STREET_GEOMETRY_UNAVAILABLE'}:stored;
 }
 const selected=mention.kind==='SELECTED_HOTEL'?uuid(mention.text):null;
 const name=mention.kind==='SELECTED_HOTEL'?null:addressFold(mention.text);
 if(name&&(!name.trim()||name.length>120))hotelError('LOCATION_ANCHOR_INVALID','Tên địa điểm không hợp lệ.');
 const keys=geographicKeys(destination);
 const scopedNames=[...new Set([...keys.city,...keys.province])];
 const addressIds=destination.kind==='destination'?destinationAddressIds(destination):[];
 const rows=await read(`SELECT p.id,p.name,p.city,p.province,p.category,p.catalog_metadata,
   a.full_address,a.latitude AS hotel_latitude,a.longitude AS hotel_longitude,a.coordinate_status,
   p.latitude AS place_latitude,p.longitude AS place_longitude
   FROM places p LEFT JOIN businesses b ON b.id=p.business_id
   LEFT JOIN hotel_profiles h ON h.place_id=p.id
   LEFT JOIN hotel_addresses a ON a.place_id=p.id
   WHERE p.status='APPROVED' AND (p.business_id IS NULL OR b.status='ACTIVE')
   AND (h.place_id IS NULL OR h.approved_content_version=h.content_version)
   AND (a.province_code=$3 OR a.tourism_destination_id=ANY($4::text[]) OR
        hotel_normalize_vi(p.city)=ANY($5::text[]) OR hotel_normalize_vi(p.province)=ANY($5::text[]))
   AND ($1::uuid IS NOT NULL AND p.id=$1::uuid OR $2::text IS NOT NULL AND
       (hotel_normalize_vi(p.name)=$2 OR hotel_normalize_vi(p.address)=$2 OR a.normalized_address=$2))
   ${stageSyntheticCatalogEnabled()?'':"AND COALESCE(p.catalog_metadata->>'testOnly','false')<>'true' AND COALESCE(p.catalog_metadata->>'source','')<>'DEMO' AND NOT(COALESCE(p.slug,'')||' '||p.name ~* '(^demo-|\\mDEMO\\M)')"}
   ORDER BY p.id LIMIT 21`,[selected,name,destination.provinceCode??destination.id,addressIds,scopedNames]);
 const scoped=rows.filter(r=>matchesLocation({city:r.city,province:r.province},locationId));
 if(scoped.length>1)return{status:'AMBIGUOUS',candidates:scoped.slice(0,5).map(r=>r.name)};
 const candidates=scoped.map(r=>{
  const hotel=r.category==='hotel'&&r.coordinate_status==='VERIFIED'&&Number.isFinite(Number(r.hotel_latitude))&&Number.isFinite(Number(r.hotel_longitude));
  const place=r.category!=='hotel'&&r.catalog_metadata?.coordinateBasis==='VERIFIED'&&Number.isFinite(Number(r.place_latitude))&&Number.isFinite(Number(r.place_longitude));
  if(!hotel&&!place)return;
  const latitude=Number(hotel?r.hotel_latitude:r.place_latitude),longitude=Number(hotel?r.hotel_longitude:r.place_longitude);
  if(Math.abs(latitude)>90||Math.abs(longitude)>180)return;
  return{id:r.id,name:r.name,locationId,latitude,longitude,source:hotel?'TRAVELGO_HOTEL_ADDRESS':'TRAVELGO_PLACE',verification:'VERIFIED',precision:'POINT'} as PointAnchor;
 }).filter((x):x is PointAnchor=>!!x);
 if(candidates.length>1)return{status:'AMBIGUOUS',candidates:candidates.slice(0,5).map(x=>x.name)};
 if(candidates.length===1)return{status:'RESOLVED',anchor:candidates[0]};
 if(scoped.length)return{status:'UNVERIFIED'};
 return resolveStoredGeographicAnchor(mention,locationId,read);
}

/** BBox uses the existing geometry GiST; exact geography check keeps metres correct. */
export async function spatialHotelPage(anchor:LocationAnchor,maxRadiusMeters:number,offset=0,read:Read=query,transact:ReadOnlyTransaction=work=>sequelize.transaction({isolationLevel:Transaction.ISOLATION_LEVELS.REPEATABLE_READ,readOnly:true},work)):Promise<{hits:SpatialHit[];hasMore:boolean}>{
 if(!Number.isSafeInteger(offset)||offset<0||offset>180||offset%60!==0)hotelError('LOCATION_PAGE_INVALID','Trang tìm kiếm vị trí không hợp lệ.');
 if(anchor.verification!=='VERIFIED'||anchor.precision==='POINT'&&(!Number.isFinite(anchor.latitude)||!Number.isFinite(anchor.longitude)||Math.abs(anchor.latitude)>90||Math.abs(anchor.longitude)>180))hotelError('LOCATION_ANCHOR_UNVERIFIED','Vị trí mốc chưa được xác minh.');
 if(anchor.precision==='GEOMETRY'&&(!geoAnchorsEnabled()||!['POINT','LINESTRING','MULTILINESTRING','POLYGON','MULTIPOLYGON'].includes(anchor.geometryType)))hotelError('LOCATION_GEOMETRY_DISABLED','Hình học địa lý chưa được bật và xác minh.');
 if(!Number.isSafeInteger(maxRadiusMeters)||maxRadiusMeters<50||maxRadiusMeters>10000)hotelError('LOCATION_RADIUS_INVALID','Bán kính không hợp lệ.');
 const location=resolveLocation(anchor.locationId);if(!location||location.kind==='all')hotelError('LOCATION_SCOPE_REQUIRED','Cần khu vực đã xác minh.');
 const point=anchor.precision==='POINT';
 const latDelta=point?maxRadiusMeters/110000:0,lonDelta=point?maxRadiusMeters/(111000*Math.max(0.1,Math.cos(anchor.latitude*Math.PI/180))):maxRadiusMeters/50000;
 return transact(async t=>{
  await read('SET TRANSACTION READ ONLY',[],t);await read("SET LOCAL statement_timeout='5000ms'",[],t);
  if(!point){const storedType=Object.entries(geometryTypes).find(([,type])=>type===anchor.geometryType)?.[0];const version=await read("SELECT id FROM geographic_anchors WHERE id=$1 AND source_version=$2 AND verification_status='VERIFIED' AND province_code=$3 AND ($4::text IS NULL OR tourism_destination_id=$4) AND ST_GeometryType(geometry)=$5",[anchor.id,anchor.sourceVersion,location.provinceCode??location.id,location.kind==='destination'?location.id:null,storedType],t);if(version.length!==1)hotelError('LOCATION_SOURCE_CHANGED','Hình học địa lý đã đổi hoặc không còn được duyệt.',409);}
  const scope=location.kind==='province'?'a.province_code=$6':'a.tourism_destination_id=ANY($6::text[])';
  const center=point?'ST_SetSRID(ST_MakePoint($1,$2),4326)::geography':'g.geometry::geography';
  const polygon=!point&&['POLYGON','MULTIPOLYGON'].includes(anchor.geometryType);
  const rows=await read(`SELECT p.id AS "placeId",a.coordinate_status AS "coordinateStatus",ST_Distance(a.location::geography,${center}) AS "distanceMeters"
   ${polygon?",CASE WHEN ST_Covers(g.geometry,a.location) THEN 'INSIDE' ELSE 'NEAR' END AS relation,ST_Distance(a.location::geography,ST_Boundary(g.geometry)::geography) AS \"boundaryDistanceMeters\"":''}
   FROM hotel_addresses a JOIN hotel_profiles h ON h.place_id=a.place_id
   JOIN places p ON p.id=a.place_id JOIN businesses b ON b.id=h.business_id
   ${point?'':"JOIN geographic_anchors g ON g.id=$7 AND g.source_version=$8 AND g.verification_status='VERIFIED'"}
   WHERE ${scope} AND p.category='hotel' AND p.status='APPROVED' AND b.status='ACTIVE'
   AND h.approved_content_version=h.content_version AND a.coordinate_status IN ('VERIFIED','PARTNER_PROVIDED')
   AND a.location IS NOT NULL AND ${point?'a.location && ST_MakeEnvelope($1-$4,$2-$5,$1+$4,$2+$5,4326)':'a.location && ST_Expand(g.geometry,$4::float8)'}
   AND ST_DWithin(a.location::geography,${center},$3)
   ${stageSyntheticCatalogEnabled()?'':"AND COALESCE(p.catalog_metadata->>'testOnly','false')<>'true' AND COALESCE(p.catalog_metadata->>'source','')<>'DEMO' AND NOT(COALESCE(p.slug,'')||' '||p.name ~* '(^demo-|\\mDEMO\\M)')"}
   AND EXISTS(SELECT 1 FROM hotel_media m WHERE m.place_id=p.id AND m.room_type_id IS NULL AND m.status='APPROVED' AND m.rights<>'UNVERIFIED')
   ORDER BY "distanceMeters",p.id LIMIT 61 OFFSET $9`,[point?anchor.longitude:null,point?anchor.latitude:null,maxRadiusMeters,lonDelta,latDelta,location.kind==='province'?location.id:destinationAddressIds(location),point?null:anchor.id,point?null:anchor.sourceVersion,offset],t);
  return{hits:rows.slice(0,60).filter(r=>['VERIFIED','PARTNER_PROVIDED'].includes(r.coordinateStatus)).map(r=>({placeId:uuid(r.placeId),distanceMeters:Number(r.distanceMeters),coordinateStatus:r.coordinateStatus as SpatialHit['coordinateStatus'],...(polygon?{relation:r.relation,boundaryDistanceMeters:Number(r.boundaryDistanceMeters)}:{})})).filter(r=>Number.isFinite(r.distanceMeters)&&r.distanceMeters>=0&&r.distanceMeters<=maxRadiusMeters),hasMore:rows.length>60};
 });
}
/** Compatibility reader for single-page callers: a truncated set is never presented as complete. */
export async function spatialHotelHits(anchor:LocationAnchor,maxRadiusMeters:number,read:Read=query,transact?:ReadOnlyTransaction):Promise<SpatialHit[]>{
 const page=await spatialHotelPage(anchor,maxRadiusMeters,0,read,transact);
 if(page.hasMore)hotelError('LOCATION_SCOPE_LIMIT','Có quá nhiều khách sạn trong vùng; hãy thu hẹp bán kính.',422);
 return page.hits;
}
export function chooseRadius(hits:SpatialHit[],requested?:number):SpatialSearch{
 const radiusMeters=requested??[500,1000,2000,3000].find(r=>hits.some(h=>h.distanceMeters<=r))??3000;
 return{hits:hits.filter(h=>h.distanceMeters<=radiusMeters),radiusMeters,distanceBasis:'POSTGIS_AERIAL_METERS'};
}
