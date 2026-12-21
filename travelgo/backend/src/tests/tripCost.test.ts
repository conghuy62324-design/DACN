import test from 'node:test';
import assert from 'node:assert/strict';
import { chooseIntercity, costOfPlan, intercityOptions, quickEstimate, RATES, roomsFor } from '../services/tripCostService.js';
import { answerTripCost, statedBudget } from '../agent/tripCostAssistant.js';
import { coachFare, fareByDistance, peakOf, ROWS, STOP_OF, STOPS, stopsIn } from '../data/coachFares.js';
import { operatorFare, operatorIn, OPERATORS, routesOf } from '../data/coachOperators.js';
import { ticketGuess } from '../utils/placeTraits.js';

process.env.HUGO_PLANNER_ROADS = '0';
const cities = ['Đà Lạt', 'Đà Nẵng', 'Phú Quốc', 'Vũng Tàu', 'Hà Nội'];
const catalog = cities.flatMap((city, c) => [500_000, 900_000, 1_500_000, 2_500_000, 4_000_000].map((priceFrom, i) => ({ id: `${c}${i}`, name: `KS ${city} ${i}`, category: 'hotel', city, priceFrom, rating: 4 + i / 10 })));
const ask = async (message: string, extra: any = {}) => answerTripCost({ message, catalog: async () => catalog, ...extra });

test('số phòng theo số khách', () => {
  assert.deepEqual([[1, 0], [2, 0], [2, 2], [3, 0], [4, 0], [2, 3]].map(([adults, children]) => roomsFor({ adults, children })), [1, 1, 1, 2, 2, 2]);
});

test('nơi công cộng không tính vé, khu vui chơi tính đúng tầm', () => {
  for (const name of ['Hồ Xuân Hương', 'Chợ Đêm Đà Lạt', 'Bãi biển Mỹ Khê', 'Cầu Rồng', 'Chùa Linh Ứng']) assert.equal(ticketGuess(name), 0, name);
  assert.ok(ticketGuess('Vinpearl Safari')! > 500_000);
  assert.equal(ticketGuess('Đỉnh Fansipan'), 800_000);
  assert.equal(ticketGuess('Dinh Bảo Đại'), 45_000);
  assert.equal(ticketGuess('Attraction 1'), undefined);
});

test('đi và về: gần thì đi đường bộ, xa thì bay, ra đảo có tiền tàu', async () => {
  const party = { adults: 2, children: 0 };
  const near = (await intercityOptions('Thành phố Hồ Chí Minh', 'Đà Lạt', party))!, far = (await intercityOptions('Hà Nội', 'Phú Quốc', party))!;
  assert.equal(chooseIntercity(near.options, undefined)!.mode, 'car');
  assert.equal(chooseIntercity(near.options, 'coach')!.mode, 'coach');
  assert.equal(chooseIntercity(far.options, undefined)!.mode, 'plane');
  assert.ok(near.km > 220 && near.km < 340, String(near.km));
  const coach = near.options.find(o => o.mode === 'coach')!;
  assert.ok(coach.vnd === 4 * 410_000, String(coach.vnd)); // 2 khách khứ hồi, vé 410 nghìn
  assert.equal(await intercityOptions('Nơi không có', 'Đà Lạt', party), null);
  assert.deepEqual((await intercityOptions('Đà Lạt', 'Đà Lạt', party))!.options, []);
});

const plan = { adults: 2, children: 0, destinationCity: 'Đà Lạt', transportation: 'car', hotelSuggestion: { id: '03', name: 'KS Đà Lạt 3' },
  days: [{ lodgingEstimatedCostVND: 2_500_000, activities: [{ category: 'sightseeing', estimatedCostVND: 100_000, transitBeforeMeters: 10_000 }, { category: 'food', estimatedCostVND: 300_000 }] },
    { lodgingEstimatedCostVND: 2_500_000, activities: [{ category: 'food', estimatedCostVND: 300_000 }] }, { lodgingEstimatedCostVND: 0, activities: [] }] };

test('chi phí lịch trình: các khoản cộng đúng tổng, vượt ngân sách thì có cách giảm bằng số', async () => {
  const cost = await costOfPlan({ plan, from: 'Thành phố Hồ Chí Minh', budget: 5_000_000, catalog });
  assert.equal(cost.lines.reduce((n, l) => n + l.vnd, 0), cost.total);
  assert.equal(cost.overBudget, cost.total - 5_000_000);
  assert.equal(cost.lines.find(l => l.key === 'lodging')!.vnd, 5_000_000);
  assert.ok(cost.tips.some(t => /KS Đà Lạt/.test(t)));
  const unknown = await costOfPlan({ plan, from: 'Đâu đó', budget: null, catalog });
  assert.ok(!unknown.lines.some(l => l.key === 'intercity') && unknown.assumptions.some(a => /nơi xuất phát/.test(a)));
});

