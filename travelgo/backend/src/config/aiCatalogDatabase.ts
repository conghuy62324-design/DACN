import { AsyncLocalStorage } from 'node:async_hooks';
import path from 'node:path';
import { Pool, type PoolClient } from 'pg';
import { HttpError } from '../utils/httpError.js';
import { catalogMetadataEnabled, demoCatalogEnabled, stageSyntheticCatalogEnabled } from '../services/catalogPolicy.js';
import { localGeminiDemoCatalogEnabled } from '../services/catalogPolicy.js';
import { matchesLocation } from '../geography/vietnam.js';
import { assertLocalGeminiLedger, assertLocalGeminiRow, LOCAL_GEMINI_IDENTITY, localGeminiManifest } from './localGeminiIdentity.js';

export const aiCatalogUnavailable = () => new HttpError(503,
  'Kết nối đọc dữ liệu AI tạm thời không khả dụng.', 'AGENT_CATALOG_READONLY_UNAVAILABLE');

export const AI_CATALOG_FORBIDDEN_TABLES = [
  'users', 'user_roles', 'web_account_security', 'auth_otp_challenges', 'auth_otp_rate_limits',
  'auth_password_reset_grants', 'auth_recovery_jobs', 'auth_recovery_worker_state', 'platform_owner',
  'admin_permissions', 'admin_invitations', 'bookings', 'booking_status_history', 'hotel_booking_stays',
  'hotel_booking_items', 'reviews', 'review_reports', 'hotel_review_stays', 'partner_review_replies',
  'trip_sessions', 'customer_memory_settings', 'customer_travel_preferences', 'audit_logs',
  'partner_applications', 'business_members', 'user_favorites', 'user_telemetry_consents', 'user_events',
] as const;

export const AI_CATALOG_IDENTITY_SQL =
  "SELECT current_database() AS db,session_user AS role,shobj_description(d.oid,'pg_database') AS sentinel," +
  "r.rolsuper,r.rolcreatedb,r.rolcreaterole,r.rolbypassrls,r.rolinherit," +
  "has_database_privilege(session_user,current_database(),'CREATE') AS database_create," +
  "has_schema_privilege(session_user,'public','CREATE') AS public_create," +
  "has_schema_privilege(session_user,'agent_reliability','USAGE') AS agent_schema_usage," +
  "has_schema_privilege(session_user,'hotel_lock','USAGE') AS hotel_lock_usage," +
  "current_setting('default_transaction_read_only')='on' AS readonly," +
  "EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace " +
  "WHERE n.nspname IN ('public','agent_reliability','hotel_lock') AND c.relkind IN ('r','p') AND " +
  "(has_table_privilege(c.oid,'INSERT,UPDATE,DELETE,TRUNCATE') OR has_any_column_privilege(c.oid,'UPDATE'))) AS writable," +
  `EXISTS (SELECT 1 FROM pg_tables WHERE schemaname='public' AND tablename IN (${AI_CATALOG_FORBIDDEN_TABLES.map(t => `'${t}'`).join(',')}) ` +
  "AND has_table_privilege(format('%I.%I',schemaname,tablename),'SELECT')) AS forbidden_table_select," +
  "(has_column_privilege('public.reviews','comment','SELECT') OR has_column_privilege('public.reviews','user_id','SELECT') OR " +
  "has_column_privilege('public.businesses','email','SELECT') OR has_column_privilege('public.businesses','phone','SELECT')) AS forbidden_column_select " +
  "FROM pg_database d JOIN pg_roles r ON r.rolname=session_user WHERE d.datname=current_database()";

export type AiCatalogTarget = { dsn: string; db: string; role: string; sentinel: string; host: string; port: string; localGemini: boolean };

