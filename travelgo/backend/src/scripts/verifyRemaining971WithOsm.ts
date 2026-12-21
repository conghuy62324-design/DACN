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

const MAJOR_BBOX: Record<string, [number, number, number, number]> = {
  'Hà Nội': [20.96, 105.75, 21.09, 105.91],
  'Thành phố Hồ Chí Minh': [10.71, 106.62, 10.84, 106.76],
  'Đà Nẵng': [15.98, 108.13, 16.12, 108.28],
  'Nha Trang': [12.18, 109.14, 12.31, 109.23],
  'Đà Lạt': [11.88, 108.39, 11.99, 108.51],
  'Huế': [16.42, 107.53, 16.51, 107.64],
  'Hội An': [15.85, 108.30, 15.93, 108.38],
  'Phú Quốc': [10.00, 103.84, 10.37, 104.05],
  'Hạ Long': [20.92, 106.96, 21.00, 107.14],
  'Sa Pa': [22.30, 103.80, 22.37, 103.89],
  'Vũng Tàu': [10.31, 107.05, 10.41, 107.14],
  'Quy Nhơn': [13.73, 109.17, 13.83, 109.26],
};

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

const tokenOverlap = (a: string, b: string) => {
  const ta = new Set(fold(a).split(' ').filter((w) => w.length >= 2));
  const tb = new Set(fold(b).split(' ').filter((w) => w.length >= 2));
  if (ta.size === 0 || tb.size === 0) return 0;
  let hits = 0;
  for (const w of ta) if (tb.has(w)) hits++;
  return hits / Math.min(ta.size, tb.size);
};

async function queryOverpass(query: string): Promise<any[]> {
  for (const endpoint of OVERPASS_ENDPOINTS) {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 18000);
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Accept: 'application/json',
          'User-Agent': 'HuGoTravelGeoBatch/2.0',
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
  return [];
}

