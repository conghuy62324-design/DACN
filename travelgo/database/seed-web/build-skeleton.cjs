// Sinh khung dữ liệu cố định (deterministic) cho bộ dữ liệu web: mỗi dịch vụ 57 mục, gán điểm đến,
// phân loại, số đánh giá. Nội dung chữ (tên, mô tả, bình luận) do người/agent điền vào data/*.json theo khung này.
// Chạy: node travelgo/database/seed-web/build-skeleton.cjs
const fs = require('node:fs');
const path = require('node:path');

let seed = 20261216;
const rand = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const pick = (arr) => arr[Math.floor(rand() * arr.length)];
const between = (a, b) => a + Math.floor(rand() * (b - a + 1));

// id = tourism destination id trong backend/src/geography/vietnam.ts; province theo danh mục 34 tỉnh/thành.
const DESTINATIONS = [
  { id: 'ha-noi', name: 'Hà Nội', provinceCode: '01', province: 'Hà Nội', lat: 21.0285, lng: 105.8542, photo: 'ha-noi', coastal: false },
  { id: 'ho-chi-minh', name: 'Hồ Chí Minh', provinceCode: '79', province: 'Thành phố Hồ Chí Minh', lat: 10.7769, lng: 106.7009, photo: 'ho-chi-minh', coastal: false },
  { id: 'da-nang', name: 'Đà Nẵng', provinceCode: '48', province: 'Đà Nẵng', lat: 16.0544, lng: 108.2022, photo: 'da-nang', coastal: true },
  { id: 'hoi-an', name: 'Hội An', provinceCode: '48', province: 'Đà Nẵng', lat: 15.8801, lng: 108.338, photo: 'hoi-an', coastal: true },
  { id: 'hue', name: 'Huế', provinceCode: '46', province: 'Huế', lat: 16.4637, lng: 107.5909, photo: 'hue', coastal: false },
  { id: 'nha-trang', name: 'Nha Trang', provinceCode: '56', province: 'Khánh Hòa', lat: 12.2388, lng: 109.1967, photo: 'nha-trang', coastal: true },
  { id: 'da-lat', name: 'Đà Lạt', provinceCode: '68', province: 'Lâm Đồng', lat: 11.9404, lng: 108.4583, photo: 'da-lat-lake', coastal: false },
  { id: 'phu-quoc', name: 'Phú Quốc', provinceCode: '91', province: 'An Giang', lat: 10.2899, lng: 103.984, photo: 'phu-quoc', coastal: true },
  { id: 'ha-long', name: 'Hạ Long', provinceCode: '22', province: 'Quảng Ninh', lat: 20.9599, lng: 107.0425, photo: 'ha-long', coastal: true },
  { id: 'sa-pa', name: 'Sa Pa', provinceCode: '15', province: 'Lào Cai', lat: 22.3364, lng: 103.8438, photo: 'sa-pa', coastal: false },
  { id: 'vung-tau', name: 'Vũng Tàu', provinceCode: '79', province: 'Thành phố Hồ Chí Minh', lat: 10.346, lng: 107.0843, photo: 'vung-tau', coastal: true },
  { id: 'quy-nhon', name: 'Quy Nhơn', provinceCode: '52', province: 'Gia Lai', lat: 13.7829, lng: 109.2196, photo: 'quy-nhon-coast', coastal: true },
];
const PER_SERVICE = 57;
// 57 mục chia cho 12 điểm đến: 9 điểm đến có 5 mục, 3 điểm đến có 4 mục (xoay vòng để mỗi dịch vụ lệch khác nhau).
const destinationFor = (i, shift) => DESTINATIONS[(i + shift) % DESTINATIONS.length];
const key = (prefix, i) => prefix + String(i + 1).padStart(2, '0');

const hotels = Array.from({ length: PER_SERVICE }, (_, i) => {
  const d = destinationFor(i, 0);
  const type = pick(['hotel', 'hotel', 'hotel', 'resort', 'homestay', 'villa', 'apartment', 'guesthouse']);
  const priceTier = type === 'resort' || type === 'villa' ? pick(['upscale', 'luxury']) : type === 'homestay' || type === 'guesthouse' ? pick(['budget', 'mid']) : pick(['budget', 'mid', 'mid', 'upscale']);
  const features = [];
  if (d.coastal && rand() < 0.6) features.push('gần biển');
  if (d.id === 'da-lat' || d.id === 'sa-pa') features.push(pick(['view đồi núi', 'view thung lũng']));
  if (['upscale', 'luxury'].includes(priceTier) || type === 'resort') features.push('hồ bơi');
  if (rand() < 0.7) features.push('bữa sáng');
  if (rand() < 0.5) features.push('bãi đỗ xe');
  if (priceTier === 'luxury' && rand() < 0.7) features.push('spa');
  if (rand() < 0.3) features.push('phù hợp gia đình');
  return { key: key('h', i), destination: d.id, accommodationType: type, priceTier, features, roomTypes: between(2, 4), reviewCount: between(5, 7) };
});

