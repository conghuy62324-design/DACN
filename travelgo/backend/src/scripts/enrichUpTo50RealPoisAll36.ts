import 'dotenv/config';
import { Pool } from 'pg';
import { ENV } from '../config/env';

const pool = new Pool({
  host: ENV.DB_HOST,
  port: ENV.DB_PORT,
  database: ENV.DB_NAME,
  user: ENV.DB_USER,
  password: ENV.DB_PASSWORD,
});

const OVERPASS_ENDPOINTS = [
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
  'https://overpass-api.de/api/interpreter',
];

const TARGET_PER_CATEGORY = 50;

// Provincial bounding boxes (wide enough to capture up to 50 real POIs per category without crossing into other provinces)
const CITY_CFG: Record<string, { lat: number; lon: number; bbox: [number, number, number, number]; label: string }> = {
  'Hà Nội': { lat: 21.0285, lon: 105.8542, bbox: [20.95, 105.74, 21.10, 105.92], label: 'Hà Nội' },
  'Thành phố Hồ Chí Minh': { lat: 10.7769, lon: 106.7009, bbox: [10.70, 106.61, 10.85, 106.78], label: 'TP. Hồ Chí Minh' },
  'Đà Nẵng': { lat: 16.0544, lon: 108.2022, bbox: [15.96, 108.11, 16.14, 108.31], label: 'Đà Nẵng' },
  'Nha Trang': { lat: 12.2388, lon: 109.1967, bbox: [12.16, 109.12, 12.33, 109.25], label: 'Nha Trang, Khánh Hòa' },
  'Đà Lạt': { lat: 11.9404, lon: 108.4583, bbox: [11.86, 108.36, 12.02, 108.54], label: 'Đà Lạt, Lâm Đồng' },
  'Huế': { lat: 16.4637, lon: 107.5909, bbox: [16.40, 107.50, 16.54, 107.67], label: 'Thành phố Huế' },
  'Hội An': { lat: 15.8801, lon: 108.338, bbox: [15.84, 108.29, 15.94, 108.40], label: 'Hội An, Quảng Nam' },
  'Phú Quốc': { lat: 10.227, lon: 103.963, bbox: [9.99, 103.82, 10.42, 104.07], label: 'Phú Quốc, Kiên Giang' },
  'Hạ Long': { lat: 20.9599, lon: 107.0425, bbox: [20.89, 106.93, 21.02, 107.18], label: 'Hạ Long, Quảng Ninh' },
  'Sa Pa': { lat: 22.3364, lon: 103.8438, bbox: [22.27, 103.76, 22.40, 103.93], label: 'Sa Pa, Lào Cai' },
  'Vũng Tàu': { lat: 10.346, lon: 107.0843, bbox: [10.30, 107.04, 10.43, 107.16], label: 'Vũng Tàu, Bà Rịa - Vũng Tàu' },
  'Quy Nhơn': { lat: 13.7829, lon: 109.2196, bbox: [13.67, 109.13, 13.88, 109.30], label: 'Quy Nhơn, Bình Định' },
  'Bắc Ninh': { lat: 21.1861, lon: 106.0763, bbox: [21.03, 105.90, 21.32, 106.25], label: 'Bắc Ninh' },
  'Cao Bằng': { lat: 22.6657, lon: 106.2579, bbox: [22.55, 106.00, 22.92, 106.76], label: 'Cao Bằng' },
  'Cà Mau': { lat: 9.1768, lon: 105.1524, bbox: [8.58, 104.70, 9.35, 105.78], label: 'Cà Mau' },
  'Cần Thơ': { lat: 10.0342, lon: 105.7876, bbox: [9.96, 105.68, 10.12, 105.86], label: 'Cần Thơ' },
  'Hà Tĩnh': { lat: 18.3428, lon: 105.9057, bbox: [18.05, 105.65, 18.65, 106.45], label: 'Hà Tĩnh' },
  'Hưng Yên': { lat: 20.6464, lon: 106.0511, bbox: [20.55, 105.92, 20.98, 106.20], label: 'Hưng Yên' },
  'Hải Phòng': { lat: 20.8449, lon: 106.6881, bbox: [20.67, 106.58, 20.93, 107.12], label: 'Hải Phòng' },
  'Lai Châu': { lat: 22.3964, lon: 103.4582, bbox: [22.15, 103.15, 22.65, 103.75], label: 'Lai Châu' },
  'Lạng Sơn': { lat: 21.8537, lon: 106.7615, bbox: [21.65, 106.45, 22.05, 107.05], label: 'Lạng Sơn' },
  'Nghệ An': { lat: 18.6796, lon: 105.6813, bbox: [18.58, 105.45, 18.88, 105.82], label: 'Nghệ An' },
  'Ninh Bình': { lat: 20.2506, lon: 105.9745, bbox: [20.12, 105.78, 20.36, 106.10], label: 'Ninh Bình' },
  'Phú Thọ': { lat: 21.3227, lon: 105.4019, bbox: [21.18, 105.18, 21.48, 105.55], label: 'Phú Thọ' },
  'Quảng Ngãi': { lat: 15.1214, lon: 108.8044, bbox: [14.85, 108.65, 15.42, 109.18], label: 'Quảng Ngãi' },
  'Quảng Trị': { lat: 16.8163, lon: 107.1003, bbox: [16.65, 106.65, 17.12, 107.35], label: 'Quảng Trị' },
  'Sơn La': { lat: 21.3256, lon: 103.9188, bbox: [20.75, 103.80, 21.45, 104.80], label: 'Sơn La' },
  'Thanh Hóa': { lat: 19.8067, lon: 105.7852, bbox: [19.65, 105.62, 19.95, 106.02], label: 'Thanh Hóa' },
  'Thái Nguyên': { lat: 21.5942, lon: 105.8482, bbox: [21.42, 105.62, 21.75, 106.00], label: 'Thái Nguyên' },
  'Tuyên Quang': { lat: 21.8233, lon: 105.214, bbox: [21.68, 104.95, 22.90, 105.50], label: 'Tuyên Quang' },
  'Tây Ninh': { lat: 11.310, lon: 106.0983, bbox: [11.05, 105.95, 11.55, 106.35], label: 'Tây Ninh' },
  'Vĩnh Long': { lat: 10.2537, lon: 105.9722, bbox: [10.05, 105.78, 10.35, 106.20], label: 'Vĩnh Long' },
  'Điện Biên': { lat: 21.386, lon: 103.023, bbox: [21.22, 102.88, 21.55, 103.30], label: 'Điện Biên' },
  'Đắk Lắk': { lat: 12.6667, lon: 108.0378, bbox: [12.45, 107.75, 12.90, 108.35], label: 'Đắk Lắk' },
  'Đồng Nai': { lat: 10.9574, lon: 106.8427, bbox: [10.82, 106.75, 11.15, 107.18], label: 'Đồng Nai' },
  'Đồng Tháp': { lat: 10.4592, lon: 105.6329, bbox: [10.25, 105.45, 10.72, 105.85], label: 'Đồng Tháp' },
};

