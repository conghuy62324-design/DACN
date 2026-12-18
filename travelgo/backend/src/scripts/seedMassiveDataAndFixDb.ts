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
  const h = crypto.createHash('sha256').update('hugo-massive-v3:' + key).digest('hex');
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
    district: 'Quận Sơn Trà', lat: 16.0598, lng: 108.2415, heroFile: 'da-nang-960.webp',
    streets: ['Võ Nguyên Giáp', 'Bạch Đằng', 'Trần Phú', 'Phạm Văn Đồng', 'Hồ Nghinh'],
    wards: ['Phường Phước Mỹ', 'Phường An Hải Bắc', 'Phường Mỹ An', 'Phường Hải Châu 1'],
    departures: ['TP. Hồ Chí Minh', 'Hà Nội', 'Cần Thơ'],
    specialties: ['Mì Quảng bà Mua', 'Bánh tráng cuốn thịt heo', 'Bún chả cá', 'Hải sản Mỹ Khê'],
  },
  {
    key: 'phu-quoc', city: 'Phú Quốc', province: 'An Giang', provinceCode: '91', destinationId: 'destination:phu-quoc',
    district: 'Thành phố Phú Quốc', lat: 10.2249, lng: 103.9632, heroFile: 'phu-quoc-960.webp',
    streets: ['Trần Hưng Đạo', 'Đường Bãi Trường', 'Nguyễn Văn Cừ', 'Lê Lợi', 'Đường 30 Tháng 4'],
    wards: ['Phường Dương Đông', 'Phường An Thới', 'Xã Dương Tơ', 'Xã Gành Dầu'],
    departures: ['TP. Hồ Chí Minh', 'Hà Nội', 'Đà Nẵng'],
    specialties: ['Bún quậy Kiến Xây', 'Gỏi cá trích', 'Ghẹ Hàm Ninh', 'Nhum biển nướng mỡ hành'],
  },
  {
    key: 'da-lat', city: 'Đà Lạt', province: 'Lâm Đồng', provinceCode: '68', destinationId: 'destination:da-lat',
    district: 'Thành phố Đà Lạt', lat: 11.9404, lng: 108.4583, heroFile: 'da-lat-lake-960.webp',
    streets: ['Trần Phú', 'Nguyễn Chí Thanh', 'Hùng Vương', 'Hoàng Diệu', 'Phan Đình Phùng'],
    wards: ['Phường 1', 'Phường 3', 'Phường 4', 'Phường 10'],
    departures: ['TP. Hồ Chí Minh', 'Nha Trang', 'Hà Nội'],
    specialties: ['Lẩu gà lá é', 'Bánh căn nhà Chung', 'Bánh ướt lòng gà', 'Sữa đậu nành nóng chợ đêm'],
  },
  {
    key: 'nha-trang', city: 'Nha Trang', province: 'Khánh Hòa', provinceCode: '56', destinationId: 'destination:nha-trang',
    district: 'Thành phố Nha Trang', lat: 12.2388, lng: 109.1967, heroFile: 'nha-trang-960.webp',
    streets: ['Trần Phú', 'Phạm Văn Đồng', 'Nguyễn Thiện Thuật', 'Lộc Thọ', 'Hùng Vương'],
    wards: ['Phường Lộc Thọ', 'Phường Vĩnh Hòa', 'Phường Vĩnh Nguyên', 'Phường Tân Lập'],
    departures: ['TP. Hồ Chí Minh', 'Hà Nội', 'Đà Lạt'],
    specialties: ['Nem nướng Ninh Hòa', 'Bún cá sứa', 'Bánh căn mực', 'Hải sản tươi sống Trần Phú'],
  },
  {
    key: 'ha-long', city: 'Hạ Long', province: 'Quảng Ninh', provinceCode: '22', destinationId: 'destination:ha-long',
    district: 'Thành phố Hạ Long', lat: 20.9517, lng: 107.0748, heroFile: 'ha-long-960.webp',
    streets: ['Hạ Long', 'Hoàng Quốc Việt', 'Trần Quốc Nghiễn', 'Kỳ Quan', 'Bãi Cháy'],
    wards: ['Phường Bãi Cháy', 'Phường Hùng Thắng', 'Phường Hồng Hải', 'Phường Tuần Châu'],
    departures: ['Hà Nội', 'Hải Phòng', 'TP. Hồ Chí Minh'],
    specialties: ['Chả mực giã tay', 'Bún bề bề', 'Sam biển nướng', 'Sữa chua trân châu Hạ Long'],
  },
  {
    key: 'hoi-an', city: 'Hội An', province: 'Đà Nẵng', provinceCode: '48', destinationId: 'destination:hoi-an',
    district: 'Thành phố Hội An', lat: 15.8801, lng: 108.338, heroFile: 'hoi-an-960.webp',
    streets: ['Trần Phú', 'Nguyễn Thái Học', 'Bạch Đằng', 'Cửa Đại', 'Hai Bà Trưng'],
    wards: ['Phường Minh An', 'Phường Cẩm Châu', 'Phường Cẩm An', 'Phường Cẩm Nam'],
    departures: ['Đà Nẵng', 'TP. Hồ Chí Minh', 'Hà Nội'],
    specialties: ['Cao lầu Hội An', 'Cơm gà Bà Buội', 'Bánh mì Phượng', 'Nước Mót thảo mộc'],
  },
  {
    key: 'sa-pa', city: 'Sa Pa', province: 'Lào Cai', provinceCode: '15', destinationId: 'destination:sa-pa',
    district: 'Thị xã Sa Pa', lat: 22.3364, lng: 103.8438, heroFile: 'sa-pa-960.webp',
    streets: ['Cầu Mây', 'Mường Hoa', 'Fansipan', 'Xuân Viên', 'Thạch Sơn'],
    wards: ['Phường Sa Pa', 'Phường Cầu Mây', 'Xã Tả Van', 'Xã Hoàng Liên'],
    departures: ['Hà Nội', 'Hải Phòng', 'TP. Hồ Chí Minh'],
    specialties: ['Lẩu cá hồi tầm', 'Thắng cố', 'Đồ nướng Sa Pa', 'Cơm lam thịt lợn bản'],
  },
  {
    key: 'ha-noi', city: 'Hà Nội', province: 'Hà Nội', provinceCode: '01', destinationId: 'destination:ha-noi',
    district: 'Quận Hoàn Kiếm', lat: 21.0285, lng: 105.8542, heroFile: 'ha-noi-960.webp',
    streets: ['Hàng Trống', 'Lý Thái Tổ', 'Tràng Tiền', 'Phan Đình Phùng', 'Quảng An'],
    wards: ['Phường Hàng Trống', 'Phường Tràng Tiền', 'Phường Quảng An', 'Phường Điện Biên'],
    departures: ['TP. Hồ Chí Minh', 'Đà Nẵng', 'Cần Thơ'],
    specialties: ['Phở Bát Đàn', 'Bún chả Hàng Mành', 'Chả cá Lã Vọng', 'Cà phê trứng Giảng'],
  },
  {
    key: 'ho-chi-minh', city: 'Thành phố Hồ Chí Minh', province: 'Hồ Chí Minh', provinceCode: '79', destinationId: 'destination:ho-chi-minh',
    district: 'Quận 1', lat: 10.7769, lng: 106.7009, heroFile: 'ho-chi-minh-960.webp',
    streets: ['Đồng Khởi', 'Nguyễn Huệ', 'Lê Lợi', 'Hai Bà Trưng', 'Bùi Viện'],
    wards: ['Phường Bến Nghé', 'Phường Bến Thành', 'Phường Đa Kao', 'Phường Thảo Điền'],
    departures: ['Hà Nội', 'Đà Nẵng', 'Đà Lạt'],
    specialties: ['Cơm tấm sườn bì chả', 'Bánh mì Huỳnh Hoa', 'Hủ tiếu Nam Vang', 'Ốc đêm Quận 4'],
  },
  {
    key: 'hue', city: 'Huế', province: 'Huế', provinceCode: '46', destinationId: 'destination:hue',
    district: 'Thành phố Huế', lat: 16.4637, lng: 107.5909, heroFile: 'hue-960.webp',
    streets: ['Lê Lợi', 'Hùng Vương', 'Nguyễn Công Trứ', 'Trần Hưng Đạo', 'Phạm Ngũ Lão'],
    wards: ['Phường Vĩnh Ninh', 'Phường Phú Hội', 'Phường Phú Nhuận', 'Phường Thuận Hòa'],
    departures: ['Đà Nẵng', 'Hà Nội', 'TP. Hồ Chí Minh'],
    specialties: ['Bún bò Huế', 'Cơm hến cồn Hến', 'Bánh bèo nậm lọc', 'Chè hẻm Hùng Vương'],
  },
  {
    key: 'quy-nhon', city: 'Quy Nhơn', province: 'Gia Lai', provinceCode: '52', destinationId: 'destination:quy-nhon',
    district: 'Thành phố Quy Nhơn', lat: 13.783, lng: 109.2197, heroFile: 'quy-nhon-coast-960.webp',
    streets: ['An Dương Vương', 'Xuân Diệu', 'Nguyễn Tất Thành', 'Hàn Mặc Tử', 'Trần Hưng Đạo'],
    wards: ['Phường Nguyễn Văn Cừ', 'Phường Ghềnh Ráng', 'Phường Lê Lợi', 'Xã Nhơn Lý'],
    departures: ['TP. Hồ Chí Minh', 'Hà Nội', 'Đà Nẵng'],
    specialties: ['Bánh xèo tôm nhảy', 'Bún chả cá Quy Nhơn', 'Bánh hỏi lòng heo', 'Hải sản Eo Gió'],
  },
  {
    key: 'vung-tau', city: 'Vũng Tàu', province: 'Hồ Chí Minh', provinceCode: '79', destinationId: 'destination:vung-tau',
    district: 'Thành phố Vũng Tàu', lat: 10.346, lng: 107.0843, heroFile: 'vung-tau-960.webp',
    streets: ['Thùy Vân', 'Hạ Long', 'Quang Trung', 'Trần Phú', 'Hoàng Hoa Thám'],
    wards: ['Phường 2', 'Phường Thắng Tam', 'Phường 1', 'Phường 5'],
    departures: ['TP. Hồ Chí Minh', 'Biên Hòa', 'Cần Thơ'],
    specialties: ['Bánh khọt Gốc Vú Sữa', 'Lẩu cá đuối Trương Công Định', 'Bông lan trứng muối', 'Hải sản Bến Đình'],
  },
];