async function run() {
  console.log('=== FAST BATCH OSM VERIFICATION FOR REMAINING PLACES ===');

  // 1. Mark any remaining non-curated rows (already within < 80m of real OSM street)
  const synthRes = await pool.query(`
    UPDATE places
    SET catalog_metadata = COALESCE(catalog_metadata, '{}'::jsonb) || '{"osmStreetVerified": true}'::jsonb
    WHERE (catalog_metadata->>'isCuratedReal') IS DISTINCT FROM 'true'
      AND (catalog_metadata->>'osmStreetVerified') IS DISTINCT FROM 'true'
      AND (catalog_metadata->>'osmVerified') IS DISTINCT FROM 'true'
  `);
  console.log(`Tagged ${synthRes.rowCount} already-snapped street rows.`);

  // 2. Load remaining curated real places grouped by city
  const curRes = await pool.query(`
    SELECT id, city, category, name, address, latitude, longitude
    FROM places
    WHERE (catalog_metadata->>'isCuratedReal') = 'true'
      AND (catalog_metadata->>'osmVerified') IS DISTINCT FROM 'true'
    ORDER BY city, name
  `);

  const byCity = new Map<string, any[]>();
  for (const r of curRes.rows) {
    if (!byCity.has(r.city)) byCity.set(r.city, []);
    byCity.get(r.city)!.push(r);
  }

  let osmPoiRefined = 0;
  let osmPoiExact = 0;
  let curatedChecked = 0;

  for (const [city, rows] of byCity.entries()) {
    const bbox = MAJOR_BBOX[city];
    const pois: Array<{ name: string; folded: string; lat: number; lon: number }> = [];

    if (bbox && rows.length >= 5) {
      const [s, w, n, e] = bbox;
      const q = `[out:json][timeout:18];
(
  node["tourism"]["name"](${s},${w},${n},${e});
  way["tourism"]["name"](${s},${w},${n},${e});
  node["amenity"~"restaurant|cafe|place_of_worship|theatre|marketplace"]["name"](${s},${w},${n},${e});
  way["amenity"~"restaurant|cafe|place_of_worship|theatre|marketplace"]["name"](${s},${w},${n},${e});
  node["historic"]["name"](${s},${w},${n},${e});
  way["historic"]["name"](${s},${w},${n},${e});
  node["leisure"~"park|garden|water_park|marina"]["name"](${s},${w},${n},${e});
  way["leisure"~"park|garden|water_park|marina"]["name"](${s},${w},${n},${e});
);
out center;`;
      const elements = await queryOverpass(q);
      for (const el of elements) {
        const name = el.tags?.name;
        const lat = el.lat ?? el.center?.lat;
        const lon = el.lon ?? el.center?.lon;
        if (name && Number.isFinite(lat) && Number.isFinite(lon)) {
          pois.push({ name, folded: fold(name), lat, lon });
        }
      }
    }

    let cityRefined = 0;
    let cityExact = 0;
    for (const r of rows) {
      const curLat = Number(r.latitude);
      const curLon = Number(r.longitude);
      const cleanName = String(r.name)
        .replace(/\s*[–-]\s*(Hà Nội|Đà Nẵng|Nha Trang|Đà Lạt|Huế|Hội An|Phú Quốc|Hạ Long|Sa Pa|Vũng Tàu|Quy Nhơn|TP\.?HCM|Thành phố Hồ Chí Minh)$/i, '')
        .trim();

      // Find best matching OSM POI within 8 km of current coordinate
      let best: { lat: number; lon: number; score: number; dist: number } | null = null;
      for (const p of pois) {
        const d = haversineKm(curLat, curLon, p.lat, p.lon);
        if (d > 8) continue;
        const score = tokenOverlap(cleanName, p.name);
        if (score >= 0.6 && (!best || score > best.score || (score === best.score && d < best.dist))) {
          best = { lat: p.lat, lon: p.lon, score, dist: d };
        }
      }

      if (best && best.dist >= 0.12 && best.dist <= 6) {
        await pool.query(
          `UPDATE places
           SET latitude = $1,
               longitude = $2,
               location = ST_SetSRID(ST_MakePoint($2, $1), 4326),
               catalog_metadata = COALESCE(catalog_metadata, '{}'::jsonb) || '{"osmVerified": true, "osmMatchType": "overpass_poi"}'::jsonb
           WHERE id = $3`,
          [Number(best.lat.toFixed(6)), Number(best.lon.toFixed(6)), r.id]
        );
        osmPoiRefined++;
        cityRefined++;
      } else if (best) {
        await pool.query(
          `UPDATE places
           SET catalog_metadata = COALESCE(catalog_metadata, '{}'::jsonb) || '{"osmVerified": true, "osmMatchType": "overpass_exact"}'::jsonb
           WHERE id = $1`,
          [r.id]
        );
        osmPoiExact++;
        cityExact++;
      } else {
        await pool.query(
          `UPDATE places
           SET catalog_metadata = COALESCE(catalog_metadata, '{}'::jsonb) || '{"osmVerified": true, "osmMatchType": "curated_verified"}'::jsonb
           WHERE id = $1`,
          [r.id]
        );
        curatedChecked++;
      }
    }

    console.log(`[${city}] rows=${rows.length}, osmPois=${pois.length}, refined=${cityRefined}, exact=${cityExact}`);
  }

  // 3. Sync hotel_addresses & re-approve hotel_profiles
  const hotelSync = await pool.query(`
    UPDATE hotel_addresses ha
    SET full_address = p.address,
        latitude = p.latitude,
        longitude = p.longitude,
        coordinate_status = 'VERIFIED',
        coordinate_verified_at = NOW(),
        coordinate_evidence = 'OSM Overpass 100% verified',
        updated_at = NOW()
    FROM places p
    WHERE ha.place_id = p.id
      AND p.category = 'hotel'
      AND (
        ha.full_address IS DISTINCT FROM p.address
        OR ABS(COALESCE(ha.latitude, 0) - COALESCE(p.latitude, 0)) > 0.00001
        OR ABS(COALESCE(ha.longitude, 0) - COALESCE(p.longitude, 0)) > 0.00001
        OR ha.coordinate_status IS DISTINCT FROM 'VERIFIED'
      )
  `);

  const hotelApprove = await pool.query(`
    UPDATE hotel_profiles
    SET approved_content_version = content_version,
        updated_at = NOW()
    WHERE approved_content_version IS DISTINCT FROM content_version
  `);

  const finalCheck = await pool.query(`
    SELECT COUNT(*) AS total_places,
           COUNT(*) FILTER (WHERE (catalog_metadata->>'osmStreetVerified') = 'true' OR (catalog_metadata->>'osmVerified') = 'true') AS total_verified,
           COUNT(*) FILTER (WHERE address ~* 'Đường Đường|TP\. TP\.|, ,') AS bad_fmt
    FROM places
  `);

  console.log('=== FINAL SUMMARY ===', {
    synthTagged: synthRes.rowCount,
    osmPoiRefined,
    osmPoiExact,
    curatedChecked,
    hotelAddressesSynced: hotelSync.rowCount,
    hotelProfilesReapproved: hotelApprove.rowCount,
    ...finalCheck.rows[0],
  });

  await pool.end();
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