export function assertAiCatalogReadonlyConfig(env: NodeJS.ProcessEnv = process.env): AiCatalogTarget {
  if (env.AI_CATALOG_READONLY_ENABLED !== 'true') throw aiCatalogUnavailable();
  const localGemini = localGeminiManifest(env, 'ai_readonly');
  const dsn = env.AI_CATALOG_DATABASE_URL;
  const db = localGemini ? LOCAL_GEMINI_IDENTITY.database : env.DB_NAME;
  const role = localGemini ? LOCAL_GEMINI_IDENTITY.aiReadRole : (env.AI_CATALOG_DB_ROLE || 'ai_catalog_readonly');
  const sentinel = localGemini ? LOCAL_GEMINI_IDENTITY.sentinel :
    (env.NODE_ENV === 'production' ? 'hugotravel-production-v1' : 'hugotravel-isolated-test-database-v1');
  if (!dsn || !db || !role) throw aiCatalogUnavailable();
  let url: URL;
  try { url = new URL(dsn); } catch { throw aiCatalogUnavailable(); }
  const expectedHost = localGemini ? localGemini.host : (env.DB_HOST || '');
  const expectedPort = String(localGemini ? LOCAL_GEMINI_IDENTITY.port : (env.DB_PORT || '5432'));
  if (!['postgres:', 'postgresql:'].includes(url.protocol) || !url.hostname || !url.password ||
      url.search || url.hash || url.pathname !== '/' + db || url.username !== role ||
      url.hostname !== expectedHost || (url.port || '5432') !== expectedPort) {
    throw aiCatalogUnavailable();
  }
  return { dsn, db, role, sentinel, host: expectedHost, port: expectedPort, localGemini: !!localGemini };
}

export function assertAiCatalogIdentityRow(row: any, target: Pick<AiCatalogTarget, 'db' | 'role' | 'sentinel' | 'localGemini'>): void {
  if (target.localGemini) assertLocalGeminiRow(row, target.role);
  if (!row || row.db !== target.db || row.role !== target.role || row.sentinel !== target.sentinel ||
      row.rolsuper !== false || row.rolcreatedb !== false || row.rolcreaterole !== false ||
      row.rolbypassrls !== false || row.rolinherit !== false ||
      row.database_create !== false || row.public_create !== false ||
      row.agent_schema_usage !== false || row.hotel_lock_usage !== false ||
      row.readonly !== true || row.writable !== false ||
      row.forbidden_table_select !== false || row.forbidden_column_select !== false) {
    throw aiCatalogUnavailable();
  }
}

export function aiCatalogReadonlyActive(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.AI_CATALOG_READONLY_ENABLED === 'true';
}

const readScope = new AsyncLocalStorage<{ active: true; client?: PoolClient }>();
export const inAiCatalogReadScope = () => !!readScope.getStore()?.active;
export function withAiCatalogReadScope<T>(work: () => Promise<T>): Promise<T> {
  if (!aiCatalogReadonlyActive()) return work();
  return readScope.run({ active: true }, work);
}

let activePool: { key: string; pool: Pool; verified: WeakSet<PoolClient>; target: AiCatalogTarget } | undefined;

function getPool(env: NodeJS.ProcessEnv = process.env) {
  const target = assertAiCatalogReadonlyConfig(env);
  const key = `${target.dsn}|${target.sentinel}|${target.localGemini}`;
  if (activePool && activePool.key === key) return activePool;
  const previous = activePool?.pool;
  const pool = new Pool({
    connectionString: target.dsn, max: 4, connectionTimeoutMillis: 2000, idleTimeoutMillis: 5000,
    statement_timeout: 5000, query_timeout: 6000, application_name: 'travelgo_ai_catalog_ro',
    allowExitOnIdle: true, ssl: env.DB_SSL === 'true' ? { rejectUnauthorized: true } : false,
  });
  pool.on('error', () => {});
  activePool = { key, pool, verified: new WeakSet<PoolClient>(), target };
  if (previous) void previous.end().catch(() => {});
  return activePool;
}

