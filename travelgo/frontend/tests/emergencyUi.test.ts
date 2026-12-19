// node --experimental-strip-types tests/emergencyUi.test.ts
import { createServer } from 'node:http';
import {
  buildSendBody, callButtons, canCancel, deviceId, holdDone, holdProgress, isEmergency, keyHoldDone, needCallNow, parseLatLon, pickVoice,
  secondsLeft, senderState, speechLocale, targetView, validPos, type EmergencyMe, type GuiCoSo, type RequestView,
} from '../src/components/hugo-local-ai/emergencyLogic.ts';

let failed = 0, total = 0;
const check = (name: string, ok: boolean) => { total++; if (!ok) { failed++; console.log('SAI:', name); } };

// 1. Chọn nút gọi
check('khan_cap -> 115', callButtons({ intent: 'khan_cap' }).map(x => x.so).join() === '115');
check('nut_115 -> 115', callButtons({ nut_115: true })[0]?.so === '115');
check('cuu_ho -> 115 + 112', callButtons({ nut_115: true, gui_co_so: { loai: 'cuu_ho' } }).map(x => x.so).join() === '115,112');
check('ca_hai -> 115 + 112', callButtons({ intent: 'khan_cap', gui_co_so: { loai: 'ca_hai' } }).map(x => x.so).join() === '115,112');
check('y_te -> chỉ 115', callButtons({ intent: 'khan_cap', gui_co_so: { loai: 'y_te' } }).length === 1);
check('không khẩn cấp -> không nút', callButtons({ intent: 'dat_cho' }).length === 0 && !isEmergency({ intent: 'tim_quan' }));
check('115 không phụ thuộc cho_phep', callButtons({ nut_115: true, gui_co_so: { cho_phep: false, loai: 'y_te' } })[0].so === '115');

// 2. Trạng thái khối gửi
const gui: GuiCoSo = { cho_phep: true, ly_do: null, loai: 'y_te', ma: 'tuc_nguc', trieu_chung: 'tức ngực' };
const me = (o: Partial<EmergencyMe> = {}): EmergencyMe => ({ phoneVerified: true, emergencyLocked: false, accountLocked: false, openRequestId: null, usedToday: 0, maxPerDay: 3, ...o });
check('không cho phép -> ẩn', senderState({ ...gui, cho_phep: false }, true, me()) === 'hidden');
check('đưa thử -> ẩn', senderState({ ...gui, cho_phep: false, ly_do: 'dua_thu' }, true, me()) === 'hidden');
check('chưa đăng nhập', senderState(gui, false, null) === 'login');
check('chưa xác minh SĐT', senderState(gui, true, me({ phoneVerified: false })) === 'verify');
check('khóa cấp cứu', senderState(gui, true, me({ emergencyLocked: true })) === 'locked');
check('khóa tài khoản trước', senderState(gui, true, me({ accountLocked: true, emergencyLocked: true })) === 'account_locked');
check('hết lượt 3/3', senderState(gui, true, me({ usedToday: 3 })) === 'over_limit');
check('còn lượt 2/3', senderState(gui, true, me({ usedToday: 2 })) === 'ready');
check('đang mở 1 yêu cầu', senderState(gui, true, me({ openRequestId: 7 })) === 'open');
check('sẵn sàng', senderState(gui, true, me()) === 'ready');

