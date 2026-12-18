import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import { Client } from 'pg';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

const PUBLIC_DIR = path.resolve(__dirname, '..', '..', '..', 'frontend', 'public');

function collectExistingPublicFiles(dir: string, base = ''): Set<string> {
  const result = new Set<string>();
  if (!fs.existsSync(dir)) return result;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const rel = `${base}/${entry.name}`;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      for (const f of collectExistingPublicFiles(full, rel)) result.add(f);
    } else {
      result.add(rel);
    }
  }
  return result;
}

const CITY_HERO_MAP: Record<string, string> = {
  'Đà Lạt': '/images/travel/da-lat-lake-1920.webp',
  'Đà Nẵng': '/images/travel/da-nang-1920.webp',
  'Hạ Long': '/images/travel/ha-long-1920.webp',
  'Hà Nội': '/images/travel/ha-noi-1920.webp',
  'Thành phố Hồ Chí Minh': '/images/travel/ho-chi-minh-1920.webp',
  'Hội An': '/images/travel/hoi-an-1920.webp',
  'Huế': '/images/travel/hue-1920.webp',
  'Nha Trang': '/images/travel/nha-trang-1920.webp',
  'Phú Quốc': '/images/travel/phu-quoc-1920.webp',
  'Quy Nhơn': '/images/travel/quy-nhon-coast-1600.webp',
  'Sa Pa': '/images/travel/sa-pa-1920.webp',
  'Vũng Tàu': '/images/travel/vung-tau-1920.webp',
};

const CITY_SECONDARY_MAP: Record<string, string[]> = {
  'Đà Lạt': ['/images/travel/da-lat-lake-1920.webp', '/images/travel/da-lat-lake-960.webp', '/images/travel/sa-pa-1920.webp'],
  'Đà Nẵng': ['/images/travel/da-nang-1920.webp', '/images/travel/hoi-an-1920.webp', '/images/travel/nha-trang-1920.webp'],
  'Hạ Long': ['/images/travel/ha-long-1920.webp', '/images/travel/nha-trang-1920.webp', '/images/travel/phu-quoc-1920.webp'],
  'Hà Nội': ['/images/travel/ha-noi-1920.webp', '/images/travel/hue-1920.webp', '/images/travel/hoi-an-1920.webp'],
  'Thành phố Hồ Chí Minh': ['/images/travel/ho-chi-minh-1920.webp', '/images/travel/da-nang-1920.webp', '/images/travel/vung-tau-1920.webp'],
  'Hội An': ['/images/travel/hoi-an-1920.webp', '/images/travel/da-nang-1920.webp', '/images/travel/hue-1920.webp'],
  'Huế': ['/images/travel/hue-1920.webp', '/images/travel/hoi-an-1920.webp', '/images/travel/ha-noi-1920.webp'],
  'Nha Trang': ['/images/travel/nha-trang-1920.webp', '/images/travel/quy-nhon-coast-1600.webp', '/images/travel/phu-quoc-1920.webp'],
  'Phú Quốc': ['/images/travel/phu-quoc-1920.webp', '/images/travel/nha-trang-1920.webp', '/images/travel/vung-tau-1920.webp'],
  'Quy Nhơn': ['/images/travel/quy-nhon-coast-1600.webp', '/images/travel/nha-trang-1920.webp', '/images/travel/da-nang-1920.webp'],
  'Sa Pa': ['/images/travel/sa-pa-1920.webp', '/images/travel/da-lat-lake-1920.webp', '/images/travel/ha-noi-1920.webp'],
  'Vũng Tàu': ['/images/travel/vung-tau-1920.webp', '/images/travel/nha-trang-1920.webp', '/images/travel/phu-quoc-1920.webp'],
};

const VENUE_INTERIORS = [
  '/images/travel/interior-cozy-1600.webp',
  '/images/travel/interior-modern-1600.webp',
  '/images/travel/interior-aria-02-1600.webp',
  '/images/travel/interior-aria-03-1600.webp',
  '/images/travel/interior-aria-04-1600.webp',
  '/images/travel/interior-aria-09-1600.webp',
  '/images/travel/interior-drake-1600.webp',
  '/images/travel/interior-lobby-1600.webp',
  '/images/travel/interior-london-1600.webp',
  '/images/travel/interior-palace-1600.webp',
  '/images/travel/interior-riff-1600.webp',
  '/images/travel/interior-royal-1600.webp',
];

