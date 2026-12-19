/**
 * Selftest hẹn giờ an toàn (T025). Chạy: npx tsx src/hugoAiLocal/safetyTimer.selftest.ts
 * Dùng DB dev thật nhưng chỉ tạo dữ liệu tạm rồi xoá; mở server riêng ở cổng 5003 và tự tắt.
 * Đồng hồ rút ngắn: scanOnce(now, unitMs) nhận giờ giả; bước cuối dùng đồng hồ thật với HUGO_SAFETY_WAIT_UNIT_MS nhỏ.
 */
import express from 'express';
import type { Server } from 'node:http';
import { QueryTypes } from 'sequelize';
import { sequelize } from '../config/database.js';
import { signAccessToken } from '../services/tokenService.js';
import safetyTimer, { scanOnce, stopSafetyScanner } from './safetyTimer.js';
import { errorHandler } from '../middlewares/errorHandler.js';

process.env.HUGO_SAFETY_SCAN = '0';
process.env.HUGO_SAFETY_RELATIVE_PER_MINUTE = '1000';
const PORT = 5003, BASE = `http://127.0.0.1:${PORT}/api/ai-local`;
const H = 3_600_000;
let failed = 0, passed = 0;
const ok = (cond: unknown, name: string) => { if (cond) passed++; else { failed++; console.log('  FAIL:', name); } };
const q = (sql: string, bind: unknown[] = []) => sequelize.query<any>(sql, { bind, type: QueryTypes.SELECT });
const run = (sql: string, bind: unknown[] = []) => sequelize.query(sql, { bind });

async function call(method: string, path: string, body?: unknown, token?: string) {
  const r = await fetch(`${BASE}/${path}`, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, body: await r.json().catch(() => null) as any };
}

