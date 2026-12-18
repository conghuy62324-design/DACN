import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import dotenv from 'dotenv';
import { Client } from 'pg';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

const MEDIA_DIR = process.env.HOTEL_MEDIA_DIR || path.resolve(process.cwd(), 'storage', 'hotel-media');
const PUBLIC_IMAGES_DIR = path.resolve(process.cwd(), '../frontend/public/images/travel');

function detUuid(key: string): string {
  const h = crypto.createHash('sha256').update('hugo-rich-local-v1:' + key).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

async function copyHotelMedia(sourceFile: string, placeId: string, mediaId: string): Promise<{ storageKey: string; sizeBytes: number; checksum: string }> {
  const srcPath = path.join(PUBLIC_IMAGES_DIR, sourceFile);
  const bytes = await fs.readFile(srcPath);
  const storageKey = `hotels/${placeId}/${mediaId}.webp`;
  const destPath = path.join(MEDIA_DIR, 'hotels', placeId, `${mediaId}.webp`);
  await fs.mkdir(path.dirname(destPath), { recursive: true });
  await fs.writeFile(destPath, bytes);
  const checksum = crypto.createHash('sha256').update(bytes).digest('hex');
  return { storageKey, sizeBytes: bytes.length, checksum };
}

type HotelSpec = {
  slug: string;
  name: string;
  city: string;
  province: string;
  provinceCode: string;
  destinationId: string;
  houseNumber: string;
  streetName: string;
  ward: string;
  district: string;
  lat: number;
  lng: number;
  accommodationType: 'hotel' | 'resort' | 'homestay' | 'villa' | 'apartment';
  stars: number;
  priceFrom: number;
  rating: number;
  reviewCount: number;
  summary: string;
  description: string;
  amenities: string[];
  highlights: string[];
  heroImg: string;
  roomImg1: string;
  roomImg2: string;
  view1: 'SEA' | 'MOUNTAIN' | 'CITY' | 'GARDEN' | 'LAKE' | 'POOL';
  view2: 'SEA' | 'MOUNTAIN' | 'CITY' | 'GARDEN' | 'LAKE' | 'POOL';
  hasPromo?: boolean;
};

const HOTELS: HotelSpec[] = [
  // HUẾ (3 hotels)
  {
    slug: 'la-residence-huong-river-hue',
    name: 'Hương Giang Heritage Hotel & Spa',
    city: 'Huế', province: 'Huế', provinceCode: '46', destinationId: 'destination:hue',
    houseNumber: '51', streetName: 'Lê Lợi', ward: 'Phường Phú Hội', district: 'Quận Thuận Hóa',
    lat: 16.4637, lng: 107.5909, accommodationType: 'hotel', stars: 5, priceFrom: 1850000, rating: 4.8, reviewCount: 142,
    summary: 'Khách sạn 5 sao bên bờ sông Hương với kiến trúc Đông Dương cổ điển và spa thư giãn.',
    description: 'Tọa lạc ngay trung tâm đường Lê Lợi nhìn ra sông Hương thơ mộng, chỉ cách cầu Trường Tiền và Đại Nội Huế vài phút di chuyển.',
    amenities: ['WIFI', 'PARKING', 'POOL'], highlights: ['View sông Hương', 'Hồ bơi nước mặn', 'Gần Đại Nội'],
    heroImg: 'hue-960.webp', roomImg1: 'interior-palace-960.webp', roomImg2: 'interior-royal-960.webp',
    view1: 'CITY', view2: 'GARDEN', hasPromo: true,
  },
  {
    slug: 'imperial-garden-resort-hue',
    name: 'Cố Đô Garden Boutique Resort',
    city: 'Huế', province: 'Huế', provinceCode: '46', destinationId: 'destination:hue',
    houseNumber: '18', streetName: 'Hùng Vương', ward: 'Phường Vĩnh Ninh', district: 'Quận Thuận Hóa',
    lat: 16.4582, lng: 107.5955, accommodationType: 'resort', stars: 4, priceFrom: 1250000, rating: 4.6, reviewCount: 89,
    summary: 'Khu nghỉ dưỡng sân vườn yên tĩnh mang đậm phong cách nhà rường xứ Huế.',
    description: 'Không gian xanh mát với vườn sen, hồ bơi ngoài trời và nhà hàng phục vụ ẩm thực cung đình đặc sắc.',
    amenities: ['WIFI', 'PARKING', 'POOL'], highlights: ['Sân vườn xanh mát', 'Ẩm thực cung đình', 'Bữa sáng buffet'],
    heroImg: 'interior-lobby-960.webp', roomImg1: 'interior-cozy-960.webp', roomImg2: 'interior-aria-02-960.webp',
    view1: 'GARDEN', view2: 'POOL', hasPromo: true,
  },
  {
    slug: 'truong-tien-homestay-hue',
    name: 'An Nhiên Cố Đô Homestay',
    city: 'Huế', province: 'Huế', provinceCode: '46', destinationId: 'destination:hue',
    houseNumber: '24', streetName: 'Nguyễn Công Trứ', ward: 'Phường Phú Hội', district: 'Quận Thuận Hóa',
    lat: 16.4691, lng: 107.5948, accommodationType: 'homestay', stars: 3, priceFrom: 580000, rating: 4.7, reviewCount: 64,
    summary: 'Homestay ấm cúng gần phố đi bộ Huế, phù hợp gia đình và nhóm bạn trẻ.',
    description: 'Phòng rộng rãi ngập ánh nắng, chủ nhà thân thiện hỗ trợ thuê xe máy và gợi ý quán ăn địa phương chuẩn vị Huế.',
    amenities: ['WIFI', 'PARKING'], highlights: ['Gần phố đi bộ', 'Phong cách tối giản', 'Giá hợp lý'],
    heroImg: 'interior-cozy-960.webp', roomImg1: 'interior-modern-960.webp', roomImg2: 'interior-aria-03-960.webp',
    view1: 'CITY', view2: 'GARDEN',
  },

  // ĐÀ NẴNG (2 hotels)
  {
    slug: 'my-khe-oceanfront-resort-danang',
    name: 'Mỹ Khê Oceanfront Resort & Suites',
    city: 'Đà Nẵng', province: 'Đà Nẵng', provinceCode: '48', destinationId: 'destination:da-nang',
    houseNumber: '216', streetName: 'Võ Nguyên Giáp', ward: 'Phường Phước Mỹ', district: 'Quận Sơn Trà',
    lat: 16.0614, lng: 108.2462, accommodationType: 'resort', stars: 5, priceFrom: 2200000, rating: 4.8, reviewCount: 215,
    summary: 'Khu nghỉ dưỡng 5 sao mặt biển Mỹ Khê với hồ bơi vô cực tầng thượng ngắm bình minh.',
    description: 'Sở hữu tầm nhìn trực diện bãi biển Mỹ Khê, đầy đủ tiện nghi cao cấp, phòng tập gym, spa và nhà hàng hải sản tươi sống.',
    amenities: ['WIFI', 'PARKING', 'POOL'], highlights: ['Mặt biển Mỹ Khê', 'Hồ bơi vô cực', 'Sky Bar'],
    heroImg: 'da-nang-960.webp', roomImg1: 'interior-aria-04-960.webp', roomImg2: 'interior-london-960.webp',
    view1: 'SEA', view2: 'POOL', hasPromo: true,
  },
  {
    slug: 'han-river-boutique-hotel-danang',
    name: 'Sông Hàn Boutique Hotel Đà Nẵng',
    city: 'Đà Nẵng', province: 'Đà Nẵng', provinceCode: '48', destinationId: 'destination:da-nang',
    houseNumber: '88', streetName: 'Trần Phú', ward: 'Phường Hải Châu 1', district: 'Quận Hải Châu',
    lat: 16.0685, lng: 108.2234, accommodationType: 'hotel', stars: 4, priceFrom: 1050000, rating: 4.5, reviewCount: 112,
    summary: 'Khách sạn 4 sao ngay trung tâm Hải Châu, đi bộ ra Cầu Rồng và chợ Hàn.',
    description: 'Thiết kế hiện đại, phòng hướng sông Hàn xem cầu Rồng phun lửa cuối tuần, kèm bữa sáng tự chọn đa dạng.',
    amenities: ['WIFI', 'PARKING'], highlights: ['Gần Cầu Rồng', 'Trung tâm Hải Châu', 'Phòng hướng sông'],
    heroImg: 'interior-modern-960.webp', roomImg1: 'interior-drake-960.webp', roomImg2: 'interior-riff-960.webp',
    view1: 'CITY', view2: 'CITY',
  },

  // HỘI AN (2 hotels)
  {
    slug: 'hoai-river-lantern-resort-hoian',
    name: 'Sông Hoài Lantern Boutique Resort',
    city: 'Hội An', province: 'Đà Nẵng', provinceCode: '48', destinationId: 'destination:hoi-an',
    houseNumber: '36', streetName: 'Nguyễn Phúc Chu', ward: 'Phường Minh An', district: 'Thành phố Hội An',
    lat: 15.8762, lng: 108.3254, accommodationType: 'resort', stars: 4, priceFrom: 1450000, rating: 4.9, reviewCount: 178,
    summary: 'Resort ven sông Hoài cách Chùa Cầu chỉ 3 phút đi bộ, tặng xe đạp dạo phố cổ.',
    description: 'Kiến trúc tường vàng mái ngói rêu phong hòa quyện tiện nghi hiện đại, có hồ bơi giữa vườn nhiệt đới.',
    amenities: ['WIFI', 'PARKING', 'POOL'], highlights: ['Ven sông Hoài', 'Miễn phí xe đạp', 'Gần Phố Cổ'],
    heroImg: 'hoi-an-960.webp', roomImg1: 'interior-royal-960.webp', roomImg2: 'interior-cozy-960.webp',
    view1: 'GARDEN', view2: 'POOL', hasPromo: true,
  },
  {
    slug: 'an-bang-beach-villa-hoian',
    name: 'An Bàng Seaside Villa Hội An',
    city: 'Hội An', province: 'Đà Nẵng', provinceCode: '48', destinationId: 'destination:hoi-an',
    houseNumber: '12', streetName: 'Hai Bà Trưng', ward: 'Phường Cẩm An', district: 'Thành phố Hội An',
    lat: 15.9136, lng: 108.3401, accommodationType: 'villa', stars: 4, priceFrom: 1750000, rating: 4.7, reviewCount: 95,
    summary: 'Biệt thự nghỉ dưỡng gần biển An Bàng có hồ bơi riêng và sân vườn BBQ.',
    description: 'Lựa chọn lý tưởng cho gia đình muốn kết hợp nghỉ biển yên tĩnh và tham quan phố cổ Hội An buổi tối.',
    amenities: ['WIFI', 'PARKING', 'POOL'], highlights: ['Gần biển An Bàng', 'Hồ bơi riêng', 'Sân vườn BBQ'],
    heroImg: 'interior-aria-09-960.webp', roomImg1: 'interior-aria-02-960.webp', roomImg2: 'interior-palace-960.webp',
    view1: 'SEA', view2: 'GARDEN',
  },

  // ĐÀ LẠT (2 hotels)
  {
    slug: 'xuan-huong-pine-hotel-dalat',
    name: 'Đồi Thông Xuân Hương Boutique Hotel',
    city: 'Đà Lạt', province: 'Lâm Đồng', provinceCode: '68', destinationId: 'destination:da-lat',
    houseNumber: '15', streetName: 'Trần Quốc Toản', ward: 'Phường 1', district: 'Thành phố Đà Lạt',
    lat: 11.9412, lng: 108.4419, accommodationType: 'hotel', stars: 4, priceFrom: 1350000, rating: 4.8, reviewCount: 163,
    summary: 'Khách sạn phong cách châu Âu nhìn thẳng ra Hồ Xuân Hương và rừng thông.',
    description: 'Chỉ cách chợ đêm Đà Lạt 5 phút tản bộ, phòng có ban công đón sương sớm và lò sưởi ấm áp.',
    amenities: ['WIFI', 'PARKING'], highlights: ['View Hồ Xuân Hương', 'Kiến trúc Pháp', 'Gần chợ Đà Lạt'],
    heroImg: 'da-lat-lake-960.webp', roomImg1: 'interior-drake-960.webp', roomImg2: 'interior-cozy-960.webp',
    view1: 'LAKE', view2: 'MOUNTAIN', hasPromo: true,
  },
  {
    slug: 'thung-lung-suong-homestay-dalat',
    name: 'Thung Lũng Sương Villa & Homestay',
    city: 'Đà Lạt', province: 'Lâm Đồng', provinceCode: '68', destinationId: 'destination:da-lat',
    houseNumber: '42', streetName: 'Đặng Thái Thân', ward: 'Phường 3', district: 'Thành phố Đà Lạt',
    lat: 11.9285, lng: 108.4481, accommodationType: 'homestay', stars: 3, priceFrom: 750000, rating: 4.7, reviewCount: 104,
    summary: 'Homestay gỗ giữa đồi thông view thung lũng săn mây cực đẹp tại Đà Lạt.',
    description: 'Tích hợp quán cà phê sân vườn, khu nướng BBQ buổi tối và góc ngắm hoàng hôn triệu đô.',
    amenities: ['WIFI', 'PARKING'], highlights: ['View thung lũng', 'Sân vườn BBQ', 'Săn mây buổi sáng'],
    heroImg: 'interior-cozy-960.webp', roomImg1: 'interior-aria-03-960.webp', roomImg2: 'interior-modern-960.webp',
    view1: 'MOUNTAIN', view2: 'GARDEN',
  },

  // PHÚ QUỐC (2 hotels)
  {
    slug: 'sunset-pearl-resort-phuquoc',
    name: 'Ngọc Biển Sunset Resort Phú Quốc',
    city: 'Phú Quốc', province: 'An Giang', provinceCode: '91', destinationId: 'destination:phu-quoc',
    houseNumber: '118', streetName: 'Trần Hưng Đạo', ward: 'Phường Dương Đông', district: 'Thành phố Phú Quốc',
    lat: 10.1932, lng: 103.9634, accommodationType: 'resort', stars: 5, priceFrom: 2650000, rating: 4.9, reviewCount: 230,
    summary: 'Resort 5 sao bãi biển riêng ngắm hoàng hôn đẹp nhất đảo ngọc Phú Quốc.',
    description: 'Bungalow hướng biển, hồ bơi tràn bờ sát cát, đưa đón sân bay miễn phí và nhà hàng hải sản ven biển.',
    amenities: ['WIFI', 'PARKING', 'POOL'], highlights: ['Bãi biển riêng', 'Ngắm hoàng hôn', 'Đưa đón sân bay'],
    heroImg: 'phu-quoc-960.webp', roomImg1: 'interior-palace-960.webp', roomImg2: 'interior-aria-09-960.webp',
    view1: 'SEA', view2: 'POOL', hasPromo: true,
  },

  // HÀ NỘI (2 hotels)
  {
    slug: 'hoan-kiem-heritage-hotel-hanoi',
    name: 'Hoàn Kiếm Heritage Boutique Hotel',
    city: 'Hà Nội', province: 'Hà Nội', provinceCode: '01', destinationId: 'destination:ha-noi',
    houseNumber: '28', streetName: 'Hàng Trống', ward: 'Phường Hàng Trống', district: 'Quận Hoàn Kiếm',
    lat: 21.0289, lng: 105.8502, accommodationType: 'hotel', stars: 4, priceFrom: 1550000, rating: 4.7, reviewCount: 185,
    summary: 'Khách sạn boutique ngay trung tâm Phố Cổ, cách Hồ Gươm chỉ 2 phút đi bộ.',
    description: 'Kết hợp nét thanh lịch Hà Nội xưa và tiện nghi chuẩn 4 sao, có rooftop bar ngắm toàn cảnh Hồ Hoàn Kiếm.',
    amenities: ['WIFI', 'PARKING'], highlights: ['Trung tâm Phố Cổ', 'Gần Hồ Hoàn Kiếm', 'Rooftop Bar'],
    heroImg: 'ha-noi-960.webp', roomImg1: 'interior-london-960.webp', roomImg2: 'interior-royal-960.webp',
    view1: 'CITY', view2: 'LAKE', hasPromo: true,
  },

  // TP. HỒ CHÍ MINH (1 hotel)
  {
    slug: 'saigon-skyline-hotel-hcm',
    name: 'Sài Gòn Skyline Suites & Hotel',
    city: 'Thành phố Hồ Chí Minh', province: 'Hồ Chí Minh', provinceCode: '79', destinationId: 'destination:ho-chi-minh',
    houseNumber: '72', streetName: 'Lê Thánh Tôn', ward: 'Phường Bến Nghé', district: 'Quận 1',
    lat: 10.7781, lng: 106.7019, accommodationType: 'hotel', stars: 5, priceFrom: 2100000, rating: 4.7, reviewCount: 198,
    summary: 'Khách sạn 5 sao Quận 1 ngay cạnh Nhà hát Thành phố và phố đi bộ Nguyễn Huệ.',
    description: 'Phòng suite kính tràn viền ngắm toàn cảnh trung tâm Sài Gòn về đêm, hồ bơi tầng thượng và phòng gym 24/7.',
    amenities: ['WIFI', 'PARKING', 'POOL'], highlights: ['Trung tâm Quận 1', 'Hồ bơi tầng thượng', 'Gần phố đi bộ'],
    heroImg: 'ho-chi-minh-960.webp', roomImg1: 'interior-modern-960.webp', roomImg2: 'interior-aria-04-960.webp',
    view1: 'CITY', view2: 'POOL',
  },

  // NHA TRANG (1 hotel)
  {
    slug: 'tran-phu-bay-resort-nhatrang',
    name: 'Vịnh Xanh Nha Trang Beach Hotel',
    city: 'Nha Trang', province: 'Khánh Hòa', provinceCode: '56', destinationId: 'destination:nha-trang',
    houseNumber: '64', streetName: 'Trần Phú', ward: 'Phường Lộc Thọ', district: 'Thành phố Nha Trang',
    lat: 12.2388, lng: 109.1967, accommodationType: 'hotel', stars: 5, priceFrom: 1650000, rating: 4.6, reviewCount: 154,
    summary: 'Khách sạn mặt đường Trần Phú với tầm nhìn toàn cảnh vịnh Nha Trang xanh biếc.',
    description: 'Tất cả phòng đều có ban công hướng biển, bãi tắm ngay trước mặt và hồ bơi vô cực tầng 20.',
    amenities: ['WIFI', 'PARKING', 'POOL'], highlights: ['Ban công hướng biển', 'Mặt đường Trần Phú', 'Buffet sáng'],
    heroImg: 'nha-trang-960.webp', roomImg1: 'interior-aria-02-960.webp', roomImg2: 'interior-riff-960.webp',
    view1: 'SEA', view2: 'SEA', hasPromo: true,
  },

  // HẠ LONG (1 hotel)
  {
    slug: 'bai-chay-bayview-hotel-halong',
    name: 'Hạ Long Bayview Grand Hotel',
    city: 'Hạ Long', province: 'Quảng Ninh', provinceCode: '22', destinationId: 'destination:ha-long',
    houseNumber: '10', streetName: 'Hạ Long', ward: 'Phường Bãi Cháy', district: 'Thành phố Hạ Long',
    lat: 20.9517, lng: 107.0448, accommodationType: 'hotel', stars: 5, priceFrom: 1790000, rating: 4.7, reviewCount: 127,
    summary: 'Khách sạn 5 sao ngắm trọn Vịnh Hạ Long, gần cảng tàu du lịch và Sun World.',
    description: 'Không gian sang trọng, thuận tiện khởi hành tour du thuyền vịnh di sản, có hồ bơi bốn mùa trong nhà.',
    amenities: ['WIFI', 'PARKING', 'POOL'], highlights: ['View Vịnh Hạ Long', 'Gần cảng du thuyền', 'Hồ bơi bốn mùa'],
    heroImg: 'ha-long-960.webp', roomImg1: 'interior-palace-960.webp', roomImg2: 'interior-lobby-960.webp',
    view1: 'SEA', view2: 'CITY',
  },

  // SA PA (1 hotel)
  {
    slug: 'muong-hoa-cloud-resort-sapa',
    name: 'Mường Hoa Cloud Retreat Sa Pa',
    city: 'Sa Pa', province: 'Lào Cai', provinceCode: '15', destinationId: 'destination:sa-pa',
    houseNumber: '09', streetName: 'Mường Hoa', ward: 'Phường Cầu Mây', district: 'Thị xã Sa Pa',
    lat: 22.3324, lng: 103.8452, accommodationType: 'resort', stars: 4, priceFrom: 1480000, rating: 4.8, reviewCount: 138,
    summary: 'Khu nghỉ dưỡng nhìn ra thung lũng Mường Hoa và dãy Hoàng Liên Sơn hùng vĩ.',
    description: 'Bungalow kính ngắm mây trôi ngay từ giường ngủ, có dịch vụ tắm lá thuốc Dao Đỏ và ẩm thực Tây Bắc.',
    amenities: ['WIFI', 'PARKING', 'POOL'], highlights: ['View thung lũng Mường Hoa', 'Tắm lá Dao Đỏ', 'Săn mây'],
    heroImg: 'sa-pa-960.webp', roomImg1: 'interior-cozy-960.webp', roomImg2: 'interior-drake-960.webp',
    view1: 'MOUNTAIN', view2: 'MOUNTAIN',
  },

  // VŨNG TÀU (1 hotel)
  {
    slug: 'bai-sau-coast-apartment-vungtau',
    name: 'Bãi Sau Oceanview Residence Vũng Tàu',
    city: 'Vũng Tàu', province: 'Hồ Chí Minh', provinceCode: '79', destinationId: 'destination:vung-tau',
    houseNumber: '155', streetName: 'Thùy Vân', ward: 'Phường Thắng Tam', district: 'Thành phố Vũng Tàu',
    lat: 10.3419, lng: 107.0954, accommodationType: 'apartment', stars: 4, priceFrom: 1150000, rating: 4.6, reviewCount: 91,
    summary: 'Căn hộ du lịch cao cấp mặt biển Bãi Sau, đầy đủ bếp nấu cho gia đình.',
    description: 'Không gian thoáng đãng 2 phòng ngủ hướng biển, hồ bơi tràn bờ tầng thượng và bãi đỗ xe miễn phí.',
    amenities: ['WIFI', 'PARKING', 'POOL'], highlights: ['Mặt biển Bãi Sau', 'Có bếp riêng', 'Phù hợp gia đình'],
    heroImg: 'vung-tau-960.webp', roomImg1: 'interior-modern-960.webp', roomImg2: 'interior-aria-03-960.webp',
    view1: 'SEA', view2: 'CITY',
  },

  // QUY NHƠN (1 hotel)
  {
    slug: 'ky-co-emerald-resort-quynhon',
    name: 'Kỳ Co Emerald Coast Resort Quy Nhơn',
    city: 'Quy Nhơn', province: 'Gia Lai', provinceCode: '52', destinationId: 'destination:quy-nhon',
    houseNumber: '02', streetName: 'An Dương Vương', ward: 'Phường Nguyễn Văn Cừ', district: 'Thành phố Quy Nhơn',
    lat: 13.7591, lng: 109.2185, accommodationType: 'resort', stars: 4, priceFrom: 1390000, rating: 4.7, reviewCount: 84,
    summary: 'Resort ven biển Quy Nhơn yên bình với bãi cát vàng và nước biển trong vắt.',
    description: 'Thuận tiện đi Eo Gió – Kỳ Co, phòng hướng biển rộng rãi cùng nhà hàng hải sản địa phương tươi ngon.',
    amenities: ['WIFI', 'PARKING', 'POOL'], highlights: ['Ven biển Quy Nhơn', 'Gần Eo Gió - Kỳ Co', 'Hồ bơi ngoài trời'],
    heroImg: 'quy-nhon-coast-960.webp', roomImg1: 'interior-aria-04-960.webp', roomImg2: 'interior-riff-960.webp',
    view1: 'SEA', view2: 'GARDEN',
  },
];

const RESTAURANTS = [
  { slug: 'nha-hang-cung-dinh-hue', name: 'Nhà Hàng Ẩm Thực Cung Đình Huế', city: 'Huế', province: 'Huế', address: '03 Lê Lợi, Phường Vĩnh Ninh, Huế', lat: 16.4622, lng: 107.5887, priceFrom: 250000, rating: 4.8, reviewCount: 156, cuisines: ['vietnamese', 'local'], summary: 'Thưởng thức cơm cung đình, bánh bèo nậm lọc và chè Huế trong không gian nhà rường cổ.', heroImage: '/images/travel/hue-960.webp', highlights: ['Ẩm thực cung đình', 'Nhã nhạc Huế', 'Không gian nhà rường'], amenities: ['Wi-Fi', 'Điều hòa', 'Bãi đỗ xe'] },
  { slug: 'bun-bo-ba-tuyet-hue', name: 'Quán Bún Bò & Đặc Sản Cố Đô', city: 'Huế', province: 'Huế', address: '47 Nguyễn Công Trứ, Phú Hội, Huế', lat: 16.4685, lng: 107.5951, priceFrom: 65000, rating: 4.7, reviewCount: 210, cuisines: ['vietnamese', 'local'], summary: 'Hương vị bún bò Huế gia truyền nước dùng đậm đà mắm ruốc thơm nồng.', heroImage: '/images/travel/interior-cozy-960.webp', highlights: ['Bún bò Huế chuẩn vị', 'Phục vụ nhanh', 'Giá bình dân'], amenities: ['Wi-Fi', 'Điều hòa'] },
  { slug: 'hai-san-be-man-danang', name: 'Hải Sản Tươi Sống Mỹ Khê Đà Nẵng', city: 'Đà Nẵng', province: 'Đà Nẵng', address: 'Lô 8 Võ Nguyên Giáp, Sơn Trà, Đà Nẵng', lat: 16.0718, lng: 108.2458, priceFrom: 320000, rating: 4.7, reviewCount: 312, cuisines: ['seafood', 'local'], summary: 'Hải sản tươi sống chọn tại bể, chế biến đậm đà hương vị biển miền Trung.', heroImage: '/images/travel/da-nang-960.webp', highlights: ['Hải sản sống tại bể', 'View biển Mỹ Khê', 'Phù hợp nhóm đông'], amenities: ['Wi-Fi', 'Bãi đỗ xe'] },
  { slug: 'mi-quang-bep-que-danang', name: 'Bếp Quê Mì Quảng & Bánh Tráng Cuốn', city: 'Đà Nẵng', province: 'Đà Nẵng', address: '124 Hải Phòng, Hải Châu, Đà Nẵng', lat: 16.0725, lng: 108.2156, priceFrom: 85000, rating: 4.6, reviewCount: 145, cuisines: ['vietnamese', 'local'], summary: 'Mì Quảng ếch, bánh tráng cuốn thịt heo hai đầu da đặc sản trứ danh Đà Nẵng.', heroImage: '/images/travel/interior-modern-960.webp', highlights: ['Mì Quảng ếch', 'Bánh tráng thịt heo', 'Rau sống Trà Quế'], amenities: ['Wi-Fi', 'Điều hòa'] },
  { slug: 'cao-lau-pho-co-hoian', name: 'Nhà Hàng Cao Lầu & Cơm Gà Phố Hội', city: 'Hội An', province: 'Đà Nẵng', address: '26 Thái Phiên, Minh An, Hội An', lat: 15.8794, lng: 108.3271, priceFrom: 120000, rating: 4.8, reviewCount: 240, cuisines: ['vietnamese', 'local'], summary: 'Không gian nhà cổ đèn lồng phục vụ cao lầu, hoành thánh chiên và cơm gà Hội An.', heroImage: '/images/travel/hoi-an-960.webp', highlights: ['Cao lầu chính gốc', 'Không gian phố cổ', 'Đèn lồng rực rỡ'], amenities: ['Wi-Fi', 'Điều hòa'] },
  { slug: 'bep-chay-sen-hoian', name: 'Nhà Hàng Chay Vườn Sen Hội An', city: 'Hội An', province: 'Đà Nẵng', address: '82 Phan Châu Trinh, Hội An', lat: 15.8788, lng: 108.3262, priceFrom: 140000, rating: 4.8, reviewCount: 98, cuisines: ['vegetarian', 'vietnamese'], summary: 'Thực đơn chay thanh đạm từ rau hữu cơ làng Trà Quế trong không gian tĩnh lặng.', heroImage: '/images/travel/interior-royal-960.webp', highlights: ['Rau hữu cơ Trà Quế', 'Thực đơn chay tinh tế', 'Không gian yên tĩnh'], amenities: ['Wi-Fi', 'Điều hòa'] },
  { slug: 'lau-ga-la-e-dalat', name: 'Quán Lẩu Gà Lá É & Nướng Đồi Thông', city: 'Đà Lạt', province: 'Lâm Đồng', address: '15 Ba Tháng Tư, Phường 3, Đà Lạt', lat: 11.9334, lng: 108.4452, priceFrom: 180000, rating: 4.7, reviewCount: 278, cuisines: ['bbq_hotpot', 'local'], summary: 'Lẩu gà lá é thơm cay ấm bụng cùng các món nướng than hoa giữa tiết trời se lạnh.', heroImage: '/images/travel/da-lat-lake-960.webp', highlights: ['Lẩu gà lá é', 'Nướng than hoa', 'View rừng thông'], amenities: ['Wi-Fi', 'Bãi đỗ xe'] },
  { slug: 'nha-hang-vuon-hoa-dalat', name: 'Nhà Hàng Gia Đình Vườn Hoa Đà Lạt', city: 'Đà Lạt', province: 'Lâm Đồng', address: '08 Trần Hưng Đạo, Phường 10, Đà Lạt', lat: 11.9389, lng: 108.4545, priceFrom: 220000, rating: 4.6, reviewCount: 112, cuisines: ['family', 'vietnamese'], summary: 'Cơm niêu Đà Lạt, rau củ tươi hái tại vườn và atiso hầm giò heo bổ dưỡng.', heroImage: '/images/travel/interior-drake-960.webp', highlights: ['Rau củ tươi Đà Lạt', 'Không gian biệt thự', 'Phù hợp gia đình'], amenities: ['Wi-Fi', 'Bãi đỗ xe'] },
  { slug: 'bun-quay-hai-san-phuquoc', name: 'Nhà Hàng Hải Sản & Gỏi Cá Trích Phú Quốc', city: 'Phú Quốc', province: 'An Giang', address: '90 Trần Hưng Đạo, Dương Đông, Phú Quốc', lat: 10.2054, lng: 103.9612, priceFrom: 280000, rating: 4.8, reviewCount: 189, cuisines: ['seafood', 'local'], summary: 'Gỏi cá trích cuốn bánh tráng, nhum nướng mỡ hành và ghẹ Hàm Ninh hấp bia.', heroImage: '/images/travel/phu-quoc-960.webp', highlights: ['Gỏi cá trích', 'Ghẹ Hàm Ninh', 'View biển hoàng hôn'], amenities: ['Wi-Fi', 'Bãi đỗ xe'] },
  { slug: 'cha-ca-pho-co-hanoi', name: 'Nhà Hàng Chả Cá Lã Vọng Phố Cổ', city: 'Hà Nội', province: 'Hà Nội', address: '14 Chả Cá, Hoàn Kiếm, Hà Nội', lat: 21.0352, lng: 105.8498, priceFrom: 210000, rating: 4.8, reviewCount: 345, cuisines: ['vietnamese', 'local'], summary: 'Chả cá lăng nướng than hoa ăn kèm thì là, hành hoa và mắm tôm đánh bông.', heroImage: '/images/travel/ha-noi-960.webp', highlights: ['Chả cá lăng truyền thống', 'Kiến trúc Hà Nội xưa', 'Trung tâm Phố Cổ'], amenities: ['Wi-Fi', 'Điều hòa'] },
  { slug: 'bep-sai-gon-quan-1', name: 'Bếp Sài Gòn Contemporary Dining', city: 'Thành phố Hồ Chí Minh', province: 'Hồ Chí Minh', address: '45 Lý Tự Trọng, Bến Nghé, Quận 1, TP.HCM', lat: 10.7768, lng: 106.7011, priceFrom: 350000, rating: 4.7, reviewCount: 224, cuisines: ['family', 'international', 'vietnamese'], summary: 'Ẩm thực Việt Nam hiện đại kết hợp rượu vang trong không gian sang trọng Quận 1.', heroImage: '/images/travel/ho-chi-minh-960.webp', highlights: ['Ẩm thực Việt hiện đại', 'Không gian sang trọng', 'Phục vụ chuyên nghiệp'], amenities: ['Wi-Fi', 'Điều hòa', 'Bãi đỗ xe'] },
  { slug: 'hai-san-vinh-xanh-nhatrang', name: 'Nhà Hàng Hải Sản Làng Chài Nha Trang', city: 'Nha Trang', province: 'Khánh Hòa', address: '112 Phạm Văn Đồng, Nha Trang', lat: 12.2741, lng: 109.2015, priceFrom: 290000, rating: 4.6, reviewCount: 168, cuisines: ['seafood', 'bbq_hotpot'], summary: 'Tôm hùm nướng phô mai, ốc hương rang muối và lẩu cá bớp tươi ngon bên vịnh biển.', heroImage: '/images/travel/nha-trang-960.webp', highlights: ['Tôm hùm Bình Ba', 'Sát bờ biển', 'Không gian mở'], amenities: ['Wi-Fi', 'Bãi đỗ xe'] },
  { slug: 'hai-san-cha-muc-halong', name: 'Nhà Hàng Chả Mực & Hải Sản Vịnh Hạ Long', city: 'Hạ Long', province: 'Quảng Ninh', address: '18 Bãi Cháy, Thành phố Hạ Long', lat: 20.9542, lng: 107.0491, priceFrom: 310000, rating: 4.7, reviewCount: 134, cuisines: ['seafood', 'local'], summary: 'Chả mực giã tay Hạ Long, bề bề rang muối và sá sùng xào cần tỏi đặc sản Quảng Ninh.', heroImage: '/images/travel/ha-long-960.webp', highlights: ['Chả mực giã tay', 'View Vịnh Hạ Long', 'Phòng VIP gia đình'], amenities: ['Wi-Fi', 'Điều hòa', 'Bãi đỗ xe'] },
  { slug: 'ca-hoi-tay-bac-sapa', name: 'Nhà Hàng Cá Hồi & Thắng Cố Sa Pa', city: 'Sa Pa', province: 'Lào Cai', address: '22 Xuân Viên, Thị xã Sa Pa', lat: 22.3362, lng: 103.8435, priceFrom: 240000, rating: 4.7, reviewCount: 147, cuisines: ['bbq_hotpot', 'local'], summary: 'Lẩu cá tầm, gỏi cá hồi tươi sống Sa Pa và lợn cắp nách nướng mắc khén.', heroImage: '/images/travel/sa-pa-960.webp', highlights: ['Cá hồi tươi Sa Pa', 'Gia vị mắc khén', 'Không gian ấm cúng'], amenities: ['Wi-Fi', 'Bãi đỗ xe'] },
  { slug: 'banh-xeo-hai-san-quynhon', name: 'Quán Hải Sản & Bánh Xèo Tôm Nhảy Quy Nhơn', city: 'Quy Nhơn', province: 'Gia Lai', address: '19 Diên Hồng, Quy Nhơn', lat: 13.7745, lng: 109.2238, priceFrom: 110000, rating: 4.8, reviewCount: 172, cuisines: ['seafood', 'local'], summary: 'Bánh xèo tôm nhảy giòn rụm, bún chả cá Quy Nhơn và hải sản tươi đánh bắt trong ngày.', heroImage: '/images/travel/quy-nhon-coast-960.webp', highlights: ['Bánh xèo tôm nhảy', 'Bún chả cá', 'Đậm vị xứ Nẫu'], amenities: ['Wi-Fi', 'Điều hòa'] },
];

const EXTRA_ATTRACTIONS = [
  { slug: 'dai-noi-hue', name: 'Đại Nội Huế (Hoàng Thành)', city: 'Huế', province: 'Huế', address: 'Đường 23 Tháng 8, Phường Thuận Hòa, Huế', lat: 16.4698, lng: 107.5784, priceFrom: 200000, rating: 4.9, reviewCount: 520, duration: '3 giờ', summary: 'Quần thể di tích Cố đô Huế - Di sản Văn hóa Thế giới UNESCO với Ngọ Môn, Điện Thái Hòa.', heroImage: '/images/travel/hue-960.webp', highlights: ['Di sản UNESCO', 'Kiến trúc cung đình', 'Ngọ Môn & Điện Thái Hòa'] },
  { slug: 'chua-thien-mu-hue', name: 'Chùa Thiên Mụ', city: 'Huế', province: 'Huế', address: 'Đồi Hà Khê, Phường Kim Long, Huế', lat: 16.4533, lng: 107.5453, priceFrom: 0, rating: 4.8, reviewCount: 410, duration: '1.5 giờ', summary: 'Ngôi chùa cổ linh thiêng biểu tượng của xứ Huế với tháp Phước Duyên 7 tầng bên sông Hương.', heroImage: '/images/travel/hue-960.webp', highlights: ['Tháp Phước Duyên', 'Ngắm hoàng hôn sông Hương', 'Miễn phí vào cửa'] },
  { slug: 'lang-khai-dinh-hue', name: 'Lăng Vua Khải Định', city: 'Huế', province: 'Huế', address: 'Xã Thủy Bằng, Thành phố Huế', lat: 16.3991, lng: 107.5902, priceFrom: 150000, rating: 4.8, reviewCount: 330, duration: '1.5 giờ', summary: 'Công trình kiến trúc giao thoa Á – Âu tinh xảo bậc nhất với nghệ thuật khảm sành sứ độc đáo.', heroImage: '/images/travel/hue-960.webp', highlights: ['Khảm sành sứ tinh xảo', 'Kiến trúc Á - Âu', 'Toàn cảnh núi Châu Chữ'] },
  { slug: 'thap-ba-ponagar-nhatrang', name: 'Tháp Bà Po Nagar Nha Trang', city: 'Nha Trang', province: 'Khánh Hòa', address: '61 Hai Tháng Tư, Vĩnh Phước, Nha Trang', lat: 12.2654, lng: 109.1955, priceFrom: 30000, rating: 4.7, reviewCount: 390, duration: '1.5 giờ', summary: 'Quần thể đền tháp Chăm Pa cổ kính từ thế kỷ VIII nhìn ra cửa sông Cái thơ mộng.', heroImage: '/images/travel/nha-trang-960.webp', highlights: ['Kiến trúc Chăm Pa', 'View sông Cái', 'Múa Chăm truyền thống'] },
  { slug: 'dao-hon-mun-nhatrang', name: 'Khu Bảo Tồn Biển Hòn Mun', city: 'Nha Trang', province: 'Khánh Hòa', address: 'Vịnh Nha Trang, Khánh Hòa', lat: 12.1674, lng: 109.3036, priceFrom: 150000, rating: 4.8, reviewCount: 280, duration: '4 giờ', summary: 'Thiên đường lặn ngắm san hô rực rỡ bậc nhất Việt Nam với làn nước trong vắt.', heroImage: '/images/travel/nha-trang-960.webp', highlights: ['Lặn ngắm san hô', 'Nước biển trong xanh', 'Tàu đáy kính'] },
  { slug: 'vinh-ha-long-hang-sung-sot', name: 'Hang Sửng Sốt – Vịnh Hạ Long', city: 'Hạ Long', province: 'Quảng Ninh', address: 'Đảo Bồ Hòn, Vịnh Hạ Long, Quảng Ninh', lat: 20.8442, lng: 107.0947, priceFrom: 290000, rating: 4.9, reviewCount: 640, duration: '3 giờ', summary: 'Hang động rộng và đẹp bậc nhất trên Vịnh Hạ Long với hệ thống nhũ đá kỳ ảo.', heroImage: '/images/travel/ha-long-960.webp', highlights: ['Di sản Thiên nhiên Thế giới', 'Nhũ đá kỳ ảo', 'Du thuyền vịnh'] },
  { slug: 'dao-ti-top-halong', name: 'Đảo Ti Tốp Hạ Long', city: 'Hạ Long', province: 'Quảng Ninh', address: 'Vịnh Hạ Long, Quảng Ninh', lat: 20.8583, lng: 107.0819, priceFrom: 290000, rating: 4.8, reviewCount: 410, duration: '2 giờ', summary: 'Bãi tắm hình vầng trăng khuyết và đỉnh ngắm toàn cảnh 360 độ Vịnh Hạ Long ngoạn mục.', heroImage: '/images/travel/ha-long-960.webp', highlights: ['Ngắm toàn cảnh 360°', 'Bãi tắm cát trắng', 'Chèo kayak'] },
  { slug: 'dinh-doc-lap-hcm', name: 'Dinh Độc Lập (Hội Trường Thống Nhất)', city: 'Thành phố Hồ Chí Minh', province: 'Hồ Chí Minh', address: '135 Nam Kỳ Khởi Nghĩa, Quận 1, TP.HCM', lat: 10.777, lng: 106.6953, priceFrom: 65000, rating: 4.8, reviewCount: 580, duration: '2 giờ', summary: 'Di tích lịch sử quốc gia đặc biệt mang kiến trúc hiện đại giữa khuôn viên cây xanh rộng lớn.', heroImage: '/images/travel/ho-chi-minh-960.webp', highlights: ['Di tích lịch sử', 'Kiến trúc biểu tượng', 'Trung tâm Quận 1'] },
  { slug: 'buu-dien-trung-tam-sai-gon', name: 'Bưu Điện Trung Tâm Sài Gòn', city: 'Thành phố Hồ Chí Minh', province: 'Hồ Chí Minh', address: '02 Công Xã Paris, Bến Nghé, Quận 1, TP.HCM', lat: 10.7798, lng: 106.6999, priceFrom: 0, rating: 4.7, reviewCount: 470, duration: '1 giờ', summary: 'Công trình kiến trúc cổ điển Pháp nổi bật với mái vòm thép và bản đồ Sài Gòn cổ.', heroImage: '/images/travel/ho-chi-minh-960.webp', highlights: ['Kiến trúc Pháp cổ', 'Cạnh Đường Sách', 'Miễn phí tham quan'] },
  { slug: 'eo-gio-ky-co-quynhon', name: 'Eo Gió & Bãi Biển Kỳ Co', city: 'Quy Nhơn', province: 'Gia Lai', address: 'Xã Nhơn Lý, Quy Nhơn', lat: 13.8842, lng: 109.3081, priceFrom: 120000, rating: 4.9, reviewCount: 390, duration: '4 giờ', summary: 'Con đường đi bộ ven vách đá ngắm biển đẹp nhất miền Trung cùng bãi tắm Kỳ Co xanh ngọc.', heroImage: '/images/travel/quy-nhon-coast-960.webp', highlights: ['Đường đi bộ ven biển', 'Biển xanh ngọc bích', 'Lặn san hô Bãi Dứa'] },
  { slug: 'ngon-hai-dang-vungtau', name: 'Ngọn Hải Đăng Vũng Tàu', city: 'Vũng Tàu', province: 'Hồ Chí Minh', address: 'Núi Nhỏ, Phường 2, Vũng Tàu', lat: 10.3366, lng: 107.0764, priceFrom: 0, rating: 4.7, reviewCount: 310, duration: '1.5 giờ', summary: 'Ngọn hải đăng cổ nhất Việt Nam trên đỉnh Núi Nhỏ, ngắm toàn cảnh thành phố biển và Bãi Trước.', heroImage: '/images/travel/vung-tau-960.webp', highlights: ['View toàn cảnh Vũng Tàu', 'Cung đường hoa sứ', 'Check-in hoàng hôn'] },
  { slug: 'tuong-chua-kito-vungtau', name: 'Tượng Chúa Kitô Vua Núi Nhỏ', city: 'Vũng Tàu', province: 'Hồ Chí Minh', address: 'Thùy Vân, Phường 2, Vũng Tàu', lat: 10.3264, lng: 107.0842, priceFrom: 0, rating: 4.8, reviewCount: 420, duration: '1.5 giờ', summary: 'Biểu tượng nổi tiếng của Vũng Tàu với hơn 800 bậc thang dẫn lên ngắm biển Đông bao la.', heroImage: '/images/travel/vung-tau-960.webp', highlights: ['Biểu tượng Vũng Tàu', 'Ngắm biển từ trên cao', 'Miễn phí tham quan'] },
];

const TOURS = [
  {
    slug: 'di-san-co-do-hue-2n1d', title: 'Hành Trình Di Sản Cố Đô Huế 2N1Đ', destinationCity: 'Huế', departureCity: 'Đà Nẵng',
    durationDays: 2, durationNights: 1, category: 'culture', priceVND: 2650000, capacity: 24, availableCapacity: 19, rating: 4.8, reviewCount: 68,
    summary: 'Khám phá Đại Nội, Chùa Thiên Mụ, Lăng Khải Định và nghe Ca Huế trên sông Hương về đêm.',
    description: 'Hành trình trọn gói qua đèo Hải Vân hùng vĩ đến cố đô Huế, kết hợp tham quan di sản UNESCO và thưởng thức tinh hoa ẩm thực Huế.',
    heroImage: '/images/travel/hue-960.webp',
    inclusions: ['Xe du lịch đời mới đưa đón', 'Khách sạn 4 sao trung tâm Huế', 'Vé tham quan Đại Nội & Lăng tẩm', 'Thuyền rồng nghe Ca Huế', '3 bữa ăn chính đặc sản'],
    exclusions: ['Chi phí cá nhân', 'VAT'],
    highlights: ['Đèo Hải Vân & Vịnh Lăng Cô', 'Đại Nội Huế & Chùa Thiên Mụ', 'Ca Huế trên sông Hương'],
    itineraryDays: [
      { day: 1, title: 'Đà Nẵng – Đèo Hải Vân – Đại Nội – Ca Huế', activities: ['Khởi hành qua đèo Hải Vân', 'Tham quan Đại Nội Huế & Chùa Thiên Mụ', 'Thưởng thức cơm Huế & nghe Ca Huế sông Hương'] },
      { day: 2, title: 'Lăng Khải Định – Làng Hương Thủy Xuân – Đà Nẵng', activities: ['Check-in Làng hương Thủy Xuân', 'Tham quan Lăng Khải Định', 'Mua sắm đặc sản chợ Đông Ba & trở về'] },
    ],
  },
  {
    slug: 'da-nang-ba-na-hoi-an-3n2d', title: 'Đà Nẵng – Bà Nà Hills – Phố Cổ Hội An 3N2Đ', destinationCity: 'Đà Nẵng', departureCity: 'TP. Hồ Chí Minh',
    durationDays: 3, durationNights: 2, category: 'beach', priceVND: 4290000, capacity: 30, availableCapacity: 22, rating: 4.9, reviewCount: 145,
    summary: 'Trải nghiệm Cầu Vàng Bà Nà Hills, tắm biển Mỹ Khê, bán đảo Sơn Trà và thả đèn hoa đăng Hội An.',
    description: 'Lịch trình kinh điển kết hợp nghỉ dưỡng biển Đà Nẵng, vui chơi đỉnh núi Chúa và đắm chìm trong vẻ đẹp phố cổ Hội An.',
    heroImage: '/images/travel/da-nang-960.webp',
    inclusions: ['Khách sạn 4 sao gần biển Mỹ Khê', 'Vé cáp treo Bà Nà Hills & buffet trưa', 'Hướng dẫn viên bản địa', 'Xe đưa đón sân bay'],
    exclusions: ['Vé máy bay khứ hồi', 'Chi phí cá nhân'],
    highlights: ['Cầu Vàng Bà Nà Hills', 'Phố cổ Hội An về đêm', 'Bán đảo Sơn Trà & Chùa Linh Ứng'],
    itineraryDays: [
      { day: 1, title: 'Sơn Trà – Ngũ Hành Sơn – Hội An', activities: ['Tham quan Chùa Linh Ứng', 'Khám phá Phố cổ Hội An & ăn tối đặc sản'] },
      { day: 2, title: 'Bà Nà Hills – Cầu Vàng – Làng Pháp', activities: ['Đi cáp treo lên đỉnh Bà Nà', 'Check-in Cầu Vàng & vui chơi Fantasy Park'] },
      { day: 3, title: 'Biển Mỹ Khê – Chợ Hàn – Tiễn sân bay', activities: ['Tắm biển Mỹ Khê', 'Mua sắm đặc sản tại Chợ Hàn'] },
    ],
  },
  {
    slug: 'da-lat-san-may-thung-lung-3n2d', title: 'Đà Lạt Săn Mây – Thác Datanla – Hồ Tuyền Lâm 3N2Đ', destinationCity: 'Đà Lạt', departureCity: 'TP. Hồ Chí Minh',
    durationDays: 3, durationNights: 2, category: 'nature', priceVND: 3150000, capacity: 20, availableCapacity: 14, rating: 4.8, reviewCount: 112,
    summary: 'Đón bình minh trên biển mây Cầu Đất, chèo SUP Hồ Tuyền Lâm và thưởng thức lẩu gà lá é.',
    description: 'Chuyến đi thư giãn giữa cao nguyên sương mù, kết hợp thiên nhiên rừng thông, nông trại hoa và ẩm thực phố núi.',
    heroImage: '/images/travel/da-lat-lake-960.webp',
    inclusions: ['Khách sạn boutique trung tâm', 'Xe limousine khứ hồi', 'Vé tham quan các điểm', 'Bữa tối BBQ đồi thông'],
    exclusions: ['Chi phí cá nhân'],
    highlights: ['Săn mây Đồi Chè Cầu Đất', 'Hồ Tuyền Lâm & Thiền Viện Trúc Lâm', 'Chợ đêm Đà Lạt'],
    itineraryDays: [
      { day: 1, title: 'Hồ Xuân Hương – Quảng Trường Lâm Viên', activities: ['Nhận phòng khách sạn', 'Dạo Hồ Xuân Hương & ăn tối lẩu gà lá é'] },
      { day: 2, title: 'Săn mây Cầu Đất – Thác Datanla – Hồ Tuyền Lâm', activities: ['Săn mây bình minh đồi chè', 'Trượt máng xuyên rừng Datanla', 'Ngắm hoàng hôn Hồ Tuyền Lâm'] },
      { day: 3, title: 'Vườn Dâu Tây – Nhà Thờ Con Gà', activities: ['Hái dâu tại vườn', 'Mua đặc sản mứt Đà Lạt'] },
    ],
  },
  {
    slug: 'phu-quoc-4-dao-hon-thom-3n2d', title: 'Phú Quốc 4 Đảo – Cáp Treo Hòn Thơm – Sunset Town 3N2Đ', destinationCity: 'Phú Quốc', departureCity: 'TP. Hồ Chí Minh',
    durationDays: 3, durationNights: 2, category: 'resort', priceVND: 4850000, capacity: 25, availableCapacity: 17, rating: 4.9, reviewCount: 164,
    summary: 'Cano khám phá 4 đảo Nam Phú Quốc, lặn ngắm san hô, đi cáp treo vượt biển dài nhất thế giới.',
    description: 'Kỳ nghỉ biển đảo trọn vẹn với resort 4-5 sao gần biển, buffet trưa tại Hòn Thơm và ngắm hoàng hôn tại Cầu Hôn.',
    heroImage: '/images/travel/phu-quoc-960.webp',
    inclusions: ['Resort 4 sao có hồ bơi', 'Cano cao tốc tour 4 đảo', 'Vé cáp treo Hòn Thơm & công viên nước', 'Quay flycam & chụp ảnh miễn phí'],
    exclusions: ['Vé máy bay', 'Chi phí cá nhân'],
    highlights: ['Tour Cano 4 đảo', 'Cáp treo Hòn Thơm', 'Cầu Hôn – Thị trấn Hoàng Hôn'],
    itineraryDays: [
      { day: 1, title: 'Đón sân bay – Dinh Cậu – Chợ Đêm Phú Quốc', activities: ['Nhận phòng resort', 'Ngắm hoàng hôn Dinh Cậu', 'Thưởng thức hải sản Chợ Đêm'] },
      { day: 2, title: 'Cano 4 Đảo – Cáp Treo Hòn Thơm – Cầu Hôn', activities: ['Lặn ngắm san hô Hòn Gầm Ghì', 'Vui chơi Aquatopia Hòn Thơm', 'Ngắm hoàng hôn Sunset Town'] },
      { day: 3, title: 'Bãi Sao – Nhà Thùng Nước Mắm', activities: ['Tắm biển Bãi Sao', 'Tham quan nhà thùng nước mắm truyền thống'] },
    ],
  },
  {
    slug: 'du-thuyen-vinh-ha-long-2n1d', title: 'Du Thuyền 5 Sao Vịnh Hạ Long – Hang Sửng Sốt 2N1Đ', destinationCity: 'Hạ Long', departureCity: 'Hà Nội',
    durationDays: 2, durationNights: 1, category: 'resort', priceVND: 3890000, capacity: 32, availableCapacity: 24, rating: 4.9, reviewCount: 192,
    summary: 'Nghỉ đêm trên du thuyền 5 sao giữa lòng kỳ quan, chèo kayak Hang Luồn và tập Thái Cực Quyền bình minh.',
    description: 'Hành trình đẳng cấp khám phá Vịnh Hạ Long với phòng cabin có ban công riêng, tiệc hoàng hôn trên boong tàu và hải sản thượng hạng.',
    heroImage: '/images/travel/ha-long-960.webp',
    inclusions: ['Xe limousine đưa đón Hà Nội – Hạ Long', 'Cabin 5 sao ban công riêng trên du thuyền', '4 bữa ăn cao cấp', 'Chèo kayak & câu mực đêm'],
    exclusions: ['Đồ uống trên tàu', 'Chi phí spa'],
    highlights: ['Du thuyền 5 sao ngủ đêm trên vịnh', 'Hang Sửng Sốt & Đảo Ti Tốp', 'Chèo kayak Hang Luồn'],
    itineraryDays: [
      { day: 1, title: 'Hà Nội – Cảng Tuần Châu – Hang Sửng Sốt – Câu mực đêm', activities: ['Lên du thuyền & thưởng thức bữa trưa', 'Tham quan Hang Sửng Sốt & chèo kayak', 'Tiệc hoàng hôn & câu mực đêm'] },
      { day: 2, title: 'Thái Cực Quyền – Đảo Ti Tốp – Hà Nội', activities: ['Tập Thái Cực Quyền đón bình minh', 'Leo đỉnh Đảo Ti Tốp ngắm toàn vịnh', 'Trở về Hà Nội'] },
    ],
  },
  {
    slug: 'sapa-fansipan-ban-cat-cat-3n2d', title: 'Sa Pa – Đỉnh Fansipan – Bản Cát Cát – Moana 3N2Đ', destinationCity: 'Sa Pa', departureCity: 'Hà Nội',
    durationDays: 3, durationNights: 2, category: 'adventure', priceVND: 3450000, capacity: 22, availableCapacity: 15, rating: 4.8, reviewCount: 128,
    summary: 'Chinh phục nóc nhà Đông Dương Fansipan 3.143m, khám phá văn hóa H’Mông tại Bản Cát Cát.',
    description: 'Trải nghiệm khí hậu 4 mùa trong một ngày tại Sa Pa, thưởng thức lẩu cá tầm và ngắm ruộng bậc thang Mường Hoa.',
    heroImage: '/images/travel/sa-pa-960.webp',
    inclusions: ['Xe giường nằm cabin đôi Hà Nội – Sa Pa', 'Khách sạn 4 sao view núi', 'Vé tham quan Bản Cát Cát & Hàm Rồng', 'Các bữa ăn đặc sản Tây Bắc'],
    exclusions: ['Vé cáp treo Fansipan (tùy chọn)'],
    highlights: ['Đỉnh Fansipan 3.143m', 'Bản Cát Cát & Thác Tiên Sa', 'Ẩm thực cá hồi Tây Bắc'],
    itineraryDays: [
      { day: 1, title: 'Hà Nội – Sa Pa – Bản Cát Cát', activities: ['Di chuyển lên Sa Pa', 'Khám phá Bản Cát Cát & nhà thờ Đá'] },
      { day: 2, title: 'Chinh phục Fansipan – Moana Sa Pa', activities: ['Đi cáp treo lên đỉnh Fansipan', 'Check-in Moana & thưởng thức lẩu cá hồi'] },
      { day: 3, title: 'Núi Hàm Rồng – Chợ Sa Pa – Hà Nội', activities: ['Ngắm toàn cảnh thị xã từ Hàm Rồng', 'Mua đặc sản & trở về Hà Nội'] },
    ],
  },
  {
    slug: 'nha-trang-binh-ba-hon-mun-3n2d', title: 'Nha Trang – Đảo Hòn Mun – VinWonders 3N2Đ', destinationCity: 'Nha Trang', departureCity: 'TP. Hồ Chí Minh',
    durationDays: 3, durationNights: 2, category: 'beach', priceVND: 3790000, capacity: 28, availableCapacity: 21, rating: 4.7, reviewCount: 96,
    summary: 'Lặn biển ngắm san hô Hòn Mun, tắm bùn khoáng nóng Tháp Bà và vui chơi trọn ngày tại VinWonders.',
    description: 'Kỳ nghỉ năng động tại thành phố biển Nha Trang với bãi cát trắng mịn, hải sản tươi ngon và tổ hợp giải trí hàng đầu.',
    heroImage: '/images/travel/nha-trang-960.webp',
    inclusions: ['Khách sạn 4 sao đường Trần Phú', 'Tour cano 3 đảo & lặn ngắm san hô', 'Vé Tháp Bà Po Nagar', 'Tiệc BBQ hải sản'],
    exclusions: ['Vé máy bay/tàu hỏa', 'Vé VinWonders'],
    highlights: ['Lặn san hô Hòn Mun', 'Tháp Bà Po Nagar', 'Tắm bùn khoáng nóng'],
    itineraryDays: [
      { day: 1, title: 'Tháp Bà Po Nagar – Tắm bùn khoáng', activities: ['Tham quan Tháp Bà & Hòn Chồng', 'Thư giãn tắm bùn khoáng nóng'] },
      { day: 2, title: 'Tour Cano Hòn Mun – Làng Chài – Bãi Tranh', activities: ['Lặn ngắm san hô Hòn Mun', 'Ăn trưa hải sản Làng Chài'] },
      { day: 3, title: 'Chợ Đầm – Tự do tắm biển', activities: ['Mua sắm đặc sản Chợ Đầm', 'Tiễn khách'] },
    ],
  },
  {
    slug: 'quy-nhon-ky-co-eo-gio-3n2d', title: 'Quy Nhơn – Kỳ Co – Eo Gió – Phú Yên 3N2Đ', destinationCity: 'Quy Nhơn', departureCity: 'Đà Nẵng',
    durationDays: 3, durationNights: 2, category: 'beach', priceVND: 3590000, capacity: 24, availableCapacity: 18, rating: 4.8, reviewCount: 87,
    summary: 'Khám phá thiên đường biển Kỳ Co – Eo Gió, Đồi Cát Phương Mai và Gành Đá Đĩa hùng vĩ.',
    description: 'Hành trình khám phá xứ Nẫu hoang sơ với những bãi biển xanh ngọc, hải sản giá mềm và con người hiếu khách.',
    heroImage: '/images/travel/quy-nhon-coast-960.webp',
    inclusions: ['Khách sạn 4 sao gần biển Quy Nhơn', 'Cano ra đảo Kỳ Co & lặn san hô Bãi Dứa', 'Xe đưa đón suốt tuyến', '5 bữa ăn hải sản'],
    exclusions: ['Chi phí cá nhân'],
    highlights: ['Biển Kỳ Co xanh ngọc', 'Eo Gió – Tịnh Xá Ngọc Hòa', 'Gành Đá Đĩa & Bãi Xép'],
    itineraryDays: [
      { day: 1, title: 'Tháp Đôi – Ghềnh Ráng Tiên Sa', activities: ['Tham quan Tháp Đôi Chăm Pa', 'Check-in Bãi Tắm Hoàng Hậu'] },
      { day: 2, title: 'Đảo Kỳ Co – Bãi Dứa – Eo Gió – Đồi Cát', activities: ['Tắm biển Kỳ Co & lặn san hô', 'Đi bộ ven biển Eo Gió'] },
      { day: 3, title: 'Gành Đá Đĩa – Bãi Xép', activities: ['Khám phá Gành Đá Đĩa', 'Trở về'] },
    ],
  },
  {
    slug: 'ha-noi-ninh-binh-trang-an-2n1d', title: 'Hà Nội Phố Cổ – Tràng An – Hang Múa 2N1Đ', destinationCity: 'Hà Nội', departureCity: 'Hà Nội',
    durationDays: 2, durationNights: 1, category: 'culture', priceVND: 2350000, capacity: 26, availableCapacity: 20, rating: 4.8, reviewCount: 118,
    summary: 'Khám phá Văn Miếu, Hồ Gươm kết hợp ngồi đò xuyên hang động Tràng An và leo đỉnh Hang Múa.',
    description: 'Sự kết hợp hoàn hảo giữa nghìn năm văn hiến thủ đô Hà Nội và vẻ đẹp sơn thủy hữu tình của di sản Tràng An.',
    heroImage: '/images/travel/ha-noi-960.webp',
    inclusions: ['Xe đưa đón trung tâm Phố Cổ', 'Khách sạn boutique', 'Vé đò Tràng An & Hang Múa', 'Ẩm thực bún chả & dê núi'],
    exclusions: ['Chi phí cá nhân'],
    highlights: ['Phố Cổ Hà Nội & Hồ Hoàn Kiếm', 'Di sản Tràng An', 'Đỉnh Ngọa Long Hang Múa'],
    itineraryDays: [
      { day: 1, title: 'City Tour Hà Nội – Phố Cổ – Ẩm thực đêm', activities: ['Tham quan Văn Miếu & Hoàng Thành', 'Food tour Phố Cổ'] },
      { day: 2, title: 'Tràng An – Hang Múa – Hà Nội', activities: ['Ngồi đò khám phá hang động Tràng An', 'Chinh phục 500 bậc đá Hang Múa'] },
    ],
  },
  {
    slug: 'mien-trung-di-san-da-nang-hue-hoi-an-4n3d', title: 'Hành Trình Di Sản Miền Trung: Đà Nẵng – Hội An – Huế 4N3Đ', destinationCity: 'Huế', departureCity: 'Hà Nội',
    durationDays: 4, durationNights: 3, category: 'culture', priceVND: 5490000, capacity: 30, availableCapacity: 25, rating: 4.9, reviewCount: 205,
    summary: 'Trọn vẹn 3 điểm đến tinh hoa miền Trung trong 4 ngày 3 đêm: biển đẹp, phố cổ và cố đô di sản.',
    description: 'Lịch trình thiết kế khoa học giúp du khách trải nghiệm trọn vẹn văn hóa, thiên nhiên và ẩm thực đặc sắc nhất miền Trung.',
    heroImage: '/images/travel/hoi-an-960.webp',
    inclusions: ['3 đêm khách sạn 4 sao (Đà Nẵng & Huế)', 'Toàn bộ vé tham quan di sản', 'Vé cáp treo Bà Nà Hills', 'Hướng dẫn viên chuyên nghiệp'],
    exclusions: ['Vé máy bay khứ hồi'],
    highlights: ['Bà Nà Hills – Cầu Vàng', 'Phố Cổ Hội An', 'Đại Nội Huế & Lăng Khải Định'],
    itineraryDays: [
      { day: 1, title: 'Đà Nẵng – Sơn Trà – Biển Mỹ Khê', activities: ['Đón sân bay', 'Tham quan Bán đảo Sơn Trà'] },
      { day: 2, title: 'Bà Nà Hills – Phố Cổ Hội An', activities: ['Vui chơi Bà Nà Hills', 'Dạo phố cổ Hội An buổi tối'] },
      { day: 3, title: 'Đèo Hải Vân – Đại Nội Huế – Sông Hương', activities: ['Vượt đèo Hải Vân', 'Tham quan Đại Nội & nghe Ca Huế'] },
      { day: 4, title: 'Chùa Thiên Mụ – Lăng Khải Định – Tiễn sân bay', activities: ['Tham quan Chùa Thiên Mụ & Lăng Khải Định', 'Tiễn sân bay Phú Bài / Đà Nẵng'] },
    ],
  },
  {
    slug: 'vung-tau-nghi-duong-cuoi-tuan-2n1d', title: 'Vũng Tàu Nghỉ Dưỡng Cuối Tuần – Bãi Sau – Hải Đăng 2N1Đ', destinationCity: 'Vũng Tàu', departureCity: 'TP. Hồ Chí Minh',
    durationDays: 2, durationNights: 1, category: 'resort', priceVND: 1890000, capacity: 28, availableCapacity: 23, rating: 4.6, reviewCount: 74,
    summary: 'Chuyến đi biển cuối tuần nhẹ nhàng chỉ cách Sài Gòn 2 giờ di chuyển, thưởng thức bánh khọt & hải sản.',
    description: 'Nghỉ dưỡng tại khách sạn sát Bãi Sau, tham quan Tượng Chúa Kitô, Ngọn Hải Đăng và chợ hải sản Xóm Lưới.',
    heroImage: '/images/travel/vung-tau-960.webp',
    inclusions: ['Xe limousine khứ hồi từ Quận 1', 'Khách sạn 4 sao Bãi Sau', 'Bữa sáng buffet & tiệc hải sản'],
    exclusions: ['Chi phí cá nhân'],
    highlights: ['Tắm biển Bãi Sau', 'Ngọn Hải Đăng & Mũi Nghinh Phong', 'Hải sản tươi Xóm Lưới'],
    itineraryDays: [
      { day: 1, title: 'TP.HCM – Tượng Chúa Kitô – Bãi Sau', activities: ['Khởi hành sáng sớm', 'Tắm biển & ăn tối hải sản'] },
      { day: 2, title: 'Ngọn Hải Đăng – Bánh Khọt – TP.HCM', activities: ['Check-in Hải Đăng', 'Thưởng thức bánh khọt & trở về'] },
    ],
  },
  {
    slug: 'kham-pha-sai-gon-cu-chi-2n1d', title: 'Sài Gòn Năng Động – Địa Đạo Củ Chi – Du Thuyền Sông Sài Gòn 2N1Đ', destinationCity: 'Thành phố Hồ Chí Minh', departureCity: 'Thành phố Hồ Chí Minh',
    durationDays: 2, durationNights: 1, category: 'culture', priceVND: 2290000, capacity: 24, availableCapacity: 19, rating: 4.7, reviewCount: 83,
    summary: 'Khám phá lịch sử hào hùng tại Địa đạo Củ Chi, Dinh Độc Lập và ăn tối trên du thuyền sông Sài Gòn.',
    description: 'Trải nghiệm trọn vẹn nhịp sống sôi động và chiều sâu văn hóa – lịch sử của Thành phố Hồ Chí Minh.',
    heroImage: '/images/travel/ho-chi-minh-960.webp',
    inclusions: ['Khách sạn trung tâm Quận 1', 'Vé tham quan Dinh Độc Lập & Địa đạo Củ Chi', 'Bữa tối trên du thuyền sông Sài Gòn'],
    exclusions: ['Chi phí cá nhân'],
    highlights: ['Địa đạo Củ Chi', 'Dinh Độc Lập & Bưu điện Trung tâm', 'Du thuyền ăn tối sông Sài Gòn'],
    itineraryDays: [
      { day: 1, title: 'Dinh Độc Lập – Bưu Điện – Du thuyền sông Sài Gòn', activities: ['City tour Quận 1', 'Ăn tối ngắm thành phố trên du thuyền'] },
      { day: 2, title: 'Địa đạo Củ Chi – Chợ Bến Thành', activities: ['Tham quan Địa đạo Củ Chi', 'Mua sắm tại Chợ Bến Thành'] },
    ],
  },
];

const TICKETS = [
  { title: 'Vé Combo Đại Nội Huế + 2 Lăng (Khải Định & Minh Mạng)', type: 'sightseeing', operator: 'Trung tâm Bảo tồn Di tích Cố đô Huế', departureCity: 'Huế', arrivalCity: 'Huế', duration: '1 ngày', price: 420000, originalPrice: 500000, capacity: 100, availableSeats: 84, features: ['Vào cổng bằng mã QR', 'Tiết kiệm 16%', 'Hiệu lực 2 ngày'], imageUrl: '/images/travel/hue-960.webp' },
  { title: 'Vé Cáp Treo Sun World Bà Nà Hills + Buffet Trưa', type: 'sightseeing', operator: 'Sun World Ba Na Hills', departureCity: 'Đà Nẵng', arrivalCity: 'Đà Nẵng', duration: '1 ngày', price: 1150000, originalPrice: 1250000, capacity: 120, availableSeats: 92, features: ['Cáp treo khứ hồi', 'Buffet trưa 80 món', 'Tham quan Cầu Vàng'], imageUrl: '/images/travel/da-nang-960.webp' },
  { title: 'Vé Cáp Treo Hòn Thơm + Công Viên Nước Aquatopia', type: 'sightseeing', operator: 'Sun World Hon Thom', departureCity: 'Phú Quốc', arrivalCity: 'Phú Quốc', duration: '1 ngày', price: 650000, originalPrice: 750000, capacity: 100, availableSeats: 76, features: ['Cáp treo vượt biển 3 dây', 'Công viên nước Aquatopia', 'Tặng vé Cầu Hôn'], imageUrl: '/images/travel/phu-quoc-960.webp' },
  { title: 'Vé Cáp Treo Fansipan Legend Khứ Hồi', type: 'sightseeing', operator: 'Sun World Fansipan Legend', departureCity: 'Sa Pa', arrivalCity: 'Sa Pa', duration: 'Nửa ngày', price: 800000, originalPrice: 850000, capacity: 80, availableSeats: 65, features: ['Vào cổng trực tiếp QR', 'Chinh phục nóc nhà Đông Dương'], imageUrl: '/images/travel/sa-pa-960.webp' },
  { title: 'Vé Tàu Hỏa Kết Nối Di Sản Miền Trung (Đà Nẵng – Huế)', type: 'train', operator: 'Đường sắt Việt Nam (HĐ1/HĐ2)', departureCity: 'Đà Nẵng', arrivalCity: 'Huế', duration: '3 giờ', price: 180000, originalPrice: 210000, capacity: 64, availableSeats: 48, features: ['Ngắm đèo Hải Vân & Vịnh Lăng Cô', 'Toa cộng đồng âm nhạc', 'Ghế mềm điều hòa'], imageUrl: '/images/travel/hue-960.webp' },
  { title: 'Vé Limousine VIP Hà Nội – Vịnh Hạ Long', type: 'bus', operator: 'HuGo Express Limousine', departureCity: 'Hà Nội', arrivalCity: 'Hạ Long', duration: '2 giờ 30 phút', price: 280000, originalPrice: 320000, capacity: 18, availableSeats: 12, features: ['Ghế massage rộng rãi', 'Wi-Fi & nước suối', 'Đón trả tận nơi Phố Cổ'], imageUrl: '/images/travel/ha-long-960.webp' },
  { title: 'Vé Limousine Cabin Đôi TP.HCM – Đà Lạt', type: 'bus', operator: 'HuGo Highland Express', departureCity: 'Thành phố Hồ Chí Minh', arrivalCity: 'Đà Lạt', duration: '6 giờ 30 phút', price: 450000, originalPrice: 500000, capacity: 22, availableSeats: 16, features: ['Cabin riêng rèm che', 'Cổng sạc USB & TV', 'Trung chuyển nội thành Đà Lạt'], imageUrl: '/images/travel/da-lat-lake-960.webp' },
  { title: 'Vé Du Thuyền Ngắm Hoàng Hôn Vịnh Nha Trang', type: 'tour', operator: 'Nha Trang Bay Cruises', departureCity: 'Nha Trang', arrivalCity: 'Nha Trang', duration: '3 giờ', price: 790000, originalPrice: 890000, capacity: 45, availableSeats: 34, features: ['Tiệc cocktail hoàng hôn', 'Nhạc acoustic trực tiếp', 'Bữa tối hải sản 5 món'], imageUrl: '/images/travel/nha-trang-960.webp' },
];

const BLOGS = [
  {
    slug: 'cam-nang-du-lich-hue-tu-tuc-2026', title: 'Cẩm Nang Du Lịch Huế Tự Túc 3N2Đ: Đi Đâu, Ăn Gì, Ở Đâu?',
    destinationName: 'Huế', coverImage: '/images/travel/hue-960.webp', costEstimate: '3.200.000đ - 4.500.000đ', tripDuration: '3 ngày 2 đêm',
    excerpt: 'Trọn bộ kinh nghiệm khám phá Cố đô Huế từ Đại Nội, các lăng tẩm cổ kính đến bản đồ ẩm thực bún bò, bánh ép và cà phê muối.',
    content: 'Huế luôn mang đến cảm giác bình yên hiếm có với dòng sông Hương thơ mộng và quần thể di sản cung đình nguyên vẹn. Ngày 1 bạn nên tham quan Đại Nội, Chùa Thiên Mụ và nghe Ca Huế buổi tối. Ngày 2 dành cho Lăng Khải Định, Lăng Minh Mạng và Làng hương Thủy Xuân. Ngày 3 dạo chợ Đông Ba và thưởng thức bún bò Huế, bánh bèo nậm lọc trước khi ra về.',
    tags: ['hue', 'di-san', 'am-thuc'], likesCount: 128,
  },
  {
    slug: 'lich-trinh-da-nang-hoi-an-4n3d-tiet-kiem', title: 'Lịch Trình Đà Nẵng – Hội An 4N3Đ Chi Tiết Cho Nhóm Bạn & Gia Đình',
    destinationName: 'Đà Nẵng', coverImage: '/images/travel/da-nang-960.webp', costEstimate: '4.500.000đ - 6.000.000đ', tripDuration: '4 ngày 3 đêm',
    excerpt: 'Gợi ý kết hợp hoàn hảo giữa biển Mỹ Khê, Cầu Vàng Bà Nà Hills và đêm đèn lồng phố cổ Hội An mà không bị chạy show.',
    content: 'Đà Nẵng và Hội An chỉ cách nhau 30km nên rất dễ kết hợp trong một chuyến đi 4 ngày. Bạn nên dành 2 đêm ở gần biển Mỹ Khê để tắm biển, đi Sơn Trà và Bà Nà Hills; sau đó di chuyển về Hội An ở 1 đêm để cảm nhận trọn vẹn vẻ đẹp phố cổ buổi sáng sớm và ánh đèn lồng lung linh bên sông Hoài.',
    tags: ['da-nang', 'hoi-an', 'bien-dao'], likesCount: 184,
  },
  {
    slug: 'top-diem-san-may-va-quan-an-ngon-da-lat', title: 'Top 5 Điểm Săn Mây Đẹp Nhất Đà Lạt & Những Món Nóng Phải Thử',
    destinationName: 'Đà Lạt', coverImage: '/images/travel/da-lat-lake-960.webp', costEstimate: '2.800.000đ - 4.000.000đ', tripDuration: '3 ngày 2 đêm',
    excerpt: 'Từ đồi chè Cầu Đất đến đồi Đa Phú, cùng danh sách lẩu gà lá é, bánh căn và sữa đậu nành nóng cho những tối se lạnh.',
    content: 'Thời điểm săn mây lý tưởng nhất tại Đà Lạt là từ 5h00 đến 6h30 sáng. Đồi chè Cầu Đất và đồi Thiên Phúc Đức là hai tọa độ dễ di chuyển nhất. Buổi tối đừng quên làm một nồi lẩu gà lá é nghi ngút khói và tản bộ quanh Hồ Xuân Hương.',
    tags: ['da-lat', 'san-may', 'nghi-duong'], likesCount: 156,
  },
  {
    slug: 'kinh-nghiem-di-phu-quoc-mua-dep-nhat', title: 'Kinh Nghiệm Du Lịch Phú Quốc Mùa Biển Êm: Nam Đảo Hay Bắc Đảo?',
    destinationName: 'Phú Quốc', coverImage: '/images/travel/phu-quoc-960.webp', costEstimate: '5.500.000đ - 7.500.000đ', tripDuration: '3 ngày 2 đêm',
    excerpt: 'So sánh lịch trình Nam Đảo (4 đảo, cáp treo Hòn Thơm, Cầu Hôn) và Bắc Đảo (Grand World, Safari) giúp bạn tối ưu thời gian.',
    content: 'Từ tháng 11 đến tháng 4 năm sau là mùa khô tuyệt đẹp tại Phú Quốc. Nếu yêu thích biển đảo và lặn ngắm san hô, hãy ưu tiên Nam Đảo với tour cano 4 đảo và cáp treo Hòn Thơm. Đừng bỏ lỡ món gỏi cá trích và bún quậy đặc trưng của đảo ngọc.',
    tags: ['phu-quoc', 'bien-dao', 'resort'], likesCount: 142,
  },
  {
    slug: 'food-tour-pho-co-ha-noi-24-gio', title: 'Food Tour Phố Cổ Hà Nội Trong 24 Giờ: Ăn Trọn Hương Vị Thủ Đô',
    destinationName: 'Hà Nội', coverImage: '/images/travel/ha-noi-960.webp', costEstimate: '1.200.000đ - 2.000.000đ', tripDuration: '2 ngày 1 đêm',
    excerpt: 'Sáng phở bò, trưa bún chả, chiều cà phê trứng ngắm Hồ Gươm và tối thưởng thức chả cá Lã Vọng trứ danh.',
    content: 'Phố Cổ Hà Nội là thiên đường ẩm thực đường phố. Bạn chỉ cần mang một đôi giày thật êm, bắt đầu từ Hồ Hoàn Kiếm đi dọc Hàng Trống, Hàng Bạc, Tạ Hiện để vừa cảm nhận kiến trúc cổ kính vừa thưởng thức những món ăn đã làm nên thương hiệu ẩm thực Hà thành.',
    tags: ['ha-noi', 'food-tour', 'pho-co'], likesCount: 195,
  },
  {
    slug: 'kham-pha-quy-nhon-ky-co-eo-gio', title: 'Quy Nhơn 3N2Đ: Lạc Bước Giữa Biển Xanh Kỳ Co & Ẩm Thực Xứ Nẫu',
    destinationName: 'Quy Nhơn', coverImage: '/images/travel/quy-nhon-coast-960.webp', costEstimate: '3.400.000đ - 4.500.000đ', tripDuration: '3 ngày 2 đêm',
    excerpt: 'Bí kíp chụp ảnh đẹp tại Eo Gió, kinh nghiệm đi cano Kỳ Co và những quán bánh xèo tôm nhảy người bản địa hay ăn.',
    content: 'Quy Nhơn ghi điểm bởi nhịp sống hiền hòa, biển xanh ngọc bích và chi phí cực kỳ dễ chịu. Buổi sáng đi cano ra Kỳ Co lặn ngắm san hô Bãi Dứa, buổi chiều dạo Eo Gió đón gió biển và tối thưởng thức bánh xèo tôm nhảy giòn rụm.',
    tags: ['quy-nhon', 'ky-co', 'bien-dep'], likesCount: 110,
  },
];

async function upsertHotelDomain(
  client: Client,
  placeId: string,
  businessId: string,
  spec: HotelSpec,
  dates: string[]
) {
  // 1. hotel_profiles
  await client.query(
    `INSERT INTO hotel_profiles(
       place_id, business_id, check_in_time, check_out_time, services, policies,
       star_rating, star_verified_at, star_evidence
     ) VALUES ($1,$2,'14:00','12:00',$3::jsonb,$4::jsonb,$5,now(),'Verified local seed catalog')
     ON CONFLICT (place_id) DO UPDATE SET
       star_rating = EXCLUDED.star_rating,
       star_verified_at = EXCLUDED.star_verified_at,
       star_evidence = EXCLUDED.star_evidence`,
    [
      placeId,
      businessId,
      JSON.stringify(['Lễ tân 24/7', 'Dọn phòng hàng ngày', 'Wi-Fi tốc độ cao', 'Đưa đón sân bay theo yêu cầu']),
      JSON.stringify({ checkInNote: 'Xuất trình CCCD/Hộ chiếu khi nhận phòng.', petPolicy: 'Không nhận thú cưng.', smokingPolicy: 'Phòng không hút thuốc.' }),
      spec.stars,
    ]
  );

  // 2. hotel_addresses
  await client.query(
    `INSERT INTO hotel_addresses(
       place_id, house_number, street_name, ward_or_commune, administrative_area,
       province_code, province_or_city, tourism_destination_id,
       full_address, normalized_address,
       latitude, longitude, coordinate_status, coordinate_verified_at, coordinate_evidence, source
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'','',$9,$10,'VERIFIED',now(),'Verified local seed coordinates','partner_seed_verified')
     ON CONFLICT (place_id) DO UPDATE SET
       province_code = EXCLUDED.province_code,
       province_or_city = EXCLUDED.province_or_city,
       tourism_destination_id = EXCLUDED.tourism_destination_id,
       latitude = EXCLUDED.latitude,
       longitude = EXCLUDED.longitude`,
    [placeId, spec.houseNumber, spec.streetName, spec.ward, spec.district, spec.provinceCode, spec.province, spec.destinationId, spec.lat, spec.lng]
  );

  // 3. hotel_media (hotel level)
  const heroMediaId = detUuid(`media:${spec.slug}:hero`);
  const heroFile = await copyHotelMedia(spec.heroImg, placeId, heroMediaId);
  await client.query(
    `INSERT INTO hotel_media(
       id, place_id, room_type_id, storage_key, mime_type, size_bytes, checksum_sha256,
       rights, rights_evidence, status, position, alt_text
     ) VALUES ($1,$2,NULL,$3,'image/webp',$4,$5,'OWNED','TravelGo local media asset','APPROVED',0,$6)
     ON CONFLICT (id) DO NOTHING`,
    [heroMediaId, placeId, heroFile.storageKey, heroFile.sizeBytes, heroFile.checksum, `${spec.name} - Toàn cảnh`]
  );

  // 4. Room Types (2 rooms per hotel)
  const rooms = [
    {
      key: 'deluxe',
      name: 'Phòng Deluxe Hướng Đẹp',
      description: 'Phòng tiêu chuẩn cao cấp rộng rãi, đầy đủ tiện nghi hiện đại, phù hợp cho cặp đôi hoặc khách công tác.',
      areaM2: 32, bedrooms: 1, bathrooms: 1,
      beds: [{ type: 'QUEEN', quantity: 1 }],
      maxOccupancy: 3, maxAdults: 2, maxChildren: 1,
      view: spec.view1, balcony: true,
      amenities: ['WIFI', 'TV', 'AIR_CONDITIONING', 'REFRIGERATOR', 'SHOWER', 'HAIR_DRYER', 'BALCONY', 'WORK_DESK', 'SAFE', 'TOWELS'],
      img: spec.roomImg1,
      basePrice: spec.priceFrom,
    },
    {
      key: 'suite',
      name: 'Phòng Suite Gia Đình Cao Cấp',
      description: 'Hạng phòng Suite sang trọng diện tích lớn, có ban công thoáng đãng và khu vực tiếp khách riêng biệt.',
      areaM2: 52, bedrooms: 2, bathrooms: 2,
      beds: [{ type: 'KING', quantity: 1 }, { type: 'SINGLE', quantity: 2 }],
      maxOccupancy: 5, maxAdults: 4, maxChildren: 2,
      view: spec.view2, balcony: true,
      amenities: ['WIFI', 'TV', 'AIR_CONDITIONING', 'REFRIGERATOR', 'MINIBAR', 'BATHTUB', 'SHOWER', 'HAIR_DRYER', 'BALCONY', 'WORK_DESK', 'SAFE', 'TOWELS'],
      img: spec.roomImg2,
      basePrice: Math.round(spec.priceFrom * 1.45 / 10000) * 10000,
    },
  ];

  for (let rIdx = 0; rIdx < rooms.length; rIdx++) {
    const r = rooms[rIdx];
    const roomId = detUuid(`room:${spec.slug}:${r.key}`);
    await client.query(
      `INSERT INTO hotel_room_types(
         id, place_id, name, description, area_m2, bedrooms, bathrooms, beds, extra_bed_available,
         max_occupancy, max_adults, max_children, view, balcony, has_window, kitchen, private_bathroom,
         amenities, status
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,true,$9,$10,$11,$12,$13,true,$14,true,$15::text[],'ACTIVE')
       ON CONFLICT (id) DO NOTHING`,
      [
        roomId, placeId, r.name, r.description, r.areaM2, r.bedrooms, r.bathrooms,
        JSON.stringify(r.beds), r.maxOccupancy, r.maxAdults, r.maxChildren,
        r.view, r.balcony, spec.accommodationType === 'apartment', r.amenities,
      ]
    );

    // Room media
    const rMediaId = detUuid(`media:${spec.slug}:room:${r.key}`);
    const rFile = await copyHotelMedia(r.img, placeId, rMediaId);
    await client.query(
      `INSERT INTO hotel_media(
         id, place_id, room_type_id, storage_key, mime_type, size_bytes, checksum_sha256,
         rights, rights_evidence, status, position, alt_text
       ) VALUES ($1,$2,$3,$4,'image/webp',$5,$6,'OWNED','TravelGo local media asset','APPROVED',$7,$8)
       ON CONFLICT (id) DO NOTHING`,
      [rMediaId, placeId, roomId, rFile.storageKey, rFile.sizeBytes, rFile.checksum, rIdx + 1, `${spec.name} - ${r.name}`]
    );

    // 2 Rate Plans per room: Room Only (Non-refundable) & Breakfast Included (Free cancellation)
    const plans = [
      {
        key: 'room-only',
        name: 'Giá tiêu chuẩn (Không bao gồm bữa sáng)',
        base: r.basePrice,
        mealPlan: 'ROOM_ONLY',
        cancellation: { kind: 'NON_REFUNDABLE', cutoffHours: null, terms: 'Không hoàn hủy sau khi đặt phòng.' },
      },
      {
        key: 'breakfast-flex',
        name: 'Gói linh hoạt (Bao gồm bữa sáng & Miễn phí hủy)',
        base: r.basePrice + 220000,
        mealPlan: 'BREAKFAST_INCLUDED',
        cancellation: { kind: 'FREE_UNTIL_CUTOFF', cutoffHours: 24, terms: 'Miễn phí hủy phòng trước 24 giờ nhận phòng.' },
      },
    ];

    for (const p of plans) {
      const rateId = detUuid(`rate:${spec.slug}:${r.key}:${p.key}`);
      await client.query(
        `INSERT INTO hotel_rate_plans(
           id, place_id, room_type_id, name, currency, price_basis, base_amount_vnd,
           valid_from, valid_until, min_nights, max_nights, included_adults, extra_adult_vnd_per_night,
           child_policy, child_bands, meal_plan, cancellation, tax, fees, mandatory_fees_known, status
         ) VALUES ($1,$2,$3,$4,'VND','PER_ROOM_NIGHT',$5,'2026-01-01','2027-12-31',1,30,2,250000,'INCLUDED','[]'::jsonb,$6,$7::jsonb,$8::jsonb,'[]'::jsonb,true,'ACTIVE')
         ON CONFLICT (id) DO NOTHING`,
        [
          rateId, placeId, roomId, p.name, p.base, p.mealPlan,
          JSON.stringify(p.cancellation),
          JSON.stringify({ mode: 'INCLUDED', basisPoints: 800 }),
        ]
      );

      // Batch insert 90 days of rate calendar
      await client.query(
        `INSERT INTO hotel_rate_calendar(rate_plan_id, room_type_id, place_id, stay_date, amount_vnd, closed)
         SELECT $1, $2, $3, d::date, $4, false
         FROM unnest($5::text[]) AS d
         ON CONFLICT (rate_plan_id, stay_date) DO NOTHING`,
        [rateId, roomId, placeId, p.base, dates]
      );
    }

    // Batch insert 90 days of room inventory
    await client.query(
      `INSERT INTO hotel_room_inventory(room_type_id, place_id, stay_date, sellable_quantity, allocated_quantity, closed)
       SELECT $1, $2, d::date, 8, 0, false
       FROM unnest($3::text[]) AS d
       ON CONFLICT (room_type_id, stay_date) DO NOTHING`,
      [roomId, placeId, dates]
    );
  }

  // Optional Promotion
  if (spec.hasPromo) {
    const promoId = detUuid(`promo:${spec.slug}`);
    await client.query(
      `INSERT INTO hotel_promotions(
         id, place_id, room_type_id, rate_plan_id, name, description, currency,
         kind, value, max_discount_vnd, booking_starts_at, booking_ends_at,
         stay_from, stay_until, min_nights, status
       ) VALUES ($1,$2,NULL,NULL,'Ưu đãi đặt sớm HuGo -10%','Giảm ngay 10% tổng tiền phòng cho đặt phòng trực tuyến tại HuGo Travel.','VND','PERCENT_BPS',1000,1500000,'2026-01-01T00:00:00Z','2027-12-31T23:59:59Z','2026-01-01','2027-12-31',1,'ACTIVE')
       ON CONFLICT (id) DO NOTHING`,
      [promoId, placeId]
    );
  }

  // Approve latest content_version AFTER all child inserts
  await client.query(
    `UPDATE hotel_profiles SET approved_content_version = content_version WHERE place_id = $1`,
    [placeId]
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

  // Generate 60 days from 2026-12-14 (keeps undated all-hotel calendar scan under 6000-row limit)
  const start = new Date('2026-12-14T00:00:00Z');
  const dates: string[] = [];
  for (let i = 0; i < 60; i++) {
    dates.push(new Date(start.getTime() + i * 86400000).toISOString().slice(0, 10));
  }

  // Lookup existing businesses and admin/tour author
  const bizRes = await client.query(`SELECT id, type, email FROM businesses WHERE status = 'ACTIVE'`);
  const hotelBiz = bizRes.rows.find((b) => b.type === 'HOTEL')?.id;
  const restBiz = bizRes.rows.find((b) => b.type === 'RESTAURANT')?.id;
  const tourBiz = bizRes.rows.find((b) => b.type === 'TOUR_OPERATOR')?.id;
  const userRes = await client.query(`SELECT id, full_name FROM users WHERE email = 'tour@hugotravel.vn' LIMIT 1`);
  const authorId = userRes.rows[0]?.id || null;
  const authorName = userRes.rows[0]?.full_name || 'HuGo Travel Editorial';

  if (!hotelBiz || !restBiz || !tourBiz) {
    throw new Error('Missing base businesses in database. Run base seed first.');
  }

  // 1. Seed Hotels (places + full hotel domain)
  for (const h of HOTELS) {
    const placeId = detUuid(`place:hotel:${h.slug}`);
    const fullAddr = `${h.houseNumber} ${h.streetName}, ${h.ward}, ${h.district}, ${h.city}`;
    const res = await client.query(
      `INSERT INTO places(
         id, business_id, name, slug, category, summary, description, city, province, address,
         latitude, longitude, price_from, rating, review_count, bayesian_rating,
         hero_image, gallery_images, highlights, amenities, is_featured, opening_hours, contact_info,
         status, catalog_metadata, approved_at
       ) VALUES (
         $1,$2,$3,$4,'hotel',$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,
         $16,$17::jsonb,$18::jsonb,$19::jsonb,true,'{}'::jsonb,'{"phone":"1900 6868"}'::jsonb,
         'APPROVED',$20::jsonb,now()
       )
       ON CONFLICT (slug) DO UPDATE SET
         catalog_metadata = EXCLUDED.catalog_metadata,
         hero_image = EXCLUDED.hero_image,
         status = 'APPROVED'
       RETURNING id`,
      [
        placeId, hotelBiz, h.name, h.slug, h.summary, h.description, h.city, h.province, fullAddr,
        h.lat, h.lng, h.priceFrom, h.rating, h.reviewCount, Number(((h.reviewCount * h.rating + 10 * 4.2) / (h.reviewCount + 10)).toFixed(2)),
        `/images/travel/${h.heroImg}`,
        JSON.stringify([`/images/travel/${h.roomImg1}`, `/images/travel/${h.roomImg2}`]),
        JSON.stringify(h.highlights),
        JSON.stringify(h.amenities),
        JSON.stringify({ accommodationType: h.accommodationType, source: 'PARTNER_VERIFIED' }),
      ]
    );
    await upsertHotelDomain(client, res.rows[0].id, hotelBiz, h, dates);
  }
  console.log(`Seeded ${HOTELS.length} hotels with full rooms, rates, 90-day inventory, and media.`);

  // 2. Seed Restaurants
  for (const r of RESTAURANTS) {
    const placeId = detUuid(`place:restaurant:${r.slug}`);
    const bayesian = Number(((r.reviewCount * r.rating + 10 * 4.2) / (r.reviewCount + 10)).toFixed(2));
    await client.query(
      `INSERT INTO places(
         id, business_id, name, slug, category, summary, description, city, province, address,
         latitude, longitude, price_from, rating, review_count, bayesian_rating,
         hero_image, gallery_images, highlights, amenities, is_featured, opening_hours, contact_info,
         status, catalog_metadata, approved_at
       ) VALUES (
         $1,$2,$3,$4,'restaurant',$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,
         $16,'[]'::jsonb,$17::jsonb,$18::jsonb,true,'{"daily":"07:00 - 22:00"}'::jsonb,'{"phone":"0901 234 567"}'::jsonb,
         'APPROVED',$19::jsonb,now()
       )
       ON CONFLICT (slug) DO NOTHING`,
      [
        placeId, restBiz, r.name, r.slug, r.summary, r.summary, r.city, r.province, r.address,
        r.lat, r.lng, r.priceFrom, r.rating, r.reviewCount, bayesian,
        r.heroImage, JSON.stringify(r.highlights), JSON.stringify(r.amenities),
        JSON.stringify({ cuisines: r.cuisines, source: 'PARTNER_VERIFIED' }),
      ]
    );
  }
  console.log(`Seeded ${RESTAURANTS.length} restaurants.`);

  // 3. Seed Extra Attractions
  for (const a of EXTRA_ATTRACTIONS) {
    const placeId = detUuid(`place:attraction:${a.slug}`);
    const bayesian = Number(((a.reviewCount * a.rating + 10 * 4.2) / (a.reviewCount + 10)).toFixed(2));
    await client.query(
      `INSERT INTO places(
         id, business_id, name, slug, category, summary, description, city, province, address,
         latitude, longitude, price_from, rating, review_count, bayesian_rating, duration,
         hero_image, gallery_images, highlights, amenities, is_featured, opening_hours, contact_info,
         status, catalog_metadata, approved_at
       ) VALUES (
         $1,NULL,$2,$3,'attraction',$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,
         $16,'[]'::jsonb,$17::jsonb,'["Bãi đỗ xe","Hướng dẫn viên"]'::jsonb,true,'{"daily":"07:30 - 17:30"}'::jsonb,'{}'::jsonb,
         'APPROVED','{"source":"VERIFIED_CURATED"}'::jsonb,now()
       )
       ON CONFLICT (slug) DO NOTHING`,
      [
        placeId, a.name, a.slug, a.summary, a.summary, a.city, a.province, a.address,
        a.lat, a.lng, a.priceFrom, a.rating, a.reviewCount, bayesian, a.duration,
        a.heroImage, JSON.stringify(a.highlights),
      ]
    );
  }
  console.log(`Seeded ${EXTRA_ATTRACTIONS.length} attractions.`);

  // 4. Seed Tours
  for (const t of TOURS) {
    const tourId = detUuid(`tour:${t.slug}`);
    await client.query(
      `INSERT INTO tours(
         id, business_id, title, slug, destination_city, departure_city, duration_days, duration_nights,
         category, summary, description, hero_image, gallery_images, price_vnd, capacity, available_capacity,
         rating, review_count, inclusions, exclusions, highlights, itinerary_days, is_template, status
       ) VALUES (
         $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'[]'::jsonb,$13,$14,$15,$16,$17,
         $18::jsonb,$19::jsonb,$20::jsonb,$21::jsonb,false,'APPROVED'
       )
       ON CONFLICT (slug) DO NOTHING`,
      [
        tourId, tourBiz, t.title, t.slug, t.destinationCity, t.departureCity, t.durationDays, t.durationNights,
        t.category, t.summary, t.description, t.heroImage, t.priceVND, t.capacity, t.availableCapacity,
        t.rating, t.reviewCount, JSON.stringify(t.inclusions), JSON.stringify(t.exclusions),
        JSON.stringify(t.highlights), JSON.stringify(t.itineraryDays),
      ]
    );
  }
  console.log(`Seeded ${TOURS.length} tours.`);

  // 5. Seed Tickets
  for (const tk of TICKETS) {
    const ticketId = detUuid(`ticket:${tk.title}`);
    await client.query(
      `INSERT INTO tickets(
         id, business_id, title, type, operator, departure_city, arrival_city,
         departure_time, duration, price, original_price, available_seats, capacity,
         features, image_url, status
       ) VALUES (
         $1,$2,$3,$4,$5,$6,$7,'2026-12-20T08:00:00+07:00',$8,$9,$10,$11,$12,$13::jsonb,$14,'ACTIVE'
       )
       ON CONFLICT (id) DO NOTHING`,
      [
        ticketId, tourBiz, tk.title, tk.type, tk.operator, tk.departureCity, tk.arrivalCity,
        tk.duration, tk.price, tk.originalPrice, tk.availableSeats, tk.capacity,
        JSON.stringify(tk.features), tk.imageUrl,
      ]
    );
  }
  console.log(`Seeded ${TICKETS.length} tickets.`);

  // 6. Seed Blog Posts
  for (const b of BLOGS) {
    const blogId = detUuid(`blog:${b.slug}`);
    await client.query(
      `INSERT INTO blog_posts(
         id, business_id, author_id, author_name, title, slug, excerpt, content,
         destination_name, cover_image, cost_estimate, trip_duration, tags, likes_count,
         is_featured, status
       ) VALUES (
         $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::jsonb,$14,true,'APPROVED'
       )
       ON CONFLICT (slug) DO NOTHING`,
      [
        blogId, tourBiz, authorId, authorName, b.title, b.slug, b.excerpt, b.content,
        b.destinationName, b.coverImage, b.costEstimate, b.tripDuration,
        JSON.stringify(b.tags), b.likesCount,
      ]
    );
  }
  console.log(`Seeded ${BLOGS.length} blog posts.`);

  await client.end();
  console.log('ALL RICH LOCAL DATA SEEDED SUCCESSFULLY!');
}

main().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
