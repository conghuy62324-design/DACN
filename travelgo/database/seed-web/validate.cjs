// Kiểm tra data/*.json theo AGENT_SPEC.md + skeleton.json. Chạy: node travelgo/database/seed-web/validate.cjs [phần]
// phần (tùy chọn): hotels | tickets | restaurants | attractions | tours | blogs | reviews-hotels | reviews-restaurants | reviews-attractions | reviews-tours
const fs = require('node:fs');
const path = require('node:path');
const DIR = __dirname, DATA = path.join(DIR, 'data');
const sk = JSON.parse(fs.readFileSync(path.join(DIR, 'skeleton.json'), 'utf8'));
const only = process.argv[2];
const errors = [], warnings = [];
const err = (where, msg) => errors.push(`${where}: ${msg}`);
const warn = (where, msg) => warnings.push(`${where}: ${msg}`);
const destById = Object.fromEntries(sk.destinations.map((d) => [d.id, d]));
const BANNED = /\b(demo|mock|test|synthetic|giả lập|dữ liệu mẫu|hugo)\b/i;
const BRANDS = /(vinpearl|vinpeal|mường thanh|muong thanh|vietnam airlines|vietjet|bamboo airways|vietravel|saigontourist|phương trang|futa|sun world|novotel|sheraton|marriott|hilton|intercontinental|accor|melia|fusion|furama|ibis|la vela|hoàng anh gia lai)/i;
const isInt = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;
const isStr = (v, a, b) => typeof v === 'string' && v.trim().length >= a && v.trim().length <= b;
const strArr = (v, a, b) => Array.isArray(v) && v.length >= a && v.length <= b && v.every((s) => isStr(s, 1, 120));
const near = (d, lat, lng) => typeof lat === 'number' && typeof lng === 'number' && Math.abs(lat - d.lat) <= 0.12 && Math.abs(lng - d.lng) <= 0.12;
const text = (o) => JSON.stringify(o);

function load(file) {
  const f = path.join(DATA, file);
  if (!fs.existsSync(f)) { err(file, 'chưa có file'); return null; }
  try { const v = JSON.parse(fs.readFileSync(f, 'utf8')); if (!Array.isArray(v)) { err(file, 'cấp ngoài cùng phải là mảng'); return null; } return v; }
  catch (e) { err(file, 'JSON lỗi: ' + e.message); return null; }
}
function checkKeys(file, rows, skRows) {
  if (rows.length !== skRows.length) err(file, `cần ${skRows.length} phần tử, đang có ${rows.length}`);
  skRows.forEach((s, i) => { if (rows[i] && rows[i].key !== s.key) err(file, `vị trí ${i + 1} phải là key ${s.key}, đang là ${rows[i]?.key}`); });
}
function common(file, r) {
  const t = text(r);
  if (BANNED.test(t)) err(`${file} ${r.key}`, 'có chữ bị cấm (demo/mock/test/giả lập/HuGo…)');
  if (/https?:\/\/|www\.|@[a-z]|\b0\d{8,10}\b/i.test(t)) err(`${file} ${r.key}`, 'có link/email/số điện thoại');
}
function uniqueNames(file, rows, field) {
  const seen = new Map();
  for (const r of rows) { const n = String(r[field] || '').trim().toLowerCase(); if (seen.has(n)) err(file, `trùng ${field} "${r[field]}" (${seen.get(n)} và ${r.key})`); seen.set(n, r.key); }
}

const VIEWS = ['SEA', 'MOUNTAIN', 'CITY', 'GARDEN', 'LAKE', 'POOL', 'NONE'];
const BEDS = ['SINGLE', 'DOUBLE', 'QUEEN', 'KING', 'BUNK', 'SOFA', 'OTHER'];
const ROOM_AMEN = ['WIFI', 'TV', 'AIR_CONDITIONING', 'REFRIGERATOR', 'MINIBAR', 'BATHTUB', 'SHOWER', 'HAIR_DRYER', 'KITCHEN', 'BALCONY', 'WORK_DESK', 'PRIVATE_POOL', 'SAFE', 'TOWELS', 'ACCESSIBLE_BATHROOM'];
const PRICE = { budget: [250000, 900000], mid: [600000, 2200000], upscale: [1500000, 5000000], luxury: [3000000, 15000000] };

