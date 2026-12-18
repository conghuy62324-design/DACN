import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import dotenv from 'dotenv';
import { Client } from 'pg';

const BACKEND_DIR = path.resolve(process.cwd().endsWith('backend') ? process.cwd() : path.join(process.cwd(), 'travelgo', 'backend'));
dotenv.config({ path: path.resolve(BACKEND_DIR, '.env') });

const MEDIA_DIR = process.env.HOTEL_MEDIA_DIR || path.resolve(BACKEND_DIR, 'storage', 'hotel-media');
const PUBLIC_IMAGES_DIR = path.resolve(BACKEND_DIR, '../frontend/public/images/travel');
const SHARED_OWNER_UUID = '00000000-0000-4000-8000-000000000001';

function detUuid(key: string): string {
  const h = crypto.createHash('sha256').update('hugo-batch2-v4:' + key).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

function slugify(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120);
}

/** Deterministic natural-looking review count between 12 and 68 (popular items get more, niche items get fewer). */
function naturalCount(seed: number, isFeatured = false): number {
  const hash = crypto.createHash('md5').update(`nat:${seed}`).digest();
  const r = (hash[0] * 256 + hash[1]) % 100;
  if (isFeatured) return 44 + (r % 25); // 44..68
  if (r < 25) return 12 + (r % 11);     // 12..22 (newer / quieter)
  if (r < 75) return 23 + (r % 22);     // 23..44 (normal)
  return 45 + (r % 22);                 // 45..66 (popular)
}

interface DestSpec {
  key: string;
  city: string;
  province: string;
  provinceCode: string;
  destinationId: string;
  district: string;
  lat: number;
  lng: number;
  heroFile: string;
  streets: string[];
  wards: string[];
  departures: string[];
  specialties: string[];
}

const DESTINATIONS: DestSpec[] = [
  {
    key: 'da-nang', city: 'Đà Nẵng', province: 'Đà Nẵng', provinceCode: '48', destinationId: 'destination:da-nang',
    district: 'Quận Ngũ Hành Sơn', lat: 16.042, lng: 108.248, heroFile: 'da-nang-960.webp',
    streets: ['Trường Sa', 'Lê Văn Hiến', 'Nguyễn Văn Thoại', 'An Thượng 4', 'Hoàng Sa'],
    wards: ['Phường Khuê Mỹ', 'Phường Hòa Hải', 'Phường Mỹ An', 'Phường Thọ Quang'],
    departures: ['TP. Hồ Chí Minh', 'Hà Nội', 'Cần Thơ'],
    specialties: ['Mì Quảng ếch', 'Bánh xèo Bà Dưỡng', 'Gỏi cá Nam Ô', 'Chè sầu Liên'],
  },
  {
    key: 'phu-quoc', city: 'Phú Quốc', province: 'An Giang', provinceCode: '91', destinationId: 'destination:phu-quoc',
    district: 'Thành phố Phú Quốc', lat: 10.185, lng: 103.982, heroFile: 'phu-quoc-960.webp',
    streets: ['Đường Nguyễn Trung Trực', 'Đường Bãi Sao', 'Đường Cửa Cạn', 'Đường Gành Dầu', 'Đường Hàm Ninh'],
    wards: ['Phường An Thới', 'Xã Hàm Ninh', 'Xã Cửa Dương', 'Xã Bãi Thơm'],
    departures: ['TP. Hồ Chí Minh', 'Hà Nội', 'Cần Thơ'],
    specialties: ['Bánh canh ghẹ', 'Còi biên mai nướng', 'Gà rẫy Phú Quốc', 'Nấm tràm hải sản'],
  },
  {
    key: 'da-lat', city: 'Đà Lạt', province: 'Lâm Đồng', provinceCode: '68', destinationId: 'destination:da-lat',
    district: 'Thành phố Đà Lạt', lat: 11.952, lng: 108.435, heroFile: 'da-lat-lake-960.webp',
    streets: ['Đặng Thái Thân', 'Triệu Việt Vương', 'Yersin', 'Bùi Thị Xuân', 'Lâm Viên'],
    wards: ['Phường 2', 'Phường 5', 'Phường 8', 'Phường 11'],
    departures: ['TP. Hồ Chí Minh', 'Nha Trang', 'Biên Hòa'],
    specialties: ['Lẩu bò Ba Toa', 'Bánh mì xíu mại Hoàng Diệu', 'Kem bơ Thanh Thảo', 'Gà nướng cơm lam'],
  },
  {
    key: 'nha-trang', city: 'Nha Trang', province: 'Khánh Hòa', provinceCode: '56', destinationId: 'destination:nha-trang',
    district: 'Thành phố Nha Trang', lat: 12.256, lng: 109.192, heroFile: 'nha-trang-960.webp',
    streets: ['Nguyễn Bỉnh Khiêm', 'Biệt Thự', 'Yersin', 'Tháp Bà', 'Lê Thánh Tôn'],
    wards: ['Phường Xương Huân', 'Phường Vĩnh Thọ', 'Phường Phước Tiến', 'Phường Vĩnh Trường'],
    departures: ['TP. Hồ Chí Minh', 'Đà Lạt', 'Hà Nội'],
    specialties: ['Bánh ướt Diên Khánh', 'Bò nướng Lạc Cảnh', 'Ốc Xuân Anh', 'Yến sào Khánh Hòa'],
  },
  {
    key: 'ha-long', city: 'Hạ Long', province: 'Quảng Ninh', provinceCode: '22', destinationId: 'destination:ha-long',
    district: 'Thành phố Hạ Long', lat: 20.962, lng: 107.095, heroFile: 'ha-long-960.webp',
    streets: ['Vườn Đào', 'Hậu Cần', 'Nguyễn Văn Cừ', 'Lê Thánh Tông', 'Đường Bao Biển'],
    wards: ['Phường Hồng Gai', 'Phường Bạch Đằng', 'Phường Cao Xanh', 'Phường Tuần Châu'],
    departures: ['Hà Nội', 'Hải Phòng', 'Bắc Ninh'],
    specialties: ['Bánh cuốn chả mực', 'Ngán nướng', 'Sá sùng xào cần tỏi', 'Hàu nướng mỡ hành'],
  },
  {
    key: 'hoi-an', city: 'Hội An', province: 'Đà Nẵng', provinceCode: '48', destinationId: 'destination:hoi-an',
    district: 'Thành phố Hội An', lat: 15.892, lng: 108.348, heroFile: 'hoi-an-960.webp',
    streets: ['Lê Lợi', 'Phan Châu Trinh', 'Nguyễn Duy Hiệu', 'Lạc Long Quân', 'Hùng Vương'],
    wards: ['Phường Sơn Phong', 'Phường Tân An', 'Phường Cẩm Phô', 'Xã Cẩm Thanh'],
    departures: ['Đà Nẵng', 'Huế', 'TP. Hồ Chí Minh'],
    specialties: ['Bánh bao bánh vạc', 'Hoành thánh chiên', 'Bánh đập hến xào', 'Chè mè đen Xi'],
  },
  {
    key: 'sa-pa', city: 'Sa Pa', province: 'Lào Cai', provinceCode: '15', destinationId: 'destination:sa-pa',
    district: 'Thị xã Sa Pa', lat: 22.345, lng: 103.852, heroFile: 'sa-pa-960.webp',
    streets: ['Ngũ Chỉ Sơn', 'Điện Biên Phủ', 'N Fansipan', 'Thủ Dầu Một', 'Violet'],
    wards: ['Phường Hàm Rồng', 'Phường Phan Si Păng', 'Xã Tả Phìn', 'Xã Bản Hồ'],
    departures: ['Hà Nội', 'Lào Cai', 'Hải Phòng'],
    specialties: ['Lợn cắp nách quay', 'Cá suối nướng', 'Mèn mén', 'Rượu táo mèo Tây Bắc'],
  },
  {
    key: 'ha-noi', city: 'Hà Nội', province: 'Hà Nội', provinceCode: '01', destinationId: 'destination:ha-noi',
    district: 'Quận Tây Hồ', lat: 21.045, lng: 105.838, heroFile: 'ha-noi-960.webp',
    streets: ['Hàng Gai', 'Nguyễn Hữu Huân', 'Xuân Diệu', 'Thanh Niên', 'Đinh Tiên Hoàng'],
    wards: ['Phường Hàng Bạc', 'Phường Hàng Đào', 'Phường Yên Phụ', 'Phường Quán Thánh'],
    departures: ['TP. Hồ Chí Minh', 'Đà Nẵng', 'Hải Phòng'],
    specialties: ['Bún thang Cầu Gỗ', 'Bánh cuốn Thanh Trì', 'Xôi xéo Hàng Bài', 'Kem Tràng Tiền'],
  },
  {
    key: 'ho-chi-minh', city: 'Thành phố Hồ Chí Minh', province: 'Hồ Chí Minh', provinceCode: '79', destinationId: 'destination:ho-chi-minh',
    district: 'Quận 3', lat: 10.785, lng: 106.692, heroFile: 'ho-chi-minh-960.webp',
    streets: ['Pasteur', 'Nam Kỳ Khởi Nghĩa', 'Võ Văn Tần', 'Lê Thánh Tôn', 'Trần Hưng Đạo'],
    wards: ['Phường Võ Thị Sáu', 'Phường Tân Định', 'Phường Nguyễn Thái Bình', 'Phường Thảo Điền'],
    departures: ['Hà Nội', 'Đà Nẵng', 'Cần Thơ'],
    specialties: ['Bánh xèo Đinh Công Tráng', 'Phá lấu bò Quận 4', 'Bún mắm Chợ Bến Thành', 'Cà phê vợt Phan Đình Phùng'],
  },
  {
    key: 'hue', city: 'Huế', province: 'Huế', provinceCode: '46', destinationId: 'destination:hue',
    district: 'Thành phố Huế', lat: 16.472, lng: 107.578, heroFile: 'hue-960.webp',
    streets: ['Bùi Thị Xuân', 'Võ Thị Sáu', 'Chi Lăng', 'Nguyễn Sinh Cung', 'Kim Long'],
    wards: ['Phường Kim Long', 'Phường Vỹ Dạ', 'Phường Thủy Biều', 'Phường Xuân Phú'],
    departures: ['Đà Nẵng', 'Hà Nội', 'TP. Hồ Chí Minh'],
    specialties: ['Bánh khoái Lạc Thiện', 'Bánh ép Thuận An', 'Cà phê muối Nguyễn Lương Bằng', 'Bánh canh Nam Phổ'],
  },
  {
    key: 'quy-nhon', city: 'Quy Nhơn', province: 'Gia Lai', provinceCode: '52', destinationId: 'destination:quy-nhon',
    district: 'Thành phố Quy Nhơn', lat: 13.765, lng: 109.228, heroFile: 'quy-nhon-coast-960.webp',
    streets: ['Nguyễn Huệ', 'Diên Hồng', 'Ngô Mây', 'Phan Bội Châu', 'Tây Sơn'],
    wards: ['Phường Thị Nại', 'Phường Trần Phú', 'Phường Quang Trung', 'Xã Nhơn Hải'],
    departures: ['TP. Hồ Chí Minh', 'Đà Nẵng', 'Hà Nội'],
    specialties: ['Nem chợ Huyện', 'Bánh ít lá gai', 'Cháo lòng bánh hỏi', 'Gỏi sứa Quy Nhơn'],
  },
  {
    key: 'vung-tau', city: 'Vũng Tàu', province: 'Hồ Chí Minh', provinceCode: '79', destinationId: 'destination:vung-tau',
    district: 'Thành phố Vũng Tàu', lat: 10.358, lng: 107.072, heroFile: 'vung-tau-960.webp',
    streets: ['Phan Chu Trinh', 'Lê Hồng Phong', 'Ba Cu', 'Nguyễn An Ninh', 'Trương Công Định'],
    wards: ['Phường 3', 'Phường 4', 'Phường 8', 'Phường Nguyễn An Ninh'],
    departures: ['TP. Hồ Chí Minh', 'Đồng Nai', 'Bình Dương'],
    specialties: ['Bánh tiêu đậu xanh Đồ Chiểu', 'Hủ tiếu mực Thuận Phúc', 'Kem Alibaba Bãi Trước', 'Ốc tự nhiên Trần Phú'],
  },
];

const INTERIORS = [
  'interior-palace-960.webp', 'interior-royal-960.webp', 'interior-lobby-960.webp',
  'interior-modern-960.webp', 'interior-cozy-960.webp', 'interior-drake-960.webp',
  'interior-london-960.webp', 'interior-riff-960.webp', 'interior-aria-02-960.webp',
  'interior-aria-03-960.webp', 'interior-aria-04-960.webp', 'interior-aria-09-960.webp',
];
const ALL_DEST_PHOTOS = DESTINATIONS.map((d) => d.heroFile);

const FIRST_NAMES = ['Nguyễn', 'Trần', 'Lê', 'Phạm', 'Hoàng', 'Huỳnh', 'Phan', 'Vũ', 'Võ', 'Đặng', 'Bùi', 'Đỗ', 'Hồ', 'Ngô', 'Dương', 'Lý', 'Trương', 'Đinh', 'Lâm', 'Tạ'];
const MID_NAMES = ['Thiên', 'Bảo', 'Gia', 'Nhật', 'Anh', 'Khánh', 'Quốc', 'Thanh', 'Ngọc', 'Phương', 'Minh', 'Đình', 'Thùy', 'Hồng', 'Xuân', 'Tuấn', 'Đức', 'Kim', 'Mỹ', 'Văn'];
const LAST_NAMES = ['An', 'Bình', 'Châu', 'Dũng', 'Hà', 'Hải', 'Hân', 'Hiếu', 'Huy', 'Khang', 'Khôi', 'Kiệt', 'Lan', 'Linh', 'Long', 'Mai', 'My', 'Nam', 'Ngân', 'Nhi', 'Phúc', 'Quân', 'Tâm', 'Thảo', 'Trang', 'Trâm', 'Tùng', 'Vy', 'Yến', 'Đạt'];

function reviewerName(seed: number): string {
  return `${FIRST_NAMES[(seed * 3) % FIRST_NAMES.length]} ${MID_NAMES[(seed * 7 + 2) % MID_NAMES.length]} ${LAST_NAMES[(seed * 11 + 5) % LAST_NAMES.length]}`;
}
function reviewerAvatar(seed: number): string {
  return `/images/avatars/av-${String((seed % 20) + 1).padStart(2, '0')}.jpg`;
}

