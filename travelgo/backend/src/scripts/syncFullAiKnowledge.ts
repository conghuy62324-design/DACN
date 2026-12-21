import crypto from 'node:crypto';
import path from 'node:path';
import dotenv from 'dotenv';
import { Client } from 'pg';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

const CITY_TO_LOCATION_ID: Record<string, string> = {
  'Hà Nội': '01',
  'Cao Bằng': '04',
  'Tuyên Quang': '08',
  'Điện Biên': '11',
  'Lai Châu': '12',
  'Sơn La': '14',
  'Sa Pa': 'destination:sa-pa',
  'Thái Nguyên': '19',
  'Lạng Sơn': '20',
  'Hạ Long': '22',
  'Bắc Ninh': '24',
  'Phú Thọ': '25',
  'Hải Phòng': '31',
  'Hưng Yên': '33',
  'Ninh Bình': '37',
  'Thanh Hóa': '38',
  'Nghệ An': '40',
  'Hà Tĩnh': '42',
  'Quảng Trị': '44',
  'Huế': '46',
  'Đà Nẵng': '48',
  'Hội An': 'destination:hoi-an',
  'Quảng Ngãi': '51',
  'Quy Nhơn': 'destination:quy-nhon',
  'Nha Trang': 'destination:nha-trang',
  'Đắk Lắk': '66',
  'Đà Lạt': 'destination:da-lat',
  'Đồng Nai': '75',
  'Thành phố Hồ Chí Minh': '79',
  'Vũng Tàu': 'destination:vung-tau',
  'Tây Ninh': '80',
  'Đồng Tháp': '82',
  'Vĩnh Long': '86',
  'Phú Quốc': 'destination:phu-quoc',
  'Cần Thơ': '92',
  'Cà Mau': '96',
};

async function upsertKnowledge(
  client: Client,
  locationId: string,
  topic: string,
  title: string,
  content: string,
  reviewerId: string | null,
  city: string
) {
  const safeContent = content.slice(0, 880);
  const existing = await client.query(
    `SELECT id FROM verified_travel_knowledge WHERE location_id = $1 AND title = $2 LIMIT 1`,
    [locationId, title]
  );

  if (existing.rows.length) {
    await client.query(
      `UPDATE verified_travel_knowledge
       SET topic = $1, content = $2, status = 'APPROVED', public_use = true, version = version + 1, reviewed_at = NOW(), updated_at = NOW()
       WHERE id = $3`,
      [topic, safeContent, existing.rows[0].id]
    );
  } else {
    await client.query(
      `INSERT INTO verified_travel_knowledge (id, location_id, topic, title, content, source_type, source_url, provenance, status, public_use, version, reviewed_by, reviewed_at, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, 'OFFICIAL', 'https://hugotravel.vn/destinations', $7::jsonb, 'APPROVED', true, 1, $6, NOW(), NOW(), NOW())`,
      [
        crypto.randomUUID(),
        locationId,
        topic,
        title,
        safeContent,
        reviewerId,
        JSON.stringify({ source: 'HUGO_CATALOG_FULL_SYNC_2026', city, topic }),
      ]
    );
  }
}