// 3. GPS bắt buộc, vuốt bắt buộc, body
const base = { gui, text: 'tôi tức ngực quá', phone: '0900000000', lang: 'vi', share: false, device: 'd-1', done: ['Gọi 115'], swiped: true };
check('thiếu GPS -> không gửi', buildSendBody({ ...base, pos: null }) === null);
check('GPS 0,0 -> không gửi', buildSendBody({ ...base, pos: { lat: 0, lon: 0 } }) === null);
check('GPS ngoài biên -> không gửi', buildSendBody({ ...base, pos: { lat: 91, lon: 10 } }) === null);
check('chưa vuốt -> không gửi', buildSendBody({ ...base, pos: { lat: 16.05, lon: 108.2 }, swiped: false }) === null);
check('thiếu SĐT -> không gửi', buildSendBody({ ...base, pos: { lat: 16.05, lon: 108.2 }, phone: ' ' }) === null);
const ok = buildSendBody({ ...base, pos: { lat: 16.05, lon: 108.2, accuracy: 12 } });
check('body đủ trường hợp đồng', !!ok && ok.xacNhanVuot === true && ok.loai === 'y_te' && ok.ma === 'tuc_nguc' && ok.shareProfile === false && ok.thietBi === 'd-1' && ok.buocDaLam[0] === 'Gọi 115' && ok.ngonNgu === 'vi' && ok.lat === 16.05);
check('triệu chứng cắt 300', buildSendBody({ ...base, text: 'x'.repeat(500), pos: { lat: 1, lon: 1 } })!.trieuChung.length === 300);
check('parseLatLon', parseLatLon('16.0544, 108.2022')?.lon === 108.2022 && parseLatLon('16,05 108,2')?.lat === 16.05 && parseLatLon('abc') === null && parseLatLon('200, 10') === null);
check('validPos', validPos({ lat: 10, lon: 10 }) && !validPos({ lat: NaN, lon: 1 }) && !validPos(null));
const mem = new Map<string, string>();
const store = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => { mem.set(k, v); } };
const d1 = deviceId(store, () => 'abc'); const d2 = deviceId(store, () => 'zzz');
check('thiết bị ổn định', d1 === 'd-abc' && d2 === d1);

// 4. Vuốt giữ 1 s
check('thả sớm 0,5 s chưa xong', !holdDone(1, 500));
check('kéo chưa tới cuối dù giữ 2 s', !holdDone(0.4, 2000));
check('kéo tới cuối nhưng mới 0,9 s', !holdDone(1, 900));
check('kéo tới cuối + giữ 1 s xong', holdDone(0.95, 1000));
check('tiến độ trong 0..1', holdProgress(-1, -5) === 0 && holdProgress(5, 99999) === 1);
check('tiến độ lấy giá trị nhỏ hơn', Math.abs(holdProgress(0.45, 1000) - 0.5) < 1e-9);
check('bàn phím giữ 1 s', keyHoldDone(1000) && !keyHoldDone(999));

// 5. Trạng thái từng nơi
const T = (status: any, o: any = {}) => ({ requestId: 1, loai: 'y_te' as const, tenCoSo: 'Phòng khám X', khoangCachM: 1200, status, ...o });
check('ACCEPTED có km', targetView(T('ACCEPTED')).text.includes('đang đến') && targetView(T('ACCEPTED')).vars.km === '1,2 km' && targetView(T('ACCEPTED')).tone === 'ok');
check('PENDING đếm ngược', targetView(T('PENDING')).counting && targetView(T('PENDING')).tone === 'wait');
check('EXPIRED chuyển sang Y', targetView(T('EXPIRED'), 'Y').text.includes('đã chuyển sang') && targetView(T('EXPIRED'), 'Y').vars.next === 'Y');
check('DECLINED không next', !targetView(T('DECLINED')).text.includes('{next}'));
check('NO_TAKER gọi số', targetView(T('NO_TAKER')).text.includes('{so}') && targetView(T('NO_TAKER', { loai: 'cuu_ho' })).vars.so === '112');
const now = Date.parse('2026-12-17T10:01:00Z');
check('đồng hồ 60 s', secondsLeft({ createdAt: '2026-12-17T10:00:30Z', timeline: [] }, now) === 30);
check('đồng hồ hết', secondsLeft({ createdAt: '2026-12-17T09:00:00Z', timeline: [] }, now) === 0);
check('đồng hồ tính lại sau chuyển cơ sở', secondsLeft({ createdAt: '2026-12-17T10:00:00Z', timeline: [{ at: '2026-12-17T10:00:50Z', text: 'x' }] }, now) === 50);
const view = (statuses: any[], status: any = 'PENDING'): RequestView => ({ id: 1, status, createdAt: '', targets: statuses.map((s, i) => T(s, { requestId: i })), timeline: [] });
check('hết cơ sở -> nhắc gọi', needCallNow(view(['DECLINED', 'EXPIRED'], 'NO_TAKER')) && needCallNow(view(['NO_TAKER'])));
check('còn chờ -> chưa nhắc', !needCallNow(view(['DECLINED', 'PENDING'])));
check('hủy được khi còn mở', canCancel(view(['PENDING'])) && !canCancel(view(['CANCELLED'], 'CANCELLED')));
check('ca_hai: 2 trạng thái độc lập', view(['ACCEPTED', 'PENDING']).targets.map(x => targetView(x).tone).join() === 'ok,wait');