const BLOCKED_NAME_RE =
  /\b(atm|ngân hàng|bank|agribank|vietcombank|vietinbank|bidv|techcombank|sacombank|mb bank|vpbank|nhà vệ sinh|toilet|wc|bãi giữ xe|parking|cây xăng|petrolimex|trạm xăng|pvoil|pilates|gym|fitness|spa|nail|salon|massage|clinic|phòng khám|pharmacy|nhà thuốc|nha khoa|thẩm mỹ|bệnh viện|trạm y tế|trường|school|ubnd|công an|bưu điện|karaoke|billiards|bi-a|siêu thị|mini mart|vinmart|winmart|circle k|bách hóa xanh|thế giới di động|điện máy xanh|fpt shop|viettel|mobifone|vinaphone|cửa hàng|tạp hóa|vật liệu|gara|garage|rửa xe|sửa xe|tiệm cắt tóc|barber)\b/i;

const fold = (s: string) =>
  (s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const haversineKm = (lat1: number, lon1: number, lat2: number, lon2: number) => {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function isGoodName(name: string): boolean {
  if (!name) return false;
  const t = name.trim();
  if (t.length < 4 || t.length > 72) return false;
  if (/^\d+([.,/-]\d+)*$/.test(t)) return false;
  if (BLOCKED_NAME_RE.test(t)) return false;
  // Require at least 2 Latin/Vietnamese letters
  if ((t.match(/[a-zA-ZÀ-ỹ]/g) || []).length < 3) return false;
  return true;
}

async function queryOverpass(query: string): Promise<any[]> {
  for (let attempt = 0; attempt < 2; attempt++) {
    for (const endpoint of OVERPASS_ENDPOINTS) {
      try {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 20000);
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            Accept: 'application/json',
            'User-Agent': 'HuGoTravelRealEnricher/3.0',
          },
          body: 'data=' + encodeURIComponent(query),
          signal: ctrl.signal,
        });
        clearTimeout(timer);
        if (res.ok) {
          const j: any = await res.json();
          return Array.isArray(j.elements) ? j.elements : [];
        }
      } catch {
        // next endpoint
      }
    }
    await sleep(1000);
  }
  return [];
}