async function acquireVerifiedClient(env: NodeJS.ProcessEnv = process.env): Promise<{ client: PoolClient; release: (err?: boolean) => void }> {
  const state = getPool(env);
  const client = await state.pool.connect();
  try {
    if (!state.verified.has(client)) {
      const { rows: [row] } = await client.query(AI_CATALOG_IDENTITY_SQL);
      assertAiCatalogIdentityRow(row, state.target);
      if (state.target.localGemini) {
        await assertLocalGeminiLedger((sql) => client.query(sql), path.resolve(__dirname, '../../../database/migrations'));
      }
      state.verified.add(client);
    }
    return { client, release: (err = false) => client.release(err) };
  } catch (error) {
    client.release(true);
    throw error instanceof HttpError ? error : aiCatalogUnavailable();
  }
}

export async function verifyAiCatalogReadonlyReady(env: NodeJS.ProcessEnv = process.env): Promise<void> {
  const { release } = await acquireVerifiedClient(env);
  release(false);
}

export async function aiCatalogQuery(sql: string, bind: any[] = [], existingClient?: any): Promise<any[]> {
  const scopedClient = (existingClient && typeof existingClient.query === 'function' ? existingClient : undefined) ?? readScope.getStore()?.client;
  if (scopedClient) {
    const { rows } = await scopedClient.query(sql, bind);
    return rows;
  }
  const { client, release } = await acquireVerifiedClient();
  let failed = false;
  try {
    const { rows } = await client.query(sql, bind);
    return rows;
  } catch (error) {
    failed = true;
    throw error;
  } finally {
    release(failed);
  }
}

export async function aiCatalogTransaction<T>(work: (tx: any) => Promise<T>): Promise<T> {
  const existing = readScope.getStore()?.client;
  if (existing) return work(existing);
  const { client, release } = await acquireVerifiedClient();
  let failed = false;
  try {
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const result = await readScope.run({ active: true, client }, () => work(client));
    await client.query('COMMIT');
    return result;
  } catch (error) {
    failed = true;
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    release(failed);
  }
}

const VIEW_LABELS_VI: Record<string, string> = {
  SEA: 'View biển',
  LAKE: 'View hồ',
  MOUNTAIN: 'View núi',
  GARDEN: 'View sân vườn',
  CITY: 'View thành phố',
  POOL: 'View hồ bơi',
};
const ROOM_AMENITY_LABELS_VI: Record<string, string> = {
  BALCONY: 'Ban công',
  BATHTUB: 'Bồn tắm',
  PRIVATE_POOL: 'Hồ bơi riêng',
  KITCHEN: 'Bếp riêng',
  AIR_CONDITIONING: 'Điều hòa',
  MINIBAR: 'Minibar',
};

export type EnrichedHotelRoom = {
  id: string;
  name: string;
  description: string;
  view: string;
  balcony: boolean | null;
  amenities: string[];
  maxAdults: number;
  maxChildren: number;
  bedrooms: number | null;
  minRateVnd: number | null;
  mealPlan: string | null;
};