// 6. Giọng đọc
check('locale 5 ngôn ngữ', ['vi-VN', 'en-US', 'ko-KR', 'zh-CN', 'ja-JP'].join() === ['vi', 'en', 'ko', 'zh', 'ja'].map(speechLocale).join());
check('chọn giọng đúng ngôn ngữ', pickVoice([{ lang: 'en-US' }, { lang: 'ko-KR' }, { lang: 'ko_KR' }], 'ko')?.lang === 'ko-KR' && pickVoice([{ lang: 'zh-TW' }], 'zh')?.lang === 'zh-TW' && pickVoice([{ lang: 'en-US' }], 'ja') === undefined);

// 7. Mock server: luồng gửi -> poll -> hủy theo đúng hợp đồng (không chạm backend thật)
let posted: any = null; let polls = 0; let cancelled = false;
const server = createServer((req, res) => {
  const send = (o: unknown, code = 200) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
  let raw = ''; req.on('data', c => { raw += c; });
  req.on('end', () => {
    if (req.method === 'POST' && req.url === '/emergency/requests') {
      posted = JSON.parse(raw);
      if (posted.xacNhanVuot !== true || typeof posted.lat !== 'number') return send({ ok: false, code: 'bad' }, 400);
      return send({ ok: true, id: 9, targets: [{ requestId: 9, loai: 'y_te', tenCoSo: '[THỬ] PK A', khoangCachM: 800, status: 'PENDING' }] });
    }
    if (req.method === 'GET' && req.url === '/emergency/requests/9') {
      polls++;
      const st = cancelled ? 'CANCELLED' : polls < 2 ? 'PENDING' : polls < 3 ? 'EXPIRED' : 'ACCEPTED';
      return send({ id: 9, status: cancelled ? 'CANCELLED' : 'PENDING', createdAt: new Date().toISOString(), timeline: [], targets: [{ requestId: 9, loai: 'y_te', tenCoSo: '[THỬ] PK A', khoangCachM: 800, status: st }] });
    }
    if (req.method === 'POST' && req.url === '/emergency/requests/9/cancel') { cancelled = true; return send({ ok: true }); }
    send({ ok: false }, 404);
  });
});
await new Promise<void>(r => server.listen(0, r));
const port = (server.address() as { port: number }).port;
const url = (p: string) => `http://127.0.0.1:${port}${p}`;
const body = buildSendBody({ ...base, pos: { lat: 16.05, lon: 108.2 } })!;
const sent = await (await fetch(url('/emergency/requests'), { method: 'POST', body: JSON.stringify(body) })).json();
check('mock: gửi được', sent.ok && sent.id === 9 && posted.thietBi === 'd-1');
const seen: string[] = [];
for (let i = 0; i < 3; i++) { const v = await (await fetch(url('/emergency/requests/9'))).json(); seen.push(targetView(v.targets[0]).tone); }
check('mock: pending -> hết hạn -> nhận', seen.join() === 'wait,bad,ok');
await fetch(url('/emergency/requests/9/cancel'), { method: 'POST', body: '{}' });
const after = await (await fetch(url('/emergency/requests/9'))).json();
check('mock: hủy xong thì đóng', !canCancel(after) === true && after.status === 'CANCELLED');
const bad = await fetch(url('/emergency/requests'), { method: 'POST', body: JSON.stringify({ ...body, xacNhanVuot: false }) });
check('mock: không vuốt thì bị từ chối', bad.status === 400);
server.close();

console.log(failed ? `${failed}/${total} SAI` : `${total}/${total} đạt`);
process.exit(failed ? 1 : 0);
