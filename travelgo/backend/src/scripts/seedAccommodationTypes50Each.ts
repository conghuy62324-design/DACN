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
  const h = crypto.createHash('sha256').update('hugo-acc50-v5:' + key).digest('hex');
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

function naturalCount(seed: number): number {
  const hash = crypto.createHash('md5').update(`acc-nat:${seed}`).digest();
  const r = (hash[0] * 256 + hash[1]) % 100;
  if (r < 25) return 12 + (r % 10);
  if (r < 75) return 22 + (r % 18);
  return 40 + (r % 18);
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
  areaTags: string[];
}

const DESTINATIONS: DestSpec[] = [
  { key: 'da-nang', city: 'Đà Nẵng', province: 'Đà Nẵng', provinceCode: '48', destinationId: 'destination:da-nang', district: 'Quận Sơn Trà', lat: 16.0598, lng: 108.2415, heroFile: 'da-nang-960.webp', streets: ['Võ Nguyên Giáp', 'Trường Sa', 'Hồ Nghinh', 'An Thượng 2', 'Bạch Đằng'], wards: ['Phường Phước Mỹ', 'Phường Mỹ An', 'Phường Hòa Hải', 'Phường An Hải Bắc'], areaTags: ['Mỹ Khê', 'Sơn Trà', 'Non Nước', 'Sông Hàn', 'An Thượng'] },
  { key: 'phu-quoc', city: 'Phú Quốc', province: 'An Giang', provinceCode: '91', destinationId: 'destination:phu-quoc', district: 'Thành phố Phú Quốc', lat: 10.2249, lng: 103.9632, heroFile: 'phu-quoc-960.webp', streets: ['Trần Hưng Đạo', 'Đường Bãi Trường', 'Nguyễn Văn Cừ', 'Đường Ông Lang', 'Đường Bãi Khem'], wards: ['Phường Dương Đông', 'Phường An Thới', 'Xã Dương Tơ', 'Xã Cửa Dương'], areaTags: ['Bãi Trường', 'Bãi Khem', 'Ông Lang', 'Sunset Town', 'Dương Đông'] },
  { key: 'da-lat', city: 'Đà Lạt', province: 'Lâm Đồng', provinceCode: '68', destinationId: 'destination:da-lat', district: 'Thành phố Đà Lạt', lat: 11.9404, lng: 108.4583, heroFile: 'da-lat-lake-960.webp', streets: ['Triệu Việt Vương', 'Hùng Vương', 'Đặng Thái Thân', 'Trần Hưng Đạo', 'Nguyễn Chí Thanh'], wards: ['Phường 3', 'Phường 4', 'Phường 10', 'Phường 1'], areaTags: ['Hồ Tuyền Lâm', 'Đồi Thông', 'Xuân Hương', 'Cầu Đất', 'Trại Mát'] },
  { key: 'nha-trang', city: 'Nha Trang', province: 'Khánh Hòa', provinceCode: '56', destinationId: 'destination:nha-trang', district: 'Thành phố Nha Trang', lat: 12.2388, lng: 109.1967, heroFile: 'nha-trang-960.webp', streets: ['Trần Phú', 'Phạm Văn Đồng', 'Biệt Thự', 'Nguyễn Thiện Thuật', 'Hùng Vương'], wards: ['Phường Lộc Thọ', 'Phường Vĩnh Hòa', 'Phường Vĩnh Nguyên', 'Phường Tân Lập'], areaTags: ['Vịnh Nha Trang', 'Bãi Dài', 'Hòn Chồng', 'Vĩnh Hòa', 'Lộc Thọ'] },
  { key: 'ha-long', city: 'Hạ Long', province: 'Quảng Ninh', provinceCode: '22', destinationId: 'destination:ha-long', district: 'Thành phố Hạ Long', lat: 20.9517, lng: 107.0748, heroFile: 'ha-long-960.webp', streets: ['Hạ Long', 'Hoàng Quốc Việt', 'Trần Quốc Nghiễn', 'Kỳ Quan', 'Hậu Cần'], wards: ['Phường Bãi Cháy', 'Phường Hùng Thắng', 'Phường Tuần Châu', 'Phường Hồng Hải'], areaTags: ['Bãi Cháy', 'Tuần Châu', 'Marina Bay', 'Hòn Gai', 'Vịnh Di Sản'] },
  { key: 'hoi-an', city: 'Hội An', province: 'Đà Nẵng', provinceCode: '48', destinationId: 'destination:hoi-an', district: 'Thành phố Hội An', lat: 15.8801, lng: 108.338, heroFile: 'hoi-an-960.webp', streets: ['Lạc Long Quân', 'Cửa Đại', 'Trần Nhân Tông', 'Nguyễn Duy Hiệu', 'Bạch Đằng'], wards: ['Phường Cẩm An', 'Phường Cẩm Châu', 'Phường Minh An', 'Xã Cẩm Thanh'], areaTags: ['An Bàng', 'Cửa Đại', 'Sông Hoài', 'Cẩm Thanh', 'Phố Cổ'] },
  { key: 'sa-pa', city: 'Sa Pa', province: 'Lào Cai', provinceCode: '15', destinationId: 'destination:sa-pa', district: 'Thị xã Sa Pa', lat: 22.3364, lng: 103.8438, heroFile: 'sa-pa-960.webp', streets: ['Mường Hoa', 'Cầu Mây', 'Fansipan', 'Violet', 'Điện Biên Phủ'], wards: ['Phường Cầu Mây', 'Phường Sa Pa', 'Xã Tả Van', 'Xã Hoàng Liên'], areaTags: ['Mường Hoa', 'Tả Van', 'Cát Cát', 'Hoàng Liên', 'Cầu Mây'] },
  { key: 'ha-noi', city: 'Hà Nội', province: 'Hà Nội', provinceCode: '01', destinationId: 'destination:ha-noi', district: 'Quận Tây Hồ', lat: 21.0285, lng: 105.8542, heroFile: 'ha-noi-960.webp', streets: ['Xuân Diệu', 'Quảng An', 'Hàng Trống', 'Lý Thường Kiệt', 'Tràng Thi'], wards: ['Phường Quảng An', 'Phường Hàng Trống', 'Phường Tràng Tiền', 'Phường Yên Phụ'], areaTags: ['Hồ Tây', 'Hoàn Kiếm', 'Phố Cổ', 'Ba Đình', 'Quảng An'] },
  { key: 'ho-chi-minh', city: 'Thành phố Hồ Chí Minh', province: 'Hồ Chí Minh', provinceCode: '79', destinationId: 'destination:ho-chi-minh', district: 'Quận 1', lat: 10.7769, lng: 106.7009, heroFile: 'ho-chi-minh-960.webp', streets: ['Nguyễn Huệ', 'Thảo Điền', 'Pasteur', 'Lê Thánh Tôn', 'Tôn Đức Thắng'], wards: ['Phường Bến Nghé', 'Phường Thảo Điền', 'Phường Bến Thành', 'Phường Võ Thị Sáu'], areaTags: ['Thảo Điền', 'Quận 1', 'Saigon River', 'Landmark', 'Phú Mỹ Hưng'] },
  { key: 'hue', city: 'Huế', province: 'Huế', provinceCode: '46', destinationId: 'destination:hue', district: 'Thành phố Huế', lat: 16.4637, lng: 107.5909, heroFile: 'hue-960.webp', streets: ['Lê Lợi', 'Bùi Thị Xuân', 'Nguyễn Sinh Cung', 'Kim Long', 'Hùng Vương'], wards: ['Phường Vĩnh Ninh', 'Phường Phú Hội', 'Phường Vỹ Dạ', 'Phường Thủy Biều'], areaTags: ['Sông Hương', 'Vỹ Dạ', 'Thủy Biều', 'Lăng Cô', 'Cố Đô'] },
  { key: 'quy-nhon', city: 'Quy Nhơn', province: 'Gia Lai', provinceCode: '52', destinationId: 'destination:quy-nhon', district: 'Thành phố Quy Nhơn', lat: 13.783, lng: 109.2197, heroFile: 'quy-nhon-coast-960.webp', streets: ['An Dương Vương', 'Xuân Diệu', 'Hàn Mặc Tử', 'Nguyễn Tất Thành', 'Quốc lộ 1D'], wards: ['Phường Ghềnh Ráng', 'Phường Nguyễn Văn Cừ', 'Xã Nhơn Lý', 'Xã Nhơn Hải'], areaTags: ['Bãi Xép', 'Nhơn Lý', 'Ghềnh Ráng', 'Eo Gió', 'Kỳ Co'] },
  { key: 'vung-tau', city: 'Vũng Tàu', province: 'Hồ Chí Minh', provinceCode: '79', destinationId: 'destination:vung-tau', district: 'Thành phố Vũng Tàu', lat: 10.346, lng: 107.0843, heroFile: 'vung-tau-960.webp', streets: ['Thùy Vân', 'Hạ Long', 'Trần Phú', 'Phan Chu Trinh', 'Quang Trung'], wards: ['Phường 2', 'Phường Thắng Tam', 'Phường 1', 'Phường 5'], areaTags: ['Bãi Sau', 'Bãi Trước', 'Bãi Dâu', 'Long Cung', 'Hồ Tràm'] },
];