const checks = {
  hotels() {
    const rows = load('hotels.json'); if (!rows) return; checkKeys('hotels.json', rows, sk.hotels); uniqueNames('hotels.json', rows, 'name');
    rows.forEach((r, i) => {
      const s = sk.hotels[i]; if (!s) return; const w = `hotels ${r.key}`; const d = destById[s.destination]; common('hotels', r);
      if (BRANDS.test(r.name + ' ' + r.businessName)) err(w, 'tên trùng thương hiệu có thật');
      for (const f of ['name', 'businessName', 'streetName', 'ward']) if (!isStr(r[f], 2, 160)) err(w, `thiếu/sai ${f}`);
      if (!isStr(r.summary, 20, 200)) err(w, 'summary 20–200 ký tự'); if (!isStr(r.description, 80, 1200)) err(w, 'description 80–1200 ký tự');
      if (!isStr(String(r.houseNumber ?? ''), 1, 20)) err(w, 'thiếu houseNumber');
      if (!near(d, r.lat, r.lng)) err(w, `tọa độ xa ${d.name}`);
      const starOk = ['hotel', 'resort'].includes(s.accommodationType) ? isInt(r.starRating, 1, 5) : r.starRating === null;
      if (!starOk) err(w, `starRating sai cho loại ${s.accommodationType}`);
      if (!strArr(r.amenities, 3, 15)) err(w, 'amenities 3–15 mục');
      if (!r.policies || !['children', 'pets', 'smoking', 'extraBed'].every((k) => isStr(r.policies[k], 3, 300))) err(w, 'policies thiếu children/pets/smoking/extraBed');
      const am = (r.amenities || []).join(' ').toLowerCase();
      if (s.features.includes('hồ bơi') !== /hồ bơi|bể bơi/.test(am)) warn(w, 'tiện ích hồ bơi không khớp skeleton');
      if (!Array.isArray(r.rooms) || r.rooms.length !== s.roomTypes) err(w, `cần ${s.roomTypes} hạng phòng`);
      (r.rooms || []).forEach((m, j) => {
        const wr = `${w} phòng ${j + 1}`;
        if (!isStr(m.name, 3, 160) || !isStr(m.description, 10, 600)) err(wr, 'thiếu name/description');
        if (!(typeof m.areaM2 === 'number' && m.areaM2 >= 12 && m.areaM2 <= 250)) err(wr, 'areaM2 12–250');
        if (!isInt(m.bedrooms, 0, 6) || !isInt(m.bathrooms, 0, 6)) err(wr, 'bedrooms/bathrooms');
        if (!Array.isArray(m.beds) || !m.beds.length || m.beds.length > 4 || m.beds.some((b) => !BEDS.includes(b.type) || !isInt(b.quantity, 1, 6))) err(wr, 'beds sai');
        if (!isInt(m.maxAdults, 1, 8) || !isInt(m.maxChildren, 0, 4)) err(wr, 'maxAdults/maxChildren');
        if (!VIEWS.includes(m.view)) err(wr, 'view sai');
        if (m.view === 'SEA' && !s.features.includes('gần biển')) warn(wr, 'view biển nhưng skeleton không "gần biển"');
        if (typeof m.balcony !== 'boolean' || typeof m.kitchen !== 'boolean') err(wr, 'balcony/kitchen phải true/false');
        if (!Array.isArray(m.amenities) || m.amenities.some((a) => !ROOM_AMEN.includes(a)) || new Set(m.amenities).size !== m.amenities.length) err(wr, 'amenities phòng sai mã');
        if (!isInt(m.roomCount, 2, 40)) err(wr, 'roomCount 2–40');
        const [lo, hi] = PRICE[s.priceTier];
        if (!isInt(m.baseVnd, 250000, 15000000)) err(wr, 'baseVnd 250k–15tr'); else if (m.baseVnd < lo * 0.7 || m.baseVnd > hi * 1.6) warn(wr, `giá ${m.baseVnd} lệch mức ${s.priceTier}`);
      });
      const p = r.promotion;
      if (p !== null) {
        if (!p || !isStr(p.name, 3, 160) || !['PERCENT_BPS', 'FIXED_STAY'].includes(p.kind) || !isInt(p.minNights, 1, 7)) err(w, 'promotion sai');
        else if (p.kind === 'PERCENT_BPS' ? !isInt(p.value, 500, 3000) : !isInt(p.value, 100000, 1000000)) err(w, 'promotion.value ngoài khoảng');
      }
    });
  },
  tickets() {
    const rows = load('tickets.json'); if (!rows) return; checkKeys('tickets.json', rows, sk.tickets);
    rows.forEach((r, i) => {
      const w = `tickets ${r.key}`; common('tickets', r);
      if (!isStr(r.title, 5, 200) || !isStr(r.operator, 3, 100)) err(w, 'thiếu title/operator');
      if (BRANDS.test(r.operator)) err(w, 'operator trùng thương hiệu có thật');
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(r.departureTime || '')) err(w, 'departureTime HH:MM');
      if (!isInt(r.durationMinutes, 20, 2400)) err(w, 'durationMinutes 20–2400');
      if (!isInt(r.priceVnd, 50000, 8000000)) err(w, 'priceVnd 50k–8tr');
      if (!strArr(r.features, 1, 8)) err(w, 'features 1–8 mục');
    });
  },
  restaurants() {
    const rows = load('restaurants.json'); if (!rows) return; checkKeys('restaurants.json', rows, sk.restaurants); uniqueNames('restaurants.json', rows, 'name');
    rows.forEach((r, i) => {
      const s = sk.restaurants[i]; if (!s) return; const w = `restaurants ${r.key}`; common('restaurants', r);
      if (BRANDS.test(r.name + ' ' + r.businessName)) err(w, 'tên trùng thương hiệu có thật');
      for (const f of ['name', 'businessName', 'streetName', 'ward']) if (!isStr(r[f], 2, 160)) err(w, `thiếu/sai ${f}`);
      if (!isStr(r.summary, 15, 200) || !isStr(r.description, 60, 1000)) err(w, 'summary/description');
      if (!near(destById[s.destination], r.lat, r.lng)) err(w, 'tọa độ xa điểm đến');
      if (!isInt(r.priceFromVnd, 30000, 1500000)) err(w, 'priceFromVnd 30k–1.5tr');
      if (!/^\d{2}:\d{2}[–-]\d{2}:\d{2}$/.test(r.openingHours || '')) err(w, 'openingHours HH:MM–HH:MM');
      if (!strArr(r.highlights, 2, 8) || !strArr(r.amenities, 1, 8)) err(w, 'highlights/amenities');
    });
  },
  attractions() {
    const rows = load('attractions.json'); if (!rows) return; checkKeys('attractions.json', rows, sk.attractions); uniqueNames('attractions.json', rows, 'name');
    rows.forEach((r, i) => {
      const s = sk.attractions[i]; if (!s) return; const w = `attractions ${r.key}`; common('attractions', r);
      if (!isStr(r.name, 3, 160) || !isStr(r.address, 5, 255)) err(w, 'name/address');
      if (!isStr(r.summary, 15, 200) || !isStr(r.description, 60, 1200)) err(w, 'summary/description');
      if (!near(destById[s.destination], r.lat, r.lng)) warn(w, 'tọa độ xa tâm điểm đến (>12 km) — kiểm lại');
      if (!isStr(r.duration, 3, 50)) err(w, 'duration');
      if (!strArr(r.highlights, 2, 8) || !strArr(r.amenities, 0, 8)) err(w, 'highlights/amenities');
    });
  },
  tours() {
    const rows = load('tours.json'); if (!rows) return; checkKeys('tours.json', rows, sk.tours); uniqueNames('tours.json', rows, 'title');
    const ops = new Set();
    rows.forEach((r, i) => {
      const s = sk.tours[i]; if (!s) return; const w = `tours ${r.key}`; common('tours', r); ops.add(r.operatorName);
      if (BRANDS.test(r.operatorName)) err(w, 'operator trùng thương hiệu có thật');
      for (const f of ['title', 'operatorName', 'departureCity', 'meetingPoint']) if (!isStr(r[f], 2, 255)) err(w, `thiếu ${f}`);
      if (!isStr(r.summary, 15, 250) || !isStr(r.description, 60, 1500)) err(w, 'summary/description');
      if (!isInt(r.priceVnd, 150000, 30000000)) err(w, 'priceVnd'); if (!isInt(r.capacity, 8, 40)) err(w, 'capacity 8–40');
      if (!strArr(r.highlights, 2, 8) || !strArr(r.inclusions, 2, 10) || !strArr(r.exclusions, 1, 8)) err(w, 'highlights/inclusions/exclusions');
      if (!Array.isArray(r.itineraryDays) || r.itineraryDays.length !== s.durationDays || r.itineraryDays.some((d, k) => d.day !== k + 1 || !isStr(d.title, 3, 160) || !isStr(d.description, 20, 800))) err(w, `itineraryDays cần ${s.durationDays} ngày`);
    });
    if (rows.length && (ops.size < 8 || ops.size > 16)) err('tours.json', `cần 10–14 công ty tour, đang có ${ops.size}`);
  },
  blogs() {
    const rows = load('blogs.json'); if (!rows) return; checkKeys('blogs.json', rows, sk.blogs); uniqueNames('blogs.json', rows, 'title');
    rows.forEach((r) => {
      const w = `blogs ${r.key}`; common('blogs', r);
      if (!isStr(r.title, 10, 200) || !isStr(r.excerpt, 30, 400)) err(w, 'title/excerpt');
      if (!isStr(r.content, 600, 8000) || String(r.content).split(/\n\n+/).length < 4) err(w, 'content ≥ 600 ký tự, ≥ 4 đoạn');
      if (!isStr(r.costEstimate, 3, 100) || !isStr(r.tripDuration, 3, 50) || !strArr(r.tags, 1, 6)) err(w, 'costEstimate/tripDuration/tags');
    });
  },
};
for (const service of ['hotels', 'restaurants', 'attractions', 'tours']) {
  checks['reviews-' + service] = () => {
    const files = fs.existsSync(DATA) ? fs.readdirSync(DATA).filter((f) => f.startsWith(`reviews-${service}-`) && f.endsWith('.json')).sort() : [];
    if (!files.length) { err('reviews-' + service, 'chưa có file'); return; }
    const want = Object.fromEntries(sk[service].map((s) => [s.key, s.reviewCount]));
    const got = {}; const comments = new Map(); const stars = [0, 0, 0, 0, 0, 0]; let total = 0;
    for (const f of files) {
      const rows = load(f); if (!rows) continue;
      if (rows.length > 70) err(f, 'tối đa 70 đánh giá mỗi file');
      rows.forEach((r, i) => {
        const w = `${f} #${i + 1} (${r.target})`; total++;
        if (!(r.target in want)) { err(w, 'target không có trong skeleton'); return; }
        got[r.target] = (got[r.target] || 0) + 1;
        for (const k of ['rating', 'service', 'price', 'location', 'experience']) if (!isInt(r[k], 1, 5)) err(w, `${k} phải là số nguyên 1–5`);
        for (const k of ['service', 'price', 'location', 'experience']) if (isInt(r[k], 1, 5) && Math.abs(r[k] - r.rating) > 1) err(w, `${k} lệch rating quá 1`);
        if (isInt(r.rating, 1, 5)) stars[r.rating]++;
        if (!isStr(r.comment, 20, 600)) err(w, 'comment 20–600 ký tự');
        if (BANNED.test(r.comment || '') || /https?:|@|\b0\d{8,10}\b/.test(r.comment || '')) err(w, 'comment có chữ cấm/link/sđt');
        const c = String(r.comment || '').trim().toLowerCase();
        if (comments.has(c)) err(w, `trùng nguyên văn với ${comments.get(c)}`); comments.set(c, w);
      });
    }
    for (const [k, n] of Object.entries(want)) if ((got[k] || 0) !== n) err('reviews-' + service, `${k} cần ${n} đánh giá, có ${got[k] || 0}`);
    if (total) {
      const pct = (s) => Math.round((stars[s] / total) * 100);
      const dist = `5★ ${pct(5)}% · 4★ ${pct(4)}% · 3★ ${pct(3)}% · 2★ ${pct(2)}% · 1★ ${pct(1)}%`;
      if (pct(5) > 60 || pct(5) < 30 || pct(1) + pct(2) < 6) warn('reviews-' + service, 'phân bố sao lệch: ' + dist);
      console.log(`reviews-${service}: ${total} đánh giá · ${dist}`);
    }
  };
}

const run = only ? [only] : Object.keys(checks);
for (const name of run) { if (!checks[name]) { console.error('Không có phần ' + name); process.exit(2); } checks[name](); }
for (const w of warnings) console.log('CẢNH BÁO  ' + w);
for (const e of errors) console.log('LỖI       ' + e);
console.log(errors.length ? `\n${errors.length} lỗi, ${warnings.length} cảnh báo` : `\nOK (${warnings.length} cảnh báo)`);
process.exit(errors.length ? 1 : 0);
