/**
 * Selftest T025 backend: chạy `npx tsx scripts/hugo-emergency-selftest.ts` (cần migration + seed cơ sở thử).
 * Tự dựng server Express trên cổng ngẫu nhiên (không đụng 5000/5001), tạo người dùng tạm, dọn sạch khi xong.
 */
process.env.HUGO_EMERGENCY_SWEEP = '0';
process.env.HUGO_EMERGENCY_WAIT_MS = '300';
process.env.HUGO_EMERGENCY_ROUTING = '0';
process.env.HUGO_EMERGENCY_SEND_RATE = '60';
process.env.HUGO_EMERGENCY_SEND_RATE_IP = '1000';
process.env.HUGO_DEMO_POIS = '1';
await import('dotenv/config');
import express from 'express';
import { randomUUID } from 'node:crypto';
import { QueryTypes } from 'sequelize';

const { sequelize } = await import('../src/config/database.js');
const { signAccessToken } = await import('../src/services/tokenService.js');
const mod = await import('../src/hugoAiLocal/emergencyRequests.js');
const router = mod.default;

let failed = 0, passed = 0;
const assert = (c: any, m: string) => { if (!c) { failed++; console.log('FAIL', m); process.exitCode = 1; } else { passed++; console.log('ok  ', m); } };
const q = (sql: string, bind: unknown[] = []) => sequelize.query(sql, { bind, type: QueryTypes.SELECT }) as Promise<any[]>;
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

// Ghi lại mọi dòng console để chắc chắn không lộ SĐT / GPS.
const captured: string[] = [];
for (const k of ['log', 'warn', 'error', 'info'] as const) {
  const orig = console[k].bind(console);
  (console as any)[k] = (...a: any[]) => { if (!String(a[0]).startsWith('ok  ') && !String(a[0]).startsWith('FAIL')) captured.push(a.map(x => (typeof x === 'string' ? x : JSON.stringify(x))).join(' ')); orig(...a); };
}

const app = express();
app.use(express.json());
app.use('/api/ai-local', router);
const srv = app.listen(0);
const base = `http://127.0.0.1:${(srv.address() as any).port}/api/ai-local`;
const api = async (token: string | null, method: string, path: string, body?: any) => {
  const r = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { s: r.status, j: await r.json().catch(() => null) as any };
};

const tag = randomUUID().slice(0, 8);
const created: string[] = [];
let phoneSeq = Math.floor(Math.random() * 40000) * 2;
const nextPhone = () => `09001${String(10000 + (phoneSeq += 2) % 90000).padStart(5, '0')}`;
const phones: string[] = [];

async function mkUser(label: string, verified = true) {
  const id = randomUUID(), email = `selftest-${tag}-${label}@hugo.test`;
  await sequelize.query(`INSERT INTO users (id, full_name, email, password_hash, role) VALUES ($1,$2,$3,'x','user')`, { bind: [id, `Khách thử ${label}`, email] });
  await sequelize.query(`INSERT INTO user_roles (user_id, role) VALUES ($1,'CUSTOMER')`, { bind: [id] });
  created.push(id);
  const token = signAccessToken({ id, email, fullName: `Khách thử ${label}`, roles: ['CUSTOMER'] });
  const phone = nextPhone(); phones.push(phone);
  if (verified) {
    const st = await api(token, 'POST', '/emergency/verify-phone/start', { phone });
    assert(st.j?.devOtp === '123456' && /GIẢ LẬP/.test(st.j?.warning), `[${label}] OTP giả lập trả devOtp + cảnh báo`);
    const cf = await api(token, 'POST', '/emergency/verify-phone/confirm', { phone, otp: '123456' });
    assert(cf.j?.ok === true, `[${label}] xác minh SĐT`);
  }
  return { id, token, phone, email };
}
const partnerToken = async (email: string) => {
  const [u] = await q('SELECT id, full_name FROM users WHERE email = $1', [email]);
  return { id: u.id as string, token: signAccessToken({ id: u.id, email, fullName: u.full_name, roles: ['CUSTOMER', 'PARTNER'] }) };
};
const DN = { lat: 16.0600, lon: 108.2100 };      // gần BV Hoàn Mỹ, rồi BV Đà Nẵng
const CATCAT = { lat: 22.3325, lon: 103.8355 };  // Bản Cát Cát
const body = (u: { phone: string }, over: any = {}) => ({ loai: 'y_te', ma: 'tuc_nguc', trieuChung: 'tôi tức ngực quá', ...DN, accuracy: 20, phone: u.phone, ngonNgu: 'vi', shareProfile: true, xacNhanVuot: true, thietBi: `selftest-dev-${tag}-${u.phone}`, buocDaLam: ['Gọi 115'], ...over });
const nameHas = (v: any, s: string, i = 0) => String(v?.targets?.[i]?.tenCoSo || '').includes(s);

