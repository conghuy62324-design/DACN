import crypto from 'node:crypto';
import path from 'node:path';
import dotenv from 'dotenv';
import { Client } from 'pg';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

function detUuid(key: string): string {
  const h = crypto.createHash('sha256').update('hugo-reviews-v1:' + key).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

const REVIEWER_NAMES = [
  'Nguyễn Minh Anh',
  'Trần Quốc Bảo',
  'Lê Thảo Vy',
  'Phạm Đức Huy',
  'Võ Ngọc Lan',
  'Hoàng Gia Khánh',
  'Đặng Thu Hà',
  'Bùi Tuấn Kiệt',
  'Ngô Thanh Trúc',
  'Đỗ Hải Đăng',
];

const HOTEL_COMMENTS = [
  (name: string, city: string) => ({
    rating: 5,
    s: 5, p: 5, l: 5, e: 5,
    comment: `Phòng nghỉ tại ${name} rất sạch sẽ, thoáng mát và đúng như hình ảnh. Nhân viên lễ tân hỗ trợ nhận phòng nhanh, nhiệt tình gợi ý nhiều quán ăn ngon ở ${city}. Gia đình mình rất hài lòng và chắc chắn sẽ quay lại.`,
  }),
  (name: string, city: string) => ({
    rating: 5,
    s: 5, p: 4, l: 5, e: 5,
    comment: `Vị trí cực kỳ thuận tiện để di chuyển tham quan các điểm nổi tiếng tại ${city}. Bữa sáng buffet đa dạng, đồ ăn nóng hổi, giường ngủ êm ái và cách âm tốt.`,
  }),
  (name: string, _city: string) => ({
    rating: 4,
    s: 4, p: 5, l: 5, e: 4,
    comment: `Trải nghiệm rất ổn trong tầm giá tại ${name}. Không gian yên tĩnh, Wi-Fi mạnh, tiện nghi trong phòng đầy đủ. Giờ cao điểm cuối tuần thang máy hơi đông một chút nhưng nhân viên xử lý rất chu đáo.`,
  }),
  (name: string, city: string) => ({
    rating: 5,
    s: 5, p: 5, l: 4, e: 5,
    comment: `Chuyến đi ${city} lần này thật trọn vẹn nhờ chọn đúng nơi ở. View từ ban công buổi sáng rất đẹp, không khí trong lành, dọn phòng mỗi ngày gọn gàng.`,
  }),
];

const RESTAURANT_COMMENTS = [
  (name: string, city: string) => ({
    rating: 5,
    s: 5, p: 5, l: 5, e: 5,
    comment: `Đồ ăn tại ${name} lên nhanh, nóng hổi và giữ đúng hương vị đặc trưng của ${city}. Giá cả niêm yết rõ ràng, không gian sạch sẽ, rất đáng thử khi ghé chơi.`,
  }),
  (name: string, _city: string) => ({
    rating: 4,
    s: 4, p: 4, l: 5, e: 5,
    comment: `Món ăn tươi ngon, nêm nếm vừa miệng, khẩu phần đầy đặn phù hợp đi nhóm bạn hoặc gia đình. Nhân viên phục vụ thân thiện, chu đáo.`,
  }),
  (name: string, city: string) => ({
    rating: 5,
    s: 5, p: 4, l: 5, e: 5,
    comment: `Một trong những quán ăn mình ưng ý nhất trong chuyến du lịch ${city}. Nguyên liệu tươi, không gian thoáng đãng, nhất định sẽ giới thiệu cho bạn bè.`,
  }),
];

const ATTRACTION_COMMENTS = [
  (name: string, city: string) => ({
    rating: 5,
    s: 5, p: 5, l: 5, e: 5,
    comment: `${name} là điểm đến không thể bỏ qua khi tới ${city}. Cảnh quan đẹp, không gian rộng rãi, nên đi vào buổi sáng sớm hoặc chiều mát để chụp ảnh đẹp nhất.`,
  }),
  (name: string, _city: string) => ({
    rating: 4,
    s: 4, p: 5, l: 5, e: 4,
    comment: `Trải nghiệm tham quan ${name} rất thú vị và nhiều kiến thức văn hóa bổ ích. Đường đi thuận tiện, có bảng chỉ dẫn rõ ràng và nhiều góc check-in ấn tượng.`,
  }),
];

const TOUR_COMMENTS = [
  (title: string, city: string) => ({
    rating: 5,
    s: 5, p: 5, l: 5, e: 5,
    comment: `Lịch trình tour "${title}" sắp xếp rất hợp lý, không bị chạy show quá gấp. Hướng dẫn viên am hiểu văn hóa ${city}, nhiệt tình hỗ trợ chụp ảnh và chăm sóc đoàn suốt chuyến đi.`,
  }),
  (title: string, city: string) => ({
    rating: 5,
    s: 5, p: 4, l: 5, e: 5,
    comment: `Xe đưa đón đời mới chạy êm, khách sạn và các bữa ăn trong tour đều chất lượng hơn mong đợi. Gia đình có người lớn tuổi và trẻ nhỏ đi ${city} rất thoải mái.`,
  }),
  (_title: string, city: string) => ({
    rating: 4,
    s: 4, p: 5, l: 5, e: 4,
    comment: `Tour tổ chức chuyên nghiệp, đón trả đúng giờ, giá trọn gói minh bạch không phát sinh chi phí ẩn. Rất phù hợp cho ai đi ${city} lần đầu muốn tối ưu thời gian.`,
  }),
];

async function main() {
  const client = new Client({
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT || 5432),
    user: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD || 'travelgo2026',
    database: process.env.DB_NAME || 'travelgo_dev',
  });
  await client.connect();

  // 1. Repair hotel_profiles: set published_snapshot + Vietnamese-friendly policy keys + approve content_version
  const stdPolicies = JSON.stringify({
    general: 'Xuất trình CCCD hoặc Hộ chiếu hợp lệ khi làm thủ tục nhận phòng. Giờ yên tĩnh sau 22:00.',
    children: 'Miễn phí cho trẻ em dưới 6 tuổi ngủ chung giường với bố mẹ.',
    pets: 'Không cho phép mang theo thú cưng.',
    smoking: 'Toàn bộ phòng nghỉ là phòng không hút thuốc.',
  });
  await client.query(
    `UPDATE hotel_profiles
        SET policies = $1::jsonb,
            published_snapshot = jsonb_build_object(
              'profile',
              jsonb_build_object(
                'checkInTime', to_char(check_in_time, 'HH24:MI:SS'),
                'checkOutTime', to_char(check_out_time, 'HH24:MI:SS')
              )
            )`,
    [stdPolicies]
  );
  await client.query(`UPDATE hotel_profiles SET approved_content_version = content_version`);
  console.log('Repaired hotel_profiles published_snapshot, policies, and approved_content_version.');

  // 2. Repair tours.itinerary_days to ensure { day, title, description, places } structure
  const toursRes = await client.query(`SELECT id, title, destination_city, itinerary_days FROM tours`);
  for (const tour of toursRes.rows) {
    const days = Array.isArray(tour.itinerary_days) ? tour.itinerary_days : [];
    const normalized = days.map((d: any, idx: number) => {
      const acts: string[] = Array.isArray(d.activities) ? d.activities : [];
      const places: string[] = Array.isArray(d.places) && d.places.length
        ? d.places
        : acts.length
          ? acts.map((a) => a.replace(/^(Tham quan|Khám phá|Check-in|Vui chơi|Tắm biển|Ngắm hoàng hôn|Thưởng thức)\s+/i, '').slice(0, 60))
          : [tour.destination_city];
      const description = typeof d.description === 'string' && d.description.trim()
        ? d.description
        : acts.length
          ? acts.join('. ') + '.'
          : `Khám phá các điểm đến nổi bật tại ${tour.destination_city}.`;
      return {
        day: Number(d.day || idx + 1),
        title: d.title || `Ngày ${idx + 1}: Khám phá ${tour.destination_city}`,
        description,
        places,
      };
    });
    if (normalized.length > 0) {
      await client.query(`UPDATE tours SET itinerary_days = $1::jsonb WHERE id = $2`, [JSON.stringify(normalized), tour.id]);
    }
  }
  console.log(`Repaired itinerary_days structure for ${toursRes.rows.length} tours.`);

  // 3. Ensure seeded customer users have valid phone numbers for checkout prefill
  await client.query(`UPDATE users SET phone = '0905123456' WHERE email = 'customer.a@hugotravel.vn' AND (phone IS NULL OR trim(phone) = '')`);
  await client.query(`UPDATE users SET phone = '0918654321' WHERE email = 'customer.b@hugotravel.vn' AND (phone IS NULL OR trim(phone) = '')`);

  const usersRes = await client.query(`SELECT id, email, full_name FROM users WHERE email IN ('customer.a@hugotravel.vn', 'customer.b@hugotravel.vn') ORDER BY email`);
  const customerA = usersRes.rows[0];
  const customerB = usersRes.rows[1] || customerA;

  // 4. Seed Reviews for ALL Places (Hotels, Restaurants, Attractions)
  const placesRes = await client.query(`SELECT id, business_id, name, slug, category, city, price_from FROM places WHERE status = 'APPROVED' ORDER BY category, slug`);
  let placeReviewCount = 0;

  for (let pIdx = 0; pIdx < placesRes.rows.length; pIdx++) {
    const place = placesRes.rows[pIdx];
    const templates = place.category === 'hotel'
      ? HOTEL_COMMENTS
      : place.category === 'restaurant'
        ? RESTAURANT_COMMENTS
        : ATTRACTION_COMMENTS;

    const countToCreate = place.category === 'hotel' ? 4 : place.category === 'restaurant' ? 3 : 2;
    for (let i = 0; i < countToCreate; i++) {
      const tpl = templates[i % templates.length](place.name, place.city);
      const reviewId = detUuid(`review:place:${place.id}:${i}`);
      const reviewerName = REVIEWER_NAMES[(pIdx * 3 + i) % REVIEWER_NAMES.length];
      const daysAgo = 3 + ((pIdx * 5 + i * 7) % 45);
      const createdAt = new Date(Date.now() - daysAgo * 86400000).toISOString();

      let bookingId: string | null = null;
      let verificationStatus: 'VERIFIED' | 'UNVERIFIED' = 'UNVERIFIED';
      let verifiedAt: string | null = null;
      let userId: string | null = i % 2 === 0 ? customerA?.id : customerB?.id;

      // For the first review of each hotel/restaurant with a business_id, create a COMPLETED booking so it shows "Lưu trú đã xác minh"
      if (i === 0 && (place.category === 'hotel' || place.category === 'restaurant') && place.business_id && customerA) {
        const bId = detUuid(`booking:verified:${place.id}`);
        const bCode = `HG-VR-${place.id.slice(0, 6).toUpperCase()}`;
        await client.query(
          `INSERT INTO bookings(
             id, booking_code, user_id, business_id, place_id, service_type, service_id, service_name,
             customer_name, customer_email, customer_phone, booking_date, return_date,
             adults_count, children_count, quantity, unit_price, total_amount, discount_amount,
             payment_status, booking_status
           ) VALUES ($1,$2,$3,$4,$5::uuid,$6,$5::text,$7,$8,$9,'0905123456','2026-11-10','2026-11-12',2,0,1,$10,$10,0,'paid','COMPLETED')
           ON CONFLICT (id) DO NOTHING`,
          [bId, bCode, customerA.id, place.business_id, place.id, place.category, place.name, reviewerName, customerA.email, Number(place.price_from || 500000)]
        );
        bookingId = bId;
        verificationStatus = 'VERIFIED';
        verifiedAt = createdAt;
        userId = customerA.id;
      }

      await client.query(
        `INSERT INTO reviews(
           id, target_type, target_id, user_id, user_name, rating,
           rating_service, rating_price, rating_location, rating_experience,
           comment, booking_id, verification_status, verified_at,
           moderation_status, source, environment, criteria_provided, ai_usage_allowed, created_at
         ) VALUES ($1,'place',$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'PUBLISHED','CUSTOMER_SUBMISSION','development','{"service":true,"price":true,"location":true,"experience":true}'::jsonb,true,$14)
         ON CONFLICT (id) DO NOTHING`,
        [
          reviewId, place.id, userId, reviewerName, tpl.rating,
          tpl.s, tpl.p, tpl.l, tpl.e,
          tpl.comment, bookingId, verificationStatus, verifiedAt, createdAt,
        ]
      );
      placeReviewCount++;
    }
  }

  // Sync places rating, review_count, bayesian_rating from real PUBLISHED reviews
  await client.query(
    `UPDATE places p
        SET review_count = sub.cnt,
            rating = ROUND(sub.avg_rating::numeric, 2),
            bayesian_rating = ROUND((((sub.cnt * sub.avg_rating) + (10 * 4.2)) / (sub.cnt + 10))::numeric, 2)
       FROM (
         SELECT target_id::uuid AS pid, COUNT(*)::int AS cnt, AVG(rating)::float AS avg_rating
           FROM reviews
          WHERE target_type = 'place' AND moderation_status = 'PUBLISHED'
          GROUP BY target_id
       ) sub
      WHERE p.id = sub.pid`
  );
  console.log(`Seeded ${placeReviewCount} place reviews (hotels, restaurants, attractions) and synced Bayesian ratings.`);

  // 5. Seed Reviews for ALL Tours
  let tourReviewCount = 0;
  for (let tIdx = 0; tIdx < toursRes.rows.length; tIdx++) {
    const tour = toursRes.rows[tIdx];
    for (let i = 0; i < 3; i++) {
      const tpl = TOUR_COMMENTS[i % TOUR_COMMENTS.length](tour.title, tour.destination_city);
      const reviewId = detUuid(`review:tour:${tour.id}:${i}`);
      const reviewerName = REVIEWER_NAMES[(tIdx * 2 + i + 1) % REVIEWER_NAMES.length];
      const daysAgo = 2 + ((tIdx * 4 + i * 6) % 40);
      const createdAt = new Date(Date.now() - daysAgo * 86400000).toISOString();
      const userId = i % 2 === 0 ? customerA?.id : customerB?.id;

      await client.query(
        `INSERT INTO reviews(
           id, target_type, target_id, user_id, user_name, rating,
           rating_service, rating_price, rating_location, rating_experience,
           comment, booking_id, verification_status, verified_at,
           moderation_status, source, environment, criteria_provided, ai_usage_allowed, created_at
         ) VALUES ($1,'tour',$2,$3,$4,$5,$6,$7,$8,$9,$10,NULL,'UNVERIFIED',NULL,'PUBLISHED','CUSTOMER_SUBMISSION','development','{"service":true,"price":true,"location":true,"experience":true}'::jsonb,true,$11)
         ON CONFLICT (id) DO NOTHING`,
        [
          reviewId, tour.id, userId, reviewerName, tpl.rating,
          tpl.s, tpl.p, tpl.l, tpl.e,
          tpl.comment, createdAt,
        ]
      );
      tourReviewCount++;
    }
  }

  // Sync tours rating & review_count
  await client.query(
    `UPDATE tours t
        SET review_count = sub.cnt,
            rating = ROUND(sub.avg_rating::numeric, 2)
       FROM (
         SELECT target_id::uuid AS tid, COUNT(*)::int AS cnt, AVG(rating)::float AS avg_rating
           FROM reviews
          WHERE target_type = 'tour' AND moderation_status = 'PUBLISHED'
          GROUP BY target_id
       ) sub
      WHERE t.id = sub.tid`
  );
  console.log(`Seeded ${tourReviewCount} tour reviews and synced tour ratings.`);

  await client.end();
  console.log('ALL REPAIRS AND REVIEWS COMPLETED!');
}

main().catch((err) => {
  console.error('Repair/review seed failed:', err);
  process.exit(1);
});