interface CandidatePoi {
  name: string;
  category: 'attraction' | 'restaurant' | 'hotel';
  lat: number;
  lon: number;
  addrStreet?: string;
  addrHouse?: string;
  addrSuburb?: string;
  priority: number;
}

function classifyElement(tags: Record<string, string>): { category: 'attraction' | 'restaurant' | 'hotel'; priority: number } | null {
  if (['hotel', 'resort'].includes(tags.tourism)) return { category: 'hotel', priority: 1 };
  if (['guest_house', 'hostel', 'motel', 'chalet'].includes(tags.tourism)) return { category: 'hotel', priority: 2 };
  if (tags.amenity === 'restaurant') return { category: 'restaurant', priority: 1 };
  if (['food_court', 'fast_food'].includes(tags.amenity)) return { category: 'restaurant', priority: 2 };
  if (tags.amenity === 'cafe') return { category: 'restaurant', priority: 3 };
  if (['attraction', 'museum', 'viewpoint', 'theme_park', 'gallery', 'zoo', 'aquarium'].includes(tags.tourism))
    return { category: 'attraction', priority: 1 };
  if (['monument', 'memorial', 'castle', 'ruins', 'archaeological_site', 'citadel'].includes(tags.historic))
    return { category: 'attraction', priority: 1 };
  if (['beach', 'waterfall', 'cave_entrance'].includes(tags.natural)) return { category: 'attraction', priority: 1 };
  if (['park', 'garden', 'water_park', 'marina', 'nature_reserve'].includes(tags.leisure)) return { category: 'attraction', priority: 2 };
  if (['place_of_worship', 'marketplace', 'theatre', 'arts_centre'].includes(tags.amenity)) return { category: 'attraction', priority: 3 };
  return null;
}

function cleanAddress(parts: Array<string | undefined | null>, cityLabel: string): string {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const p of [...parts, cityLabel]) {
    const t = (p || '').trim().replace(/^,+|,+$/g, '');
    if (!t) continue;
    const f = fold(t);
    if (seen.has(f)) continue;
    // Skip if already substring of previous part
    if (out.some((prev) => fold(prev).includes(f))) continue;
    seen.add(f);
    out.push(t);
  }
  return out.join(', ');
}