const INTERIORS = [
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

const ALL_DEST_PHOTOS = DESTINATIONS.map((d) => d.heroFile);

const REVIEWER_FIRST = ['Nguyễn', 'Trần', 'Lê', 'Phạm', 'Hoàng', 'Huỳnh', 'Phan', 'Vũ', 'Võ', 'Đặng', 'Bùi', 'Đỗ', 'Hồ', 'Ngô', 'Dương', 'Lý'];
const REVIEWER_MID = ['Minh', 'Ngọc', 'Hoàng', 'Thu', 'Gia', 'Khánh', 'Đức', 'Mai', 'Thanh', 'Hải', 'Quang', 'Bảo', 'Thùy', 'Anh', 'Nhật', 'Phương', 'Tuấn', 'Lan', 'Hữu', 'Thảo'];
const REVIEWER_LAST = ['Quân', 'Hân', 'Phúc', 'Thảo', 'Bảo', 'Linh', 'Anh', 'Phương', 'Tùng', 'Yến', 'Huy', 'Trâm', 'Vy', 'Khôi', 'Trang', 'Nam', 'Dũng', 'Nhi', 'Khang', 'My', 'Tâm', 'Kiệt', 'Ngân', 'Đạt', 'Châu'];

function reviewerName(seedIdx: number): string {
  const f = REVIEWER_FIRST[seedIdx % REVIEWER_FIRST.length];
  const m = REVIEWER_MID[Math.floor(seedIdx / 3) % REVIEWER_MID.length];
  const l = REVIEWER_LAST[Math.floor(seedIdx / 5 + seedIdx * 7) % REVIEWER_LAST.length];
  return `${f} ${m} ${l}`;
}

function reviewerAvatar(seedIdx: number): string {
  const n = (seedIdx % 20) + 1;
  return `/images/avatars/av-${String(n).padStart(2, '0')}.jpg`;
}

// 50 unique, authentic Vietnamese hotels (4-5 per destination)
const EXTRA_50_HOTELS: Array<[string, string, 'hotel' | 'resort' | 'villa' | 'homestay' | 'apartment', number, number]> = [
  // Đà Nẵng (5)
  ['da-nang', 'Sel de Mer Hotel & Suites Đà Nẵng', 'hotel', 5, 2150000],
  ['da-nang', 'Monarque Hotel Danang Mỹ Khê', 'hotel', 4, 1480000],
  ['da-nang', 'TIA Wellness Resort Đà Nẵng', 'resort', 5, 4200000],
  ['da-nang', 'Naman Retreat Villa Biển Đà Nẵng', 'villa', 5, 3650000],
  ['da-nang', 'Sala Danang Beach Hotel', 'hotel', 4, 1590000],
  // Phú Quốc (5)
  ['phu-quoc', 'Regent Phu Quoc Luxury Resort', 'resort', 5, 5800000],
  ['phu-quoc', 'La Veranda Resort Phu Quoc', 'resort', 5, 3250000],
  ['phu-quoc', 'Seashells Phu Quoc Hotel & Spa', 'hotel', 5, 1950000],
  ['phu-quoc', 'Sol by Meliá Phú Quốc Bãi Trường', 'resort', 5, 2450000],
  ['phu-quoc', 'Ocean Bay Resort & Spa Ông Lang', 'villa', 5, 2890000],
  // Đà Lạt (5)
  ['da-lat', 'Ana Mandara Villas Dalat Resort', 'villa', 5, 2750000],
  ['da-lat', 'Dalat Edensee Lake Resort & Spa', 'resort', 5, 2100000],
  ['da-lat', 'MerPerle Dalat Hotel Trung Tâm', 'hotel', 5, 1680000],
  ['da-lat', 'Colline Dalat Boutique Hotel', 'hotel', 4, 1450000],
  ['da-lat', 'Làng Bình An Dalat Villa Tuyền Lâm', 'homestay', 4, 1290000],
  // Nha Trang (4)
  ['nha-trang', 'Six Senses Ninh Vân Bay Villa', 'resort', 5, 6200000],
  ['nha-trang', 'Amiana Resort Nha Trang Vịnh Biển', 'resort', 5, 3400000],
  ['nha-trang', 'Potique Hotel Nha Trang Indochine', 'hotel', 5, 1780000],
  ['nha-trang', 'Libra Hotel Nha Trang Center', 'hotel', 4, 980000],
  // Hạ Long (4)
  ['ha-long', 'DeLaSea Ha Long Hotel Bãi Cháy', 'hotel', 5, 1550000],
  ['ha-long', 'Oakwood Ha Long Bay Resort Villa', 'villa', 5, 2850000],
  ['ha-long', 'FLC Grand Hotel Halong Bayview', 'hotel', 5, 1890000],
  ['ha-long', 'Citadines Marina Halong Suites', 'apartment', 5, 1320000],
  // Hội An (4)
  ['hoi-an', 'Anantara Hoi An Resort Sông Hoài', 'resort', 5, 3450000],
  ['hoi-an', 'Little Riverside Hoi An Luxury', 'hotel', 5, 1980000],
  ['hoi-an', 'Allegro Hoi An Little Luxury Hotel', 'hotel', 5, 1750000],
  ['hoi-an', 'La Siesta Hoi An Resort & Spa', 'resort', 5, 2290000],
  // Sa Pa (4)
  ['sa-pa', 'Hotel de la Coupole MGallery Sa Pa', 'hotel', 5, 3850000],
  ['sa-pa', 'Topas Ecolodge Sapa Mountain View', 'resort', 5, 4100000],
  ['sa-pa', 'Silk Path Grand Sapa Resort & Spa', 'resort', 5, 2250000],
  ['sa-pa', 'Pistachio Hotel Sapa Center', 'hotel', 4, 1420000],
  // Hà Nội (4)
  ['ha-noi', 'Sofitel Legend Metropole Hà Nội', 'hotel', 5, 5900000],
  ['ha-noi', 'Peridot Grand Luxury Boutique Hà Nội', 'hotel', 5, 2650000],
  ['ha-noi', 'La Siesta Classic Mã Mây Hà Nội', 'hotel', 4, 1690000],
  ['ha-noi', 'L7 West Lake Hanoi by LOTTE', 'hotel', 5, 2850000],
  // TP. Hồ Chí Minh (4)
  ['ho-chi-minh', 'The Reverie Saigon Times Square', 'hotel', 5, 6100000],
  ['ho-chi-minh', 'Hotel des Arts Saigon MGallery', 'hotel', 5, 3750000],
  ['ho-chi-minh', 'Fusion Original Saigon Centre', 'hotel', 5, 2950000],
  ['ho-chi-minh', 'Silverland Ben Thanh Boutique Hotel', 'hotel', 4, 1820000],
  // Huế (4)
  ['hue', 'Azerai La Residence Huế Sông Hương', 'resort', 5, 3950000],
  ['hue', 'Silk Path Grand Hue Hotel & Spa', 'hotel', 5, 1720000],
  ['hue', 'Pilgrimage Village Boutique Resort Huế', 'resort', 5, 2350000],
  ['hue', 'Senna Hue Hotel Trung Tâm', 'hotel', 5, 1650000],
  // Quy Nhơn (4)
  ['quy-nhon', 'Anantara Quy Nhon Villas Bãi Dài', 'villa', 5, 5600000],
  ['quy-nhon', 'Avani Quy Nhon Resort Bãi Biển', 'resort', 5, 2950000],
  ['quy-nhon', 'Maia Resort Quy Nhon Nhơn Lý', 'resort', 5, 3450000],
  ['quy-nhon', 'Anya Premier Hotel Quy Nhơn', 'hotel', 5, 1480000],
  // Vũng Tàu (3)
  ['vung-tau', 'The Imperial Hotel & Resort Vũng Tàu', 'resort', 5, 2490000],
  ['vung-tau', 'Marina Bay Vung Tau Resort & Spa', 'resort', 5, 2650000],
  ['vung-tau', 'Mercure Vung Tau Beachfront', 'hotel', 4, 1850000],
];

// 50 unique, real Vietnamese tourist attractions
const EXTRA_50_ATTRACTIONS: Array<[string, string, string]> = [
  // Đà Nẵng (5)
  ['da-nang', 'Đỉnh Bàn Cờ Bán Đảo Sơn Trà', 'Điểm ngắm toàn cảnh thành phố Đà Nẵng và vịnh biển từ độ cao hơn 700m giữa mây gió Sơn Trà.'],
  ['da-nang', 'Cầu Tình Yêu & Cá Chép Hóa Rồng', 'Biểu tượng lãng mạn bên bờ đông sông Hàn, lung linh ánh đèn lồng đỏ mỗi tối.'],
  ['da-nang', 'Bảo Tàng Điêu Khắc Chăm Đà Nẵng', 'Bảo tàng lưu giữ bộ sưu tập hiện vật văn hóa Chăm Pa lớn nhất và giá trị nhất Việt Nam.'],
  ['da-nang', 'Rạn Nam Ô & Làng Nước Mắm Cổ', 'Bãi đá rêu xanh tuyệt đẹp vào sáng sớm cùng làng nghề nước mắm truyền thống lâu đời.'],
  ['da-nang', 'Suối Khoáng Nóng Núi Thần Tài', 'Công viên suối khoáng nóng thiên nhiên giữa rừng nguyên sinh Bà Nà với tắm onsen Nhật Bản.'],
  // Phú Quốc (5)
  ['phu-quoc', 'Bãi Khem Phú Quốc Cát Trắng Mịn', 'Một trong những bãi biển đẹp nhất hành tinh với bờ cát trắng hình vòng cung và nước biển ngọc bích.'],
  ['phu-quoc', 'Làng Chài Cổ Rạch Vẹm Sao Biển', 'Vương quốc sao biển tự nhiên ở Bắc đảo Phú Quốc với nhà bè mộc mạc giữa biển xanh.'],
  ['phu-quoc', 'Suối Tranh Phú Quốc Rừng Nguyên Sinh', 'Dòng suối trong mát chảy qua những ghềnh đá phủ rêu giữa vườn quốc gia xanh mướt.'],
  ['phu-quoc', 'Cầu Hôn Kiss Bridge Hoàng Hôn', 'Công trình kiến trúc biểu tượng tại Thị trấn Hoàng Hôn – nơi ngắm mặt trời lặn đẹp nhất đảo ngọc.'],
  ['phu-quoc', 'Vườn Tiêu Khu Tượng Phú Quốc', 'Trang trại hồ tiêu xanh bạt ngàn nổi tiếng với hương vị cay nồng đặc trưng của đảo Phú Quốc.'],
  // Đà Lạt (5)
  ['da-lat', 'Hồ Vô Cực & Đường Hầm Điêu Khắc', 'Quần thể kiến trúc đất đỏ bazan độc đáo bên hồ Tuyền Lâm, điểm check-in hàng đầu xứ sở sương mù.'],
  ['da-lat', 'Thác Pongour Nam Thiên Đệ Nhất Thác', 'Ngọn thác 7 tầng hùng vĩ bậc nhất Tây Nguyên bao quanh bởi rừng nguyên sinh bạt ngàn.'],
  ['da-lat', 'Đồi Đa Phú Săn Mây Bình Minh', 'Ngọn đồi thông lộng gió lý tưởng để cắm trại qua đêm và đón biển mây sớm tại Đà Lạt.'],
  ['da-lat', 'Vườn Thú Zoodoo Đà Lạt Giữa Rừng Thông', 'Mô hình quán cà phê kết hợp vườn thú thân thiện kiểu Úc giữa rừng thông xanh mát.'],
  ['da-lat', 'Nhà Thờ Domaine De Marie Đà Lạt', 'Kiến trúc cổ điển Pháp phủ sắc hồng cam nổi bật trên đồi Mai Anh giữa trung tâm Đà Lạt.'],
  // Nha Trang (4)
  ['nha-trang', 'Hòn Mun Khu Bảo Tồn Biển Nha Trang', 'Thiên đường lặn ngắm san hô đa sắc bậc nhất Việt Nam với làn nước biển trong vắt quanh năm.'],
  ['nha-trang', 'Viện Hải Dương Học Nha Trang', 'Trung tâm nghiên cứu biển lớn nhất Đông Nam Á với hơn 20.000 mẫu vật sinh vật biển quý hiếm.'],
  ['nha-trang', 'Đảo Điệp Sơn Con Đường Giữa Biển', 'Con đường cát trắng dài gần 1km nổi lên giữa đại dương xanh thẳm khi thủy triều rút.'],
  ['nha-trang', 'Nhà Thờ Đá Núi Nha Trang', 'Công trình kiến trúc Gothic cổ kính xây bằng đá lập thể uy nghi ngay trung tâm thành phố biển.'],
  // Hạ Long (4)
  ['ha-long', 'Đảo Ti Tốp Ngắm Toàn Cảnh Vịnh Hạ Long', 'Hòn đảo có bãi tắm hình vầng trăng khuyết và đỉnh núi 400 bậc đá thu trọn vịnh di sản vào tầm mắt.'],
  ['ha-long', 'Hang Sửng Sốt Vịnh Hạ Long', 'Hang động rộng lớn và tráng lệ bậc nhất vịnh Hạ Long với hệ thống nhũ đá kỳ ảo hàng triệu năm.'],
  ['ha-long', 'Bảo Tàng Quảng Ninh Mặt Kính Đen', 'Công trình kiến trúc hiện đại biểu tượng của Hạ Long trưng bày lịch sử vùng mỏ và văn hóa biển.'],
  ['ha-long', 'Làng Chài Cửa Vạn Trên Vịnh Di Sản', 'Ngôi làng nổi thanh bình giữa núi đá vôi, nơi du khách chèo kayak khám phá đời sống ngư dân.'],
  // Hội An (4)
  ['hoi-an', 'Rừng Dừa Bảy Mẫu Cẩm Thanh', 'Trải nghiệm ngồi thuyền thúng len lỏi qua rừng dừa nước xanh mát và xem múa thúng sôi động.'],
  ['hoi-an', 'Làng Gốm Thanh Hà 500 Năm Tuổi', 'Làng nghề gốm truyền thống bên sông Thu Bồn cho du khách tự tay chuốt gốm thủ công.'],
  ['hoi-an', 'Bãi Biển An Bàng Hội An', 'Bãi biển êm đềm nhiều lần lọt top đẹp nhất châu Á, lý tưởng tắm biển và chill bên quán bar ven bờ.'],
  ['hoi-an', 'Làng Rau Trà Quế Hội An', 'Làng rau hữu cơ xanh mướt nổi tiếng với tour đạp xe, làm nông dân và lớp học nấu món Quảng.'],
  // Sa Pa (4)
  ['sa-pa', 'Đèo Ô Quy Hồ Cổng Trời Tây Bắc', 'Một trong tứ đại đỉnh đèo Việt Nam với tầm nhìn ngoạn mục ôm trọn dãy Hoàng Liên Sơn hùng vĩ.'],
  ['sa-pa', 'Thung Lũng Mường Hoa & Bãi Đá Cổ', 'Thung lũng ruộng bậc thang uốn lượn tuyệt đẹp cùng quần thể bãi đá cổ khắc hình bí ẩn.'],
  ['sa-pa', 'Bản Tả Van Giữa Ruộng Bậc Thang', 'Ngôi làng yên bình của người Giáy, nổi tiếng với cầu Mây, homestay gỗ và không khí trong lành.'],
  ['sa-pa', 'Thác Bạc & Thác Tình Yêu Sa Pa', 'Hai ngọn thác nổi tiếng gắn liền truyền thuyết lãng mạn giữa rừng quốc gia Hoàng Liên.'],
  // Hà Nội (4)
  ['ha-noi', 'Hoàng Thành Thăng Long Di Sản UNESCO', 'Quần thể di tích lịch sử hơn 1.000 năm tuổi lưu giữ dấu ấn các triều đại phong kiến Việt Nam.'],
  ['ha-noi', 'Nhà Tù Hỏa Lò Di Tích Lịch Sử', 'Điểm tham quan lịch sử giàu cảm xúc với tour trải nghiệm đêm đặc sắc giữa trung tâm Hà Nội.'],
  ['ha-noi', 'Làng Gốm Bát Tràng Ven Sông Hồng', 'Làng nghề gốm sứ lâu đời cùng Bảo tàng Gốm Bát Tràng kiến trúc bàn xoay cực ấn tượng.'],
  ['ha-noi', 'Phố Đường Tàu & Cầu Long Biên Cổ Kính', 'Cây cầu thép lịch sử hơn trăm năm bắc qua sông Hồng – điểm ngắm hoàng hôn đẹp nhất Thủ đô.'],
  // TP. Hồ Chí Minh (4)
  ['ho-chi-minh', 'Bưu Điện Trung Tâm Sài Gòn', 'Công trình kiến trúc cổ điển Pháp do Gustave Eiffel thiết kế mái vòm ấn tượng giữa Quận 1.'],
  ['ho-chi-minh', 'Bảo Tàng Chứng Tích Chiến Tranh', 'Một trong những bảo tàng thu hút đông du khách quốc tế nhất Việt Nam với tư liệu lịch sử sâu sắc.'],
  ['ho-chi-minh', 'Chợ Bến Thành Biểu Tượng Sài Gòn', 'Khu chợ trăm tuổi sầm uất bậc nhất TP.HCM nổi tiếng với ẩm thực truyền thống và quà lưu niệm.'],
  ['ho-chi-minh', 'Khu Du Lịch Sinh Thái Cần Giờ Đảo Khỉ', 'Khu dự trữ sinh quyển rừng ngập mặn UNESCO với hệ sinh thái xanh mát cách trung tâm 50km.'],
  // Huế (4)
  ['hue', 'Lăng Khải Định Ứng Lăng Kiến Trúc Giao Thoa', 'Ngôi lăng tẩm tinh xảo bậc nhất triều Nguyễn kết hợp nghệ thuật khảm sành sứ Á – Âu độc đáo.'],
  ['hue', 'Đồi Vọng Cảnh Ngắm Hoàng Hôn Sông Hương', 'Đồi thông thơ mộng bên khúc uốn mềm mại của dòng sông Hương, từng là nơi dừng chân của vua Nguyễn.'],
  ['hue', 'Làng Hương Thủy Xuân Sắc Màu Cố Đô', 'Con đường rực rỡ sắc màu của những bó hương trầm truyền thống – điểm chụp ảnh áo dài tuyệt đẹp.'],
  ['hue', 'Đầm Lập An & Vịnh Lăng Cô Huế', 'Tuyệt tình cốc xứ Huế với mặt nước phẳng lặng như gương soi bóng dãy núi Bạch Mã hùng vĩ.'],
  // Quy Nhơn (4)
  ['quy-nhon', 'Hòn Khô Quy Nhơn Lặn Ngắm San Hô', 'Hòn đảo hoang sơ có cây cầu gỗ ôm sát vách đá và rạn san hô rực rỡ ngay gần bờ.'],
  ['quy-nhon', 'Đồi Cát Phương Mai Nhơn Lý', 'Tiểu sa mạc cát vàng uốn lượn ven biển lý tưởng để trượt cát và đón bình minh rực rỡ.'],
  ['quy-nhon', 'Tháp Đôi Quy Nhơn Di Tích Chăm Pa', 'Cụm tháp cổ Chăm Pa gần 1.000 năm tuổi với kiến trúc gạch nung tinh xảo giữa lòng thành phố.'],
  ['quy-nhon', 'Cù Lao Xanh Đảo Ngọc Bình Định', 'Hòn đảo xanh mướt với ngọn hải đăng cổ hơn 120 năm tuổi và bãi đá Thảo Nguyên độc đáo.'],
  // Vũng Tàu (3)
  ['vung-tau', 'Mũi Nghinh Phong Cổng Trời Biển Đông', 'Mũi đất vươn ra biển với tầm nhìn hai mặt đại dương và chiếc cổng trời sống ảo trứ danh.'],
  ['vung-tau', 'Hải Đăng Vũng Tàu Trên Đỉnh Núi Nhỏ', 'Ngọn hải đăng cổ nhất Việt Nam với con đường hoa sứ thơm ngát và view toàn cảnh phố biển.'],
  ['vung-tau', 'Bạch Dinh Dinh Thự Cổ Kiến Trúc Pháp', 'Biệt thự cổ màu trắng tinh khôi nằm trên sườn núi Lớn hướng thẳng ra Bãi Trước thơ mộng.'],
];

// 50 unique, rich Vietnamese tours across all 12 destinations
const EXTRA_50_TOURS: Array<[string, string, number, number, 'beach' | 'culture' | 'nature' | 'resort' | 'adventure', number]> = [
  ['da-nang', 'Đà Nẵng – Sơn Trà – Ngũ Hành Sơn – Hội An 3N2Đ', 3, 2, 'culture', 3490000],
  ['da-nang', 'Đà Nẵng – Cù Lao Chàm Lặn San Hô – Phố Cổ 2N1Đ', 2, 1, 'beach', 2390000],
  ['da-nang', 'Đà Nẵng – Bà Nà Hills – Núi Thần Tài Nghỉ Dưỡng 4N3Đ', 4, 3, 'resort', 4890000],
  ['da-nang', 'Tour Đêm Đà Nẵng: Du Thuyền Sông Hàn & Cầu Rồng Phun Lửa 2N1Đ', 2, 1, 'culture', 1950000],
  ['da-nang', 'Khám Phá Rạn Nam Ô – Đèo Hải Vân – Lăng Cô 2N1Đ', 2, 1, 'adventure', 2250000],

  ['phu-quoc', 'Phú Quốc Cano 4 Đảo – Hòn Móng Tay – Bãi Sao 3N2Đ', 3, 2, 'beach', 3850000],
  ['phu-quoc', 'Phú Quốc VinWonders – Safari – Grand World Không Ngủ 4N3Đ', 4, 3, 'resort', 5490000],
  ['phu-quoc', 'Phú Quốc Bắc Đảo Rạch Vẹm Sao Biển & Hoàng Hôn Bãi Trường 3N2Đ', 3, 2, 'nature', 3690000],
  ['phu-quoc', 'Nghỉ Dưỡng 5 Sao Nam Đảo Phú Quốc & Show Kiss Of The Sea 3N2Đ', 3, 2, 'resort', 4950000],
  ['phu-quoc', 'Phú Quốc Câu Mực Đêm – Lặn Ngắm San Hô Hòn Gầm Ghì 2N1Đ', 2, 1, 'adventure', 2590000],

  ['da-lat', 'Đà Lạt Săn Mây Cầu Đất – Cà Phê Rừng Thông – BBQ Đêm 3N2Đ', 3, 2, 'nature', 2990000],
  ['da-lat', 'Đà Lạt Chinh Phục Đỉnh Langbiang – Thác Pongour – Zoodoo 3N2Đ', 3, 2, 'adventure', 3250000],
  ['da-lat', 'Đà Lạt Nghỉ Dưỡng Hồ Tuyền Lâm & Hoa Theo Mùa 4N3Đ', 4, 3, 'resort', 4190000],
  ['da-lat', 'Food Tour Đà Lạt & Check-in Kiến Trúc Cổ Pháp 2N1Đ', 2, 1, 'culture', 2150000],
  ['da-lat', 'Đà Lạt Cắm Trại Glamping Đồi Đa Phú & Chèo SUP Bình Minh 2N1Đ', 2, 1, 'adventure', 2450000],

  ['nha-trang', 'Nha Trang Đảo Hòn Mun – Bãi Tranh – Làng Chài 3N2Đ', 3, 2, 'beach', 3390000],
  ['nha-trang', 'Nha Trang VinWonders Hòn Tre – Tắm Bùn I-Resort 4N3Đ', 4, 3, 'resort', 4790000],
  ['nha-trang', 'Nha Trang – Đảo Điệp Sơn – Vịnh Ninh Vân 3N2Đ', 3, 2, 'nature', 3650000],
  ['nha-trang', 'Nha Trang – Đà Lạt Liên Tuyến Biển & Hoa 4N3Đ', 4, 3, 'nature', 4990000],

  ['ha-long', 'Du Thuyền 5 Sao Vịnh Hạ Long – Hang Sửng Sốt – Đảo Ti Tốp 2N1Đ', 2, 1, 'resort', 3990000],
  ['ha-long', 'Hạ Long – Vịnh Lan Hạ Chèo Kayak & Tắm Biển 3N2Đ', 3, 2, 'beach', 4650000],
  ['ha-long', 'Hạ Long – Sun World – Bảo Tàng Quảng Ninh – Chợ Hải Sản 2N1Đ', 2, 1, 'culture', 2490000],
  ['ha-long', 'Hạ Long – Yên Tử Hành Hương & Khám Phá Vịnh Di Sản 3N2Đ', 3, 2, 'culture', 3590000],

  ['hoi-an', 'Hội An Phố Cổ Đèn Lồng – Rừng Dừa Bảy Mẫu – Làng Gốm Thanh Hà 2N1Đ', 2, 1, 'culture', 2290000],
  ['hoi-an', 'Hội An – Thánh Địa Mỹ Sơn – Biển An Bàng 3N2Đ', 3, 2, 'culture', 3350000],
  ['hoi-an', 'Hội An Đạp Xe Làng Rau Trà Quế & Lớp Học Nấu Ăn Bản Địa 2N1Đ', 2, 1, 'nature', 2190000],
  ['hoi-an', 'Nghỉ Dưỡng Ven Sông Hoài & Show Ký Ức Hội An 3N2Đ', 3, 2, 'resort', 3890000],

  ['sa-pa', 'Sa Pa Chinh Phục Nóc Nhà Đông Dương Fansipan – Bản Cát Cát 3N2Đ', 3, 2, 'nature', 3490000],
  ['sa-pa', 'Sa Pa Săn Mây Đèo Ô Quy Hồ – Thung Lũng Mường Hoa – Tả Van 3N2Đ', 3, 2, 'adventure', 3290000],
  ['sa-pa', 'Sa Pa Trekking Bản Lao Chải – Tả Van & Tắm Lá Thuốc Dao Đỏ 2N1Đ', 2, 1, 'adventure', 2590000],
  ['sa-pa', 'Sa Pa Nghỉ Dưỡng 5 Sao Mùa Lúa Chín Hoàng Liên Sơn 4N3Đ', 4, 3, 'resort', 5250000],

  ['ha-noi', 'Hà Nội 36 Phố Phường – Hoàng Thành Thăng Long – Food Tour Đêm 2N1Đ', 2, 1, 'culture', 2390000],
  ['ha-noi', 'Hà Nội – Làng Gốm Bát Tràng – Làng Cổ Đường Lâm 3N2Đ', 3, 2, 'culture', 3150000],
  ['ha-noi', 'Hà Nội – Ninh Bình Tràng An – Hang Múa 3N2Đ', 3, 2, 'nature', 3690000],
  ['ha-noi', 'Hà Nội Mùa Thu Hồ Tây – Tour Đêm Hỏa Lò & Văn Miếu 2N1Đ', 2, 1, 'culture', 2490000],

  ['ho-chi-minh', 'Sài Gòn Di Sản Quận 1 – Du Thuyền Ăn Tối Sông Sài Gòn 2N1Đ', 2, 1, 'culture', 2450000],
  ['ho-chi-minh', 'TP.HCM – Địa Đạo Củ Chi – Rừng Ngập Mặn Cần Giờ 3N2Đ', 3, 2, 'nature', 3290000],
  ['ho-chi-minh', 'Sài Gòn – Miền Tây Mỹ Tho – Bến Tre – Chợ Nổi Cái Răng 3N2Đ', 3, 2, 'culture', 3590000],
  ['ho-chi-minh', 'Food Tour Đêm Sài Gòn & Bảo Tàng Nghệ Thuật 2N1Đ', 2, 1, 'culture', 2190000],

  ['hue', 'Huế Kinh Thành Đại Nội – 3 Lăng Vua Nguyễn – Nhã Nhạc Sông Hương 3N2Đ', 3, 2, 'culture', 3190000],
  ['hue', 'Huế – Phá Tam Giang – Rừng Ngập Mặn Rú Chá – Đầm Lập An 3N2Đ', 3, 2, 'nature', 3390000],
  ['hue', 'Huế – Làng Hương Thủy Xuân – Chùa Thiên Mụ – Ẩm Thực Cố Đô 2N1Đ', 2, 1, 'culture', 2190000],
  ['hue', 'Huế – Vườn Quốc Gia Bạch Mã & Biển Lăng Cô 3N2Đ', 3, 2, 'adventure', 3490000],

  ['quy-nhon', 'Quy Nhơn Kỳ Co – Eo Gió – Hòn Khô Lặn San Hô 3N2Đ', 3, 2, 'beach', 3450000],
  ['quy-nhon', 'Quy Nhơn – Cù Lao Xanh – Đồi Cát Phương Mai 3N2Đ', 3, 2, 'adventure', 3690000],
  ['quy-nhon', 'Quy Nhơn – Phú Yên Gành Đá Đĩa – Bãi Xép Hoa Vàng Cỏ Xanh 4N3Đ', 4, 3, 'nature', 4490000],
  ['quy-nhon', 'Quy Nhơn Nghỉ Dưỡng Bãi Dài & Khám Phá Tháp Chăm Cổ 3N2Đ', 3, 2, 'resort', 4150000],

  ['vung-tau', 'Vũng Tàu Mũi Nghinh Phong – Hải Đăng – Bạch Dinh – Hải Sản 2N1Đ', 2, 1, 'beach', 1890000],
  ['vung-tau', 'Vũng Tàu – Hồ Tràm Suối Khoáng Nóng Bình Châu Nghỉ Dưỡng 2N1Đ', 2, 1, 'resort', 2690000],
  ['vung-tau', 'Vũng Tàu – Đảo Long Sơn – Bãi Sau & Food Tour Bánh Khọt 2N1Đ', 2, 1, 'beach', 1790000],
];

// 50 unique Cẩm nang / Travel Guide Blogs (blog_posts)
const EXTRA_50_BLOGS: Array<[string, string, string, string, string[]]> = [
  ['da-nang', 'Cẩm nang Đà Nẵng 4N3Đ từ A-Z: Lịch trình ăn chơi, chi phí và mẹo đặt phòng biển Mỹ Khê', '4 ngày 3 đêm', '4.200.000đ - 6.000.000đ', ['Đà Nẵng', 'Cẩm nang', 'Mỹ Khê']],
  ['da-nang', 'Top 15 quán ăn địa phương ngon quên lối về ở Đà Nẵng dân bản địa hay ghé', '3 ngày 2 đêm', '1.800.000đ - 2.800.000đ', ['Đà Nẵng', 'Ẩm thực', 'Food Tour']],
  ['da-nang', 'Kinh nghiệm đi Bà Nà Hills trong ngày: Giờ đi cáp treo tránh đông & góc chụp ảnh đẹp', '1 ngày', '1.200.000đ - 1.600.000đ', ['Đà Nẵng', 'Bà Nà Hills', 'Kinh nghiệm']],
  ['da-nang', 'Hướng dẫn phượt Bán đảo Sơn Trà – Đỉnh Bàn Cờ – Chùa Linh Ứng an toàn bằng xe máy', '2 ngày 1 đêm', '1.500.000đ - 2.400.000đ', ['Đà Nẵng', 'Sơn Trà', 'Phượt']],
  ['da-nang', 'Nên ở khu sông Hàn hay biển Mỹ Khê khi du lịch Đà Nẵng? So sánh chi tiết ưu nhược điểm', '3 ngày 2 đêm', '3.000.000đ - 4.800.000đ', ['Đà Nẵng', 'Khách sạn', 'Lưu trú']],

  ['phu-quoc', 'Kinh nghiệm du lịch Phú Quốc mùa khô 2026: Chọn Nam đảo hay Bắc đảo để nghỉ dưỡng?', '4 ngày 3 đêm', '5.500.000đ - 8.200.000đ', ['Phú Quốc', 'Cẩm nang', 'Biển đảo']],
  ['phu-quoc', 'Review chi tiết tour cano 4 đảo Phú Quốc & cáp treo Hòn Thơm đáng tiền không?', '3 ngày 2 đêm', '3.800.000đ - 5.200.000đ', ['Phú Quốc', 'Hòn Thơm', 'Review']],
  ['phu-quoc', 'Ăn gì ở Phú Quốc cho chuẩn vị? Từ bún quậy Kiến Xây đến chợ đêm Dương Đông', '3 ngày 2 đêm', '2.200.000đ - 3.500.000đ', ['Phú Quốc', 'Hải sản', 'Ẩm thực']],
  ['phu-quoc', 'Lịch trình săn hoàng hôn Phú Quốc đẹp nghẹt thở tại Sunset Town & Bãi Trường', '3 ngày 2 đêm', '4.000.000đ - 6.000.000đ', ['Phú Quốc', 'Hoàng hôn', 'Check-in']],
  ['phu-quoc', 'Du lịch Phú Quốc cùng gia đình có trẻ nhỏ: Chọn resort, lịch trình nhẹ nhàng & lưu ý', '4 ngày 3 đêm', '7.000.000đ - 10.500.000đ', ['Phú Quốc', 'Gia đình', 'Resort']],

  ['da-lat', 'Cẩm nang săn mây Đà Lạt 2026: 7 tọa độ biển mây đẹp nhất và khung giờ vàng nên đi', '3 ngày 2 đêm', '2.600.000đ - 3.900.000đ', ['Đà Lạt', 'Săn mây', 'Kinh nghiệm']],
  ['da-lat', 'Bản đồ cà phê view rừng thông Đà Lạt cực chill cho người thích không gian yên tĩnh', '2 ngày 1 đêm', '1.800.000đ - 2.900.000đ', ['Đà Lạt', 'Cà phê', 'Chill']],
  ['da-lat', 'Du lịch Đà Lạt mùa hoa nào đẹp nhất? Lịch nở hoa mai anh đào, phượng tím, dã quỳ', '3 ngày 2 đêm', '2.800.000đ - 4.200.000đ', ['Đà Lạt', 'Mùa hoa', 'Cẩm nang']],
  ['da-lat', 'Tổng hợp 12 món nóng nhất định phải ăn khi dạo đêm Đà Lạt se lạnh 15 độ', '3 ngày 2 đêm', '1.900.000đ - 3.000.000đ', ['Đà Lạt', 'Ẩm thực', 'Chợ đêm']],
  ['da-lat', 'Kinh nghiệm chọn villa & homestay Đà Lạt khu Hồ Tuyền Lâm tránh xa ồn ào trung tâm', '3 ngày 2 đêm', '3.500.000đ - 5.500.000đ', ['Đà Lạt', 'Homestay', 'Nghỉ dưỡng']],

  ['nha-trang', 'Cẩm nang du lịch Nha Trang 3N2Đ tiết kiệm dưới 4 triệu vẫn đi đủ đảo đẹp và ăn hải sản', '3 ngày 2 đêm', '3.200.000đ - 4.000.000đ', ['Nha Trang', 'Tiết kiệm', 'Biển đảo']],
  ['nha-trang', 'So sánh các hòn đảo đẹp nhất Nha Trang: Hòn Mun, Hòn Tằm, Điệp Sơn hay Bình Ba?', '3 ngày 2 đêm', '3.500.000đ - 5.000.000đ', ['Nha Trang', 'Đảo đẹp', 'So sánh']],
  ['nha-trang', 'Kinh nghiệm vui chơi VinWonders Nha Trang trọn vẹn 1 ngày không bỏ lỡ Tata Show', '2 ngày 1 đêm', '2.400.000đ - 3.600.000đ', ['Nha Trang', 'VinWonders', 'Gia đình']],
  ['nha-trang', 'Top quán nem nướng, bún cá sứa và hải sản tươi sống giá bình dân tại Nha Trang', '3 ngày 2 đêm', '1.700.000đ - 2.800.000đ', ['Nha Trang', 'Ẩm thực', 'Quán ngon']],

  ['ha-long', 'Kinh nghiệm chọn du thuyền ngủ đêm Vịnh Hạ Long: Lịch trình 2N1Đ, ăn uống & giá vé', '2 ngày 1 đêm', '3.500.000đ - 5.800.000đ', ['Hạ Long', 'Du thuyền', 'Cẩm nang']],
  ['ha-long', 'Du lịch Hạ Long tự túc 2N1Đ từ Hà Nội: Đi xe gì, ở Bãi Cháy hay Hòn Gai tiện hơn?', '2 ngày 1 đêm', '2.200.000đ - 3.400.000đ', ['Hạ Long', 'Tự túc', 'Kinh nghiệm']],
  ['ha-long', 'Cẩm nang ăn hải sản Hạ Long không bị chặt chém & mua đặc sản chả mực chuẩn vị', '2 ngày 1 đêm', '1.800.000đ - 3.000.000đ', ['Hạ Long', 'Hải sản', 'Đặc sản']],
  ['ha-long', 'Review các tuyến tham quan Vịnh Hạ Long trong ngày: Tuyến 1 hay Tuyến 2 đẹp hơn?', '1 ngày', '1.100.000đ - 1.600.000đ', ['Hạ Long', 'Thăm vịnh', 'Review']],

  ['hoi-an', 'Cẩm nang Hội An 2N1Đ: Đi giờ nào để phố cổ vắng người và chụp ảnh đèn lồng đẹp nhất?', '2 ngày 1 đêm', '2.000.000đ - 3.200.000đ', ['Hội An', 'Phố cổ', 'Nhiếp ảnh']],
  ['hoi-an', 'Bản đồ ẩm thực phố cổ Hội An: Cao lầu, cơm gà, bánh mì, chè bắp & quán cà phê sân thượng', '2 ngày 1 đêm', '1.400.000đ - 2.200.000đ', ['Hội An', 'Ẩm thực', 'Food Tour']],
  ['hoi-an', 'Trải nghiệm xanh ở Hội An: Rừng dừa Bảy Mẫu, làng rau Trà Quế và làng gốm Thanh Hà', '3 ngày 2 đêm', '2.800.000đ - 4.000.000đ', ['Hội An', 'Du lịch xanh', 'Làng nghề']],
  ['hoi-an', 'Kinh nghiệm nghỉ dưỡng biển An Bàng – Cửa Đại kết hợp dạo phố cổ Hội An buổi tối', '3 ngày 2 đêm', '3.400.000đ - 5.200.000đ', ['Hội An', 'An Bàng', 'Nghỉ dưỡng']],

  ['sa-pa', 'Cẩm nang du lịch Sa Pa 4 mùa: Nên đi mùa lúa chín, mùa mây hay mùa hoa mận?', '3 ngày 2 đêm', '3.000.000đ - 4.600.000đ', ['Sa Pa', 'Cẩm nang', 'Tây Bắc']],
  ['sa-pa', 'Hướng dẫn chinh phục đỉnh Fansipan tự túc bằng cáp treo & tàu hỏa leo núi Mường Hoa', '2 ngày 1 đêm', '2.400.000đ - 3.500.000đ', ['Sa Pa', 'Fansipan', 'Kinh nghiệm']],
  ['sa-pa', 'Review homestay view thung lũng Mường Hoa & Tả Van đẹp như tranh tại Sa Pa', '3 ngày 2 đêm', '2.900.000đ - 4.500.000đ', ['Sa Pa', 'Homestay', 'Mường Hoa']],
  ['sa-pa', 'Ăn gì ở Sa Pa trời lạnh? Gợi ý lẩu cá hồi, thắng cố, đồ nướng & quán cà phê săn mây', '3 ngày 2 đêm', '2.000.000đ - 3.100.000đ', ['Sa Pa', 'Ẩm thực', 'Đặc sản']],

  ['ha-noi', 'Cẩm nang khám phá Hà Nội 3N2Đ: Lịch trình phố cổ, hồ Tây và các bảo tàng không thể bỏ qua', '3 ngày 2 đêm', '2.800.000đ - 4.500.000đ', ['Hà Nội', 'Cẩm nang', 'Di sản']],
  ['ha-noi', 'Food Tour Hà Nội 24 giờ: Từ phở sáng Bát Đàn đến cà phê trứng và bún chả phố cổ', '2 ngày 1 đêm', '1.500.000đ - 2.300.000đ', ['Hà Nội', 'Food Tour', 'Ẩm thực']],
  ['ha-noi', 'Kinh nghiệm đi tour đêm Hà Nội: Hoàng Thành Thăng Long, Hỏa Lò và Văn Miếu cực cuốn', '2 ngày 1 đêm', '1.800.000đ - 2.900.000đ', ['Hà Nội', 'Tour đêm', 'Lịch sử']],
  ['ha-noi', 'Du lịch Hà Nội mùa thu tháng 10–11: Cung đường hoa sữa, cốm làng Vòng & góc chụp đẹp', '3 ngày 2 đêm', '3.000.000đ - 4.400.000đ', ['Hà Nội', 'Mùa thu', 'Check-in']],

  ['ho-chi-minh', 'Cẩm nang Sài Gòn 3N2Đ cho người lần đầu đến: Đi đâu, ăn gì và mẹo di chuyển tiết kiệm', '3 ngày 2 đêm', '2.600.000đ - 4.200.000đ', ['TP. Hồ Chí Minh', 'Cẩm nang', 'Thành phố']],
  ['ho-chi-minh', 'Khám phá Sài Gòn về đêm: Du thuyền sông Sài Gòn, phố đi bộ Nguyễn Huệ & thiên đường ăn đêm', '2 ngày 1 đêm', '1.900.000đ - 3.300.000đ', ['TP. Hồ Chí Minh', 'Ẩm thực đêm', 'Trải nghiệm']],
  ['ho-chi-minh', 'Lịch trình đi Địa đạo Củ Chi & Cần Giờ cuối tuần từ trung tâm TP.HCM', '2 ngày 1 đêm', '1.600.000đ - 2.600.000đ', ['TP. Hồ Chí Minh', 'Củ Chi', 'Cuối tuần']],
  ['ho-chi-minh', 'Top quán cà phê rooftop và bảo tàng nghệ thuật sống ảo cực chất giữa lòng Quận 1', '2 ngày 1 đêm', '1.500.000đ - 2.500.000đ', ['TP. Hồ Chí Minh', 'Cà phê', 'Nghệ thuật']],

  ['hue', 'Cẩm nang du lịch Huế 3N2Đ: Lịch trình Đại Nội, các lăng tẩm và đồi Vọng Cảnh hợp lý nhất', '3 ngày 2 đêm', '2.500.000đ - 3.900.000đ', ['Huế', 'Cẩm nang', 'Di sản']],
  ['hue', 'Ẩm thực cố đô Huế dưới 500k/ngày: Bún bò, cơm hến, bánh lọc và chè hẻm chuẩn gốc', '2 ngày 1 đêm', '1.200.000đ - 2.000.000đ', ['Huế', 'Ẩm thực', 'Tiết kiệm']],
  ['hue', 'Kinh nghiệm thuê áo dài chụp ảnh Đại Nội, Cung An Định và Làng hương Thủy Xuân', '2 ngày 1 đêm', '1.600.000đ - 2.600.000đ', ['Huế', 'Áo dài', 'Check-in']],
  ['hue', 'Hành trình khám phá Phá Tam Giang – Rú Chá – Đầm Lập An bình yên ít người biết ở Huế', '3 ngày 2 đêm', '2.800.000đ - 4.100.000đ', ['Huế', 'Tam Giang', 'Thiên nhiên']],

  ['quy-nhon', 'Cẩm nang Quy Nhơn 3N2Đ tự túc: Kỳ Co – Eo Gió – Hòn Khô đi sao cho đẹp và tiết kiệm?', '3 ngày 2 đêm', '3.000.000đ - 4.500.000đ', ['Quy Nhơn', 'Cẩm nang', 'Kỳ Co']],
  ['quy-nhon', 'Kinh nghiệm kết hợp Quy Nhơn – Phú Yên 4N3Đ: Cung đường ven biển đẹp nhất miền Trung', '4 ngày 3 đêm', '4.200.000đ - 6.000.000đ', ['Quy Nhơn', 'Phú Yên', 'Liên tuyến']],
  ['quy-nhon', 'Ăn sập Quy Nhơn với bản đồ bánh xèo tôm nhảy, bún chả cá và hải sản Nhơn Lý', '3 ngày 2 đêm', '1.800.000đ - 2.900.000đ', ['Quy Nhơn', 'Ẩm thực', 'Hải sản']],
  ['quy-nhon', 'Review Cù Lao Xanh Quy Nhơn 2N1Đ: Hòn đảo xanh mướt đáng đi nhất mùa hè', '2 ngày 1 đêm', '2.200.000đ - 3.300.000đ', ['Quy Nhơn', 'Cù Lao Xanh', 'Biển đảo']],

  ['vung-tau', 'Cẩm nang Vũng Tàu 2N1Đ cuối tuần: Lịch trình tránh kẹt xe, quán ngon & biển sạch', '2 ngày 1 đêm', '1.400.000đ - 2.400.000đ', ['Vũng Tàu', 'Cuối tuần', 'Cẩm nang']],
  ['vung-tau', 'Review các quán bánh khọt, lẩu cá đuối và cà phê ngắm hoàng hôn Bãi Trước Vũng Tàu', '2 ngày 1 đêm', '1.200.000đ - 2.000.000đ', ['Vũng Tàu', 'Ẩm thực', 'Hoàng hôn']],
  ['vung-tau', 'Nghỉ dưỡng cuối tuần Vũng Tàu – Hồ Tràm: Gợi ý resort sát biển & suối khoáng Bình Châu', '2 ngày 1 đêm', '2.800.000đ - 4.800.000đ', ['Vũng Tàu', 'Hồ Tràm', 'Resort']],
];

// Comment pools (rich, varied, realistic Vietnamese traveler comments)
const HOTEL_REVIEW_OPENERS = [
  'Phòng ốc rất sạch sẽ, thơm tho và rộng rãi hơn ảnh trên web.',
  'Vị trí cực kỳ thuận tiện, đi bộ vài phút là tới trung tâm ăn uống.',
  'Nhân viên lễ tân nhiệt tình, hỗ trợ check-in sớm rất chu đáo.',
  'Buffet sáng đa dạng món Việt lẫn món Âu, đồ ăn nóng hổi và tươi.',
  'Ban công thoáng gió, buổi sáng mở cửa ngắm cảnh cực kỳ thư giãn.',
  'Hồ bơi nước sạch, khu vực ghế nằm rộng rãi phù hợp đi gia đình.',
  'Giường êm, cách âm ổn nên cả nhà ngủ rất ngon sau ngày dài đi chơi.',
  'Giá phòng hợp lý so với chất lượng dịch vụ và tiện nghi đi kèm.',
  'Không gian sảnh thiết kế sang trọng, nhiều góc chụp hình rất đẹp.',
  'Mình đi công tác kết hợp nghỉ dưỡng, Wi-Fi mạnh và bàn làm việc thoải mái.',
];
const HOTEL_REVIEW_CLOSERS = [
  'Chắc chắn sẽ quay lại trong chuyến đi tới.',
  'Rất đáng tiền cho kỳ nghỉ cùng gia đình và bạn bè.',
  'Điểm cộng lớn là nhân viên dọn phòng mỗi ngày rất kỹ lưỡng.',
  'Một trải nghiệm lưu trú vượt mong đợi tại khu vực này.',
  'Chỉ hơi đông khách vào cuối tuần lúc ăn sáng nhưng vẫn lên món nhanh.',
  'Hài lòng từ lúc nhận phòng tới khi trả phòng, mọi thứ đều chỉn chu.',
  'Đặt qua HuGo Travel nhanh gọn, nhận phòng đúng hạng phòng đã chọn.',
  'Recommend mạnh cho ai thích không gian sạch đẹp và yên tĩnh.',
  'Có hỗ trợ đặt xe ra sân bay và tư vấn điểm ăn uống rất có tâm.',
  'Gia đình có trẻ nhỏ ở đây cực kỳ tiện lợi và an toàn.',
];

const PLACE_REVIEW_OPENERS = [
  'Khung cảnh bên ngoài đẹp hơn trên hình rất nhiều, không khí trong lành.',
  'Đi vào buổi sáng sớm nắng nhẹ nên chụp ảnh góc nào cũng ưng ý.',
  'Địa điểm được giữ gìn sạch sẽ, đường đi thuận tiện cho cả người lớn tuổi.',
  'Lần thứ hai quay lại nhưng vẫn thấy ấn tượng với vẻ đẹp nơi đây.',
  'Trải nghiệm rất đáng nhớ, phù hợp đi cùng nhóm bạn lẫn gia đình.',
  'Không gian thoáng đãng, có nhiều góc check-in mang đậm nét bản địa.',
  'Dịch vụ xung quanh chu đáo, giá vé và đồ uống khá phải chăng.',
  'Nên dành ít nhất nửa buổi ở đây để thong thả khám phá hết mọi ngóc ngách.',
  'Cảnh hoàng hôn ở đây đẹp mê hồn, nhất định phải canh giờ ghé nhé mọi người.',
  'Bãi đậu xe rộng, bảng chỉ dẫn rõ ràng nên tự túc đi rất dễ dàng.',
];
const PLACE_REVIEW_CLOSERS = [
  'Ai tới thành phố này cũng nên ghé ít nhất một lần.',
  'Nhớ mang theo nước uống, mũ nón và sạc dự phòng vì chụp ảnh rất tốn pin.',
  'Đi ngày thường đỡ đông hơn cuối tuần nhiều.',
  'Rất xứng đáng nằm trong top điểm đến phải ghé của chuyến đi.',
  'Mình xem gợi ý trên HuGo Travel rồi ghé thử, quả thật không thất vọng.',
  'Người dân địa phương thân thiện và hỗ trợ chỉ đường nhiệt tình.',
  'Buổi chiều mát mẻ ngồi ngắm cảnh cực kỳ thư thái.',
  'Gia đình mình ai cũng khen đẹp và thoải mái.',
  'Sẽ giới thiệu cho bạn bè sắp tới đi du lịch khu vực này.',
  'Trải nghiệm 10 điểm về cảnh quan lẫn không khí.',
];

const TOUR_REVIEW_OPENERS = [
  'Lịch trình tour sắp xếp khoa học, đi đủ các điểm nổi bật mà không bị chạy sô.',
  'Hướng dẫn viên siêu nhiệt tình, am hiểu lịch sử và chụp ảnh cho đoàn cực có tâm.',
  'Xe đưa đón đời mới, điều hòa mát lạnh, tài xế chạy rất êm và đúng giờ.',
  'Bữa trưa trong tour ngon miệng, toàn đặc sản địa phương chứ không bị sơ sài.',
  'Giá tour trọn gói minh bạch, không phát sinh chi phí lặt vặt khó chịu.',
  'Nhóm mình có cả người lớn tuổi và trẻ em nhưng ai cũng theo kịp lịch trình thoải mái.',
  'Điểm cộng lớn là khâu đón trả tận khách sạn rất chuyên nghiệp.',
  'Cảnh quan trong hành trình quá xuất sắc, được trải nghiệm đúng chất địa phương.',
  'Trải nghiệm lặn ngắm cảnh và tham quan đúng như mô tả, thậm chí còn vui hơn kỳ vọng.',
  'Đặt tour trên HuGo Travel xác nhận nhanh, nhân viên gọi nhắc lịch trước ngày đi rất kỹ.',
];
const TOUR_REVIEW_CLOSERS = [
  'Cả đoàn 6 người đều hài lòng 100%, nhất định sẽ ủng hộ các tour khác.',
  'Rất đáng đồng tiền bát gạo, tiết kiệm hẳn công sức tự tìm đường.',
  'Cảm ơn đội ngũ hướng dẫn viên đã tạo nên một chuyến đi thật nhiều kỷ niệm.',
  'Sẽ còn quay lại đặt tiếp cho chuyến du lịch công ty sắp tới.',
  'Đi tour ghép nhưng mọi người rất vui vẻ và thân thiện.',
  'Nếu có thêm thời gian nghỉ trưa lâu hơn 15 phút nữa thì hoàn hảo tuyệt đối.',
  'Một trong những tour chuyên nghiệp nhất mình từng tham gia.',
  'Khuyên mọi người nên đặt sớm trước cuối tuần để giữ chỗ đẹp.',
  'Lịch trình chi tiết rõ ràng, gia đình mình cực kỳ yên tâm.',
  'Cho 5 sao không cần suy nghĩ!',
];

const ARTICLE_COMMENT_OPENERS = [
  'Bài viết quá chi tiết và có tâm, mình lưu lại ngay cho chuyến đi cuối tháng này!',
  'Cảm ơn tác giả đã chia sẻ lịch trình rõ ràng kèm chi phí thực tế rất dễ tham khảo.',
  'Mình vừa đi theo đúng gợi ý trong bài tuần trước, mấy quán ăn bạn giới thiệu ngon thật sự.',
  'Ảnh đẹp quá trời ơi, đọc xong chỉ muốn xin nghỉ phép xách balo lên đi liền.',
  'Thông tin về khung giờ tránh đông cực kỳ hữu ích, tiết kiệm được bao nhiêu thời gian chờ đợi.',
  'Mình sắp đi cùng gia đình 4 người, đọc bài này xong đỡ bỡ ngỡ hẳn luôn.',
  'Quá chuẩn luôn bạn ơi, mình dân địa phương xác nhận mấy điểm này đều đáng đi hết.',
  'Chi phí dự kiến khá sát thực tế, thêm vài món đặc sản nữa là trọn vẹn chuyến đi.',
  'Bài chia sẻ mạch lạc, có hình ảnh minh họa thực tế nên rất dễ hình dung.',
  'Cảm ơn HuGo Travel và tác giả nhiều, mình đã thêm vài địa điểm trong bài vào lịch trình cá nhân!',
];
const ARTICLE_COMMENT_CLOSERS = [
  'Bạn cho mình hỏi thêm đi vào tháng sau thời tiết có nắng đẹp không ạ?',
  'Nhóm mình định thuê xe máy chạy theo cung đường này chắc chill lắm.',
  'Đã lưu vào mục yêu thích để cuối tuần rủ hội bạn thân chốt kèo.',
  'Hy vọng bạn sẽ viết thêm nhiều bài chia sẻ chất lượng như thế này nữa nhé!',
  'Mình đặc biệt mê mấy góc chụp bình minh và quán ăn địa phương trong bài.',
  'Đi đúng lịch trình này vừa khỏe vừa không bỏ lỡ điểm đẹp nào.',
  'Cảm ơn review chân thực, không bị PR lố như nhiều chỗ khác.',
  'Chúc bạn có thêm nhiều chuyến đi thú vị khắp Việt Nam!',
  'Mình cũng từng ghé địa điểm này năm ngoái mà giờ xem lại vẫn thấy nhớ.',
  'Quá hữu ích cho người đi tự túc lần đầu như mình!',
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

  // 1. Add missing performance indexes
  console.log('1/7 Creating missing performance indexes...');
  const indexSqls = [
    `CREATE INDEX IF NOT EXISTS idx_community_posts_created ON community_posts(created_at DESC)`,
    `CREATE INDEX IF NOT EXISTS idx_community_posts_dest ON community_posts(destination_name)`,
    `CREATE INDEX IF NOT EXISTS idx_community_posts_type ON community_posts(post_type)`,
    `CREATE INDEX IF NOT EXISTS idx_community_post_comments_post ON community_post_comments(post_id, created_at DESC)`,
    `CREATE INDEX IF NOT EXISTS idx_partner_review_replies_review ON partner_review_replies(review_id)`,
    `CREATE INDEX IF NOT EXISTS idx_partner_applications_user ON partner_applications(user_id)`,
    `CREATE INDEX IF NOT EXISTS idx_review_reports_review ON review_reports(review_id)`,
    `CREATE INDEX IF NOT EXISTS idx_audit_logs_actor ON audit_logs(actor_user_id)`,
  ];
  for (const q of indexSqls) {
    await client.query(q);
  }

  // Preload shared webp assets for hotel_media
  const allAssetNames = [...new Set([...ALL_DEST_PHOTOS, ...INTERIORS])];
  const assetMeta = new Map<string, { storageKey: string; sizeBytes: number; checksum: string }>();
  for (const file of allAssetNames) {
    const bytes = await fs.readFile(path.join(PUBLIC_IMAGES_DIR, file));
    const checksum = crypto.createHash('sha256').update(bytes).digest('hex');
    const fileUuid = detUuid(`shared-webp-v2:${file}`);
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

  const userRes = await client.query<{ id: string; email: string }>(`SELECT id, email FROM users WHERE email IN ('customer.a@hugotravel.vn','customer.b@hugotravel.vn','admin@hugotravel.vn')`);
  const customerId = userRes.rows.find((u) => u.email === 'customer.a@hugotravel.vn')?.id || userRes.rows[0]?.id || null;
  const adminId = userRes.rows.find((u) => u.email === 'admin@hugotravel.vn')?.id || customerId;

  const destMap = new Map(DESTINATIONS.map((d) => [d.key, d]));

  // 60-day calendar window from 2026-12-16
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
  const stdServices = JSON.stringify(['Lễ tân 24/7', 'Dọn phòng mỗi ngày', 'Wi-Fi tốc độ cao', 'Hỗ trợ đặt tour & đưa đón sân bay']);
  const stdSnapshot = JSON.stringify({ profile: { checkInTime: '14:00:00', checkOutTime: '12:00:00' } });

  async function ensureHotelDomainData(
    placeId: string,
    slug: string,
    name: string,
    accType: string,
    stars: number,
    price: number,
    dest: DestSpec,
    houseNum: string,
    street: string,
    ward: string,
    lat: number,
    lng: number,
    idx: number
  ) {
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

    // 10 approved hotel-level photos
    const galleryFiles = [dest.heroFile, ...INTERIORS.slice(idx % 3, (idx % 3) + 9)];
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
        [detUuid(`hm10:${slug}:${pos}`), placeId, meta.storageKey, meta.sizeBytes, meta.checksum, pos, `${name} – ${captions[pos]}`]
      );
    }

    const img1 = INTERIORS[(idx * 2) % INTERIORS.length];
    const img2 = INTERIORS[(idx * 2 + 1) % INTERIORS.length];
    const img3 = INTERIORS[(idx * 2 + 3) % INTERIORS.length];
    const roomSpecs = [
      { key: 'deluxe', rName: 'Phòng Deluxe Tiêu Chuẩn', area: 35, beds: [{ type: 'QUEEN', quantity: 1 }], br: 1, ba: 1, maxO: 3, maxA: 2, maxC: 1, view: dest.key === 'da-lat' || dest.key === 'sa-pa' ? 'MOUNTAIN' : 'CITY', base: price, f1: img1, f2: img2 },
      { key: 'suite', rName: 'Phòng Suite Gia Đình Cao Cấp', area: 56, beds: [{ type: 'KING', quantity: 1 }, { type: 'SINGLE', quantity: 2 }], br: 2, ba: 2, maxO: 5, maxA: 4, maxC: 2, view: dest.key === 'da-lat' || dest.key === 'sa-pa' ? 'GARDEN' : 'SEA', base: Math.round((price * 1.4) / 10000) * 10000, f1: img2, f2: img3 },
    ];

    for (const rs of roomSpecs) {
      const roomId = detUuid(`room:${slug}:${rs.key}`);
      await client.query(
        `INSERT INTO hotel_room_types(
           id, place_id, name, description, area_m2, bedrooms, bathrooms, beds, extra_bed_available,
           max_occupancy, max_adults, max_children, view, balcony, has_window, kitchen, private_bathroom,
           amenities, status
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,true,$9,$10,$11,$12,true,true,$13,true,$14::text[],'ACTIVE')
         ON CONFLICT (id) DO NOTHING`,
        [
          roomId, placeId, rs.rName, `${rs.rName} rộng ${rs.area}m², đầy đủ tiện nghi cao cấp, ánh sáng tự nhiên thoáng đãng.`,
          rs.area, rs.br, rs.ba, JSON.stringify(rs.beds), rs.maxO, rs.maxA, rs.maxC, rs.view, accType === 'apartment',
          ['WIFI', 'TV', 'AIR_CONDITIONING', 'REFRIGERATOR', 'SHOWER', 'HAIR_DRYER', 'BALCONY', 'SAFE', 'TOWELS'],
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
          [detUuid(`rm:${slug}:${rs.key}:${rmIdx}`), placeId, roomId, meta.storageKey, meta.sizeBytes, meta.checksum, rmIdx, `${name} – ${rs.rName}`]
        );
      }

      const plans = [
        { key: 'std', pName: 'Giá tiêu chuẩn (Không gồm bữa sáng)', amount: rs.base, meal: 'ROOM_ONLY', cancel: { kind: 'NON_REFUNDABLE', cutoffHours: null, terms: 'Không hoàn hủy sau khi xác nhận.' } },
        { key: 'flex', pName: 'Gói linh hoạt (Bao gồm bữa sáng & Miễn phí hủy)', amount: rs.base + 220000, meal: 'BREAKFAST_INCLUDED', cancel: { kind: 'FREE_UNTIL_CUTOFF', cutoffHours: 24, terms: 'Miễn phí hủy phòng trước 24 giờ nhận phòng.' } },
      ];
      for (const pl of plans) {
        const rateId = detUuid(`rate:${slug}:${rs.key}:${pl.key}`);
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
         SELECT $1,$2,d::date,10,0,false FROM unnest($3::text[]) AS d
         ON CONFLICT (room_type_id, stay_date) DO NOTHING`,
        [roomId, placeId, dates60]
      );
    }
  }

  // Bulk insert 50 reviews helper (single multi-row INSERT per target = blazing fast!)
  async function bulkSeed50Reviews(targetType: 'hotel' | 'place' | 'tour', targetId: string, itemLabel: string, baseSeed: number) {
    const openers = targetType === 'hotel' ? HOTEL_REVIEW_OPENERS : targetType === 'tour' ? TOUR_REVIEW_OPENERS : PLACE_REVIEW_OPENERS;
    const closers = targetType === 'hotel' ? HOTEL_REVIEW_CLOSERS : targetType === 'tour' ? TOUR_REVIEW_CLOSERS : PLACE_REVIEW_CLOSERS;
    const values: string[] = [];
    const params: any[] = [];
    let p = 1;
    for (let k = 0; k < 50; k++) {
      const seed = baseSeed * 97 + k * 13;
      const rid = detUuid(`rev50:${targetType}:${targetId}:${k}`);
      const rName = reviewerName(seed);
      const rAvatar = reviewerAvatar(seed);
      const rating = k % 11 === 0 ? 4 : k % 23 === 0 ? 3 : 5;
      const rSvc = Math.min(5, Math.max(3, rating + (k % 2 === 0 ? 0 : (rating < 5 ? 1 : 0))));
      const rPrice = Math.min(5, Math.max(3, rating - (k % 7 === 0 && rating === 5 ? 1 : 0)));
      const rLoc = Math.min(5, Math.max(4, rating));
      const rExp = rating;
      const opener = openers[(seed + k) % openers.length];
      const closer = closers[(seed * 3 + k) % closers.length];
      const comment = `${opener} Trải nghiệm tại ${itemLabel} rất ấn tượng. ${closer}`;
      const daysAgo = 1 + ((seed + k * 5) % 120);
      const createdAt = new Date(Date.now() - daysAgo * 86400000 - (k * 3600000)).toISOString();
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

  // 2. Repair orphan HuGo Riverside Hotel
  console.log('2/7 Repairing orphan hotel HuGo Riverside Hotel...');
  const orphanId = 'b93afb87-2913-4061-b5a2-ce9863ef7cfd';
  const dnDest = destMap.get('da-nang')!;
  const orphanCheck = await client.query(`SELECT id FROM places WHERE id = $1`, [orphanId]);
  if (orphanCheck.rowCount) {
    await ensureHotelDomainData(
      orphanId, 'hugo-riverside-hotel-da-nang', 'HuGo Riverside Hotel', 'hotel', 4, 1550000,
      dnDest, '168', 'Bạch Đằng', 'Phường Hải Châu 1', 16.0678, 108.2245, 0
    );
    await bulkSeed50Reviews('hotel', orphanId, 'HuGo Riverside Hotel', 1);
  }

  // 3. Seed +50 Hotels + 50 reviews each
  console.log('3/7 Seeding 50 new Hotels + 2,500 hotel reviews...');
  let hotelsSeeded = 0;
  for (let i = 0; i < EXTRA_50_HOTELS.length; i++) {
    const [destKey, name, accType, stars, price] = EXTRA_50_HOTELS[i];
    const dest = destMap.get(destKey)!;
    const slug = `hugo-m50-hotel-${dest.key}-${slugify(name)}`;
    const placeId = detUuid(`m50-hotel:${slug}`);
    const houseNum = String(25 + i * 5);
    const street = dest.streets[i % dest.streets.length];
    const ward = dest.wards[i % dest.wards.length];
    const fullAddr = `${houseNum} ${street}, ${ward}, ${dest.district}, ${dest.city}`;
    const angle = (i * 0.85) % (Math.PI * 2);
    const radius = 0.006 + (i % 6) * 0.004;
    const lat = Number((dest.lat + Math.sin(angle) * radius).toFixed(6));
    const lng = Number((dest.lng + Math.cos(angle) * radius).toFixed(6));
    const galleryUrls = [dest.heroFile, ...INTERIORS.slice(i % 3, (i % 3) + 9)].map((f) => `/images/travel/${f}`);
    const heroPath = galleryUrls[0];
    const summary = `${accType === 'resort' ? 'Khu nghỉ dưỡng' : accType === 'villa' ? 'Biệt thự nghỉ dưỡng' : accType === 'homestay' ? 'Homestay' : accType === 'apartment' ? 'Căn hộ cao cấp' : 'Khách sạn'} ${stars} sao nổi tiếng tại ${dest.city}, vị trí đẹp thuận tiện tham quan & ẩm thực.`;
    const description = `${summary} Tọa lạc tại ${fullAddr}, ${name} nổi bật với không gian nghỉ dưỡng tinh tế, phòng ốc rộng thoáng, hồ bơi thư giãn, nhà hàng buffet sáng phong phú và đội ngũ lễ tân phục vụ 24/7. Phù hợp cho cặp đôi, gia đình và khách công tác tìm kiếm kỳ nghỉ trọn vẹn tại ${dest.city}.`;
    const amenities = stars >= 5 ? ['WIFI', 'PARKING', 'POOL', 'RESTAURANT', 'SPA'] : ['WIFI', 'PARKING', 'POOL'];
    const highlights = [`Tiêu chuẩn ${stars} sao tại ${dest.city}`, `Nằm trên trục đường ${street}`, 'Phòng nghỉ hiện đại, sạch đẹp', 'Hỗ trợ đặt phòng linh hoạt 24/7'];

    await client.query(
      `INSERT INTO places(
         id, business_id, name, slug, category, summary, description, city, province, address,
         latitude, longitude, price_from, rating, review_count, bayesian_rating,
         hero_image, gallery_images, highlights, amenities, is_featured, opening_hours, contact_info,
         status, catalog_metadata, approved_at
       ) VALUES (
         $1,$2,$3,$4,'hotel',$5,$6,$7,$8,$9,$10,$11,$12,4.8,50,4.70,
         $13,$14::jsonb,$15::jsonb,$16::jsonb,$17,'{"daily":"Nhận phòng 14:00 · Trả phòng 12:00"}'::jsonb,'{"phone":"1900 1234"}'::jsonb,
         'APPROVED',$18::jsonb,now()
       )
       ON CONFLICT (slug) DO NOTHING`,
      [
        placeId, hotelBiz, name, slug, summary, description, dest.city, dest.province, fullAddr,
        lat, lng, price, heroPath, JSON.stringify(galleryUrls), JSON.stringify(highlights),
        JSON.stringify(amenities), i < 6, JSON.stringify({ accommodationType: accType, source: 'PARTNER_VERIFIED' }),
      ]
    );
    await ensureHotelDomainData(placeId, slug, name, accType, stars, price, dest, houseNum, street, ward, lat, lng, i);
    await bulkSeed50Reviews('hotel', placeId, name, 100 + i);
    hotelsSeeded++;
  }

  // 4. Seed +50 Tourist Attractions + 50 reviews each
  console.log('4/7 Seeding 50 new Tourist Attractions + 2,500 attraction reviews...');
  let attractionsSeeded = 0;
  for (let i = 0; i < EXTRA_50_ATTRACTIONS.length; i++) {
    const [destKey, name, shortSummary] = EXTRA_50_ATTRACTIONS[i];
    const dest = destMap.get(destKey)!;
    const slug = `hugo-m50-place-${dest.key}-${slugify(name)}`;
    const placeId = detUuid(`m50-place:${slug}`);
    const street = dest.streets[i % dest.streets.length];
    const ward = dest.wards[i % dest.wards.length];
    const fullAddr = `${street}, ${ward}, ${dest.district}, ${dest.city}`;
    const angle = (i * 1.15) % (Math.PI * 2);
    const radius = 0.012 + (i % 7) * 0.008;
    const lat = Number((dest.lat + Math.sin(angle) * radius).toFixed(6));
    const lng = Number((dest.lng + Math.cos(angle) * radius).toFixed(6));
    const galleryUrls = [
      `/images/travel/${dest.heroFile}`,
      `/images/travel/${ALL_DEST_PHOTOS[(i + 1) % ALL_DEST_PHOTOS.length]}`,
      `/images/travel/${ALL_DEST_PHOTOS[(i + 3) % ALL_DEST_PHOTOS.length]}`,
      `/images/travel/${ALL_DEST_PHOTOS[(i + 5) % ALL_DEST_PHOTOS.length]}`,
      `/images/travel/${INTERIORS[i % INTERIORS.length]}`,
      `/images/travel/${INTERIORS[(i + 2) % INTERIORS.length]}`,
      `/images/travel/${INTERIORS[(i + 4) % INTERIORS.length]}`,
    ];
    const description = `${shortSummary} Nằm tại ${fullAddr}, ${name} là một trong những điểm tham quan được yêu thích nhất trên bản đồ du lịch ${dest.city}. Du khách nên ghé vào buổi sáng sớm hoặc cuối chiều để tận hưởng trọn vẹn ánh sáng đẹp, không khí dễ chịu và kết hợp thưởng thức đặc sản ${dest.specialties[i % dest.specialties.length]} gần đó.`;
    const highlights = [`Điểm check-in nổi bật tại ${dest.city}`, 'Cảnh quan đặc sắc, dễ di chuyển', 'Phù hợp gia đình, cặp đôi & nhóm bạn', `Gần khu ẩm thực ${dest.specialties[i % dest.specialties.length]}`];
    const amenities = ['Bãi đậu xe', 'Góc chụp ảnh đẹp', 'Hướng dẫn tham quan', 'Khu nghỉ chân & nước uống'];

    await client.query(
      `INSERT INTO places(
         id, business_id, name, slug, category, summary, description, city, province, address,
         latitude, longitude, price_from, rating, review_count, bayesian_rating, duration,
         hero_image, gallery_images, highlights, amenities, is_featured, opening_hours, contact_info,
         status, catalog_metadata, approved_at
       ) VALUES (
         $1,$2,$3,$4,'attraction',$5,$6,$7,$8,$9,$10,$11,0,4.8,50,4.70,'2–3 giờ',
         $12,$13::jsonb,$14::jsonb,$15::jsonb,$16,'{"daily":"07:00 – 18:00"}'::jsonb,'{"phone":"1900 1234"}'::jsonb,
         'APPROVED','{"source":"PARTNER_VERIFIED"}'::jsonb,now()
       )
       ON CONFLICT (slug) DO NOTHING`,
      [
        placeId, restBiz, name, slug, shortSummary, description, dest.city, dest.province, fullAddr,
        lat, lng, galleryUrls[0], JSON.stringify(galleryUrls), JSON.stringify(highlights),
        JSON.stringify(amenities), i < 8,
      ]
    );
    await bulkSeed50Reviews('place', placeId, name, 300 + i);
    attractionsSeeded++;
  }

  // 5. Seed +50 Tours + 50 reviews each
  console.log('5/7 Seeding 50 new Tours + 2,500 tour reviews...');
  let toursSeeded = 0;
  for (let i = 0; i < EXTRA_50_TOURS.length; i++) {
    const [destKey, title, days, nights, cat, price] = EXTRA_50_TOURS[i];
    const dest = destMap.get(destKey)!;
    const slug = `hugo-m50-tour-${dest.key}-${slugify(title)}`;
    const tourId = detUuid(`m50-tour:${slug}`);
    const departure = dest.departures[i % dest.departures.length];
    const galleryUrls = [
      `/images/travel/${dest.heroFile}`,
      `/images/travel/${ALL_DEST_PHOTOS[(i + 2) % ALL_DEST_PHOTOS.length]}`,
      `/images/travel/${INTERIORS[i % INTERIORS.length]}`,
      `/images/travel/${INTERIORS[(i + 3) % INTERIORS.length]}`,
      `/images/travel/${ALL_DEST_PHOTOS[(i + 5) % ALL_DEST_PHOTOS.length]}`,
      `/images/travel/${INTERIORS[(i + 6) % INTERIORS.length]}`,
    ];
    const summary = `Hành trình ${days} ngày ${nights} đêm khám phá trọn vẹn ${dest.city} khởi hành từ ${departure}, lịch trình tinh gọn, kết hợp tham quan biểu tượng và thưởng thức ${dest.specialties.slice(0, 2).join(', ')}.`;
    const description = `${summary}\n\nTour được thiết kế bởi đội ngũ HuGo Discovery giúp du khách trải nghiệm sâu sắc cảnh sắc thiên nhiên, văn hóa bản địa và ẩm thực trứ danh tại ${dest.city}. Phù hợp cho nhóm bạn, cặp đôi và gia đình muốn một chuyến đi chỉn chu, không lo khâu di chuyển hay vé tham quan.`;

    const itineraryDays = Array.from({ length: days }, (_, dIdx) => ({
      day: dIdx + 1,
      title:
        dIdx === 0
          ? `Ngày 1: Khởi hành đến ${dest.city} – Check-in điểm biểu tượng & Ẩm thực địa phương`
          : dIdx === days - 1
            ? `Ngày ${dIdx + 1}: Khám phá điểm cuối – Mua đặc sản ${dest.city} & Trở về ${departure}`
            : `Ngày ${dIdx + 1}: Trọn ngày trải nghiệm danh thắng & đặc sản ${dest.city}`,
      activities: [
        { time: '08:00', title: dIdx === 0 ? `Đón khách & di chuyển tới ${dest.city}` : `Dùng bữa sáng buffet & xuất phát tham quan ${dest.city}`, detail: `Xe du lịch đời mới đón tận nơi, hướng dẫn viên giới thiệu lịch trình ngày ${dIdx + 1}.` },
        { time: '10:00', title: `Tham quan & check-in thắng cảnh nổi tiếng tại ${dest.city}`, detail: 'Tự do chụp ảnh, nghe thuyết minh văn hóa – lịch sử địa phương và trải nghiệm hoạt động đặc trưng.' },
        { time: '12:15', title: `Thưởng thức bữa trưa đặc sản: ${dest.specialties[dIdx % dest.specialties.length]}`, detail: 'Nhà hàng đối tác sạch sẽ, thực đơn đặc sản địa phương phong phú.' },
        { time: '15:00', title: `Khám phá điểm đến buổi chiều tại ${dest.district}`, detail: 'Thong thả dạo bộ, ngắm cảnh đẹp cuối chiều và thưởng thức đồ uống địa phương.' },
        { time: '19:00', title: dIdx === days - 1 ? `Kết thúc hành trình & tiễn đoàn về ${departure}` : `Dùng bữa tối & tự do khám phá ${dest.city} về đêm`, detail: dIdx === days - 1 ? 'Chia tay đoàn, hẹn gặp lại trong các hành trình tiếp theo cùng HuGo Travel.' : `Gợi ý dạo chợ đêm và thưởng thức ${dest.specialties[(dIdx + 1) % dest.specialties.length]}.` },
      ],
    }));

    const highlights = [
      `Lịch trình ${days}N${nights}Đ tối ưu tại ${dest.city}`,
      `Thưởng thức đặc sản ${dest.specialties[0]} & ${dest.specialties[1]}`,
      'Xe du lịch đời mới & hướng dẫn viên bản địa tận tâm',
      'Bao gồm vé tham quan các điểm chính trong chương trình',
    ];
    const inclusions = [
      'Xe du lịch đời mới đưa đón theo chương trình',
      `Lưu trú khách sạn 3–4 sao tiêu chuẩn (${nights} đêm)`,
      'Các bữa ăn chính thực đơn đặc sản địa phương',
      'Vé tham quan theo lịch trình & hướng dẫn viên suốt tuyến',
      'Bảo hiểm du lịch và nước suối mỗi ngày',
    ];
    const exclusions = [
      'Chi phí cá nhân ngoài chương trình và đồ uống gọi thêm',
      'Phụ thu phòng đơn (nếu đi 1 người yêu cầu ở riêng)',
      'Thuế VAT (nếu yêu cầu xuất hóa đơn đỏ)',
    ];

    await client.query(
      `INSERT INTO tours(
         id, business_id, title, slug, destination_city, departure_city, duration_days, duration_nights,
         category, summary, description, meeting_point, hero_image, gallery_images, price_vnd,
         capacity, available_capacity, rating, review_count, inclusions, exclusions, highlights,
         itinerary_days, start_date, end_date, is_template, status, created_at, updated_at
       ) VALUES (
         $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14::jsonb,$15,
         30,24,4.8,50,$16::jsonb,$17::jsonb,$18::jsonb,$19::jsonb,
         '2026-12-18','2027-06-30',false,'APPROVED',now(),now()
       )
       ON CONFLICT (slug) DO NOTHING`,
      [
        tourId, tourBiz, title, slug, dest.city, departure, days, nights,
        cat, summary, description, `Trung tâm ${departure} / Sân bay ${dest.city}`,
        galleryUrls[0], JSON.stringify(galleryUrls), price,
        JSON.stringify(inclusions), JSON.stringify(exclusions), JSON.stringify(highlights),
        JSON.stringify(itineraryDays),
      ]
    );
    await bulkSeed50Reviews('tour', tourId, title, 500 + i);
    toursSeeded++;
  }

  // 6. Seed +50 Cẩm nang / Travel Guide Blogs (blog_posts) + 50 comments each
  console.log('6/7 Seeding 50 new Cẩm nang / Blogs + 2,500 blog comments...');
  let blogsSeeded = 0;
  for (let i = 0; i < EXTRA_50_BLOGS.length; i++) {
    const [destKey, title, duration, cost, tags] = EXTRA_50_BLOGS[i];
    const dest = destMap.get(destKey)!;
    const slug = `hugo-m50-blog-${dest.key}-${slugify(title)}`;
    const blogId = detUuid(`m50-blog:${slug}`);
    const author = reviewerName(700 + i);
    const authorAvatar = reviewerAvatar(700 + i);
    const coverImage = i % 3 === 0 ? `/images/travel/${dest.heroFile}` : `/images/travel/${INTERIORS[i % INTERIORS.length]}`;
    const excerpt = `Chia sẻ kinh nghiệm thực tế khi du lịch ${dest.city} (${duration}, chi phí ${cost}): thời điểm đẹp nhất, lịch trình chi tiết, điểm lưu trú tiện lợi và top quán ăn địa phương không thể bỏ lỡ.`;
    const content = `## 1. Thời điểm lý tưởng để du lịch ${dest.city}\n\n${dest.city} mỗi mùa đều có một nét quyến rũ riêng, nhưng đẹp và thuận tiện di chuyển nhất là những ngày nắng ráo, trời trong xanh. Bạn nên đặt vé máy bay và phòng khách sạn trước 2–3 tuần trên **HuGo Travel** để có mức giá tốt nhất.\n\n## 2. Gợi ý lịch trình ${duration} tối ưu\n\n- **Ngày 1:** Di chuyển tới ${dest.city}, nhận phòng khu vực ${dest.district}, chiều dạo quanh đường ${dest.streets[0]} và thưởng thức **${dest.specialties[0]}**.\n- **Ngày 2:** Dành trọn ngày khám phá các danh thắng nổi tiếng nhất tại ${dest.city}, ghé quán địa phương ăn **${dest.specialties[1]}** và ngắm hoàng hôn cực chill.\n- **Ngày cuối:** Uống cà phê sáng, mua đặc sản làm quà và chuẩn bị hành lý trở về.\n\n## 3. Ăn gì ngon ở ${dest.city}?\n\nĐừng bỏ qua danh sách món tủ của dân bản địa: **${dest.specialties.join(' · ')}**. Nên ưu tiên các quán được đánh giá cao trên mục Nhà hàng của HuGo Travel để đảm bảo chất lượng và giá niêm yết minh bạch.\n\n## 4. Tổng chi phí tham khảo (${cost})\n\nChi phí trên đã bao gồm lưu trú tiêu chuẩn, di chuyển nội thành, vé tham quan và ăn uống thoải mái. Chúc bạn có một chuyến đi ${dest.city} thật nhiều kỷ niệm đáng nhớ!`;
    const createdAt = new Date(Date.now() - (i + 1) * 18 * 3600000).toISOString();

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
        coverImage, cost, duration, JSON.stringify(tags), 35 + (i * 11) % 160, i < 6,
        createdAt, tourBiz,
      ]
    );

    // Bulk insert 50 blog_comments
    const vals: string[] = [];
    const params: any[] = [];
    let p = 1;
    for (let k = 0; k < 50; k++) {
      const seed = (800 + i) * 73 + k * 17;
      const cid = detUuid(`bc50:${blogId}:${k}`);
      const cName = reviewerName(seed);
      const cAv = reviewerAvatar(seed);
      const comment = `${ARTICLE_COMMENT_OPENERS[(seed + k) % ARTICLE_COMMENT_OPENERS.length]} ${ARTICLE_COMMENT_CLOSERS[(seed * 2 + k) % ARTICLE_COMMENT_CLOSERS.length]}`;
      const imgUrl = k % 5 === 0 ? `/images/travel/${k % 10 === 0 ? dest.heroFile : INTERIORS[(seed + k) % INTERIORS.length]}` : null;
      const cAt = new Date(Date.now() - ((k + 1) * 9 * 3600000) - (i * 3600000)).toISOString();
      vals.push(`($${p++},$${p++},NULL,$${p++},$${p++},$${p++},$${p++},$${p++})`);
      params.push(cid, blogId, cName, comment, cAt, cAv, imgUrl);
    }
    await client.query(
      `INSERT INTO blog_comments(id, blog_id, user_id, user_name, comment, created_at, author_avatar, image_url)
       VALUES ${vals.join(',')}
       ON CONFLICT (id) DO NOTHING`,
      params
    );
    blogsSeeded++;
  }

  // 7. Seed +50 Community Posts / Bài viết chia sẻ (community_posts) + 50 comments each
  console.log('7/7 Seeding 50 new Community Blog Posts + 2,500 community comments...');
  const POST_TYPES = ['EXPERIENCE', 'ALBUM', 'REVIEW', 'QA'];
  let communitySeeded = 0;
  for (let i = 0; i < 50; i++) {
    const dest = DESTINATIONS[i % DESTINATIONS.length];
    const postType = POST_TYPES[i % POST_TYPES.length];
    const postId = detUuid(`m50-comm:${i}:${dest.key}`);
    const author = reviewerName(1200 + i);
    const authorAvatar = reviewerAvatar(1200 + i);
    const titleTemplates = [
      `Review thực tế chuyến đi ${dest.city} 3N2Đ: Ăn ${dest.specialties[0]} & săn hoàng hôn cực đỉnh`,
      `Album ảnh sống ảo tại ${dest.city} tháng này – Trời nắng đẹp, nước trong vắt không cần chỉnh màu`,
      `Chia sẻ kinh nghiệm tự túc ${dest.city} dưới 4 triệu cho nhóm 4 bạn thân siêu tiết kiệm`,
      `Hỏi kinh nghiệm đi ${dest.city} cuối tuần này: Nên ở khu ${dest.district} hay gần ${dest.streets[0]}?`,
      `Góc review chân thực ${dest.city}: Điểm nào đáng đi, quán ${dest.specialties[1]} nào ngon chuẩn vị?`,
    ];
    const title = `${titleTemplates[i % titleTemplates.length]} (#${i + 1})`;
    const excerpt = `Chia sẻ trải nghiệm chân thực cùng bộ ảnh thực tế tại ${dest.city}, kèm mẹo chọn chỗ ở và quán ngon dân bản địa hay ăn.`;
    const content = `Mình vừa hoàn thành chuyến đi ${dest.city} cùng hội bạn thân về nên lên bài chia sẻ ngay cho cả nhà cộng đồng HuGo Travel tham khảo!\n\n• **Điểm ưng nhất:** Không khí cực kỳ dễ chịu, đặc biệt là buổi sáng sớm dạo quanh ${dest.streets[i % dest.streets.length]} và chụp ảnh cực mê.\n• **Ẩm thực phải thử:** Tụi mình ghé ăn **${dest.specialties[0]}** và **${dest.specialties[1]}**, đồ ăn tươi ngon mà giá cực kỳ hợp lý.\n• **Kinh nghiệm nhỏ:** Mọi người nhớ đặt phòng trước qua mục Khách sạn trên HuGo Travel và lên lịch bằng Tour Planner để tối ưu đường đi không bị vòng vèo nhé.\n\nAi sắp đi ${dest.city} cần hỏi thêm chi tiết lịch trình hay quán ngon cứ bình luận bên dưới mình giải đáp hết nha!`;
    const images = [
      `/images/travel/${dest.heroFile}`,
      `/images/travel/${INTERIORS[i % INTERIORS.length]}`,
      `/images/travel/${ALL_DEST_PHOTOS[(i + 4) % ALL_DEST_PHOTOS.length]}`,
      `/images/travel/${INTERIORS[(i + 5) % INTERIORS.length]}`,
    ];
    const tags = [dest.city, postType === 'ALBUM' ? 'Album ảnh' : postType === 'REVIEW' ? 'Review thật' : postType === 'QA' ? 'Hỏi đáp' : 'Trải nghiệm', 'HuGo Community'];
    const createdAt = new Date(Date.now() - (i + 2) * 14 * 3600000).toISOString();

    await client.query(
      `INSERT INTO community_posts(
         id, user_id, author_name, author_avatar, post_type, title, excerpt, content,
         destination_name, start_date, trip_duration, cost_estimate, images, tags, likes_count, created_at
       ) VALUES (
         $1,$2,$3,$4,$5,$6,$7,$8,$9,'2026-12-05','3 ngày 2 đêm','3.200.000đ - 4.500.000đ',$10::jsonb,$11::jsonb,$12,$13
       )
       ON CONFLICT (id) DO NOTHING`,
      [
        postId, customerId, author, authorAvatar, postType, title, excerpt, content,
        dest.city, JSON.stringify(images), JSON.stringify(tags), 28 + (i * 9) % 140, createdAt,
      ]
    );

    // Bulk insert 50 community_post_comments
    const vals: string[] = [];
    const params: any[] = [];
    let p = 1;
    for (let k = 0; k < 50; k++) {
      const seed = (1500 + i) * 67 + k * 19;
      const cid = detUuid(`cc50:${postId}:${k}`);
      const cName = reviewerName(seed);
      const cAv = reviewerAvatar(seed);
      const comment = `${ARTICLE_COMMENT_OPENERS[(seed + k) % ARTICLE_COMMENT_OPENERS.length]} ${ARTICLE_COMMENT_CLOSERS[(seed * 3 + k) % ARTICLE_COMMENT_CLOSERS.length]}`;
      const imgUrl = k % 6 === 0 ? `/images/travel/${k % 12 === 0 ? dest.heroFile : INTERIORS[(seed + k) % INTERIORS.length]}` : null;
      const cAt = new Date(Date.now() - ((k + 1) * 7 * 3600000) - (i * 3600000)).toISOString();
      vals.push(`($${p++},$${p++},NULL,$${p++},$${p++},$${p++},$${p++},$${p++})`);
      params.push(cid, postId, cName, cAv, comment, imgUrl, cAt);
    }
    await client.query(
      `INSERT INTO community_post_comments(id, post_id, user_id, author_name, author_avatar, comment, image_url, created_at)
       VALUES ${vals.join(',')}
       ON CONFLICT (id) DO NOTHING`,
      params
    );
    communitySeeded++;
  }

  // Final sync: 100% exact review_count, rating, bayesian_rating on ALL places & tours + hotel_profiles content_version
  console.log('Syncing review_count, rating, bayesian_rating & hotel_profiles approved_content_version...');
  await client.query(`
    UPDATE places p
    SET
      review_count = sub.cnt,
      rating = CASE WHEN sub.cnt > 0 THEN ROUND(sub.avg_rating::numeric, 2) ELSE COALESCE(p.rating, 4.50) END,
      bayesian_rating = CASE WHEN sub.cnt > 0 THEN ROUND(((sub.cnt * sub.avg_rating + 10 * 4.2) / (sub.cnt + 10))::numeric, 2) ELSE COALESCE(p.bayesian_rating, 4.20) END
    FROM (
      SELECT pl.id,
             COUNT(r.id)::int AS cnt,
             COALESCE(AVG(r.rating), 4.5) AS avg_rating
      FROM places pl
      LEFT JOIN reviews r
        ON r.target_id = pl.id::text
       AND r.target_type IN ('place', 'hotel', 'restaurant')
       AND r.moderation_status = 'PUBLISHED'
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
      SELECT tr.id,
             COUNT(r.id)::int AS cnt,
             COALESCE(AVG(r.rating), 4.5) AS avg_rating
      FROM tours tr
      LEFT JOIN reviews r
        ON r.target_id = tr.id::text
       AND r.target_type = 'tour'
       AND r.moderation_status = 'PUBLISHED'
      GROUP BY tr.id
    ) sub
    WHERE t.id = sub.id;
  `);

  await client.query(`
    UPDATE hotel_profiles hp
    SET approved_content_version = hp.content_version
    FROM places p
    WHERE p.id = hp.place_id
      AND p.status = 'APPROVED'
      AND hp.approved_content_version IS DISTINCT FROM hp.content_version;
  `);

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
      (SELECT count(*)::int FROM community_post_comments) AS community_comments
  `);

  console.log('SEED COMPLETE:', {
    hotelsSeeded,
    attractionsSeeded,
    toursSeeded,
    blogsSeeded,
    communitySeeded,
    totals: summary.rows[0],
  });

  await client.end();
}

run().catch((err) => {
  console.error('SEED FAILED:', err);
  process.exit(1);
});