const restaurants = Array.from({ length: PER_SERVICE }, (_, i) => {
  const d = destinationFor(i, 3);
  const cuisines = [...new Set([pick(d.coastal ? ['seafood', 'seafood', 'vietnamese', 'local'] : ['vietnamese', 'local', 'bbq_hotpot']), ...(rand() < 0.4 ? [pick(['family', 'vegetarian', 'buffet', 'international', 'bbq_hotpot'])] : [])])];
  return { key: key('r', i), destination: d.id, cuisines, priceTier: pick(['budget', 'budget', 'mid', 'mid', 'upscale']), reviewCount: between(5, 7) };
});

const ATTRACTION_KINDS = ['thiên nhiên', 'di tích lịch sử', 'đền chùa', 'bảo tàng', 'chợ / phố đi bộ', 'bãi biển', 'công viên / vui chơi', 'điểm ngắm cảnh'];
const attractions = Array.from({ length: PER_SERVICE }, (_, i) => {
  const d = destinationFor(i, 6);
  return { key: key('a', i), destination: d.id, kindHint: pick(ATTRACTION_KINDS), reviewCount: between(5, 7) };
});

const tours = Array.from({ length: PER_SERVICE }, (_, i) => {
  const d = destinationFor(i, 9);
  const category = d.coastal ? pick(['beach', 'beach', 'nature', 'resort', 'adventure', 'culture']) : pick(['culture', 'culture', 'nature', 'adventure']);
  const durationDays = pick([1, 1, 2, 2, 3, 3, 4]);
  return { key: key('t', i), destination: d.id, category, durationDays, durationNights: Math.max(0, durationDays - 1), reviewCount: between(5, 7) };
});

// Tuyến theo loại phương tiện: máy bay chỉ giữa các thành phố có sân bay, tàu theo tuyến đường sắt có thật.
const ROUTES = {
  flight: [['Hà Nội', 'Hồ Chí Minh'], ['Hà Nội', 'Đà Nẵng'], ['Hồ Chí Minh', 'Phú Quốc'], ['Hồ Chí Minh', 'Đà Lạt'], ['Hà Nội', 'Phú Quốc'], ['Hà Nội', 'Nha Trang'], ['Hồ Chí Minh', 'Huế'], ['Hà Nội', 'Quy Nhơn'], ['Hồ Chí Minh', 'Đà Nẵng']],
  bus: [['Hà Nội', 'Sa Pa'], ['Hà Nội', 'Hạ Long'], ['Hồ Chí Minh', 'Vũng Tàu'], ['Hồ Chí Minh', 'Đà Lạt'], ['Đà Nẵng', 'Huế'], ['Đà Nẵng', 'Hội An'], ['Nha Trang', 'Đà Lạt'], ['Hồ Chí Minh', 'Nha Trang']],
  train: [['Hà Nội', 'Hồ Chí Minh'], ['Hà Nội', 'Đà Nẵng'], ['Đà Nẵng', 'Huế'], ['Hồ Chí Minh', 'Nha Trang'], ['Hồ Chí Minh', 'Quy Nhơn'], ['Hà Nội', 'Huế']],
};
const TICKET_TYPES = ['flight', 'flight', 'bus', 'bus', 'train', 'sightseeing', 'tour'];
const tickets = Array.from({ length: PER_SERVICE }, (_, i) => {
  const type = pick(TICKET_TYPES);
  let [from, to] = pick(ROUTES[type] || ROUTES.bus);
  if (rand() < 0.5) [from, to] = [to, from];
  if (type === 'sightseeing' || type === 'tour') { const d = destinationFor(i, 1); from = d.name; to = d.name; }
  return { key: key('k', i), type, departureCity: from, arrivalCity: to, departureInDays: between(3, 75) };
});

const BLOG_THEMES = ['lịch trình', 'ăn gì', 'kinh nghiệm', 'mùa đẹp nhất', 'đi tiết kiệm', 'đi cùng gia đình', 'chụp ảnh đẹp', 'khám phá văn hóa'];
const blogs = Array.from({ length: PER_SERVICE }, (_, i) => {
  const d = destinationFor(i, 5);
  return { key: key('b', i), destination: d.id, theme: pick(BLOG_THEMES) };
});

const skeleton = { version: 1, destinations: DESTINATIONS, hotels, restaurants, attractions, tours, tickets, blogs };
const out = path.join(__dirname, 'skeleton.json');
fs.writeFileSync(out, JSON.stringify(skeleton, null, 1) + '\n');
const sum = (a) => a.reduce((s, x) => s + x.reviewCount, 0);
console.log('skeleton.json:', { hotels: hotels.length, restaurants: restaurants.length, attractions: attractions.length, tours: tours.length, tickets: tickets.length, blogs: blogs.length,
  reviews: { hotels: sum(hotels), restaurants: sum(restaurants), attractions: sum(attractions), tours: sum(tours) } });