test('mức chi tăng dần: tiết kiệm, vừa phải, thoải mái', async () => {
  const base = { from: 'Hà Nội', to: 'Đà Nẵng', days: 3, adults: 2, children: 0, budget: null };
  const totals = await Promise.all((['save', 'mid', 'comfort'] as const).map(async t => (await quickEstimate(base, t, catalog))!.total));
  assert.ok(totals[0] < totals[1] && totals[1] < totals[2], totals.join());
});

test('ngân sách theo người được nhân lên', () => {
  assert.equal(statedBudget('moi nguoi 3 trieu', 4), 12_000_000);
  assert.equal(statedBudget('co 10 trieu', 4), 10_000_000);
  assert.equal(statedBudget('di 3 ngay', 2), null);
  assert.equal(statedBudget('ngay 15/1/2027 ngan sach 6 trieu', 2), 6_000_000);
});

test('hỏi chi phí, hỏi tiếp rồi hỏi đủ tiền không', async () => {
  const first = (await ask('chi phí đi Đà Lạt 3 ngày 2 đêm cho 2 người từ Sài Gòn'))!;
  assert.match(first.reply, /Đà Lạt 3 ngày 2 đêm, 2 người lớn, đi từ Thành phố Hồ Chí Minh/);
  const four = (await ask('còn 4 người thì sao', { draft: first.draft }))!;
  assert.equal(four.draft.adults, 4); assert.equal(four.draft.to, 'Đà Lạt');
  const fly = (await ask('nếu đi máy bay thì sao', { draft: four.draft }))!;
  assert.equal(fly.draft.wanted, 'plane'); assert.match(fly.reply, /máy bay/i);
  assert.match((await ask('có 3 triệu đi Đà Lạt 3 ngày 2 người từ sài gòn đủ không'))!.reply, /hơi thiếu/);
  assert.match((await ask('có 30 triệu đi Đà Lạt 3 ngày 2 người từ sài gòn đủ không'))!.reply, /đủ\*\*/);
});

test('bảng vé xe: không trùng tuyến, mã đúng, các mức theo thứ tự, công thức dự phòng bám sát bảng', () => {
  const seen = new Set<string>();
  let off = 0;
  for (const r of ROWS) {
    const key = [r[0], r[1]].sort().join(); assert.ok(!seen.has(key), key); seen.add(key);
    assert.ok(STOPS[r[0]] && STOPS[r[1]], key);
    const f = coachFare(r[1], r[0], r[2]);
    assert.ok(f.listed && f.low > 0 && f.low <= f.mid && f.mid <= f.high, `${key} ${f.low} ${f.mid} ${f.high}`);
    off += Math.abs(fareByDistance(r[2]) - f.mid) / f.mid;
  }
  assert.ok(off / ROWS.length < 0.3, String(off / ROWS.length));
  for (const stop of Object.values(STOP_OF)) assert.ok(STOPS[stop], stop);
  assert.equal(coachFare('sg', 'sp', 1900).listed, false);
});

test('nhận ra bến trong câu, phụ thu dịp lễ', () => {
  assert.deepEqual(stopsIn('di da lat tu sai gon'), ['sg', 'dl']);
  assert.deepEqual(stopsIn('ve xe sai gon di vinh long'), ['sg', 'vl']);
  assert.deepEqual(stopsIn('ha noi di vinh'), ['hn', 'vi']);
  assert.equal(peakOf('2027-02-05')!.name, 'Tết Nguyên đán'); assert.equal(peakOf('2027-01-15'), undefined);
});

test('xăng 20–25 nghìn/lít; ngày Tết vé xe đắt hơn', async () => {
  assert.deepEqual([RATES.fuelLow, RATES.fuelPerLitre, RATES.fuelHigh], [20_000, 22_500, 25_000]);
  const coach = async (date: string) => (await intercityOptions('Hà Nội', 'Sa Pa', { adults: 2, children: 0 }, true, { date }))!.options.find(o => o.mode === 'coach')!;
  assert.ok((await coach('2027-02-05')).vnd > (await coach('2027-03-05')).vnd);
});

