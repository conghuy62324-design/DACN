/**
 * Độ chính xác THỜI GIAN DI CHUYỂN agent báo, so với thực tế.
 *  A. Liên tỉnh: hỏi "A đi B đi ô tô mất bao lâu?", đọc giờ ô tô agent báo, so với
 *     - giờ thực tế tham khảo (xe con, ngoài giờ cao điểm, có cao tốc đã thông xe đến 12/2026), sai số cho phép ±25%;
 *     - OSRM (đường trống, không kẹt xe) chỉ để đối chiếu: thực tế phải CHẬM hơn hoặc bằng OSRM.
 *  B. Trong thành phố: các chặng giữa điểm tham quan trong lịch trình agent lập; so phút agent báo với OSRM,
 *     và tốc độ ngầm định phải nằm trong 10–45 km/h (đi lại nội đô thực tế, chưa tính tìm chỗ đậu).
 * Chạy: node scripts/evalTravelTime.mjs  → ../docs/TRAVEL_TIME_EVAL.md
 */
import { writeFileSync } from 'node:fs';
import { login, ask, resetSessions } from './agentProbe.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const C = {
  'Hà Nội': [21.0285, 105.8542], 'Hạ Long': [20.9517, 107.0748], 'Sa Pa': [22.3364, 103.8438], 'Ninh Bình': [20.2506, 105.9745],
  'Đà Nẵng': [16.0678, 108.2208], 'Hội An': [15.8801, 108.338], 'Huế': [16.4637, 107.5909], 'Quy Nhơn': [13.782, 109.2196],
  'Nha Trang': [12.2388, 109.1967], 'Đà Lạt': [11.9404, 108.4583], 'TP.HCM': [10.7769, 106.7009], 'Vũng Tàu': [10.346, 107.0843], 'Cần Thơ': [10.0452, 105.7469],
};
// Giờ thực tế tham khảo đi ô tô con (giờ), ngoài cao điểm; mức thường gặp trên bản đồ/nhà xe, không phải số đo của dự án.
const ROUTES = [
  ['Hà Nội', 'Hạ Long', 'Hà Nội', 2.5], ['Đà Nẵng', 'Hội An', 'Đà Nẵng', 0.75], ['TP.HCM', 'Vũng Tàu', 'Sài Gòn', 2.0],
  ['Nha Trang', 'Đà Lạt', 'Nha Trang', 3.25], ['Hà Nội', 'Sa Pa', 'Hà Nội', 5.25], ['Đà Nẵng', 'Huế', 'Đà Nẵng', 2.0],
  ['TP.HCM', 'Cần Thơ', 'Sài Gòn', 3.25], ['TP.HCM', 'Nha Trang', 'Sài Gòn', 6.0], ['TP.HCM', 'Đà Lạt', 'Sài Gòn', 6.25],
  ['Quy Nhơn', 'Nha Trang', 'Quy Nhơn', 4.25], ['Huế', 'Hội An', 'Huế', 2.75], ['Hà Nội', 'Ninh Bình', 'Hà Nội', 1.75],
];
const PLANS = [
  'Lập lịch trình Đà Lạt 2 ngày cho 2 người từ Sài Gòn ngày 10/1/2027 đi xe khách',
  'Lập lịch trình Đà Nẵng 2 ngày cho 2 người từ Hà Nội ngày 12/1/2027 đi máy bay',
  'Lập lịch trình Hà Nội 2 ngày cho 2 người từ Sài Gòn ngày 14/1/2027 đi máy bay',
  'Lập lịch trình Huế 2 ngày cho 2 người từ Đà Nẵng ngày 16/1/2027 đi ô tô',
];

async function osrm(a, b) {
  await sleep(1100);
  for (let i = 0; i < 3; i++) {
    try {
      const j = await (await fetch(`https://router.project-osrm.org/route/v1/driving/${a[1]},${a[0]};${b[1]},${b[0]}?overview=false`, { headers: { 'user-agent': 'travel-eval/1.0' } })).json();
      if (j.routes?.[0]) return { km: j.routes[0].distance / 1000, h: j.routes[0].duration / 3600 };
    } catch { await sleep(2000); }
  }
  return null;
}
/** "Ô tô riêng: khoảng **4 giờ 45 phút**" → 4.75 */
function carHours(text) {
  const line = text.split('\n').find((l) => /ô tô/i.test(l)) || text;
  const m = line.match(/(\d+(?:,\d+)?)(?:\s*[–-]\s*(\d+(?:,\d+)?))?\s*(?:giờ|tiếng)(?:\s*(\d+)\s*phút)?/i);
  if (m) { const a = parseFloat(m[1].replace(',', '.')), b = m[2] ? parseFloat(m[2].replace(',', '.')) : a; return (a + b) / 2 + (m[3] ? +m[3] / 60 : 0); }
  const p = line.match(/(\d+)\s*phút/); return p ? +p[1] / 60 : NaN;
}

const token = await login();
const out = { routes: [], legs: [] };
const askFresh = async (q) => {
  await resetSessions(token);
  for (let i = 0; i < 4; i++) { const a = await ask(token, q); if (a.status === 200) return a; await resetSessions(token); await sleep(3000 * (i + 1)); }
  throw Error(`API lỗi cho "${q}"`);
};

