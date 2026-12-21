export type VietnamRegion = 'bac' | 'trung' | 'nam';

export interface ProvinceNavPoint {
  name: string;
  region: VietnamRegion;
  lat: number;
  lon: number;
  highlight: string;
  image: string;
}

export const VIETNAM_NAV_PROVINCES: ProvinceNavPoint[] = [
  // Miền Bắc
  { name: 'Hà Nội', region: 'bac', lat: 21.0285, lon: 105.8542, highlight: 'Hồ Hoàn Kiếm · Phố cổ', image: '/images/travel/ha-noi-960.webp' },
  { name: 'Hạ Long', region: 'bac', lat: 20.9599, lon: 107.0425, highlight: 'Vịnh Hạ Long · Bãi Cháy', image: '/images/travel/ha-long-960.webp' },
  { name: 'Sa Pa', region: 'bac', lat: 22.3364, lon: 103.8438, highlight: 'Fansipan · Bản Cát Cát', image: '/images/travel/sa-pa-960.webp' },
  { name: 'Ninh Bình', region: 'bac', lat: 20.2506, lon: 105.9745, highlight: 'Tràng An · Hang Múa', image: '/images/travel/ha-long-bay-960.webp' },
  { name: 'Hải Phòng', region: 'bac', lat: 20.8449, lon: 106.6881, highlight: 'Đảo Cát Bà · Đồ Sơn', image: '/images/travel/ha-long-bay-960.webp' },
  { name: 'Cao Bằng', region: 'bac', lat: 22.6657, lon: 106.2579, highlight: 'Thác Bản Giốc · Pác Bó', image: '/images/travel/fansipan-clouds-960.webp' },
  { name: 'Điện Biên', region: 'bac', lat: 21.3860, lon: 103.0230, highlight: 'Đồi A1 · Đèo Pha Đin', image: '/images/travel/fansipan-clouds-960.webp' },
  { name: 'Sơn La', region: 'bac', lat: 21.3256, lon: 103.9188, highlight: 'Cao nguyên Mộc Châu', image: '/images/travel/fansipan-clouds-960.webp' },
  { name: 'Lai Châu', region: 'bac', lat: 22.3864, lon: 103.4703, highlight: 'Đèo Ô Quy Hồ · Sìn Hồ', image: '/images/travel/sa-pa-960.webp' },
  { name: 'Tuyên Quang', region: 'bac', lat: 21.8236, lon: 105.2180, highlight: 'Na Hang · Cao nguyên đá', image: '/images/travel/sa-pa-960.webp' },
  { name: 'Lạng Sơn', region: 'bac', lat: 21.8537, lon: 106.7615, highlight: 'Đỉnh Mẫu Sơn · Chùa Tam Thanh', image: '/images/travel/fansipan-clouds-960.webp' },
  { name: 'Thái Nguyên', region: 'bac', lat: 21.5942, lon: 105.8482, highlight: 'Hồ Núi Cốc · Đồi chè Tân Cương', image: '/images/travel/ha-noi-960.webp' },
  { name: 'Phú Thọ', region: 'bac', lat: 21.3227, lon: 105.4020, highlight: 'Đền Hùng · Đồi chè Long Cốc', image: '/images/travel/ha-noi-960.webp' },
  { name: 'Bắc Ninh', region: 'bac', lat: 21.1861, lon: 106.0763, highlight: 'Chùa Dâu · Làng tranh Đông Hồ', image: '/images/travel/ha-noi-960.webp' },
  { name: 'Hưng Yên', region: 'bac', lat: 20.6464, lon: 106.0511, highlight: 'Phố Hiến · Làng Nôm', image: '/images/travel/ha-noi-960.webp' },

  // Miền Trung & Tây Nguyên
  { name: 'Đà Nẵng', region: 'trung', lat: 16.0544, lon: 108.2022, highlight: 'Cầu Rồng · Biển Mỹ Khê', image: '/images/travel/da-nang-960.webp' },
  { name: 'Huế', region: 'trung', lat: 16.4637, lon: 107.5909, highlight: 'Đại Nội · Sông Hương', image: '/images/travel/hue-960.webp' },
  { name: 'Hội An', region: 'trung', lat: 15.8801, lon: 108.3380, highlight: 'Phố cổ · Chùa Cầu', image: '/images/travel/hoi-an-960.webp' },
  { name: 'Nha Trang', region: 'trung', lat: 12.2388, lon: 109.1967, highlight: 'Vịnh Nha Trang · Tháp Bà', image: '/images/travel/nha-trang-960.webp' },
  { name: 'Đà Lạt', region: 'trung', lat: 11.9404, lon: 108.4583, highlight: 'Hồ Xuân Hương · Đồi chè Cầu Đất', image: '/images/travel/da-lat-lake-960.webp' },
  { name: 'Quy Nhơn', region: 'trung', lat: 13.7830, lon: 109.2197, highlight: 'Kỳ Co · Eo Gió', image: '/images/travel/quy-nhon-coast-960.webp' },
  { name: 'Đắk Lắk', region: 'trung', lat: 12.6667, lon: 108.0378, highlight: 'Buôn Ma Thuột · Hồ Lắk', image: '/images/travel/xuan-huong-960.webp' },
  { name: 'Thanh Hóa', region: 'trung', lat: 19.8067, lon: 105.7852, highlight: 'Sầm Sơn · Pù Luông', image: '/images/travel/quy-nhon-coast-960.webp' },
  { name: 'Nghệ An', region: 'trung', lat: 18.6796, lon: 105.6813, highlight: 'Cửa Lò · Làng Sen', image: '/images/travel/quy-nhon-coast-960.webp' },
  { name: 'Hà Tĩnh', region: 'trung', lat: 18.3428, lon: 105.9057, highlight: 'Biển Thiên Cầm · Chùa Hương Tích', image: '/images/travel/hue-citadel-960.webp' },
  { name: 'Quảng Trị', region: 'trung', lat: 16.8163, lon: 107.1003, highlight: 'Thành cổ · Phong Nha', image: '/images/travel/hue-citadel-960.webp' },
  { name: 'Quảng Ngãi', region: 'trung', lat: 15.1214, lon: 108.8044, highlight: 'Đảo Lý Sơn · Biển Mỹ Khê', image: '/images/travel/quy-nhon-coast-960.webp' },

  // Miền Nam
  { name: 'Thành phố Hồ Chí Minh', region: 'nam', lat: 10.7769, lon: 106.7009, highlight: 'Chợ Bến Thành · Dinh Độc Lập', image: '/images/travel/ho-chi-minh-960.webp' },
  { name: 'Vũng Tàu', region: 'nam', lat: 10.3460, lon: 107.0843, highlight: 'Bãi Sau · Tượng Chúa Kitô', image: '/images/travel/vung-tau-960.webp' },
  { name: 'Phú Quốc', region: 'nam', lat: 10.2270, lon: 103.9630, highlight: 'Bãi Sao · Sunset Town', image: '/images/travel/phu-quoc-960.webp' },
  { name: 'Cần Thơ', region: 'nam', lat: 10.0452, lon: 105.7469, highlight: 'Chợ nổi Cái Răng · Bến Ninh Kiều', image: '/images/travel/ho-chi-minh-960.webp' },
  { name: 'Tây Ninh', region: 'nam', lat: 11.3100, lon: 106.0983, highlight: 'Núi Bà Đen · Tòa Thánh', image: '/images/travel/ho-chi-minh-960.webp' },
  { name: 'Đồng Nai', region: 'nam', lat: 10.9574, lon: 106.8427, highlight: 'VQG Nam Cát Tiên · Hồ Trị An', image: '/images/travel/vung-tau-960.webp' },
  { name: 'Vĩnh Long', region: 'nam', lat: 10.2537, lon: 105.9722, highlight: 'Cù lao An Bình · Vườn trái cây', image: '/images/travel/ho-chi-minh-960.webp' },
  { name: 'Đồng Tháp', region: 'nam', lat: 10.4563, lon: 105.6350, highlight: 'Làng hoa Sa Đéc · Tràm Chim', image: '/images/travel/ho-chi-minh-960.webp' },
  { name: 'Cà Mau', region: 'nam', lat: 9.1768, lon: 105.1524, highlight: 'Đất Mũi · Rừng U Minh Hạ', image: '/images/travel/phu-quoc-960.webp' },
];