test('hỏi giá vé xe, hỏi tiền xăng rồi hỏi tiếp', async () => {
  const fare = (await ask('vé xe khách từ sài gòn đi đà lạt bao nhiêu tiền'))!;
  assert.match(fare.reply, /Giường nằm: từ \*\*410\.000/); assert.match(fare.reply, /Limousine/); assert.equal(fare.draft.to, 'Đà Lạt');
  assert.match((await ask('còn 4 người thì sao', { draft: fare.draft }))!.reply, /Vé xe khách[\s\S]*4 người khứ hồi/);
  assert.match((await ask('chi phí chuyến 4 người thì sao', { draft: fare.draft }))!.reply, /Tiết kiệm/);
  assert.match((await ask('giá vé xe đi Nha Trang', { from: 'Thành phố Hồ Chí Minh' }))!.reply, /Sài Gòn – Nha Trang/);
  assert.match((await ask('giá vé xe khách sài gòn đi mũi né'))!.reply, /Phan Thiết/);
  assert.match((await ask('giá vé xe đi Nha Trang bao nhiêu'))!.reply, /từ đâu/);
  assert.match((await ask('giá xăng bao nhiêu'))!.reply, /20\.000–25\.000đ\/lít/);
  assert.match((await ask('tiền xăng đi từ sài gòn tới vũng tàu hết bao nhiêu'))!.reply, /Xe máy/);
});

test('nhà xe: mã tuyến đúng, tên thường không bị nhận nhầm', () => {
  for (const o of OPERATORS) {
    const keys = new Set([...Object.keys(o.now ?? {}), ...Object.keys(o.old ?? {})]);
    assert.equal(routesOf(o).length, keys.size, o.name);
    assert.ok(!o.old || o.oldDate, o.name);
    for (const [a, b] of routesOf(o)) assert.ok(operatorFare(o, b, a)!.low > 50_000, o.name);
  }
  assert.equal(operatorIn('ve phuong trang di da lat')!.phone, '1900 6067');
  assert.equal(operatorIn('nha xe van minh')!.name, 'Văn Minh');
  for (const s of ['nguoi dan rat van minh', 'lang hoang long o dau', 'khach san hai au nha trang']) assert.equal(operatorIn(s), undefined, s);
});

test('hỏi theo nhà xe và hỏi tiếp', async () => {
  const futa = (await ask('xe phương trang từ sài gòn đi đà lạt bao nhiêu'))!;
  assert.match(futa.reply, /Phương Trang \(FUTA\)\*\* tuyến \*\*Sài Gòn – Đà Lạt\*\*: từ \*\*410\.000/); assert.match(futa.reply, /1900 6067/);
  assert.match((await ask('còn thành bưởi thì sao', { draft: futa.draft }))!.reply, /Thành Bưởi\*\* tuyến \*\*Sài Gòn – Đà Lạt/);
  assert.match((await ask('thế đi cần thơ thì sao', { draft: futa.draft }))!.reply, /Phương Trang[\s\S]*Sài Gòn – Cần Thơ\*\*: từ \*\*290/);
  assert.match((await ask('còn 4 người thì sao', { draft: futa.draft }))!.reply, /4 người khứ hồi hết khoảng \*\*3,3 triệu/);
  assert.match((await ask('xe phương trang từ sài gòn đi nha trang'))!.reply, /có chạy tuyến/);
  assert.match((await ask('tổng đài phương trang'))!.reply, /1900 6067[\s\S]*từ đâu tới đâu/);
  assert.match((await ask('nhà xe nào chạy từ hà nội đi sa pa'))!.reply, /Sao Việt/);
  assert.match((await ask('xe phương trang từ hà nội đi sa pa'))!.reply, /chưa có giá/);
  assert.equal(await ask('lên lịch trình đi Đà Lạt 3 ngày bằng xe phương trang'), null);
});

test('có tiền, hỏi đi đâu', async () => {
  const where = (await ask('mình có 10 triệu, 2 người đi đâu được 3 ngày từ sài gòn'))!;
  assert.match(where.reply, /bạn đi được/); assert.doesNotMatch(where.reply, /\*\*Thành phố Hồ Chí Minh\*\*/);
});

test('không giành câu hỏi của phần khác', async () => {
  for (const message of ['khách sạn ở Đà Lạt giá bao nhiêu tiền', 'lên lịch trình đi Đà Lạt 3 ngày 5 triệu', 'bún bò Huế bao nhiêu tiền', 'Đà Lạt mùa này lạnh không', 'vé Bà Nà bao nhiêu tiền', 'tìm khách sạn dưới 1 triệu ở Đà Nẵng'])
    assert.equal(await ask(message), null, message);
});