export function enrichPlaceWithPartnerHotelData(
  place: any,
  rooms: any[] = [],
  rates: any[] = [],
  addressRow?: any,
) {
  if (place.category !== 'hotel') return place;
  const activeRooms: EnrichedHotelRoom[] = rooms
    .filter(rt => rt.status === 'ACTIVE')
    .map(rt => {
      const roomRates = rates.filter(rp => rp.room_type_id === rt.id && rp.status === 'ACTIVE' && Number(rp.base_amount_vnd) > 0);
      roomRates.sort((a, b) => Number(a.base_amount_vnd) - Number(b.base_amount_vnd));
      const bestRate = roomRates[0];
      return {
        id: rt.id,
        name: String(rt.name || '').trim(),
        description: String(rt.description || '').trim(),
        view: String(rt.view || 'UNKNOWN'),
        balcony: rt.balcony === null || rt.balcony === undefined ? null : Boolean(rt.balcony),
        amenities: Array.isArray(rt.amenities) ? rt.amenities.map(String) : [],
        maxAdults: Number(rt.max_adults || 2),
        maxChildren: Number(rt.max_children || 0),
        bedrooms: rt.bedrooms == null ? null : Number(rt.bedrooms),
        minRateVnd: bestRate ? Number(bestRate.base_amount_vnd) : null,
        mealPlan: bestRate?.meal_plan ? String(bestRate.meal_plan) : null,
      };
    });

  const allPositiveRates = activeRooms.map(r => r.minRateVnd).filter((v): v is number => v !== null && v > 0);
  const minRoomRate = allPositiveRates.length ? Math.min(...allPositiveRates) : null;
  const currentPrice = place.catalogPriceAvailable && Number(place.priceFrom) > 0 ? Number(place.priceFrom) : null;
  const effectivePrice = currentPrice ?? minRoomRate;
  const catalogPriceAvailable = effectivePrice !== null && Number.isFinite(effectivePrice) && effectivePrice > 0;

  const roomViews = [...new Set(activeRooms.map(r => r.view).filter(v => v && v !== 'NONE' && v !== 'UNKNOWN'))];
  const extraAmenities: string[] = [];
  for (const v of roomViews) {
    if (VIEW_LABELS_VI[v]) extraAmenities.push(VIEW_LABELS_VI[v]);
  }
  for (const rm of activeRooms.slice(0, 3)) {
    const viewLabel = VIEW_LABELS_VI[rm.view];
    const roomTag = `Hạng phòng: ${rm.name}${viewLabel ? ' (' + viewLabel + ')' : ''}`.slice(0, 95);
    extraAmenities.push(roomTag);
    if (rm.balcony) extraAmenities.push('Ban công');
    if (rm.mealPlan === 'BREAKFAST_INCLUDED') extraAmenities.push('Bữa sáng');
    for (const code of rm.amenities) {
      if (ROOM_AMENITY_LABELS_VI[code]) extraAmenities.push(ROOM_AMENITY_LABELS_VI[code]);
    }
  }
  const baseAmenities = Array.isArray(place.amenities) ? place.amenities.filter((x: any) => typeof x === 'string') : [];
  const seen = new Set<string>();
  const mergedAmenities: string[] = [];
  for (const item of [...extraAmenities, ...baseAmenities]) {
    const key = item.toLowerCase().trim();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    mergedAmenities.push(item);
    if (mergedAmenities.length >= 20) break;
  }

  const fullAddress = typeof addressRow?.full_address === 'string' && addressRow.full_address.trim()
    ? addressRow.full_address.trim()
    : place.address;

  return {
    ...place,
    address: fullAddress,
    priceFrom: effectivePrice ?? 0,
    catalogPriceAvailable,
    amenities: mergedAmenities,
    hotelRooms: activeRooms,
    roomViews,
  };
}

function mapPlaceRow(r: any) {
  const rawPrice = r.price_from;
  const numericPrice = Number(rawPrice);
  const catalogPriceAvailable = (typeof rawPrice === 'number' || (typeof rawPrice === 'string' && rawPrice.trim() !== '')) &&
    Number.isFinite(numericPrice) && (r.category === 'hotel' ? numericPrice > 0 : numericPrice >= 0);
  return {
    id: r.id, businessId: r.business_id, name: r.name, slug: r.slug, category: r.category,
    summary: r.summary, description: r.description, city: r.city, province: r.province,
    district: r.district, address: r.address,
    latitude: Number(r.latitude || 0), longitude: Number(r.longitude || 0),
    priceFrom: Number(r.price_from || 0), duration: r.duration, heroImage: r.hero_image,
    galleryImages: r.gallery_images || [], highlights: r.highlights || [], amenities: r.amenities || [],
    openingHours: r.opening_hours || {}, contactInfo: r.contact_info || {},
    catalogMetadata: r.catalog_metadata || {}, rating: Number(r.rating || 0),
    hotelStarRating: r.hotel_star_rating == null ? null : Number(r.hotel_star_rating),
    hotelStarVerified: r.hotel_star_verified_at != null,
    reviewCount: Number(r.review_count || 0), bayesianRating: Number(r.bayesian_rating || 0),
    isFeatured: Boolean(r.is_featured), status: r.status, approvedAt: r.approved_at,
    business: r.business_id ? { id: r.b_id, name: r.b_name, type: r.b_type, status: r.b_status } : null,
    catalogPriceAvailable,
  };
}