async function main() {
  const client = new Client({
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT || 5432),
    database: process.env.DB_NAME || 'travelgo_dev',
    user: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD || 'travelgo2026',
  });
  await client.connect();

  try {
    const [adminRow] = (await client.query(`SELECT id FROM users WHERE email = 'admin@hugotravel.vn' LIMIT 1`)).rows;
    const reviewerId = adminRow?.id || null;

    // Ensure all published reviews are AI-eligible and queue review_insight_jobs for fresh learning
    await client.query(`UPDATE reviews SET ai_usage_allowed = true WHERE moderation_status = 'PUBLISHED' AND ai_usage_allowed = false`);
    await client.query(`
      INSERT INTO review_insight_jobs(place_id, revision, processed_revision, updated_at)
      SELECT id, 1, 0, NOW() FROM places WHERE status = 'APPROVED'
      ON CONFLICT (place_id) DO UPDATE SET revision = review_insight_jobs.revision + 1, updated_at = NOW()
    `);

    for (const [city, locationId] of Object.entries(CITY_TO_LOCATION_ID)) {
      const stays = await client.query(
        `SELECT name, address, COALESCE(catalog_metadata->>'accommodationType', 'hotel') AS accommodation_type, price_from, rating, review_count
         FROM places WHERE status='APPROVED' AND city=$1 AND category='hotel'
         ORDER BY COALESCE((catalog_metadata->>'isCuratedReal')::boolean, false) DESC,
                  (COALESCE((catalog_metadata->>'distanceFromCityCoreKm')::numeric, 0) <= 25) DESC,
                  bayesian_rating DESC, review_count DESC`,
        [city]
      );
      const attrs = await client.query(
        `SELECT name, address, price_from, rating, review_count,
                COALESCE((catalog_metadata->>'distanceFromCityCoreKm')::numeric, 0) AS dist_km
         FROM places WHERE status='APPROVED' AND city=$1 AND category='attraction'
         ORDER BY COALESCE((catalog_metadata->>'isCuratedReal')::boolean, false) DESC,
                  (COALESCE((catalog_metadata->>'distanceFromCityCoreKm')::numeric, 0) <= 25) DESC,
                  bayesian_rating DESC, review_count DESC`,
        [city]
      );
      const rests = await client.query(
        `SELECT name, address, price_from, rating, review_count
         FROM places WHERE status='APPROVED' AND city=$1 AND category='restaurant'
         ORDER BY COALESCE((catalog_metadata->>'isCuratedReal')::boolean, false) DESC,
                  (COALESCE((catalog_metadata->>'distanceFromCityCoreKm')::numeric, 0) <= 25) DESC,
                  bayesian_rating DESC, review_count DESC`,
        [city]
      );
      const tours = await client.query(
        `SELECT title, duration_days, duration_nights, price_vnd FROM tours WHERE status='APPROVED' AND destination_city=$1 ORDER BY review_count DESC, rating DESC`,
        [city]
      );
      const blogs = await client.query(`SELECT title FROM blog_posts WHERE status='APPROVED' AND destination_name ILIKE $1 ORDER BY likes_count DESC LIMIT 10`, [`%${city}%`]);
      const comm = await client.query(`SELECT title FROM community_posts WHERE destination_name ILIKE $1 ORDER BY likes_count DESC LIMIT 8`, [`%${city}%`]);

      const byType: Record<string, string[]> = {};
      for (const s of stays.rows) {
        const k = s.accommodation_type || 'hotel';
        if (!byType[k]) byType[k] = [];
        byType[k].push(s.name);
      }
      const typeSummary = Object.entries(byType)
        .map(([k, list]) => `${k} (${list.length})`)
        .join(', ');

      // 1. Overview digest
      await upsertKnowledge(
        client,
        locationId,
        'overview',
        `Danh mục đầy đủ HuGo Travel tại ${city}`,
        `Tổng hợp dữ liệu đã xác minh địa chỉ & tọa độ đất liền tại ${city}: ` +
          `${stays.rows.length} cơ sở lưu trú (${typeSummary}), ` +
          `${attrs.rows.length} điểm tham quan vui chơi, ` +
          `${rests.rows.length} nhà hàng quán ăn ngon, ` +
          `${tours.rows.length} tour có bản đồ & lịch trình, ${blogs.rows.length}+ cẩm nang & ${comm.rows.length}+ bài cộng đồng.`,
        reviewerId,
        city
      );

      // 2. Top Attractions & Landmarks digest
      const topAttrs = attrs.rows
        .slice(0, 12)
        .map((a: any) => `${a.name} (${Number(a.rating || 4.5).toFixed(1)}★, ${a.address})`)
        .join('; ');
      await upsertKnowledge(
        client,
        locationId,
        'experience',
        `Điểm tham quan & vui chơi nổi bật tại ${city}`,
        `Gợi ý ${attrs.rows.length} điểm tham quan & ăn chơi chuẩn địa chỉ tại ${city}. Nổi bật nhất: ${topAttrs}.`,
        reviewerId,
        city
      );

      // 3. Top Food & Restaurants digest
      const topRests = rests.rows
        .slice(0, 12)
        .map((r: any) => `${r.name} (${Number(r.rating || 4.6).toFixed(1)}★, ~${Math.round(Number(r.price_from || 100000) / 1000)}k, ${r.address})`)
        .join('; ');
      await upsertKnowledge(
        client,
        locationId,
        'culture',
        `Quán ăn ngon & đặc sản nên thử tại ${city}`,
        `Hệ thống có ${rests.rows.length} nhà hàng & quán đặc sản tại ${city} kèm đánh giá thực tế. Quán ngon tiêu biểu: ${topRests}.`,
        reviewerId,
        city
      );

      // 4. Top Hotels & Stays digest
      const topStays = stays.rows
        .slice(0, 10)
        .map((s: any) => `${s.name} (${Number(s.rating || 4.6).toFixed(1)}★, từ ${Math.round(Number(s.price_from || 800000) / 1000)}k/đêm, ${s.address})`)
        .join('; ');
      await upsertKnowledge(
        client,
        locationId,
        'cost',
        `Khách sạn, resort & homestay uy tín tại ${city}`,
        `Hệ thống có ${stays.rows.length} nơi lưu trú đặt phòng trực tiếp tại ${city}. Tiêu biểu: ${topStays}.`,
        reviewerId,
        city
      );
    }

    const totalVtk = await client.query(`SELECT COUNT(*) AS cnt FROM verified_travel_knowledge WHERE status = 'APPROVED' AND public_use = true`);
    const totalRev = await client.query(`SELECT COUNT(*) AS cnt FROM reviews WHERE moderation_status = 'PUBLISHED' AND ai_usage_allowed = true`);
    console.log(`Synced AI Knowledge! Approved verified_travel_knowledge=${totalVtk.rows[0].cnt}, AI-ready published reviews=${totalRev.rows[0].cnt}`);
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