// 50 BRAND-NEW Hotels (Batch 2 — zero overlap with existing 308 hotels)
const BATCH2_50_HOTELS: Array<[string, string, 'hotel' | 'resort' | 'villa' | 'homestay' | 'apartment', number, number]> = [
  // Đà Nẵng (5)
  ['da-nang', 'Sheraton Grand Danang Resort & Convention', 'resort', 5, 3850000],
  ['da-nang', 'Hyatt Regency Danang Residences Non Nước', 'resort', 5, 4450000],
  ['da-nang', 'Four Points by Sheraton Danang Biển', 'hotel', 5, 2290000],
  ['da-nang', 'À La Carte Danang Beach Suites', 'apartment', 4, 1650000],
  ['da-nang', 'Haian Beach Hotel & Spa Mỹ Khê', 'hotel', 4, 1520000],
  // Phú Quốc (5)
  ['phu-quoc', 'JW Marriott Phu Quoc Emerald Bay', 'resort', 5, 6900000],
  ['phu-quoc', 'Premier Village Phu Quoc Resort Mũi Ông Đội', 'villa', 5, 5200000],
  ['phu-quoc', 'Crowne Plaza Phu Quoc Starbay Bắc Đảo', 'resort', 5, 2850000],
  ['phu-quoc', 'Pullman Phu Quoc Beach Resort Bãi Trường', 'resort', 5, 3150000],
  ['phu-quoc', 'Mango Bay Resort Ông Lang Eco Bungalow', 'homestay', 4, 1890000],
  // Đà Lạt (5)
  ['da-lat', 'Dalat Palace Heritage Hotel 1922', 'hotel', 5, 3950000],
  ['da-lat', 'Swiss-Belresort Tuyền Lâm Đà Lạt', 'resort', 5, 1950000],
  ['da-lat', 'Terracotta Hotel & Resort Hồ Tuyền Lâm', 'resort', 4, 1580000],
  ['da-lat', 'Ladalat Hotel Thung Lũng Tình Yêu', 'hotel', 5, 1490000],
  ['da-lat', 'The Kupid Hill Homestay Rừng Thông', 'homestay', 4, 920000],
  // Nha Trang (4)
  ['nha-trang', 'InterContinental Nha Trang Trần Phú', 'hotel', 5, 3350000],
  ['nha-trang', 'Mia Resort Nha Trang Bãi Đông Cliff', 'resort', 5, 4150000],
  ['nha-trang', 'Sheraton Nha Trang Hotel & Spa', 'hotel', 5, 2650000],
  ['nha-trang', 'Boma Resort Nha Trang Vĩnh Hòa', 'resort', 5, 2390000],
  // Hạ Long (4)
  ['ha-long', 'Vinpearl Resort & Spa Hạ Long Đảo Rều', 'resort', 5, 2950000],
  ['ha-long', 'Wyndham Legend Halong Bãi Cháy', 'hotel', 5, 1850000],
  ['ha-long', 'Novotel Ha Long Bay Center', 'hotel', 4, 1590000],
  ['ha-long', 'À La Carte Ha Long Bay Sky Suites', 'apartment', 5, 1690000],
  // Hội An (4)
  ['hoi-an', 'Four Seasons Resort The Nam Hai Hội An', 'villa', 5, 7800000],
  ['hoi-an', 'Victoria Hoi An Beach Resort Cửa Đại', 'resort', 4, 2450000],
  ['hoi-an', 'Moire Hoi An Vignette Collection', 'hotel', 5, 3250000],
  ['hoi-an', 'Bay Resort Hoi An Cẩm Nam', 'resort', 5, 2590000],
  // Sa Pa (4)
  ['sa-pa', 'Pao Sapa Leisure Hotel Mường Hoa', 'hotel', 5, 2150000],
  ['sa-pa', 'Lady Hill Sapa Resort Đỉnh Đồi', 'resort', 5, 2490000],
  ['sa-pa', 'BB Hotel Sapa Quảng Trường Trung Tâm', 'hotel', 4, 1450000],
  ['sa-pa', 'Laxsik Ecolodge Lao Chải Sapa', 'homestay', 4, 1680000],
  // Hà Nội (4)
  ['ha-noi', 'Capella Hanoi Hoàn Kiếm Luxury', 'hotel', 5, 6800000],
  ['ha-noi', 'JW Marriott Hotel Hanoi Mỹ Đình', 'hotel', 5, 4450000],
  ['ha-noi', 'InterContinental Hanoi Westlake Hồ Tây', 'resort', 5, 3650000],
  ['ha-noi', 'Apricot Hotel Hồ Hoàn Kiếm', 'hotel', 5, 2790000],
  // TP. Hồ Chí Minh (4)
  ['ho-chi-minh', 'Park Hyatt Saigon Quảng Trường Lam Sơn', 'hotel', 5, 6400000],
  ['ho-chi-minh', 'Caravelle Saigon Heritage Hotel', 'hotel', 5, 3550000],
  ['ho-chi-minh', 'Mia Saigon Luxury Boutique Thảo Điền', 'resort', 5, 4350000],
  ['ho-chi-minh', 'Liberty Central Saigon Citypoint', 'hotel', 4, 1980000],
  // Huế (4)
  ['hue', 'Vedana Lagoon Resort & Spa Phá Tam Giang', 'villa', 5, 3650000],
  ['hue', 'Indochine Palace Huế Trung Tâm', 'hotel', 5, 2190000],
  ['hue', 'Melia Vinpearl Hue Skyview', 'hotel', 5, 1950000],
  ['hue', 'Alba Wellness Valley by Fusion Huế', 'resort', 5, 2890000],
  // Quy Nhơn (4)
  ['quy-nhon', 'FLC Luxury Resort Quy Nhơn Nhơn Lý', 'resort', 5, 2650000],
  ['quy-nhon', 'Seaside Boutique Resort Quy Nhơn Bãi Xép', 'resort', 4, 1790000],
  ['quy-nhon', 'Casa Marina Resort Quy Nhơn Ghềnh Ráng', 'resort', 4, 1950000],
  ['quy-nhon', 'L’Amor Boutique Hotel Quy Nhơn', 'hotel', 4, 1180000],
  // Vũng Tàu (3)
  ['vung-tau', 'Pullman Vung Tau Bãi Sau Conference', 'hotel', 5, 2350000],
  ['vung-tau', 'Malibu Hotel Vũng Tàu Lê Hồng Phong', 'hotel', 4, 1450000],
  ['vung-tau', 'Premier Pearl Hotel Vũng Tàu Rooftop Pool', 'hotel', 4, 1520000],
];

// 50 BRAND-NEW Tourist Attractions (Batch 2)
const BATCH2_50_ATTRACTIONS: Array<[string, string, string]> = [
  ['da-nang', 'Bãi Đá Đen Ghềnh Bàng Bán Đảo Sơn Trà', 'Bãi đá tự nhiên hoang sơ với làn nước trong xanh lý tưởng để lặn ngắm san hô và cắm trại.'],
  ['da-nang', 'Chùa Quan Thế Âm Ngũ Hành Sơn', 'Ngôi cổ tự thanh tịnh nép mình bên chân núi Kim Sơn cùng bảo tàng văn hóa Phật giáo độc đáo.'],
  ['da-nang', 'Công Viên APEC Vòm Diều Sông Hàn', 'Công trình kiến trúc mái vòm cánh diều hiện đại, địa điểm check-in nghệ thuật nổi tiếng Đà Nẵng.'],
  ['da-nang', 'Hồ Hòa Trung Thảo Nguyên Xanh Đà Nẵng', 'Hồ nước nhân tạo với đồng cỏ xanh mướt như thảo nguyên, cực hợp chèo thuyền và cắm trại cuối tuần.'],
  ['da-nang', 'Làng Đá Mỹ Nghệ Non Nước 400 Năm', 'Làng nghề điêu khắc đá cẩm thạch truyền thống nổi tiếng dưới chân danh thắng Ngũ Hành Sơn.'],

  ['phu-quoc', 'Mũi Gành Dầu Ngắm Đường Chân Trời', 'Mũi đất nhô ra biển ở cực Bắc Phú Quốc với bãi cát cong mịn, nước êm và hải sản tươi rẻ.'],
  ['phu-quoc', 'Bãi Ông Lang Phú Quốc Yên Bình', 'Bãi biển hoang sơ với hàng cây xanh rì rào và cảnh hoàng hôn dịu êm tránh xa sự ồn ào.'],
  ['phu-quoc', 'Nhà Tù Phú Quốc Di Tích Lịch Sử Quốc Gia', 'Khu di tích lịch sử thiêng liêng tái hiện tinh thần kiên cường bất khuất của thế hệ cha ông.'],
  ['phu-quoc', 'Hòn Móng Tay Thiên Đường Biển Xanh', 'Hòn đảo nhỏ thuộc quần đảo An Thới nổi tiếng với hàng dừa nghiêng và làn nước trong như pha lê.'],
  ['phu-quoc', 'Chùa Hộ Quốc Thiền Viện Trúc Lâm Phú Quốc', 'Ngôi chùa lớn nhất đồng bằng sông Cửu Long với thế tựa sơn hướng hải đón bình minh tuyệt đẹp.'],

  ['da-lat', 'Rừng Thông Đồi Thiên Phúc Đức', 'Tọa độ săn mây và ngắm cây thông cô đơn nổi tiếng chỉ cách trung tâm Đà Lạt khoảng 6km.'],
  ['da-lat', 'Ga Đà Lạt Cổ Kính Hơn 80 Năm', 'Nhà ga xe lửa cổ đẹp nhất Đông Dương với kiến trúc 3 mái chóp mô phỏng đỉnh núi Langbiang.'],
  ['da-lat', 'Thác Voi & Chùa Linh Ẩn Ngoại Ô Đà Lạt', 'Cụm thắng cảnh ngoạn mục với ngọn thác hùng vĩ và tượng Quan Âm cao nhất Lâm Đồng.'],
  ['da-lat', 'Khu Du Lịch Lá Phong & Rừng Hoa Đà Lạt', 'Khu vườn Nhật Bản thơ mộng giữa rừng lá phong đỏ, hồ cá Koi và kiến trúc nhà mái độc đáo.'],
  ['da-lat', 'Cánh Đồng Hoa Cẩm Tú Cầu Trại Mát', 'Vườn hoa cẩm tú cầu nở rộ quanh năm rộng hàng hecta với cầu bàn tay vàng cực kỳ ăn ảnh.'],

  ['nha-trang', 'Bãi Dài Cam Ranh Cát Trắng Hoang Sơ', 'Đường bờ biển dài hàng chục km với cát mịn, sóng hiền hòa và hàng loạt khu nghỉ dưỡng cao cấp.'],
  ['nha-trang', 'Hòn Tằm Nha Trang Tắm Bùn Trên Đảo', 'Khu nghỉ dưỡng đảo xanh với tổ hợp tắm bùn khoáng trên đảo lớn nhất Việt Nam hướng vịnh biển.'],
  ['nha-trang', 'Chùa Long Sơn Tượng Phật Trắng Nha Trang', 'Ngôi chùa cổ nổi tiếng với tượng Kim Thân Phật Tổ cao 24m tọa lạc trên đỉnh đồi Trại Thủy.'],
  ['nha-trang', 'Hang Rái & Vịnh Vĩnh Hy Gần Nha Trang', 'Thềm san hô cổ hóa thạch kỳ ảo bên làn sóng biển bạc – điểm chụp bình minh đẹp hàng đầu Nam Trung Bộ.'],

  ['ha-long', 'Núi Bài Thơ Ngắm Toàn Cảnh Hạ Long', 'Ngọn núi đá vôi ngay trung tâm Hòn Gai lưu giữ bài thơ khắc đá cổ của vua Lê Thánh Tông.'],
  ['ha-long', 'Vịnh Bái Tử Long Hoang Sơ Thanh Bình', 'Vùng vịnh liền kề Hạ Long với hàng trăm đảo đá vôi nguyên sơ và những bãi tắm vắng người.'],
  ['ha-long', 'Động Thiên Cung Nhũ Đá Kỳ Ảo', 'Hang động lộng lẫy bậc nhất vịnh Hạ Long với vòm trần cao và ánh sáng phản chiếu lung linh.'],
  ['ha-long', 'Đảo Tuần Châu & Cảng Tàu Quốc Tế', 'Hòn đảo giải trí hiện đại với bãi biển nhân tạo dài 2km và bến xuất phát các du thuyền 5 sao.'],

  ['hoi-an', 'Cù Lao Chàm Khu Dự Trữ Sinh Quyển', 'Cụm đảo xanh nói không với túi nilon, nổi tiếng với Bãi Ông, giếng cổ Chăm và lặn san hô.'],
  ['hoi-an', 'Chùa Cầu Lai Viễn Kiều Biểu Tượng Hội An', 'Cây cầu gỗ có mái che hơn 400 năm tuổi bắc qua nhánh sông nhỏ giữa lòng phố cổ Hội An.'],
  ['hoi-an', 'Hội Quán Phúc Kiến Kiến Trúc Cổ Hoa Kiều', 'Công trình kiến trúc chạm trổ tinh xảo rực sắc đỏ son ngay trên trục phố đi bộ Trần Phú.'],
  ['hoi-an', 'Bãi Biển Hà My Yên Tĩnh Gần Hội An', 'Bãi biển xinh đẹp với hàng dừa thẳng tắp, cát trắng mịn và không gian nghỉ dưỡng riêng tư.'],

  ['sa-pa', 'Đỉnh Hàm Rồng Vườn Lan & Sân Mây Sa Pa', 'Công viên sinh thái trên đỉnh núi ngay trung tâm thị xã với vườn hoa bốn mùa và cổng trời ngắm phố.'],
  ['sa-pa', 'Bản Tả Phìn & Tu Viện Cổ Rêu Phong', 'Ngôi làng của người Dao Đỏ nổi tiếng với trải nghiệm tắm lá thuốc cổ truyền và phế tích tu viện Pháp.'],
  ['sa-pa', 'Cầu Kính Rồng Mây Đỉnh Đèo Ô Quy Hồ', 'Cây cầu kính trong suốt vươn ra vách núi ở độ cao hơn 2.000m mang lại cảm giác mạnh đầy phấn khích.'],
  ['sa-pa', 'Chợ Phiên Bắc Hà Sắc Màu Vùng Cao', 'Phiên chợ truyền thống lớn nhất Tây Bắc họp mỗi sáng Chủ nhật rực rỡ sắc thổ cẩm và đặc sản núi rừng.'],

  ['ha-noi', 'Văn Miếu Quốc Tử Giám Trường Đại Học Đầu Tiên', 'Quần thể di tích nho học gần 1.000 năm tuổi với Khuê Văn Các và 82 bia tiến sĩ di sản tư liệu thế giới.'],
  ['ha-noi', 'Chùa Trấn Quốc Cổ Tự 1.500 Năm Hồ Tây', 'Ngôi chùa cổ nhất Thăng Long – Hà Nội nằm trên bán đảo nhỏ giữa sóng nước Hồ Tây thơ mộng.'],
  ['ha-noi', 'Bảo Tàng Dân Tộc Học Việt Nam', 'Không gian văn hóa sống động tái hiện nhà rông, nhà dài và đời sống của 54 dân tộc anh em.'],
  ['ha-noi', 'Làng Cổ Đường Lâm Sơn Tây Hà Nội', 'Ngôi làng đá ong trăm tuổi lưu giữ nguyên vẹn cổng làng Mông Phụ, giếng nước và đình cổ Bắc Bộ.'],

  ['ho-chi-minh', 'Dinh Độc Lập Hội Trường Thống Nhất', 'Công trình kiến trúc hiện đại biểu tượng gắn liền với dấu mốc lịch sử thống nhất đất nước 30/4/1975.'],
  ['ho-chi-minh', 'Bảo Tàng Mỹ Thuật TP.HCM Kiến Trúc Đông Dương', 'Tòa biệt thự vàng cổ điển mang phong cách Pháp – Hoa lưu giữ hàng nghìn tác phẩm hội họa quý giá.'],
  ['ho-chi-minh', 'Chùa Ngọc Hoàng Phước Hải Cổ Tự', 'Ngôi chùa cổ linh thiêng hơn 100 năm tuổi với nghệ thuật chạm khắc gỗ tinh xảo giữa Quận 1.'],
  ['ho-chi-minh', 'Khu Đô Thị Thảo Điền & Saigon Riverfront', 'Khu phố sáng tạo ven sông Sài Gòn quy tụ quán cà phê nghệ thuật, nhà hàng quốc tế và công viên mát lành.'],

  ['hue', 'Chùa Thiên Mụ Linh Mụ Cổ Tự Bên Sông Hương', 'Ngôi chùa biểu tượng hơn 400 năm của cố đô Huế với tháp Phước Duyên 7 tầng soi bóng sông Hương.'],
  ['hue', 'Lăng Tự Đức Khiêm Lăng Thơ Mộng', 'Ngôi lăng tẩm mang vẻ đẹp sơn thủy hữu tình như một công viên rộng lớn giữa rừng thông xứ Huế.'],
  ['hue', 'Cầu Trường Tiền 6 Nhịp 12 Vài Sông Hương', 'Cây cầu thép trăm tuổi chứng nhân lịch sử của Huế, đổi sắc ánh sáng rực rỡ mỗi tối bên phố đi bộ.'],
  ['hue', 'Rừng Ngập Mặn Rú Chá Phá Tam Giang', 'Khu rừng nguyên sinh độc đáo phủ sắc vàng rực vào mùa thu bên đầm phá lớn nhất Đông Nam Á.'],

  ['quy-nhon', 'Eo Gió Nhơn Lý Con Đường Ven Biển Tuyệt Đẹp', 'Cung đường đi bộ có lan can đỏ uốn lượn quanh vách đá dựng đứng đón gió biển trong lành.'],
  ['quy-nhon', 'Khu Du Lịch Ghềnh Ráng Tiên Sa & Bãi Đá Trứng', 'Bãi đá cuội tròn nhẵn như trứng chim khổng lồ gắn liền với đồi thi nhân Hàn Mặc Tử.'],
  ['quy-nhon', 'Tháp Bánh Ít Quần Thể Tháp Chăm Hùng Vĩ', 'Cụm 4 ngọn tháp Chăm cổ nằm trên đỉnh đồi cao nhìn xuống cánh đồng lúa và dòng sông Kôn êm đềm.'],
  ['quy-nhon', 'Làng Chài Bãi Xép Quy Nhơn Bình Yên', 'Làng biển nhỏ mộc mạc với bãi cát vàng hình lưỡi liềm và những quán cà phê gỗ sát sóng.'],

  ['vung-tau', 'Tượng Chúa Kitô Vua Đỉnh Núi Nhỏ', 'Biểu tượng nổi tiếng của Vũng Tàu với hơn 800 bậc đá và tầm nhìn 360 độ ôm trọn biển trời.'],
  ['vung-tau', 'Hòn Bà Vũng Tàu Con Đường Đi Bộ Giữa Biển', 'Ngôi miếu cổ trên đảo đá nhỏ chỉ hiện lối đi đá khi thủy triều rút vào ngày rằm và mùng một.'],
  ['vung-tau', 'Đồi Con Heo Bãi Sau Vũng Tàu', 'Ngọn đồi hoang sơ đầy chất bụi bặm ngay sát Bãi Sau, điểm ngắm bình minh và toàn cảnh đường Thùy Vân.'],
];

