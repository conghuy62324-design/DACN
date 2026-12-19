// Nạp bộ dữ liệu web (khách sạn, nhà hàng, điểm tham quan, tour, vé, cẩm nang, khách hàng, đánh giá) vào PostgreSQL.
// Nguồn: travelgo/database/seed-web/{skeleton.json,data/*.json} (kiểm bằng validate.cjs trước).
// Chạy từ travelgo/backend (đọc DB_HOST/DB_PORT/DB_NAME/DB_USER/DB_PASSWORD trong .env):
//   node scripts/seed-web-data.cjs            nạp (chạy lại an toàn: bỏ qua bản ghi đã có, gia hạn lịch phòng 30 ngày tới)
//   node scripts/seed-web-data.cjs --clear    xóa toàn bộ dữ liệu do script này tạo
// Ảnh khách sạn: cần HOTEL_MEDIA_DIR (thư mục tuyệt đối mà backend dùng cho /api/hotel-media).
const fs = require('node:fs');
const path = require('node:path');
const { createHash, randomBytes, scryptSync } = require('node:crypto');
const { spawnSync } = require('node:child_process');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const { Client } = require('pg');

const SEED_DIR = path.join(__dirname, '..', '..', 'database', 'seed-web');
const PHOTO_DIR = path.join(__dirname, '..', '..', 'frontend', 'public', 'images', 'travel');
const NAMESPACE = 'hugo-web-data-v1';
const CUSTOMERS = 250;
const INVENTORY_DAYS = 30; // giữ dưới giới hạn 6000 dòng/lần đọc của HotelReadService khi tìm không có ngày
const CLEAR = process.argv.includes('--clear');