// Curated verified Unsplash Vietnamese dining & restaurant photography (fast CDN, reliable)
const FOOD_PHOTOS = [
  'https://images.unsplash.com/photo-1555396273-367ea4eb4db5?auto=format&fit=crop&w=900&q=80',
  'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=900&q=80',
  'https://images.unsplash.com/photo-1504674900247-0877df9cc836?auto=format&fit=crop&w=900&q=80',
  'https://images.unsplash.com/photo-1540189549336-e6e99c3679fe?auto=format&fit=crop&w=900&q=80',
  'https://images.unsplash.com/photo-1565299624946-b28f40a0ae38?auto=format&fit=crop&w=900&q=80',
  'https://images.unsplash.com/photo-1559339352-11d035aa65de?auto=format&fit=crop&w=900&q=80',
  'https://images.unsplash.com/photo-1552566626-52f8b828add9?auto=format&fit=crop&w=900&q=80',
  'https://images.unsplash.com/photo-1414235077428-338989a2e8c0?auto=format&fit=crop&w=900&q=80',
  'https://images.unsplash.com/photo-1544025162-d76694265947?auto=format&fit=crop&w=900&q=80',
  'https://images.unsplash.com/photo-1555939594-58d7cb561ad1?auto=format&fit=crop&w=900&q=80',
  'https://images.unsplash.com/photo-1534422298391-e4f8c172dddb?auto=format&fit=crop&w=900&q=80',
  'https://images.unsplash.com/photo-1569058242253-92a9c755a0ec?auto=format&fit=crop&w=900&q=80',
];