const INTERIORS = [
  'interior-palace-960.webp', 'interior-royal-960.webp', 'interior-lobby-960.webp',
  'interior-modern-960.webp', 'interior-cozy-960.webp', 'interior-drake-960.webp',
  'interior-london-960.webp', 'interior-riff-960.webp', 'interior-aria-02-960.webp',
  'interior-aria-03-960.webp', 'interior-aria-04-960.webp', 'interior-aria-09-960.webp',
];
const ALL_DEST_PHOTOS = DESTINATIONS.map((d) => d.heroFile);

const FIRST_NAMES = ['Nguyễn', 'Trần', 'Lê', 'Phạm', 'Hoàng', 'Huỳnh', 'Phan', 'Vũ', 'Võ', 'Đặng', 'Bùi', 'Đỗ', 'Hồ', 'Ngô', 'Dương', 'Lý'];
const MID_NAMES = ['Minh', 'Ngọc', 'Hoàng', 'Thu', 'Gia', 'Khánh', 'Đức', 'Mai', 'Thanh', 'Hải', 'Quang', 'Bảo', 'Thùy', 'Anh', 'Nhật', 'Phương'];
const LAST_NAMES = ['Quân', 'Hân', 'Phúc', 'Thảo', 'Bảo', 'Linh', 'Anh', 'Phương', 'Tùng', 'Yến', 'Huy', 'Trâm', 'Vy', 'Khôi', 'Trang', 'Nam', 'Dũng', 'Nhi', 'Khang', 'My'];
const reviewerName = (s: number) => `${FIRST_NAMES[(s * 3) % FIRST_NAMES.length]} ${MID_NAMES[(s * 5 + 1) % MID_NAMES.length]} ${LAST_NAMES[(s * 7 + 3) % LAST_NAMES.length]}`;
const reviewerAvatar = (s: number) => `/images/avatars/av-${String((s % 20) + 1).padStart(2, '0')}.jpg`;

type AccType = 'resort' | 'homestay' | 'villa' | 'apartment' | 'guesthouse';

