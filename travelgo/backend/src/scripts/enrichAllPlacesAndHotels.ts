import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import dotenv from 'dotenv';
import { Client } from 'pg';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

const MEDIA_DIR = process.env.HOTEL_MEDIA_DIR || path.resolve(process.cwd(), 'storage', 'hotel-media');
const PUBLIC_IMAGES_DIR = path.resolve(process.cwd(), '../frontend/public/images/travel');

function detUuid(key: string): string {
  const h = crypto.createHash('sha256').update('hugo-media-enrich-v2:' + key).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

async function copyHotelMedia(sourceFile: string, placeId: string, mediaId: string) {
  const srcPath = path.join(PUBLIC_IMAGES_DIR, sourceFile);
  const bytes = await fs.readFile(srcPath);
  const storageKey = `hotels/${placeId}/${mediaId}.webp`;
  const destPath = path.join(MEDIA_DIR, 'hotels', placeId, `${mediaId}.webp`);
  await fs.mkdir(path.dirname(destPath), { recursive: true });
  await fs.writeFile(destPath, bytes);
  const checksum = crypto.createHash('sha256').update(bytes).digest('hex');
  return { storageKey, sizeBytes: bytes.length, checksum };
}

const CITY_GALLERY_MAP: Record<string, string[]> = {
  'huế': ['/images/travel/hue-960.webp', '/images/travel/interior-palace-960.webp', '/images/travel/interior-royal-960.webp'],
  'đà nẵng': ['/images/travel/da-nang-960.webp', '/images/travel/hoi-an-960.webp', '/images/travel/interior-modern-960.webp'],
  'hội an': ['/images/travel/hoi-an-960.webp', '/images/travel/da-nang-960.webp', '/images/travel/interior-royal-960.webp'],
  'đà lạt': ['/images/travel/da-lat-lake-960.webp', '/images/travel/interior-cozy-960.webp', '/images/travel/interior-drake-960.webp'],
  'phú quốc': ['/images/travel/phu-quoc-960.webp', '/images/travel/nha-trang-960.webp', '/images/travel/interior-aria-09-960.webp'],
  'hà nội': ['/images/travel/ha-noi-960.webp', '/images/travel/interior-london-960.webp', '/images/travel/interior-royal-960.webp'],
  'thành phố hồ chí minh': ['/images/travel/ho-chi-minh-960.webp', '/images/travel/interior-modern-960.webp', '/images/travel/interior-aria-04-960.webp'],
  'nha trang': ['/images/travel/nha-trang-960.webp', '/images/travel/quy-nhon-coast-960.webp', '/images/travel/interior-aria-02-960.webp'],
  'hạ long': ['/images/travel/ha-long-960.webp', '/images/travel/interior-palace-960.webp', '/images/travel/interior-lobby-960.webp'],
  'sa pa': ['/images/travel/sa-pa-960.webp', '/images/travel/interior-cozy-960.webp', '/images/travel/interior-drake-960.webp'],
  'sapa': ['/images/travel/sa-pa-960.webp', '/images/travel/interior-cozy-960.webp', '/images/travel/interior-drake-960.webp'],
  'vũng tàu': ['/images/travel/vung-tau-960.webp', '/images/travel/interior-modern-960.webp', '/images/travel/interior-aria-03-960.webp'],
  'quy nhơn': ['/images/travel/quy-nhon-coast-960.webp', '/images/travel/nha-trang-960.webp', '/images/travel/interior-riff-960.webp'],
};

const RESTAURANT_GALLERY_POOL = [
  '/images/travel/interior-cozy-960.webp',
  '/images/travel/interior-modern-960.webp',
  '/images/travel/interior-royal-960.webp',
  '/images/travel/interior-drake-960.webp',
  '/images/travel/interior-lobby-960.webp',
];

const HOTEL_EXTRA_MEDIA_FILES = [
  'interior-lobby-960.webp',
  'interior-palace-960.webp',
  'interior-aria-02-960.webp',
  'interior-aria-04-960.webp',
  'interior-modern-960.webp',
  'interior-cozy-960.webp',
  'interior-royal-960.webp',
  'interior-drake-960.webp',
  'interior-london-960.webp',
  'interior-riff-960.webp',
];

// Full detailed Vietnamese addresses for places that previously had short/abbreviated addresses
const ADDRESS_UPGRADES: Array<[RegExp, string]> = [
  [/bãi sao/i, 'Ấp Bãi Sao, Phường An Thới, Thành phố Phú Quốc, Tỉnh An Giang'],
  [/dinh cậu/i, 'Khu phố 2, Phường Dương Đông, Thành phố Phú Quốc, Tỉnh An Giang'],
  [/hòn thơm|cáp treo hòn thơm/i, 'Bãi Đất Đỏ, Phường An Thới, Thành phố Phú Quốc, Tỉnh An Giang'],
  [/chợ đêm phú quốc/i, 'Đường Võ Thị Sáu & Bạch Đằng, Phường Dương Đông, Thành phố Phú Quốc'],
  [/bà nà hills|cầu vàng/i, 'Thôn An Sơn, Xã Hòa Ninh, Huyện Hòa Vang, Thành phố Đà Nẵng'],
  [/ngũ hành sơn/i, '81 Huyền Trân Công Chúa, Phường Hòa Hải, Quận Ngũ Hành Sơn, Đà Nẵng'],
  [/mỹ khê/i, 'Đường Võ Nguyên Giáp, Phường Phước Mỹ, Quận Sơn Trà, Đà Nẵng'],
  [/sơn trà|linh ứng/i, 'Bãi Bụt, Phường Thọ Quang, Quận Sơn Trà, Thành phố Đà Nẵng'],
  [/cầu rồng/i, 'Đường Nguyễn Văn Linh, Phường Phước Ninh, Quận Hải Châu, Đà Nẵng'],
  [/bảo tàng.*chăm/i, 'Số 02 Đường 2 Tháng 9, Phường Bình Hiên, Quận Hải Châu, Đà Nẵng'],
  [/chùa cầu/i, 'Đường Nguyễn Thị Minh Khai, Phường Minh An, Thành phố Hội An'],
  [/phố cổ hội an/i, 'Khu phố cổ, Phường Minh An, Thành phố Hội An, Đà Nẵng'],
  [/rừng dừa bảy mẫu/i, 'Thôn Vạn Lăng, Xã Cẩm Thanh, Thành phố Hội An, Đà Nẵng'],
  [/an bàng/i, 'Đường Hai Bà Trưng, Phường Cẩm An, Thành phố Hội An, Đà Nẵng'],
  [/hồ xuân hương/i, 'Đường Trần Quốc Toản, Phường 1, Thành phố Đà Lạt, Lâm Đồng'],
  [/thác datanla/i, 'Quốc lộ 20 Đèo Prenn, Phường 3, Thành phố Đà Lạt, Lâm Đồng'],
  [/hồ tuyền lâm/i, 'Phường 4, Thành phố Đà Lạt, Tỉnh Lâm Đồng'],
  [/đồi chè cầu đất/i, 'Thôn Cầu Đất, Xã Xuân Trường, Thành phố Đà Lạt, Lâm Đồng'],
  [/quảng trường lâm viên/i, 'Đường Trần Quốc Toản, Phường 1, Thành phố Đà Lạt, Lâm Đồng'],
  [/hồ hoàn kiếm/i, 'Đường Đinh Tiên Hoàng, Phường Hàng Trống, Quận Hoàn Kiếm, Hà Nội'],
  [/văn miếu/i, '58 Quốc Tử Giám, Phường Văn Miếu, Quận Đống Đa, Hà Nội'],
  [/phố cổ hà nội/i, 'Khu vực 36 Phố Phường, Quận Hoàn Kiếm, Thành phố Hà Nội'],
  [/lăng chủ tịch|ba đình/i, 'Số 02 Hùng Vương, Phường Điện Biên, Quận Ba Đình, Hà Nội'],
  [/fansipan/i, 'Đường Nguyễn Chí Thanh, Phường Phan Si Păng, Thị xã Sa Pa, Lào Cai'],
  [/cát cát/i, 'Thôn Cát Cát, Xã Hoàng Liên, Thị xã Sa Pa, Tỉnh Lào Cai'],
  [/hàm rồng/i, 'Khu du lịch Núi Hàm Rồng, Phường Sa Pa, Thị xã Sa Pa, Lào Cai'],
  [/mường hoa/i, 'Thung lũng Mường Hoa, Xã Tả Van, Thị xã Sa Pa, Tỉnh Lào Cai'],
  [/nhà thờ đá sa pa/i, 'Quảng trường Trung tâm, Phường Sa Pa, Thị xã Sa Pa, Lào Cai'],
];

function buildRichAddress(name: string, currentAddress: string | null, city: string, province: string): string {
  const cur = (currentAddress || '').trim();
  for (const [pattern, fullAddr] of ADDRESS_UPGRADES) {
    if (pattern.test(name)) return fullAddr;
  }
  if (cur.length >= 28) return cur;
  if (cur) {
    const hasCity = cur.toLowerCase().includes((city || '').toLowerCase());
    return hasCity ? `${cur}, Việt Nam` : `${cur}, ${city}${province && province !== city ? `, ${province}` : ''}`;
  }
  return `Khu vực trung tâm, ${city}${province && province !== city ? `, ${province}` : ''}`;
}

function buildRichDescription(
  name: string,
  category: string,
  summary: string,
  currentDesc: string,
  address: string,
  city: string
): string {
  const base = (currentDesc && currentDesc.length > summary.length ? currentDesc : summary || '').trim();
  if (base.length >= 260) return base;

  if (category === 'hotel') {
    return (
      `${base} Tọa lạc tại ${address}, ${name} mang đến không gian lưu trú tiện nghi, yên tĩnh và thuận tiện di chuyển tới các điểm tham quan, khu ẩm thực nổi tiếng tại ${city}. ` +
      `Toàn bộ các hạng phòng đều được trang bị điều hòa hai chiều, Wi-Fi tốc độ cao, khu vực tiếp khách thoáng sáng cùng đội ngũ lễ tân phục vụ 24/7. ` +
      `Du khách có thể lựa chọn gói phòng tiêu chuẩn hoặc gói linh hoạt bao gồm bữa sáng buffet và chính sách miễn phí hủy trước hạn.`
    );
  }
  if (category === 'restaurant') {
    return (
      `${base} Địa chỉ tại ${address}, quán được đông đảo người dân địa phương và du khách đánh giá cao nhờ nguồn nguyên liệu tươi ngon mỗi ngày, công thức chế biến đậm đà chuẩn vị ${city} và phục vụ nhanh chóng. ` +
      `Không gian thoáng mát, sạch sẽ, thích hợp đi cùng gia đình, nhóm bạn hoặc khách du lịch tự túc muốn trải nghiệm trọn vẹn hương vị đặc sản bản địa. ` +
      `Gợi ý: nên ghé sớm hơn khung giờ cao điểm (11h30–12h30 hoặc 18h30–19h30) để có chỗ ngồi thoải mái nhất.`
    );
  }
  return (
    `${base} Tọa lạc tại ${address}, ${name} là một trong những điểm du lịch tiêu biểu không thể bỏ qua trong hành trình khám phá ${city}. ` +
    `Nơi đây thu hút du khách bởi vẻ đẹp cảnh quan ấn tượng, giá trị văn hóa – lịch sử đặc sắc cùng nhiều góc chụp ảnh đẹp mắt. ` +
    `Thời điểm tham quan lý tưởng nhất là buổi sáng sớm (07h30 – 10h00) hoặc chiều mát (15h30 – 17h30) khi ánh nắng dịu nhẹ và không khí dễ chịu. Bạn có thể dễ dàng thêm ${name} vào lịch trình cá nhân trên HuGo Travel để tối ưu lộ trình di chuyển.`
  );
}

async function main() {
  const client = new Client({
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT || 5432),
    user: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD || 'travelgo2026',
    database: process.env.DB_NAME || 'travelgo_dev',
  });
  await client.connect();

  const placesRes = await client.query(
    `SELECT id, name, slug, category, summary, description, city, province, address, hero_image, gallery_images, highlights, amenities, opening_hours, duration
       FROM places
      WHERE status = 'APPROVED'
      ORDER BY category, city, name`
  );

  let enrichedPlaces = 0;
  for (let i = 0; i < placesRes.rows.length; i++) {
    const p = placesRes.rows[i];
    const cityKey = String(p.city || '').toLowerCase().trim();
    const cityPics = CITY_GALLERY_MAP[cityKey] || ['/images/travel/da-nang-960.webp', '/images/travel/hue-960.webp', '/images/travel/hoi-an-960.webp'];

    const fullAddress = buildRichAddress(p.name, p.address, p.city, p.province);
    const richDescription = buildRichDescription(p.name, p.category, p.summary, p.description, fullAddress, p.city);

    // Build 3-photo gallery using local verified webp images (never broken links)
    const heroImg = p.hero_image && p.hero_image.startsWith('/images/')
      ? p.hero_image
      : p.category === 'restaurant'
        ? RESTAURANT_GALLERY_POOL[i % RESTAURANT_GALLERY_POOL.length]
        : cityPics[0];

    const extraPics = p.category === 'restaurant'
      ? [
          cityPics[0],
          RESTAURANT_GALLERY_POOL[(i + 1) % RESTAURANT_GALLERY_POOL.length],
          RESTAURANT_GALLERY_POOL[(i + 2) % RESTAURANT_GALLERY_POOL.length],
        ]
      : [
          cityPics[0],
          cityPics[1],
          cityPics[2],
        ];
    const gallery = [heroImg, ...extraPics.filter((img) => img !== heroImg)].slice(0, 3);

    const existingHighlights: string[] = Array.isArray(p.highlights) ? p.highlights : [];
    const defaultHighlights =
      p.category === 'restaurant'
        ? ['Đặc sản nổi tiếng địa phương', 'Nguyên liệu tươi ngon mỗi ngày', 'Không gian sạch sẽ, thoáng mát', `Địa chỉ uy tín tại ${p.city}`]
        : p.category === 'hotel'
          ? [`Vị trí thuận tiện tại ${p.city}`, 'Phòng nghỉ hiện đại, sạch sẽ', 'Lễ tân hỗ trợ 24/7', 'Miễn phí Wi-Fi tốc độ cao']
          : [`Điểm du lịch nổi bật tại ${p.city}`, 'Cảnh quan đẹp, nhiều góc check-in', 'Thuận tiện kết hợp lịch trình trong ngày', 'Phù hợp gia đình & nhóm bạn'];

    const highlights = [...new Set([...existingHighlights, ...defaultHighlights])].slice(0, 5);

    const existingAmenities: string[] = Array.isArray(p.amenities) ? p.amenities : [];
    const defaultAmenities =
      p.category === 'restaurant'
        ? ['Wi-Fi miễn phí', 'Điều hòa mát mẻ', 'Bãi đỗ xe tiện lợi', 'Phù hợp đi nhóm & gia đình']
        : p.category === 'hotel'
          ? ['WIFI', 'PARKING', 'POOL']
          : ['Bãi đỗ xe', 'Khu vực nghỉ chân', 'Bảng chỉ dẫn du lịch', 'Điểm chụp ảnh check-in'];

    const amenities = p.category === 'hotel'
      ? existingAmenities.length ? existingAmenities : defaultAmenities
      : [...new Set([...existingAmenities, ...defaultAmenities])].slice(0, 5);

    const openingHours =
      p.opening_hours && Object.keys(p.opening_hours).length > 0
        ? p.opening_hours
        : p.category === 'restaurant'
          ? { daily: '06:30 – 22:00 (hàng ngày)' }
          : p.category === 'hotel'
            ? { daily: 'Nhận phòng 14:00 · Trả phòng 12:00 (Lễ tân 24/7)' }
            : { daily: '07:30 – 17:30 (hàng ngày)' };

    const duration = p.duration || (p.category === 'attraction' ? '1,5 – 3 giờ' : p.category === 'restaurant' ? '1 giờ' : null);

    await client.query(
      `UPDATE places
          SET address = $2,
              description = $3,
              hero_image = $4,
              gallery_images = $5::jsonb,
              highlights = $6::jsonb,
              amenities = $7::jsonb,
              opening_hours = $8::jsonb,
              duration = COALESCE(duration, $9)
        WHERE id = $1`,
      [
        p.id,
        fullAddress,
        richDescription,
        heroImg,
        JSON.stringify(gallery),
        JSON.stringify(highlights),
        JSON.stringify(amenities),
        JSON.stringify(openingHours),
        duration,
      ]
    );
    enrichedPlaces++;
  }
  console.log(`Enriched ${enrichedPlaces} places (hotels, restaurants, attractions) with full addresses, descriptions, and 3-photo galleries.`);

  // Enrich hotel_media for ALL hotels so each hotel has 4 approved hotel-level photos + 2 photos per room type
  const hotelsRes = await client.query(
    `SELECT hp.place_id, p.name, p.slug
       FROM hotel_profiles hp
       JOIN places p ON p.id = hp.place_id
      ORDER BY p.slug`
  );

  let mediaAdded = 0;
  for (let hIdx = 0; hIdx < hotelsRes.rows.length; hIdx++) {
    const hotel = hotelsRes.rows[hIdx];

    // Add 3 extra hotel-level gallery images (positions 1, 2, 3)
    const captions = ['Sảnh đón tiếp & khu vực chung', 'Không gian nghỉ dưỡng cao cấp', 'Tiện ích thư giãn & cảnh quan'];
    for (let k = 0; k < 3; k++) {
      const mId = detUuid(`hotel-extra:${hotel.place_id}:${k}`);
      const srcFile = HOTEL_EXTRA_MEDIA_FILES[(hIdx * 3 + k) % HOTEL_EXTRA_MEDIA_FILES.length];
      const f = await copyHotelMedia(srcFile, hotel.place_id, mId);
      const res = await client.query(
        `INSERT INTO hotel_media(
           id, place_id, room_type_id, storage_key, mime_type, size_bytes, checksum_sha256,
           rights, rights_evidence, status, position, alt_text
         ) VALUES ($1,$2,NULL,$3,'image/webp',$4,$5,'OWNED','TravelGo local media asset','APPROVED',$6,$7)
         ON CONFLICT (id) DO NOTHING`,
        [mId, hotel.place_id, f.storageKey, f.sizeBytes, f.checksum, k + 1, `${hotel.name} – ${captions[k]}`]
      );
      if (res.rowCount && res.rowCount > 0) mediaAdded++;
    }

    // Add 1 extra room photo per room type so every room has 2 photos
    const roomsRes = await client.query(`SELECT id, name FROM hotel_room_types WHERE place_id = $1`, [hotel.place_id]);
    for (let rIdx = 0; rIdx < roomsRes.rows.length; rIdx++) {
      const room = roomsRes.rows[rIdx];
      const rmId = detUuid(`room-extra:${room.id}:1`);
      const srcFile = HOTEL_EXTRA_MEDIA_FILES[(hIdx * 2 + rIdx + 4) % HOTEL_EXTRA_MEDIA_FILES.length];
      const f = await copyHotelMedia(srcFile, hotel.place_id, rmId);
      const res = await client.query(
        `INSERT INTO hotel_media(
           id, place_id, room_type_id, storage_key, mime_type, size_bytes, checksum_sha256,
           rights, rights_evidence, status, position, alt_text
         ) VALUES ($1,$2,$3,$4,'image/webp',$5,$6,'OWNED','TravelGo local media asset','APPROVED',5,$7)
         ON CONFLICT (id) DO NOTHING`,
        [rmId, hotel.place_id, room.id, f.storageKey, f.sizeBytes, f.checksum, `${hotel.name} – ${room.name} (Góc nhìn 2)`]
      );
      if (res.rowCount && res.rowCount > 0) mediaAdded++;
    }

    // Re-approve latest content_version after media inserts
    await client.query(`UPDATE hotel_profiles SET approved_content_version = content_version WHERE place_id = $1`, [hotel.place_id]);
  }
  console.log(`Added ${mediaAdded} approved hotel & room photos and synced hotel_profiles.approved_content_version.`);

  await client.end();
  console.log('ALL PLACES AND HOTELS ENRICHED SUCCESSFULLY!');
}

main().catch((err) => {
  console.error('Enrichment failed:', err);
  process.exit(1);
});