function isValidImageUrl(url: unknown, existingLocal: Set<string>): url is string {
  if (typeof url !== 'string' || !url.trim()) return false;
  const trimmed = url.trim();
  if (trimmed.startsWith('/uploads/')) return true;
  if (trimmed.startsWith('/images/')) return existingLocal.has(trimmed);
  if (/^https?:\/\//i.test(trimmed)) return true;
  if (trimmed.startsWith('data:image/')) return true;
  return false;
}

function buildPoolForPlace(city: string, category: string, idx: number): string[] {
  const cityHero = CITY_HERO_MAP[city] || '/images/travel/da-nang-1920.webp';
  const citySecondary = CITY_SECONDARY_MAP[city] || [cityHero];
  const interiorA = VENUE_INTERIORS[idx % VENUE_INTERIORS.length];
  const interiorB = VENUE_INTERIORS[(idx + 3) % VENUE_INTERIORS.length];
  const interiorC = VENUE_INTERIORS[(idx + 6) % VENUE_INTERIORS.length];
  const interiorD = VENUE_INTERIORS[(idx + 9) % VENUE_INTERIORS.length];

  if (category === 'restaurant') {
    const f1 = FOOD_PHOTOS[idx % FOOD_PHOTOS.length];
    const f2 = FOOD_PHOTOS[(idx + 2) % FOOD_PHOTOS.length];
    const f3 = FOOD_PHOTOS[(idx + 5) % FOOD_PHOTOS.length];
    return [f1, f2, f3, interiorA, cityHero, interiorB];
  }
  if (category === 'hotel') {
    return [interiorA, cityHero, interiorB, interiorC, interiorD, ...citySecondary];
  }
  // attraction / tour
  return [cityHero, ...citySecondary, interiorA, interiorB, '/images/travel/da-nang-1920.webp', '/images/travel/phu-quoc-1920.webp'];
}

async function main() {
  const existingLocal = collectExistingPublicFiles(PUBLIC_DIR);
  console.log(`Found ${existingLocal.size} local files in frontend/public`);

  const client = new Client({
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT || 5432),
    database: process.env.DB_NAME || 'travelgo_dev',
    user: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD || 'travelgo2026',
  });
  await client.connect();

  try {
    // 1. Fix & enrich ALL places (hotels, restaurants, attractions)
    const placesRes = await client.query<{
      id: string;
      city: string;
      category: string;
      hero_image: string | null;
      gallery_images: any;
    }>(`SELECT id, city, category, hero_image, gallery_images FROM places ORDER BY created_at ASC, id ASC`);

    let fixedPlaces = 0;
    let fixedBrokenHeroes = 0;

    for (let i = 0; i < placesRes.rows.length; i++) {
      const p = placesRes.rows[i];
      const pool = buildPoolForPlace(p.city, p.category, i);

      const heroValid = isValidImageUrl(p.hero_image, existingLocal);
      const nextHero = heroValid ? p.hero_image!.trim() : pool[0];

      const rawGallery = Array.isArray(p.gallery_images) ? p.gallery_images : [];
      const cleanGallery: string[] = [];
      const seen = new Set<string>();

      for (const img of rawGallery) {
        if (isValidImageUrl(img, existingLocal) && !seen.has(img.trim())) {
          seen.add(img.trim());
          cleanGallery.push(img.trim());
        }
      }

      // Ensure at least 5 valid distinct images in gallery_images
      for (const cand of [nextHero, ...pool]) {
        if (cleanGallery.length >= 5) break;
        if (!seen.has(cand)) {
          seen.add(cand);
          cleanGallery.push(cand);
        }
      }

      const changed =
        !heroValid ||
        cleanGallery.length !== rawGallery.length ||
        cleanGallery.some((u, idx) => rawGallery[idx] !== u);

      if (changed) {
        if (!heroValid) fixedBrokenHeroes++;
        await client.query(
          `UPDATE places SET hero_image = $1, gallery_images = $2::jsonb, updated_at = NOW() WHERE id = $3`,
          [nextHero, JSON.stringify(cleanGallery), p.id]
        );
        fixedPlaces++;
      }
    }

    // 2. Fix & enrich ALL tours (hero_image + gallery_images >= 5 + itinerary_days stop images)
    const toursRes = await client.query<{
      id: string;
      destination_city: string;
      hero_image: string | null;
      gallery_images: any;
      itinerary_days: any;
    }>(`SELECT id, destination_city, hero_image, gallery_images, itinerary_days FROM tours ORDER BY created_at ASC`);

    let fixedTours = 0;
    for (let i = 0; i < toursRes.rows.length; i++) {
      const t = toursRes.rows[i];
      const pool = buildPoolForPlace(t.destination_city, 'attraction', i);
      const heroValid = isValidImageUrl(t.hero_image, existingLocal);
      const nextHero = heroValid ? t.hero_image!.trim() : pool[0];

      const rawGallery = Array.isArray(t.gallery_images) ? t.gallery_images : [];
      const cleanGallery: string[] = [];
      const seen = new Set<string>();
      for (const img of rawGallery) {
        if (isValidImageUrl(img, existingLocal) && !seen.has(img.trim())) {
          seen.add(img.trim());
          cleanGallery.push(img.trim());
        }
      }
      for (const cand of [nextHero, ...pool]) {
        if (cleanGallery.length >= 5) break;
        if (!seen.has(cand)) {
          seen.add(cand);
          cleanGallery.push(cand);
        }
      }

      // Also fix any invalid stop image inside itinerary_days
      let daysChanged = false;
      const days = Array.isArray(t.itinerary_days) ? t.itinerary_days : [];
      const fixedDays = days.map((d: any) => {
        if (!Array.isArray(d.schedule)) return d;
        const nextSchedule = d.schedule.map((s: any, sIdx: number) => {
          if (s.image && !isValidImageUrl(s.image, existingLocal)) {
            daysChanged = true;
            return { ...s, image: pool[sIdx % pool.length] };
          }
          return s;
        });
        return { ...d, schedule: nextSchedule };
      });

      if (!heroValid || daysChanged || cleanGallery.length !== rawGallery.length || cleanGallery.some((u, idx) => rawGallery[idx] !== u)) {
        await client.query(
          `UPDATE tours SET hero_image = $1, gallery_images = $2::jsonb, itinerary_days = $3::jsonb, updated_at = NOW() WHERE id = $4`,
          [nextHero, JSON.stringify(cleanGallery), JSON.stringify(fixedDays), t.id]
        );
        fixedTours++;
      }
    }

    // 3. Verify counts
    const check = await client.query(`
      SELECT
        count(*) AS total_places,
        count(*) FILTER (WHERE hero_image IS NULL OR hero_image = '') AS empty_hero,
        count(*) FILTER (WHERE jsonb_array_length(gallery_images) < 5) AS under_5_gallery
      FROM places WHERE status = 'APPROVED'
    `);

    console.log(`Fixed places: ${fixedPlaces} (broken heroes repaired: ${fixedBrokenHeroes})`);
    console.log(`Fixed tours: ${fixedTours}`);
    console.log('Verification:', check.rows[0]);
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
