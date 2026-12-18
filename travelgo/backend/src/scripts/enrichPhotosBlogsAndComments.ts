import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import dotenv from 'dotenv';
import { Client } from 'pg';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

const MEDIA_DIR = process.env.HOTEL_MEDIA_DIR || path.resolve(process.cwd(), 'storage', 'hotel-media');
const PUBLIC_IMAGES_DIR = path.resolve(process.cwd(), '../frontend/public/images/travel');
const SHARED_OWNER_UUID = '00000000-0000-4000-8000-000000000001';

function detUuid(key: string): string {
  const h = crypto.createHash('sha256').update('hugo-enrich-v2:' + key).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

const ALL_DEST_PHOTOS = [
  'phu-quoc-960.webp',
  'da-lat-lake-960.webp',
  'nha-trang-960.webp',
  'quy-nhon-coast-960.webp',
  'da-nang-960.webp',
  'hoi-an-960.webp',
  'hue-960.webp',
  'ha-long-960.webp',
  'ha-noi-960.webp',
  'ho-chi-minh-960.webp',
  'sa-pa-960.webp',
  'vung-tau-960.webp',
];

const ALL_INTERIOR_PHOTOS = [
  'interior-palace-960.webp',
  'interior-royal-960.webp',
  'interior-lobby-960.webp',
  'interior-modern-960.webp',
  'interior-cozy-960.webp',
  'interior-drake-960.webp',
  'interior-london-960.webp',
  'interior-riff-960.webp',
  'interior-aria-02-960.webp',
  'interior-aria-03-960.webp',
  'interior-aria-04-960.webp',
  'interior-aria-09-960.webp',
];

const CITY_HERO_MAP: Record<string, string> = {
  'Phú Quốc': 'phu-quoc-960.webp',
  'Đà Lạt': 'da-lat-lake-960.webp',
  'Nha Trang': 'nha-trang-960.webp',
  'Quy Nhơn': 'quy-nhon-coast-960.webp',
  'Đà Nẵng': 'da-nang-960.webp',
  'Hội An': 'hoi-an-960.webp',
  'Huế': 'hue-960.webp',
  'Hạ Long': 'ha-long-960.webp',
  'Hà Nội': 'ha-noi-960.webp',
  'Thành phố Hồ Chí Minh': 'ho-chi-minh-960.webp',
  'TP. Hồ Chí Minh': 'ho-chi-minh-960.webp',
  'Sa Pa': 'sa-pa-960.webp',
  'Vũng Tàu': 'vung-tau-960.webp',
};

const COASTAL_POOL = ['phu-quoc-960.webp', 'nha-trang-960.webp', 'da-nang-960.webp', 'quy-nhon-coast-960.webp', 'vung-tau-960.webp', 'ha-long-960.webp'];
const HIGHLAND_POOL = ['da-lat-lake-960.webp', 'sa-pa-960.webp', 'hue-960.webp', 'hoi-an-960.webp', 'ha-noi-960.webp', 'ha-long-960.webp'];
const HERITAGE_POOL = ['hue-960.webp', 'hoi-an-960.webp', 'ha-noi-960.webp', 'ho-chi-minh-960.webp', 'da-nang-960.webp', 'da-lat-lake-960.webp'];

function pickGalleryForPlace(city: string, category: string, idx: number, count: number): string[] {
  const hero = CITY_HERO_MAP[city] || 'da-nang-960.webp';
  const coastalCities = new Set(['Phú Quốc', 'Nha Trang', 'Quy Nhơn', 'Đà Nẵng', 'Vũng Tàu', 'Hạ Long']);
  const highlandCities = new Set(['Đà Lạt', 'Sa Pa']);

  let pool: string[];
  if (category === 'hotel') {
    pool = [hero, ...ALL_INTERIOR_PHOTOS];
  } else if (category === 'restaurant') {
    pool = [hero, ...ALL_INTERIOR_PHOTOS.slice(2, 10), ...(coastalCities.has(city) ? COASTAL_POOL : HERITAGE_POOL)];
  } else {
    const regional = coastalCities.has(city) ? COASTAL_POOL : highlandCities.has(city) ? HIGHLAND_POOL : HERITAGE_POOL;
    pool = [hero, ...regional, ...ALL_DEST_PHOTOS, ...ALL_INTERIOR_PHOTOS.slice(0, 4)];
  }

  const unique: string[] = [hero];
  const rotated = [...pool.slice(1).slice(idx % Math.max(1, pool.length - 1)), ...pool.slice(1).slice(0, idx % Math.max(1, pool.length - 1))];
  for (const f of rotated) {
    if (!unique.includes(f)) unique.push(f);
    if (unique.length >= count) break;
  }
  return unique.slice(0, count);
}

const REVIEWERS = [
  'Nguyễn Minh Quân', 'Trần Ngọc Hân', 'Lê Hoàng Phúc', 'Phạm Thu Thảo',
  'Võ Gia Bảo', 'Đặng Khánh Linh', 'Bùi Đức Anh', 'Hoàng Mai Phương',
  'Đỗ Thanh Tùng', 'Ngô Hải Yến', 'Dương Quang Huy', 'Vũ Bảo Trâm',
];

const EXTRA_BLOGS: Array<{
  slug: string;
  title: string;
  destination: string;
  duration: string;
  cost: string;
  cover: string;
  author: string;
  tags: string[];
}> = [
  {
    slug: 'ky-su-du-lich-nha-trang-tu-tuc-3n2d',
    title: 'Ký sự du lịch Nha Trang tự túc 3N2Đ: Lặn ngắm san hô & ăn sập phố biển',
    destination: 'Nha Trang',
    duration: '3 ngày 2 đêm',
    cost: '3.200.000đ - 4.800.000đ',
    cover: '/images/travel/nha-trang-960.webp',
    author: 'Nguyễn Dương Nguyên Thảo',
    tags: ['Nha Trang', 'Biển đảo', 'Tự túc', 'Ẩm thực'],
  },
  {
    slug: 'review-du-lich-sa-pa-3n2d-san-may-fansipan',
    title: 'Review du lịch Sa Pa 3N2Đ tự túc: Chinh phục Fansipan, bản Cát Cát & lẩu cá hồi',
    destination: 'Sa Pa',
    duration: '3 ngày 2 đêm',
    cost: '3.000.000đ - 4.500.000đ',
    cover: '/images/travel/sa-pa-960.webp',
    author: 'Trần Khánh Vy',
    tags: ['Sa Pa', 'Săn mây', 'Tây Bắc', 'Kinh nghiệm'],
  },
  {
    slug: 'cam-nang-vinh-ha-long-2n1d-du-thuyen-va-hai-san',
    title: 'Hành trình Vịnh Hạ Long 2N1Đ: Đi tàu thăm vịnh, leo đảo Ti Tốp & ăn chả mực giã tay',
    destination: 'Hạ Long',
    duration: '2 ngày 1 đêm',
    cost: '2.500.000đ - 4.200.000đ',
    cover: '/images/travel/ha-long-960.webp',
    author: 'Lê Minh Khôi',
    tags: ['Hạ Long', 'Di sản', 'Du thuyền', 'Hải sản'],
  },
  {
    slug: 'cuoi-tuan-du-lich-vung-tau-2n1d-an-gi-choi-gi',
    title: 'Đi Vũng Tàu cuối tuần 2N1Đ từ Sài Gòn: Lịch trình chi tiết, quán ngon & góc check-in đẹp',
    destination: 'Vũng Tàu',
    duration: '2 ngày 1 đêm',
    cost: '1.500.000đ - 2.600.000đ',
    cover: '/images/travel/vung-tau-960.webp',
    author: 'Phạm Nhật Minh',
    tags: ['Vũng Tàu', 'Cuối tuần', 'Hải sản', 'Check-in'],
  },
  {
    slug: 'kham-pha-sai-gon-2n1d-di-san-va-am-thuc-dem',
    title: 'Khám phá Sài Gòn 2N1Đ: Từ kiến trúc trăm tuổi Quận 1 đến thiên đường ẩm thực đêm',
    destination: 'Thành phố Hồ Chí Minh',
    duration: '2 ngày 1 đêm',
    cost: '1.800.000đ - 3.500.000đ',
    cover: '/images/travel/ho-chi-minh-960.webp',
    author: 'Võ Ngọc Bảo Hân',
    tags: ['TP. Hồ Chí Minh', 'Sài Gòn', 'Food Tour', 'Thành phố'],
  },
];

async function run() {
  const client = new Client({
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT || 5432),
    user: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD || 'travelgo2026',
    database: process.env.DB_NAME || 'travelgo_dev',
  });
  await client.connect();

  // Preload shared .webp assets for hotel_media (valid UUID path matching ImageStorageService regex)
  const allAssetNames = [...new Set([...ALL_DEST_PHOTOS, ...ALL_INTERIOR_PHOTOS])];
  const assetMeta = new Map<string, { storageKey: string; sizeBytes: number; checksum: string }>();
  for (const file of allAssetNames) {
    const bytes = await fs.readFile(path.join(PUBLIC_IMAGES_DIR, file));
    const checksum = crypto.createHash('sha256').update(bytes).digest('hex');
    const fileUuid = detUuid(`shared-webp:${file}`);
    const storageKey = `hotels/${SHARED_OWNER_UUID}/${fileUuid}.webp`;
    const dest = path.join(MEDIA_DIR, 'hotels', SHARED_OWNER_UUID, `${fileUuid}.webp`);
    await fs.mkdir(path.dirname(dest), { recursive: true });
    await fs.writeFile(dest, bytes);
    assetMeta.set(file, { storageKey, sizeBytes: bytes.length, checksum });
  }

  const custRes = await client.query(`SELECT id FROM users WHERE email = 'customer.a@hugotravel.vn' LIMIT 1`);
  const customerId = custRes.rows[0]?.id || null;

  // 1. Enrich ALL places: 10 photos for every hotel, 7 photos for every attraction & restaurant
  const placesRes = await client.query<{ id: string; name: string; city: string; category: string }>(
    `SELECT id, name, city, category FROM places WHERE status = 'APPROVED' ORDER BY city, category, name`
  );
  const hotelProfileRes = await client.query<{ place_id: string }>(`SELECT place_id FROM hotel_profiles`);
  const hotelProfileIds = new Set(hotelProfileRes.rows.map((r) => r.place_id));

  let hotelMediaAdded = 0;
  let placesGalleryUpdated = 0;

  for (let i = 0; i < placesRes.rows.length; i++) {
    const p = placesRes.rows[i];
    const targetCount = p.category === 'hotel' ? 10 : 7;
    const files = pickGalleryForPlace(p.city, p.category, i, targetCount);
    const urls = files.map((f) => `/images/travel/${f}`);

    await client.query(
      `UPDATE places SET gallery_images = $2::jsonb WHERE id = $1`,
      [p.id, JSON.stringify(urls)]
    );
    placesGalleryUpdated++;

    if (p.category === 'hotel' && hotelProfileIds.has(p.id)) {
      // Check how many hotel-level approved photos exist
      const existingMedia = await client.query<{ cnt: number }>(
        `SELECT count(*)::int AS cnt FROM hotel_media WHERE place_id = $1 AND room_type_id IS NULL AND status = 'APPROVED'`,
        [p.id]
      );
      const currentCount = existingMedia.rows[0]?.cnt || 0;
      if (currentCount < 10) {
        const captions = [
          'Toàn cảnh khuôn viên', 'Sảnh đón tiếp sang trọng', 'Phòng nghỉ hướng đẹp',
          'Không gian nội thất hiện đại', 'Khu vực hồ bơi & thư giãn', 'Phòng Suite rộng rãi',
          'Nhà hàng & buffet sáng', 'Góc ban công thoáng đãng', 'Khu vực tiếp khách & lounge', 'Không gian nghỉ dưỡng buổi tối',
        ];
        for (let pos = currentCount; pos < 10; pos++) {
          const f = files[pos % files.length];
          const meta = assetMeta.get(f)!;
          const mid = detUuid(`hm10:${p.id}:${pos}`);
          const ins = await client.query(
            `INSERT INTO hotel_media(
               id, place_id, room_type_id, storage_key, mime_type, size_bytes, checksum_sha256,
               rights, rights_evidence, status, position, alt_text
             ) VALUES ($1,$2,NULL,$3,'image/webp',$4,$5,'OWNED','TravelGo gallery asset','APPROVED',$6,$7)
             ON CONFLICT (id) DO NOTHING`,
            [mid, p.id, meta.storageKey, meta.sizeBytes, meta.checksum, pos, `${p.name} – ${captions[pos % captions.length]}`]
          );
          if (ins.rowCount) hotelMediaAdded++;
        }
      }
    }
  }

  // Re-approve hotel_profiles content_version after hotel_media trigger increments
  await client.query(`UPDATE hotel_profiles SET approved_content_version = content_version WHERE approved_content_version IS DISTINCT FROM content_version`);

  // 2. Ensure every place & every tour has 3–4 published reviews
  const existingPlaceRevCounts = await client.query<{ target_id: string; cnt: number }>(
    `SELECT target_id, count(*)::int AS cnt FROM reviews WHERE target_type = 'place' AND moderation_status = 'PUBLISHED' GROUP BY target_id`
  );
  const revCountMap = new Map(existingPlaceRevCounts.rows.map((r) => [r.target_id, r.cnt]));

  let extraReviewsAdded = 0;
  for (let i = 0; i < placesRes.rows.length; i++) {
    const p = placesRes.rows[i];
    const have = revCountMap.get(p.id) || 0;
    const want = 3 + (i % 2); // 3 or 4 reviews each
    for (let r = have; r < want; r++) {
      const reviewer = REVIEWERS[(i + r * 3) % REVIEWERS.length];
      const score = r % 3 === 2 ? 4 : 5;
      const comment =
        p.category === 'hotel'
          ? r === 2
            ? `Check-in tại ${p.name} nhanh gọn, phòng rộng và cách âm tốt. Vị trí ở ${p.city} rất tiện đi chơi buổi tối.`
            : `Nhân viên thân thiện, hồ bơi và khu ăn sáng sạch đẹp. Lần sau quay lại ${p.city} chắc chắn sẽ tiếp tục đặt ở đây!`
          : p.category === 'restaurant'
            ? r === 2
              ? `Đồ ăn tại ${p.name} đậm đà chuẩn vị ${p.city}, lên món nhanh dù quán khá đông vào giờ trưa.`
              : `Rất đáng thử khi ghé ${p.city}! Nguyên liệu tươi, không gian gọn gàng và phục vụ dễ thương.`
            : r === 2
              ? `Cảnh quan tại ${p.name} ngoài đời còn đẹp hơn ảnh, đi buổi sáng sớm mát mẻ và chụp hình cực kỳ ưng ý.`
              : `Điểm tham quan rất nổi bật ở ${p.city}, đường đi dễ tìm và có nhiều góc check-in đẹp cho cả gia đình.`;

      await client.query(
        `INSERT INTO reviews(
           id, target_type, target_id, user_id, user_name, rating,
           rating_service, rating_price, rating_location, rating_experience,
           comment, verification_status, moderation_status, source, environment, criteria_provided, ai_usage_allowed
         ) VALUES ($1,'place',$2,$3,$4,$5,$5,5,5,$5,$6,'UNVERIFIED','PUBLISHED','CUSTOMER_SUBMISSION','development','{"service":true,"price":true,"location":true,"experience":true}'::jsonb,true)
         ON CONFLICT (id) DO NOTHING`,
        [detUuid(`rev-extra:${p.id}:${r}`), p.id, customerId, reviewer, score, comment]
      );
      extraReviewsAdded++;
    }
  }

  // Ensure every tour has 4 published reviews
  const toursRes = await client.query<{ id: string; title: string; destination_city: string }>(
    `SELECT id, title, destination_city FROM tours WHERE status = 'APPROVED'`
  );
  const existingTourRev = await client.query<{ target_id: string; cnt: number }>(
    `SELECT target_id, count(*)::int AS cnt FROM reviews WHERE target_type = 'tour' AND moderation_status = 'PUBLISHED' GROUP BY target_id`
  );
  const tourRevMap = new Map(existingTourRev.rows.map((r) => [r.target_id, r.cnt]));
  for (let i = 0; i < toursRes.rows.length; i++) {
    const t = toursRes.rows[i];
    const have = tourRevMap.get(t.id) || 0;
    for (let r = have; r < 4; r++) {
      const reviewer = REVIEWERS[(i * 2 + r) % REVIEWERS.length];
      const comment = [
        `Lịch trình ${t.title} sắp xếp cực kỳ hợp lý, đi trọn các điểm nổi bật của ${t.destination_city} mà không bị vội vàng.`,
        `Các quán ăn gợi ý trong hành trình đều là quán ngon có thật ở ${t.destination_city}, trải nghiệm rất hài lòng!`,
        `Mình đã tham khảo lịch trình này cho nhóm 4 người, mọi điểm đều gần nhau dễ di chuyển, rất đáng lưu lại.`,
        `Cảnh đẹp, thời gian nghỉ ngơi cân đối, phù hợp cả gia đình có người lớn tuổi và trẻ nhỏ.`,
      ][r % 4];
      await client.query(
        `INSERT INTO reviews(
           id, target_type, target_id, user_id, user_name, rating,
           rating_service, rating_price, rating_location, rating_experience,
           comment, verification_status, moderation_status, source, environment, criteria_provided, ai_usage_allowed
         ) VALUES ($1,'tour',$2,$3,$4,5,5,5,5,5,$5,'UNVERIFIED','PUBLISHED','CUSTOMER_SUBMISSION','development','{"service":true,"price":true,"location":true,"experience":true}'::jsonb,true)
         ON CONFLICT (id) DO NOTHING`,
        [detUuid(`rev-tour:${t.id}:${r}`), t.id, customerId, reviewer, comment]
      );
      extraReviewsAdded++;
    }
  }

  // 3. Create blog_comments table for persistent blog comments (3-4 per blog post)
  await client.query(`
    CREATE TABLE IF NOT EXISTS blog_comments (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      blog_id UUID NOT NULL REFERENCES blog_posts(id) ON DELETE CASCADE,
      user_id UUID REFERENCES users(id) ON DELETE SET NULL,
      user_name VARCHAR(120) NOT NULL,
      comment TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);
  await client.query(`CREATE INDEX IF NOT EXISTS idx_blog_comments_blog_id ON blog_comments(blog_id, created_at DESC)`);

  // Insert extra blog posts so all 12 destinations are covered
  for (const eb of EXTRA_BLOGS) {
    await client.query(
      `INSERT INTO blog_posts(
         id, title, slug, excerpt, content, destination_name, author_id, author_name,
         cover_image, cost_estimate, trip_duration, tags, likes_count, is_featured, status
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::jsonb,48,true,'APPROVED')
       ON CONFLICT (slug) DO NOTHING`,
      [
        detUuid(`blog:${eb.slug}`), eb.title, eb.slug,
        `Chia sẻ chi tiết hành trình tự túc ${eb.duration} tại ${eb.destination}: lịch trình từng ngày, khách sạn đẹp, quán ăn ngon có thật và mẹo tiết kiệm chi phí.`,
        'Đang cập nhật...', eb.destination, customerId, eb.author,
        eb.cover, eb.cost, eb.duration, JSON.stringify(eb.tags),
      ]
    );
  }

  // 4. Enrich EVERY blog_post with rich Gody.vn-style multi-day diary content referencing REAL places in PostgreSQL!
  const allBlogs = await client.query<{ id: string; title: string; destination_name: string; trip_duration: string; cost_estimate: string }>(
    `SELECT id, title, destination_name, trip_duration, cost_estimate FROM blog_posts WHERE status = 'APPROVED'`
  );

  let blogsEnriched = 0;
  let blogCommentsAdded = 0;

  for (let bIdx = 0; bIdx < allBlogs.rows.length; bIdx++) {
    const b = allBlogs.rows[bIdx];
    const city = b.destination_name;
    const cityAttractions = placesRes.rows.filter((p) => p.category === 'attraction' && p.city === city);
    const cityRestaurants = placesRes.rows.filter((p) => p.category === 'restaurant' && p.city === city);
    const cityHotels = placesRes.rows.filter((p) => p.category === 'hotel' && p.city === city);

    const h1 = cityHotels[0]?.name || `khách sạn trung tâm ${city}`;
    const h2 = cityHotels[1]?.name || `khu nghỉ dưỡng tại ${city}`;
    const r1 = cityRestaurants[0]?.name || `quán đặc sản địa phương ${city}`;
    const r2 = cityRestaurants[1]?.name || `nhà hàng bản địa ${city}`;
    const r3 = cityRestaurants[2]?.name || `quán ăn đêm nổi tiếng ${city}`;
    const a1 = cityAttractions[0]?.name || `điểm tham quan trung tâm ${city}`;
    const a2 = cityAttractions[1]?.name || `thắng cảnh nổi tiếng ${city}`;
    const a3 = cityAttractions[2]?.name || `khu du lịch sinh thái ${city}`;
    const a4 = cityAttractions[3]?.name || `địa điểm check-in hoàng hôn ${city}`;
    const a5 = cityAttractions[4]?.name || `di tích văn hóa ${city}`;
    const a6 = cityAttractions[5]?.name || `chợ địa phương ${city}`;

    const is2Day = /2\s*ngày|24\s*giờ|2N1Đ/i.test(b.trip_duration || b.title);
    const diaryContent = [
      `Hành trình tự túc khám phá ${city} (${b.trip_duration || '3 ngày 2 đêm'}). Chia sẻ lại toàn bộ trải nghiệm thực tế chuyến đi của mình dành cho các bạn thích tự do giờ giấc, ăn uống đúng quán bản địa và khám phá trọn vẹn những góc đẹp nhất tại ${city}.`,
      `Chào mọi người! Mình chọn đi tự túc thay vì đi theo đoàn đông để chủ động thời gian chụp ảnh và nghỉ ngơi. Về chỗ ở, nhóm mình đặt phòng tại ${h1} (nếu đi cùng gia đình hoặc muốn không gian rộng hơn thì ${h2} cũng rất đáng cân nhắc). Phòng ốc sạch đẹp, vị trí cực kỳ thuận tiện để di chuyển tới các điểm tham quan lẫn khu ăn uống buổi tối.`,
      `✨ Ngày 1: Nhận phòng – Khám phá ${a1} & ${a2}\nSáng sớm vừa đặt chân tới ${city}, việc đầu tiên là gửi hành lý tại ${h1}, thuê xe máy hoặc đặt xe công nghệ rồi ghé ngay ${r1} để nạp năng lượng. Hương vị đậm đà chuẩn bản địa, phục vụ nhanh và không gian thoáng mát.\nĐầu giờ chiều, tụi mình bắt đầu di chuyển tới ${a1}. Khung cảnh ngoài đời thực sự rất ấn tượng, ánh nắng buổi chiều chụp hình cực kỳ trong trẻo. Sau đó tiếp tục ghé ${a2} để dạo bộ và đón hoàng hôn. Tối về trung tâm, cả nhóm thưởng thức bữa tối no nê tại ${r2} rồi dạo phố đêm tận hưởng không khí nhộn nhịp của ${city}.`,
      `✨ Ngày 2: Trải nghiệm trọn vẹn ${a3}, ${a4} & ẩm thực địa phương\nNgày thứ 2 là ngày đi nhiều nhất nhưng cũng vui nhất! Sáng dậy sớm ăn sáng nhẹ rồi xuất phát đi ${a3} để tránh nắng và tránh đông khách. Đường đi khá dễ tìm, cảnh quan xanh mát và có rất nhiều góc sống ảo đẹp.\nBuổi trưa tụi mình dừng chân ăn trưa tại ${r3} – món nào cũng tươi ngon và vừa miệng. Chiều mát khoảng 15h30, cả nhóm ghé ${a4} để thư giãn, uống cà phê ngắm cảnh và ghi lại những bức ảnh kỷ niệm đẹp nhất chuyến đi.`,
      ...(is2Day
        ? []
        : [
            `✨ Ngày 3: Tham quan ${a5}, mua đặc sản tại ${a6} & kết thúc hành trình\nBuổi sáng ngày cuối mình chọn nhịp đi nhẹ nhàng: nhâm nhi cà phê sáng, ghé thăm ${a5} để tìm hiểu thêm về văn hóa – lịch sử địa phương, sau đó tạt qua ${a6} mua ít đặc sản làm quà cho gia đình và đồng nghiệp trước khi quay về khách sạn làm thủ tục trả phòng.`,
          ]),
      `💡 Kinh nghiệm & Lưu ý nhỏ cho chuyến đi ${city}:\n• Nên đặt phòng trước ít nhất 1–2 tuần nếu đi vào cuối tuần hoặc mùa cao điểm để giữ được hạng phòng đẹp giá tốt.\n• Nên gom các địa điểm cùng tuyến đường vào cùng 1 buổi (bạn có thể bấm nút "Sao chép thành tour cá nhân" bên dưới để HuGo Planner tự tối ưu lộ trình theo bản đồ).\n• Tổng chi phí thực tế cả nhóm tham khảo khoảng ${b.cost_estimate || '3.000.000đ – 4.500.000đ'}/người (chưa tính vé máy bay), rất hợp lý cho một chuyến đi vừa vui vừa chất lượng!`,
    ].join('\n\n');

    await client.query(
      `UPDATE blog_posts SET content = $2, updated_at = now() WHERE id = $1`,
      [b.id, diaryContent]
    );
    blogsEnriched++;

    // Seed 4 realistic comments per blog post
    const existCmt = await client.query<{ cnt: number }>(`SELECT count(*)::int AS cnt FROM blog_comments WHERE blog_id = $1`, [b.id]);
    const haveCmt = existCmt.rows[0]?.cnt || 0;
    const commentTemplates = [
      `Bài review ${city} quá chi tiết và có tâm luôn! Tuần sau nhóm mình cũng đi tự túc, lưu ngay lịch trình ghé ${a1} với quán ${r1} mới được.`,
      `Cảm ơn bạn đã chia sẻ kinh nghiệm thực tế. Mình vừa đi ${city} tháng trước, công nhận ${a2} buổi chiều đẹp xuất sắc và đồ ăn ở ${r2} rất vừa miệng!`,
      `Cho mình hỏi đi ${city} tầm cuối năm thời tiết có dễ chịu không ạ? Nhóm mình có 2 bé nhỏ định ở ${h1} giống bạn gợi ý luôn.`,
      `Mình thích nhất phần gợi ý gom điểm theo từng ngày, đọc dễ hình dung hẳn. Đã bấm sao chép sang HuGo Planner để chỉnh lại ngày đi cho gia đình!`,
    ];
    for (let c = haveCmt; c < 4; c++) {
      const reviewer = REVIEWERS[(bIdx * 3 + c) % REVIEWERS.length];
      await client.query(
        `INSERT INTO blog_comments(id, blog_id, user_id, user_name, comment, created_at)
         VALUES ($1, $2, $3, $4, $5, now() - ($6 || ' days')::interval)
         ON CONFLICT (id) DO NOTHING`,
        [detUuid(`blog-cmt:${b.id}:${c}`), b.id, customerId, reviewer, commentTemplates[c], String(12 - c * 3)]
      );
      blogCommentsAdded++;
    }
  }

  console.log(
    `DONE! Updated ${placesGalleryUpdated} places galleries (10 photos/hotel, 7 photos/landmark), added ${hotelMediaAdded} hotel_media rows, ${extraReviewsAdded} place/tour reviews, enriched ${blogsEnriched} Gody-style blogs, and seeded ${blogCommentsAdded} blog comments.`
  );
  await client.end();
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
