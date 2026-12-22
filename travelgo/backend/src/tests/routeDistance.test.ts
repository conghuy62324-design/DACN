import test from 'node:test';
import assert from 'node:assert/strict';
import { routePair, routeDistanceReply } from '../agent/routeDistanceAdvice.js';
import { answerTripCost } from '../agent/tripCostAssistant.js';
import { datesCovered } from '../agent/weatherAdvice.js';
import { normalizeVietnamese, travelLocations } from '../agent/vietnameseNormalizer.js';

process.env.ROAD_ROUTER_URL = 'http://127.0.0.1:1'; // không gọi router thật: dùng ước lượng đường chim bay × 1,35

test('nhận câu hỏi quãng đường giữa hai nơi, bỏ qua câu hỏi chi phí/lịch trình', () => {
  assert.deepEqual(routePair('Từ Hà Nội đi Hạ Long bao nhiêu km?'), ['Hà Nội', 'Hạ Long']);
  assert.deepEqual(routePair('Sài Gòn đi Vũng Tàu đi ô tô mất bao lâu?')?.[1], 'Vũng Tàu');
  assert.equal(routePair('Đà Lạt nên chơi bao lâu?'), null);
  assert.equal(routePair('Chi phí đi Đà Lạt từ Sài Gòn bao nhiêu tiền'), null);
  assert.equal(routePair('Sân bay Đà Nẵng cách trung tâm bao xa'), null);
});

test('trả lời có số km và giờ đi ô tô', async () => {
  const text = await routeDistanceReply('Hà Nội đi Hạ Long bao nhiêu km?');
  assert.ok(text);
  const km = Number(text!.match(/khoảng ([\d.]+) km/)?.[1].replace('.', ''));
  assert.ok(km > 120 && km < 200, `km=${km}`);
  assert.match(text!, /Ô tô riêng: khoảng \*\*\d/);
});

const catalog = ['Hội An', 'Huế', 'Đà Lạt'].flatMap((city, c) => [500e3, 900e3, 1.5e6].map((priceFrom, i) => ({ id: `${c}${i}`, name: 'KS', category: 'hotel', city, priceFrom })));
const ask = (message: string) => answerTripCost({ message, catalog: async () => catalog });

test('hỏi cả chuyến có nêu phương tiện vẫn tính trọn chuyến', async () => {
  const coach = await ask('Chi phí đi Đà Lạt từ Sài Gòn 3 ngày 2 đêm 2 người đi xe khách hết bao nhiêu?');
  assert.match(coach!.reply, /Phòng nghỉ/);
  assert.match(coach!.reply, /Đi và về: xe khách/);
  const plane = await ask('Đi Hội An 4 ngày 3 đêm 2 người từ Hà Nội đi máy bay tốn khoảng bao nhiêu?');
  assert.match(plane!.reply, /Phòng nghỉ/);
  assert.match(plane!.reply, /Đi và về: máy bay/);
  const fare = await ask('Vé xe khách Sài Gòn đi Đà Lạt bao nhiêu tiền?');
  assert.match(fare!.reply, /^Vé xe khách/);
});

test('"1 người" là cả nhóm một người', async () => {
  const r = await ask('Đi Huế từ Đà Nẵng 2 ngày 1 đêm 1 người bao nhiêu tiền?');
  assert.match(r!.reply, /1 người lớn/);
});

test('"từ tp hcm" là điểm xuất phát, không thành "tp tp hcm"', () => {
  for (const text of ['lên lịch trình đi đà lạt 3 ngày 2 đêm 2ng lon xe may 5tr xuat phat vao ngay mai từ tp hcm', 'từ tp hcm', 'tu thanh pho hcm']) {
    const n = normalizeVietnamese(text).normalized;
    assert.doesNotMatch(n, /tp tp/);
    assert.deepEqual(travelLocations(n, 'destination').find((l) => l.role === 'departureCity')?.geo.catalogName, 'Thành phố Hồ Chí Minh');
  }
});
test('mô hình viết thiếu ngày thì không dùng', () => {
  assert.equal(datesCovered('Thứ 4 (23/12) trời đẹp', [{ date: '2026-12-23' }]), true);
  assert.equal(datesCovered('Sáng mai trời đẹp', [{ date: '2026-12-23' }]), false);
});