interface TypeConfig {
  type: AccType;
  labelVi: string;
  stars: [number, number];
  basePriceRange: [number, number];
  brands: string[];
  amenities: string[];
  room1Name: string;
  room2Name: string;
  kitchen: boolean;
  openers: string[];
  closers: string[];
}

const TYPE_CONFIGS: TypeConfig[] = [
  {
    type: 'resort',
    labelVi: 'Khu nghỉ dưỡng Resort',
    stars: [4, 5],
    basePriceRange: [2100000, 4800000],
    brands: [
      'Aurelia Bay Resort & Spa', 'Solaire Sanctuary Resort', 'Verbena Retreat & Spa', 'Celeste Ocean Resort',
      'Laguna Breeze Resort', 'Emerald Horizon Resort', 'Serena Palms Resort & Spa', 'Coralia Coast Resort',
      'Miramar Wellness Resort', 'Thalassa Beach Resort', 'Alba Serenity Resort', 'Solstice Garden Resort',
      'Kallista Luxury Resort', 'Banyan Cove Resort', 'Vela Sunset Resort & Spa', 'Lumina Haven Resort',
      'Camellia Valley Resort', 'Maris Grand Resort', 'Zephyr Bay Resort', 'Natura Hills Resort & Spa',
      'Elysian Shores Resort', 'Tropicana Pearl Resort', 'Cielito Vista Resort', 'Amalfi Breeze Resort',
      'Orchid Oasis Resort', 'Bluewater Retreat Resort', 'Saffron Sands Resort', 'Verdant Pines Resort',
      'Paloma Bay Resort & Spa', 'Calypso Waves Resort', 'Harmonia Wellness Resort', 'Mirasol Cliff Resort',
      'Aventura Eco Resort', 'Suncrest Lagoon Resort', 'Velvet Horizon Resort', 'Indigo Bay Resort',
      'Lotus Heritage Resort', 'Seabreeze Sanctuary Resort', 'Golden Crest Resort & Spa', 'Tranquil Cove Resort',
      'Opaline Coast Resort', 'Solaria Wellness Retreat', 'Coral Bay Grand Resort', 'Jasmine Garden Resort',
      'Oceanica Pearl Resort', 'Azure Sky Resort & Spa', 'Vista Del Mar Resort', 'Highland Pine Resort',
      'Riviera Palms Resort', 'Amber Sunset Resort & Spa',
    ],
    amenities: ['WIFI', 'PARKING', 'POOL', 'RESTAURANT', 'SPA', 'GYM'],
    room1Name: 'Phòng Resort Garden View Deluxe',
    room2Name: 'Bungalow Hướng Biển / Vườn Cao Cấp',
    kitchen: false,
    openers: [
      'Khuôn viên resort rộng mênh mông, nhiều cây xanh và cực kỳ yên tĩnh.',
      'Hồ bơi vô cực đẹp xuất sắc, sáng ra chụp ảnh sống ảo góc nào cũng mê.',
      'Dịch vụ spa và buffet sáng chuẩn 5 sao, nhân viên xe điện đưa đón tận phòng.',
      'Không gian nghỉ dưỡng tách biệt khỏi ồn ào phố thị, cực kỳ thư thái.',
      'Bungalow rộng rãi, ban công nhìn thẳng ra vườn xanh mát rượi.',
    ],
    closers: [
      'Chắc chắn sẽ quay lại resort này cho kỳ nghỉ hè năm sau!',
      'Đáng tiền từng đồng cho một chuyến nghỉ dưỡng đúng nghĩa.',
      'Gia đình có trẻ nhỏ và người lớn tuổi đi nghỉ ở đây quá hợp.',
      'Đặt qua HuGo Travel nhanh gọn, nhận phòng đúng hạng phòng đã chọn.',
    ],
  },
  {
    type: 'villa',
    labelVi: 'Biệt thự Villa nguyên căn',
    stars: [4, 5],
    basePriceRange: [2900000, 6200000],
    brands: [
      'The White Lotus Private Villa', 'Sunkissed Pool Villa', 'Pinewood Retreat Villa', 'Azure Horizon Pool Villa',
      'Casa Blanca Ocean Villa', 'La Vie En Rose Garden Villa', 'Breeze Hill Luxury Villa', 'Vela Private Pool Villa',
      'Harmony Family Villa', 'Golden Sand Beachfront Villa', 'Cloud Nine Hillside Villa', 'Sora Japanese Pool Villa',
      'Misty Valley Pine Villa', 'Ocean Pearl 4BR Villa', 'Emerald Bay Pool Villa', 'Maison De Luxe Villa',
      'Tropical Haven Pool Villa', 'Serenity Cliffside Villa', 'Sunbeam Courtyard Villa', 'Lumina Grand Pool Villa',
      'Palm Shade Luxury Villa', 'Camellia Forest Villa', 'Coral Reef Beach Villa', 'Horizon Peak Private Villa',
      'Bohemian Retreat Villa', 'Veranda Sunset Pool Villa', 'Lagoon Edge Private Villa', 'Cypress Grove Villa',
      'Villa An Nhiên Hồ Bơi Riêng', 'Villa Thảo Mộc Sân Vườn', 'Villa Bạch Dương View Đẹp', 'Villa Hải Âu Sát Biển',
      'Villa Bình Minh Nguyên Căn', 'Villa Hoa Sứ Nghỉ Dưỡng', 'Villa Cát Trắng Pool House', 'Villa Thông Reo Retreat',
      'Villa Hoàng Hôn Sân BBQ', 'Villa Xanh Mát Family Pool', 'Villa Ngọc Bích Sang Trọng', 'Villa Mây Trắng Cao Nguyên',
      'Villa Ánh Dương Biệt Lập', 'Villa Vườn Hồng Nghỉ Dưỡng', 'Villa Sóng Biển 3 Phòng Ngủ', 'Villa Phố Vườn Yên Tĩnh',
      'Villa Đồi Xanh Hồ Bơi Ấm', 'Villa Nắng Mai Hiện Đại', 'Villa Bảo Ngọc Luxury', 'Villa Gió Biển Private',
      'Villa Hương Tràm Sân Rộng', 'Villa Thiên Thanh Garden Pool',
    ],
    amenities: ['WIFI', 'PARKING', 'POOL', 'KITCHEN', 'FAMILY'],
    room1Name: 'Villa 2 Phòng Ngủ Hồ Bơi Riêng',
    room2Name: 'Villa Nguyên Căn 4 Phòng Ngủ Sân BBQ',
    kitchen: true,
    openers: [
      'Villa nguyên căn siêu rộng, có hồ bơi riêng sạch sẽ và khu nướng BBQ ngoài trời cực chill.',
      'Phòng khách rộng rãi, bếp đầy đủ nồi niêu bát đũa nên nhóm mình tự mua hải sản về nấu rất vui.',
      'Cả nhóm 8 người ở thoải mái, không gian riêng tư tuyệt đối không bị làm phiền.',
      'Thiết kế villa hiện đại, nhiều cửa kính đón nắng tự nhiên và sân vườn xanh mát.',
      'Quản gia nhiệt tình hỗ trợ chuẩn bị than nướng BBQ và giao đồ ăn tận cửa.',
    ],
    closers: [
      'Đi nhóm bạn hoặc đại gia đình thuê villa này tính ra siêu hời!',
      'Ai cũng khen villa đẹp hơn hình, chắc chắn sẽ giới thiệu cho bạn bè.',
      'Buổi tối cả nhà quây quần bên hồ bơi nướng BBQ đúng đỉnh.',
      'Mọi tiện nghi từ máy giặt đến bếp nướng đều đầy đủ như ở nhà.',
    ],
  },
  {
    type: 'homestay',
    labelVi: 'Homestay bản địa',
    stars: [3, 4],
    basePriceRange: [550000, 1450000],
    brands: [
      'Tiệm Nhà Nắng Homestay', 'An Yên Garden Homestay', 'Nhà Của Mây Homestay', 'Góc Phố Nhỏ Homestay',
      'Làng Xanh Chill Homestay', 'Bình Minh Trên Đồi Homestay', 'Hương Rừng Homestay', 'Sóng Nhỏ Ven Biển Homestay',
      'Cỏ May Vintage Homestay', 'Nhà Gỗ Thông Xanh Homestay', 'Mộc Mạc Retreat Homestay', 'Cúc Họa Mi Homestay',
      'Trạm Dừng Chân Xanh Homestay', 'Bếp Củi & Mây Homestay', 'Hẻm Nhỏ Bình Yên Homestay', 'Gió Lộng Homestay',
      'Vườn Cam Ngọt Homestay', 'Dốc Đá Cũ Homestay', 'Phố Đèn Lồng Homestay', 'Xóm Chài Mộc Homestay',
      'Sương Sớm Homestay', 'Nhà Bên Suối Homestay', 'Thung Lũng Hoa Homestay', 'Cà Phê & Gió Homestay',
      'Chạm Mây Bungalow Homestay', 'Lá Phong Đỏ Homestay', 'Hoàng Hôn Đỏ Homestay', 'Tổ Ấm Xanh Homestay',
      'Mùa Thu Nhỏ Homestay', 'Ký Ức Xưa Homestay', 'Nắng Sớm Sân Vườn Homestay', 'Bãi Cỏ Xanh Homestay',
      'Nhà Kính Trên Đồi Homestay', 'Vườn Trà Xanh Homestay', 'Sân Thượng Gió Homestay', 'Bản Làng Mơ Homestay',
      'Đèn Vàng Ấm Cúng Homestay', 'Dừa Xanh Ven Sông Homestay', 'Cây Bàng Cổ Homestay', 'Góc Chill Bản Địa Homestay',
      'Ngôi Nhà Hoa Giấy Homestay', 'Mây Ngang Đồi Homestay', 'Biển Xanh Mộc Homestay', 'Vườn Xoài Nhỏ Homestay',
      'Chiều Tà Homestay', 'Rừng Trúc Xanh Homestay', 'Nếp Nhà Việt Homestay', 'Hương Quế Homestay',
      'Tĩnh Lặng Garden Homestay', 'Trăng Non Homestay',
    ],
    amenities: ['WIFI', 'PARKING', 'FAMILY'],
    room1Name: 'Phòng Đôi Ấm Cúng View Vườn',
    room2Name: 'Bungalow Gỗ Gia Đình Có Ban Công',
    kitchen: true,
    openers: [
      'Anh chị chủ homestay siêu dễ thương, tư vấn toàn quán ăn bản địa ngon bổ rẻ.',
      'Góc sân vườn trang trí tinh tế, buổi sáng ngồi uống trà ngắm hoa cực kỳ bình yên.',
      'Phòng decor phong cách gỗ ấm cúng, sạch sẽ thơm mùi tinh dầu thiên nhiên.',
      'Giá phòng hạt dẻ mà trải nghiệm ấm áp như về thăm nhà người thân vậy.',
      'Có sẵn bếp chung và sân nướng nhẹ, tối ngồi đàn hát cùng nhóm bạn rất vui.',
    ],
    closers: [
      'Rất hợp cho mấy bạn trẻ đi tự túc thích không gian gần gũi, nhiều góc chụp ảnh.',
      'Chắc chắn lần sau quay lại sẽ ghé ở tiếp nhà anh chị chủ!',
      '10 điểm cho sự nhiệt tình và không gian xinh xắn.',
      'Cảm ơn HuGo Travel giúp mình tìm được chiếc homestay quá hợp gu.',
    ],
  },
  {
    type: 'apartment',
    labelVi: 'Căn hộ du lịch cao cấp',
    stars: [4, 5],
    basePriceRange: [950000, 2450000],
    brands: [
      'Skyline Seaview Residence', 'The Panorama Luxury Condotel', 'Aria Central Suites Apartment', 'Oceanfront Studio & Suites',
      'Metropolitan Serviced Apartment', 'Sunview High-Rise Suites', 'Harbor Breeze Condotel', 'Golden Tower Residence',
      'Lumiere Urban Apartment', 'Rivergate Executive Suites', 'Marina Pearl Serviced Residence', 'Cloudtop Sky Apartment',
      'Solaria Bayview Condotel', 'The Crest Modern Suites', 'Aura City Center Apartment', 'Bluewave Beachfront Condotel',
      'Vanguard Luxury Residence', 'Botanica Green Apartment', 'Saphire Plaza Suites', 'Horizon Balcony Residence',
      'Căn Hộ Biển Xanh Premier', 'Căn Hộ Trung Tâm Parkview', 'Căn Hộ Sông Hàn Sky Suite', 'Căn Hộ Hồ Tây Garden Flat',
      'Căn Hộ Thảo Điền Luxury Loft', 'Căn Hộ Bãi Sau Ocean Suite', 'Căn Hộ Hoàng Hôn Studio', 'Căn Hộ Đồi Thông Duplex',
      'Căn Hộ Phố Biển Modern', 'Căn Hộ Kỳ Quan Bayview', 'Căn Hộ Cố Đô Riverside Flat', 'Căn Hộ Ánh Sáng Panorama',
      'Căn Hộ Gia Đình 2PN Full Bếp', 'Căn Hộ Cao Cấp Marina View', 'Căn Hộ Nghỉ Dưỡng Diamond Suite', 'Căn Hộ Bình Minh Balcony',
      'Căn Hộ Tiện Nghi Central Point', 'Căn Hộ Thanh Bình Residence', 'Căn Hộ Ngọc Lan Serviced', 'Căn Hộ Mây Trời Loft',
      'Căn Hộ Sân Vườn Skydeck', 'Căn Hộ Gió Biển Condotel', 'Căn Hộ Phương Đông Suites', 'Căn Hộ Hướng Phố Luxury',
      'Căn Hộ Thư Giãn Smart Home', 'Căn Hộ Bến Cảng Grand Flat', 'Căn Hộ Hoàng Gia Penthouse Mini', 'Căn Hộ Nắng Vàng Residence',
      'Căn Hộ Xanh Mát Urban Suite', 'Căn Hộ Đại Dương Infinity View',
    ],
    amenities: ['WIFI', 'PARKING', 'POOL', 'ELEVATOR', 'KITCHEN', 'GYM'],
    room1Name: 'Căn Hộ Studio Cao Cấp Đầy Đủ Bếp',
    room2Name: 'Căn Hộ 2 Phòng Ngủ Ban Công Toàn Cảnh',
    kitchen: true,
    openers: [
      'Căn hộ tầng cao view thành phố và biển cực kỳ thoáng, ban đêm nhìn đèn siêu lung linh.',
      'Có đầy đủ bếp từ, tủ lạnh lớn, máy giặt sấy nên ở 4–5 ngày cùng gia đình rất tiện lợi.',
      'Tòa nhà có thẻ từ thang máy an ninh, hồ bơi tầng thượng và phòng gym miễn phí.',
      'Nội thất mới tinh, smart TV có sẵn Netflix, Wi-Fi tốc độ cao làm việc từ xa cực mượt.',
      'Tự check-in nhanh gọn, chủ căn hộ hỗ trợ nhắn tin phản hồi chỉ sau 2 phút.',
    ],
    closers: [
      'Ở căn hộ kiểu này thoải mái hơn hẳn phòng khách sạn chật hẹp.',
      'Giá chia ra đầu người cực kỳ tiết kiệm cho gia đình 4–5 người.',
      'Vị trí ngay dưới chân tòa nhà có siêu thị mini và quán cà phê rất tiện.',
      'Rất hài lòng, nhất định sẽ đặt lại căn hộ này trong chuyến công tác tới.',
    ],
  },
  {
    type: 'guesthouse',
    labelVi: 'Nhà khách tiện nghi',
    stars: [2, 3],
    basePriceRange: [350000, 820000],
    brands: [
      'Nhà Khách Hướng Dương Trung Tâm', 'Nhà Khách Bình An Phố Mới', 'Nhà Khách Thanh Xuân Tiện Nghi', 'Nhà Khách Hoa Biển',
      'Nhà Khách Công Đoàn Du Lịch', 'Nhà Khách Sông Xanh', 'Nhà Khách Mai Vàng Trung Tâm', 'Nhà Khách Đồi Xanh',
      'Nhà Khách Hữu Nghị', 'Nhà Khách Bến Cảng', 'Nhà Khách Phương Nam', 'Nhà Khách Sao Mai',
      'Nhà Khách Ánh Sáng', 'Nhà Khách Hòa Bình', 'Nhà Khách Đại Dương Xanh', 'Nhà Khách Phố Núi',
      'Nhà Khách Thống Nhất', 'Nhà Khách Cố Đô Xanh', 'Nhà Khách Hải Đăng', 'Nhà Khách Ngọc Hà',
      'Nhà Khách Thành Công', 'Nhà Khách Phú Quý', 'Nhà Khách Vạn Xuân', 'Nhà Khách Trường Sơn',
      'Nhà Khách Kim Liên', 'Nhà Khách Hoàng Long', 'Nhà Khách Thái Bình Dương', 'Nhà Khách Sen Hồng',
      'Nhà Khách Minh Châu', 'Nhà Khách Gia Định', 'Nhà Khách An Khang', 'Nhà Khách Lộc Phát',
      'Nhà Khách Tân Tiến', 'Nhà Khách Đồng Tâm', 'Nhà Khách Bạch Mai', 'Nhà Khách Thiên Hương',
      'Nhà Khách Hùng Vương', 'Nhà Khách Quê Hương', 'Nhà Khách Sông Trà', 'Nhà Khách Lam Sơn',
      'Nhà Khách Nam Phương', 'Nhà Khách Bảo An', 'Nhà Khách Việt Thắng', 'Nhà Khách Phượng Hoàng',
      'Nhà Khách Cẩm Tú', 'Nhà Khách Hương Giang', 'Nhà Khách Tây Đô', 'Nhà Khách Nhật Tân',
      'Nhà Khách Đông Đô', 'Nhà Khách Triệu Đô Sạch Đẹp',
    ],
    amenities: ['WIFI', 'PARKING', 'RECEPTION'],
    room1Name: 'Phòng Tiêu Chuẩn 1 Giường Đôi',
    room2Name: 'Phòng Gia Đình 2 Giường Rộng Rãi',
    kitchen: false,
    openers: [
      'Nhà khách sạch sẽ bất ngờ so với mức giá bình dân, ga gối trắng tinh thơm tho.',
      'Vị trí ngay khu trung tâm, bãi đậu xe ô tô rộng rãi miễn phí cực tiện cho đoàn đi xe riêng.',
      'Cô chú lễ tân thân thiện, hỗ trợ giữ hành lý miễn phí và cho thuê xe máy giá mềm.',
      'Điều hòa mát nhanh, nước nóng mạnh, không gian yên tĩnh rất dễ ngủ.',
      'Lựa chọn tiết kiệm cực kỳ hợp lý cho chuyến đi tự túc hoặc công tác ngắn ngày.',
    ],
    closers: [
      'Giá rẻ mà chất lượng phòng ốc ổn áp, không có gì để chê.',
      'Sẽ quay lại ủng hộ mỗi lần đi công tác qua đây.',
      'Phù hợp sinh viên, gia đình muốn tiết kiệm chi phí lưu trú để dành tiền ăn chơi.',
      'Đặt trước trên HuGo Travel có phòng ngay, không lo bị tăng giá cuối tuần.',
    ],
  },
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

  // Fix the 1 NULL accommodationType (HuGo Riverside Hotel -> hotel)
  await client.query(`
    UPDATE places
    SET catalog_metadata = COALESCE(catalog_metadata, '{}'::jsonb) || '{"accommodationType":"hotel"}'::jsonb
    WHERE category = 'hotel' AND (catalog_metadata->>'accommodationType') IS NULL;
  `);

  // Preload shared webp files
  const allAssetNames = [...new Set([...ALL_DEST_PHOTOS, ...INTERIORS])];
  const assetMeta = new Map<string, { storageKey: string; sizeBytes: number; checksum: string }>();
  for (const file of allAssetNames) {
    const bytes = await fs.readFile(path.join(PUBLIC_IMAGES_DIR, file));
    const checksum = crypto.createHash('sha256').update(bytes).digest('hex');
    const fileUuid = detUuid(`shared-webp-acc:${file}`);
    const storageKey = `hotels/${SHARED_OWNER_UUID}/${fileUuid}.webp`;
    const destPath = path.join(MEDIA_DIR, 'hotels', SHARED_OWNER_UUID, `${fileUuid}.webp`);
    await fs.mkdir(path.dirname(destPath), { recursive: true });
    await fs.writeFile(destPath, bytes);
    assetMeta.set(file, { storageKey, sizeBytes: bytes.length, checksum });
  }

  const bizRes = await client.query<{ id: string }>(`SELECT id FROM businesses WHERE type = 'HOTEL' AND status = 'ACTIVE' LIMIT 1`);
  const hotelBiz = bizRes.rows[0]!.id;

  const calStart = new Date('2026-12-16T00:00:00Z');
  const dates60: string[] = Array.from({ length: 60 }, (_, i) =>
    new Date(calStart.getTime() + i * 86400000).toISOString().slice(0, 10)
  );

  const stdPolicies = JSON.stringify({
    general: 'Xuất trình CCCD hoặc Hộ chiếu hợp lệ khi nhận phòng. Giờ yên tĩnh sau 22:00.',
    children: 'Miễn phí cho trẻ em dưới 6 tuổi ngủ chung giường cùng bố mẹ.',
    pets: 'Vui lòng liên hệ trước nếu mang theo thú cưng.',
    smoking: 'Không hút thuốc trong phòng kín.',
  });
  const stdServices = JSON.stringify(['Lễ tân 24/7', 'Dọn phòng mỗi ngày', 'Wi-Fi tốc độ cao', 'Hỗ trợ tư vấn lịch trình']);
  const stdSnapshot = JSON.stringify({ profile: { checkInTime: '14:00:00', checkOutTime: '12:00:00' } });

  const statsAdded: Record<string, { count: number; reviews: number }> = {};

  for (let tIdx = 0; tIdx < TYPE_CONFIGS.length; tIdx++) {
    const cfg = TYPE_CONFIGS[tIdx];
    console.log(`[${tIdx + 1}/${TYPE_CONFIGS.length}] Seeding 50 ${cfg.type} (${cfg.labelVi}) across 12 cities...`);
    let countAdded = 0;
    let reviewsAdded = 0;

    for (let i = 0; i < 50; i++) {
      const dest = DESTINATIONS[(i + tIdx * 2) % DESTINATIONS.length];
      const brand = cfg.brands[i];
      const area = dest.areaTags[i % dest.areaTags.length];
      const name = brand.toLowerCase().includes(dest.city.toLowerCase()) ? brand : `${brand} ${dest.city}`;
      const slug = `hugo-acc50-${cfg.type}-${dest.key}-${slugify(brand)}-${i + 1}`;
      const placeId = detUuid(`acc50:${slug}`);
      const houseNum = String(10 + ((i * 7 + tIdx * 13) % 280));
      const street = dest.streets[(i + tIdx) % dest.streets.length];
      const ward = dest.wards[(i + tIdx) % dest.wards.length];
      const fullAddr = `${houseNum} ${street}, ${ward}, ${dest.district}, ${dest.city}`;
      const angle = ((i * 0.93 + tIdx * 1.1) % (Math.PI * 2));
      const radius = 0.005 + ((i + tIdx) % 6) * 0.0045;
      const lat = Number((dest.lat + Math.sin(angle) * radius).toFixed(6));
      const lng = Number((dest.lng + Math.cos(angle) * radius).toFixed(6));
      const stars = cfg.stars[0] + ((i + tIdx) % (cfg.stars[1] - cfg.stars[0] + 1));
      const priceSpan = cfg.basePriceRange[1] - cfg.basePriceRange[0];
      const price = Math.round((cfg.basePriceRange[0] + ((i * 313 + tIdx * 97) % 100) / 100 * priceSpan) / 50000) * 50000;
      const galleryFiles = [dest.heroFile, ...INTERIORS.slice((i + tIdx) % 3, ((i + tIdx) % 3) + 9)];
      const galleryUrls = galleryFiles.map((f) => `/images/travel/${f}`);
      const revCount = naturalCount(5000 + tIdx * 100 + i);
      const summary = `${cfg.labelVi} ${stars} sao tại khu vực ${area}, ${dest.city} — không gian rộng đẹp, tiện nghi đầy đủ, thuận tiện di chuyển các điểm tham quan nổi tiếng.`;
      const description = `${summary} Tọa lạc tại ${fullAddr}, ${name} được thiết kế chỉn chu phù hợp cho kỳ nghỉ cuối tuần, gia đình hoặc nhóm bạn khám phá ${dest.city}. Đặt phòng nhanh chóng với báo giá minh bạch theo từng đêm trên HuGo Travel.`;
      const highlights = [`${cfg.labelVi} hạng ${stars} sao`, `Gần khu vực ${area} · ${dest.city}`, cfg.kitchen ? 'Có bếp tiện nghi & không gian sinh hoạt chung' : 'Không gian thoáng sáng, dịch vụ lễ tân 24/7', 'Miễn phí Wi-Fi tốc độ cao & bãi đỗ xe'];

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
          JSON.stringify(cfg.amenities), i < 3, JSON.stringify({ accommodationType: cfg.type, source: 'PARTNER_VERIFIED' }),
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

      // 10 approved hotel_media photos
      const captions = [
        'Toàn cảnh khuôn viên', 'Không gian đón tiếp', 'Phòng nghỉ hướng đẹp',
        'Nội thất hiện đại', 'Khu vực thư giãn', 'Phòng rộng rãi',
        'Không gian ăn uống', 'Góc ban công thoáng', 'Khu vực sinh hoạt chung', 'Khung cảnh buổi tối',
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
          [detUuid(`acc50-hm:${slug}:${pos}`), placeId, meta.storageKey, meta.sizeBytes, meta.checksum, pos, `${name} – ${captions[pos]}`]
        );
      }

      const img1 = INTERIORS[(i * 2 + tIdx) % INTERIORS.length];
      const img2 = INTERIORS[(i * 2 + tIdx + 1) % INTERIORS.length];
      const img3 = INTERIORS[(i * 2 + tIdx + 2) % INTERIORS.length];
      const roomSpecs = [
        { key: 'std', rName: cfg.room1Name, area: cfg.type === 'villa' ? 95 : cfg.type === 'guesthouse' ? 24 : 38, beds: [{ type: 'QUEEN', quantity: 1 }], br: cfg.type === 'villa' ? 2 : 1, ba: cfg.type === 'villa' ? 2 : 1, maxO: cfg.type === 'villa' ? 5 : 3, maxA: cfg.type === 'villa' ? 4 : 2, maxC: 2, view: dest.key === 'da-lat' || dest.key === 'sa-pa' ? 'MOUNTAIN' : 'GARDEN', base: price, f1: img1, f2: img2 },
        { key: 'fam', rName: cfg.room2Name, area: cfg.type === 'villa' ? 160 : cfg.type === 'guesthouse' ? 36 : 62, beds: [{ type: 'KING', quantity: 1 }, { type: 'DOUBLE', quantity: 1 }], br: cfg.type === 'villa' ? 4 : 2, ba: cfg.type === 'villa' ? 3 : 2, maxO: cfg.type === 'villa' ? 8 : 5, maxA: cfg.type === 'villa' ? 6 : 4, maxC: 2, view: dest.key === 'da-lat' || dest.key === 'sa-pa' ? 'GARDEN' : 'SEA', base: Math.round((price * 1.4) / 50000) * 50000, f1: img2, f2: img3 },
      ];

      for (const rs of roomSpecs) {
        const roomId = detUuid(`acc50-room:${slug}:${rs.key}`);
        await client.query(
          `INSERT INTO hotel_room_types(
             id, place_id, name, description, area_m2, bedrooms, bathrooms, beds, extra_bed_available,
             max_occupancy, max_adults, max_children, view, balcony, has_window, kitchen, private_bathroom,
             amenities, status
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,true,$9,$10,$11,$12,true,true,$13,true,$14::text[],'ACTIVE')
           ON CONFLICT (id) DO NOTHING`,
          [
            roomId, placeId, rs.rName, `${rs.rName} rộng ${rs.area}m², thoáng sáng và trang bị đầy đủ tiện nghi thiết yếu.`,
            rs.area, rs.br, rs.ba, JSON.stringify(rs.beds), rs.maxO, rs.maxA, rs.maxC, rs.view, cfg.kitchen,
            ['WIFI', 'TV', 'AIR_CONDITIONING', 'REFRIGERATOR', 'SHOWER', 'HAIR_DRYER', 'BALCONY', 'TOWELS', ...(cfg.kitchen ? ['KITCHEN'] : [])],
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
            [detUuid(`acc50-rm:${slug}:${rs.key}:${rmIdx}`), placeId, roomId, meta.storageKey, meta.sizeBytes, meta.checksum, rmIdx, `${name} – ${rs.rName}`]
          );
        }

        const plans = [
          { key: 'std', pName: 'Giá tiêu chuẩn (Không gồm bữa sáng)', amount: rs.base, meal: 'ROOM_ONLY', cancel: { kind: 'NON_REFUNDABLE', cutoffHours: null, terms: 'Không hoàn hủy sau khi xác nhận.' } },
          { key: 'flex', pName: 'Gói linh hoạt (Kèm bữa sáng & Miễn phí hủy)', amount: rs.base + (cfg.type === 'guesthouse' ? 80000 : 200000), meal: 'BREAKFAST_INCLUDED', cancel: { kind: 'FREE_UNTIL_CUTOFF', cutoffHours: 24, terms: 'Miễn phí hủy phòng trước 24 giờ nhận phòng.' } },
        ];
        for (const pl of plans) {
          const rateId = detUuid(`acc50-rate:${slug}:${rs.key}:${pl.key}`);
          await client.query(
            `INSERT INTO hotel_rate_plans(
               id, place_id, room_type_id, name, currency, price_basis, base_amount_vnd,
               valid_from, valid_until, min_nights, max_nights, included_adults, extra_adult_vnd_per_night,
               child_policy, child_bands, meal_plan, cancellation, tax, fees, mandatory_fees_known, status
             ) VALUES ($1,$2,$3,$4,'VND','PER_ROOM_NIGHT',$5,'2026-01-01','2027-12-31',1,30,2,200000,'INCLUDED','[]'::jsonb,$6,$7::jsonb,'{"mode":"INCLUDED","basisPoints":800}'::jsonb,'[]'::jsonb,true,'ACTIVE')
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
           SELECT $1,$2,d::date,8,0,false FROM unnest($3::text[]) AS d
           ON CONFLICT (room_type_id, stay_date) DO NOTHING`,
          [roomId, placeId, dates60]
        );
      }

      // Natural varied reviews (12..57 per property)
      const vals: string[] = [];
      const params: any[] = [];
      let p = 1;
      for (let k = 0; k < revCount; k++) {
        const seed = (6000 + tIdx * 500 + i) * 73 + k * 19;
        const rid = detUuid(`acc50-rev:${placeId}:${k}`);
        const mod = (seed + k * 5) % 20;
        const rating = mod === 0 ? 3 : mod <= 5 ? 4 : 5;
        const opener = cfg.openers[(seed + k) % cfg.openers.length];
        const closer = cfg.closers[(seed * 3 + k) % cfg.closers.length];
        const comment = `${opener} Trải nghiệm tại ${name} rất hài lòng. ${closer}`;
        const daysAgo = 1 + ((seed + k * 9) % 140);
        const createdAt = new Date(Date.now() - daysAgo * 86400000 - k * 2500000).toISOString();
        vals.push(
          `($${p++},'hotel',$${p++},NULL,$${p++},$${p++},$${p++},$${p++},$${p++},$${p++},$${p++},$${p++},'[]'::jsonb,$${p++},'UNVERIFIED','PUBLISHED','CUSTOMER_SUBMISSION','development','{"service":true,"price":true,"location":true,"experience":true}'::jsonb,true,$${p++})`
        );
        params.push(rid, placeId, reviewerName(seed), reviewerAvatar(seed), rating, rating, rating, Math.min(5, rating + (rating < 5 ? 1 : 0)), rating, comment, createdAt, createdAt);
      }
      await client.query(
        `INSERT INTO reviews(
           id, target_type, target_id, user_id, user_name, user_avatar, rating,
           rating_service, rating_price, rating_location, rating_experience, comment, images,
           created_at, verification_status, moderation_status, source, environment,
           criteria_provided, ai_usage_allowed, updated_at
         ) VALUES ${vals.join(',')}
         ON CONFLICT (id) DO NOTHING`,
        params
      );

      countAdded++;
      reviewsAdded += revCount;
    }
    statsAdded[cfg.type] = { count: countAdded, reviews: reviewsAdded };
  }

  // Sync review_count, rating, bayesian_rating + approved_content_version
  console.log('Syncing review counts, ratings, and hotel_profiles versions...');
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
    UPDATE hotel_profiles hp
    SET approved_content_version = hp.content_version
    FROM places p
    WHERE p.id = hp.place_id AND p.status = 'APPROVED' AND hp.approved_content_version IS DISTINCT FROM hp.content_version;
  `);

  await client.query(`ANALYZE;`);

  const dist = await client.query(`
    SELECT COALESCE(catalog_metadata->>'accommodationType', 'NULL') AS acc_type, count(*)::int AS total
    FROM places WHERE category = 'hotel' AND status = 'APPROVED'
    GROUP BY 1 ORDER BY 2 DESC;
  `);

  console.log('ACCOMMODATION SEED COMPLETE:', { statsAdded, distribution: dist.rows });
  await client.end();
}

run().catch((err) => {
  console.error('ACCOMMODATION SEED FAILED:', err);
  process.exit(1);
});