console.log('A. Liên tỉnh (giờ ô tô)');
for (const [from, to, said, realH] of ROUTES) {
  const q = `${said} đi ${to} đi ô tô mất bao lâu?`;
  const a = await askFresh(q);
  const h = carHours(a.text), o = await osrm(C[from], C[to]);
  const err = (h - realH) / realH;
  const row = { q, agentH: +h.toFixed(2), realH, osrmH: o && +o.h.toFixed(2), errPct: Math.round(err * 100), ok: Number.isFinite(h) && Math.abs(err) <= 0.25, notFaster: o ? h >= o.h * 0.95 : null };
  out.routes.push(row);
  console.log(`${row.ok ? '✔' : '✖'} ${q}  agent ${h.toFixed(2)}h · thực tế ~${realH}h (${row.errPct > 0 ? '+' : ''}${row.errPct}%) · OSRM đường trống ${o?.h.toFixed(2)}h`);
}

console.log('B. Chặng trong thành phố');
for (const q of PLANS) {
  const a = await askFresh(q);
  const plan = a.raw?.result?.itinerary;
  for (const day of plan?.days || []) {
    const acts = (day.activities || []).filter((x) => Number.isFinite(x.latitude) && Number.isFinite(x.longitude));
    for (let i = 1; i < acts.length; i++) {
      const p = acts[i - 1], n = acts[i];
      if (!Number.isFinite(n.transitBeforeMinutes) || !n.transitBeforeMeters) continue;
      const o = await osrm([p.latitude, p.longitude], [n.latitude, n.longitude]);
      if (!o) continue;
      const km = n.transitBeforeMeters / 1000, speed = km / (n.transitBeforeMinutes / 60), osrmMin = o.h * 60;
      // Thực tế nội đô: chậm hơn OSRM đường trống khoảng 1,1–2,5 lần (đèn đỏ, kẹt xe), tối thiểu 5 phút cho đi bộ ra xe, đậu xe.
      const ok = speed >= 10 && speed <= 45 && n.transitBeforeMinutes >= Math.min(osrmMin * 1.0, osrmMin + 2) && n.transitBeforeMinutes <= Math.max(osrmMin * 2.5, osrmMin + 12);
      out.legs.push({ city: plan.destinationCity, from: p.title, to: n.title, km: +km.toFixed(1), agentMin: n.transitBeforeMinutes, osrmMin: Math.round(osrmMin), speed: Math.round(speed), basis: n.transitBasis, ok });
    }
  }
  const mine = out.legs.filter((l) => l.city === plan?.destinationCity);
  console.log(`  ${plan?.destinationCity}: ${mine.filter((l) => l.ok).length}/${mine.length} chặng hợp lý`);
}

const pct = (xs) => (xs.length ? Math.round((xs.filter((x) => x.ok).length / xs.length) * 1000) / 10 : 0);
const mape = Math.round(out.routes.filter((r) => Number.isFinite(r.agentH)).reduce((s, r) => s + Math.abs(r.errPct), 0) / out.routes.length);
out.summary = { intercity: pct(out.routes), intercityMAPE: mape, intercityNotFasterThanFreeFlow: pct(out.routes.map((r) => ({ ok: r.notFaster }))), city: pct(out.legs), all: pct([...out.routes, ...out.legs]) };
const md = [
  '# Độ chính xác thời gian di chuyển của trợ lý AI', '',
  `| Phần | Đạt | Ghi chú |`, '|---|---|---|',
  `| Liên tỉnh (±25% so với thực tế) | ${out.summary.intercity}% (${out.routes.filter((r) => r.ok).length}/${out.routes.length}) | sai số trung bình ${mape}% |`,
  `| Chặng trong thành phố | ${out.summary.city}% (${out.legs.filter((l) => l.ok).length}/${out.legs.length}) | tốc độ 10–45 km/h, 1–2,5 lần OSRM |`,
  `| **Gộp** | **${out.summary.all}%** | |`, '',
  '## Liên tỉnh', '', '| Câu hỏi | Agent | Thực tế tham khảo | Lệch | OSRM đường trống |', '|---|---|---|---|---|',
  ...out.routes.map((r) => `| ${r.ok ? '✅' : '❌'} ${r.q} | ${r.agentH} giờ | ~${r.realH} giờ | ${r.errPct}% | ${r.osrmH} giờ |`), '',
  '## Chặng trong thành phố (chặng chưa đạt)', '',
  ...out.legs.filter((l) => !l.ok).map((l) => `- ${l.city}: ${l.from} → ${l.to}: ${l.km} km, agent ${l.agentMin} phút (${l.speed} km/h), OSRM ${l.osrmMin} phút`), '',
  'Giờ "thực tế tham khảo" là mức thường gặp khi đi xe con ngoài giờ cao điểm (bản đồ, nhà xe), không phải số đo riêng; OSRM là thời gian khi đường trống nên luôn nhanh hơn thực tế.',
].join('\n');
writeFileSync(new URL('../../docs/TRAVEL_TIME_EVAL.md', import.meta.url), md);
console.log('\n' + JSON.stringify(out.summary));
