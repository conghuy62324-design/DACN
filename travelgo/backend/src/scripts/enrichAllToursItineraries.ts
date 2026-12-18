import path from 'node:path';
import dotenv from 'dotenv';
import { Client } from 'pg';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

interface PlaceRow {
  id: string;
  name: string;
  category: string;
  city: string;
  address: string | null;
  summary: string | null;
  latitude: number;
  longitude: number;
  hero_image: string | null;
}

interface TourRow {
  id: string;
  slug: string;
  title: string;
  departure_city: string;
  destination_city: string;
  duration_days: number;
  itinerary_days: any[];
}

const DAY_THEMES = [
  (city: string) => `Khởi hành đến ${city} – Check-in biểu tượng & Ẩm thực đặc sản`,
  (city: string) => `Khám phá trọn vẹn danh thắng nổi bật & Thiên nhiên ${city}`,
  (city: string) => `Trải nghiệm văn hóa bản địa, làng nghề & Hoàng hôn ${city}`,
  (city: string) => `Hành trình khám phá điểm mới lạ & Thưởng ngoạn ${city}`,
  (city: string) => `Thư giãn sáng sớm, mua sắm đặc sản ${city} & Kết thúc hành trình`,
];

function cleanDayTitle(raw: string, dayNum: number, city: string, isLast: boolean, depCity: string): string {
  const stripped = String(raw || '').replace(/^\s*Ngày\s*\d+\s*[:–-]\s*/i, '').trim();
  if (stripped.length >= 12) return stripped;
  if (isLast && dayNum > 1) return `Điểm tham quan cuối – Mua quà đặc sản ${city} & Trở về ${depCity || 'điểm xuất phát'}`;
  return DAY_THEMES[(dayNum - 1) % (DAY_THEMES.length - 1)](city);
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
    const placesRes = await client.query<PlaceRow>(`
      SELECT id, name, category, city, address, summary,
             COALESCE(latitude, 0)::float AS latitude,
             COALESCE(longitude, 0)::float AS longitude,
             hero_image
      FROM places
      WHERE status = 'APPROVED' AND category IN ('attraction', 'restaurant', 'hotel')
      ORDER BY bayesian_rating DESC NULLS LAST, review_count DESC, name ASC
    `);

    const byCity: Record<string, { attractions: PlaceRow[]; restaurants: PlaceRow[]; hotels: PlaceRow[] }> = {};
    for (const p of placesRes.rows) {
      const key = p.city.trim();
      if (!byCity[key]) byCity[key] = { attractions: [], restaurants: [], hotels: [] };
      if (p.category === 'attraction') byCity[key].attractions.push(p);
      else if (p.category === 'restaurant') byCity[key].restaurants.push(p);
      else if (p.category === 'hotel') byCity[key].hotels.push(p);
    }

    const toursRes = await client.query<TourRow>(`
      SELECT id, slug, title, departure_city, destination_city, duration_days, itinerary_days
      FROM tours
      ORDER BY created_at ASC, id ASC
    `);

    let updatedCount = 0;

    for (let tIdx = 0; tIdx < toursRes.rows.length; tIdx++) {
      const tour = toursRes.rows[tIdx];
      const city = tour.destination_city.trim();
      const bucket = byCity[city];
      if (!bucket || bucket.attractions.length === 0) continue;

      const existingDays = Array.isArray(tour.itinerary_days) ? tour.itinerary_days : [];
      // Check if tour already has rich schedule (>= 5 stops per day) with real coordinates
      const alreadyRich =
        existingDays.length >= tour.duration_days &&
        existingDays.every(
          (d: any) =>
            Array.isArray(d.schedule) &&
            d.schedule.length >= 5 &&
            d.schedule.every((s: any) => typeof s.latitude === 'number' && typeof s.longitude === 'number')
        );

      // Even if an old curated tour had schedule without explicit lat/lng, enrich missing coords & bump to 6 stops, OR build full 6-7 stop days for all tours!
      if (alreadyRich) continue;

      const attractions = bucket.attractions;
      const restaurants = bucket.restaurants.length > 0 ? bucket.restaurants : attractions;
      const daysCount = Math.max(1, Number(tour.duration_days) || existingDays.length || 3);

      // Rotate starting offset per tour so every tour in the same city features a distinct curated route
      const attrBase = (tIdx * 7) % attractions.length;
      const restBase = (tIdx * 3) % restaurants.length;
      const usedAttrIds = new Set<string>();

      const pickAttr = (step: number): PlaceRow => {
        for (let k = 0; k < attractions.length; k++) {
          const cand = attractions[(attrBase + step + k) % attractions.length];
          if (!usedAttrIds.has(cand.id)) {
            usedAttrIds.add(cand.id);
            return cand;
          }
        }
        return attractions[(attrBase + step) % attractions.length];
      };

      const pickRest = (step: number): PlaceRow => restaurants[(restBase + step) % restaurants.length];

      const newDays: any[] = [];
      let attrCursor = 0;
      let restCursor = 0;

      for (let d = 1; d <= daysCount; d++) {
        const prevDay = existingDays[d - 1] || {};
        const isLastDay = d === daysCount;

        // If the original 13 curated tours already have custom schedule text, preserve their stops & attach real coordinates/images + ensure at least 6 stops
        if (Array.isArray(prevDay.schedule) && prevDay.schedule.length >= 3) {
          const enrichedSchedule = prevDay.schedule.map((slot: any, sIdx: number) => {
            const isFood = /ăn |bún |cơm |lẩu |hải sản|bánh |buffet|nhà hàng|ẩm thực|cà phê/i.test(`${slot.title} ${slot.detail}`);
            const matched = isFood ? pickRest(restCursor++) : pickAttr(attrCursor++);
            return {
              ...slot,
              endTime: slot.endTime || undefined,
              latitude: typeof slot.latitude === 'number' ? slot.latitude : matched.latitude,
              longitude: typeof slot.longitude === 'number' ? slot.longitude : matched.longitude,
              image: slot.image || matched.hero_image || undefined,
              placeId: slot.placeId || matched.id,
              location: slot.location || matched.address || city,
            };
          });
          // Add late-evening stop if curated day ends early and isn't departure day
          if (!isLastDay && enrichedSchedule.length < 6) {
            const eveningSpot = pickAttr(attrCursor++);
            enrichedSchedule.push({
              time: '20:30',
              endTime: '22:00',
              period: 'Tối',
              title: `Dạo tối & check-in ${eveningSpot.name}`,
              detail: eveningSpot.summary || `Tận hưởng không khí buổi tối sôi động và chụp ảnh lưu niệm tại ${eveningSpot.name}, ${city}.`,
              location: eveningSpot.address || `${eveningSpot.name}, ${city}`,
              latitude: eveningSpot.latitude,
              longitude: eveningSpot.longitude,
              image: eveningSpot.hero_image || undefined,
              placeId: eveningSpot.id,
              category: 'attraction',
            });
          }
          newDays.push({
            day: d,
            title: cleanDayTitle(prevDay.title, d, city, isLastDay, tour.departure_city),
            description: prevDay.description || `Hành trình ngày ${d} khám phá các điểm đến nổi bật và ẩm thực đặc trưng tại ${city}.`,
            places: Array.isArray(prevDay.places) && prevDay.places.length > 0
              ? prevDay.places
              : enrichedSchedule.map((s: any) => s.title),
            schedule: enrichedSchedule,
          });
          continue;
        }

        // Build rich 6-7 stop day (07:30 -> 22:00) using REAL attractions & restaurants in this city
        const breakfast = pickRest(restCursor++);
        const spot1 = pickAttr(attrCursor++);
        const spot2 = pickAttr(attrCursor++);
        const lunch = pickRest(restCursor++);
        const spot3 = pickAttr(attrCursor++);
        const spot4 = pickAttr(attrCursor++);
        const dinner = pickRest(restCursor++);
        const nightSpot = pickAttr(attrCursor++);

        const schedule = isLastDay && daysCount > 1
          ? [
              {
                time: '07:30',
                endTime: '08:30',
                period: 'Sáng',
                title: `Ăn sáng đặc sản tại ${breakfast.name}`,
                detail: breakfast.summary || `Khởi đầu ngày cuối nhẹ nhàng với bữa sáng chuẩn vị địa phương tại ${breakfast.name}.`,
                location: breakfast.address || city,
                latitude: breakfast.latitude,
                longitude: breakfast.longitude,
                image: breakfast.hero_image || undefined,
                placeId: breakfast.id,
                category: 'restaurant',
              },
              {
                time: '08:45',
                endTime: '10:30',
                period: 'Sáng',
                title: `Tham quan ${spot1.name}`,
                detail: spot1.summary || `Khám phá cảnh quan đặc sắc và chụp ảnh lưu niệm tại ${spot1.name}.`,
                location: spot1.address || city,
                latitude: spot1.latitude,
                longitude: spot1.longitude,
                image: spot1.hero_image || undefined,
                placeId: spot1.id,
                category: 'attraction',
              },
              {
                time: '10:45',
                endTime: '12:00',
                period: 'Sáng',
                title: `Check-in & mua đặc sản gần ${spot2.name}`,
                detail: spot2.summary || `Ghé thăm ${spot2.name}, tìm hiểu văn hóa địa phương và chọn mua đặc sản làm quà.`,
                location: spot2.address || city,
                latitude: spot2.latitude,
                longitude: spot2.longitude,
                image: spot2.hero_image || undefined,
                placeId: spot2.id,
                category: 'attraction',
              },
              {
                time: '12:15',
                endTime: '13:30',
                period: 'Trưa',
                title: `Dùng bữa trưa tại ${lunch.name}`,
                detail: lunch.summary || `Thưởng thức bữa trưa chia tay ${city} với các món đặc sản nổi tiếng tại ${lunch.name}.`,
                location: lunch.address || city,
                latitude: lunch.latitude,
                longitude: lunch.longitude,
                image: lunch.hero_image || undefined,
                placeId: lunch.id,
                category: 'restaurant',
              },
              {
                time: '14:00',
                endTime: '15:45',
                period: 'Chiều',
                title: `Dạo chơi điểm cuối tại ${spot3.name}`,
                detail: spot3.summary || `Tận hưởng không gian thư giãn cuối chuyến trước khi ra sân bay/nhà xe về lại ${tour.departure_city}.`,
                location: spot3.address || city,
                latitude: spot3.latitude,
                longitude: spot3.longitude,
                image: spot3.hero_image || undefined,
                placeId: spot3.id,
                category: 'attraction',
              },
              {
                time: '16:15',
                endTime: '18:00',
                period: 'Chiều',
                title: `Mua quà địa phương & Khởi hành về ${tour.departure_city}`,
                detail: `Xe và hướng dẫn viên đưa đoàn hoàn tất mua sắm quà lưu niệm, kết thúc hành trình đáng nhớ tại ${city}.`,
                location: `Trung tâm ${city}`,
                latitude: spot3.latitude + 0.004,
                longitude: spot3.longitude + 0.004,
                image: spot3.hero_image || undefined,
                category: 'attraction',
              },
            ]
          : [
              {
                time: '07:30',
                endTime: '08:30',
                period: 'Sáng',
                title: `Ăn sáng & Cà phê tại ${breakfast.name}`,
                detail: breakfast.summary || `Thưởng thức bữa sáng đặc trưng địa phương và nạp năng lượng cho ngày khám phá ${city}.`,
                location: breakfast.address || city,
                latitude: breakfast.latitude,
                longitude: breakfast.longitude,
                image: breakfast.hero_image || undefined,
                placeId: breakfast.id,
                category: 'restaurant',
              },
              {
                time: '08:45',
                endTime: '10:15',
                period: 'Sáng',
                title: `Khám phá ${spot1.name}`,
                detail: spot1.summary || `Điểm dừng chân mở màn ấn tượng với cảnh quan đặc sắc và nhiều góc check-in đẹp tại ${spot1.name}.`,
                location: spot1.address || city,
                latitude: spot1.latitude,
                longitude: spot1.longitude,
                image: spot1.hero_image || undefined,
                placeId: spot1.id,
                category: 'attraction',
              },
              {
                time: '10:30',
                endTime: '11:50',
                period: 'Sáng',
                title: `Tham quan ${spot2.name}`,
                detail: spot2.summary || `Tiếp tục hành trình buổi sáng tại ${spot2.name}, trải nghiệm không gian văn hóa và thiên nhiên đặc trưng.`,
                location: spot2.address || city,
                latitude: spot2.latitude,
                longitude: spot2.longitude,
                image: spot2.hero_image || undefined,
                placeId: spot2.id,
                category: 'attraction',
              },
              {
                time: '12:05',
                endTime: '13:30',
                period: 'Trưa',
                title: `Ăn trưa đặc sản tại ${lunch.name}`,
                detail: lunch.summary || `Nghỉ trưa và thưởng thức các món ngon nổi tiếng được du khách đánh giá cao tại ${lunch.name}.`,
                location: lunch.address || city,
                latitude: lunch.latitude,
                longitude: lunch.longitude,
                image: lunch.hero_image || undefined,
                placeId: lunch.id,
                category: 'restaurant',
              },
              {
                time: '14:15',
                endTime: '15:50',
                period: 'Chiều',
                title: `Check-in ${spot3.name}`,
                detail: spot3.summary || `Khám phá điểm đến nổi tiếng buổi chiều tại ${spot3.name}, tận hưởng không khí đặc trưng của ${city}.`,
                location: spot3.address || city,
                latitude: spot3.latitude,
                longitude: spot3.longitude,
                image: spot3.hero_image || undefined,
                placeId: spot3.id,
                category: 'attraction',
              },
              {
                time: '16:10',
                endTime: '17:50',
                period: 'Chiều',
                title: `Ngắm hoàng hôn & thư giãn tại ${spot4.name}`,
                detail: spot4.summary || `Đón ánh nắng chiều dịu mát, chụp ảnh hoàng hôn và thư giãn tại ${spot4.name}.`,
                location: spot4.address || city,
                latitude: spot4.latitude,
                longitude: spot4.longitude,
                image: spot4.hero_image || undefined,
                placeId: spot4.id,
                category: 'attraction',
              },
              {
                time: '18:30',
                endTime: '19:55',
                period: 'Tối',
                title: `Ăn tối tại ${dinner.name}`,
                detail: dinner.summary || `Thưởng thức thực đơn bữa tối đậm đà bản sắc ẩm thực ${city} tại ${dinner.name}.`,
                location: dinner.address || city,
                latitude: dinner.latitude,
                longitude: dinner.longitude,
                image: dinner.hero_image || undefined,
                placeId: dinner.id,
                category: 'restaurant',
              },
              {
                time: '20:15',
                endTime: '22:00',
                period: 'Tối',
                title: `Dạo tối & khám phá ${nightSpot.name}`,
                detail: nightSpot.summary || `Tận hưởng nhịp sống về đêm lung linh, thưởng thức đồ ăn vặt và dạo mát tại ${nightSpot.name} đến 22:00.`,
                location: nightSpot.address || city,
                latitude: nightSpot.latitude,
                longitude: nightSpot.longitude,
                image: nightSpot.hero_image || undefined,
                placeId: nightSpot.id,
                category: 'attraction',
              },
            ];

        const dayTitle = `${spot1.name} – ${spot3.name} – ${spot4.name}`;
        newDays.push({
          day: d,
          title: cleanDayTitle(dayTitle, d, city, isLastDay, tour.departure_city),
          description: `Hành trình trọn ngày từ 07:30 đến 22:00 tại ${city}, kết hợp tham quan ${spot1.name}, ${spot2.name}, ${spot3.name} và thưởng thức ẩm thực bản địa tại ${lunch.name}.`,
          places: [spot1.name, spot2.name, lunch.name, spot3.name, spot4.name, dinner.name, ...(isLastDay ? [] : [nightSpot.name])],
          schedule,
        });
      }

      await client.query(`UPDATE tours SET itinerary_days = $1::jsonb, updated_at = NOW() WHERE id = $2`, [
        JSON.stringify(newDays),
        tour.id,
      ]);
      updatedCount++;
    }

    const verify = await client.query(`
      SELECT
        count(*) AS total_tours,
        count(*) FILTER (WHERE jsonb_array_length(itinerary_days) > 0 AND jsonb_typeof(itinerary_days->0->'schedule') = 'array' AND jsonb_array_length(itinerary_days->0->'schedule') >= 5) AS rich_tours
      FROM tours
    `);
    console.log(`Updated ${updatedCount} tours.`);
    console.log('Verification:', verify.rows[0]);
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