export interface InterProvinceRoutePreset {
  from: string;
  to: string;
  estDistance: string;
  estDuration: string;
  image: string;
  tag: string;
}

export const POPULAR_INTERPROVINCE_ROUTES: InterProvinceRoutePreset[] = [
  { from: 'Thành phố Hồ Chí Minh', to: 'Đà Lạt', estDistance: '~305 km', estDuration: '~6 giờ', image: '/images/travel/da-lat-lake-960.webp', tag: 'Cao nguyên' },
  { from: 'Hà Nội', to: 'Hạ Long', estDistance: '~155 km', estDuration: '~2 giờ 30 phút', image: '/images/travel/ha-long-960.webp', tag: 'Di sản biển' },
  { from: 'Hà Nội', to: 'Sa Pa', estDistance: '~315 km', estDuration: '~5 giờ 30 phút', image: '/images/travel/sa-pa-960.webp', tag: 'Săn mây' },
  { from: 'Đà Nẵng', to: 'Huế', estDistance: '~95 km', estDuration: '~2 giờ 15 phút', image: '/images/travel/hue-960.webp', tag: 'Đèo Hải Vân' },
  { from: 'Thành phố Hồ Chí Minh', to: 'Vũng Tàu', estDistance: '~105 km', estDuration: '~2 giờ', image: '/images/travel/vung-tau-960.webp', tag: 'Cuối tuần' },
  { from: 'Thành phố Hồ Chí Minh', to: 'Nha Trang', estDistance: '~430 km', estDuration: '~6 giờ 30 phút', image: '/images/travel/nha-trang-960.webp', tag: 'Cao tốc biển' },
  { from: 'Đà Nẵng', to: 'Hội An', estDistance: '~29 km', estDuration: '~45 phút', image: '/images/travel/hoi-an-960.webp', tag: 'Phố cổ' },
  { from: 'Hà Nội', to: 'Ninh Bình', estDistance: '~95 km', estDuration: '~1 giờ 45 phút', image: '/images/travel/ha-long-bay-960.webp', tag: 'Di sản Tràng An' },
];

export function findProvincePoint(name: string): ProvinceNavPoint | undefined {
  const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').toLowerCase().trim();
  const q = norm(name);
  return VIETNAM_NAV_PROVINCES.find((p) => norm(p.name) === q);
}