async function run() {
  console.log('=== ENRICH UP TO 50 REAL OSM POIS PER CATEGORY ACROSS ALL 36 PROVINCES ===');

  const argCities = process.argv.find((a) => a.startsWith('--cities='))?.slice('--cities='.length);
  const cities = argCities
    ? argCities.split(',').map((s) => s.trim()).filter((c) => Boolean(CITY_CFG[c]))
    : Object.keys(CITY_CFG);

  let totalUpgraded = 0;
  let totalAttrAdded = 0;
  let totalRestAdded = 0;
  let totalHotelAdded = 0;

  for (const city of cities) {
    const cfg = CITY_CFG[city];
    const [s, w, n, e] = cfg.bbox;

    // 1. Check current real counts per category
    const curCountsRes = await pool.query(
      `SELECT category, COUNT(*) AS cnt
       FROM places
       WHERE city = $1 AND (catalog_metadata->>'isCuratedReal') = 'true'
       GROUP BY category`,
      [city]
    );
    const curCounts: Record<string, number> = { attraction: 0, restaurant: 0, hotel: 0 };
    for (const r of curCountsRes.rows) curCounts[r.category] = Number(r.cnt);

    const needAttr = Math.max(0, TARGET_PER_CATEGORY - curCounts.attraction);
    const needRest = Math.max(0, TARGET_PER_CATEGORY - curCounts.restaurant);
    const needHotel = Math.max(0, TARGET_PER_CATEGORY - curCounts.hotel);

    if (needAttr === 0 && needRest === 0 && needHotel === 0) {
      console.log(`[${city}] ALREADY >= 50/50/50 (${curCounts.attraction}/${curCounts.restaurant}/${curCounts.hotel})`);
      continue;
    }

    // 2. Fetch POIs only (fast!) from Overpass
    const q = `[out:json][timeout:20];
(
  node["tourism"~"hotel|resort|guest_house|hostel|motel|attraction|museum|viewpoint|theme_park|gallery|zoo|aquarium"]["name"](${s},${w},${n},${e});
  way["tourism"~"hotel|resort|guest_house|hostel|motel|attraction|museum|viewpoint|theme_park|gallery|zoo|aquarium"]["name"](${s},${w},${n},${e});
  node["amenity"~"restaurant|cafe|fast_food|food_court|place_of_worship|marketplace|theatre|arts_centre"]["name"](${s},${w},${n},${e});
  way["amenity"~"restaurant|cafe|fast_food|food_court|place_of_worship|marketplace|theatre|arts_centre"]["name"](${s},${w},${n},${e});
  node["historic"~"monument|memorial|castle|ruins|archaeological_site|citadel"]["name"](${s},${w},${n},${e});
  way["historic"~"monument|memorial|castle|ruins|archaeological_site|citadel"]["name"](${s},${w},${n},${e});
  node["leisure"~"park|garden|water_park|marina|nature_reserve"]["name"](${s},${w},${n},${e});
  way["leisure"~"park|garden|water_park|marina|nature_reserve"]["name"](${s},${w},${n},${e});
  node["natural"~"beach|waterfall|cave_entrance"]["name"](${s},${w},${n},${e});
);
out center 600;`;

    const elements = await queryOverpass(q);
    if (elements.length === 0) {
      console.log(`[${city}] OVERPASS_EMPTY (retry later)`);
      continue;
    }

    // Load existing real names in this city to prevent duplicates
    const existingRes = await pool.query(
      `SELECT name FROM places WHERE city = $1 AND (catalog_metadata->>'isCuratedReal') = 'true'`,
      [city]
    );
    const existingNames = new Set(existingRes.rows.map((r) => fold(r.name)));

    const pools: Record<'attraction' | 'restaurant' | 'hotel', CandidatePoi[]> = {
      attraction: [],
      restaurant: [],
      hotel: [],
    };
    const seenKeys = new Set<string>();

    for (const el of elements) {
      const tags = el.tags || {};
      const name = (tags.name || '').trim();
      const lat = el.lat ?? el.center?.lat;
      const lon = el.lon ?? el.center?.lon;
      if (!isGoodName(name) || !Number.isFinite(lat) || !Number.isFinite(lon)) continue;

      const cls = classifyElement(tags);
      if (!cls) continue;

      const fk = fold(name);
      if (existingNames.has(fk) || seenKeys.has(`${cls.category}:${fk}`)) continue;
      seenKeys.add(`${cls.category}:${fk}`);

      pools[cls.category].push({
        name,
        category: cls.category,
        lat,
        lon,
        addrStreet: tags['addr:street'],
        addrHouse: tags['addr:housenumber'],
        addrSuburb: tags['addr:suburb'] || tags['addr:district'] || tags['addr:quarter'],
        priority: cls.priority,
      });
    }

    // Upgrade each category up to TARGET_PER_CATEGORY
    const addedByCat: Record<string, number> = { attraction: 0, restaurant: 0, hotel: 0 };
    const targets: Array<{ cat: 'attraction' | 'restaurant' | 'hotel'; need: number }> = [
      { cat: 'attraction', need: needAttr },
      { cat: 'restaurant', need: needRest },
      { cat: 'hotel', need: needHotel },
    ];

    for (const { cat, need } of targets) {
      if (need <= 0 || pools[cat].length === 0) continue;

      // Sort: priority 1 first, has addrStreet bonus, closer to city core
      const candidates = pools[cat]
        .sort((a, b) => {
          if (a.priority !== b.priority) return a.priority - b.priority;
          const scoreA = haversineKm(cfg.lat, cfg.lon, a.lat, a.lon) - (a.addrStreet ? 4 : 0);
          const scoreB = haversineKm(cfg.lat, cfg.lon, b.lat, b.lon) - (b.addrStreet ? 4 : 0);
          return scoreA - scoreB;
        })
        .slice(0, need);

      // Select synthetic rows in this city & category to upgrade (preserving id, images, reviews!)
      const synthRows = await pool.query(
        `SELECT id FROM places
         WHERE city = $1 AND category = $2 AND (catalog_metadata->>'isCuratedReal') IS DISTINCT FROM 'true'
         ORDER BY rating DESC NULLS LAST, review_count DESC NULLS LAST
         LIMIT $3`,
        [city, cat, candidates.length]
      );

      for (let i = 0; i < Math.min(candidates.length, synthRows.rows.length); i++) {
        const poi = candidates[i];
        const rowId = synthRows.rows[i].id;

        // Resolve street name: OSM addr:street first, else nearest verified street in PostGIS
        let streetPart = poi.addrHouse && poi.addrStreet ? `${poi.addrHouse} ${poi.addrStreet}` : poi.addrStreet;
        if (!streetPart) {
          const nearRes = await pool.query(
            `SELECT regexp_replace(split_part(address, ',', 1), '^(Số\\s+)?[0-9]+[a-zA-Z0-9/-]*\\s+', '', 'i') AS st
             FROM places
             WHERE city = $1 AND location IS NOT NULL AND address LIKE '%,%'
             ORDER BY location <-> ST_SetSRID(ST_MakePoint($2, $3), 4326)
             LIMIT 1`,
            [city, poi.lon, poi.lat]
          );
          const nearSt = nearRes.rows[0]?.st?.trim();
          if (nearSt && nearSt.length >= 4 && !/^\d+$/.test(nearSt)) {
            streetPart = nearSt;
          }
        }

        const finalAddress = cleanAddress([streetPart, poi.addrSuburb], cfg.label);
        const distCore = Number(haversineKm(cfg.lat, cfg.lon, poi.lat, poi.lon).toFixed(2));
        const desc =
          cat === 'hotel'
            ? `${poi.name} — cơ sở lưu trú tại ${finalAddress}, vị trí thuận tiện di chuyển tham quan và ăn uống.`
            : cat === 'restaurant'
              ? `${poi.name} — địa điểm ăn uống địa phương tại ${finalAddress}, thuận đường dừng chân trong lịch trình.`
              : `${poi.name} — điểm tham quan, khám phá văn hóa & cảnh quan địa phương tại ${finalAddress}.`;

        await pool.query(
          `UPDATE places
           SET name = $1,
               address = $2,
               summary = $3,
               description = $3,
               latitude = $4,
               longitude = $5,
               location = ST_SetSRID(ST_MakePoint($5, $4), 4326),
               catalog_metadata = COALESCE(catalog_metadata, '{}'::jsonb) || jsonb_build_object(
                 'isCuratedReal', true,
                 'osmVerified', true,
                 'osmMatchType', 'osm_direct_poi',
                 'distanceFromCityCoreKm', $6::numeric
               ),
               updated_at = NOW()
           WHERE id = $7`,
          [poi.name, finalAddress, desc, Number(poi.lat.toFixed(6)), Number(poi.lon.toFixed(6)), distCore, rowId]
        );

        existingNames.add(fold(poi.name));
        addedByCat[cat]++;
        totalUpgraded++;
        if (cat === 'attraction') totalAttrAdded++;
        else if (cat === 'restaurant') totalRestAdded++;
        else totalHotelAdded++;
      }
    }

    console.log(
      `[${city}] osm=${elements.length} | real now: attr=${curCounts.attraction + addedByCat.attraction} (+${addedByCat.attraction}), rest=${curCounts.restaurant + addedByCat.restaurant} (+${addedByCat.restaurant}), hotel=${curCounts.hotel + addedByCat.hotel} (+${addedByCat.hotel})`
    );
    await sleep(250);
  }

  // Sync hotel_addresses & re-approve hotel_profiles
  const hotelSync = await pool.query(`
    UPDATE hotel_addresses ha
    SET full_address = p.address,
        latitude = p.latitude,
        longitude = p.longitude,
        coordinate_status = 'VERIFIED',
        coordinate_verified_at = NOW(),
        coordinate_evidence = 'OSM direct POI verified',
        updated_at = NOW()
    FROM places p
    WHERE ha.place_id = p.id
      AND p.category = 'hotel'
      AND (
        ha.full_address IS DISTINCT FROM p.address
        OR ABS(COALESCE(ha.latitude, 0) - COALESCE(p.latitude, 0)) > 0.00001
        OR ABS(COALESCE(ha.longitude, 0) - COALESCE(p.longitude, 0)) > 0.00001
      )
  `);

  const hotelApprove = await pool.query(`
    UPDATE hotel_profiles
    SET approved_content_version = content_version, updated_at = NOW()
    WHERE approved_content_version IS DISTINCT FROM content_version
  `);

  console.log('=== ENRICHMENT SUMMARY ===', {
    totalUpgraded,
    totalAttrAdded,
    totalRestAdded,
    totalHotelAdded,
    hotelAddressesSynced: hotelSync.rowCount,
    hotelProfilesReapproved: hotelApprove.rowCount,
  });

  await pool.end();
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