// 50 BRAND-NEW Tours (Batch 2)
const BATCH2_50_TOURS: Array<[string, string, number, number, 'beach' | 'culture' | 'nature' | 'resort' | 'adventure', number]> = [
  ['da-nang', 'Đà Nẵng – Làng Đá Non Nước – Bãi Đá Đen Sơn Trà 2N1Đ', 2, 1, 'adventure', 2190000],
  ['da-nang', 'Đà Nẵng – Hội An – Huế Con Đường Di Sản Miền Trung 4N3Đ', 4, 3, 'culture', 5290000],
  ['da-nang', 'Đà Nẵng Nghỉ Dưỡng 5 Sao Mỹ Khê & Tắm Onsen Núi Thần Tài 3N2Đ', 3, 2, 'resort', 4690000],
  ['da-nang', 'Đà Nẵng Food Tour Đêm – Công Viên APEC – Hồ Hòa Trung 2N1Đ', 2, 1, 'nature', 2090000],
  ['da-nang', 'Đà Nẵng – Bà Nà Hills Cầu Vàng – Rừng Dừa Bảy Mẫu 3N2Đ', 3, 2, 'culture', 3790000],

  ['phu-quoc', 'Phú Quốc Mũi Gành Dầu – Bãi Ông Lang – Chùa Hộ Quốc 3N2Đ', 3, 2, 'nature', 3590000],
  ['phu-quoc', 'Phú Quốc Lặn Biển Hòn Móng Tay – Hòn Mây Rút – Sunset Town 3N2Đ', 3, 2, 'beach', 3990000],
  ['phu-quoc', 'Phú Quốc Tuần Trăng Mật Villa Hồ Bơi Riêng 4N3Đ', 4, 3, 'resort', 6890000],
  ['phu-quoc', 'Phú Quốc Khám Phá Nhà Tù Lịch Sử – Bãi Sao – Làng Chài Hàm Ninh 2N1Đ', 2, 1, 'culture', 2490000],
  ['phu-quoc', 'Phú Quốc Trọn Gói Gia Đình Safari & Công Viên Nước Aquatopia 3N2Đ', 3, 2, 'resort', 4590000],

  ['da-lat', 'Đà Lạt Săn Mây Đồi Thiên Phúc Đức – Ga Cổ – Cẩm Tú Cầu 3N2Đ', 3, 2, 'nature', 2890000],
  ['da-lat', 'Đà Lạt Thác Voi – Chùa Linh Ẩn – Vườn Cà Phê Chồn Mê Linh 2N1Đ', 2, 1, 'nature', 2190000],
  ['da-lat', 'Đà Lạt Nghỉ Dưỡng Resort Tuyền Lâm & Đêm Nhạc Acoustic 3N2Đ', 3, 2, 'resort', 3990000],
  ['da-lat', 'Đà Lạt Trekking Rừng Thông Bidoup – Cắm Trại Suối 2N1Đ', 2, 1, 'adventure', 2690000],
  ['da-lat', 'Đà Lạt Lãng Mạn Cho Cặp Đôi: Rừng Lá Phong & Hoàng Hôn Đồi Chè 3N2Đ', 3, 2, 'resort', 3490000],

  ['nha-trang', 'Nha Trang – Bãi Dài Cam Ranh – Hang Rái – Vịnh Vĩnh Hy 3N2Đ', 3, 2, 'beach', 3790000],
  ['nha-trang', 'Nha Trang Nghỉ Dưỡng Hòn Tằm Tắm Bùn Đảo & Lặn San Hô 3N2Đ', 3, 2, 'resort', 4290000],
  ['nha-trang', 'Nha Trang Chùa Long Sơn – Tháp Bà Ponagar – Du Thuyền Hoàng Hôn 2N1Đ', 2, 1, 'culture', 2390000],
  ['nha-trang', 'Nha Trang – Đảo Bình Hưng Tôm Hùm & Bãi Kinh 3N2Đ', 3, 2, 'beach', 3590000],

  ['ha-long', 'Hạ Long – Vịnh Bái Tử Long Du Thuyền Hoang Sơ 2N1Đ', 2, 1, 'nature', 4190000],
  ['ha-long', 'Hạ Long Động Thiên Cung – Đảo Tuần Châu – Phố Cổ Bãi Cháy 2N1Đ', 2, 1, 'beach', 2390000],
  ['ha-long', 'Hạ Long – Cát Bà Chèo Kayak Hang Sáng Tối 3N2Đ', 3, 2, 'adventure', 4490000],
  ['ha-long', 'Hạ Long Nghỉ Dưỡng Đảo Rều 5 Sao & Tắm Khoáng Quang Hanh 3N2Đ', 3, 2, 'resort', 5390000],

  ['hoi-an', 'Hội An – Cù Lao Chàm Lặn San Hô & Đêm Đèn Lồng Chùa Cầu 2N1Đ', 2, 1, 'beach', 2490000],
  ['hoi-an', 'Hội An Kiến Trúc Cổ Hội Quán – Biển Hà My – Làng Mộc Kim Bồng 3N2Đ', 3, 2, 'culture', 3290000],
  ['hoi-an', 'Hội An Retreat 5 Sao Ven Biển & Yoga Bình Minh 3N2Đ', 3, 2, 'resort', 4890000],
  ['hoi-an', 'Hội An – Đà Nẵng Food Tour Miền Trung Trọn Vị 3N2Đ', 3, 2, 'culture', 3190000],

  ['sa-pa', 'Sa Pa Đỉnh Hàm Rồng – Cầu Kính Rồng Mây – Bản Tả Phìn 3N2Đ', 3, 2, 'adventure', 3390000],
  ['sa-pa', 'Sa Pa – Chợ Phiên Bắc Hà Sắc Màu Tây Bắc 3N2Đ', 3, 2, 'culture', 3590000],
  ['sa-pa', 'Sa Pa Nghỉ Dưỡng Ecolodge Bản Làng & Tắm Lá Dao Đỏ 3N2Đ', 3, 2, 'resort', 4290000],
  ['sa-pa', 'Sa Pa – Y Tý Săn Biển Mây & Ruộng Bậc Thang 3N2Đ', 3, 2, 'adventure', 3790000],

  ['ha-noi', 'Hà Nội Văn Miếu – Chùa Trấn Quốc – Bảo Tàng Dân Tộc Học 2N1Đ', 2, 1, 'culture', 2290000],
  ['ha-noi', 'Hà Nội – Làng Cổ Đường Lâm – Ba Vì Xanh Mát 2N1Đ', 2, 1, 'nature', 2390000],
  ['ha-noi', 'Hà Nội – Hạ Long Liên Tuyến Thủ Đô & Kỳ Quan 4N3Đ', 4, 3, 'culture', 5590000],
  ['ha-noi', 'Hà Nội Luxury Stay Hồ Hoàn Kiếm & Nhà Hát Lớn 3N2Đ', 3, 2, 'resort', 4790000],

  ['ho-chi-minh', 'Sài Gòn Dinh Độc Lập – Bảo Tàng Mỹ Thuật – Chùa Ngọc Hoàng 2N1Đ', 2, 1, 'culture', 2290000],
  ['ho-chi-minh', 'Sài Gòn – Tây Ninh Núi Bà Đen – Củ Chi 2N1Đ', 2, 1, 'nature', 2590000],
  ['ho-chi-minh', 'Sài Gòn – Bến Tre – Cần Thơ Chợ Nổi & Miệt Vườn Trái Cây 3N2Đ', 3, 2, 'nature', 3690000],
  ['ho-chi-minh', 'Sài Gòn Boutique Stay Thảo Điền & Saigon Waterbus Hoàng Hôn 2N1Đ', 2, 1, 'resort', 3190000],

  ['hue', 'Huế Chùa Thiên Mụ – Lăng Tự Đức – Cầu Trường Tiền Về Đêm 2N1Đ', 2, 1, 'culture', 2190000],
  ['hue', 'Huế Rừng Ngập Mặn Rú Chá – Đầm Chuồn – Nghỉ Dưỡng Suối Khoáng Alba 3N2Đ', 3, 2, 'resort', 4190000],
  ['hue', 'Huế – Hội An Đèo Hải Vân Tuyệt Đẹp 3N2Đ', 3, 2, 'nature', 3490000],
  ['hue', 'Huế Ẩm Thực Cung Đình & Thuyền Rồng Nghe Ca Huế 2N1Đ', 2, 1, 'culture', 2390000],

  ['quy-nhon', 'Quy Nhơn Eo Gió – Ghềnh Ráng Tiên Sa – Tháp Bánh Ít 3N2Đ', 3, 2, 'culture', 3290000],
  ['quy-nhon', 'Quy Nhơn Làng Chài Bãi Xép – Lặn San Hô Hòn Khô 2N1Đ', 2, 1, 'beach', 2390000],
  ['quy-nhon', 'Quy Nhơn Nghỉ Dưỡng Resort Nhơn Lý & Safari FLC 3N2Đ', 3, 2, 'resort', 4390000],
  ['quy-nhon', 'Quy Nhơn – Mũi Điện Phú Yên Đón Bình Minh Đầu Tiên 3N2Đ', 3, 2, 'adventure', 3690000],

  ['vung-tau', 'Vũng Tàu Tượng Chúa Kitô – Hòn Bà – Đồi Con Heo 2N1Đ', 2, 1, 'beach', 1790000],
  ['vung-tau', 'Vũng Tàu – Côn Đảo Tâm Linh & Biển Hoang Sơ 3N2Đ', 3, 2, 'beach', 5890000],
  ['vung-tau', 'Vũng Tàu Nghỉ Dưỡng 5 Sao Bãi Sau & Hải Sản Tươi Sống 2N1Đ', 2, 1, 'resort', 2990000],
];

