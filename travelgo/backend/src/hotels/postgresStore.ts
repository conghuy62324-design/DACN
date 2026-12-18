import { QueryTypes, Transaction } from 'sequelize';
import { sequelize } from '../config/database.js';
import { HotelReadStore, HotelReadSnapshot } from '../services/hotelReadService.js';
import { hotelError } from './validation.js';
import { isDemoListing } from '../services/catalogPolicy.js';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { assertSmokeHotelPrivileges, assertSmokeLedger, assertSmokeRow, SMOKE_IDENTITY, smokeManifest } from '../config/deploymentIdentity.js';
import { assertLocalDemoLedger, assertLocalDemoRow, LOCAL_DEMO_IDENTITY, localDemoManifest } from '../config/localDemoIdentity.js';
import { assertGpuStageLedger, assertGpuStageRow, GPU_STAGE_IDENTITY, gpuStageManifest } from '../config/gpuStageIdentity.js';
import { assertMutableVpsLedger, assertMutableVpsRow, MUTABLE_VPS_IDENTITY, mutableVpsManifest } from '../config/mutableVpsIdentity.js';
import { assertLocalGeminiLedger, assertLocalGeminiRow, LOCAL_GEMINI_IDENTITY, localGeminiManifest } from '../config/localGeminiIdentity.js';
import { aiCatalogQuery, aiCatalogTransaction, inAiCatalogReadScope } from '../config/aiCatalogDatabase.js';
export const query = async (sql: string, bind: any[] = [], transaction?: Transaction): Promise<any[]> =>
    inAiCatalogReadScope() ? aiCatalogQuery(sql, bind, transaction) : sequelize.query(sql, { bind, transaction, type: QueryTypes.SELECT });
export const camel = (r: any): Record<string, any> => Object.fromEntries(Object.entries(r).map(([k, v]) => [k.replace(/_([a-z])/g, (_, c) => c.toUpperCase()), v]));
const numeric = (r: any, fields: string[]) => { const v = camel(r); for (const f of fields)
    if (v[f] !== null && v[f] !== undefined)
        v[f] = Number(v[f]); return v; };
