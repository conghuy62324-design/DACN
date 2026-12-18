import crypto from 'node:crypto';
import path from 'node:path';
import dotenv from 'dotenv';
import { Client } from 'pg';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

const CITY_TO_LOCATION_ID: Record<string, string> = {
  'Hà Nội': '01',
  'Hạ Long': '22',
  'Sa Pa': 'destination:sa-pa',
  'Huế': '46',
  'Đà Nẵng': '48',
  'Hội An': 'destination:hoi-an',
  'Quy Nhơn': 'destination:quy-nhon',
  'Nha Trang': 'destination:nha-trang',
  'Đà Lạt': 'destination:da-lat',
  'Thành phố Hồ Chí Minh': '79',
  'Vũng Tàu': 'destination:vung-tau',
  'Phú Quốc': 'destination:phu-quoc',
};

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

    for (const [city, locationId] of Object.entries(CITY_TO_LOCATION_ID)) {
      const stays = await client.query(`SELECT name, COALESCE(catalog_metadata->>'accommodationType', 'hotel') AS accommodation_type, price_from, rating FROM places WHERE status='APPROVED' AND city=$1 AND category='hotel' ORDER BY bayesian_rating DESC, review_count DESC`, [city]);
      const attrs = await client.query(`SELECT name, rating FROM places WHERE status='APPROVED' AND city=$1 AND category='attraction' ORDER BY bayesian_rating DESC, review_count DESC`, [city]);
      const rests = await client.query(`SELECT name, rating FROM places WHERE status='APPROVED' AND city=$1 AND category='restaurant' ORDER BY bayesian_rating DESC, review_count DESC`, [city]);
      const tours = await client.query(`SELECT title, duration_days, duration_nights, price_vnd FROM tours WHERE status='APPROVED' AND destination_city=$1 ORDER BY review_count DESC, rating DESC`, [city]);
      const blogs = await client.query(`SELECT title FROM blog_posts WHERE status='APPROVED' AND destination_name ILIKE $1 ORDER BY likes_count DESC LIMIT 10`, [`%${city}%`]);
      const comm = await client.query(`SELECT title FROM community_posts WHERE destination_name ILIKE $1 ORDER BY likes_count DESC LIMIT 8`, [`%${city}%`]);

      const byType: Record<string, string[]> = {};
      for (const s of stays.rows) {
        const k = s.accommodation_type || 'hotel';
        if (!byType[k]) byType[k] = [];
        byType[k].push(s.name);
      }

      const typeSummary = Object.entries(byType)
        .map(([k, list]) => `${k} (${list.length}: ${list.slice(0, 4).join(', ')})`)
        .join('; ');

      const rawContent =
        `Tổng hợp toàn bộ dữ liệu HuGo Travel tại ${city}: ` +
        `${stays.rows.length} cơ sở lưu trú (${typeSummary}). ` +
        `${attrs.rows.length} địa danh: ${attrs.rows.slice(0, 10).map((a: any) => a.name).join(', ')}. ` +
        `${rests.rows.length} quán ăn: ${rests.rows.slice(0, 6).map((r: any) => r.name).join(', ')}. ` +
        `${tours.rows.length} tour có lịch trình 6-7 điểm/ngày & bản đồ (${tours.rows.slice(0, 4).map((t: any) => t.title).join('; ')}), ${blogs.rows.length}+ cẩm nang & ${comm.rows.length}+ bài cộng đồng.`;
      const content = rawContent.slice(0, 880);

      const title = `Danh mục đầy đủ HuGo Travel tại ${city}`;
      const existing = await client.query(
        `SELECT id FROM verified_travel_knowledge WHERE location_id = $1 AND title = $2 LIMIT 1`,
        [locationId, title]
      );

      if (existing.rows.length) {
        await client.query(
          `UPDATE verified_travel_knowledge
           SET content = $1, status = 'APPROVED', public_use = true, version = version + 1, reviewed_at = NOW(), updated_at = NOW()
           WHERE id = $2`,
          [content, existing.rows[0].id]
        );
      } else {
        await client.query(
          `INSERT INTO verified_travel_knowledge (id, location_id, topic, title, content, source_type, source_url, provenance, status, public_use, version, reviewed_by, reviewed_at, created_at, updated_at)
           VALUES ($1, $2, 'overview', $3, $4, 'OFFICIAL', 'https://hugotravel.vn/destinations', $6::jsonb, 'APPROVED', true, 1, $5, NOW(), NOW(), NOW())`,
          [crypto.randomUUID(), locationId, title, content, reviewerId, JSON.stringify({ source: 'HUGO_CATALOG_FULL_SYNC_2026', city })]
        );
      }
    }

    console.log('Synced verified_travel_knowledge catalog_digest for all 12 destinations!');
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