// 50 BRAND-NEW Cẩm nang / Blogs (Batch 2)
const BATCH2_50_BLOGS: Array<[string, string, string, string, string[]]> = [
  ['da-nang', 'Kinh nghiệm lặn ngắm san hô Ghềnh Bàng & khám phá Bán đảo Sơn Trà hoang sơ', '2 ngày 1 đêm', '1.600.000đ - 2.500.000đ', ['Đà Nẵng', 'Ghềnh Bàng', 'Sơn Trà']],
  ['da-nang', 'Bản đồ cà phê view biển Mỹ Khê & sông Hàn đẹp nhất Đà Nẵng 2026', '2 ngày 1 đêm', '1.200.000đ - 2.000.000đ', ['Đà Nẵng', 'Cà phê', 'View biển']],
  ['da-nang', 'Lịch trình Đà Nẵng – Huế – Hội An 5N4Đ cho người đi miền Trung lần đầu', '5 ngày 4 đêm', '6.000.000đ - 8.500.000đ', ['Đà Nẵng', 'Huế', 'Hội An']],
  ['da-nang', 'Mẹo săn phòng resort 5 sao dọc biển Non Nước Đà Nẵng giá tốt quanh năm', '3 ngày 2 đêm', '4.800.000đ - 7.500.000đ', ['Đà Nẵng', 'Resort', 'Tiết kiệm']],
  ['da-nang', 'Trải nghiệm cắm trại hồ Hòa Trung & chèo SUP bình minh bãi biển Mân Thái', '2 ngày 1 đêm', '1.400.000đ - 2.200.000đ', ['Đà Nẵng', 'Cắm trại', 'SUP']],

  ['phu-quoc', 'So sánh Bãi Sao, Bãi Khem và Bãi Ông Lang: Bãi biển nào đẹp nhất Phú Quốc?', '3 ngày 2 đêm', '4.200.000đ - 6.000.000đ', ['Phú Quốc', 'Bãi biển', 'So sánh']],
  ['phu-quoc', 'Kinh nghiệm đi Bắc đảo Phú Quốc: Mũi Gành Dầu, Rạch Vẹm và rừng nguyên sinh', '3 ngày 2 đêm', '3.800.000đ - 5.400.000đ', ['Phú Quốc', 'Bắc đảo', 'Thiên nhiên']],
  ['phu-quoc', 'Cẩm nang mua đặc sản Phú Quốc chuẩn gốc: Nước mắm, hồ tiêu và rượu sim', '2 ngày 1 đêm', '1.500.000đ - 2.800.000đ', ['Phú Quốc', 'Đặc sản', 'Mua sắm']],
  ['phu-quoc', 'Lịch trình tuần trăng mật Phú Quốc 4N3Đ lãng mạn tại villa sát biển', '4 ngày 3 đêm', '8.500.000đ - 13.000.000đ', ['Phú Quốc', 'Cặp đôi', 'Villa']],
  ['phu-quoc', 'Đi Phú Quốc mùa mưa tháng 6–9 có vui không? Mẹo chọn điểm chơi không lo thời tiết', '3 ngày 2 đêm', '3.400.000đ - 4.900.000đ', ['Phú Quốc', 'Mẹo du lịch', 'Kinh nghiệm']],

  ['da-lat', 'Kinh nghiệm đi tàu hỏa cổ Ga Đà Lạt – Trại Mát & check-in chùa Ve Chai', '1 ngày', '500.000đ - 900.000đ', ['Đà Lạt', 'Ga Đà Lạt', 'Trại Mát']],
  ['da-lat', 'Top 10 quán lẩu bò, gà nướng cơm lam và bánh mì xíu mại ăn là ghiền ở Đà Lạt', '3 ngày 2 đêm', '1.800.000đ - 2.700.000đ', ['Đà Lạt', 'Ẩm thực', 'Quán ngon']],
  ['da-lat', 'Hướng dẫn trekking & cắm trại săn mây Đồi Thiên Phúc Đức an toàn cho người mới', '2 ngày 1 đêm', '1.600.000đ - 2.500.000đ', ['Đà Lạt', 'Săn mây', 'Camping']],
  ['da-lat', 'Cẩm nang du lịch Đà Lạt ngoại ô: Thác Voi, chùa Linh Ẩn và cung đường Tà Nung', '2 ngày 1 đêm', '1.700.000đ - 2.600.000đ', ['Đà Lạt', 'Tà Nung', 'Ngoại ô']],
  ['da-lat', 'Mặc gì đi Đà Lạt mùa lạnh? Gợi ý phối đồ sống ảo siêu hợp giữa rừng thông', '3 ngày 2 đêm', '2.500.000đ - 3.800.000đ', ['Đà Lạt', 'Check-in', 'Thời trang']],

  ['nha-trang', 'Cẩm nang cung đường biển đẹp nhất Việt Nam: Nha Trang – Bãi Dài – Vĩnh Hy – Hang Rái', '3 ngày 2 đêm', '3.600.000đ - 5.200.000đ', ['Nha Trang', 'Vĩnh Hy', 'Hang Rái']],
  ['nha-trang', 'Review tắm bùn khoáng tại Hòn Tằm & I-Resort Nha Trang: Nên chọn nơi nào?', '2 ngày 1 đêm', '2.200.000đ - 3.400.000đ', ['Nha Trang', 'Tắm bùn', 'Review']],
  ['nha-trang', 'Du lịch Nha Trang tự túc bằng tàu hỏa 5 sao từ TP.HCM: Giá vé & trải nghiệm thật', '3 ngày 2 đêm', '3.100.000đ - 4.500.000đ', ['Nha Trang', 'Tàu hỏa', 'Tự túc']],
  ['nha-trang', 'Gợi ý 8 quán ốc, bò nướng Lạc Cảnh và hải sản bờ kè chuẩn vị người Nha Trang', '2 ngày 1 đêm', '1.500.000đ - 2.400.000đ', ['Nha Trang', 'Ẩm thực', 'Hải sản']],

  ['ha-long', 'Kinh nghiệm khám phá Vịnh Bái Tử Long yên bình: Lịch trình tàu & đảo hoang sơ', '2 ngày 1 đêm', '3.600.000đ - 5.400.000đ', ['Hạ Long', 'Bái Tử Long', 'Du thuyền']],
  ['ha-long', 'Cẩm nang tắm khoáng nóng Quang Hanh kết hợp nghỉ dưỡng Hạ Long mùa thu đông', '2 ngày 1 đêm', '3.200.000đ - 4.800.000đ', ['Hạ Long', 'Onsen', 'Nghỉ dưỡng']],
  ['ha-long', 'Lịch trình kết hợp Hạ Long – Đảo Cát Bà 3N2Đ đi phà Tuần Châu siêu tiện lợi', '3 ngày 2 đêm', '3.800.000đ - 5.500.000đ', ['Hạ Long', 'Cát Bà', 'Biển đảo']],
  ['ha-long', 'Top góc chụp hoàng hôn & quán cà phê view cầu Bãi Cháy đẹp mê mẩn ở Hạ Long', '2 ngày 1 đêm', '1.800.000đ - 2.800.000đ', ['Hạ Long', 'Check-in', 'Cà phê']],

  ['hoi-an', 'Kinh nghiệm đi đảo Cù Lao Chàm trong ngày từ Hội An: Cano, lặn san hô & hải sản', '1 ngày', '750.000đ - 1.150.000đ', ['Hội An', 'Cù Lao Chàm', 'Lặn biển']],
  ['hoi-an', 'Đi dạo Hội An buổi sáng sớm: Khám phá Chùa Cầu, Hội quán Phúc Kiến không chen chúc', '2 ngày 1 đêm', '1.800.000đ - 2.800.000đ', ['Hội An', 'Phố cổ', 'Di sản']],
  ['hoi-an', 'Review làng mộc Kim Bồng & lớp học làm đèn lồng thủ công truyền thống Hội An', '2 ngày 1 đêm', '1.900.000đ - 3.000.000đ', ['Hội An', 'Làng nghề', 'Trải nghiệm']],
  ['hoi-an', 'Cẩm nang nghỉ dưỡng biển Hà My – Hội An cho kỳ nghỉ yên tĩnh tránh đám đông', '3 ngày 2 đêm', '3.900.000đ - 6.200.000đ', ['Hội An', 'Hà My', 'Resort']],

  ['sa-pa', 'Cẩm nang đi Chợ phiên Bắc Hà & bản Tả Phìn: Trải nghiệm văn hóa Tây Bắc nguyên bản', '3 ngày 2 đêm', '3.200.000đ - 4.600.000đ', ['Sa Pa', 'Bắc Hà', 'Văn hóa']],
  ['sa-pa', 'Review Cầu Kính Rồng Mây & đèo Ô Quy Hồ Sa Pa: Giá vé, độ cao và lưu ý thời tiết', '2 ngày 1 đêm', '2.300.000đ - 3.500.000đ', ['Sa Pa', 'Ô Quy Hồ', 'Cầu kính']],
  ['sa-pa', 'Hướng dẫn tắm lá thuốc người Dao Đỏ ở Tả Phìn Sa Pa giúp phục hồi năng lượng cực đã', '2 ngày 1 đêm', '2.100.000đ - 3.200.000đ', ['Sa Pa', 'Tả Phìn', 'Thư giãn']],
  ['sa-pa', 'Lịch trình săn mây Sa Pa – Y Tý 3N2Đ dành cho tín đồ mê thiên nhiên hùng vĩ', '3 ngày 2 đêm', '3.500.000đ - 4.900.000đ', ['Sa Pa', 'Y Tý', 'Săn mây']],

  ['ha-noi', 'Hành trình văn hóa Hà Nội 1 ngày: Văn Miếu, Chùa Trấn Quốc & Bảo tàng Dân tộc học', '1 ngày', '600.000đ - 1.000.000đ', ['Hà Nội', 'Văn hóa', 'Bảo tàng']],
  ['ha-noi', 'Kinh nghiệm đạp xe quanh Hồ Tây lúc bình minh & ăn bún thang, bánh cuốn phố cổ', '2 ngày 1 đêm', '1.500.000đ - 2.400.000đ', ['Hà Nội', 'Hồ Tây', 'Ẩm thực']],
  ['ha-noi', 'Review chuyến đi trong ngày từ Hà Nội tới Làng cổ Đường Lâm hơn 400 năm tuổi', '1 ngày', '550.000đ - 950.000đ', ['Hà Nội', 'Đường Lâm', 'Di sản']],
  ['ha-noi', 'Gợi ý 10 quán cà phê phố cổ Hà Nội giữ nguyên nét kiến trúc xưa đầy hoài niệm', '2 ngày 1 đêm', '1.400.000đ - 2.200.000đ', ['Hà Nội', 'Cà phê', 'Phố cổ']],

  ['ho-chi-minh', 'Lịch trình đi Saigon Waterbus ngắm hoàng hôn sông Sài Gòn & dạo phố Thảo Điền', '1 ngày', '500.000đ - 1.100.000đ', ['TP. Hồ Chí Minh', 'Waterbus', 'Thảo Điền']],
  ['ho-chi-minh', 'Khám phá kiến trúc cổ Sài Gòn: Dinh Độc Lập, Bảo tàng Mỹ thuật và Chùa Ngọc Hoàng', '2 ngày 1 đêm', '1.600.000đ - 2.600.000đ', ['TP. Hồ Chí Minh', 'Kiến trúc', 'Di sản']],
  ['ho-chi-minh', 'Bản đồ ẩm thực hẻm Sài Gòn: Phá lấu Quận 4, bánh xèo giòn rụm và cà phê vợt', '2 ngày 1 đêm', '1.100.000đ - 1.900.000đ', ['TP. Hồ Chí Minh', 'Ẩm thực', 'Food Tour']],
  ['ho-chi-minh', 'Kinh nghiệm đi tour Miền Tây 2N1Đ từ TP.HCM: Bến Tre, Mỹ Tho & Chợ nổi Cái Răng', '2 ngày 1 đêm', '2.100.000đ - 3.300.000đ', ['TP. Hồ Chí Minh', 'Miền Tây', 'Cuối tuần']],

  ['hue', 'Hành trình ngắm bình minh Rừng ngập mặn Rú Chá & thưởng thức hải sản Đầm Chuồn Huế', '2 ngày 1 đêm', '1.800.000đ - 2.900.000đ', ['Huế', 'Rú Chá', 'Tam Giang']],
  ['hue', 'Kinh nghiệm tham quan Chùa Thiên Mụ, Lăng Tự Đức và nghe Ca Huế trên sông Hương', '2 ngày 1 đêm', '1.900.000đ - 3.000.000đ', ['Huế', 'Sông Hương', 'Di sản']],
  ['hue', 'Thử ngay cà phê muối chuẩn gốc Huế, bánh ép Thuận An và bánh canh Nam Phổ', '2 ngày 1 đêm', '1.100.000đ - 1.800.000đ', ['Huế', 'Cà phê muối', 'Ẩm thực']],
  ['hue', 'Review nghỉ dưỡng suối khoáng nóng Alba Thanh Tân Huế giữa thiên nhiên xanh mát', '2 ngày 1 đêm', '2.600.000đ - 4.100.000đ', ['Huế', 'Suối khoáng', 'Nghỉ dưỡng']],

  ['quy-nhon', 'Review làng chài Bãi Xép Quy Nhơn: Chốn bình yên với biển xanh và quán cà phê gỗ', '2 ngày 1 đêm', '2.100.000đ - 3.200.000đ', ['Quy Nhơn', 'Bãi Xép', 'Chill']],
  ['quy-nhon', 'Cẩm nang khám phá cụm Tháp Bánh Ít & Ghềnh Ráng Tiên Sa cho người mê lịch sử', '2 ngày 1 đêm', '1.700.000đ - 2.600.000đ', ['Quy Nhơn', 'Tháp Chăm', 'Di sản']],
  ['quy-nhon', 'Kinh nghiệm tự chạy xe máy cung đường ven biển Nhơn Lý – Eo Gió – Trung Lương', '3 ngày 2 đêm', '2.800.000đ - 4.000.000đ', ['Quy Nhơn', 'Eo Gió', 'Phượt']],
  ['quy-nhon', 'Mua gì làm quà khi du lịch Quy Nhơn? Bánh ít lá gai, nem chợ Huyện và mực ngào', '2 ngày 1 đêm', '1.200.000đ - 2.200.000đ', ['Quy Nhơn', 'Đặc sản', 'Quà tặng']],

  ['vung-tau', 'Cẩm nang săn thủy triều đi bộ ra đảo Hòn Bà Vũng Tàu & ngắm bình minh Đồi Con Heo', '2 ngày 1 đêm', '1.300.000đ - 2.100.000đ', ['Vũng Tàu', 'Hòn Bà', 'Đồi Con Heo']],
  ['vung-tau', 'Lịch trình leo Tượng Chúa Kitô Vua sáng sớm & ăn hủ tiếu mực, bánh tiêu Đồ Chiểu', '2 ngày 1 đêm', '1.200.000đ - 1.900.000đ', ['Vũng Tàu', 'Ẩm thực', 'Cuối tuần']],
  ['vung-tau', 'Kinh nghiệm đi tàu cao tốc từ Vũng Tàu ra Côn Đảo 3N2Đ ngắm biển trong vắt', '3 ngày 2 đêm', '4.800.000đ - 6.800.000đ', ['Vũng Tàu', 'Côn Đảo', 'Biển đảo']],
];

