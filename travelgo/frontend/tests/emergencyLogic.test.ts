// node --experimental-strip-types tests/emergencyLogic.test.ts
import { bboxString, detectNewPending, elapsedSeconds, filterByTab, formatElapsed, parseEta, partnerKindOf, sortForTab, tabCounts, tabOf, trustTone, unwrap } from '../src/components/emergency/emergencyLogic.ts';

let failed = 0;
const check = (name: string, ok: boolean) => { if (!ok) { failed++; console.log('SAI:', name); } };
const r = (id: string, status: string, createdAt: string) => ({ id, status, createdAt });

const items = [r('a', 'PENDING', '2026-12-17T10:00:00Z'), r('b', 'PENDING', '2026-12-17T10:05:00Z'), r('c', 'ACCEPTED', '2026-12-17T09:00:00Z'),
  r('d', 'DONE', '2026-12-17T08:00:00Z'), r('e', 'CANCELLED', '2026-12-17T08:30:00Z'), r('f', 'FAKE', '2026-12-17T07:00:00Z'), r('g', 'EXPIRED', '2026-12-17T06:00:00Z')];

check('tabOf', tabOf('PENDING') === 'new' && tabOf('ACCEPTED') === 'enroute' && tabOf('FAKE') === 'fake' && tabOf('DONE') === 'done' && tabOf('CANCELLED') === 'done' && tabOf('XYZ') === 'done');
check('filter new', filterByTab(items, 'new').map(i => i.id).join() === 'a,b');
check('filter done', filterByTab(items, 'done').map(i => i.id).join() === 'd,e,g');
check('counts', JSON.stringify(tabCounts(items)) === '{"new":2,"enroute":1,"done":3,"fake":1}');
check('sort new = cũ nhất trước', sortForTab(filterByTab(items, 'new'), 'new').map(i => i.id).join() === 'a,b');
check('sort done = mới nhất trước', sortForTab(filterByTab(items, 'done'), 'done').map(i => i.id).join() === 'e,d,g');
const orig = [...items]; sortForTab(items, 'done'); check('sort không đổi mảng gốc', items.every((x, i) => x === orig[i]));
check('sort ISO hỏng không nổ', sortForTab([r('x', 'PENDING', 'bậy'), r('y', 'PENDING', '2026-01-01T00:00:00Z')], 'new').length === 2);

const now = Date.parse('2026-12-17T10:02:05Z');
check('elapsed', elapsedSeconds('2026-12-17T10:00:00Z', now) === 125);
check('elapsed tương lai = 0', elapsedSeconds('2026-12-17T11:00:00Z', now) === 0);
check('elapsed hỏng = 0', elapsedSeconds('???', now) === 0);
check('format 45', formatElapsed(45) === '45 giây');
check('format 125', formatElapsed(125) === '2 phút 05 giây');
check('format 3725', formatElapsed(3725) === '1 giờ 02 phút');

// chuông: lần đầu không kêu; sau đó chỉ yêu cầu PENDING mới
let seen: Set<string> | null = null;
let d = detectNewPending(seen, items); seen = d.seen;
check('lần đầu không kêu', d.fresh.length === 0);
d = detectNewPending(seen, items); seen = d.seen;
check('không đổi không kêu', d.fresh.length === 0);
d = detectNewPending(seen, [...items, r('h', 'PENDING', '2026-12-17T10:10:00Z')]); seen = d.seen;
check('yêu cầu mới kêu 1 lần', d.fresh.join() === 'h');
d = detectNewPending(seen, [...items, r('h', 'PENDING', '2026-12-17T10:10:00Z')]);
check('không kêu lại', d.fresh.length === 0);
d = detectNewPending(seen, [...items, r('i', 'DONE', '2026-12-17T10:11:00Z')]);
check('yêu cầu mới nhưng không phải PENDING thì không kêu', d.fresh.length === 0);
const flip = items.map(i => i.id === 'c' ? { ...i, status: 'PENDING' } : i);
check('đổi trạng thái của yêu cầu đã thấy không kêu', detectNewPending(new Set(items.map(i => i.id)), flip).fresh.length === 0);

check('eta ok', parseEta('15') === 15 && parseEta(' 7 ') === 7 && parseEta('180') === 180);
check('eta sai', parseEta('0') === null && parseEta('181') === null && parseEta('abc') === null && parseEta('') === null && parseEta('-5') === null && parseEta('1.5') === null);
check('trust', trustTone(90).text === 'Cao' && trustTone(50).text === 'Trung bình' && trustTone(10).text === 'Thấp' && trustTone(undefined).text === 'Chưa rõ');
check('kind', partnerKindOf('MEDICAL') === 'medical' && partnerKindOf('rescue') === 'rescue' && partnerKindOf('HOTEL') === null && partnerKindOf(null) === null);
check('bbox', bboxString(108.1234, 16.0001, 108.3, 16.2) === '108.123,16.000,108.300,16.200');
check('unwrap', unwrap<number[]>({ success: true, data: [1] })[0] === 1 && (unwrap<{ ok: boolean }>({ ok: true })).ok === true);

console.log(failed ? `${failed} lỗi` : 'emergencyLogic: tất cả đạt');
process.exit(failed ? 1 : 0);