try {
  const yteHM = await partnerToken('thu-yte-02@hugo.test');    // Hoàn Mỹ
  const yteBV = await partnerToken('thu-yte-01@hugo.test');    // BV Đà Nẵng
  const yteSapa = await partnerToken('thu-yte-05@hugo.test');
  const cuuhoCC = await partnerToken('thu-cuuho-03@hugo.test');
  const cuuhoDN = await partnerToken('thu-cuuho-01@hugo.test');
  const admin = signAccessToken({ id: randomUUID(), email: 'admin-selftest@hugo.test', fullName: 'Admin thử', roles: ['SUPER_ADMIN'] });

  // --- xác thực và điều kiện gửi ---
  assert((await api(null, 'POST', '/emergency/requests', body({ phone: '0900000000' }))).s === 401, 'chưa đăng nhập không gửi được');
  const u0 = await mkUser('chua-xm', false);
  const r0 = await api(u0.token, 'POST', '/emergency/requests', body(u0));
  assert(r0.s === 403 && r0.j.code === 'PHONE_NOT_VERIFIED' && r0.j.ok === false, 'chưa xác minh SĐT bị chặn (PHONE_NOT_VERIFIED)');
  const badOtp = await api(u0.token, 'POST', '/emergency/verify-phone/start', { phone: u0.phone });
  const wrong = await api(u0.token, 'POST', '/emergency/verify-phone/confirm', { phone: u0.phone, otp: '000000' });
  assert(badOtp.j.ok && wrong.s === 400 && wrong.j.code === 'OTP_WRONG', 'OTP sai bị từ chối');
  assert((await api(u0.token, 'POST', '/emergency/verify-phone/start', { phone: '123' })).j.code === 'PHONE_INVALID', 'SĐT sai định dạng');

  const u1 = await mkUser('chinh');
  const noGps = await api(u1.token, 'POST', '/emergency/requests', body(u1, { lat: undefined, lon: undefined }));
  assert(noGps.s === 400 && noGps.j.code === 'GPS_REQUIRED', 'thiếu GPS bị chặn');
  assert((await api(u1.token, 'POST', '/emergency/requests', body(u1, { lat: 0, lon: 0 }))).j.code === 'GPS_REQUIRED', 'GPS (0,0) bị chặn');
  assert((await api(u1.token, 'POST', '/emergency/requests', body(u1, { lat: 48.85, lon: 2.35 }))).j.code === 'GPS_REQUIRED', 'GPS ngoài Việt Nam bị chặn');
  assert((await api(u1.token, 'POST', '/emergency/requests', body(u1, { xacNhanVuot: false }))).j.code === 'CONFIRM_REQUIRED', 'chưa vuốt xác nhận bị chặn');
  assert((await api(u1.token, 'POST', '/emergency/requests', body(u1, { phone: '0912345678' }))).j.code === 'PHONE_MISMATCH', 'SĐT khác số đã xác minh bị chặn');
  assert((await api(u1.token, 'POST', '/emergency/requests', body(u1, { loai: 'xxx' }))).s === 400, 'loại không hợp lệ');

  // --- gửi OK, đối tác thấy, quyền ---
  const long = 'đau '.repeat(200);
  const ok1 = await api(u1.token, 'POST', '/emergency/requests', body(u1, { trieuChung: long }));
  assert(ok1.s === 201 && ok1.j.ok && ok1.j.id && ok1.j.groupId && /xử phạt/.test(ok1.j.warning) && ok1.j.targets.length === 1, 'gửi OK: id, groupId, warning, 1 target');
  assert(ok1.j.targets[0].status === 'PENDING' && nameHas(ok1.j, 'Hoàn Mỹ'), 'chọn cơ sở y tế gần nhất (Hoàn Mỹ)');
  const g1 = ok1.j.id as string;
  const v1 = await api(u1.token, 'GET', `/emergency/requests/${g1}`);
  assert(v1.j.trieuChung.length === 300 && v1.j.timeline.length >= 2, 'triệu chứng cắt ≤300 ký tự; có timeline');
  assert((await api(u1.token, 'GET', '/emergency/requests/mine/open')).j.id === g1, 'mine/open trả yêu cầu đang mở');
  const me1 = await api(u1.token, 'GET', '/emergency/me');
  assert(me1.j.phoneVerified && me1.j.openRequestId === g1 && me1.j.usedToday === 1 && me1.j.maxPerDay === 3 && me1.j.trust.score >= 60, '/emergency/me khớp');
  const u2x = await mkUser('nguoi-la');
  assert((await api(u2x.token, 'GET', `/emergency/requests/${g1}`)).s === 404, 'người khác không xem được yêu cầu');
  assert((await api(u2x.token, 'POST', `/emergency/requests/${g1}/cancel`, {})).s === 404, 'người khác không hủy được');
  assert((await api(u1.token, 'POST', '/emergency/requests', body(u1))).j.code === 'OPEN_REQUEST_EXISTS', 'quá 1 yêu cầu mở bị chặn');

  const pl = await api(yteHM.token, 'GET', '/partner/emergency-requests');
  const item = pl.j.data.find((x: any) => x.groupId === g1);
  assert(item && item.status === 'PENDING' && item.coSo.ten.includes('Hoàn Mỹ') && Number.isFinite(item.coSo.lat) && item.nguoiGui.sdt === u1.phone, 'đối tác thấy đủ coSo + SĐT khách');
  assert(item.nguoiGui.trust.score >= 60 && typeof item.nguoiGui.trust.label === 'string' && item.nguoiGui.trust.soLanBaoGia === 0 && Array.isArray(item.bonCungNhom), 'trust + bonCungNhom');
  const other = await api(yteBV.token, 'GET', '/partner/emergency-requests');
  assert(!other.j.data.some((x: any) => x.groupId === g1), 'cơ sở khác KHÔNG thấy yêu cầu (quyền)');
  assert((await api(yteBV.token, 'POST', `/partner/emergency-requests/${item.id}/decision`, { action: 'accept' })).s === 404, 'cơ sở khác không nhận được');
  assert((await api(u1.token, 'POST', `/partner/emergency-requests/${item.id}/decision`, { action: 'accept' })).s === 404, 'khách không dùng được API đối tác');
  const bell = await q(`SELECT 1 FROM web_notifications WHERE user_id = $1 AND event_key LIKE $2`, [yteHM.id, `ai-booking:emg:${item.id}%`]);
  assert(bell.length === 1, 'đối tác nhận chuông thông báo');
  assert((await api(yteBV.token, 'GET', `/emergency/requests/${g1}/incident`)).s === 404, 'incident: cơ sở chưa nhận không xem được');
  const inc1 = await api(yteHM.token, 'GET', `/emergency/requests/${g1}/incident`);
  assert(inc1.s === 200 && inc1.j.trieuChung && inc1.j.viTri && inc1.j.buocDaLam[0] === 'Gọi 115', 'incident: cơ sở được gửi xem được');
  assert((await api(u1.token, 'GET', `/emergency/requests/${g1}/incident`)).s === 200 && (await api(admin, 'GET', `/emergency/requests/${g1}/incident`)).s === 200, 'incident: chủ + admin xem được');
  assert((await api(u1.token, 'POST', `/emergency/requests/${g1}/checkin`, { lat: 16.061, lon: 108.211 })).j.updated === 1, 'checkin cập nhật vị trí');

  // --- 60 s tự chuyển (rút ngắn 300 ms) -> hết ứng viên -> NO_TAKER ---
  await sleep(450);
  await mod.sweepOnce();
  let v = (await api(u1.token, 'GET', `/emergency/requests/${g1}`)).j;
  assert(v.status === 'PENDING' && nameHas(v, 'Đà Nẵng') && !nameHas(v, 'Hoàn Mỹ') && v.timeline.some((t: any) => /chuyển/.test(t.text)), 'quá hạn -> tự chuyển cơ sở kế (BV Đà Nẵng)');
  const hmList = (await api(yteHM.token, 'GET', '/partner/emergency-requests')).j.data.find((x: any) => x.groupId === g1);
  assert(hmList.status === 'EXPIRED' && hmList.nguoiGui.sdt === '', 'cơ sở hết hạn chỉ còn lịch sử, SĐT khách bị ẩn');
  assert((await api(yteHM.token, 'POST', `/partner/emergency-requests/${item.id}/decision`, { action: 'accept' })).s === 409, 'cơ sở đã hết hạn không nhận muộn được');
  await sleep(450); await mod.sweepOnce();
  v = (await api(u1.token, 'GET', `/emergency/requests/${g1}`)).j;
  assert(v.status === 'PENDING' && v.targets[0].khoangCachM > 5000, 'chuyển tiếp lần 2 (ứng viên thứ 3)');
  await sleep(450); await mod.sweepOnce();
  v = (await api(u1.token, 'GET', `/emergency/requests/${g1}`)).j;
  assert(v.status === 'NO_TAKER' && v.timeline.some((t: any) => /115/.test(t.text)), 'hết ứng viên -> NO_TAKER, nhắc 115/112');
  assert((await api(u1.token, 'GET', '/emergency/me')).j.openRequestId === null, 'NO_TAKER không còn là yêu cầu mở');

  // --- từ chối -> chuyển; nhận; ghi chú; xong ---
  const u3 = await mkUser('nhan');
  const s3 = await api(u3.token, 'POST', '/emergency/requests', body(u3));
  const it3 = (await api(yteHM.token, 'GET', '/partner/emergency-requests?status=PENDING')).j.data.find((x: any) => x.groupId === s3.j.id);
  assert(it3, 'lọc ?status=PENDING hoạt động');
  assert((await api(yteHM.token, 'POST', `/partner/emergency-requests/${it3.id}/decision`, { action: 'khac' })).s === 400, 'action sai bị từ chối');
  assert((await api(yteHM.token, 'POST', `/partner/emergency-requests/${it3.id}/decision`, { action: 'decline', ghiChu: 'hết giường' })).j.ok, 'cơ sở từ chối');
  v = (await api(u3.token, 'GET', `/emergency/requests/${s3.j.id}`)).j;
  assert(v.status === 'PENDING' && nameHas(v, 'Đà Nẵng'), 'từ chối -> chuyển cơ sở kế');
  const it3b = (await api(yteBV.token, 'GET', '/partner/emergency-requests')).j.data.find((x: any) => x.groupId === s3.j.id);
  assert((await api(yteBV.token, 'POST', `/partner/emergency-requests/${it3b.id}/decision`, { action: 'accept', etaPhut: 7, ghiChu: 'xe đang đi' })).j.ok, 'cơ sở kế tiếp nhận');
  v = (await api(u3.token, 'GET', `/emergency/requests/${s3.j.id}`)).j;
  assert(v.status === 'ACCEPTED' && v.targets[0].etaPhut === 7 && v.targets[0].acceptedAt && v.targets[0].soDienThoai, 'khách thấy "đã nhận, đang đến" kèm ETA + SĐT cơ sở');
  const custBell = await q(`SELECT 1 FROM web_notifications WHERE user_id = $1 AND event_key LIKE $2`, [u3.id, `ai-booking:emg:${it3b.id}:ACCEPTED%`]);
  assert(custBell.length === 1, 'khách nhận thông báo đã tiếp nhận');
  assert((await api(yteBV.token, 'POST', `/partner/emergency-requests/${it3b.id}/note`, { ghiChu: 'đã tới nơi' })).j.ok, 'ghi chú xử lý');
  assert((await api(yteBV.token, 'POST', `/partner/emergency-requests/${it3b.id}/note`, { ghiChu: 'x'.repeat(501) })).s === 400, 'ghi chú quá 500 bị từ chối');
  const st = (await api(yteBV.token, 'GET', '/partner/emergency-stats')).j.data;
  assert(st.tongYeuCau >= 1 && st.dangDen >= 1 && Number.isFinite(st.thoiGianTiepNhanTBGiay), 'thống kê: tổng + thời gian tiếp nhận TB');
  assert((await api(yteBV.token, 'POST', `/partner/emergency-requests/${it3b.id}/done`, {})).j.ok, 'đóng yêu cầu (done)');
  v = (await api(u3.token, 'GET', `/emergency/requests/${s3.j.id}`)).j;
  assert(v.status === 'DONE' && (await api(u3.token, 'GET', '/emergency/me')).j.openRequestId === null, 'DONE, hết yêu cầu mở');
  assert((await api(admin, 'GET', '/admin/emergency/incidents?status=DONE')).j.data.some((x: any) => x.groupId === s3.j.id), 'admin thấy incident DONE');

  // --- hủy + tối đa 3/ngày ---
  const u4 = await mkUser('gioi-han');
  for (let i = 1; i <= 3; i++) {
    const s = await api(u4.token, 'POST', '/emergency/requests', body(u4));
    assert(s.s === 201, `gửi lần ${i}/3 trong ngày`);
    const c = await api(u4.token, 'POST', `/emergency/requests/${s.j.id}/cancel`, {});
    assert(c.j.ok && c.j.status === 'CANCELLED', `hủy lần ${i} ("Tôi ổn rồi")`);
    if (i === 1) {
      const cl = (await api(yteHM.token, 'GET', '/partner/emergency-requests')).j.data.find((x: any) => x.groupId === s.j.id);
      assert(cl.status === 'CANCELLED' && cl.nguoiGui.sdt === '', 'cơ sở thấy CANCELLED và không còn SĐT khách');
    }
  }
  const s4 = await api(u4.token, 'POST', '/emergency/requests', body(u4));
  assert(s4.s === 429 && s4.j.code === 'over_limit' && /115/.test(s4.j.message), 'lần thứ 4 trong ngày -> over_limit (chỉ còn 115)');

  // --- báo giả -> khóa cấp cứu -> lần 2 khóa tài khoản ---
  const u5 = await mkUser('bao-gia');
  const s5 = await api(u5.token, 'POST', '/emergency/requests', body(u5));
  const it5 = (await api(yteHM.token, 'GET', '/partner/emergency-requests')).j.data.find((x: any) => x.groupId === s5.j.id);
  assert((await api(yteHM.token, 'POST', `/partner/emergency-requests/${it5.id}/decision`, { action: 'fake' })).j.ok, 'cơ sở báo giả');
  let me5 = (await api(u5.token, 'GET', '/emergency/me')).j;
  assert(me5.emergencyLocked === true && me5.accountLocked === false && me5.openRequestId === null, 'báo giả lần 1 -> khóa cấp cứu');
  assert((await api(u5.token, 'GET', `/emergency/requests/${s5.j.id}`)).j.status === 'FAKE', 'khách thấy trạng thái FAKE');
  const l1 = await api(u5.token, 'POST', '/emergency/requests', body(u5));
  assert(l1.s === 403 && l1.j.code === 'EMERGENCY_LOCKED' && /115/.test(l1.j.message), 'bị khóa cấp cứu không gửi được');
  assert((await api(u5.token, 'GET', '/emergency/me')).s === 200 && (await api(u5.token, 'POST', '/emergency/verify-phone/start', { phone: u5.phone })).s === 200, 'bị khóa vẫn xem /me (không chặn sơ cứu/115)');
  await sequelize.query('UPDATE hugo_web.emergency_users SET emergency_locked_at = NULL WHERE user_id = $1', { bind: [u5.id] }); // mô phỏng quản trị gỡ khóa
  const s5b = await api(u5.token, 'POST', '/emergency/requests', body(u5));
  const it5b = (await api(yteHM.token, 'GET', '/partner/emergency-requests')).j.data.find((x: any) => x.groupId === s5b.j.id);
  await api(yteHM.token, 'POST', `/partner/emergency-requests/${it5b.id}/decision`, { action: 'fake' });
  me5 = (await api(u5.token, 'GET', '/emergency/me')).j;
  assert(me5.accountLocked === true && me5.emergencyLocked === true && me5.trust.score < 45, 'báo giả lần 2 -> khóa tài khoản, điểm tin cậy thấp');
  assert((await api(u5.token, 'POST', '/emergency/requests', body(u5))).j.code === 'ACCOUNT_LOCKED', 'tài khoản bị khóa không gửi được (ACCOUNT_LOCKED)');
  const blocks = await q('SELECT kind, device, ip FROM hugo_web.emergency_blocks WHERE user_id = $1', [u5.id]);
  assert(blocks.length === 3 && blocks.every((b: any) => b.device === `selftest-dev-${tag}-${u5.phone}` && b.ip) && blocks.some((b: any) => b.kind === 'ACCOUNT'), 'lưu thiết bị + IP + lý do khi khóa');
  const u5new = await mkUser('doi-tk-cung-may');
  assert((await api(u5new.token, 'POST', '/emergency/requests', body(u5new, { thietBi: `selftest-dev-${tag}-${u5.phone}` }))).j.code === 'ACCOUNT_LOCKED', 'thiết bị đã bị khóa tài khoản không gửi được bằng tài khoản mới');

  // --- ca_hai (Sa Pa - Cát Cát) ---
  const u6 = await mkUser('ca-hai');
  const s6 = await api(u6.token, 'POST', '/emergency/requests', body(u6, { loai: 'ca_hai', ma: 'chay_mau', trieuChung: 'bạn tôi ngã chảy máu nhiều, không đi được', ...CATCAT, shareProfile: false }));
  assert(s6.s === 201 && s6.j.targets.length === 2 && s6.j.targets.some((t: any) => t.loai === 'y_te') && s6.j.targets.some((t: any) => t.loai === 'cuu_ho'), 'ca_hai tạo 2 yêu cầu cùng groupId');
  const sapa = (await api(yteSapa.token, 'GET', '/partner/emergency-requests')).j.data.find((x: any) => x.groupId === s6.j.id);
  const cc = (await api(cuuhoCC.token, 'GET', '/partner/emergency-requests')).j.data.find((x: any) => x.groupId === s6.j.id);
  assert(sapa && cc && sapa.bonCungNhom[0].loai === 'cuu_ho' && cc.bonCungNhom[0].loai === 'y_te', 'mỗi bên thấy bên kia (bonCungNhom)');
  assert(!(await api(cuuhoDN.token, 'GET', '/partner/emergency-requests')).j.data.some((x: any) => x.groupId === s6.j.id), 'đội cứu hộ ở xa không thấy');
  await api(cuuhoCC.token, 'POST', `/partner/emergency-requests/${cc.id}/decision`, { action: 'accept', etaPhut: 15 });
  v = (await api(u6.token, 'GET', `/emergency/requests/${s6.j.id}`)).j;
  assert(v.status === 'ACCEPTED' && v.targets.find((t: any) => t.loai === 'cuu_ho').status === 'ACCEPTED' && v.targets.find((t: any) => t.loai === 'y_te').status === 'PENDING', 'khách thấy 2 trạng thái (cứu hộ đã nhận, y tế còn chờ)');
  const sapa2 = (await api(yteSapa.token, 'GET', '/partner/emergency-requests')).j.data.find((x: any) => x.groupId === s6.j.id);
  assert(sapa2.bonCungNhom[0].status === 'ACCEPTED', 'cơ sở y tế thấy bên cứu hộ đã nhận');
  assert((await api(admin, 'GET', '/admin/emergency/incidents')).j.data.some((x: any) => x.groupId === s6.j.id && x.loai === 'ca_hai'), 'admin thấy incident ca_hai');

  // --- hẹn giờ an toàn: người thân gửi cứu hộ -> đội cứu hộ gần nhất ---
  const linked = await sequelize.transaction(t => mod.createRescueFromSafety({ userId: u2x.id, lat: CATCAT.lat, lon: CATCAT.lon, tenKhach: 'Khách thử', sdtKhach: '0900000000', diDau: 'Cát Cát', loTrinh: 'Núi', veTruoc: '17:00', pin: 12 }, t));
  assert(linked && linked.status === 'PENDING' && linked.partnerBusinessId, 'createRescueFromSafety: chọn đội cứu hộ gần vị trí cuối');
  assert((await api(cuuhoCC.token, 'GET', '/partner/emergency-requests')).j.data.some((x: any) => x.id === linked!.requestId), 'đội cứu hộ Cát Cát thấy yêu cầu từ hẹn giờ');
  assert(await sequelize.transaction(t => mod.createRescueFromSafety({ userId: u2x.id, lat: null, lon: null }, t)) === null, 'không có vị trí cuối -> null');

  // --- điểm ảo, tắt bằng HUGO_DEMO_POIS=0 ---
  const dp = await api(null, 'GET', '/demo-pois?bbox=108.1,15.8,108.5,16.2');
  assert(Array.isArray(dp.j) && dp.j.length >= 5 && dp.j.every((p: any) => p.is_demo === true && p.ten.startsWith('[THỬ]') && p.nhanTin === 'Dữ liệu thử'), 'demo-pois trả điểm [THỬ] trong bbox');
  assert((await api(null, 'GET', '/demo-pois?bbox=108.1,15.8,108.5,16.2&kind=quan_nuoc')).j.every((p: any) => p.loai === 'quan_nuoc'), 'lọc theo kind');
  process.env.HUGO_DEMO_POIS = '0';
  assert((await api(null, 'GET', '/demo-pois?bbox=108.1,15.8,108.5,16.2')).j.length === 0, 'HUGO_DEMO_POIS=0 -> không hiện điểm ảo');
  const u7 = await mkUser('tat-demo');
  const s7 = await api(u7.token, 'POST', '/emergency/requests', body(u7));
  assert(s7.s === 201 && s7.j.targets[0].status === 'NO_TAKER', 'HUGO_DEMO_POIS=0 -> cơ sở thử không nhận yêu cầu (NO_TAKER, nhắc 115)');
  process.env.HUGO_DEMO_POIS = '1';

  // --- hồ sơ cá nhân, admin, giới hạn tốc độ ---
  const pr = await api(u7.token, 'PUT', '/emergency/profile', { consentShare: { enabled: true, ageOrConditions: '45 tuổi, tiểu đường' }, contacts: [{ ten: 'Vợ', sdt: '0912345678', quanHe: 'vợ', dongY: true }] });
  const me7 = (await api(u7.token, 'GET', '/emergency/me')).j;
  assert(pr.j.ok && me7.consentShare.enabled && me7.consentShare.ageOrConditions.includes('tiểu đường') && me7.contacts[0].sdt === '0912345678', 'PUT /emergency/profile lưu consentShare + contacts');
  assert((await api(u7.token, 'PUT', '/emergency/profile', { contacts: [{ ten: 'A', sdt: '12', quanHe: '', dongY: true }] })).j.code === 'CONTACT_INVALID', 'SĐT người liên hệ sai bị từ chối');
  const s7b = await api(u7.token, 'POST', '/emergency/requests', body(u7, { shareProfile: true }));
  assert(s7b.s === 201, 'gửi sau khi đồng ý chia sẻ');
  if (s7b.s === 201) {
    const row = (await q('SELECT shared_info FROM hugo_web.emergency_requests WHERE group_id = $1', [s7b.j.id]))[0];
    assert(/tiểu đường/.test(row.shared_info), 'chỉ chia sẻ bệnh nền khi đã đồng ý');
  }
  assert((await api(u3.token, 'GET', '/admin/emergency/incidents')).s === 403, 'khách thường không vào được trang admin');
  const sms = await api(admin, 'GET', '/admin/emergency/sms-gia-lap'), timers = await api(admin, 'GET', '/admin/emergency/safety-timers');
  assert(Array.isArray(sms.j.data) && Array.isArray(timers.j.data), 'admin sms-gia-lap + safety-timers trả mảng');
  const u8 = await mkUser('toc-do');
  process.env.HUGO_EMERGENCY_SEND_RATE = '2';
  const rr = [];
  for (let i = 0; i < 3; i++) rr.push(await api(u8.token, 'POST', '/emergency/requests', body(u8, { lat: undefined })));
  assert(rr[2].s === 429 && rr[2].j.code === 'EMERGENCY_RATE_LIMIT' && rr[0].j.code === 'GPS_REQUIRED', 'giới hạn tốc độ riêng cho endpoint gửi');
  process.env.HUGO_EMERGENCY_SEND_RATE = '60';

  // --- không lộ SĐT / GPS trong log ---
  const joined = captured.join('\n');
  assert(!phones.some(p => joined.includes(p)) && !/16\.06|108\.21|22\.3325/.test(joined), 'log ứng dụng không chứa SĐT / GPS');
} catch (e: any) {
  failed++; console.log('FAIL ngoại lệ:', e?.message); process.exitCode = 1;
} finally {
  try {
    const ids = (await q('SELECT id FROM hugo_web.emergency_requests WHERE user_id = ANY($1::uuid[])', [created])).map(r => r.id);
    for (const id of ids) await sequelize.query('DELETE FROM web_notifications WHERE event_key LIKE $1', { bind: [`ai-booking:emg:${id}%`] });
    await sequelize.query('DELETE FROM web_notifications WHERE user_id = ANY($1::uuid[])', { bind: [created] });
    await sequelize.query(`DELETE FROM hugo_web.emergency_blocks WHERE user_id = ANY($1::uuid[]) OR device LIKE $2`, { bind: [created, `selftest-dev-${tag}%`] });
    await sequelize.query('DELETE FROM hugo_web.emergency_events WHERE request_id = ANY($1::uuid[])', { bind: [ids] });
    await sequelize.query('DELETE FROM users WHERE id = ANY($1::uuid[])', { bind: [created] });
  } catch (e: any) { console.log('Dọn dữ liệu lỗi:', e?.message); }
  srv.close();
  await sequelize.close();
  console.log(`\nKẾT QUẢ: ${passed} đạt, ${failed} lỗi`);
}