function buildApprovedPlacesWhere(allowedTestIds?: ReadonlySet<string>): { clauses: string[]; params: any[] } {
  const clauses = ["p.status = 'APPROVED'", "(p.business_id IS NULL OR b.status = 'ACTIVE')"];
  const params: any[] = [];
  if (!demoCatalogEnabled() && !stageSyntheticCatalogEnabled() && !localGeminiDemoCatalogEnabled()) {
    clauses.push("NOT (p.name ~* '\\mDEMO\\M')", "NOT (p.slug ILIKE 'demo-%')");
    if (catalogMetadataEnabled()) clauses.push(`NOT (COALESCE(p.catalog_metadata, '{}'::jsonb) @> '{"source":"DEMO"}'::jsonb)`);
  }
  if (catalogMetadataEnabled() && !stageSyntheticCatalogEnabled() && !localGeminiDemoCatalogEnabled()) {
    if (process.env.NODE_ENV === 'test' && allowedTestIds?.size) {
      params.push([...allowedTestIds]);
      clauses.push(`(p.category = 'hotel' OR NOT (COALESCE(p.catalog_metadata, '{}'::jsonb) @> '{"testOnly":true}'::jsonb) OR p.id = ANY($${params.length}::uuid[]))`);
    } else {
      clauses.push(`(p.category = 'hotel' OR NOT (COALESCE(p.catalog_metadata, '{}'::jsonb) @> '{"testOnly":true}'::jsonb))`);
    }
  }
  return { clauses, params };
}

export async function aiCatalogPlacesVersionStamp(allowedTestIds?: ReadonlySet<string>): Promise<string> {
  const { clauses, params } = buildApprovedPlacesWhere(allowedTestIds);
  const [placesAgg, roomsAgg, ratesAgg] = await Promise.all([
    aiCatalogQuery(
      `SELECT count(*)::int AS c,
         COALESCE(max((extract(epoch FROM p.updated_at)*1000000)::bigint),0)::text AS u,
         COALESCE(max((extract(epoch FROM p.approved_at)*1000000)::bigint),0)::text AS a,
         COALESCE(sum(COALESCE(p.price_from,0))::numeric,0)::text AS pr,
         COALESCE(sum(COALESCE(p.review_count,0))::bigint,0)::text AS rv,
         COALESCE(max((extract(epoch FROM b.updated_at)*1000000)::bigint),0)::text AS bu
       FROM public.places p LEFT JOIN public.businesses b ON b.id = p.business_id
       WHERE ${clauses.join(' AND ')}`,
      params,
    ),
    aiCatalogQuery("SELECT count(*)::int AS c, COALESCE(max((extract(epoch FROM updated_at)*1000000)::bigint),0)::text AS u FROM public.hotel_room_types WHERE status = 'ACTIVE'").catch(() => []),
    aiCatalogQuery("SELECT count(*)::int AS c, COALESCE(max((extract(epoch FROM updated_at)*1000000)::bigint),0)::text AS u, COALESCE(sum(COALESCE(base_amount_vnd,0))::bigint,0)::text AS s FROM public.hotel_rate_plans WHERE status = 'ACTIVE'").catch(() => []),
  ]);
  return JSON.stringify([placesAgg[0] || null, roomsAgg[0] || null, ratesAgg[0] || null]);
}

