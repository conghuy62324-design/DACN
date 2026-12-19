import assert from 'node:assert/strict';
import { parseNavCommand } from '../src/components/hugo-local-ai/navCommands.ts';
import { cumulative, project, nextManeuver, remaining, dueAnnouncement, pointAt, offsetPoint, distanceBetween } from '../src/components/hugo-local-ai/navMath.ts';

let pass = 0;
const ok = (name: string, fn: () => void) => { fn(); pass++; console.log('PASS', name); };

ok('parseNavCommand vi', () => {
  assert.deepEqual(parseNavCommand('còn bao xa nữa', 'vi'), { type: 'remaining' });
  assert.deepEqual(parseNavCommand('Con bao lau nua', 'vi'), { type: 'remaining' });
  assert.deepEqual(parseNavCommand('đổi sang đi bộ', 'vi'), { type: 'mode', mode: 'foot' });
  assert.deepEqual(parseNavCommand('đổi sang xe máy', 'vi'), { type: 'mode', mode: 'motorbike' });
  assert.deepEqual(parseNavCommand('chuyển sang ô tô', 'vi'), { type: 'mode', mode: 'car' });
  assert.deepEqual(parseNavCommand('dừng dẫn đường', 'vi'), { type: 'stop' });
  assert.deepEqual(parseNavCommand('thôi', 'vi'), { type: 'stop' });
  assert.deepEqual(parseNavCommand('tắt', 'vi'), { type: 'stop' });
  assert.deepEqual(parseNavCommand('đi chỗ khác', 'vi'), { type: 'other' });
  assert.deepEqual(parseNavCommand('quán khác đi', 'vi'), { type: 'other' });
  assert.equal(parseNavCommand('đúng rồi', 'vi'), null);
  assert.equal(parseNavCommand('', 'vi'), null);
});
ok('parseNavCommand en', () => {
  assert.deepEqual(parseNavCommand('how far is it', 'en'), { type: 'remaining' });
  assert.deepEqual(parseNavCommand('how long left', 'en'), { type: 'remaining' });
  assert.deepEqual(parseNavCommand('switch to walking', 'en'), { type: 'mode', mode: 'foot' });
  assert.deepEqual(parseNavCommand('switch to car', 'en'), { type: 'mode', mode: 'car' });
  assert.deepEqual(parseNavCommand('use the motorbike', 'en'), { type: 'mode', mode: 'motorbike' });
  assert.deepEqual(parseNavCommand('stop navigation', 'en'), { type: 'stop' });
  assert.deepEqual(parseNavCommand('another restaurant', 'en'), { type: 'other' });
});
ok('parseNavCommand ko/zh/ja', () => {
  assert.deepEqual(parseNavCommand('얼마나 남았어', 'ko'), { type: 'remaining' });
  assert.deepEqual(parseNavCommand('걸어서 갈래', 'ko'), { type: 'mode', mode: 'foot' });
  assert.deepEqual(parseNavCommand('안내 종료', 'ko'), { type: 'stop' });
  assert.deepEqual(parseNavCommand('다른 곳 가자', 'ko'), { type: 'other' });
  assert.deepEqual(parseNavCommand('还有多远', 'zh'), { type: 'remaining' });
  assert.deepEqual(parseNavCommand('改成步行', 'zh'), { type: 'mode', mode: 'foot' });
  assert.deepEqual(parseNavCommand('停止导航', 'zh'), { type: 'stop' });
  assert.deepEqual(parseNavCommand('换一家', 'zh'), { type: 'other' });
  assert.deepEqual(parseNavCommand('あとどれくらい', 'ja'), { type: 'remaining' });
  assert.deepEqual(parseNavCommand('徒歩に変えて', 'ja'), { type: 'mode', mode: 'foot' });
  assert.deepEqual(parseNavCommand('案内を停止', 'ja'), { type: 'stop' });
  assert.deepEqual(parseNavCommand('他の店', 'ja'), { type: 'other' });
});

// Tuyến thẳng về phía đông 1 km, rẽ ở 400 m và 800 m.
const points: [number, number][] = Array.from({ length: 11 }, (_, i) => [10, 106 + (i * 100) / (111320 * Math.cos((10 * Math.PI) / 180))]);
const cum = cumulative(points);
const steps = [
  { sign: 0, text: 'Đi thẳng', street: '', meters: 400, seconds: 300, from: 0, to: 4 },
  { sign: -2, text: 'Rẽ trái vào A', street: 'A', meters: 400, seconds: 300, from: 4, to: 8 },
  { sign: 2, text: 'Rẽ phải vào B', street: 'B', meters: 200, seconds: 150, from: 8, to: 10 },
  { sign: 4, text: 'Đến nơi', street: '', meters: 0, seconds: 0, from: 10, to: 10 },
];
ok('cumulative/project', () => {
  assert.ok(Math.abs(cum[10] - 1000) < 1);
  const p = project(offsetPoint({ lat: 10, lon: points[3][1] }, 0, 15), points, cum);
  assert.ok(Math.abs(p.along - 300) < 1 && Math.abs(p.off - 15) < 1, JSON.stringify(p));
});
ok('nextManeuver', () => {
  assert.deepEqual(nextManeuver(steps, cum, 0)!.index, 1);
  assert.ok(Math.abs(nextManeuver(steps, cum, 250)!.meters - 150) < 1);
  assert.equal(nextManeuver(steps, cum, 500)!.index, 2);
  assert.equal(nextManeuver(steps, cum, 399)!.index, 2); // đã tới chỗ rẽ (trong 3 m) thì sang chỗ kế
  assert.equal(nextManeuver(steps, cum, 900)!.index, 3);
  assert.equal(nextManeuver([], cum, 0), null);
});
ok('remaining', () => {
  const r = remaining(1000, 600, 250);
  assert.equal(r.meters, 750); assert.equal(r.seconds, 450);
  assert.equal(remaining(1000, 600, 2000).meters, 0);
});
ok('dueAnnouncement: mỗi mốc đúng một lần', () => {
  const said = new Set<string>();
  assert.equal(dueAnnouncement(said, 1, 250), null);
  assert.equal(dueAnnouncement(said, 1, 199), '200');
  assert.equal(dueAnnouncement(said, 1, 150), null);
  assert.equal(dueAnnouncement(said, 1, 29), '30');
  assert.equal(dueAnnouncement(said, 1, 10), null);
  assert.equal(dueAnnouncement(said, 2, 20), '30'); // nhảy thẳng vào 30 m: bỏ mốc 200
  assert.equal(dueAnnouncement(said, 2, 150), null);
});
ok('mô phỏng chạy dọc tuyến đọc đúng thời điểm', () => {
  const said = new Set<string>(); const spoken: string[] = [];
  for (let d = 0; d <= 1000; d += 10) {
    const along = project(pointAt(points, cum, d), points, cum).along;
    const n = nextManeuver(steps, cum, along)!;
    if (n.index === steps.length - 1) continue;
    const due = dueAnnouncement(said, n.index, n.meters);
    if (due) spoken.push(`${d}:${n.index}:${due}`);
  }
  assert.deepEqual(spoken, ['210:1:200', '370:1:30', '610:2:200', '770:2:30']);
});
ok('lệch tuyến 80 m', () => {
  const here = pointAt(points, cum, 300);
  const off = offsetPoint(here, 0, 80);
  assert.ok(Math.abs(distanceBetween(here, off) - 80) < 1);
  assert.ok(project(off, points, cum).off > 40);
});
console.log(`${pass} nhóm test PASS`);