const HOTEL_COMMENTS_A = [
  'Khách sạn có kiến trúc rất tinh tế, bước vào sảnh đã cảm nhận được sự chuyên nghiệp.',
  'Phòng view đẹp mê ly, sáng dậy kéo rèm là thấy nắng nhẹ và không khí cực thoáng.',
  'Đội ngũ lễ tân và bảo vệ thân thiện, luôn mỉm cười và hỗ trợ mang hành lý nhanh chóng.',
  'Mình đặt gói có bữa sáng buffet, món ăn đa dạng từ phở nóng tới bánh ngọt đều ngon.',
  'Hồ bơi rộng và sạch, chiều chiều bơi xong ngồi nhâm nhi nước ép cực kỳ thư giãn.',
  'Phòng tắm rộng rãi, nước nóng ổn định, khăn tắm thơm và được thay mới mỗi ngày.',
  'Vị trí đắc địa, đi bộ ra quán ăn đặc sản và điểm tham quan chính rất gần.',
  'Giường ngủ cực êm, không gian yên tĩnh về đêm nên cả gia đình nghỉ ngơi rất trọn vẹn.',
  'Giá cả minh bạch, đặt trên HuGo Travel xác nhận nhanh và đúng hạng phòng như hình.',
  'Khuôn viên nhiều cây xanh, buổi tối lên đèn rất ấm cúng và lãng mạn.',
  'Phòng rộng hơn mình tưởng, có bàn làm việc và Wi-Fi mạnh nên vừa đi chơi vừa xử lý việc rất tiện.',
  'Trải nghiệm spa và dịch vụ phòng đều chỉn chu, xứng đáng với số tiền bỏ ra.',
];
const HOTEL_COMMENTS_B = [
  'Gia đình mình 4 người ai cũng khen, chắc chắn sẽ quay lại lần sau.',
  'Điểm trừ nhỏ duy nhất là thang máy giờ cao điểm sáng hơi đợi một chút, còn lại 10/10.',
  'Cực kỳ phù hợp cho cặp đôi hoặc gia đình có trẻ nhỏ.',
  'Rất hài lòng với sự tận tâm của nhân viên nơi đây.',
  'Lần tới ghé lại thành phố này mình vẫn sẽ ưu tiên chọn chỗ này đầu tiên.',
  'Recommend cho mọi người đặt gói linh hoạt kèm bữa sáng rất hời.',
  'Cảm ơn HuGo Travel đã gợi ý đúng khách sạn hợp gu mình.',
  'Không gian sạch bóng không một hạt bụi, xứng đáng 5 sao.',
  'Buổi sáng đứng ở ban công uống cà phê thực sự quá chill.',
  'Dịch vụ đưa đón sân bay đúng giờ và tài xế rất vui tính.',
];

const PLACE_COMMENTS_A = [
  'Khung cảnh thiên nhiên ở đây thực sự khiến mình choáng ngợp ngay từ lúc mới bước tới.',
  'Mình ghé vào lúc 7h30 sáng, trời mát dịu, nắng xiên qua đẹp như phim luôn.',
  'Đường vào sạch sẽ, có bãi gửi xe rộng và biển chỉ dẫn rõ ràng nên đi tự túc rất dễ.',
  'Không gian yên bình, tách biệt hẳn sự ồn ào phố thị, rất hợp để sạc lại năng lượng.',
  'Nhiều góc chụp ảnh mang đậm dấu ấn văn hóa và cảnh quan đặc trưng của vùng đất này.',
  'Lần đầu đặt chân tới nhưng cảm giác rất gần gũi, người dân xung quanh cực kỳ hiếu khách.',
  'Khuyên mọi người nên đi giày thể thao đế mềm vì khu vực tham quan khá rộng và nhiều bậc.',
  'Cảnh chiều tà chuyển màu cam tím ở đây là kỷ niệm đẹp nhất trong suốt chuyến đi của mình.',
  'Khu vực vệ sinh và điểm dừng chân được chăm chút gọn gàng, sạch sẽ.',
  'Rất thích không khí trong lành ở đây, đứng hít thở thôi đã thấy dễ chịu hẳn.',
  'Nhóm bạn mình chụp hơn 200 tấm ảnh mà góc nào cũng ưng ý.',
  'Một điểm đến hội tụ đủ cảnh đẹp, câu chuyện văn hóa thú vị và đồ ăn địa phương ngon ngay gần đó.',
];
const PLACE_COMMENTS_B = [
  'Nếu có dịp quay lại chắc chắn sẽ ghé vào một mùa khác trong năm.',
  'Ai thích chụp ảnh phong cảnh đừng quên mang góc rộng nhé!',
  'Đi vào ngày trong tuần vắng vẻ và chụp ảnh thoải mái hơn cuối tuần nhiều.',
  'Hoàn toàn miễn phí/giá rất mềm so với trải nghiệm tuyệt vời nhận lại.',
  'Mình tìm thấy chỗ này qua trợ lý HuGo AI và thấy quyết định ghé quá đúng đắn.',
  'Nên dành ít nhất 2 tiếng để tham quan từ từ mới cảm nhận hết cái đẹp.',
  'Gia đình có em bé và ông bà đi cùng đều rất thích nơi này.',
  'Gần đó có nhiều quán nước mát và đặc sản địa phương giá rất dễ chịu.',
  '10 điểm cho cảnh đẹp lẫn sự thân thiện của người dân nơi đây.',
  'Đáng đi nhất trong toàn bộ hành trình 3 ngày của tụi mình.',
];

const TOUR_COMMENTS_A = [
  'Lịch trình tour rất hợp lý, mỗi điểm đều đủ thời gian tham quan chụp ảnh chứ không bị hối thúc.',
  'Hướng dẫn viên siêu vui tính, kể chuyện lịch sử rất cuốn và hỗ trợ chụp ảnh nhóm có tâm cực kỳ.',
  'Xe du lịch sạch sẽ, ghế ngồi êm, nước suối và khăn lạnh chuẩn bị đầy đủ suốt hành trình.',
  'Các bữa ăn trong tour vượt xa kỳ vọng, toàn đặc sản nổi tiếng của địa phương nấu rất vừa miệng.',
  'Giá trọn gói rõ ràng từ đầu, không bị ép mua sắm hay phát sinh chi phí ngoài ý muốn.',
  'Khách sạn trong tour nằm ngay khu trung tâm sạch đẹp, tối ra ngoài đi dạo cực tiện.',
  'Cả đoàn có người lớn tuổi nhưng lịch trình nhẹ nhàng, hướng dẫn viên quan tâm rất chu đáo.',
  'Mình đặt tour qua HuGo Travel nhanh gọn, trước ngày đi có nhân viên nhắn dặn kỹ thời tiết và hành lý.',
  'Trải nghiệm đúng chất bản địa, được đi tới những điểm đẹp mà tự đi rất khó sắp xếp kịp trong ngày.',
  'Các hoạt động trải nghiệm ngoài trời an toàn, trang bị đầy đủ áo phao và hướng dẫn kỹ.',
];
const TOUR_COMMENTS_B = [
  'Nhóm mình 5 người ai cũng chấm 5 sao, sẽ tiếp tục đặt tour khác của HuGo Discovery.',
  'Rất xứng đáng cho ai muốn đi chơi thảnh thơi mà không phải đau đầu tự lên lịch từng giờ.',
  'Cảm ơn anh hướng dẫn viên và bác tài đã mang lại chuyến đi quá nhiều tiếng cười.',
  'Giá hợp lý hơn tự book lẻ từng dịch vụ mà lại nhàn hơn rất nhiều.',
  'Chỉ ước chuyến đi dài thêm 1 ngày nữa vì đi vui quá không muốn về.',
  'Chắc chắn sẽ giới thiệu cho đồng nghiệp và gia đình đặt tour này.',
  'Mọi thứ diễn ra đúng giờ từng phút, tổ chức cực kỳ chuyên nghiệp.',
  'Một chuyến đi nạp đầy năng lượng và ảnh đẹp mang về.',
];

const ARTICLE_COMMENTS_A = [
  'Bài chia sẻ quá tâm huyết, đọc xong mình chốt luôn lịch đi vào cuối tuần sau!',
  'Mình thích nhất phần gợi ý giờ đi tránh đông và mấy quán ăn địa phương chuẩn vị.',
  'Chi phí bạn liệt kê cực kỳ sát thực tế, giúp nhóm sinh viên tụi mình dễ dự trù ngân sách hẳn.',
  'Hình ảnh thực tế nhìn mê quá, không cần chỉnh màu lố mà vẫn đẹp tự nhiên.',
  'Mình vừa đi về hôm qua theo đúng cung đường này, xác nhận mọi gợi ý đều cực kỳ chuẩn xác!',
  'Cảm ơn tác giả đã tổng hợp gọn gàng, dễ đọc, lưu ngay vào mục Yêu thích để dùng dần.',
  'Đúng thứ mình đang tìm suốt mấy hôm nay cho chuyến đi gia đình 6 người.',
  'Mấy món đặc sản bạn nhắc tới nhìn thôi đã thèm, nhất định phải ăn thử hết!',
  'Bài viết có chiều sâu và nhiều mẹo nhỏ rất thực tế mà ít trang du lịch nào chỉ kỹ như vậy.',
  'Đọc bài này kết hợp dùng thêm Tour Planner trên HuGo Travel là lên xong lịch trình trong 5 phút.',
];
const ARTICLE_COMMENTS_B = [
  'Cho mình hỏi đi tháng sau trời có mưa nhiều không bạn ơi?',
  'Cảm ơn bạn nhiều nhé, chúc bạn có thêm nhiều chuyến đi thật đẹp!',
  'Mình đã share bài này vào nhóm chat hội bạn thân để chốt ngày đi rồi.',
  'Quá hữu ích cho người lần đầu tự túc như mình!',
  'Hy vọng tác giả sớm ra thêm bài review các điểm lân cận nữa nha.',
  'Mình dân địa phương đọc bài này cũng phải gật gù vì chọn quán quá chuẩn gu.',
  'Lưu lại liền tay, tháng tới nghỉ phép nhất định triển luôn!',
  'Cảm ơn HuGo Travel có chuyên mục chia sẻ cực kỳ chất lượng như thế này.',
];