const uuid = (label) => { const h = createHash('sha256').update(NAMESPACE + ':' + label).digest('hex'); return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`; };
const readJson = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const slugify = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').replace(/[đĐ]/g, 'd').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80);
let seed = 7;
const rand = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const photo = (id, width = 1600) => { const f = fs.readdirSync(PHOTO_DIR).filter((x) => x.startsWith(id + '-')).sort((a, b) => parseInt(b.split('-').pop()) - parseInt(a.split('-').pop())); const best = f.find((x) => parseInt(x.split('-').pop()) <= width) || f[f.length - 1]; return best ? '/images/travel/' + best : '/images/catalog-demo.svg'; };
const INTERIORS = ['interior-london', 'interior-aria-02', 'interior-aria-03', 'interior-aria-04', 'interior-aria-09', 'interior-lobby', 'interior-modern', 'interior-cozy', 'interior-drake', 'interior-royal', 'interior-palace', 'interior-riff'];
const BUSINESS_TYPE = { hotel: 'HOTEL', resort: 'RESORT', homestay: 'HOMESTAY', villa: 'RESORT', apartment: 'HOTEL', guesthouse: 'HOMESTAY' };
const env = () => (process.env.NODE_ENV === 'production' ? 'production' : process.env.NODE_ENV === 'test' ? 'test' : 'development');
// Tiện ích cấp khách sạn: frontend/bộ lọc dùng mã (HotelPublicDetail propertyLabels); chữ không khớp mã đưa vào services.
const PROPERTY_CODES = [['WIFI', /wi-?fi|internet/i], ['POOL', /hồ bơi|bể bơi/i], ['PARKING', /đỗ xe|bãi xe|gửi xe|giữ xe/i], ['ELEVATOR', /thang máy/i],
  ['GYM', /gym|phòng tập|thể hình/i], ['SPA', /spa|massage/i], ['RESTAURANT', /nhà hàng/i], ['RECEPTION', /lễ tân/i], ['FAMILY', /trẻ em|gia đình|khu vui chơi/i]];
const splitAmenities = (list) => {
  const codes = new Set(), services = [];
  for (const text of list) { const hit = PROPERTY_CODES.filter(([, re]) => re.test(text)); if (hit.length) hit.forEach(([c]) => codes.add(c)); else services.push(text); }
  return { codes: [...codes], services };
};
// Trang chi tiết dùng các khóa children/pets/smoking/general (HotelPublicDetail policyLabels).
const policiesOf = (h) => ({ children: h.policies.children, pets: h.policies.pets, smoking: h.policies.smoking, general: `Giường phụ: ${h.policies.extraBed}` });

function loadData() {
  const sk = readJson(path.join(SEED_DIR, 'skeleton.json'));
  const D = (f) => readJson(path.join(SEED_DIR, 'data', f));
  const reviews = {};
  for (const service of ['hotels', 'restaurants', 'attractions', 'tours']) {
    reviews[service] = fs.readdirSync(path.join(SEED_DIR, 'data')).filter((f) => f.startsWith(`reviews-${service}-`)).sort().flatMap((f) => D(f));
  }
  return { sk, hotels: D('hotels.json'), restaurants: D('restaurants.json'), attractions: D('attractions.json'), tours: D('tours.json'), tickets: D('tickets.json'), blogs: D('blogs.json'), reviews };
}

function customers() {
  const ho = ['Nguyễn', 'Trần', 'Lê', 'Phạm', 'Hoàng', 'Huỳnh', 'Phan', 'Vũ', 'Võ', 'Đặng', 'Bùi', 'Đỗ', 'Hồ', 'Ngô', 'Dương', 'Lý', 'Đinh', 'Trương', 'Lâm', 'Mai', 'Tạ', 'Cao', 'Châu', 'Quách'];
  const dem = ['Văn', 'Thị', 'Minh', 'Ngọc', 'Thanh', 'Hoài', 'Quốc', 'Gia', 'Thu', 'Đức', 'Bảo', 'Phương', 'Hữu', 'Khánh', 'Kim', 'Tuấn', 'Hồng', 'Anh'];
  const ten = ['An', 'Bình', 'Châu', 'Dung', 'Duy', 'Giang', 'Hà', 'Hải', 'Hạnh', 'Hiếu', 'Hòa', 'Hùng', 'Huy', 'Hương', 'Khoa', 'Lan', 'Linh', 'Long', 'Mai', 'Nam', 'Nga', 'Nhi', 'Phong', 'Phúc', 'Quân', 'Quyên', 'Sơn', 'Tâm', 'Thảo', 'Thịnh', 'Trang', 'Trí', 'Trung', 'Tú', 'Vy', 'Yến', 'Khải', 'Ngân', 'Đạt', 'Vân'];
  const out = [], seen = new Set();
  for (let i = 0; out.length < CUSTOMERS; i++) {
    const name = `${ho[(i * 7) % ho.length]} ${dem[(i * 5 + Math.floor(i / 3)) % dem.length]} ${ten[(i * 11 + Math.floor(i / 2)) % ten.length]}`;
    if (seen.has(name)) continue; seen.add(name);
    const n = out.length + 1;
    out.push({ key: 'u' + String(n).padStart(3, '0'), id: uuid('user-' + n), fullName: name, email: `${slugify(name).replace(/-/g, '.')}.${n}@hugotravel.test`, createdDaysAgo: 420 + ((n * 37) % 300) });
  }
  return out;
}

async function connect() {
  for (const k of ['DB_HOST', 'DB_NAME', 'DB_USER']) if (!process.env[k]) throw Error('Thiếu biến môi trường ' + k + ' (xem backend/.env)');
  if (process.env.NODE_ENV === 'production' && process.env.SEED_WEB_ALLOW_PRODUCTION !== 'yes') throw Error('NODE_ENV=production: từ chối nạp. Đặt SEED_WEB_ALLOW_PRODUCTION=yes nếu thật sự muốn.');
  const client = new Client({ host: process.env.DB_HOST, port: Number(process.env.DB_PORT || 5432), database: process.env.DB_NAME, user: process.env.DB_USER, password: process.env.DB_PASSWORD, ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : false, connectionTimeoutMillis: 5000 });
  await client.connect();
  return client;
}

// ---------------------------------------------------------------- nạp
async function seedAll(client, data) {
  const { sk, reviews } = data;
  const destById = Object.fromEntries(sk.destinations.map((d) => [d.id, d]));
  const people = customers();
  const q = (sql, params) => client.query(sql, params);
  const stats = {};
  const count = (k, r) => { stats[k] = (stats[k] || 0) + (r.rowCount || 0); };
  const now = new Date();
  const daysAgo = (d) => new Date(now.getTime() - d * 86400000);

  // Khách hàng: mật khẩu ngẫu nhiên không lưu lại (không đăng nhập được), có đồng ý analytics/cá nhân hóa như người dùng bật trong hồ sơ.
  for (const u of people) {
    const salt = randomBytes(16).toString('hex');
    const hash = `scrypt$${salt}$${scryptSync(randomBytes(24).toString('hex'), salt, 64).toString('hex')}`;
    const created = daysAgo(u.createdDaysAgo);
    count('users', await q(`INSERT INTO users(id,full_name,email,password_hash,role,created_at,updated_at) VALUES($1,$2,$3,$4,'user',$5,$5) ON CONFLICT DO NOTHING`, [u.id, u.fullName, u.email, hash, created]));
    await q(`UPDATE users SET email_verified_at=COALESCE(email_verified_at,$2) WHERE id=$1`, [u.id, created]).catch(() => {});
    await q(`INSERT INTO user_roles(user_id,role,created_at) VALUES($1,'CUSTOMER',$2) ON CONFLICT DO NOTHING`, [u.id, created]);
    await q(`INSERT INTO user_telemetry_consents(user_id,analytics_enabled,personalization_enabled,policy_version,consented_at,updated_at) VALUES($1,true,true,'1.0',$2,$2) ON CONFLICT DO NOTHING`, [u.id, created]);
  }

  const business = async (keyLabel, name, type, d, address) => {
    const id = uuid('business-' + keyLabel);
    count('businesses', await q(`INSERT INTO businesses(id,name,type,email,phone,address,city,status,created_at,updated_at) VALUES($1,$2,$3,$4,'0900000000',$5,$6,'ACTIVE',now()-interval '200 days',now()) ON CONFLICT DO NOTHING`,
      [id, name, type, `lienhe.${slugify(name).slice(0, 40)}@hugotravel.test`, address, d.name]));
    return id;
  };
  const place = async (id, p) => {
    count('places', await q(`INSERT INTO places(id,name,slug,category,summary,description,city,province,address,latitude,longitude,location,price_from,rating,review_count,bayesian_rating,duration,hero_image,gallery_images,highlights,amenities,opening_hours,business_id,status,catalog_metadata,approved_at,is_featured,created_at,updated_at)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,ST_SetSRID(ST_MakePoint($11,$10),4326),$12,0,0,0,$13,$14,$15,$16,$17,$18,$19,'APPROVED',$20,now()-interval '150 days',$21,now()-interval '180 days',now())
      ON CONFLICT DO NOTHING`,
      [id, p.name, p.slug, p.category, p.summary, p.description, p.city, p.province, p.address, p.lat, p.lng, p.priceFrom || 0, p.duration || null, p.hero, JSON.stringify(p.gallery || []), JSON.stringify(p.highlights || []), JSON.stringify(p.amenities || []), JSON.stringify(p.openingHours || {}), p.businessId || null, JSON.stringify(p.meta || {}), !!p.featured]));
  };

  // Khách sạn
  for (let i = 0; i < data.hotels.length; i++) {
    const h = data.hotels[i], s = sk.hotels[i], d = destById[s.destination];
    const placeId = uuid('place-' + h.key);
    const street = `${h.houseNumber} ${h.streetName}`;
    const businessId = await business(h.key, h.businessName, BUSINESS_TYPE[s.accommodationType], d, `${street}, ${h.ward}, ${d.province}`);
    const minPrice = Math.min(...h.rooms.map((r) => r.baseVnd));
    const { codes: amenityCodes, services } = splitAmenities(h.amenities);
    await place(placeId, { name: h.name, slug: `${slugify(h.name)}-${h.key}`, category: 'hotel', summary: h.summary, description: h.description, city: d.name, province: d.province, address: `${street}, ${h.ward}, ${d.name}`,
      lat: h.lat, lng: h.lng, priceFrom: Math.round(minPrice * 0.9 / 1000) * 1000, hero: photo(d.photo), gallery: [photo(d.photo, 960), photo(INTERIORS[i % INTERIORS.length], 960)], highlights: s.features, amenities: amenityCodes,
      businessId, meta: { accommodationType: s.accommodationType, ...(h.starRating ? { partnerDeclaredStarRating: h.starRating } : {}) }, featured: i % 6 === 0 });
    const exists = await q('SELECT 1 FROM hotel_profiles WHERE place_id=$1', [placeId]);
    if (!exists.rowCount) {
      await q(`INSERT INTO hotel_profiles(place_id,business_id,check_in_time,check_out_time,services,policies,published_snapshot) VALUES($1,$2,'14:00','12:00',$3,$4,$5)`,
        [placeId, businessId, JSON.stringify(services), JSON.stringify(policiesOf(h)), JSON.stringify({ profile: { checkInTime: '14:00:00', checkOutTime: '12:00:00' } })]);
      await q(`INSERT INTO hotel_addresses(place_id,house_number,street_name,ward_or_commune,province_code,province_or_city,tourism_destination_id,full_address,normalized_address,latitude,longitude,coordinate_status,source)
        VALUES($1,$2,$3,$4,$5,$6,$7,'','',$8,$9,'PARTNER_PROVIDED','PARTNER_PROFILE')`, [placeId, String(h.houseNumber), h.streetName, h.ward, d.provinceCode, d.province, 'destination:' + d.id, h.lat, h.lng]);
      const breakfast = s.features.includes('bữa sáng');
      for (let j = 0; j < h.rooms.length; j++) {
        const r = h.rooms[j], roomId = uuid(`room-${h.key}-${j}`);
        await q(`INSERT INTO hotel_room_types(id,place_id,name,description,area_m2,bedrooms,bathrooms,beds,extra_bed_available,max_occupancy,max_adults,max_children,view,balcony,has_window,kitchen,private_bathroom,amenities,status)
          VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,true,$15,true,$16,'ACTIVE')`,
          [roomId, placeId, r.name, r.description, r.areaM2, r.bedrooms, r.bathrooms, JSON.stringify(r.beds), r.maxAdults >= 2, r.maxAdults + r.maxChildren, r.maxAdults, r.maxChildren, r.view, r.balcony, r.kitchen, r.amenities]);
        const child = r.maxChildren > 0 ? 'INCLUDED' : 'NOT_ALLOWED';
        const plans = [
          { id: uuid(`rate-${h.key}-${j}-flex`), name: breakfast ? 'Linh hoạt · Kèm bữa sáng' : 'Linh hoạt · Chỉ phòng', amount: Math.round(r.baseVnd * (breakfast ? 1.1 : 1) / 1000) * 1000, meal: breakfast ? 'BREAKFAST_INCLUDED' : 'ROOM_ONLY',
            cancellation: { kind: 'FREE_UNTIL_CUTOFF', cutoffHours: 48, terms: 'Hủy miễn phí đến 48 giờ trước ngày nhận phòng; sau thời hạn này tính phí đêm đầu tiên.' } },
          { id: uuid(`rate-${h.key}-${j}-saver`), name: 'Tiết kiệm · Không hoàn hủy', amount: Math.round(r.baseVnd * 0.9 / 1000) * 1000, meal: 'ROOM_ONLY',
            cancellation: { kind: 'NON_REFUNDABLE', cutoffHours: null, terms: 'Giá ưu đãi, không hoàn tiền và không đổi ngày sau khi đặt.' } },
        ];
        for (const p of plans) {
          await q(`INSERT INTO hotel_rate_plans(id,place_id,room_type_id,name,base_amount_vnd,valid_from,valid_until,min_nights,max_nights,included_adults,extra_adult_vnd_per_night,child_policy,child_bands,meal_plan,cancellation,tax,fees,mandatory_fees_known,status)
            VALUES($1,$2,$3,$4,$5,CURRENT_DATE - 1,CURRENT_DATE + 365,1,30,$6,NULL,$7,'[]',$8,$9,$10,'[]',true,'ACTIVE')`,
            [p.id, placeId, roomId, p.name, p.amount, r.maxAdults, child, p.meal, JSON.stringify(p.cancellation), JSON.stringify({ mode: 'INCLUDED', basisPoints: null })]);
        }
        if (j === 0 && h.promotion) {
          const pr = h.promotion;
          await q(`INSERT INTO hotel_promotions(id,place_id,room_type_id,rate_plan_id,name,description,kind,value,max_discount_vnd,booking_starts_at,booking_ends_at,stay_from,stay_until,min_nights,status)
            VALUES($1,$2,NULL,NULL,$3,$4,$5,$6,$7,now()-interval '1 day',now()+interval '120 days',CURRENT_DATE,CURRENT_DATE + 150,$8,'ACTIVE')`,
            [uuid('promo-' + h.key), placeId, pr.name, pr.description || '', pr.kind, pr.value, pr.maxDiscountVnd || null, pr.minNights]);
        }
      }
    }
    // Lịch tồn phòng: luôn bổ sung cho 30 ngày tới (chạy lại script để gia hạn).
    for (let j = 0; j < h.rooms.length; j++) {
      count('hotel_room_inventory', await q(`INSERT INTO hotel_room_inventory(room_type_id,place_id,stay_date,sellable_quantity) SELECT $1,$2,d::date,$3 FROM generate_series(CURRENT_DATE, CURRENT_DATE + $4::int - 1, interval '1 day') d ON CONFLICT DO NOTHING`,
        [uuid(`room-${h.key}-${j}`), placeId, h.rooms[j].roomCount, INVENTORY_DAYS]));
    }
    await mediaForHotel(client, h, s, d, placeId, i, stats);
    await q('UPDATE hotel_profiles SET approved_content_version=content_version WHERE place_id=$1 AND approved_content_version IS DISTINCT FROM content_version', [placeId]);
  }

  // Nhà hàng
  for (let i = 0; i < data.restaurants.length; i++) {
    const r = data.restaurants[i], s = sk.restaurants[i], d = destById[s.destination];
    const street = `${r.houseNumber} ${r.streetName}`;
    const businessId = await business(r.key, r.businessName, 'RESTAURANT', d, `${street}, ${r.ward}, ${d.province}`);
    const [open, close] = r.openingHours.split(/[–-]/);
    await place(uuid('place-' + r.key), { name: r.name, slug: `${slugify(r.name)}-${r.key}`, category: 'restaurant', summary: r.summary, description: r.description, city: d.name, province: d.province, address: `${street}, ${r.ward}, ${d.name}`,
      lat: r.lat, lng: r.lng, priceFrom: r.priceFromVnd, hero: photo(INTERIORS[(i + 5) % INTERIORS.length]), gallery: [photo(d.photo, 960)], highlights: r.highlights, amenities: r.amenities,
      openingHours: { daily: `${open}–${close}` }, businessId, meta: { cuisines: s.cuisines }, featured: i % 7 === 0 });
  }

  // Điểm tham quan (địa danh công cộng, không thuộc doanh nghiệp)
  for (let i = 0; i < data.attractions.length; i++) {
    const a = data.attractions[i], s = sk.attractions[i], d = destById[s.destination];
    await place(uuid('place-' + a.key), { name: a.name, slug: `${slugify(a.name)}-${a.key}`, category: 'attraction', summary: a.summary, description: a.description, city: d.name, province: d.province, address: a.address,
      lat: a.lat, lng: a.lng, priceFrom: 0, duration: a.duration, hero: photo(d.photo), gallery: [photo(d.photo, 960)], highlights: a.highlights, amenities: a.amenities, featured: i % 6 === 0 });
  }

  // Tour (công ty tour = businesses TOUR_OPERATOR)
  const operatorIds = {};
  for (let i = 0; i < data.tours.length; i++) {
    const t = data.tours[i], s = sk.tours[i], d = destById[s.destination];
    if (!operatorIds[t.operatorName]) operatorIds[t.operatorName] = await business('operator-' + slugify(t.operatorName), t.operatorName, 'TOUR_OPERATOR', d, `Văn phòng ${t.departureCity}`);
    const capacity = t.capacity, available = Math.max(0, capacity - (i % 9));
    count('tours', await q(`INSERT INTO tours(id,business_id,title,slug,destination_city,departure_city,duration_days,duration_nights,category,summary,description,meeting_point,hero_image,gallery_images,price_vnd,capacity,available_capacity,inclusions,exclusions,highlights,itinerary_days,start_date,end_date,status,created_at,updated_at)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,CURRENT_DATE + $22::int,CURRENT_DATE + $22::int + $7::int - 1,'APPROVED',now()-interval '160 days',now()) ON CONFLICT DO NOTHING`,
      [uuid('tour-' + t.key), operatorIds[t.operatorName], t.title, `${slugify(t.title)}-${t.key}`, d.name, t.departureCity, s.durationDays, s.durationNights, s.category, t.summary, t.description, t.meetingPoint, photo(d.photo), JSON.stringify([photo(d.photo, 960)]),
        t.priceVnd, capacity, available, JSON.stringify(t.inclusions), JSON.stringify(t.exclusions), JSON.stringify(t.highlights), JSON.stringify(t.itineraryDays), 7 + (i % 40)]));
  }

  // Vé
  for (let i = 0; i < data.tickets.length; i++) {
    const k = data.tickets[i], s = sk.tickets[i];
    const [hh, mm] = k.departureTime.split(':').map(Number);
    const dep = new Date(now); dep.setUTCHours(hh - 7, mm, 0, 0); dep.setUTCDate(dep.getUTCDate() + s.departureInDays);
    const arr = new Date(dep.getTime() + k.durationMinutes * 60000);
    const dur = k.durationMinutes >= 60 ? `${Math.floor(k.durationMinutes / 60)} giờ${k.durationMinutes % 60 ? ' ' + (k.durationMinutes % 60) + ' phút' : ''}` : `${k.durationMinutes} phút`;
    const capacity = s.type === 'flight' ? 180 : s.type === 'train' ? 120 : s.type === 'bus' ? 40 : 60;
    const destKey = sk.destinations.find((x) => x.name === s.arrivalCity)?.photo || 'ha-noi';
    count('tickets', await q(`INSERT INTO tickets(id,title,type,operator,departure_city,arrival_city,departure_time,arrival_time,duration,price,original_price,available_seats,capacity,features,image_url,status,valid_from,valid_until,created_at)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,NULL,$11,$12,$13,$14,'ACTIVE',now(),$7,now()-interval '40 days') ON CONFLICT DO NOTHING`,
      [uuid('ticket-' + k.key), k.title, s.type, k.operator, s.departureCity, s.arrivalCity, dep, arr, dur, k.priceVnd, capacity - (i % 17), capacity, JSON.stringify(k.features), photo(destKey, 960)]));
  }

  // Cẩm nang: tác giả là khách hàng
  for (let i = 0; i < data.blogs.length; i++) {
    const b = data.blogs[i], s = sk.blogs[i], d = destById[s.destination], author = people[(i * 13) % people.length];
    count('blog_posts', await q(`INSERT INTO blog_posts(id,title,slug,excerpt,content,destination_name,author_id,author_name,cover_image,cost_estimate,trip_duration,tags,likes_count,is_featured,status,created_at,updated_at)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,'APPROVED',now() - ($15::int * interval '1 day'),now() - ($15::int * interval '1 day')) ON CONFLICT DO NOTHING`,
      [uuid('blog-' + b.key), b.title, `${slugify(b.title)}-${b.key}`, b.excerpt, b.content, d.name, author.id, author.fullName, photo(d.photo), b.costEstimate, b.tripDuration, JSON.stringify(b.tags), 3 + ((i * 29) % 140), i % 8 === 0, 10 + ((i * 17) % 300)]));
  }

  // Đánh giá: mỗi mục có người viết khác nhau, ngày đăng rải trong ~13 tháng.
  const targets = {
    hotels: (key) => ['place', uuid('place-' + key)], restaurants: (key) => ['place', uuid('place-' + key)],
    attractions: (key) => ['place', uuid('place-' + key)], tours: (key) => ['tour', uuid('tour-' + key)],
  };
  const environment = env();
  for (const [service, rows] of Object.entries(reviews)) {
    const used = {};
    for (let n = 0; n < rows.length; n++) {
      const r = rows[n], [type, targetId] = targets[service](r.target);
      used[r.target] = used[r.target] || new Set();
      let u = people[(n * 31 + service.length * 17) % people.length];
      for (let step = 1; used[r.target].has(u.id); step++) u = people[(n * 31 + service.length * 17 + step * 7) % people.length];
      used[r.target].add(u.id);
      const created = daysAgo(3 + Math.floor(rand() * 390));
      created.setUTCHours(1 + Math.floor(rand() * 14), Math.floor(rand() * 60));
      count('reviews', await q(`INSERT INTO reviews(id,target_type,target_id,user_id,user_name,rating,rating_service,rating_price,rating_location,rating_experience,comment,criteria_provided,verification_status,moderation_status,source,environment,ai_usage_allowed,consent_policy_version,created_at,updated_at)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'{"service":true,"price":true,"location":true,"experience":true}','UNVERIFIED','PUBLISHED','CUSTOMER_SUBMISSION',$12,true,'REVIEW_INSIGHTS_V1',$13,$13) ON CONFLICT DO NOTHING`,
        [uuid(`review-${service}-${n}`), type, targetId, u.id, u.fullName, r.rating, r.service, r.price, r.location, r.experience, r.comment.trim(), environment, created]));
    }
  }

  // Cập nhật điểm trung bình (Bayes như RatingService: m=10, C=4.2)
  await q(`UPDATE places p SET rating=round(a.avg,2),review_count=a.n,bayesian_rating=round((a.n*a.avg+10*4.2)/(a.n+10),2),updated_at=now()
    FROM (SELECT target_id,count(*)::int n,avg(rating)::numeric avg FROM reviews WHERE target_type='place' AND moderation_status='PUBLISHED' GROUP BY target_id) a
    WHERE a.target_id=p.id::text AND p.id=ANY($1::uuid[])`, [[...data.hotels, ...data.restaurants, ...data.attractions].map((x) => uuid('place-' + x.key))]);
  await q(`UPDATE tours t SET rating=round(a.avg,2),review_count=a.n,updated_at=now()
    FROM (SELECT target_id,count(*)::int n,avg(rating)::numeric avg FROM reviews WHERE target_type='tour' AND moderation_status='PUBLISHED' GROUP BY target_id) a
    WHERE a.target_id=t.id::text AND t.id=ANY($1::uuid[])`, [data.tours.map((x) => uuid('tour-' + x.key))]);
  return stats;
}

async function mediaForHotel(client, h, s, d, placeId, i, stats) {
  const root = process.env.HOTEL_MEDIA_DIR;
  if (!root || !path.isAbsolute(root)) throw Error('Cần HOTEL_MEDIA_DIR (đường dẫn tuyệt đối, giống backend) để lưu ảnh khách sạn.');
  const images = [
    { label: 'cover', file: photo(d.photo), room: null, alt: `Toàn cảnh khu vực ${d.name} gần ${h.name}` },
    { label: 'lobby', file: photo(INTERIORS[i % INTERIORS.length]), room: null, alt: `Không gian bên trong ${h.name}` },
    ...h.rooms.map((r, j) => ({ label: 'room-' + j, file: photo(INTERIORS[(i + j + 3) % INTERIORS.length]), room: uuid(`room-${h.key}-${j}`), alt: r.name })),
  ];
  for (let k = 0; k < images.length; k++) {
    const img = images[k], id = uuid(`media-${h.key}-${img.label}`), key = `hotels/${placeId}/${id}.webp`;
    const bytes = fs.readFileSync(path.join(PHOTO_DIR, path.basename(img.file)));
    const target = path.join(root, key);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    if (!fs.existsSync(target)) fs.writeFileSync(target, bytes);
    const r = await client.query(`INSERT INTO hotel_media(id,place_id,room_type_id,storage_key,mime_type,size_bytes,checksum_sha256,rights,rights_evidence,status,position,alt_text)
      VALUES($1,$2,$3,$4,'image/webp',$5,$6,'PARTNER_CONFIRMED',$7,'APPROVED',$8,$9) ON CONFLICT DO NOTHING`,
      [id, placeId, img.room, key, bytes.length, createHash('sha256').update(bytes).digest('hex'), 'Ảnh Wikimedia Commons, giấy phép và tác giả ghi tại trang /photo-credits', k, img.alt.slice(0, 500)]);
    stats.hotel_media = (stats.hotel_media || 0) + r.rowCount;
  }
}

// ---------------------------------------------------------------- xóa
async function clearAll(client, data) {
  const q = (sql, params) => client.query(sql, params);
  const placeIds = [...data.hotels, ...data.restaurants, ...data.attractions].map((x) => uuid('place-' + x.key));
  const hotelIds = data.hotels.map((x) => uuid('place-' + x.key));
  const tourIds = data.tours.map((x) => uuid('tour-' + x.key));
  const userIds = customers().map((u) => u.id);
  const out = {};
  const run = async (label, sql, params) => { const r = await q(sql, params); out[label] = (out[label] || 0) + r.rowCount; };
  await run('reviews', `DELETE FROM reviews WHERE (target_type='place' AND target_id=ANY($1::text[])) OR (target_type='tour' AND target_id=ANY($2::text[])) OR user_id=ANY($3::uuid[])`, [placeIds, tourIds, userIds]);
  const media = await q('SELECT storage_key FROM hotel_media WHERE place_id=ANY($1::uuid[])', [hotelIds]);
  for (const t of ['hotel_promotions', 'hotel_room_inventory', 'hotel_rate_calendar', 'hotel_rate_plans', 'hotel_media', 'hotel_room_types', 'hotel_addresses']) await run(t, `DELETE FROM ${t} WHERE place_id=ANY($1::uuid[])`, [hotelIds]);
  await run('hotel_profiles', 'DELETE FROM hotel_profiles WHERE place_id=ANY($1::uuid[])', [hotelIds]);
  for (const t of ['review_insights', 'review_insight_jobs']) await q(`DELETE FROM ${t} WHERE place_id=ANY($1::uuid[])`, [placeIds]).catch(() => {});
  await run('blog_posts', 'DELETE FROM blog_posts WHERE id=ANY($1::uuid[])', [data.blogs.map((x) => uuid('blog-' + x.key))]);
  await run('tickets', 'DELETE FROM tickets WHERE id=ANY($1::uuid[])', [data.tickets.map((x) => uuid('ticket-' + x.key))]);
  await run('tours', 'DELETE FROM tours WHERE id=ANY($1::uuid[])', [tourIds]);
  await run('places', 'DELETE FROM places WHERE id=ANY($1::uuid[])', [placeIds]);
  const bizIds = [...data.hotels, ...data.restaurants].map((x) => uuid('business-' + x.key)).concat([...new Set(data.tours.map((t) => t.operatorName))].map((n) => uuid('business-operator-' + slugify(n))));
  await run('businesses', 'DELETE FROM businesses WHERE id=ANY($1::uuid[])', [bizIds]);
  await run('users', 'DELETE FROM users WHERE id=ANY($1::uuid[])', [userIds]);
  return { deleted: out, mediaFiles: media.rows.map((r) => r.storage_key) };
}

async function main() {
  const check = spawnSync(process.execPath, [path.join(SEED_DIR, 'validate.cjs')], { encoding: 'utf8' });
  if (check.status !== 0) { console.error(check.stdout.split('\n').slice(-15).join('\n')); throw Error('Dữ liệu chưa qua validate.cjs'); }
  const data = loadData();
  const client = await connect();
  try {
    await client.query('BEGIN');
    if (CLEAR) {
      const r = await clearAll(client, data);
      await client.query('COMMIT');
      const root = process.env.HOTEL_MEDIA_DIR;
      if (root && path.isAbsolute(root)) for (const k of r.mediaFiles) fs.rmSync(path.join(root, k), { force: true });
      console.log(JSON.stringify(r.deleted));
    } else {
      const stats = await seedAll(client, data);
      await client.query('COMMIT');
      console.log(JSON.stringify(stats));
    }
  } catch (e) { await client.query('ROLLBACK').catch(() => {}); throw e; } finally { await client.end(); }
}
main().catch((e) => { console.error('LỖI:', e.message); process.exitCode = 1; });
