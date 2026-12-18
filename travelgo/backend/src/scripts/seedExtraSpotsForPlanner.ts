import crypto from 'node:crypto';
import path from 'node:path';
import dotenv from 'dotenv';
import { Client } from 'pg';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

function detUuid(key: string): string {
  const h = crypto.createHash('sha256').update('hugo-extra-spots-v2:' + key).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

const SPOTS = [
  // NHA TRANG (+8 real spots for full 4-day itinerary)
  { slug: 'lau-bao-dai-nha-trang', name: 'Lầu Bảo Đại – Nha Trang', category: 'attraction', city: 'Nha Trang', province: 'Khánh Hòa', address: 'Cầu Đá, Vĩnh Nguyên, Nha Trang', lat: 12.2036, lng: 109.2149, priceFrom: 30000, rating: 4.6, summary: 'Cụm biệt thự nghỉ dưỡng cổ trên đỉnh đồi Cảnh Long nhìn ra toàn cảnh vịnh Nha Trang.', heroImage: '/images/travel/nha-trang-960.webp', highlights: ['Di tích lịch sử', 'View vịnh biển', 'Kiến trúc Pháp'] },
  { slug: 'bai-bien-tran-phu-nha-trang', name: 'Biển trung tâm thành phố Nha Trang', category: 'attraction', city: 'Nha Trang', province: 'Khánh Hòa', address: 'Đường Trần Phú, Lộc Thọ, Nha Trang', lat: 12.2388, lng: 109.1967, priceFrom: 0, rating: 4.8, summary: 'Bãi biển cát trắng trải dài giữa trung tâm thành phố, lý tưởng để tắm biển và dạo bộ ngắm bình minh.', heroImage: '/images/travel/nha-trang-960.webp', highlights: ['Tắm biển', 'Thiên nhiên', 'Dạo biển hoàng hôn'] },
  { slug: 'hon-chong-hon-vo-nha-trang', name: 'Hòn Chồng và Hòn Vợ – Nha Trang', category: 'attraction', city: 'Nha Trang', province: 'Khánh Hòa', address: 'Vĩnh Phước, Nha Trang', lat: 12.2735, lng: 109.2054, priceFrom: 30000, rating: 4.7, summary: 'Quần thể đá tự nhiên xếp chồng kỳ thú bên bờ biển cùng không gian biểu diễn nhạc cụ dân tộc.', heroImage: '/images/travel/nha-trang-960.webp', highlights: ['Danh thắng thiên nhiên', 'Check-in biển đá', 'Văn hóa'] },
  { slug: 'suoi-khoang-nong-i-resort-nha-trang', name: 'Suối khoáng nóng Nha Trang I-Resort', category: 'attraction', city: 'Nha Trang', province: 'Khánh Hòa', address: 'Tổ 19 Xuân Ngọc, Vĩnh Ngọc, Nha Trang', lat: 12.2836, lng: 109.1704, priceFrom: 350000, rating: 4.8, summary: 'Khu nghỉ dưỡng tắm bùn khoáng nóng, hồ bơi thác nước và spa thiên nhiên thư giãn hàng đầu Nha Trang.', heroImage: '/images/travel/nha-trang-960.webp', highlights: ['Tắm bùn khoáng nóng', 'Thư giãn', 'Công viên nước khoáng'] },
  { slug: 'bai-tranh-nha-trang', name: 'Bãi Tranh – Vịnh Nha Trang', category: 'attraction', city: 'Nha Trang', province: 'Khánh Hòa', address: 'Đảo Hòn Miễu, Vịnh Nha Trang', lat: 12.1961, lng: 109.2286, priceFrom: 70000, rating: 4.7, summary: 'Bãi biển nổi tiếng với một bên cát trắng mịn, một bên sỏi tự nhiên và nhiều trò chơi thể thao nước.', heroImage: '/images/travel/nha-trang-960.webp', highlights: ['Biển đảo', 'Thể thao nước', 'Thiên nhiên'] },
  { slug: 'khu-du-lich-con-se-tre-nha-trang', name: 'Khu du lịch Con Sẻ Tre – Nha Trang', category: 'attraction', city: 'Nha Trang', province: 'Khánh Hòa', address: 'Đảo Hòn Tre, Vịnh Nha Trang', lat: 12.2089, lng: 109.2571, priceFrom: 100000, rating: 4.6, summary: 'Làng du lịch mộc mạc làm hoàn toàn từ tre nứa trên đảo Hòn Tre với làn nước trong vắt.', heroImage: '/images/travel/nha-trang-960.webp', highlights: ['Làng tre mộc mạc', 'Biển đảo', 'Hải sản nướng'] },
  { slug: 'vien-hai-duong-hoc-nha-trang', name: 'Viện Hải Dương Học Nha Trang', category: 'attraction', city: 'Nha Trang', province: 'Khánh Hòa', address: '01 Cầu Đá, Vĩnh Nguyên, Nha Trang', lat: 12.2078, lng: 109.2144, priceFrom: 40000, rating: 4.7, summary: 'Nơi lưu giữ hơn 20.000 mẫu vật sinh vật biển quý hiếm và bộ xương cá voi khổng lồ.', heroImage: '/images/travel/nha-trang-960.webp', highlights: ['Văn hóa', 'Khoa học biển', 'Phù hợp gia đình'] },
  { slug: 'an-cafe-sailing-club-nha-trang', name: 'An Cafe & Hải Sản Phố Biển Nha Trang', category: 'restaurant', city: 'Nha Trang', province: 'Khánh Hòa', address: '40 Lê Đại Hành, Tân Lập, Nha Trang', lat: 12.2431, lng: 109.1902, priceFrom: 120000, rating: 4.7, summary: 'Không gian cà phê sân vườn xanh mát và ẩm thực đặc sản bánh canh chả cá, nem nướng Nha Trang.', heroImage: '/images/travel/interior-cozy-960.webp', highlights: ['Cà phê sân vườn', 'Ẩm thực địa phương', 'Không gian đẹp'] },

  // HUẾ (+5 real spots)
  { slug: 'lang-tu-duc-hue', name: 'Lăng Vua Tự Đức (Khiêm Lăng)', category: 'attraction', city: 'Huế', province: 'Huế', address: 'Thôn Thượng Ba, Thủy Xuân, Huế', lat: 16.4326, lng: 107.5656, priceFrom: 150000, rating: 4.8, summary: 'Một trong những công trình lăng tẩm nên thơ, hài hòa với hồ sen và đồi thông nhất Cố đô Huế.', heroImage: '/images/travel/hue-960.webp', highlights: ['Di sản UNESCO', 'Văn hóa', 'Kiến trúc cung đình'] },
  { slug: 'lang-minh-mang-hue', name: 'Lăng Vua Minh Mạng (Hiếu Lăng)', category: 'attraction', city: 'Huế', province: 'Huế', address: 'Xã Hương Thọ, Thành phố Huế', lat: 16.3888, lng: 107.5712, priceFrom: 150000, rating: 4.8, summary: 'Quần thể kiến trúc đối xứng chuẩn mực giữa hồ nước và rừng thông cổ thụ uy nghiêm.', heroImage: '/images/travel/hue-960.webp', highlights: ['Văn hóa', 'Di sản UNESCO', 'Thiên nhiên'] },
  { slug: 'lang-huong-thuy-xuan-hue', name: 'Làng Hương Thủy Xuân Huế', category: 'attraction', city: 'Huế', province: 'Huế', address: 'Huyền Trân Công Chúa, Thủy Xuân, Huế', lat: 16.4378, lng: 107.5698, priceFrom: 0, rating: 4.7, summary: 'Làng nghề làm hương trầm truyền thống 700 năm rực rỡ sắc màu, điểm check-in nổi tiếng xứ Huế.', heroImage: '/images/travel/hue-960.webp', highlights: ['Làng nghề truyền thống', 'Check-in rực rỡ', 'Văn hóa'] },
  { slug: 'doi-vong-canh-hue', name: 'Đồi Vọng Cảnh – Sông Hương', category: 'attraction', city: 'Huế', province: 'Huế', address: '102 Huyền Trân Công Chúa, Thủy Biều, Huế', lat: 16.4342, lng: 107.5528, priceFrom: 0, rating: 4.8, summary: 'Điểm ngắm khúc uốn thơ mộng nhất của sông Hương giữa rừng thông xanh mướt lúc hoàng hôn.', heroImage: '/images/travel/hue-960.webp', highlights: ['Thiên nhiên', 'Ngắm hoàng hôn', 'Miễn phí'] },
  { slug: 'cho-dong-ba-hue', name: 'Chợ Đông Ba Huế', category: 'attraction', city: 'Huế', province: 'Huế', address: '02 Trần Hưng Đạo, Phú Hòa, Huế', lat: 16.4712, lng: 107.5877, priceFrom: 0, rating: 4.6, summary: 'Khu chợ truyền thống lớn nhất xứ Huế với thiên đường ẩm thực bún bò, chè Huế, mè xửng và nón lá.', heroImage: '/images/travel/hue-960.webp', highlights: ['Ẩm thực địa phương', 'Văn hóa', 'Mua sắm đặc sản'] },

  // VŨNG TÀU (+5 real spots)
  { slug: 'bach-dinh-vung-tau', name: 'Di tích Bạch Dinh (Villa Blanche)', category: 'attraction', city: 'Vũng Tàu', province: 'Hồ Chí Minh', address: '04 Trần Phú, Phường 1, Vũng Tàu', lat: 10.3478, lng: 107.0686, priceFrom: 15000, rating: 4.7, summary: 'Dinh thự kiến trúc Pháp cổ tuyệt đẹp nằm giữa rừng hoa sứ trên sườn Núi Lớn hướng ra Bãi Trước.', heroImage: '/images/travel/vung-tau-960.webp', highlights: ['Văn hóa', 'Kiến trúc Pháp', 'View biển'] },
  { slug: 'mui-nghinh-phong-vung-tau', name: 'Mũi Nghinh Phong & Cổng Trời Vũng Tàu', category: 'attraction', city: 'Vũng Tàu', province: 'Hồ Chí Minh', address: '01 Hạ Long, Phường 2, Vũng Tàu', lat: 10.3204, lng: 107.0846, priceFrom: 0, rating: 4.7, summary: 'Mũi đất vươn ra biển đón gió bốn mùa với Cổng Trời check-in nhìn thẳng Hòn Bà.', heroImage: '/images/travel/vung-tau-960.webp', highlights: ['Thiên nhiên', 'Cổng Trời check-in', 'Miễn phí'] },
  { slug: 'bai-sau-thuy-van-vung-tau', name: 'Bãi Sau (Bãi biển Thùy Vân) Vũng Tàu', category: 'attraction', city: 'Vũng Tàu', province: 'Hồ Chí Minh', address: 'Đường Thùy Vân, Thắng Tam, Vũng Tàu', lat: 10.3412, lng: 107.0958, priceFrom: 0, rating: 4.7, summary: 'Bãi biển dài và sôi động nhất Vũng Tàu với bờ cát phẳng mịn và sóng êm.', heroImage: '/images/travel/vung-tau-960.webp', highlights: ['Tắm biển', 'Thiên nhiên', 'Hoạt động biển'] },
  { slug: 'doi-con-heo-vung-tau', name: 'Đồi Con Heo Vũng Tàu', category: 'attraction', city: 'Vũng Tàu', province: 'Hồ Chí Minh', address: 'Hẻm 222 Phan Chu Trinh, Phường 2, Vũng Tàu', lat: 10.3292, lng: 107.0865, priceFrom: 0, rating: 4.6, summary: 'Ngọn đồi hoang sơ với tầm nhìn bao quát toàn bộ đường cong Bãi Sau và đảo Hòn Bà.', heroImage: '/images/travel/vung-tau-960.webp', highlights: ['Ngắm bình minh', 'Thiên nhiên', 'Check-in'] },
  { slug: 'hai-san-banh-khot-vung-tau', name: 'Quán Bánh Khọt & Hải Sản Xóm Lưới Vũng Tàu', category: 'restaurant', city: 'Vũng Tàu', province: 'Hồ Chí Minh', address: '14 Nguyễn Trường Tộ, Phường 2, Vũng Tàu', lat: 10.3385, lng: 107.0789, priceFrom: 130000, rating: 4.7, summary: 'Thưởng thức bánh khọt tôm tươi giòn rụm, lẩu cá đuối măng chua và hải sản tươi sống Vũng Tàu.', heroImage: '/images/travel/interior-modern-960.webp', highlights: ['Bánh khọt đặc sản', 'Hải sản tươi', 'Ẩm thực địa phương'] },

  // QUY NHƠN (+4 real spots)
  { slug: 'thap-doi-cham-pa-quy-nhon', name: 'Tháp Đôi Chăm Pa Quy Nhơn', category: 'attraction', city: 'Quy Nhơn', province: 'Gia Lai', address: 'Trần Hưng Đạo, Đống Đa, Quy Nhơn', lat: 13.7848, lng: 109.2179, priceFrom: 20000, rating: 4.7, summary: 'Cụm di tích kiến trúc Chăm Pa thế kỷ XII độc đáo ngay trong lòng thành phố biển Quy Nhơn.', heroImage: '/images/travel/quy-nhon-coast-960.webp', highlights: ['Văn hóa', 'Di tích Chăm Pa', 'Kiến trúc cổ'] },
  { slug: 'ghenh-rang-tien-sa-quy-nhon', name: 'Ghềnh Ráng Tiên Sa & Bãi Tắm Hoàng Hậu', category: 'attraction', city: 'Quy Nhơn', province: 'Gia Lai', address: 'Phường Ghềnh Ráng, Quy Nhơn', lat: 13.7512, lng: 109.2185, priceFrom: 0, rating: 4.8, summary: 'Thắng cảnh nổi tiếng với Bãi Đá Trứng khổng lồ và đồi thi nhân Hàn Mặc Tử.', heroImage: '/images/travel/quy-nhon-coast-960.webp', highlights: ['Thiên nhiên', 'Bãi Đá Trứng', 'Văn hóa'] },
  { slug: 'doi-cat-phuong-mai-quy-nhon', name: 'Đồi Cát Phương Mai Quy Nhơn', category: 'attraction', city: 'Quy Nhơn', province: 'Gia Lai', address: 'Bán đảo Phương Mai, Nhơn Lý, Quy Nhơn', lat: 13.8492, lng: 109.2865, priceFrom: 0, rating: 4.7, summary: 'Tiểu sa mạc cát trắng mênh mông với trải nghiệm trượt cát và đón hoàng hôn cực đẹp.', heroImage: '/images/travel/quy-nhon-coast-960.webp', highlights: ['Trượt cát', 'Thiên nhiên', 'Hoàng hôn'] },
  { slug: 'tinh-xa-ngoc-hoa-quy-nhon', name: 'Tịnh Xá Ngọc Hòa – Tượng Phật Đôi', category: 'attraction', city: 'Quy Nhơn', province: 'Gia Lai', address: 'Thôn Lý Lương, Nhơn Lý, Quy Nhơn', lat: 13.8825, lng: 109.3059, priceFrom: 0, rating: 4.8, summary: 'Ngôi chùa thanh tịnh sát Eo Gió nổi tiếng với tượng Phật Đôi Quan Thế Âm cao nhất Việt Nam.', heroImage: '/images/travel/quy-nhon-coast-960.webp', highlights: ['Văn hóa tâm linh', 'Sát Eo Gió', 'Miễn phí'] },

  // HẠ LONG (+4 real spots)
  { slug: 'hang-luon-ha-long', name: 'Hang Luồn – Chèo Kayak Vịnh Hạ Long', category: 'attraction', city: 'Hạ Long', province: 'Quảng Ninh', address: 'Đảo Bồ Hòn, Vịnh Hạ Long', lat: 20.8481, lng: 107.0992, priceFrom: 100000, rating: 4.8, summary: 'Vòm hang xuyên núi dẫn vào hồ nước phẳng lặng bao quanh bởi vách đá vôi dựng đứng.', heroImage: '/images/travel/ha-long-960.webp', highlights: ['Chèo kayak', 'Thiên nhiên', 'Di sản UNESCO'] },
  { slug: 'bao-tang-quang-ninh-ha-long', name: 'Bảo Tàng Quảng Ninh', category: 'attraction', city: 'Hạ Long', province: 'Quảng Ninh', address: 'Trần Quốc Nghiễn, Hồng Gai, Hạ Long', lat: 20.9498, lng: 107.0875, priceFrom: 40000, rating: 4.8, summary: 'Công trình kiến trúc kính đen biểu tượng ví như viên ngọc đen bên bờ vịnh Hạ Long.', heroImage: '/images/travel/ha-long-960.webp', highlights: ['Văn hóa', 'Kiến trúc biểu tượng', 'Check-in'] },
  { slug: 'sun-world-ha-long-complex', name: 'Sun World Hạ Long & Cáp Treo Nữ Hoàng', category: 'attraction', city: 'Hạ Long', province: 'Quảng Ninh', address: 'Số 9 Đường Hạ Long, Bãi Cháy, Hạ Long', lat: 20.9562, lng: 107.0468, priceFrom: 350000, rating: 4.7, summary: 'Tổ hợp vui chơi giải trí hàng đầu miền Bắc với Cáp treo Nữ Hoàng và Vòng quay Mặt Trời.', heroImage: '/images/travel/ha-long-960.webp', highlights: ['Vui chơi giải trí', 'Ngắm toàn vịnh', 'Gia đình'] },
  { slug: 'bai-bien-bai-chay-ha-long', name: 'Bãi Biển & Phố Cổ Bãi Cháy Hạ Long', category: 'attraction', city: 'Hạ Long', province: 'Quảng Ninh', address: 'Bãi Cháy, Thành phố Hạ Long', lat: 20.9502, lng: 107.0532, priceFrom: 0, rating: 4.6, summary: 'Bãi tắm nhân tạo rộng đẹp cùng phố đi bộ, chợ đêm hải sản nhộn nhịp bên bờ vịnh.', heroImage: '/images/travel/ha-long-960.webp', highlights: ['Tắm biển', 'Chợ đêm', 'Thiên nhiên'] },

  // TP. HỒ CHÍ MINH (+4 real spots)
  { slug: 'bao-tang-chung-tich-chien-tranh-hcm', name: 'Bảo Tàng Chứng Tích Chiến Tranh', category: 'attraction', city: 'Thành phố Hồ Chí Minh', province: 'Hồ Chí Minh', address: '28 Võ Văn Tần, Phường Võ Thị Sáu, Quận 3, TP.HCM', lat: 10.7795, lng: 106.6921, priceFrom: 40000, rating: 4.9, summary: 'Bảo tàng lịch sử được du khách quốc tế đánh giá cao nhất Việt Nam với hàng nghìn tư liệu quý.', heroImage: '/images/travel/ho-chi-minh-960.webp', highlights: ['Văn hóa', 'Lịch sử', 'Trung tâm'] },
  { slug: 'cho-ben-thanh-hcm', name: 'Chợ Bến Thành Sài Gòn', category: 'attraction', city: 'Thành phố Hồ Chí Minh', province: 'Hồ Chí Minh', address: 'Lê Lợi, Bến Thành, Quận 1, TP.HCM', lat: 10.7725, lng: 106.698, priceFrom: 0, rating: 4.6, summary: 'Ngôi chợ biểu tượng hơn 100 năm tuổi giữa trung tâm Quận 1, thiên đường ẩm thực và đặc sản.', heroImage: '/images/travel/ho-chi-minh-960.webp', highlights: ['Văn hóa', 'Ẩm thực Sài Gòn', 'Mua sắm'] },
  { slug: 'pho-di-bo-nguyen-hue-hcm', name: 'Phố Đi Bộ Nguyễn Huệ & Bến Bạch Đằng', category: 'attraction', city: 'Thành phố Hồ Chí Minh', province: 'Hồ Chí Minh', address: 'Nguyễn Huệ, Bến Nghé, Quận 1, TP.HCM', lat: 10.7742, lng: 106.7034, priceFrom: 0, rating: 4.8, summary: 'Không gian công cộng sôi động bậc nhất Sài Gòn, ngắm thành phố lên đèn và du thuyền sông Sài Gòn.', heroImage: '/images/travel/ho-chi-minh-960.webp', highlights: ['Dạo phố đêm', 'Check-in hiện đại', 'Miễn phí'] },
  { slug: 'dia-dao-cu-chi-hcm', name: 'Khu Di Tích Lịch Sử Địa Đạo Củ Chi', category: 'attraction', city: 'Thành phố Hồ Chí Minh', province: 'Hồ Chí Minh', address: 'Phú Hiệp, Phú Mỹ Hưng, Củ Chi, TP.HCM', lat: 11.1434, lng: 106.4631, priceFrom: 70000, rating: 4.8, summary: 'Hệ thống công trình phòng thủ trong lòng đất độc đáo dài hơn 200km mang tầm vóc thế giới.', heroImage: '/images/travel/ho-chi-minh-960.webp', highlights: ['Di tích lịch sử', 'Văn hóa', 'Trải nghiệm thực tế'] },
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

  const bizRes = await client.query(`SELECT id FROM businesses WHERE type = 'RESTAURANT' AND status = 'ACTIVE' LIMIT 1`);
  const restBiz = bizRes.rows[0]?.id || null;

  let added = 0;
  for (const s of SPOTS) {
    const id = detUuid(s.slug);
    const reviewCount = 120;
    const bayesian = Number(((reviewCount * s.rating + 10 * 4.2) / (reviewCount + 10)).toFixed(2));
    const res = await client.query(
      `INSERT INTO places(
         id, business_id, name, slug, category, summary, description, city, province, address,
         latitude, longitude, price_from, rating, review_count, bayesian_rating, duration,
         hero_image, gallery_images, highlights, amenities, is_featured, opening_hours, contact_info,
         status, catalog_metadata, approved_at
       ) VALUES (
         $1,$2,$3,$4,$5,$6,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,'2 giờ',
         $16,'[]'::jsonb,$17::jsonb,'["Bãi đỗ xe"]'::jsonb,true,'{"daily":"07:00 - 21:00"}'::jsonb,'{}'::jsonb,
         'APPROVED',$18::jsonb,now()
       )
       ON CONFLICT (slug) DO NOTHING`,
      [
        id, s.category === 'restaurant' ? restBiz : null, s.name, s.slug, s.category, s.summary,
        s.city, s.province, s.address, s.lat, s.lng, s.priceFrom, s.rating, reviewCount, bayesian,
        s.heroImage, JSON.stringify(s.highlights),
        JSON.stringify(s.category === 'restaurant' ? { cuisines: ['vietnamese', 'local'], source: 'PARTNER_VERIFIED' } : { source: 'VERIFIED_CURATED' }),
      ]
    );
    if (res.rowCount && res.rowCount > 0) added++;
  }

  await client.end();
  console.log(`Added ${added} new attractions/restaurants across Nha Trang, Hue, Vung Tau, Quy Nhon, Ha Long, HCM!`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
