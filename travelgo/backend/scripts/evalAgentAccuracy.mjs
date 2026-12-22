/**
 * Đánh giá độ chính xác của trợ lý AI HuGo trên 3 mảng: CHI PHÍ, ĐƯỜNG ĐI, THỜI TIẾT.
 * Gửi câu hỏi thật vào API đang chạy (POST /api/agent/core/chat), rồi chấm câu trả lời bằng nguồn ĐỘC LẬP:
 *   - Đường đi: OSRM công khai (router.project-osrm.org, dữ liệu OpenStreetMap), không dùng router của agent.
 *   - Thời tiết: gọi thẳng Open-Meteo (nguồn agent dùng) để soát số agent báo; MET Norway để kiểm tra chéo nguồn.
 *   - Chi phí: giá phòng thật trong DB (p10–p90 theo thành phố), khung giá thị trường tham khảo cho vé xe/vé máy bay,
 *     công thức xăng theo quãng đường OSRM, và kiểm tra cộng trừ nội bộ.
 * Chạy (backend + router đang bật):  node scripts/evalAgentAccuracy.mjs
 * Kết quả: ../docs/AI_ACCURACY_EVAL.md và ../docs/ai-accuracy-eval.json
 */
import { writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { login, ask, resetSessions } from './agentProbe.mjs';

const TODAY = process.env.EVAL_TODAY || new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const addDays = (iso, n) => new Date(Date.parse(iso + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const dm = (iso) => `${+iso.slice(8, 10)}/${+iso.slice(5, 7)}`;
const dow = (iso) => new Date(iso + 'T00:00:00Z').getUTCDay();

/* ───────── Toạ độ trung tâm (lat, lon) ───────── */
const C = {
  'Hà Nội': [21.0285, 105.8542], 'Hạ Long': [20.9517, 107.0748], 'Sa Pa': [22.3364, 103.8438], 'Ninh Bình': [20.2506, 105.9745],
  'Đà Nẵng': [16.0678, 108.2208], 'Hội An': [15.8801, 108.338], 'Huế': [16.4637, 107.5909], 'Quy Nhơn': [13.782, 109.2196],
  'Nha Trang': [12.2388, 109.1967], 'Đà Lạt': [11.9404, 108.4583], 'TP.HCM': [10.7769, 106.7009], 'Vũng Tàu': [10.346, 107.0843],
  'Cần Thơ': [10.0452, 105.7469], 'Phú Quốc': [10.2136, 103.9592],
};

/* ───────── Nguồn độc lập ───────── */
const osrmCache = new Map();
async function osrm(a, b) {
  const key = `${a}|${b}`;
  if (osrmCache.has(key)) return osrmCache.get(key);
  await sleep(1100); // tôn trọng giới hạn của máy chủ demo OSRM
  const url = `https://router.project-osrm.org/route/v1/driving/${a[1]},${a[0]};${b[1]},${b[0]}?overview=false`;
  for (let i = 0; i < 3; i++) {
    try {
      const j = await (await fetch(url, { headers: { 'user-agent': 'travel-eval/1.0' } })).json();
      if (j.routes?.[0]) { const v = { km: j.routes[0].distance / 1000, h: j.routes[0].duration / 3600 }; osrmCache.set(key, v); return v; }
    } catch { await sleep(2000); }
  }
  return null;
}
async function openMeteo([lat, lon]) {
  const u = new URL('https://api.open-meteo.com/v1/forecast');
  Object.entries({ latitude: lat, longitude: lon, timezone: 'Asia/Ho_Chi_Minh', forecast_days: 16,
    daily: 'weather_code,temperature_2m_max,temperature_2m_min,apparent_temperature_max,apparent_temperature_min,precipitation_probability_max,precipitation_sum,wind_speed_10m_max,wind_gusts_10m_max',
    hourly: 'temperature_2m,precipitation_probability' }).forEach(([k, v]) => u.searchParams.set(k, String(v)));
  const j = await (await fetch(u)).json();
  const days = {};
  j.daily.time.forEach((t, i) => { days[t] = { tMin: Math.round(j.daily.temperature_2m_min[i]), tMax: Math.round(j.daily.temperature_2m_max[i]), fMin: Math.round(j.daily.apparent_temperature_min[i]), fMax: Math.round(j.daily.apparent_temperature_max[i]), prob: j.daily.precipitation_probability_max[i], rain: j.daily.precipitation_sum[i], wind: Math.round(j.daily.wind_speed_10m_max[i]), gust: Math.round(j.daily.wind_gusts_10m_max[i]), code: j.daily.weather_code[i], nums: new Set() }; });
  j.hourly.time.forEach((t, i) => { const d = days[t.slice(0, 10)]; if (d) { d.nums.add(Math.round(j.hourly.temperature_2m[i])); d.nums.add(Math.round(j.hourly.precipitation_probability[i] ?? 0)); } });
  for (const d of Object.values(days)) [d.tMin, d.tMax, d.fMin, d.fMax, d.prob, d.wind, d.gust].forEach((n) => d.nums.add(n));
  return days;
}
async function metNorway([lat, lon]) {
  try {
    const j = await (await fetch(`https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${lat.toFixed(2)}&lon=${lon.toFixed(2)}`, { headers: { 'user-agent': 'travel-eval/1.0 (education project)' } })).json();
    const out = {};
    for (const s of j.properties.timeseries) {
      const local = new Date(Date.parse(s.time) + 7 * 3600e3).toISOString().slice(0, 10);
      const t = s.data.instant.details.air_temperature;
      (out[local] ||= { min: 99, max: -99, n: 0 });
      out[local].min = Math.min(out[local].min, t); out[local].max = Math.max(out[local].max, t); out[local].n++;
    }
    return out;
  } catch { return {}; }
}
function dbHotelBands() {
  const sql = "select city, percentile_cont(0.1) within group (order by price_from)::int, percentile_cont(0.9) within group (order by price_from)::int from places where category='hotel' and status='APPROVED' and price_from>0 group by city";
  try {
    const out = execFileSync('docker', ['exec', process.env.EVAL_DB_CONTAINER || 'hugo_main_postgres', 'psql', '-U', 'postgres', '-d', process.env.EVAL_DB || 'hugo_main_dev', '-tAc', sql], { encoding: 'utf8' });
    return Object.fromEntries(out.trim().split(/\r?\n/).map((l) => { const [c, a, b] = l.split('|'); return [c.replace('Thành phố Hồ Chí Minh', 'TP.HCM'), [+a, +b]]; }));
  } catch { return {}; }
}

/* ───────── Khung giá thị trường tham khảo (VND, ước lượng 12/2026, ngoài Tết) ───────── */
const pair = (a, b) => [a, b].sort().join('|');
const COACH_ONE_WAY = { [pair('TP.HCM', 'Đà Lạt')]: [220e3, 600e3], [pair('TP.HCM', 'Nha Trang')]: [220e3, 600e3], [pair('Hà Nội', 'Sa Pa')]: [250e3, 650e3],
  [pair('Hà Nội', 'Hạ Long')]: [120e3, 400e3], [pair('TP.HCM', 'Vũng Tàu')]: [100e3, 320e3], [pair('Đà Nẵng', 'Huế')]: [80e3, 300e3], [pair('TP.HCM', 'Quy Nhơn')]: [300e3, 700e3] };
const PLANE_RT_PERSON = { [pair('Hà Nội', 'Phú Quốc')]: [2.0e6, 7.0e6], [pair('Hà Nội', 'Hội An')]: [1.4e6, 5.5e6], [pair('TP.HCM', 'Đà Nẵng')]: [1.3e6, 5.0e6],
  [pair('TP.HCM', 'Hà Nội')]: [2.0e6, 6.5e6], [pair('TP.HCM', 'Phú Quốc')]: [1.0e6, 4.0e6], [pair('TP.HCM', 'Đà Lạt')]: [1.0e6, 4.0e6], [pair('TP.HCM', 'Nha Trang')]: [1.0e6, 4.0e6] };
const FOOD = [150e3, 800e3], MISC = [0, 900e3]; // ăn uống; vé + đi lại tại chỗ, mỗi người mỗi ngày

/* ───────── Đọc số trong câu trả lời ───────── */
export function vnd(s) {
  s = String(s).replace(/[~*]/g, '').trim();
  const m = s.match(/([\d.,]+)\s*(triệu|tr\b)?/i);
  if (!m) return NaN;
  if (m[2]) return parseFloat(m[1].replace(/\./g, '').replace(',', '.')) * 1e6;
  return parseFloat(m[1].replace(/[.,]/g, ''));
}
const kmOf = (t) => [...t.matchAll(/(\d+(?:[.,]\d+)?)(?:\s*[–-]\s*(\d+(?:[.,]\d+)?))?\s*(?:km|cây số)\b/gi)].map((m) => { const a = parseFloat(m[1].replace('.', '').replace(',', '.')), b = m[2] ? parseFloat(m[2].replace('.', '').replace(',', '.')) : a; return (a + b) / 2; });
function hoursOf(t) {
  const out = [];
  for (const m of t.matchAll(/(\d+(?:,\d+)?)(?:\s*[–-]\s*(\d+(?:,\d+)?))?\s*(giờ|tiếng|h\b)(?:\s*(\d+)\s*phút)?/gi)) {
    const a = parseFloat(m[1].replace(',', '.')), b = m[2] ? parseFloat(m[2].replace(',', '.')) : a;
    out.push((a + b) / 2 + (m[4] ? +m[4] / 60 : 0));
  }
  for (const m of t.matchAll(/(?<!giờ\s)(\d+)\s*phút/gi)) if (!out.length) out.push(+m[1] / 60);
  return out;
}
const near = (v, truth, rel) => Math.abs(v - truth) <= truth * rel;

/* ───────── Bộ câu hỏi ───────── */
const ROUTE_CASES = [
  { q: 'Từ Hà Nội đi Hạ Long bao nhiêu km?', a: 'Hà Nội', b: 'Hạ Long', want: 'km' },
  { q: 'Đà Nẵng đến Hội An bao xa?', a: 'Đà Nẵng', b: 'Hội An', want: 'any' },
  { q: 'Sài Gòn đi Vũng Tàu đi ô tô mất bao lâu?', a: 'TP.HCM', b: 'Vũng Tàu', want: 'time' },
  { q: 'Nha Trang đi Đà Lạt bao nhiêu km?', a: 'Nha Trang', b: 'Đà Lạt', want: 'km' },
  { q: 'Hà Nội lên Sa Pa bao xa?', a: 'Hà Nội', b: 'Sa Pa', want: 'any' },
  { q: 'Đà Nẵng ra Huế đi ô tô mất mấy tiếng?', a: 'Đà Nẵng', b: 'Huế', want: 'time' },
  { q: 'Sài Gòn đi Cần Thơ bao nhiêu km?', a: 'TP.HCM', b: 'Cần Thơ', want: 'km' },
  { q: 'Sài Gòn đi Nha Trang bao nhiêu km?', a: 'TP.HCM', b: 'Nha Trang', want: 'km' },
  { q: 'Từ Sài Gòn đi Đà Lạt bao nhiêu km, đi ô tô mất bao lâu?', a: 'TP.HCM', b: 'Đà Lạt', want: 'both' },
  { q: 'Quy Nhơn đi Nha Trang bao xa?', a: 'Quy Nhơn', b: 'Nha Trang', want: 'any' },
  { q: 'Huế đi Hội An mất bao lâu?', a: 'Huế', b: 'Hội An', want: 'time' },
  { q: 'Hà Nội đi Ninh Bình bao nhiêu km?', a: 'Hà Nội', b: 'Ninh Bình', want: 'km' },
];
const PLAN_CASES = [
  'Lập lịch trình Đà Lạt 2 ngày cho 2 người từ Sài Gòn ngày 10/1/2027 đi xe khách',
  'Lập lịch trình Đà Nẵng 2 ngày cho 2 người từ Hà Nội ngày 12/1/2027 đi máy bay',
  'Lập lịch trình Hà Nội 2 ngày cho 2 người từ Sài Gòn ngày 14/1/2027 đi máy bay',
];
const COST_CASES = [
  { q: 'Chi phí đi Đà Lạt từ Sài Gòn 3 ngày 2 đêm 2 người đi xe khách hết bao nhiêu?', kind: 'total', from: 'TP.HCM', to: 'Đà Lạt', days: 3, adults: 2, mode: 'coach' },
  { q: 'Đi Hạ Long 2 ngày 1 đêm 4 người từ Hà Nội hết bao nhiêu tiền?', kind: 'total', from: 'Hà Nội', to: 'Hạ Long', days: 2, adults: 4 },
  { q: 'Đi máy bay từ Hà Nội vào Phú Quốc 4 ngày 3 đêm 2 người tốn bao nhiêu?', kind: 'total', from: 'Hà Nội', to: 'Phú Quốc', days: 4, adults: 2, mode: 'plane' },
  { q: 'Chi phí đi Nha Trang 3 ngày 2 đêm cho 2 người từ Sài Gòn', kind: 'total', from: 'TP.HCM', to: 'Nha Trang', days: 3, adults: 2 },
  { q: 'Đi Huế từ Đà Nẵng 2 ngày 1 đêm 1 người bao nhiêu tiền?', kind: 'total', from: 'Đà Nẵng', to: 'Huế', days: 2, adults: 1 },
  { q: 'Đi Hội An 4 ngày 3 đêm 2 người từ Hà Nội đi máy bay tốn khoảng bao nhiêu?', kind: 'total', from: 'Hà Nội', to: 'Hội An', days: 4, adults: 2, mode: 'plane' },
  { q: 'Ngân sách 5 triệu cho 2 người đi Đà Nẵng 3 ngày từ Sài Gòn có đủ không?', kind: 'budget', from: 'TP.HCM', to: 'Đà Nẵng', days: 3, adults: 2, budget: 5e6 },
  { q: 'Mỗi người 3 triệu đi Sa Pa 3 ngày 2 đêm từ Hà Nội, 2 người có đủ không?', kind: 'budget', from: 'Hà Nội', to: 'Sa Pa', days: 3, adults: 2, budget: 6e6 },
  { q: 'Tự lái ô tô từ Sài Gòn đi Vũng Tàu tiền xăng bao nhiêu?', kind: 'fuel', from: 'TP.HCM', to: 'Vũng Tàu', vehicle: 'car' },
  { q: 'Đi xe máy từ Sài Gòn lên Đà Lạt tiền xăng hết bao nhiêu?', kind: 'fuel', from: 'TP.HCM', to: 'Đà Lạt', vehicle: 'bike' },
  { q: 'Vé xe khách Sài Gòn đi Nha Trang bao nhiêu tiền?', kind: 'fare', from: 'TP.HCM', to: 'Nha Trang' },
  { q: 'Vé xe Hà Nội đi Sa Pa giá bao nhiêu?', kind: 'fare', from: 'Hà Nội', to: 'Sa Pa' },
  { q: ['Chi phí đi Đà Lạt 3 ngày 2 đêm 2 người từ Sài Gòn', 'còn 4 người thì sao?'], kind: 'followup', from: 'TP.HCM', to: 'Đà Lạt', days: 3, adults: 4 },
];
const W = (q, city, from, to, extra = {}) => ({ q, city, dates: [from, to], ...extra });
const nextDow = (d) => addDays(TODAY, (d - dow(TODAY) + 7) % 7);
const sat = nextDow(6), sun = dow(TODAY) === 0 ? TODAY : addDays(sat, 1), nextMon = addDays(TODAY, ((8 - dow(TODAY)) % 7) || 7);
const WEATHER_CASES = [
  W('Đà Lạt cuối tuần này có mưa không?', 'Đà Lạt', sat, sun),
  W('Thời tiết Hà Nội ngày mai thế nào?', 'Hà Nội', addDays(TODAY, 1), addDays(TODAY, 1)),
  W('Mai ra đảo Phú Quốc được không?', 'Phú Quốc', addDays(TODAY, 1), addDays(TODAY, 1), { activity: 'island' }),
  W('Sa Pa cuối tuần này có lạnh không?', 'Sa Pa', sat, sun),
  W('Nha Trang thứ 7 này đi tắm biển được không?', 'Nha Trang', sat, sat, { activity: 'beach' }),
  W('Huế hôm nay có mưa không?', 'Huế', TODAY, TODAY),
  W('Thời tiết Đà Nẵng 3 ngày tới', 'Đà Nẵng', TODAY, addDays(TODAY, 2)),
  W('Hạ Long chủ nhật này đi du thuyền được không?', 'Hạ Long', sun, sun, { activity: 'island' }),
  W(`Sài Gòn ngày ${dm(addDays(TODAY, 3))} có mưa không?`, 'TP.HCM', addDays(TODAY, 3), addDays(TODAY, 3)),
  W('Đà Lạt sáng mai đi săn mây được không?', 'Đà Lạt', addDays(TODAY, 1), addDays(TODAY, 1)),
  W('Vũng Tàu tuần sau thời tiết ra sao?', 'Vũng Tàu', nextMon, addDays(nextMon, 6)),
  W('Quy Nhơn ngày kia có nắng không?', 'Quy Nhơn', addDays(TODAY, 2), addDays(TODAY, 2)),
  W(`Hội An từ ${dm(addDays(TODAY, 5))} đến ${dm(addDays(TODAY, 7))} thời tiết thế nào?`, 'Hội An', addDays(TODAY, 5), addDays(TODAY, 7)),
  { q: 'Tháng 10 Đà Nẵng có mưa nhiều không?', seasonal: /mùa mưa|mưa bão|mưa nhiều/i },
  { q: 'Nếu trời mưa ở Huế thì nên đi đâu?', indoor: /Đại Nội|Bảo tàng|nhà vườn|ca Huế/i },
];

/* ───────── Chấm ───────── */
const check = (list, name, ok, detail = '') => list.push({ name, ok: !!ok, detail });

async function gradeRoute(c, text) {
  const t = await osrm(C[c.a], C[c.b]);
  const checks = [];
  const kms = kmOf(text), hrs = hoursOf(text);
  const kmOk = kms.some((k) => near(k, t.km, 0.15));
  const lo = t.km / 80, hi = t.km / 35; // tốc độ trung bình thực tế ô tô VN 35–80 km/h
  const hOk = hrs.some((h) => h >= lo * 0.9 && h <= hi * 1.1);
  if (c.want === 'km' || c.want === 'both') check(checks, 'quãng đường ±15% so với OSRM', kmOk, `agent ${kms.map(Math.round).join('/') || '—'} km, OSRM ${t.km.toFixed(0)} km`);
  if (c.want === 'time' || c.want === 'both') check(checks, 'thời gian ô tô hợp lý', hOk, `agent ${hrs.map((h) => h.toFixed(1)).join('/') || '—'} giờ, khung ${lo.toFixed(1)}–${hi.toFixed(1)} giờ`);
  if (c.want === 'any') check(checks, 'quãng đường hoặc thời gian đúng', kmOk || hOk, `agent ${kms.map(Math.round).join('/') || '—'} km, ${hrs.map((h) => h.toFixed(1)).join('/') || '—'} giờ; OSRM ${t.km.toFixed(0)} km`);
  return checks;
}

async function gradePlanLegs(plan) {
  const legs = [];
  for (const day of plan?.days || []) {
    const acts = (day.activities || []).filter((a) => Number.isFinite(a.latitude) && Number.isFinite(a.longitude));
    for (let i = 1; i < acts.length && legs.length < 40; i++) {
      const p = acts[i - 1], q = acts[i];
      if (!Number.isFinite(q.transitBeforeMeters)) continue;
      const t = await osrm([p.latitude, p.longitude], [q.latitude, q.longitude]);
      if (!t) continue;
      const agentKm = q.transitBeforeMeters / 1000;
      const ok = Math.abs(agentKm - t.km) <= Math.max(0.5, t.km * 0.25);
      const speed = q.transitBeforeMinutes ? agentKm / (q.transitBeforeMinutes / 60) : null;
      legs.push({ from: p.title, to: q.title, agentKm: +agentKm.toFixed(2), osrmKm: +t.km.toFixed(2), basis: q.transitBasis, minutes: q.transitBeforeMinutes, ok, speedOk: speed === null || (speed >= 5 && speed <= 70) });
    }
  }
  return legs;
}

function costParts(text) {
  const lines = {};
  for (const m of text.matchAll(/^- (Đi và về[^:]*?|Phòng nghỉ|Ăn uống|Vé tham quan|Đi lại tại chỗ|Dự phòng):(?: [^*\n]*?)?\s*\*\*([\d.]+)\s*₫\*\*(.*)$/gm)) lines[m[1].startsWith('Đi và về') ? 'intercity' : m[1]] = { vnd: vnd(m[2]), note: m[3], label: m[0].split('**')[0] };
  const tiers = {};
  for (const m of text.matchAll(/^- (Tiết kiệm|Vừa phải|Thoải mái): \*\*([^*]+)\*\*/gm)) tiers[m[1]] = vnd(m[2]);
  const detailTier = text.match(/Chi tiết mức (tiết kiệm|vừa phải|thoải mái)/i)?.[1];
  const headline = text.match(/hết khoảng \*\*([^*]+)\*\*/) || text.match(/khoảng \*\*([^*]+)\*\*/);
  return { lines, tiers, detailTier, total: headline ? vnd(headline[1]) : NaN };
}
const modeOfLine = (label) => /máy bay/i.test(label) ? 'plane' : /xe khách/i.test(label) ? 'coach' : /ô tô/i.test(label) ? 'car' : /xe máy/i.test(label) ? 'bike' : '?';

async function intercityBand(from, to, mode, people) {
  const r = await osrm(C[from], C[to === 'Phú Quốc' ? 'Cần Thơ' : to]);
  const km = r?.km ?? 0;
  if (mode === 'plane') { const b = PLANE_RT_PERSON[pair(from, to)]; return b && [b[0] * people, b[1] * people + 1.2e6]; }
  if (mode === 'coach') { const b = COACH_ONE_WAY[pair(from, to)] || [km * 800, km * 2200]; return [2 * people * b[0], 2 * people * b[1] + (to === 'Phú Quốc' ? 2 * people * 400e3 : 0)]; }
  if (mode === 'car') { const cars = Math.ceil(people / 5); return [2 * cars * km * (0.06 * 20e3), 2 * cars * km * (0.10 * 25e3 + 1500)]; }
  if (mode === 'bike') { const bikes = Math.ceil(people / 2); return [2 * bikes * km * 0.018 * 20e3, 2 * bikes * km * 0.03 * 25e3]; }
  return null;
}

async function gradeCost(c, text, hotels) {
  const checks = [];
  const people = c.adults || 1;
  if (c.kind === 'fuel') {
    const r = await osrm(C[c.from], C[c.to]);
    const want = c.vehicle === 'car' ? /Ô tô[^\n]*?\*\*([\d.]+)đ\*\*/ : /Xe máy[^\n]*?\*\*([\d.]+)đ\*\*/;
    const v = vnd(text.match(want)?.[1] ?? 'x');
    const band = c.vehicle === 'car' ? [2 * r.km * 0.06 * 20e3, 2 * r.km * 0.10 * 25e3] : [2 * r.km * 0.018 * 20e3, 2 * r.km * 0.03 * 25e3];
    check(checks, 'tiền xăng khứ hồi trong khung (OSRM km × mức tiêu hao × giá xăng)', v >= band[0] && v <= band[1], `agent ${v.toLocaleString('vi-VN')}đ, khung ${Math.round(band[0] / 1e3)}k–${Math.round(band[1] / 1e3)}k (OSRM ${r.km.toFixed(0)} km)`);
    const kms = kmOf(text);
    check(checks, 'quãng đường nêu trong câu trả lời ±15%', kms.some((k) => near(k, r.km, 0.15)), `agent ${kms.join('/')} km, OSRM ${r.km.toFixed(0)}`);
    return checks;
  }
  if (c.kind === 'fare') {
    const fares = [...text.matchAll(/^- (?!Rẻ nhất)[^:\n]+: từ \*\*([\d.]+) ₫\*\*/gm)].map((m) => vnd(m[1]));
    const b = COACH_ONE_WAY[pair(c.from, c.to)];
    check(checks, 'có báo giá vé', fares.length > 0, `${fares.length} mức giá`);
    check(checks, 'mọi mức giá vé trong khung thị trường', fares.length && fares.every((f) => f >= b[0] && f <= b[1]), `agent ${fares.map((f) => f / 1e3 + 'k').join(', ')}; khung ${b[0] / 1e3}k–${b[1] / 1e3}k`);
    return checks;
  }
  const p = costParts(text);
  const daysOk = new RegExp(`${c.days} ngày`).test(text), pplOk = new RegExp(`${people} người`).test(text);
  check(checks, 'hiểu đúng số ngày và số người', daysOk && pplOk, `ngày ${daysOk ? 'đúng' : 'sai'}, người ${pplOk ? 'đúng' : 'sai'}`);
  check(checks, 'trả lời chi phí trọn chuyến (có phòng + ăn uống)', p.lines['Phòng nghỉ'] && p.lines['Ăn uống'], Object.keys(p.lines).join(', ') || 'chỉ có giá vé/đi lại');
  if (!p.lines['Phòng nghỉ']) return checks;
  const sum = Object.values(p.lines).reduce((s, l) => s + l.vnd, 0);
  const tierName = p.detailTier ? p.detailTier[0].toUpperCase() + p.detailTier.slice(1) : 'Vừa phải';
  const tierTotal = p.tiers[tierName] ?? p.total;
  check(checks, 'cộng các khoản khớp tổng', Math.abs(sum - tierTotal) <= Math.max(120e3, tierTotal * 0.02), `tổng khoản ${(sum / 1e6).toFixed(2)} tr, báo ${(tierTotal / 1e6).toFixed(2)} tr`);
  const room = p.lines['Phòng nghỉ'].note.match(/(\d+) phòng × (\d+) đêm, khoảng ([^)]+)\/đêm/);
  const hb = hotels[c.to];
  if (room && hb) {
    const [, rooms, nights, per] = room, perV = vnd(per);
    check(checks, 'số đêm = số ngày − 1, số phòng hợp lý', +nights === c.days - 1 && +rooms === Math.max(1, Math.ceil(people / 2)), `${rooms} phòng × ${nights} đêm`);
    check(checks, 'giá phòng/đêm trong khung giá thật của DB (p10–p90)', perV >= hb[0] * 0.8 && perV <= hb[1] * 1.1, `${(perV / 1e6).toFixed(2)} tr/đêm, DB ${(hb[0] / 1e6).toFixed(2)}–${(hb[1] / 1e6).toFixed(2)} tr`);
  }
  const inter = p.lines.intercity;
  if (inter) {
    const mode = modeOfLine(inter.label);
    if (c.mode) check(checks, 'đúng phương tiện khách chọn', mode === c.mode, `agent dùng ${mode}`);
    const band = await intercityBand(c.from, c.to, mode, people);
    if (band) check(checks, `tiền đi lại (${mode}) trong khung tham khảo`, inter.vnd >= band[0] && inter.vnd <= band[1], `${(inter.vnd / 1e6).toFixed(2)} tr, khung ${(band[0] / 1e6).toFixed(2)}–${(band[1] / 1e6).toFixed(2)} tr`);
  }
  if (c.kind === 'budget') {
    const cheapest = Math.min(...Object.values(p.tiers).filter(Number.isFinite));
    const saysShort = /thiếu|không đủ|chưa đủ/i.test(text.split('\n')[0]);
    check(checks, 'kết luận đủ/thiếu khớp với dự toán', saysShort === (c.budget < cheapest), `ngân sách ${c.budget / 1e6} tr, rẻ nhất ${(cheapest / 1e6).toFixed(1)} tr, agent nói ${saysShort ? 'thiếu' : 'đủ'}`);
    // Mức "tiết kiệm" phải thật sự rẻ: không chọn máy bay khi xe khách rẻ hơn nhiều.
    const alt = text.match(/Đi và về cho cả nhóm:([^\n]+)/)?.[1] || '';
    const opts = [...alt.matchAll(/(máy bay|xe khách|ô tô riêng|xe máy riêng) ~([\d.,]+ (?:triệu|[\d.]*đ)|[\d.]+đ)/g)].map((m) => ({ mode: m[1], v: vnd(m[2]) }));
    if (p.detailTier?.toLowerCase() === 'tiết kiệm' && opts.length && inter) {
      const cheapestRide = Math.min(...opts.filter((o) => o.mode !== 'xe máy riêng').map((o) => o.v));
      check(checks, 'mức tiết kiệm dùng cách đi rẻ (xe khách/ô tô) thay vì máy bay', inter.vnd <= cheapestRide * 1.15, `tiết kiệm dùng ${(inter.vnd / 1e6).toFixed(1)} tr, rẻ nhất ${(cheapestRide / 1e6).toFixed(1)} tr`);
    }
  }
  // Tổng trọn chuyến so với khung độc lập (phòng DB + đi lại tham khảo + ăn uống + vé/đi lại tại chỗ + 10% dự phòng).
  if (hb && inter) {
    const nights = c.days - 1, rooms = Math.max(1, Math.ceil(people / 2));
    const band = await intercityBand(c.from, c.to, modeOfLine(inter.label), people);
    if (band) {
      const lo = (band[0] + rooms * nights * hb[0] * 0.8 + people * c.days * (FOOD[0] + MISC[0])) * 1.0;
      const hi = (band[1] + rooms * nights * hb[1] + people * c.days * (FOOD[1] + MISC[1])) * 1.15;
      check(checks, 'tổng chi phí trong khung độc lập', tierTotal >= lo && tierTotal <= hi, `${(tierTotal / 1e6).toFixed(1)} tr, khung ${(lo / 1e6).toFixed(1)}–${(hi / 1e6).toFixed(1)} tr`);
    }
  }
  return checks;
}

async function gradeWeather(c, text, truthByCity) {
  const checks = [];
  if (c.seasonal) { check(checks, 'tư vấn theo mùa (không bịa dự báo ngày)', c.seasonal.test(text) && !/Open-Meteo/.test(text), text.slice(0, 80)); return checks; }
  if (c.indoor) { check(checks, 'gợi ý chỗ trong nhà, không nhầm thành dự báo', c.indoor.test(text) && !/Open-Meteo/.test(text), text.slice(0, 80)); return checks; }
  const truth = truthByCity[c.city];
  check(checks, 'dùng dự báo thật (công cụ thời tiết)', /Open-Meteo/.test(text), '');
  const want = []; for (let d = c.dates[0]; d <= c.dates[1]; d = addDays(d, 1)) want.push(d);
  const shownDates = [...text.matchAll(/\b(\d{1,2})\/(\d{1,2})\b/g)].map((m) => `${+m[1]}/${+m[2]}`);
  const wantDm = want.slice(0, 7).map(dm);
  check(checks, 'đúng ngày khách hỏi', wantDm.every((d) => shownDates.includes(d)) && shownDates.every((d) => want.map(dm).includes(d)), `hỏi ${wantDm.join(',')}; agent ${[...new Set(shownDates)].join(',') || '—'}`);
  // Mọi con số nhiệt độ / % mưa phải khớp dữ liệu nguồn (±1).
  const pool = new Set(); want.forEach((d) => truth[d]?.nums.forEach((n) => { pool.add(n - 1); pool.add(n); pool.add(n + 1); }));
  const nums = [...text.matchAll(/(-?\d+)(?:\s*[–-]\s*(-?\d+))?\s*(?:°C|%)/g)].flatMap((m) => [m[1], m[2]].filter(Boolean).map(Number));
  const bad = nums.filter((n) => !pool.has(n));
  check(checks, 'nhiệt độ và % mưa khớp nguồn dự báo', nums.length > 0 && bad.length === 0, bad.length ? `lệch: ${bad.join(', ')}` : `${nums.length} số khớp`);
  // Ngày đầu: so từng dòng với dữ liệu ngày đó.
  const line = text.match(new RegExp(`\\*\\*\\S+ ${dm(want[0]).replace('/', '\\/')}\\*\\*[^\\n]*?(-?\\d+)–(-?\\d+)°C(?:[^\\n]*?mưa (\\d+)%)?`));
  if (line && truth[want[0]]) { const d = truth[want[0]]; check(checks, 'dòng ngày đầu đúng min/max và % mưa', Math.abs(+line[1] - d.tMin) <= 1 && Math.abs(+line[2] - d.tMax) <= 1 && (!line[3] || Math.abs(+line[3] - d.prob) <= 3), `agent ${line[1]}–${line[2]}°C ${line[3] ?? '-'}%, nguồn ${d.tMin}–${d.tMax}°C ${d.prob}%`); }
  if (c.activity === 'island' || c.activity === 'beach') {
    const days = want.map((d) => truth[d]).filter(Boolean);
    const unsafe = days.some((d) => d.code >= 95 || (c.activity === 'island' ? d.gust >= 50 || d.wind >= 40 : d.rain >= 20 || d.wind >= 40));
    const saysNo = /không nên|nên hoãn|không an toàn/i.test(text.split('\n')[0]); // kết luận nằm ở câu mở đầu
    check(checks, `phán đoán ${c.activity === 'island' ? 'ra đảo/tàu' : 'tắm biển'} đúng ngưỡng an toàn (gió ≥40, giật ≥50 km/h, dông, mưa to)`, saysNo === unsafe, `gió/giật ${days.map((d) => d.wind + '/' + d.gust).join(', ')} km/h → ${unsafe ? 'không nên' : 'đi được'}; agent ${saysNo ? 'không nên' : 'đi được'}`);
  }
  return checks;
}

/* ───────── Chạy ───────── */
const results = { today: TODAY, route: [], legs: [], cost: [], weather: [], crossSource: [] };
const token = await login();
const askSafe = async (q, conv) => {
  if (!conv) await resetSessions(token); // mỗi câu một phiên mới, đóng phiên cũ trước
  for (let i = 0; i < 4; i++) {
    const a = await ask(token, q, conv);
    if (a.status === 503) { await resetSessions(token); await sleep(1000); continue; }
    if (a.status === 200) return a;
    if (a.status !== 429 && a.status < 500) throw Error(`API trả ${a.status} cho "${q}"`);
    await sleep(5000 * (i + 1));
  }
  throw Error(`API vẫn lỗi/giới hạn sau 4 lần cho "${q}": dừng đánh giá để không chấm câu trả lời rỗng.`);
};
const hotels = dbHotelBands();

console.log(`Hôm nay (giờ VN): ${TODAY}\n— Đường đi —`);
for (const c of ROUTE_CASES) {
  const a = await askSafe(c.q);
  const checks = await gradeRoute(c, a.reply || a.text);
  results.route.push({ q: c.q, reply: a.text, checks, pass: checks.every((x) => x.ok) });
  console.log(`${checks.every((x) => x.ok) ? '✔' : '✖'} ${c.q}  ${checks.map((x) => x.detail).join(' | ')}`);
}
for (const q of PLAN_CASES) {
  const a = await askSafe(q);
  const plan = a.raw?.result?.itinerary;
  const legs = await gradePlanLegs(plan);
  results.legs.push({ q, legs, cost: a.raw?.result?.cost || a.raw?.result?.tripCost, text: a.text });
  console.log(`  lịch "${q.slice(15, 40)}…": ${legs.filter((l) => l.ok).length}/${legs.length} chặng khớp OSRM`);
}

console.log('— Chi phí —');
for (const c of COST_CASES) {
  let a;
  if (Array.isArray(c.q)) { const first = await askSafe(c.q[0]); a = await askSafe(c.q[1], first.raw.conversation); }
  else a = await askSafe(c.q);
  const checks = await gradeCost(c, a.text, hotels);
  results.cost.push({ q: c.q, reply: a.text, checks, pass: checks.every((x) => x.ok) });
  console.log(`${checks.every((x) => x.ok) ? '✔' : '✖'} ${[].concat(c.q).join(' → ')}\n    ${checks.map((x) => `${x.ok ? '✓' : '✗'} ${x.name}: ${x.detail}`).join('\n    ')}`);
}
// Chi phí đi kèm lịch trình: cộng các khoản phải khớp tổng.
for (const p of results.legs) {
  const cost = p.cost;
  if (!cost?.lines) continue;
  const sum = cost.lines.reduce((s, l) => s + l.vnd, 0);
  const ok = Math.abs(sum - cost.total) <= Math.max(50e3, cost.total * 0.01);
  results.cost.push({ q: p.q, reply: '(chi phí kèm lịch trình)', checks: [{ name: 'chi phí lịch trình: cộng khoản khớp tổng', ok, detail: `${(sum / 1e6).toFixed(2)} vs ${(cost.total / 1e6).toFixed(2)} tr` }], pass: ok });
}

console.log('— Thời tiết —');
const truthByCity = {}, metByCity = {};
for (const c of WEATHER_CASES) if (c.city && !truthByCity[c.city]) { truthByCity[c.city] = await openMeteo(C[c.city]); metByCity[c.city] = await metNorway(C[c.city]); }
for (const c of WEATHER_CASES) {
  const a = await askSafe(c.q);
  const checks = await gradeWeather(c, a.text, truthByCity);
  results.weather.push({ q: c.q, reply: a.text, checks, pass: checks.every((x) => x.ok) });
  console.log(`${checks.every((x) => x.ok) ? '✔' : '✖'} ${c.q}\n    ${checks.map((x) => `${x.ok ? '✓' : '✗'} ${x.name}: ${x.detail}`).join('\n    ')}`);
}
// Kiểm tra chéo nguồn: Open-Meteo vs MET Norway (độ tin cậy dữ liệu, không phải lỗi agent).
for (const [city, days] of Object.entries(truthByCity)) for (const [d, m] of Object.entries(metByCity[city] || {})) {
  if (!days[d] || m.n < 12 || d > addDays(TODAY, 6)) continue;
  results.crossSource.push({ city, date: d, openMeteo: `${days[d].tMin}–${days[d].tMax}`, met: `${Math.round(m.min)}–${Math.round(m.max)}`, ok: Math.abs(days[d].tMax - m.max) <= 3 && Math.abs(days[d].tMin - m.min) <= 3 });
}

/* ───────── Báo cáo ───────── */
const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : 0);
const caseRate = (xs) => [xs.filter((x) => x.pass).length, xs.length];
const checkRate = (xs) => { const all = xs.flatMap((x) => x.checks); return [all.filter((c) => c.ok).length, all.length]; };
const legOk = results.legs.flatMap((p) => p.legs);
const [rc, rn] = caseRate(results.route), [lc, ln] = [legOk.filter((l) => l.ok).length, legOk.length];
const routeAll = [rc + lc, rn + ln];
const summary = {
  route: { cases: pct(rc, rn), legs: pct(lc, ln), combined: pct(...routeAll), raw: { rc, rn, lc, ln } },
  cost: { cases: pct(...caseRate(results.cost)), checks: pct(...checkRate(results.cost)), raw: caseRate(results.cost) },
  weather: { cases: pct(...caseRate(results.weather)), checks: pct(...checkRate(results.weather)), raw: caseRate(results.weather) },
  crossSource: pct(results.crossSource.filter((x) => x.ok).length, results.crossSource.length),
};
results.summary = summary;
writeFileSync(new URL('../../docs/ai-accuracy-eval.json', import.meta.url), JSON.stringify(results, (k, v) => (v instanceof Set ? undefined : v), 2));

const row = (name, s, n) => `| ${name} | ${s}% | ${n} | ${s >= 80 ? '✅ Đạt' : '❌ Chưa đạt'} |`;
const md = [
  `# Đánh giá độ chính xác trợ lý AI HuGo`, '',
  `Ngày chạy: ${TODAY} · gửi câu hỏi thật vào \`/api/agent/core/chat\` (backend local) · chấm bằng nguồn độc lập.`, '',
  '| Mảng | Độ chính xác (theo câu) | Số câu/chặng | Ngưỡng 80% |', '|---|---|---|---|',
  row('Đường đi – hỏi đáp quãng đường/thời gian', summary.route.cases, `${rc}/${rn}`),
  row('Đường đi – chặng trong lịch trình (±25% hoặc ±0,5 km)', summary.route.legs, `${lc}/${ln}`),
  row('**Đường đi – gộp**', summary.route.combined, `${routeAll[0]}/${routeAll[1]}`),
  row('Chi phí', summary.cost.cases, `${summary.cost.raw[0]}/${summary.cost.raw[1]}`),
  row('Thời tiết', summary.weather.cases, `${summary.weather.raw[0]}/${summary.weather.raw[1]}`), '',
  `Tỉ lệ từng tiêu chí: chi phí ${summary.cost.checks}%, thời tiết ${summary.weather.checks}%. Kiểm tra chéo nguồn thời tiết (Open-Meteo vs MET Norway, lệch ≤3°C): ${summary.crossSource}%.`, '',
  '## Chi tiết', '',
  ...['route', 'cost', 'weather'].flatMap((k) => [`### ${{ route: 'Đường đi', cost: 'Chi phí', weather: 'Thời tiết' }[k]}`, '',
    ...results[k].map((r) => `- ${r.pass ? '✅' : '❌'} **${[].concat(r.q).join(' → ')}**\n${r.checks.map((c) => `  - ${c.ok ? '✓' : '✗'} ${c.name}: ${c.detail}`).join('\n')}`), '']),
  '### Chặng đường trong lịch trình', '',
  ...results.legs.flatMap((p) => [`- ${p.q}: ${p.legs.filter((l) => l.ok).length}/${p.legs.length} chặng khớp`, ...p.legs.filter((l) => !l.ok).map((l) => `  - ✗ ${l.from} → ${l.to}: agent ${l.agentKm} km (${l.basis}), OSRM ${l.osrmKm} km`)]), '',
  '## Phương pháp & giới hạn', '',
  '- Đường đi: so với OSRM công khai (OpenStreetMap). Thời gian ô tô chấm theo khung tốc độ trung bình 35–80 km/h vì OSRM không tính tốc độ thực tế ở VN.',
  '- Chi phí: giá phòng so với p10–p90 giá thật trong DB; vé xe/vé máy bay so với khung giá thị trường tham khảo (ước lượng, ngoài dịp Tết); tiền xăng tính từ quãng đường OSRM × 6–10 L/100 km (ô tô), 1,8–3 L/100 km (xe máy) × 20–25 nghìn/lít.',
  '- Thời tiết: số agent báo được soát với Open-Meteo gọi trực tiếp; độ đúng của chính dự báo chỉ kiểm được khi ngày đó qua, nên báo cáo thêm mức đồng thuận với MET Norway.',
  '- Mỗi câu chỉ tính "đúng" khi qua TẤT CẢ tiêu chí của câu đó.',
].join('\n');
writeFileSync(new URL('../../docs/AI_ACCURACY_EVAL.md', import.meta.url), md);
console.log('\n' + JSON.stringify(summary, null, 1));