export async function aiCatalogApprovedPlaces(allowedTestIds?: ReadonlySet<string>): Promise<any[]> {
  const { clauses, params } = buildApprovedPlacesWhere(allowedTestIds);
  const rows = await aiCatalogQuery(
    `SELECT p.*, b.id AS b_id, b.name AS b_name, b.type AS b_type, b.status AS b_status,
       hp.star_rating AS hotel_star_rating, hp.star_verified_at AS hotel_star_verified_at
     FROM public.places p LEFT JOIN public.businesses b ON b.id = p.business_id
     LEFT JOIN public.hotel_profiles hp ON hp.place_id = p.id
     WHERE ${clauses.join(' AND ')} ORDER BY p.bayesian_rating DESC, p.id ASC`,
    params,
  );
  const mapped = rows.map(mapPlaceRow);
  const hotelIds = mapped.filter(p => p.category === 'hotel').map(p => p.id);
  if (!hotelIds.length) return mapped;

  const [addresses, roomTypes, ratePlans] = await Promise.all([
    aiCatalogQuery('SELECT place_id, full_address FROM public.hotel_addresses WHERE place_id = ANY($1::uuid[])', [hotelIds]).catch(() => []),
    aiCatalogQuery("SELECT id, place_id, name, description, view, balcony, amenities, max_adults, max_children, bedrooms, status FROM public.hotel_room_types WHERE place_id = ANY($1::uuid[]) AND status = 'ACTIVE' ORDER BY name ASC", [hotelIds]).catch(() => []),
    aiCatalogQuery("SELECT id, room_type_id, place_id, name, base_amount_vnd, meal_plan, status FROM public.hotel_rate_plans WHERE place_id = ANY($1::uuid[]) AND status = 'ACTIVE'", [hotelIds]).catch(() => []),
  ]);

  const addrByPlace = new Map<string, any>(addresses.map(a => [a.place_id, a]));
  const roomsByPlace = new Map<string, any[]>();
  for (const rt of roomTypes) {
    const list = roomsByPlace.get(rt.place_id) || [];
    list.push(rt);
    roomsByPlace.set(rt.place_id, list);
  }
  const ratesByPlace = new Map<string, any[]>();
  for (const rp of ratePlans) {
    const list = ratesByPlace.get(rp.place_id) || [];
    list.push(rp);
    ratesByPlace.set(rp.place_id, list);
  }

  return mapped.map(p => p.category === 'hotel'
    ? enrichPlaceWithPartnerHotelData(p, roomsByPlace.get(p.id) || [], ratesByPlace.get(p.id) || [], addrByPlace.get(p.id))
    : p);
}

export async function aiCatalogConsultationPlaces(
  locationId: string, categories: readonly ('restaurant' | 'attraction' | 'tour')[], allowedTestIds?: ReadonlySet<string>,
): Promise<any[]> {
  const all = await aiCatalogApprovedPlaces(allowedTestIds);
  const byCat = categories.map(cat => all.filter(p => p.category === cat && matchesLocation(p, locationId)));
  if (byCat.some(list => list.length > 100)) {
    throw new HttpError(422, 'Danh mục ở khu vực này quá rộng. Bạn chọn khu vực cụ thể hơn nhé.', 'AGENT_CONSULTATION_CATALOG_LIMIT');
  }
  return byCat.flat();
}

export async function aiCatalogConsultationHotel(id: string): Promise<any | undefined> {
  const rows = await aiCatalogApprovedPlaces();
  const found = rows.find(p => p.id === id && p.category === 'hotel');
  return found ? { ...found, catalogPriceAvailable: false } : undefined;
}

export async function closeAiCatalogReadonly(): Promise<void> {
  const current = activePool;
  activePool = undefined;
  if (current) await current.pool.end().catch(() => {});
}