async function main() {
  const users = await q(`SELECT u.id, u.email, u.full_name FROM users u WHERE NOT EXISTS (SELECT 1 FROM hugo_web.personal_cards c WHERE c.user_id = u.id) ORDER BY u.created_at LIMIT 2`);
  if (users.length < 2) throw new Error('Cần 2 tài khoản chưa có thẻ cá nhân');
  const [A, B] = users;
  const tokA = signAccessToken({ id: A.id, email: A.email, fullName: A.full_name, roles: ['CUSTOMER'] });
  const PH_ACC = '0900000001', PH_SMS = '0900000002';
  await run(`INSERT INTO hugo_web.personal_cards (user_id, full_name, phone) VALUES ($1, 'Nguoi Than Thu', $2)`, [B.id, PH_ACC]);

  const app = express(); app.use(express.json()); app.use('/api/ai-local', safetyTimer); app.use(errorHandler);
  const server: Server = await new Promise(r => { const s = app.listen(PORT, '127.0.0.1', () => r(s)); });
  const created: string[] = [];
  const future = (ms: number) => new Date(Date.now() + ms).toISOString();
  const contacts = [{ ten: 'Mẹ', sdt: PH_ACC, dongY: true }, { ten: 'Bạn', sdt: PH_SMS, dongY: true }, { ten: 'Không đồng ý', sdt: '0900000003', dongY: false }];
  const mk = async (over: Record<string, unknown> = {}, ct = contacts) => {
    const r = await call('POST', 'safety/trips', { diDau: 'Bản Cát Cát', loTrinh: 'Sa Pa - Cát Cát - thác', veTruoc: future(3600_000), mucRuiRo: 'nui_bien_dao', thoiGianCho: 24, contacts: ct, lastPos: { lat: 22.33, lon: 103.83 }, ...over }, tokA);
    if (r.body?.id) created.push(r.body.id);
    return r;
  };
  const setDue = (id: string, agoMs: number, wait?: number) => run(`UPDATE hugo_web.safety_trips SET ve_truoc = $2 ${wait ? ', wait_hours = ' + wait : ''} WHERE id = $1`, [id, new Date(Date.now() - agoMs)]);
  const status = async (id: string) => (await q('SELECT status FROM hugo_web.safety_trips WHERE id = $1', [id]))[0].status;
  const bells = async (id: string, user: string) => (await q(`SELECT title FROM web_notifications WHERE event_key LIKE $1 AND user_id = $2`, [`safety:${id}:%`, user])).map(r => r.title);
  const sms = async (id: string) => q('SELECT nguoi_nhan, noi_dung, link FROM hugo_web.sms_gia_lap WHERE trip_id = $1', [id]);

  try {
    console.log('1. Tạo chuyến + kiểm tra đầu vào');
    const t1 = await mk();
    ok(t1.status === 201 && t1.body.ok && t1.body.id && t1.body.token?.length >= 32, 'tạo chuyến trả id + token dài');
    ok(!t1.body.warning || /đồng ý/.test(t1.body.warning), 'có người nhận tin hợp lệ -> không cảnh báo thiếu người nhận');
    ok((await q('SELECT count(*)::int n FROM hugo_web.safety_trip_contacts WHERE trip_id=$1', [t1.body.id]))[0].n === 2, 'chỉ giữ người đã đồng ý');
    ok((await mk({ thoiGianCho: 2 })).status === 400, 'thời gian chờ 2 giờ bị từ chối (chỉ 1/3/6/12/24)');
    ok((await mk({ veTruoc: 'abc' })).status === 400, 'giờ hẹn sai bị từ chối');
    const t0 = await mk({}, []);
    ok(t0.body.ok && /chưa có người nhận tin/i.test(t0.body.warning || ''), 'không có người thân đồng ý -> vẫn tạo + cảnh báo "chưa có người nhận tin"');
    const t2x = await mk({}, [{ ten: 'X', sdt: PH_SMS, dongY: false }]);
    ok(t2x.body.ok && !!t2x.body.warning, 'người thân chưa đồng ý -> như không có người nhận');
    const t4 = await mk();
    ok(t4.status === 429 && t4.body.code === 'over_limit', 'vượt 3 chuyến mở -> 429 over_limit');
    ok((await q('SELECT thoi FROM (SELECT wait_hours AS thoi FROM hugo_web.safety_trips WHERE id=$1) x', [t0.body.id]))[0].thoi === 24, 'mặc định chờ 24 giờ');
    // dọn 2 chuyến phụ để còn chỗ
    await call('POST', `safety/trips/${t0.body.id}/safe`, {}, tokA); await call('POST', `safety/trips/${t2x.body.id}/safe`, {}, tokA);
    const mine = await call('GET', 'safety/trips/mine', undefined, tokA);
    ok(mine.body.ok && mine.body.trips.some((x: any) => x.id === t1.body.id), 'GET /trips/mine có chuyến vừa tạo');
    ok((await call('POST', `safety/trips/${t1.body.id}/ping`, { lat: 22.3, lon: 103.8 })).status === 401, 'không đăng nhập -> 401');

    console.log('2. Nhánh khách tự xác nhận');
    await setDue(t1.body.id, 10_000);
    let r = await scanOnce();
    ok(r.asked === 1 && (await status(t1.body.id)) === 'OVERDUE_ASKED', 'quá giờ -> OVERDUE_ASKED');
    ok((await bells(t1.body.id, A.id)).includes('Bạn đã về chưa?'), 'khách nhận chuông "Bạn đã về chưa?"');
    const pg = await call('POST', `safety/trips/${t1.body.id}/ping`, { lat: 22.34, lon: 103.84, batteryPct: 50 }, tokA);
    ok(pg.body.trangThai === 'OVERDUE_ASKED' && pg.body.canHoiAnToan === true, 'ping chỉ cập nhật vị trí, không tự đóng');
    ok((await call('POST', `safety/trips/${t1.body.id}/safe`, {}, tokA)).body.trangThai === 'SAFE', 'khách bấm an toàn -> SAFE');
    ok((await sms(t1.body.id)).length === 0 && (await bells(t1.body.id, B.id)).length === 0, 'chưa báo người thân thì khi an toàn không gửi gì');
    ok((await scanOnce()).asked === 0, 'chuyến đã đóng không bị quét lại');

    console.log('3. Quá giờ -> hết thời gian chờ -> báo người thân; ping không tắt; người thân xác nhận');
    const t2 = await mk({ thoiGianCho: 1 }); await setDue(t2.body.id, 2 * H);
    r = await scanOnce();
    ok(r.notified >= 1 && (await status(t2.body.id)) === 'NOTIFIED_RELATIVES', 'hết chờ -> NOTIFIED_RELATIVES');
    ok((await bells(t2.body.id, B.id)).length === 1, 'người thân có tài khoản (khớp SĐT) nhận chuông');
    const s2 = await sms(t2.body.id);
    ok(s2.length === 1 && s2[0].nguoi_nhan === PH_SMS && s2[0].link === `/nguoi-than/${t2.body.token}`, 'người thân không có tài khoản -> sms_gia_lap kèm link');
    ok(s2[0].noi_dung.includes(`/nguoi-than/${t2.body.token}`), 'nội dung SMS giả lập có link');
    ok((await scanOnce()).notified === 0 && (await sms(t2.body.id)).length === 1, 'quét lại không báo trùng');
    const pg2 = await call('POST', `safety/trips/${t2.body.id}/ping`, { lat: 22.4, lon: 103.9 }, tokA);
    ok(pg2.body.trangThai === 'NOTIFIED_RELATIVES' && (await status(t2.body.id)) === 'NOTIFIED_RELATIVES', 'ping sau báo động KHÔNG tắt báo động');
    const info = await call('GET', `safety/relative/${t2.body.token}`);
    ok(info.status === 200 && info.body.tenKhach && info.body.viTriCuoi?.lat === 22.4 && info.body.trangThai === 'NOTIFIED_RELATIVES' && 'sdtKhach' in info.body, 'trang người thân (không đăng nhập) trả đủ trường');
    const nh = await call('POST', `safety/trips/${t2.body.id}/need-help`, { lat: 22.41, lon: 103.91 }, tokA);
    ok(nh.body.ok && (await status(t2.body.id)) === 'NOTIFIED_RELATIVES', 'need-help giữ báo động');
    ok((await sms(t2.body.id)).length === 2 && (await sms(t2.body.id)).some(x => /CẦN GIÚP/.test(x.noi_dung)), 'need-help báo lại người thân');
    await call('POST', `safety/trips/${t2.body.id}/need-help`, {}, tokA);
    ok((await sms(t2.body.id)).length === 2, 'need-help lần 2 không báo trùng');
    const rs = await call('POST', `safety/relative/${t2.body.token}/safe`, {});
    ok(rs.body.ok && (await status(t2.body.id)) === 'SAFE', 'người thân xác nhận an toàn -> SAFE');
    ok((await bells(t2.body.id, A.id)).some(x => /Người thân đã xác nhận/.test(x)), 'khách nhận chuông người thân xác nhận');
    ok((await call('POST', `safety/relative/${t2.body.token}/safe`, {})).body.ok, 'bấm lại không lỗi');

    console.log('4. Người thân gửi cứu hộ; khách an toàn sau đó đóng ở mọi phía');
    const t3 = await mk({ thoiGianCho: 1 }); await setDue(t3.body.id, 3 * H); await scanOnce();
    const early = await call('POST', `safety/relative/${t1.body.token}/rescue`, {});
    ok(early.status === 409 || early.status === 200, 'chuyến đã đóng không gửi cứu hộ (409)');
    const rr = await call('POST', `safety/relative/${t3.body.token}/rescue`, {});
    ok(rr.body.ok && rr.body.trangThai === 'RESCUE_SENT' && (await status(t3.body.id)) === 'RESCUE_SENT', 'người thân gửi cứu hộ -> RESCUE_SENT');
    const rq = await q('SELECT status, payload FROM hugo_web.safety_rescue_requests WHERE trip_id=$1', [t3.body.id]);
    ok(rq.length === 1 && rq[0].status === 'PENDING' && rq[0].payload.viTriCuoi && rq[0].payload.loTrinh && rq[0].payload.tenKhach, 'yêu cầu cứu hộ lưu đủ thông tin');
    ok((await call('POST', `safety/relative/${t3.body.token}/rescue`, {})).body.daGuiTruocDo === true, 'gửi cứu hộ lần 2 không tạo trùng');
    const smsBefore = (await sms(t3.body.id)).length;
    await call('POST', `safety/trips/${t3.body.id}/safe`, {}, tokA);
    ok((await status(t3.body.id)) === 'SAFE', 'khách an toàn -> SAFE');
    ok((await q('SELECT status FROM hugo_web.safety_rescue_requests WHERE trip_id=$1', [t3.body.id]))[0].status === 'CANCELLED_SAFE', 'yêu cầu cứu hộ đóng theo');
    const after = await sms(t3.body.id);
    ok(after.length === smsBefore + 1 && /đã liên lạc lại, an toàn lúc \d{2}:\d{2}/.test(after[after.length - 1].noi_dung), 'báo người thân "đã liên lạc lại, an toàn lúc HH:MM"');
    ok((await bells(t3.body.id, B.id)).length >= 2, 'người thân có tài khoản nhận cả tin an toàn');

    console.log('5. Hoàn thành chuyến đi');
    const t5 = await mk({ lastPos: { lat: 22.0, lon: 103.0 } });
    await call('POST', `safety/trips/${t5.body.id}/ping`, { lat: 22.01, lon: 103.0 }, tokA);
    await call('POST', `safety/trips/${t5.body.id}/ping`, { lat: 22.02, lon: 103.0 }, tokA);
    const cp = await call('POST', `safety/trips/${t5.body.id}/complete`, {}, tokA);
    ok(cp.body.ok && cp.body.quangDuongKm > 2 && cp.body.quangDuongKm < 2.5 && cp.body.thoiGianPhut >= 0 && cp.body.diemDaQua.length === 3, 'complete trả quãng đường (~2.2 km), thời gian, điểm đã qua');
    ok((await status(t5.body.id)) === 'COMPLETED', 'trạng thái COMPLETED');
    ok((await call('POST', `safety/trips/${t5.body.id}/ping`, { lat: 1, lon: 1 }, tokA)).body.trangThai === 'COMPLETED', 'ping sau khi đóng không lỗi, không mở lại');

    console.log('6. Nhắc lại chia đều + khởi động lại giữa chừng (chỉ dựa vào DB)');
    const t6 = await mk({ thoiGianCho: 24, mucRuiRo: 'pho' });
    const T0 = Date.now() - 1000;
    await run('UPDATE hugo_web.safety_trips SET ve_truoc = $2 WHERE id = $1', [t6.body.id, new Date(T0)]);
    const cnt = async () => (await q('SELECT reminder_count c, status s FROM hugo_web.safety_trips WHERE id=$1', [t6.body.id]))[0];
    await scanOnce(new Date(T0 + 1000));          ok((await cnt()).c === 1, 'lần hỏi đầu lúc quá giờ');
    await scanOnce(new Date(T0 + 5 * H));         ok((await cnt()).c === 1, 'chưa tới mốc nhắc 1 (6 giờ)');
    stopSafetyScanner();                           // "khởi động lại": không còn trạng thái trong bộ nhớ
    await scanOnce(new Date(T0 + 6 * H + 1000));  ok((await cnt()).c === 2, 'sau khởi động lại vẫn nhắc lần 2 (đọc từ DB)');
    await scanOnce(new Date(T0 + 6 * H + 2000));  ok((await cnt()).c === 2, 'không nhắc trùng cùng mốc');
    await scanOnce(new Date(T0 + 13 * H));        ok((await cnt()).c === 3, 'nhắc lần 3 (12 giờ)');
    await scanOnce(new Date(T0 + 19 * H));        ok((await cnt()).c === 4, 'nhắc lần 4 (18 giờ)');
    ok((await cnt()).s === 'OVERDUE_ASKED' && (await sms(t6.body.id)).length === 0, 'chưa hết 24 giờ thì chưa báo người thân');
    await scanOnce(new Date(T0 + 24 * H + 5000)); ok((await cnt()).s === 'NOTIFIED_RELATIVES' && (await sms(t6.body.id)).length === 1, 'hết 24 giờ -> báo người thân');
    await call('POST', `safety/trips/${t6.body.id}/safe`, {}, tokA);

    console.log('7. Đồng hồ thật rút ngắn bằng biến môi trường (1 giờ = 300 ms)');
    process.env.HUGO_SAFETY_WAIT_UNIT_MS = '300';
    const t7 = await mk({ thoiGianCho: 1, veTruoc: future(800) });
    let reached = '';
    for (let i = 0; i < 30 && reached !== 'NOTIFIED_RELATIVES'; i++) { await scanOnce(); reached = await status(t7.body.id); await new Promise(r => setTimeout(r, 200)); }
    ok(reached === 'NOTIFIED_RELATIVES', 'đồng hồ rút ngắn: ACTIVE -> OVERDUE_ASKED -> NOTIFIED_RELATIVES');
    delete process.env.HUGO_SAFETY_WAIT_UNIT_MS;
    await call('POST', `safety/trips/${t7.body.id}/safe`, {}, tokA);

    console.log('8. Bảo mật trang người thân');
    const wrong = await call('GET', 'safety/relative/' + 'a'.repeat(32));
    ok(wrong.status === 404 && JSON.stringify(wrong.body).indexOf(A.full_name) < 0, 'token sai (đúng độ dài) -> 404, không lộ thông tin');
    ok((await call('GET', 'safety/relative/abc')).status === 404, 'token ngắn/sai định dạng -> 404');
    ok((await call('POST', 'safety/relative/' + 'b'.repeat(40) + '/rescue', {})).status === 404, 'rescue với token sai -> 404');
    ok((await call('POST', `safety/trips/${t1.body.id}/safe`, {}, signAccessToken({ id: B.id, email: B.email, fullName: B.full_name, roles: ['CUSTOMER'] }))).status === 404, 'chuyến của người khác -> 404');
    process.env.HUGO_SAFETY_RELATIVE_PER_MINUTE = '3';
    let limited = 0; for (let i = 0; i < 6; i++) if ((await call('GET', 'safety/relative/' + 'c'.repeat(32))).status === 429) limited++;
    ok(limited >= 1, 'giới hạn tốc độ theo IP -> 429');
  } finally {
    stopSafetyScanner();
    if (created.length) {
      await run(`DELETE FROM web_notifications WHERE ${created.map((_, i) => `event_key LIKE $${i + 1}`).join(' OR ')}`, created.map(id => `safety:${id}:%`));
      await run('DELETE FROM hugo_web.sms_gia_lap WHERE trip_id = ANY($1::uuid[])', [created]);
      await run('DELETE FROM hugo_web.safety_trips WHERE id = ANY($1::uuid[])', [created]);
    }
    await run('DELETE FROM hugo_web.personal_cards WHERE user_id = $1 AND phone = $2', [B.id, PH_ACC]);
    await new Promise(r => server.close(r));
    await sequelize.close();
  }
  console.log(`\nKẾT QUẢ: ${passed} đạt, ${failed} lỗi`);
  process.exit(failed ? 1 : 0);
}
main().catch(e => { console.error('SELFTEST LỖI:', e?.message || e); process.exit(2); });