export async function assertHotelDatabase(client: any) {
    const r = (await client.query("SELECT current_database() db,current_user role,r.rolsuper,r.rolcreatedb,r.rolcreaterole,r.rolbypassrls,shobj_description(d.oid,'pg_database') sentinel FROM pg_database d JOIN pg_roles r ON r.rolname=current_user WHERE d.datname=current_database()")).rows[0];
    if (
        process.env.NODE_ENV === 'development' &&
        process.env.HOTEL_LOCAL_DEV_APPROVED === 'true' &&
        ['localhost', '127.0.0.1', '::1'].includes(String(process.env.DB_HOST || '').toLowerCase()) &&
        r.db === process.env.DB_NAME &&
        /(^|[_-])dev([_-]|$)/i.test(r.db)
    ) {
        return;
    }
    const smoke=smokeManifest(process.env);
    const demo=localDemoManifest(process.env);
    const gpuStage=gpuStageManifest(process.env);
    const mutable=mutableVpsManifest(process.env);
    const localGemini=localGeminiManifest(process.env);
    if(localGemini){
        const [access]=(await client.query("SELECT r.rolinherit,has_database_privilege(current_user,current_database(),'CREATE') database_create,has_schema_privilege(current_user,'public','CREATE') public_create,pg_has_role(current_user,'local_gemini_migrator','MEMBER') migrator_member,pg_has_role(current_user,'local_gemini_auth','MEMBER') auth_member,pg_has_role(current_user,'local_gemini_team','MEMBER') team_member,pg_has_role(current_user,'local_gemini_ai_readonly','MEMBER') ai_member,pg_has_role(current_user,'local_gemini_agent_state','MEMBER') agent_member,current_setting('default_transaction_read_only') readonly,has_table_privilege('public.bookings','INSERT,UPDATE') booking_write,has_schema_privilege(current_user,'agent_reliability','USAGE') agent_schema_usage,pg_has_role(current_user,'hotel_lock_owner','MEMBER') lock_member FROM pg_roles r WHERE r.rolname=current_user")).rows;
        assertLocalGeminiRow({...r,...access},LOCAL_GEMINI_IDENTITY.appRole);
        if(access?.rolinherit!==false||access.migrator_member!==false||access.ai_member!==false||access.agent_member!==false||access.auth_member!==true||access.team_member!==true||access.readonly!=='off'||access.booking_write!==true||access.agent_schema_usage!==false||access.lock_member!==false)
            throw Error('HOTEL_LOCAL_GEMINI_PRIVILEGES_REJECTED');
    }
    if(mutable){
        const [access]=(await client.query("SELECT r.rolinherit,has_database_privilege(current_user,current_database(),'CREATE') database_create,has_schema_privilege(current_user,'public','CREATE') public_create,pg_has_role(current_user,'vps_demo_migrator','MEMBER') migrator_member,pg_has_role(current_user,'vps_demo_auth','MEMBER') auth_member,pg_has_role(current_user,'vps_demo_team','MEMBER') team_member,current_setting('default_transaction_read_only') readonly,has_table_privilege('public.bookings','INSERT,UPDATE') booking_write,has_schema_privilege(current_user,'agent_reliability','USAGE') agent_schema_usage,pg_has_role(current_user,'hotel_lock_owner','MEMBER') lock_member FROM pg_roles r WHERE r.rolname=current_user")).rows;
        assertMutableVpsRow({...r,...access},MUTABLE_VPS_IDENTITY.appRole);
        if(access?.rolinherit!==false||access.migrator_member!==false||access.auth_member!==true||access.team_member!==true||access.readonly!=='off'||access.booking_write!==true||access.agent_schema_usage!==false||access.lock_member!==false)
            throw Error('HOTEL_MUTABLE_PRIVILEGES_REJECTED');
    }
    if(smoke)assertSmokeRow(r,SMOKE_IDENTITY.hotelRole);
    if(demo)assertLocalDemoRow(r,LOCAL_DEMO_IDENTITY.appRole);
    if(gpuStage){
        const [membership]=(await client.query("SELECT pg_has_role(current_user,'stage_2144_migrator','MEMBER') migrator_member,pg_has_role(current_user,'stage_2144_review_worker','MEMBER') worker_member,pg_has_role(current_user,'stage_2144_agent_state','MEMBER') agent_member,has_database_privilege(current_user,current_database(),'CREATE') database_create,has_schema_privilege(current_user,'public','CREATE') public_create,has_schema_privilege(current_user,'hotel_lock','USAGE') hotel_lock_usage")).rows;
        assertGpuStageRow({...r,...membership},GPU_STAGE_IDENTITY.appRole);
    }
    // Explicit A1/A2 isolated acceptance profile. Never grants writes to the public runtime.
    const acceptanceUntil=Date.parse(process.env.AI_HOTEL_ACCEPTANCE_UNTIL||'');
    const scopedAcceptance=r.db==='hugotravel_web_integration_test_20261125' && r.role==='ai_hotel_a1a2_acceptance' &&
        process.env.AI_HOTEL_ACCEPTANCE_PROFILE==='21.40-A1/A2' && acceptanceUntil>Date.now() && acceptanceUntil-Date.now()<=7200000;
    const reviewUntil=Date.parse(process.env.REVIEW_B_WRITE_UNTIL||'');
    const scopedReview=r.db==='hugotravel_web_integration_test_20261125'&&r.role==='review_b_acceptance'&&process.env.REVIEW_B_PROFILE==='21.40-B'&&reviewUntil>Date.now()&&reviewUntil-Date.now()<=7200000;
    const businessUntil=Date.parse(process.env.HOTEL_2141B_BUSINESS_UNTIL||'');
    const scopedBusiness=r.db==='hugotravel_web_integration_test_20261125'&&r.role==='hotel_2141b_business'&&
        process.env.DB_HOST==='127.0.0.1'&&process.env.DB_PORT==='15457'&&
        process.env.HOTEL_2141B_BUSINESS_PROFILE==='21.41-B'&&businessUntil>Date.now()&&businessUntil-Date.now()<=7200000;
    const lockUntil=Date.parse(process.env.HOTEL_2141C_LOCK_UNTIL||'');
    const scopedLock=r.db==='hugotravel_web_integration_test_20261125'&&r.role==='hotel_2141c_business'&&
        process.env.DB_HOST==='127.0.0.1'&&process.env.DB_PORT==='15457'&&
        process.env.HOTEL_REFERENCE_LOCKS==='capability'&&process.env.WEB_ACCOUNT_SECURITY_ENABLED==='true'&&
        lockUntil>Date.now()&&lockUntil-Date.now()<=7200000;
    const productionRead=process.env.NODE_ENV==='production'&&process.env.HOTEL_PRODUCTION_READ_APPROVED==='true'&&
        process.env.HOTEL_PRODUCTION_READ_DATABASE===r.db&&r.role==='hotel_runtime'&&r.sentinel==='hugotravel-production-v1'&&
        process.env.HOTEL_STAY_BOOKING_ENABLED!=='true'&&process.env.ALLOW_TEST_DB_WRITES!=='true'&&process.env.CATALOG_DEMO_ENABLED!=='true';
    const stageRead=!!gpuStage&&process.env.HOTEL_STAGE_READ_ENABLED==='true'&&
        process.env.HOTEL_PRODUCTION_READ_APPROVED!=='true'&&process.env.HOTEL_STAY_BOOKING_ENABLED!=='true';
    const isolated=process.env.NODE_ENV==='test'&&/(^|_)test(_|$)/.test(r.db)&&
        (r.role==='hotel_runtime'||scopedAcceptance||scopedReview||scopedBusiness||scopedLock)&&r.sentinel==='hugotravel-isolated-test-database-v1';
    if((!productionRead&&!isolated&&!smoke&&!demo&&!stageRead&&!mutable&&!localGemini)||r.db!==process.env.DB_NAME||r.rolsuper||r.rolcreatedb||r.rolcreaterole||r.rolbypassrls)
        throw Error('HOTEL_ISOLATED_RUNTIME_REQUIRED');
    if(smoke){
        const [access]=(await client.query("SELECT current_setting('default_transaction_read_only') readonly,EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname IN ('public','agent_reliability','hotel_lock') AND c.relkind IN ('r','p') AND (has_table_privilege(c.oid,'INSERT,UPDATE,DELETE,TRUNCATE') OR has_any_column_privilege(c.oid,'UPDATE'))) writable")).rows;
        assertSmokeHotelPrivileges(access);
    }
    if(demo){
        const [access]=(await client.query("SELECT current_setting('default_transaction_read_only') readonly,has_table_privilege('public.bookings','INSERT,UPDATE') booking_write,has_schema_privilege(current_user,'agent_reliability','USAGE') agent_schema_usage,pg_has_role(current_user,'hotel_lock_owner','MEMBER') lock_member")).rows;
        if(access?.readonly!=='off'||access.booking_write!==true||access.agent_schema_usage!==false||access.lock_member!==false)throw Error('HOTEL_LOCAL_DEMO_PRIVILEGES_REJECTED');
    }
    if(productionRead){
        const [access]=(await client.query("SELECT current_setting('default_transaction_read_only') readonly,EXISTS (SELECT 1 FROM pg_tables WHERE schemaname='public' AND has_table_privilege(format('%I.%I',schemaname,tablename),'INSERT,UPDATE,DELETE,TRUNCATE')) writable")).rows;
        if(access?.readonly!=='on'||access.writable!==false)throw Error('HOTEL_PRODUCTION_READ_ONLY_REQUIRED');
    }
    if(stageRead){
        const [access]=(await client.query("SELECT current_setting('default_transaction_read_only') readonly,EXISTS (SELECT 1 FROM pg_tables WHERE schemaname='public' AND has_table_privilege(format('%I.%I',schemaname,tablename),'INSERT,UPDATE,DELETE,TRUNCATE')) writable,has_schema_privilege(current_user,'agent_reliability','USAGE') agent_schema_usage")).rows;
        if(access?.readonly!=='on'||access.writable!==false||access.agent_schema_usage!==false)throw Error('HOTEL_GPU_STAGE_READ_ONLY_REQUIRED');
    }
    const counts = (await client.query("SELECT (SELECT count(*) FROM pg_tables WHERE schemaname='public')::int tables,(SELECT count(*) FROM schema_migrations)::int migrations")).rows[0];
    const reviewSchema=process.env.WEB_FOUNDATION_ENABLED==='true'&&counts.tables===61&&
        (counts.migrations===20||counts.migrations===21||counts.migrations===22);
    const mutableSchema=!!mutable&&process.env.WEB_FOUNDATION_ENABLED==='true'&&counts.tables===69&&counts.migrations===25;
    const localGeminiSchema=!!localGemini&&process.env.WEB_FOUNDATION_ENABLED==='true'&&counts.tables===69&&counts.migrations===25;
    if(mutable&&!mutableSchema)throw Error('HOTEL_MUTABLE_SCHEMA_REQUIRED');
    if(localGemini&&!localGeminiSchema)throw Error('HOTEL_LOCAL_GEMINI_SCHEMA_REQUIRED');
    if(smoke&&(counts.tables!==61||counts.migrations!==22))throw Error('HOTEL_SMOKE_SCHEMA_REQUIRED');
    if(demo&&(counts.tables!==61||counts.migrations!==22))throw Error('HOTEL_LOCAL_DEMO_SCHEMA_REQUIRED');
    if(stageRead&&(counts.tables!==61||counts.migrations!==22))throw Error('HOTEL_GPU_STAGE_SCHEMA_REQUIRED');
    if(scopedLock&&counts.migrations!==22)throw Error('HOTEL_LOCK_MIGRATION_REQUIRED');
    if(productionRead&&!reviewSchema)throw Error('HOTEL_PRODUCTION_SCHEMA_REQUIRED');
    const webSchema = process.env.WEB_FOUNDATION_ENABLED === 'true' && counts.tables === 59 && counts.migrations === 19||reviewSchema||mutableSchema||localGeminiSchema;
    if (!webSchema && (counts.tables !== 52 || counts.migrations !== 18))
        throw Error('HOTEL_SCHEMA_52_18_REQUIRED');
    if (webSchema) {
        if (counts.migrations===22) {
            const name='20261128_22_hotelstay_lock_pilot.sql';
            const entry=(await client.query('SELECT checksum FROM schema_migrations WHERE filename=$1',[name])).rows[0];
            const digest=createHash('sha256').update(readFileSync(path.resolve(__dirname,'../../../database/migrations',name))).digest('hex');
            if(entry?.checksum!==digest)throw Error('HOTEL_LOCK_SOURCE_DIGEST_MISMATCH');
        }
        if (counts.migrations>=21) {
            const name='20261127_21_agent_reliability_coordination.sql';
            const entry=(await client.query('SELECT checksum FROM schema_migrations WHERE filename=$1',[name])).rows[0];
            const digest=createHash('sha256').update(readFileSync(path.resolve(__dirname,'../../../database/migrations',name))).digest('hex');
            if(entry?.checksum!==digest)throw Error('AGENT_COORDINATION_SOURCE_DIGEST_MISMATCH');
        }
        if(reviewSchema){const name='20261126_20_review_processing_foundation.sql',entry=(await client.query('SELECT checksum FROM schema_migrations WHERE filename=$1',[name])).rows[0];if(entry?.checksum!==createHash('sha256').update(readFileSync(path.resolve(__dirname,'../../../database/migrations/',name))).digest('hex'))throw Error('REVIEW_SCHEMA_SOURCE_DIGEST_MISMATCH');}
        const webMigration = '20261125_19_web_foundation.sql';
        const webTracked = (await client.query('SELECT checksum FROM schema_migrations WHERE filename=$1', [webMigration])).rows[0];
        if (webTracked?.checksum !== createHash('sha256').update(readFileSync(path.resolve(__dirname, '../../../database/migrations/', webMigration))).digest('hex'))
            throw Error('WEB_SCHEMA_SOURCE_DIGEST_MISMATCH');
    }
    const tracked = (await client.query('SELECT checksum FROM schema_migrations WHERE filename=$1', ['20261118_18_hotel_domain_foundation.sql'])).rows[0];
    if (tracked?.checksum !== createHash('sha256').update(readFileSync(path.resolve(__dirname, '../../../database/migrations/20261118_18_hotel_domain_foundation.sql'))).digest('hex'))
        throw Error('HOTEL_SCHEMA_SOURCE_DIGEST_MISMATCH');
    if(smoke)await assertSmokeLedger((sql)=>client.query(sql),path.resolve(__dirname,'../../../database/migrations'));
    if(demo)await assertLocalDemoLedger((sql)=>client.query(sql),path.resolve(__dirname,'../../../database/migrations'));
    if(stageRead)await assertGpuStageLedger((sql)=>client.query(sql),path.resolve(__dirname,'../../../database/migrations'));
    if(mutable)await assertMutableVpsLedger((sql)=>client.query(sql),path.resolve(__dirname,'../../../database/migrations'));
    if(localGemini)await assertLocalGeminiLedger((sql)=>client.query(sql),path.resolve(__dirname,'../../../database/migrations'));
}
export async function hotelSnapshots(placeIds: string[], t: Transaction, stay?: import('./contracts.js').StayRequest): Promise<HotelReadSnapshot[]> {
    if (!placeIds.length) return [];
    if (placeIds.length > 60) hotelError('HOTEL_SEARCH_SCOPE_LIMIT', 'Hãy chọn địa điểm hoặc thu hẹp tìm kiếm.', 422);
    const rows = await query('SELECT p.*,h.business_id,h.content_version,h.approved_content_version,h.commercial_version,h.check_in_time,h.check_out_time,h.services,h.policies,h.star_rating,h.star_verified_at,h.published_snapshot,b.status business_status,transaction_timestamp() as_of FROM hotel_profiles h JOIN places p ON p.id=h.place_id JOIN businesses b ON b.id=h.business_id WHERE p.id=ANY($1::uuid[])', [placeIds], t);
    const data: Record<string, any[]> = {};
    const localDev = process.env.NODE_ENV === 'development' && process.env.HOTEL_LOCAL_DEV_APPROVED === 'true';
    for (const [table, extra] of [['hotel_addresses',''],['hotel_room_types',''],['hotel_rate_plans',',valid_from::text,valid_until::text'],['hotel_rate_calendar',',stay_date::text'],['hotel_room_inventory',',stay_date::text'],['hotel_promotions',',stay_from::text,stay_until::text'],['hotel_media','']]) {
        const isCalendar = ['hotel_rate_calendar','hotel_room_inventory'].includes(table);
        if (localDev && !stay && placeIds.length > 1 && isCalendar) {
            data[table] = [];
            continue;
        }
        const dated = stay && isCalendar;
        const rowLimit = localDev ? 20001 : 6001;
        data[table] = await query(`SELECT * ${extra} FROM ${table} WHERE place_id=ANY($1::uuid[])${dated ? ' AND stay_date >= $2::date AND stay_date < $3::date' : ''} LIMIT ${rowLimit}`, dated ? [placeIds,stay!.checkIn,stay!.checkOut] : [placeIds], t);
        if (data[table].length > (rowLimit - 1)) hotelError('HOTEL_SEARCH_COMPLEXITY_LIMIT', 'Dữ liệu vượt giới hạn tìm kiếm; hãy thu hẹp địa điểm.', 422);
    }
    return rows.map(row => {
    const placeId = row.id;
    const p = camel(row);
    const load = (table: string) => data[table].filter(r => r.place_id === placeId);
    const addresses = load('hotel_addresses'), rooms = load('hotel_room_types'), rates = load('hotel_rate_plans'), nightly = load('hotel_rate_calendar'), inventory = load('hotel_room_inventory'), promotions = load('hotel_promotions'), media = load('hotel_media');
    const roomKeys = ['id', 'placeId', 'name', 'description', 'areaM2', 'bedrooms', 'bathrooms', 'beds', 'extraBedAvailable', 'maxOccupancy', 'maxAdults', 'maxChildren', 'view', 'balcony', 'hasWindow', 'kitchen', 'privateBathroom', 'amenities', 'status', 'version'];
    const rateKeys = ['id', 'placeId', 'roomTypeId', 'name', 'currency', 'priceBasis', 'baseAmountVnd', 'validFrom', 'validUntil', 'minNights', 'maxNights', 'includedAdults', 'extraAdultVndPerNight', 'childPolicy', 'childBands', 'mealPlan', 'cancellation', 'tax', 'fees', 'mandatoryFeesKnown', 'status', 'version'];
    const pick = (r: any, keys: string[]) => Object.fromEntries(keys.map(k => [k, r[k]]));
    const a: any = addresses[0] ? camel(addresses[0]) : null;
    if (a) {
        delete a.location;
        delete a.searchDocument;
        delete a.placeId;
        delete a.version;
        delete a.wardKey;
        a.updatedAt = new Date(a.updatedAt).toISOString();
    }
    return { asOf: new Date(p.asOf).toISOString(), authority: { placeId, businessId: p.businessId, placeStatus: p.status, businessStatus: p.businessStatus, contentVersion: Number(p.contentVersion), approvedContentVersion: p.approvedContentVersion === null ? null : Number(p.approvedContentVersion), commercialVersion: Number(p.commercialVersion), isDemo: isDemoListing(p) || p.catalogMetadata?.testOnly === true }, identity: { id: p.id, name: p.name, slug: p.slug, summary: p.summary, description: p.description, accommodationType: p.catalogMetadata?.accommodationType || 'hotel', amenities: p.amenities || [] }, address: a, profile: { checkInTime: p.checkInTime, checkOutTime: p.checkOutTime, timeZone: 'Asia/Ho_Chi_Minh', timeSource: p.publishedSnapshot?.profile?.checkInTime===p.checkInTime&&p.publishedSnapshot?.profile?.checkOutTime===p.checkOutTime?'APPROVED_CONTENT_SNAPSHOT':'UNKNOWN', policies: p.policies, services: p.services, starRating: p.starRating, starVerified: !!p.starVerifiedAt }, rooms: rooms.map(r => pick(numeric(r, ['areaM2', 'version']), roomKeys)) as any, rates: rates.map(r => pick(numeric(r, ['baseAmountVnd', 'extraAdultVndPerNight', 'version']), rateKeys)) as any, nightly: nightly.map(r => pick(numeric(r, ['amountVnd', 'version']), ['ratePlanId', 'stayDate', 'amountVnd', 'closed', 'version'])) as any, inventory: inventory.map(r => pick(numeric(r, ['version']), ['roomTypeId', 'stayDate', 'sellableQuantity', 'allocatedQuantity', 'closed', 'version'])) as any, promotions: promotions.map(r => { const v = numeric(r, ['value', 'maxDiscountVnd', 'version']); v.bookingStartsAt = new Date(v.bookingStartsAt).toISOString(); v.bookingEndsAt = new Date(v.bookingEndsAt).toISOString(); return pick(v, ['id', 'placeId', 'roomTypeId', 'ratePlanId', 'name', 'currency', 'kind', 'value', 'maxDiscountVnd', 'bookingStartsAt', 'bookingEndsAt', 'stayFrom', 'stayUntil', 'minNights', 'status', 'version']); }) as any, media: media.map(r => { const v = camel(r); return { id: v.id, placeId: v.placeId, roomTypeId: v.roomTypeId, url: '/api/hotel-media/' + v.id, status: v.status, rights: v.rights, position: v.position, altText: v.altText }; }) };
    });
}
export async function hotelSnapshot(placeId: string, t: Transaction): Promise<HotelReadSnapshot | null> { return (await hotelSnapshots([placeId], t))[0] || null; }
export class PostgresHotelStore implements HotelReadStore {
    snapshot(placeId: string) {
        if (inAiCatalogReadScope()) return aiCatalogTransaction((t) => hotelSnapshot(placeId, t));
        return sequelize.transaction({ isolationLevel: Transaction.ISOLATION_LEVELS.REPEATABLE_READ, readOnly: true }, async (t) => { await query('SET TRANSACTION READ ONLY', [], t); return hotelSnapshot(placeId, t); });
    }
}