async function run() {
  const client = new Client({
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT || 5432),
    database: process.env.DB_NAME || 'travelgo_dev',
    user: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD || 'travelgo2026',
  });
  await client.connect();
  console.log('Connected to PostgreSQL:', process.env.DB_NAME || 'travelgo_dev');

  // Ensure shared webp assets exist for hotel_media
  const allAssetNames = [...new Set([...ALL_DEST_PHOTOS, ...INTERIORS])];
  const assetMeta = new Map<string, { storageKey: string; sizeBytes: number; checksum: string }>();
  for (const file of allAssetNames) {
    const bytes = await fs.readFile(path.join(PUBLIC_IMAGES_DIR, file));
    const checksum = crypto.createHash('sha256').update(bytes).digest('hex');
    const fileUuid = detUuid(`shared-webp-b2:${file}`);
    const storageKey = `hotels/${SHARED_OWNER_UUID}/${fileUuid}.webp`;
    const destPath = path.join(MEDIA_DIR, 'hotels', SHARED_OWNER_UUID, `${fileUuid}.webp`);
    await fs.mkdir(path.dirname(destPath), { recursive: true });
    await fs.writeFile(destPath, bytes);
    assetMeta.set(file, { storageKey, sizeBytes: bytes.length, checksum });
  }

  const bizRes = await client.query<{ id: string; type: string }>(`SELECT id, type FROM businesses WHERE status = 'ACTIVE'`);
  const hotelBiz = bizRes.rows.find((b) => b.type === 'HOTEL')!.id;
  const tourBiz = bizRes.rows.find((b) => b.type === 'TOUR_OPERATOR')?.id || hotelBiz;
  const restBiz = bizRes.rows.find((b) => b.type === 'RESTAURANT')?.id || hotelBiz;

  const userRes = await client.query<{ id: string; email: string }>(`SELECT id, email FROM users WHERE email IN ('customer.a@hugotravel.vn','admin@hugotravel.vn')`);
  const customerId = userRes.rows.find((u) => u.email === 'customer.a@hugotravel.vn')?.id || userRes.rows[0]?.id || null;
  const adminId = userRes.rows.find((u) => u.email === 'admin@hugotravel.vn')?.id || customerId;
  const destMap = new Map(DESTINATIONS.map((d) => [d.key, d]));

  const calStart = new Date('2026-12-16T00:00:00Z');
  const dates60: string[] = Array.from({ length: 60 }, (_, i) =>
    new Date(calStart.getTime() + i * 86400000).toISOString().slice(0, 10)
  );

  const stdPolicies = JSON.stringify({
    general: 'Xuất trình CCCD hoặc Hộ chiếu hợp lệ khi nhận phòng. Giờ yên tĩnh sau 22:00.',
    children: 'Miễn phí cho trẻ em dưới 6 tuổi ngủ chung giường cùng bố mẹ.',
    pets: 'Không nhận thú cưng.',
    smoking: 'Toàn bộ phòng nghỉ không hút thuốc.',
  });
  const stdServices = JSON.stringify(['Lễ tân 24/7', 'Dọn phòng mỗi ngày', 'Wi-Fi tốc độ cao', 'Hỗ trợ đặt tour & xe đưa đón']);
  const stdSnapshot = JSON.stringify({ profile: { checkInTime: '14:00:00', checkOutTime: '12:00:00' } });

  async function bulkSeedNaturalReviews(
    targetType: 'hotel' | 'place' | 'tour',
    targetId: string,
    itemLabel: string,
    baseSeed: number,
    count: number
  ) {
    const openers = targetType === 'hotel' ? HOTEL_COMMENTS_A : targetType === 'tour' ? TOUR_COMMENTS_A : PLACE_COMMENTS_A;
    const closers = targetType === 'hotel' ? HOTEL_COMMENTS_B : targetType === 'tour' ? TOUR_COMMENTS_B : PLACE_COMMENTS_B;
    const values: string[] = [];
    const params: any[] = [];
    let p = 1;
    for (let k = 0; k < count; k++) {
      const seed = baseSeed * 131 + k * 29;
      const rid = detUuid(`b2-rev:${targetType}:${targetId}:${k}`);
      const rName = reviewerName(seed);
      const rAvatar = reviewerAvatar(seed);
      // Natural rating distribution: mostly 5 & 4, occasional 3
      const mod = (seed + k * 7) % 20;
      const rating = mod === 0 ? 3 : mod <= 5 ? 4 : 5;
      const rSvc = Math.min(5, Math.max(3, rating + (k % 3 === 0 && rating < 5 ? 1 : 0)));
      const rPrice = Math.min(5, Math.max(3, rating - (k % 6 === 0 && rating === 5 ? 1 : 0)));
      const rLoc = Math.min(5, Math.max(4, rating));
      const rExp = rating;
      const opener = openers[(seed + k * 3) % openers.length];
      const closer = closers[(seed * 5 + k) % closers.length];
      const comment = k % 3 === 0
        ? `${opener} ${closer}`
        : `${opener} Mình đánh giá rất cao trải nghiệm tại ${itemLabel}. ${closer}`;
      const daysAgo = 1 + ((seed + k * 11) % 150);
      const createdAt = new Date(Date.now() - daysAgo * 86400000 - (k * 2700000)).toISOString();
      values.push(
        `($${p++},$${p++},$${p++},NULL,$${p++},$${p++},$${p++},$${p++},$${p++},$${p++},$${p++},$${p++},'[]'::jsonb,$${p++},'UNVERIFIED','PUBLISHED','CUSTOMER_SUBMISSION','development','{"service":true,"price":true,"location":true,"experience":true}'::jsonb,true,$${p++})`
      );
      params.push(rid, targetType, targetId, rName, rAvatar, rating, rSvc, rPrice, rLoc, rExp, comment, createdAt, createdAt);
    }
    await client.query(
      `INSERT INTO reviews(
         id, target_type, target_id, user_id, user_name, user_avatar, rating,
         rating_service, rating_price, rating_location, rating_experience, comment, images,
         created_at, verification_status, moderation_status, source, environment,
         criteria_provided, ai_usage_allowed, updated_at
       ) VALUES ${values.join(',')}
       ON CONFLICT (id) DO NOTHING`,
      params
    );
  }

  // 1. Seed 50 new Hotels (Batch 2)
  console.log('1/6 Seeding Batch 2: 50 new Hotels with natural review counts...');
  let hotelRevsTotal = 0;
  for (let i = 0; i < BATCH2_50_HOTELS.length; i++) {
    const [destKey, name, accType, stars, price] = BATCH2_50_HOTELS[i];
    const dest = destMap.get(destKey)!;
    const slug = `hugo-b2-hotel-${dest.key}-${slugify(name)}`;
    const placeId = detUuid(`b2-hotel:${slug}`);
    const houseNum = String(18 + i * 6);
    const street = dest.streets[i % dest.streets.length];
    const ward = dest.wards[i % dest.wards.length];
    const fullAddr = `${houseNum} ${street}, ${ward}, ${dest.district}, ${dest.city}`;
    const angle = (i * 1.05 + 0.3) % (Math.PI * 2);
    const radius = 0.007 + (i % 5) * 0.0045;
    const lat = Number((dest.lat + Math.sin(angle) * radius).toFixed(6));
    const lng = Number((dest.lng + Math.cos(angle) * radius).toFixed(6));
    const galleryFiles = [dest.heroFile, ...INTERIORS.slice((i + 2) % 3, ((i + 2) % 3) + 9)];
    const galleryUrls = galleryFiles.map((f) => `/images/travel/${f}`);
    const isFeatured = i % 7 === 0;
    const revCount = naturalCount(2100 + i, isFeatured);
    hotelRevsTotal += revCount;

    const summary = `${accType === 'resort' ? 'Khu nghỉ dưỡng' : accType === 'villa' ? 'Biệt thự cao cấp' : accType === 'homestay' ? 'Homestay nghỉ dưỡng' : accType === 'apartment' ? 'Căn hộ dịch vụ' : 'Khách sạn'} ${stars} sao đẳng cấp tại ${dest.city}, thiết kế sang trọng gần đường ${street}.`;
    const description = `${summary} Tọa lạc tại ${fullAddr}, ${name} mang đến trải nghiệm lưu trú chuẩn quốc tế với không gian thoáng đạt, tiện nghi hiện đại, hồ bơi đẹp và ẩm thực sáng phong phú. Lựa chọn lý tưởng cho kỳ nghỉ cùng gia đình, cặp đôi hoặc chuyến công tác tại ${dest.city}.`;
    const amenities = stars >= 5 ? ['WIFI', 'PARKING', 'POOL', 'RESTAURANT', 'SPA', 'GYM'] : ['WIFI', 'PARKING', 'POOL'];
    const highlights = [`Chuẩn ${stars} sao tại ${dest.city}`, `Vị trí đẹp đường ${street}`, 'Nội thất tinh tế, phòng thoáng sáng', 'Lễ tân & hỗ trợ khách 24/7'];

    await client.query(
      `INSERT INTO places(
         id, business_id, name, slug, category, summary, description, city, province, address,
         latitude, longitude, price_from, rating, review_count, bayesian_rating,
         hero_image, gallery_images, highlights, amenities, is_featured, opening_hours, contact_info,
         status, catalog_metadata, approved_at
       ) VALUES (
         $1,$2,$3,$4,'hotel',$5,$6,$7,$8,$9,$10,$11,$12,4.7,$13,4.65,
         $14,$15::jsonb,$16::jsonb,$17::jsonb,$18,'{"daily":"Nhận phòng 14:00 · Trả phòng 12:00"}'::jsonb,'{"phone":"1900 1234"}'::jsonb,
         'APPROVED',$19::jsonb,now()
       )
       ON CONFLICT (slug) DO NOTHING`,
      [
        placeId, hotelBiz, name, slug, summary, description, dest.city, dest.province, fullAddr,
        lat, lng, price, revCount, galleryUrls[0], JSON.stringify(galleryUrls), JSON.stringify(highlights),
        JSON.stringify(amenities), isFeatured, JSON.stringify({ accommodationType: accType, source: 'PARTNER_VERIFIED' }),
      ]
    );

    await client.query(
      `INSERT INTO hotel_profiles(
         place_id, business_id, check_in_time, check_out_time, services, policies,
         published_snapshot, star_rating, star_verified_at, star_evidence
       ) VALUES ($1,$2,'14:00','12:00',$3::jsonb,$4::jsonb,$5::jsonb,$6,now(),'Verified partner catalog')
       ON CONFLICT (place_id) DO NOTHING`,
      [placeId, hotelBiz, stdServices, stdPolicies, stdSnapshot, stars]
    );
    await client.query(
      `INSERT INTO hotel_addresses(
         place_id, house_number, street_name, ward_or_commune, administrative_area,
         province_code, province_or_city, tourism_destination_id,
         full_address, normalized_address,
         latitude, longitude, coordinate_status, coordinate_verified_at, coordinate_evidence, source
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'','',$9,$10,'VERIFIED',now(),'Verified coordinates','partner_seed_verified')
       ON CONFLICT (place_id) DO NOTHING`,
      [placeId, houseNum, street, ward, dest.district, dest.provinceCode, dest.province, dest.destinationId, lat, lng]
    );

    const captions = [
      'Toàn cảnh khuôn viên', 'Sảnh đón tiếp sang trọng', 'Phòng nghỉ hướng đẹp',
      'Không gian nội thất hiện đại', 'Khu vực hồ bơi & thư giãn', 'Phòng Suite rộng rãi',
      'Nhà hàng & buffet sáng', 'Góc ban công thoáng đãng', 'Khu vực lounge tiếp khách', 'Không gian nghỉ dưỡng buổi tối',
    ];
    for (let pos = 0; pos < 10; pos++) {
      const f = galleryFiles[pos % galleryFiles.length];
      const meta = assetMeta.get(f)!;
      await client.query(
        `INSERT INTO hotel_media(
           id, place_id, room_type_id, storage_key, mime_type, size_bytes, checksum_sha256,
           rights, rights_evidence, status, position, alt_text
         ) VALUES ($1,$2,NULL,$3,'image/webp',$4,$5,'OWNED','TravelGo verified gallery','APPROVED',$6,$7)
         ON CONFLICT (id) DO NOTHING`,
        [detUuid(`b2-hm:${slug}:${pos}`), placeId, meta.storageKey, meta.sizeBytes, meta.checksum, pos, `${name} – ${captions[pos]}`]
      );
    }

    const img1 = INTERIORS[(i * 3) % INTERIORS.length];
    const img2 = INTERIORS[(i * 3 + 1) % INTERIORS.length];
    const img3 = INTERIORS[(i * 3 + 2) % INTERIORS.length];
    const roomSpecs = [
      { key: 'premier', rName: 'Phòng Premier Cao Cấp', area: 38, beds: [{ type: 'KING', quantity: 1 }], br: 1, ba: 1, maxO: 3, maxA: 2, maxC: 1, view: dest.key === 'da-lat' || dest.key === 'sa-pa' ? 'MOUNTAIN' : 'SEA', base: price, f1: img1, f2: img2 },
      { key: 'family', rName: 'Phòng Family Suite Sang Trọng', area: 60, beds: [{ type: 'KING', quantity: 1 }, { type: 'DOUBLE', quantity: 1 }], br: 2, ba: 2, maxO: 5, maxA: 4, maxC: 2, view: dest.key === 'da-lat' || dest.key === 'sa-pa' ? 'GARDEN' : 'CITY', base: Math.round((price * 1.45) / 10000) * 10000, f1: img2, f2: img3 },
    ];
    for (const rs of roomSpecs) {
      const roomId = detUuid(`b2-room:${slug}:${rs.key}`);
      await client.query(
        `INSERT INTO hotel_room_types(
           id, place_id, name, description, area_m2, bedrooms, bathrooms, beds, extra_bed_available,
           max_occupancy, max_adults, max_children, view, balcony, has_window, kitchen, private_bathroom,
           amenities, status
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,true,$9,$10,$11,$12,true,true,$13,true,$14::text[],'ACTIVE')
         ON CONFLICT (id) DO NOTHING`,
        [
          roomId, placeId, rs.rName, `${rs.rName} rộng ${rs.area}m², thiết kế sang trọng, đầy đủ tiện nghi cao cấp.`,
          rs.area, rs.br, rs.ba, JSON.stringify(rs.beds), rs.maxO, rs.maxA, rs.maxC, rs.view, accType === 'apartment',
          ['WIFI', 'TV', 'AIR_CONDITIONING', 'REFRIGERATOR', 'SHOWER', 'HAIR_DRYER', 'BALCONY', 'SAFE', 'TOWELS', 'BATHTUB'],
        ]
      );
      for (let rmIdx = 0; rmIdx < 2; rmIdx++) {
        const meta = assetMeta.get(rmIdx === 0 ? rs.f1 : rs.f2)!;
        await client.query(
          `INSERT INTO hotel_media(
             id, place_id, room_type_id, storage_key, mime_type, size_bytes, checksum_sha256,
             rights, rights_evidence, status, position, alt_text
           ) VALUES ($1,$2,$3,$4,'image/webp',$5,$6,'OWNED','TravelGo verified gallery','APPROVED',$7,$8)
           ON CONFLICT (id) DO NOTHING`,
          [detUuid(`b2-rm:${slug}:${rs.key}:${rmIdx}`), placeId, roomId, meta.storageKey, meta.sizeBytes, meta.checksum, rmIdx, `${name} – ${rs.rName}`]
        );
      }
      const plans = [
        { key: 'std', pName: 'Giá tiêu chuẩn (Không gồm bữa sáng)', amount: rs.base, meal: 'ROOM_ONLY', cancel: { kind: 'NON_REFUNDABLE', cutoffHours: null, terms: 'Không hoàn hủy sau khi xác nhận.' } },
        { key: 'flex', pName: 'Gói linh hoạt (Bao gồm bữa sáng & Miễn phí hủy)', amount: rs.base + 240000, meal: 'BREAKFAST_INCLUDED', cancel: { kind: 'FREE_UNTIL_CUTOFF', cutoffHours: 24, terms: 'Miễn phí hủy phòng trước 24 giờ nhận phòng.' } },
      ];
      for (const pl of plans) {
        const rateId = detUuid(`b2-rate:${slug}:${rs.key}:${pl.key}`);
        await client.query(
          `INSERT INTO hotel_rate_plans(
             id, place_id, room_type_id, name, currency, price_basis, base_amount_vnd,
             valid_from, valid_until, min_nights, max_nights, included_adults, extra_adult_vnd_per_night,
             child_policy, child_bands, meal_plan, cancellation, tax, fees, mandatory_fees_known, status
           ) VALUES ($1,$2,$3,$4,'VND','PER_ROOM_NIGHT',$5,'2026-01-01','2027-12-31',1,30,2,250000,'INCLUDED','[]'::jsonb,$6,$7::jsonb,'{"mode":"INCLUDED","basisPoints":800}'::jsonb,'[]'::jsonb,true,'ACTIVE')
           ON CONFLICT (id) DO NOTHING`,
          [rateId, placeId, roomId, pl.pName, pl.amount, pl.meal, JSON.stringify(pl.cancel)]
        );
        await client.query(
          `INSERT INTO hotel_rate_calendar(rate_plan_id, room_type_id, place_id, stay_date, amount_vnd, closed)
           SELECT $1,$2,$3,d::date,$4,false FROM unnest($5::text[]) AS d
           ON CONFLICT (rate_plan_id, stay_date) DO NOTHING`,
          [rateId, roomId, placeId, pl.amount, dates60]
        );
      }
      await client.query(
        `INSERT INTO hotel_room_inventory(room_type_id, place_id, stay_date, sellable_quantity, allocated_quantity, closed)
         SELECT $1,$2,d::date,9,0,false FROM unnest($3::text[]) AS d
         ON CONFLICT (room_type_id, stay_date) DO NOTHING`,
        [roomId, placeId, dates60]
      );
    }

    await bulkSeedNaturalReviews('hotel', placeId, name, 2100 + i, revCount);
  }

  // 2. Seed 50 new Tourist Attractions (Batch 2)
  console.log('2/6 Seeding Batch 2: 50 new Tourist Attractions with natural review counts...');
  let attrRevsTotal = 0;
  for (let i = 0; i < BATCH2_50_ATTRACTIONS.length; i++) {
    const [destKey, name, shortSummary] = BATCH2_50_ATTRACTIONS[i];
    const dest = destMap.get(destKey)!;
    const slug = `hugo-b2-place-${dest.key}-${slugify(name)}`;
    const placeId = detUuid(`b2-place:${slug}`);
    const street = dest.streets[i % dest.streets.length];
    const ward = dest.wards[i % dest.wards.length];
    const fullAddr = `${street}, ${ward}, ${dest.district}, ${dest.city}`;
    const angle = (i * 1.37 + 0.5) % (Math.PI * 2);
    const radius = 0.015 + (i % 6) * 0.009;
    const lat = Number((dest.lat + Math.sin(angle) * radius).toFixed(6));
    const lng = Number((dest.lng + Math.cos(angle) * radius).toFixed(6));
    const galleryUrls = [
      `/images/travel/${dest.heroFile}`,
      `/images/travel/${ALL_DEST_PHOTOS[(i + 2) % ALL_DEST_PHOTOS.length]}`,
      `/images/travel/${ALL_DEST_PHOTOS[(i + 4) % ALL_DEST_PHOTOS.length]}`,
      `/images/travel/${ALL_DEST_PHOTOS[(i + 6) % ALL_DEST_PHOTOS.length]}`,
      `/images/travel/${INTERIORS[(i + 1) % INTERIORS.length]}`,
      `/images/travel/${INTERIORS[(i + 3) % INTERIORS.length]}`,
      `/images/travel/${INTERIORS[(i + 5) % INTERIORS.length]}`,
    ];
    const isFeatured = i % 6 === 0;
    const revCount = naturalCount(2400 + i, isFeatured);
    attrRevsTotal += revCount;
    const description = `${shortSummary} Tọa lạc tại ${fullAddr}, ${name} là điểm đến đặc sắc trên bản đồ khám phá ${dest.city}. Du khách nên kết hợp ghé thăm vào sáng sớm hoặc chiều mát và thưởng thức đặc sản ${dest.specialties[i % dest.specialties.length]} ở khu vực lân cận.`;
    const highlights = [`Điểm đến nổi bật tại ${dest.city}`, 'Cảnh quan đặc sắc & không gian thoáng đãng', 'Góc chụp ảnh ấn tượng', `Gần ẩm thực ${dest.specialties[i % dest.specialties.length]}`];
    const amenities = ['Bãi đậu xe', 'Điểm dừng chân', 'Không gian chụp ảnh', 'Quán nước địa phương'];

    await client.query(
      `INSERT INTO places(
         id, business_id, name, slug, category, summary, description, city, province, address,
         latitude, longitude, price_from, rating, review_count, bayesian_rating, duration,
         hero_image, gallery_images, highlights, amenities, is_featured, opening_hours, contact_info,
         status, catalog_metadata, approved_at
       ) VALUES (
         $1,$2,$3,$4,'attraction',$5,$6,$7,$8,$9,$10,$11,0,4.7,$12,4.65,'2–3 giờ',
         $13,$14::jsonb,$15::jsonb,$16::jsonb,$17,'{"daily":"07:00 – 18:00"}'::jsonb,'{"phone":"1900 1234"}'::jsonb,
         'APPROVED','{"source":"PARTNER_VERIFIED"}'::jsonb,now()
       )
       ON CONFLICT (slug) DO NOTHING`,
      [
        placeId, restBiz, name, slug, shortSummary, description, dest.city, dest.province, fullAddr,
        lat, lng, revCount, galleryUrls[0], JSON.stringify(galleryUrls), JSON.stringify(highlights),
        JSON.stringify(amenities), isFeatured,
      ]
    );
    await bulkSeedNaturalReviews('place', placeId, name, 2400 + i, revCount);
  }

  // 3. Seed 50 new Tours (Batch 2)
  console.log('3/6 Seeding Batch 2: 50 new Tours with natural review counts...');
  let tourRevsTotal = 0;
  for (let i = 0; i < BATCH2_50_TOURS.length; i++) {
    const [destKey, title, days, nights, cat, price] = BATCH2_50_TOURS[i];
    const dest = destMap.get(destKey)!;
    const slug = `hugo-b2-tour-${dest.key}-${slugify(title)}`;
    const tourId = detUuid(`b2-tour:${slug}`);
    const departure = dest.departures[i % dest.departures.length];
    const revCount = naturalCount(2700 + i, i % 5 === 0);
    tourRevsTotal += revCount;
    const galleryUrls = [
      `/images/travel/${dest.heroFile}`,
      `/images/travel/${ALL_DEST_PHOTOS[(i + 3) % ALL_DEST_PHOTOS.length]}`,
      `/images/travel/${INTERIORS[(i + 1) % INTERIORS.length]}`,
      `/images/travel/${INTERIORS[(i + 4) % INTERIORS.length]}`,
      `/images/travel/${ALL_DEST_PHOTOS[(i + 7) % ALL_DEST_PHOTOS.length]}`,
      `/images/travel/${INTERIORS[(i + 7) % INTERIORS.length]}`,
    ];
    const summary = `Hành trình ${days} ngày ${nights} đêm đặc sắc tại ${dest.city} khởi hành từ ${departure}, lịch trình tối ưu kết hợp tham quan thắng cảnh nổi tiếng và thưởng thức ${dest.specialties.slice(0, 2).join(', ')}.`;
    const description = `${summary}\n\nChương trình do HuGo Discovery tổ chức trọn gói, đảm bảo xe đưa đón đời mới, hướng dẫn viên bản địa tận tâm, điểm ăn uống sạch ngon chuẩn vị ${dest.city} và thời gian tham quan thoải mái cho mọi độ tuổi.`;
    const itineraryDays = Array.from({ length: days }, (_, dIdx) => ({
      day: dIdx + 1,
      title:
        dIdx === 0
          ? `Ngày 1: Khởi hành đến ${dest.city} – Check-in thắng cảnh & Đặc sản địa phương`
          : dIdx === days - 1
            ? `Ngày ${dIdx + 1}: Điểm tham quan cuối – Mua quà đặc sản ${dest.city} & Trở về ${departure}`
            : `Ngày ${dIdx + 1}: Trọn ngày khám phá cảnh đẹp & trải nghiệm văn hóa ${dest.city}`,
      activities: [
        { time: '07:45', title: dIdx === 0 ? `Đón đoàn tại ${departure} & khởi hành tới ${dest.city}` : `Ăn sáng tại khách sạn & bắt đầu hành trình ngày ${dIdx + 1}`, detail: 'Hướng dẫn viên đón đoàn đúng giờ, phổ biến lịch trình trong ngày.' },
        { time: '09:30', title: `Tham quan thắng cảnh tiêu biểu tại ${dest.city}`, detail: 'Khám phá cảnh sắc đặc trưng, chụp ảnh lưu niệm và nghe thuyết minh bản địa.' },
        { time: '12:00', title: `Dùng bữa trưa đặc sản: ${dest.specialties[dIdx % dest.specialties.length]}`, detail: 'Thực đơn đặc sản địa phương phong phú tại nhà hàng đối tác uy tín.' },
        { time: '14:45', title: `Trải nghiệm điểm đến buổi chiều khu vực ${dest.district}`, detail: 'Tự do tham quan, check-in góc ảnh đẹp và thưởng thức đồ uống địa phương.' },
        { time: '18:45', title: dIdx === days - 1 ? `Kết thúc hành trình & đưa đoàn về lại ${departure}` : `Ăn tối & dạo phố đêm ${dest.city}`, detail: dIdx === days - 1 ? 'Chia tay đoàn, kết thúc chuyến đi tốt đẹp cùng HuGo Travel.' : `Tự do khám phá ẩm thực đêm với ${dest.specialties[(dIdx + 1) % dest.specialties.length]}.` },
      ],
    }));

    await client.query(
      `INSERT INTO tours(
         id, business_id, title, slug, destination_city, departure_city, duration_days, duration_nights,
         category, summary, description, meeting_point, hero_image, gallery_images, price_vnd,
         capacity, available_capacity, rating, review_count, inclusions, exclusions, highlights,
         itinerary_days, start_date, end_date, is_template, status, created_at, updated_at
       ) VALUES (
         $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14::jsonb,$15,
         28,22,4.7,$16,$17::jsonb,$18::jsonb,$19::jsonb,$20::jsonb,
         '2026-12-20','2027-07-31',false,'APPROVED',now(),now()
       )
       ON CONFLICT (slug) DO NOTHING`,
      [
        tourId, tourBiz, title, slug, dest.city, departure, days, nights, cat, summary, description,
        `Trung tâm ${departure} / Sân bay ${dest.city}`, galleryUrls[0], JSON.stringify(galleryUrls), price, revCount,
        JSON.stringify(['Xe du lịch đời mới đưa đón suốt tuyến', `Khách sạn tiêu chuẩn 3–4 sao (${nights} đêm)`, 'Các bữa ăn chính theo chương trình', 'Vé vào cổng các điểm tham quan & HDV chuyên nghiệp', 'Bảo hiểm du lịch & nước uống mỗi ngày']),
        JSON.stringify(['Chi phí cá nhân ngoài chương trình', 'Phụ thu phòng đơn', 'Thuế VAT nếu xuất hóa đơn']),
        JSON.stringify([`Hành trình ${days}N${nights}Đ chuẩn chỉnh tại ${dest.city}`, `Thưởng thức ${dest.specialties[0]} & ${dest.specialties[1]}`, 'Xe đời mới & hướng dẫn viên bản địa', 'Không phát sinh chi phí ẩn']),
        JSON.stringify(itineraryDays),
      ]
    );
    await bulkSeedNaturalReviews('tour', tourId, title, 2700 + i, revCount);
  }

  // 4. Seed 50 new Cẩm nang / Blogs (Batch 2) with natural comment counts
  console.log('4/6 Seeding Batch 2: 50 new Cẩm nang / Blogs with natural comment counts...');
  let blogCommentsTotal = 0;
  for (let i = 0; i < BATCH2_50_BLOGS.length; i++) {
    const [destKey, title, duration, cost, tags] = BATCH2_50_BLOGS[i];
    const dest = destMap.get(destKey)!;
    const slug = `hugo-b2-blog-${dest.key}-${slugify(title)}`;
    const blogId = detUuid(`b2-blog:${slug}`);
    const author = reviewerName(3100 + i);
    const authorAvatar = reviewerAvatar(3100 + i);
    const coverImage = i % 2 === 0 ? `/images/travel/${dest.heroFile}` : `/images/travel/${INTERIORS[(i + 4) % INTERIORS.length]}`;
    const isFeatured = i % 8 === 0;
    const cCount = naturalCount(3100 + i, isFeatured);
    blogCommentsTotal += cCount;
    const excerpt = `Cẩm nang thực tế khám phá ${dest.city} (${duration}, dự toán ${cost}): lịch trình hợp lý, mẹo tiết kiệm, chỗ ở đẹp và danh sách món ngon bản địa không thể bỏ qua.`;
    const content = `## 1. Tổng quan chuyến đi ${dest.city}\n\n${dest.city} luôn nằm trong top điểm đến được yêu thích nhất của cộng đồng **HuGo Travel**. Với quỹ thời gian **${duration}** và mức chi phí hợp lý khoảng **${cost}**, bạn hoàn toàn có thể tận hưởng trọn vẹn cả cảnh đẹp thiên nhiên lẫn ẩm thực đặc trưng.\n\n## 2. Gợi ý lịch trình & điểm check-in\n\n- **Buổi sáng:** Bắt đầu sớm tại khu vực ${dest.district}, dạo quanh trục đường ${dest.streets[0]} và thưởng thức bữa sáng chuẩn vị **${dest.specialties[0]}**.\n- **Buổi chiều:** Tham quan các danh thắng nổi tiếng, lưu lại những khung hình ánh nắng đẹp nhất cuối ngày.\n- **Buổi tối:** Ghé quán địa phương ăn **${dest.specialties[1]}** hoặc **${dest.specialties[2]}**, sau đó dạo phố đêm tận hưởng không khí đặc trưng của ${dest.city}.\n\n## 3. Kinh nghiệm lưu trú & di chuyển\n\nBạn có thể so sánh giá phòng trực tiếp ở mục **Khách sạn** trên HuGo Travel hoặc dùng **Tour Planner** để sắp xếp điểm đến theo đúng tuyến đường gần nhau nhất, tiết kiệm thời gian di chuyển.\n\nChúc bạn có chuyến đi ${dest.city} thật trọn vẹn!`;
    const createdAt = new Date(Date.now() - (i + 3) * 16 * 3600000).toISOString();

    await client.query(
      `INSERT INTO blog_posts(
         id, title, slug, excerpt, content, destination_name, author_id, author_name, author_avatar,
         cover_image, cost_estimate, trip_duration, tags, likes_count, is_featured,
         created_at, updated_at, business_id, status
       ) VALUES (
         $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::jsonb,$14,$15,$16,$16,$17,'APPROVED'
       )
       ON CONFLICT (slug) DO NOTHING`,
      [
        blogId, title, slug, excerpt, content, dest.city, adminId, author, authorAvatar,
        coverImage, cost, duration, JSON.stringify(tags), 24 + (cCount * 2) + (i % 19), isFeatured,
        createdAt, tourBiz,
      ]
    );

    const vals: string[] = [];
    const params: any[] = [];
    let p = 1;
    for (let k = 0; k < cCount; k++) {
      const seed = (3400 + i) * 89 + k * 23;
      const cid = detUuid(`b2-bc:${blogId}:${k}`);
      const cName = reviewerName(seed);
      const cAv = reviewerAvatar(seed);
      const comment = `${ARTICLE_COMMENTS_A[(seed + k) % ARTICLE_COMMENTS_A.length]} ${ARTICLE_COMMENTS_B[(seed * 3 + k) % ARTICLE_COMMENTS_B.length]}`;
      const imgUrl = k % 7 === 0 ? `/images/travel/${k % 14 === 0 ? dest.heroFile : INTERIORS[(seed + k) % INTERIORS.length]}` : null;
      const cAt = new Date(Date.now() - ((k + 1) * 8 * 3600000) - (i * 2400000)).toISOString();
      vals.push(`($${p++},$${p++},NULL,$${p++},$${p++},$${p++},$${p++},$${p++})`);
      params.push(cid, blogId, cName, comment, cAt, cAv, imgUrl);
    }
    await client.query(
      `INSERT INTO blog_comments(id, blog_id, user_id, user_name, comment, created_at, author_avatar, image_url)
       VALUES ${vals.join(',')}
       ON CONFLICT (id) DO NOTHING`,
      params
    );
  }

  // 5. Seed 50 new Community Blog Posts (Batch 2) with natural comment counts
  console.log('5/6 Seeding Batch 2: 50 new Community Blog Posts with natural comment counts...');
  const POST_TYPES = ['EXPERIENCE', 'ALBUM', 'REVIEW', 'QA'];
  let commCommentsTotal = 0;
  for (let i = 0; i < 50; i++) {
    const dest = DESTINATIONS[(i + 5) % DESTINATIONS.length];
    const postType = POST_TYPES[(i + 1) % POST_TYPES.length];
    const postId = detUuid(`b2-comm:${i}:${dest.key}`);
    const author = reviewerName(4100 + i);
    const authorAvatar = reviewerAvatar(4100 + i);
    const cCount = naturalCount(4100 + i, i % 7 === 0);
    commCommentsTotal += cCount;

    const titleTemplates = [
      `Nhật ký ${dest.city} 4N3Đ cùng gia đình: Ở khu ${dest.district}, ăn ${dest.specialties[0]} cực ngon`,
      `Góc khoe bộ ảnh bình minh ${dest.city} – Đi sáng sớm vắng tanh tha hồ sống ảo`,
      `Tổng kết chi phí tự túc ${dest.city} cho 2 người: Chỉ 3,5 triệu/người ăn chơi thả ga`,
      `Review nhanh quán ${dest.specialties[1]} và khách sạn ven ${dest.streets[0]} tại ${dest.city}`,
      `Xin kinh nghiệm đi ${dest.city} tháng tới: Nên chọn tour ghép hay tự thuê xe máy khám phá?`,
    ];
    const title = `${titleTemplates[i % titleTemplates.length]} (Phần ${i + 1})`;
    const excerpt = `Chia sẻ trải nghiệm thực tế của thành viên cộng đồng HuGo Travel tại ${dest.city}, kèm ảnh thật và bí kíp ăn chơi không lo bị hớ.`;
    const content = `Chào cả nhà cộng đồng HuGo Travel! Mình mới kết thúc chuyến đi ${dest.city} hôm cuối tuần nên viết vài dòng review nóng hổi gửi mọi người:\n\n1. **Thời tiết & cảnh quan:** Nắng đẹp, không khí dễ chịu, đi bộ quanh ${dest.streets[i % dest.streets.length]} buổi chiều mát rượi.\n2. **Ăn uống đáng thử:** Quán **${dest.specialties[0]}** và **${dest.specialties[2]}** cực kỳ vừa miệng, giá công khai rõ ràng.\n3. **Điểm cộng lớn:** Mình dùng tính năng **My Travel Map** đánh dấu thêm tỉnh này vào bộ sưu tập và lập lịch bằng **Tour Planner** nên di chuyển rất khoa học.\n\nMọi người ai có thêm quán cà phê view đẹp ở ${dest.city} nhớ bình luận bên dưới chia sẻ thêm nhé!`;
    const images = [
      `/images/travel/${dest.heroFile}`,
      `/images/travel/${INTERIORS[(i + 3) % INTERIORS.length]}`,
      `/images/travel/${ALL_DEST_PHOTOS[(i + 6) % ALL_DEST_PHOTOS.length]}`,
    ];
    const tags = [dest.city, postType === 'ALBUM' ? 'Bộ ảnh thật' : postType === 'REVIEW' ? 'Đánh giá thật' : postType === 'QA' ? 'Hỏi đáp' : 'Kinh nghiệm', 'Du lịch Việt Nam'];
    const createdAt = new Date(Date.now() - (i + 1) * 11 * 3600000).toISOString();

    await client.query(
      `INSERT INTO community_posts(
         id, user_id, author_name, author_avatar, post_type, title, excerpt, content,
         destination_name, start_date, trip_duration, cost_estimate, images, tags, likes_count, created_at
       ) VALUES (
         $1,$2,$3,$4,$5,$6,$7,$8,$9,'2026-12-10','3 ngày 2 đêm','3.000.000đ - 4.200.000đ',$10::jsonb,$11::jsonb,$12,$13
       )
       ON CONFLICT (id) DO NOTHING`,
      [
        postId, customerId, author, authorAvatar, postType, title, excerpt, content,
        dest.city, JSON.stringify(images), JSON.stringify(tags), 18 + Math.round(cCount * 1.8) + (i % 15), createdAt,
      ]
    );

    const vals: string[] = [];
    const params: any[] = [];
    let p = 1;
    for (let k = 0; k < cCount; k++) {
      const seed = (4500 + i) * 79 + k * 21;
      const cid = detUuid(`b2-cc:${postId}:${k}`);
      const cName = reviewerName(seed);
      const cAv = reviewerAvatar(seed);
      const comment = `${ARTICLE_COMMENTS_A[(seed + k * 2) % ARTICLE_COMMENTS_A.length]} ${ARTICLE_COMMENTS_B[(seed * 2 + k) % ARTICLE_COMMENTS_B.length]}`;
      const imgUrl = k % 8 === 0 ? `/images/travel/${k % 16 === 0 ? dest.heroFile : INTERIORS[(seed + k) % INTERIORS.length]}` : null;
      const cAt = new Date(Date.now() - ((k + 1) * 6 * 3600000) - (i * 1800000)).toISOString();
      vals.push(`($${p++},$${p++},NULL,$${p++},$${p++},$${p++},$${p++},$${p++})`);
      params.push(cid, postId, cName, cAv, comment, imgUrl, cAt);
    }
    await client.query(
      `INSERT INTO community_post_comments(id, post_id, user_id, author_name, author_avatar, comment, image_url, created_at)
       VALUES ${vals.join(',')}
       ON CONFLICT (id) DO NOTHING`,
      params
    );
  }

  // 6. Sync ALL review counts, ratings, hotel_profiles versions, AND refresh verified_travel_knowledge per destination!
  console.log('6/6 Syncing review_count/rating/bayesian_rating & refreshing AI knowledge summaries...');
  await client.query(`
    UPDATE places p
    SET
      review_count = sub.cnt,
      rating = CASE WHEN sub.cnt > 0 THEN ROUND(sub.avg_rating::numeric, 2) ELSE COALESCE(p.rating, 4.50) END,
      bayesian_rating = CASE WHEN sub.cnt > 0 THEN ROUND(((sub.cnt * sub.avg_rating + 10 * 4.2) / (sub.cnt + 10))::numeric, 2) ELSE COALESCE(p.bayesian_rating, 4.20) END
    FROM (
      SELECT pl.id, COUNT(r.id)::int AS cnt, COALESCE(AVG(r.rating), 4.5) AS avg_rating
      FROM places pl
      LEFT JOIN reviews r ON r.target_id = pl.id::text AND r.target_type IN ('place','hotel','restaurant') AND r.moderation_status = 'PUBLISHED'
      GROUP BY pl.id
    ) sub
    WHERE p.id = sub.id;
  `);

  await client.query(`
    UPDATE tours t
    SET
      review_count = sub.cnt,
      rating = CASE WHEN sub.cnt > 0 THEN ROUND(sub.avg_rating::numeric, 2) ELSE COALESCE(t.rating, 4.50) END
    FROM (
      SELECT tr.id, COUNT(r.id)::int AS cnt, COALESCE(AVG(r.rating), 4.5) AS avg_rating
      FROM tours tr
      LEFT JOIN reviews r ON r.target_id = tr.id::text AND r.target_type = 'tour' AND r.moderation_status = 'PUBLISHED'
      GROUP BY tr.id
    ) sub
    WHERE t.id = sub.id;
  `);

  await client.query(`
    UPDATE hotel_profiles hp
    SET approved_content_version = hp.content_version
    FROM places p
    WHERE p.id = hp.place_id AND p.status = 'APPROVED' AND hp.approved_content_version IS DISTINCT FROM hp.content_version;
  `);

  // Upsert rich verified_travel_knowledge summary per destination reflecting ALL newly seeded data!
  const knowColsRes = await client.query<{ column_name: string }>(`SELECT column_name FROM information_schema.columns WHERE table_name='verified_travel_knowledge'`);
  const knowCols = new Set(knowColsRes.rows.map((r) => r.column_name));
  if (knowCols.has('location_id') && knowCols.has('topic') && knowCols.has('content')) {
    for (const dest of DESTINATIONS) {
      const topHotels = await client.query<{ name: string; price_from: string; rating: string }>(
        `SELECT name, price_from, rating FROM places WHERE status='APPROVED' AND category='hotel' AND city=$1 ORDER BY bayesian_rating DESC, review_count DESC LIMIT 8`,
        [dest.city]
      );
      const topPlaces = await client.query<{ name: string; rating: string }>(
        `SELECT name, rating FROM places WHERE status='APPROVED' AND category='attraction' AND city=$1 ORDER BY bayesian_rating DESC, review_count DESC LIMIT 8`,
        [dest.city]
      );
      const topTours = await client.query<{ title: string; price_vnd: string }>(
        `SELECT title, price_vnd FROM tours WHERE status='APPROVED' AND destination_city=$1 ORDER BY review_count DESC, rating DESC LIMIT 6`,
        [dest.city]
      );
      const content =
        `Tổng hợp dữ liệu mới nhất tại ${dest.city} trên HuGo Travel: ` +
        `Khách sạn nổi bật gồm ${topHotels.rows.map((h) => `${h.name} (từ ${Number(h.price_from).toLocaleString('vi-VN')}đ, ${h.rating}★)`).join('; ')}. ` +
        `Điểm tham quan nổi bật gồm ${topPlaces.rows.map((p) => p.name).join(', ')}. ` +
        `Tour nổi bật gồm ${topTours.rows.map((t) => `${t.title} (${Number(t.price_vnd).toLocaleString('vi-VN')}đ)`).join('; ')}. ` +
        `Đặc sản địa phương nên thử: ${dest.specialties.join(', ')}.`;
      const kid = detUuid(`vtk-digest:${dest.destinationId}`);
      await client.query(
        `INSERT INTO verified_travel_knowledge(
           id, location_id, topic, title, content, source_type, provenance, status, public_use, version, reviewed_by, reviewed_at, created_at, updated_at
         ) VALUES ($1,$2,'overview',$3,$4,'OFFICIAL','{"source":"HuGo Travel Catalog Digest"}'::jsonb,'APPROVED',true,1,$5,now(),now(),now())
         ON CONFLICT (id) DO UPDATE SET content = EXCLUDED.content, version = verified_travel_knowledge.version + 1, updated_at = now()`,
        [kid, dest.destinationId, `Tổng hợp khách sạn, địa danh & tour nổi bật ${dest.city}`, content, adminId]
      ).catch((e) => console.warn('Skip vtk upsert for', dest.city, e.message));
    }
  }

  await client.query(`ANALYZE;`);

  const summary = await client.query(`
    SELECT
      (SELECT count(*)::int FROM places WHERE category='hotel' AND status='APPROVED') AS hotels,
      (SELECT count(*)::int FROM places WHERE category='attraction' AND status='APPROVED') AS attractions,
      (SELECT count(*)::int FROM places WHERE category='restaurant' AND status='APPROVED') AS restaurants,
      (SELECT count(*)::int FROM tours WHERE status='APPROVED') AS tours,
      (SELECT count(*)::int FROM blog_posts WHERE status='APPROVED') AS blogs,
      (SELECT count(*)::int FROM community_posts) AS community_posts,
      (SELECT count(*)::int FROM reviews WHERE moderation_status='PUBLISHED') AS reviews,
      (SELECT count(*)::int FROM blog_comments) AS blog_comments,
      (SELECT count(*)::int FROM community_post_comments) AS community_comments,
      (SELECT count(*)::int FROM verified_travel_knowledge WHERE status='APPROVED') AS ai_knowledge
  `);

  console.log('BATCH 2 COMPLETE:', {
    added: { hotels: 50, attractions: 50, tours: 50, blogs: 50, communityPosts: 50 },
    naturalReviewsAdded: { hotelRevsTotal, attrRevsTotal, tourRevsTotal, blogCommentsTotal, commCommentsTotal },
    totals: summary.rows[0],
  });

  await client.end();
}

run().catch((err) => {
  console.error('BATCH 2 FAILED:', err);
  process.exit(1);
});
