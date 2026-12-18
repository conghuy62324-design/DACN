import crypto from 'node:crypto';
import dotenv from 'dotenv';
import { Client } from 'pg';

dotenv.config();

const detUuid = (seed: string): string => {
  const h = crypto.createHash('sha256').update(seed).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
};

async function run() {
  const client = new Client({
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT || 5432),
    user: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD || 'travelgo2026',
    database: process.env.DB_NAME || 'travelgo_dev',
  });
  await client.connect();

  const adminRow = await client.query<{ id: string }>(`SELECT id FROM users WHERE email = 'admin@hugotravel.vn' LIMIT 1`);
  const actorId = adminRow.rows[0]?.id;
  if (!actorId) throw new Error('Admin user not found');

  // Pick 6 real eligible hotels for featured_hotels section
  const hotRows = await client.query<{ id: string }>(
    `SELECT p.id
     FROM places p
     JOIN hotel_profiles h ON h.place_id = p.id
     JOIN businesses b ON b.id = h.business_id
     WHERE p.status = 'APPROVED'
       AND b.status = 'ACTIVE'
       AND h.approved_content_version = h.content_version
       AND COALESCE(p.catalog_metadata->>'source','') <> 'DEMO'
       AND COALESCE(p.catalog_metadata->>'testOnly','false') <> 'true'
     ORDER BY p.rating DESC, p.review_count DESC
     LIMIT 6`
  );
  const featuredIds = hotRows.rows.map((r) => r.id);

  async function upsertDoc(kind: 'SETTINGS' | 'SECTION', key: string, pos: number, content: Record<string, any>) {
    const existing = await client.query<{ id: string }>(`SELECT id FROM cms_documents WHERE kind = $1 AND key = $2`, [kind, key]);
    if (existing.rows.length > 0) return;
    const id = detUuid(`cms:${kind}:${key}`);
    await client.query('BEGIN');
    try {
      await client.query(
        `INSERT INTO cms_documents(id, kind, key, status, version, published_version, position, published_position, updated_at)
         VALUES ($1, $2, $3, 'PUBLISHED', 1, 1, $4, $4, NOW())`,
        [id, kind, key, pos]
      );
      await client.query(
        `INSERT INTO cms_revisions(document_id, version, content, actor_user_id, reason, created_at)
         VALUES ($1, 1, $2::jsonb, $3, 'Khởi tạo dữ liệu mặc định HuGo Travel', NOW())`,
        [id, JSON.stringify(content), actorId]
      );
      if (kind === 'SECTION' && key === 'featured_hotels') {
        for (let i = 0; i < featuredIds.length; i++) {
          await client.query(
            `INSERT INTO cms_featured_hotels(document_id, version, place_id, position) VALUES ($1, 1, $2, $3) ON CONFLICT DO NOTHING`,
            [id, featuredIds[i], i]
          );
        }
      }
      await client.query('COMMIT');
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    }
  }

  // 1. Website Settings (fixes /admin/settings 404!)
  await upsertDoc('SETTINGS', 'public', 0, {
    siteName: 'HuGo Travel',
    tagline: 'Nền tảng du lịch thông minh & trợ lý AI Việt Nam',
    supportEmail: 'support@hugotravel.vn',
    supportPhone: '1900 6868',
    supportHours: '08:00 - 22:00 hàng ngày',
    address: 'Quận 1, Thành phố Hồ Chí Minh, Việt Nam',
    footerLinks: [
      { group: 'Khám phá', label: 'Khách sạn', href: '/hotels' },
      { group: 'Khám phá', label: 'Nhà hàng', href: '/restaurants' },
      { group: 'Khám phá', label: 'Điểm đến', href: '/explore' },
      { group: 'Cộng đồng', label: 'Cộng đồng du lịch', href: '/community' },
      { group: 'Cộng đồng', label: 'My Travel Map', href: '/travel-map' },
      { group: 'Cộng đồng', label: 'Cẩm nang du lịch', href: '/blog' },
    ],
    seo: {
      defaultTitle: 'HuGo Travel – Khám phá Việt Nam, Đặt khách sạn & Lập lịch trình AI',
      defaultDescription: 'Tìm khách sạn, quán ăn nổi tiếng, địa danh tham quan, cẩm nang du lịch và lập lịch trình tự động bằng AI tại 12 điểm đến Việt Nam.',
    },
    notice: {
      enabled: false,
      message: '',
    },
  });

  // 2. Homepage CMS Sections (fixes /admin/cms/sections and /admin/cms/featured-hotels 404!)
  const sections: Array<[string, Record<string, any>]> = [
    ['hero', { title: 'Banner đầu trang', description: 'Khối tìm kiếm nhanh điểm đến & khách sạn trên trang chủ.', enabled: true, config: {} }],
    ['search', { title: 'Thanh tìm kiếm khách sạn', description: 'Bộ lọc điểm đến, ngày nhận – trả phòng và số khách.', enabled: true, config: {} }],
    ['destinations', { title: 'Điểm đến nổi bật tại Việt Nam', description: '12 thành phố và vùng du lịch hấp dẫn nhất.', enabled: true, config: { limit: 12 } }],
    ['featured_hotels', { title: 'Khách sạn nổi bật', description: 'Các khách sạn & resort đánh giá cao được quản trị viên tuyển chọn.', enabled: true, config: { placeIds: featuredIds } }],
    ['tours', { title: 'Lịch trình & Tour gợi ý', description: 'Tour mẫu nhiều ngày kèm bản đồ trực quan và bình luận.', enabled: true, config: { limit: 6 } }],
    ['blogs', { title: 'Cẩm nang du lịch mới nhất', description: 'Nhật ký hành trình thực tế từ cộng đồng HuGo Travel.', enabled: true, config: { limit: 6 } }],
  ];
  for (let i = 0; i < sections.length; i++) {
    await upsertDoc('SECTION', sections[i][0], i, sections[i][1]);
  }

  console.log('SEEDED CMS & SETTINGS OK! featuredHotels:', featuredIds.length);
  await client.end();
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
