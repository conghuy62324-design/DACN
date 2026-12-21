/**
 * Hẹn giờ an toàn khi đi chơi (T025, mục D/F/G/J/K/N, hợp đồng API mục 6-7).
 *
 * - Khách tự đặt hẹn giờ cho chuyến rủi ro; máy chủ quét nền (lưu DB, sống sót khi khởi động lại).
 * - Quá giờ hẹn: nhắc khách "Bạn đã về chưa?" vài lần chia đều trong thời gian chờ.
 * - Hết thời gian chờ mà khách im lặng: báo NGƯỜI THÂN (chuông nếu khớp SĐT tài khoản HuGo, không thì SMS giả lập).
 *   Người thân tự gọi hỏi; HuGo không có nhân viên gọi/đi tìm và KHÔNG tự gửi cứu hộ.
 * - Chỉ NGƯỜI THÂN (trang theo token) mới gửi được yêu cầu cứu hộ.
 * Không ghi SĐT / toạ độ vào log ứng dụng.
 *
 * SMS: bảng hugo_web.sms_gia_lap chỉ là GIẢ LẬP. Gửi SMS thật cần dịch vụ SMS trả phí (chưa gắn).
 * Web Push: repo chưa có hạ tầng nên hiện chỉ có chuông trong app (web_notifications).
 */
import { createRescueFromSafety, closeSafetyRescue } from './emergencyRequests.js';
import { randomBytes } from 'node:crypto';
import { NextFunction, Request, Response, Router } from 'express';
import { QueryTypes, Transaction } from 'sequelize';
import { sequelize } from '../config/database.js';
import { authenticate, AuthenticatedRequest } from '../middlewares/authMiddleware.js';
import { HttpError } from '../utils/httpError.js';
import { notify } from '../web/common.js';
import { normalizePhone } from './cards.js';

type Row = Record<string, any>;
const router = Router();

export const OPEN_STATES = ['ACTIVE', 'OVERDUE_ASKED', 'NOTIFIED_RELATIVES', 'RESCUE_SENT'] as const;
const ALERT_STATES = ['NOTIFIED_RELATIVES', 'RESCUE_SENT'];
const WAIT_CHOICES = [1, 3, 6, 12, 24];
const MAX_OPEN_TRIPS = 3;
const MAX_CONTACTS = 5;
const EXTRA_REMINDERS = 3; // ngoài lần hỏi đầu tiên lúc quá giờ hẹn
const SCAN_LOCK = 7_025_001;
const TOKEN_RE = /^[A-Za-z0-9_-]{32,64}$/;
const CUSTOMER_HREF = '/?hugo=an-toan';

/** Đơn vị "1 giờ chờ" tính bằng ms. Chỉ chỉnh bằng biến môi trường để TEST (mặc định 3 600 000). */
export const waitUnitMs = () => {
  const v = Number(process.env.HUGO_SAFETY_WAIT_UNIT_MS);
  return Number.isFinite(v) && v >= 50 ? v : 3_600_000;
};
const scanEveryMs = () => {
  const v = Number(process.env.HUGO_SAFETY_SCAN_MS);
  return Number.isFinite(v) && v >= 200 ? v : 30_000;
};

const bad = (message: string, code = 'SAFETY_INVALID', status = 400) => new HttpError(status, message, code);
const handle = (fn: (req: AuthenticatedRequest, res: Response) => Promise<void>) =>
  (req: AuthenticatedRequest, res: Response, next: NextFunction) => { fn(req, res).catch(next); };
const q = <T extends Row = Row>(text: string, bind: unknown[] = [], transaction?: Transaction) =>
  sequelize.query<T>(text, { bind, type: QueryTypes.SELECT, transaction });
const tx = <T>(fn: (t: Transaction) => Promise<T>) => sequelize.transaction(fn);

const hhmm = (d: Date) => new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', hour12: false }).format(d);

function km(aLat: number, aLon: number, bLat: number, bLon: number): number {
  const r = (x: number) => (x * Math.PI) / 180;
  const h = Math.sin(r(bLat - aLat) / 2) ** 2 + Math.cos(r(aLat)) * Math.cos(r(bLat)) * Math.sin(r(bLon - aLon) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

const num = (v: unknown, min: number, max: number) => (typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : null);
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\u0000/g, '').trim().slice(0, max) : '');

function point(body: any, required: boolean): { lat: number; lon: number } | null {
  const lat = num(body?.lat, -90, 90), lon = num(body?.lon, -180, 180);
  if (lat === null || lon === null) {
    if (required) throw bad('Vị trí chưa hợp lệ.', 'SAFETY_POSITION');
    return null;
  }
  return { lat, lon };
}

// ---------------------------------------------------------------- nhật ký, thông báo, SMS giả lập

const logEvent = (t: Transaction | undefined, tripId: string, kind: string, actor: 'system' | 'customer' | 'relative', text: string) =>
  sequelize.query('INSERT INTO hugo_web.safety_trip_events (trip_id, kind, actor, text) VALUES ($1, $2, $3, $4)',
    { bind: [tripId, kind, actor, text], type: QueryTypes.INSERT, transaction: t });

/** Chuông trong app cho khách (chủ chuyến). */
const bellCustomer = (t: Transaction, trip: Row, title: string, body: string, key: string) =>
  notify(trip.user_id, title, body, CUSTOMER_HREF, `safety:${trip.id}:${key}`, t, 'ACCOUNT');

async function accountByPhone(t: Transaction, phone: string, exceptUser: string): Promise<string | null> {
  const [card] = await q('SELECT user_id FROM hugo_web.personal_cards WHERE phone = $1 AND user_id <> $2 LIMIT 1', [phone, exceptUser], t);
  if (card) return card.user_id;
  const intl = '+84' + phone.slice(1), plain = '84' + phone.slice(1);
  const [u] = await q(
    `SELECT id FROM public.users WHERE id <> $4 AND regexp_replace(coalesce(phone, ''), '[^0-9+]', '', 'g') IN ($1, $2, $3) LIMIT 1`,
    [phone, intl, plain, exceptUser], t);
  return u?.id ?? null;
}

/**
 * Báo người thân của chuyến. Có tài khoản HuGo (khớp SĐT) -> chuông.
 * Không có -> ghi sms_gia_lap (KHÔNG gửi SMS thật; gửi thật cần dịch vụ SMS trả phí).
 */
async function alertRelatives(t: Transaction, trip: Row, kind: string, title: string, text: string): Promise<{ bell: number; sms: number }> {
  const contacts = await q('SELECT ten, sdt FROM hugo_web.safety_trip_contacts WHERE trip_id = $1 ORDER BY id', [trip.id], t);
  const link = `/nguoi-than/${trip.relative_token}`;
  let bell = 0, sms = 0;
  for (const c of contacts) {
    const account = await accountByPhone(t, c.sdt, trip.user_id);
    if (account) {
      await notify(account, title, text.slice(0, 900), link, `safety:${trip.id}:${kind}:${account}`, t, 'ACCOUNT');
      bell++;
    } else {
      await sequelize.query(
        'INSERT INTO hugo_web.sms_gia_lap (trip_id, nguoi_nhan, ten_nhan, noi_dung, link) VALUES ($1, $2, $3, $4, $5)',
        { bind: [trip.id, c.sdt, c.ten, `HuGo: ${text} Xem thông tin: ${link}`.slice(0, 600), link], type: QueryTypes.INSERT, transaction: t });
      sms++;
    }
  }
  return { bell, sms };
}

const loadTrip = (t: Transaction, where: string, bind: unknown[], lock = true) =>
  q(`SELECT s.*, u.full_name AS user_name, coalesce(pc.phone, u.phone) AS user_phone
       FROM hugo_web.safety_trips s
       JOIN public.users u ON u.id = s.user_id
       LEFT JOIN hugo_web.personal_cards pc ON pc.user_id = s.user_id
      WHERE ${where} ${lock ? 'FOR UPDATE OF s' : ''}`, bind, t).then(rows => rows[0] as Row | undefined);

/** Đóng chuyến ở mọi phía + báo lại nếu trước đó đã báo động. */
async function closeTrip(t: Transaction, trip: Row, to: 'SAFE' | 'COMPLETED', actor: 'customer' | 'relative', now = new Date()): Promise<void> {
  const wasAlert = ALERT_STATES.includes(trip.status) || trip.needs_help;
  await sequelize.query(
    `UPDATE hugo_web.safety_trips SET status = $2, status_changed_at = $3, closed_at = $3, needs_help = false WHERE id = $1`,
    { bind: [trip.id, to, now], type: QueryTypes.UPDATE, transaction: t });
  const rescue = await q(
    "UPDATE hugo_web.safety_rescue_requests SET status = 'CANCELLED_SAFE', closed_at = $2 WHERE trip_id = $1 AND status IN ('PENDING', 'ACCEPTED') RETURNING emergency_request_id",
    [trip.id, now], t);
  for (const link of rescue) {
    if (link.emergency_request_id) await closeSafetyRescue(t, link.emergency_request_id, trip.user_id);
  }
  const label = to === 'COMPLETED' ? 'Khách hoàn thành chuyến đi.' : actor === 'relative' ? 'Người thân xác nhận đã liên lạc, khách an toàn.' : 'Khách tự xác nhận an toàn.';
  await logEvent(t, trip.id, to, actor, label);
  if (rescue.length) await logEvent(t, trip.id, 'RESCUE_CLOSED', 'system', 'Yêu cầu cứu hộ đã đóng vì khách an toàn.');
  if (actor === 'customer' && wasAlert) {
    const text = `${trip.user_name} đã liên lạc lại, an toàn lúc ${hhmm(now)}.`;
    await alertRelatives(t, trip, 'closed', 'Đã liên lạc lại, an toàn', text);
    await logEvent(t, trip.id, 'RELATIVES_TOLD_SAFE', 'system', 'Đã báo người thân: khách an toàn.');
  }
  if (actor === 'relative') {
    await bellCustomer(t, trip, 'Người thân đã xác nhận bạn an toàn', `Chuyến "${trip.di_dau}" đã được đóng lúc ${hhmm(now)}.`, `relsafe:${now.getTime()}`);
  }
}

// ---------------------------------------------------------------- quét nền

export interface ScanResult { asked: number; reminded: number; notified: number }
let scanning = false;

/** Một lượt quét. `now` và `unitMs` chỉ để test; chạy thật dùng đồng hồ và đơn vị mặc định. */
export async function scanOnce(now: Date = new Date(), unitMs: number = waitUnitMs()): Promise<ScanResult> {
  const result: ScanResult = { asked: 0, reminded: 0, notified: 0 };
  if (scanning) return result; // chống chạy chồng trong cùng tiến trình
  scanning = true;
  try {
    await tx(async t => {
      const [lock] = await q('SELECT pg_try_advisory_xact_lock($1) AS ok', [SCAN_LOCK], t); // chống chạy chồng giữa nhiều tiến trình
      if (!lock?.ok) return;
      const trips = await q(
        `SELECT id FROM hugo_web.safety_trips WHERE status IN ('ACTIVE', 'OVERDUE_ASKED') AND ve_truoc <= $1::timestamptz
          ORDER BY ve_truoc LIMIT 200 FOR UPDATE SKIP LOCKED`, [now], t);
      for (const { id } of trips) {
        const trip = await loadTrip(t, 's.id = $1', [id]);
        if (!trip || !['ACTIVE', 'OVERDUE_ASKED'].includes(trip.status)) continue;
        const dueAt = new Date(trip.ve_truoc).getTime();
        const waitMs = trip.wait_hours * unitMs;
        const nowMs = now.getTime();

        if (trip.status === 'ACTIVE') {
          await sequelize.query(
            `UPDATE hugo_web.safety_trips SET status = 'OVERDUE_ASKED', status_changed_at = $2, overdue_asked_at = $2, reminder_count = 1, last_reminder_at = $2 WHERE id = $1`,
            { bind: [trip.id, now], type: QueryTypes.UPDATE, transaction: t });
          await bellCustomer(t, trip, 'Bạn đã về chưa?', `Đã quá giờ hẹn của chuyến "${trip.di_dau}". Bấm [Tôi an toàn] hoặc [Hoàn thành chuyến đi] để báo cho HuGo.`, 'ask:1');
          await logEvent(t, trip.id, 'OVERDUE_ASKED', 'system', 'Quá giờ hẹn, đã hỏi khách "Bạn đã về chưa?".');
          trip.status = 'OVERDUE_ASKED'; trip.reminder_count = 1;
          result.asked++;
        }

        if (nowMs >= dueAt + waitMs) {
          await sequelize.query(
            `UPDATE hugo_web.safety_trips SET status = 'NOTIFIED_RELATIVES', status_changed_at = $2, notified_at = $2 WHERE id = $1`,
            { bind: [trip.id, now], type: QueryTypes.UPDATE, transaction: t });
          const text = `${trip.user_name} chưa báo đã về an toàn sau chuyến "${trip.di_dau}" (hẹn về lúc ${hhmm(new Date(trip.ve_truoc))}) và đã hết thời gian chờ ${trip.wait_hours} giờ. Bạn hãy gọi hỏi thăm.`;
          const sent = await alertRelatives(t, trip, 'notified', 'Cần hỏi thăm một người thân', text);
          await bellCustomer(t, trip, 'HuGo đã báo người thân', 'Bạn chưa xác nhận an toàn nên HuGo đã báo người thân. Bấm [Tôi an toàn] ngay khi có thể.', 'notified');
          await logEvent(t, trip.id, 'NOTIFIED_RELATIVES', 'system',
            sent.bell + sent.sms === 0 ? 'Hết thời gian chờ nhưng chuyến chưa có người nhận tin.' : `Hết thời gian chờ, đã báo người thân (chuông ${sent.bell}, SMS giả lập ${sent.sms}).`);
          result.notified++;
          continue;
        }

        // Nhắc lại chia đều trong thời gian chờ: các mốc dueAt + waitMs * k / (EXTRA + 1)
        let slots = 0;
        for (let k = 1; k <= EXTRA_REMINDERS; k++) if (nowMs >= dueAt + (waitMs * k) / (EXTRA_REMINDERS + 1)) slots = k;
        if (trip.reminder_count <= slots) {
          const n = trip.reminder_count + 1;
          await sequelize.query(
            `UPDATE hugo_web.safety_trips SET reminder_count = $2, last_reminder_at = $3 WHERE id = $1`,
            { bind: [trip.id, n, now], type: QueryTypes.UPDATE, transaction: t });
          await bellCustomer(t, trip, 'Bạn đã về chưa?', `Chuyến "${trip.di_dau}" đã quá giờ hẹn. Hãy báo HuGo để người thân không phải lo.`, `ask:${n}`);
          await logEvent(t, trip.id, 'REMINDER', 'system', `Nhắc khách lần ${n}.`);
          result.reminded++;
        }
      }
    });
  } finally { scanning = false; }
  return result;
}

let timer: NodeJS.Timeout | null = null;
/** Gọi một lần lúc khởi động backend. Mọi trạng thái nằm trong DB nên khởi động lại vẫn quét tiếp. */
export function startSafetyScanner(): void {
  if (timer || process.env.HUGO_SAFETY_SCAN === '0') return;
  const run = () => scanOnce().catch(e => console.error('Safety scan error:', { name: e?.name || 'Error', code: e?.code || e?.parent?.code || 'SCAN' }));
  timer = setInterval(run, scanEveryMs());
  timer.unref();
  setTimeout(run, 3000).unref(); // bắt kịp ngay sau khi khởi động lại
}
export function stopSafetyScanner(): void { if (timer) { clearInterval(timer); timer = null; } }

// ---------------------------------------------------------------- API của khách (đăng nhập)

function parseCreate(body: any) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw bad('Dữ liệu hẹn giờ không hợp lệ.');
  const diDau = str(body.diDau, 200);
  if (!diDau) throw bad('Bạn đi đâu? Vui lòng nhập nơi đến.', 'SAFETY_PLACE');
  const loTrinh = str(body.loTrinh, 1000);
  const veTruoc = typeof body.veTruoc === 'string' ? new Date(body.veTruoc) : null;
  if (!veTruoc || Number.isNaN(veTruoc.getTime())) throw bad('Giờ hẹn về chưa hợp lệ.', 'SAFETY_TIME');
  const nowMs = Date.now();
  if (veTruoc.getTime() < nowMs - 60_000) throw bad('Giờ hẹn về đã qua rồi. Bạn chọn giờ sau bây giờ nhé.', 'SAFETY_TIME');
  if (veTruoc.getTime() > nowMs + 30 * 86_400_000) throw bad('Giờ hẹn xa quá 30 ngày. Bạn chọn gần hơn nhé.', 'SAFETY_TIME');
  const mucRuiRo = body.mucRuiRo === 'pho' ? 'pho' : body.mucRuiRo === 'nui_bien_dao' || body.mucRuiRo === undefined ? 'nui_bien_dao' : null;
  if (!mucRuiRo) throw bad('Mức rủi ro không hợp lệ.', 'SAFETY_RISK');
  const wait = body.thoiGianCho === undefined || body.thoiGianCho === null ? 24 : body.thoiGianCho;
  if (!WAIT_CHOICES.includes(wait)) throw bad('Thời gian chờ chỉ được chọn 1, 3, 6, 12 hoặc 24 giờ.', 'SAFETY_WAIT');
  const lastPos = point(body.lastPos, false);

  const contacts: { ten: string; sdt: string }[] = [];
  let skipped = 0;
  const rawContacts = Array.isArray(body.contacts) ? body.contacts.slice(0, 20) : [];
  for (const c of rawContacts) {
    if (!c || typeof c !== 'object') continue;
    if (c.dongY !== true) { skipped++; continue; } // chỉ báo người đã đồng ý
    const ten = str(c.ten, 120);
    if (!ten) throw bad('Người thân cần có tên.', 'SAFETY_CONTACT');
    let sdt: string;
    try { sdt = normalizePhone(c.sdt); } catch { throw bad(`Số điện thoại của ${ten} chưa đúng.`, 'SAFETY_CONTACT'); }
    if (!contacts.some(x => x.sdt === sdt)) contacts.push({ ten, sdt });
  }
  if (contacts.length > MAX_CONTACTS) throw bad(`Tối đa ${MAX_CONTACTS} người nhận tin cho mỗi chuyến.`, 'SAFETY_CONTACT');
  return { diDau, loTrinh, veTruoc, mucRuiRo, wait, lastPos, contacts, skipped };
}

const tripView = (r: Row) => ({
  id: r.id, token: r.relative_token, diDau: r.di_dau, loTrinh: r.lo_trinh, veTruoc: new Date(r.ve_truoc).toISOString(),
  mucRuiRo: r.muc_rui_ro, thoiGianCho: r.wait_hours, trangThai: r.status, canGiup: !!r.needs_help,
  viTriCuoi: r.last_lat === null || r.last_lat === undefined ? null : { lat: r.last_lat, lon: r.last_lon, at: new Date(r.last_pos_at).toISOString() },
  batDau: new Date(r.created_at).toISOString(),
  chuaCoNguoiNhan: !!r.no_contact_warning,
});

router.post('/safety/trips', authenticate, handle(async (req, res) => {
  const p = parseCreate(req.body);
  const userId = req.user!.id;
  const out = await tx(async t => {
    await q('SELECT pg_advisory_xact_lock(hashtext($1))', ['safety-open:' + userId], t); // tránh vượt giới hạn khi bấm 2 lần cùng lúc
    const [open] = await q(`SELECT count(*)::int AS n FROM hugo_web.safety_trips WHERE user_id = $1 AND status = ANY($2::text[])`, [userId, [...OPEN_STATES]], t);
    if (open.n >= MAX_OPEN_TRIPS) throw bad(`Bạn đang có ${MAX_OPEN_TRIPS} chuyến mở. Hãy hoàn thành một chuyến trước khi đặt thêm.`, 'over_limit', 429);
    const token = randomBytes(24).toString('base64url');
    const lp = p.lastPos;
    const [trip] = await q(
      `INSERT INTO hugo_web.safety_trips (user_id, di_dau, lo_trinh, ve_truoc, muc_rui_ro, wait_hours, relative_token, last_lat, last_lon, last_pos_at, start_lat, start_lon, no_contact_warning)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8::float8, $9::float8, $10::timestamptz, $8::float8, $9::float8, $11) RETURNING id`,
      [userId, p.diDau, p.loTrinh, p.veTruoc, p.mucRuiRo, p.wait, token, lp?.lat ?? null, lp?.lon ?? null, lp ? new Date() : null, p.contacts.length === 0], t);
    if (p.lastPos) {
      await sequelize.query('INSERT INTO hugo_web.safety_trip_pings (trip_id, lat, lon) VALUES ($1, $2, $3)', { bind: [trip.id, p.lastPos.lat, p.lastPos.lon], type: QueryTypes.INSERT, transaction: t });
    }
    for (const c of p.contacts) {
      await sequelize.query('INSERT INTO hugo_web.safety_trip_contacts (trip_id, ten, sdt, dong_y) VALUES ($1, $2, $3, true)', { bind: [trip.id, c.ten, c.sdt], type: QueryTypes.INSERT, transaction: t });
    }
    await logEvent(t, trip.id, 'CREATED', 'customer', `Khách đặt hẹn giờ an toàn (chờ ${p.wait} giờ sau giờ hẹn, ${p.contacts.length} người nhận tin).`);
    return { id: trip.id as string, token };
  });
  const warnings: string[] = [];
  if (!p.contacts.length) warnings.push('Chưa có người nhận tin: nếu bạn quá giờ hẹn, HuGo sẽ không báo được cho ai. Hãy thêm người thân đã đồng ý.');
  if (p.skipped) warnings.push('Người thân chưa đồng ý nhận tin thì HuGo không báo.');
  res.status(201).json({
    ok: true, id: out.id, token: out.token, trangThai: 'ACTIVE',
    ...(warnings.length ? { warning: warnings[0], warnings } : {}),
  });
}));

router.get('/safety/trips/mine', authenticate, handle(async (req, res) => {
  const rows = await q(
    `SELECT * FROM hugo_web.safety_trips WHERE user_id = $1 AND (status = ANY($2::text[]) OR closed_at > now() - interval '2 days')
      ORDER BY created_at DESC LIMIT 20`, [req.user!.id, [...OPEN_STATES]]);
  res.json({ ok: true, trips: rows.map(tripView) });
}));

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Chuyến của chính khách; không phải của họ -> 404 (không lộ chuyến người khác). */
async function ownTrip(t: Transaction, req: AuthenticatedRequest, lock = true): Promise<Row> {
  const id = String(req.params.id);
  const trip = UUID.test(id) ? await loadTrip(t, 's.id = $1 AND s.user_id = $2', [id, req.user!.id], lock) : undefined;
  if (!trip) throw bad('Không tìm thấy chuyến đi này.', 'SAFETY_NOT_FOUND', 404);
  return trip;
}
const isOpen = (trip: Row) => (OPEN_STATES as readonly string[]).includes(trip.status);

/** Lưu vị trí mới. Có thể kèm lần ping để ghi nhật ký lộ trình. Không đổi trạng thái. */
async function savePosition(t: Transaction, trip: Row, pos: { lat: number; lon: number }, battery: number | null, now = new Date()) {
  await sequelize.query(
    `UPDATE hugo_web.safety_trips SET last_lat = $2, last_lon = $3, last_pos_at = $4, battery_pct = coalesce($5, battery_pct) WHERE id = $1`,
    { bind: [trip.id, pos.lat, pos.lon, now, battery], type: QueryTypes.UPDATE, transaction: t });
  if (trip.status === 'RESCUE_SENT') {
    // Chỉ cập nhật vị trí cho đội đang xử lý, không tự tắt báo động khi có mạng lại.
    await q(
      "WITH linked AS (UPDATE hugo_web.safety_rescue_requests SET lat = $2, lon = $3 " +
      "WHERE trip_id = $1 AND status IN ('PENDING','ACCEPTED') RETURNING emergency_request_id) " +
      "UPDATE hugo_web.emergency_requests AS r SET lat = $2, lon = $3, updated_at = $4 " +
      "FROM linked WHERE r.id = linked.emergency_request_id AND r.user_id = $5 AND r.loai = 'cuu_ho' " +
      "AND r.status IN ('PENDING','ACCEPTED') RETURNING r.id",
      [trip.id, pos.lat, pos.lon, now, trip.user_id], t);
  }
  const [last] = await q('SELECT lat, lon, at FROM hugo_web.safety_trip_pings WHERE trip_id = $1 ORDER BY id DESC LIMIT 1', [trip.id], t);
  const moved = last ? km(last.lat, last.lon, pos.lat, pos.lon) * 1000 : Infinity;
  if (!last || moved > 20 || now.getTime() - new Date(last.at).getTime() > 120_000) {
    await sequelize.query('INSERT INTO hugo_web.safety_trip_pings (trip_id, lat, lon, at) VALUES ($1, $2, $3, $4)', { bind: [trip.id, pos.lat, pos.lon, now], type: QueryTypes.INSERT, transaction: t });
  }
}

router.post('/safety/trips/:id/ping', authenticate, handle(async (req, res) => {
  const pos = point(req.body, true)!;
  const battery = req.body?.batteryPct === undefined ? null : Number.isInteger(req.body.batteryPct) && req.body.batteryPct >= 0 && req.body.batteryPct <= 100 ? req.body.batteryPct : null;
  const status = await tx(async t => {
    const trip = await ownTrip(t, req);
    if (!isOpen(trip)) return trip.status; // chuyến đã đóng: bỏ qua, không lỗi (hàng đợi offline có thể gửi muộn)
    await savePosition(t, trip, pos, battery);
    return trip.status;
  });
  // ping chỉ cập nhật vị trí; KHÔNG tự tắt báo động. Giao diện dùng canHoiAnToan để hiện hộp "Bạn ổn không?".
  res.json({ ok: true, trangThai: status, canHoiAnToan: ['OVERDUE_ASKED', ...ALERT_STATES].includes(status) });
}));

router.post('/safety/trips/:id/safe', authenticate, handle(async (req, res) => {
  const status = await tx(async t => {
    const trip = await ownTrip(t, req);
    if (!isOpen(trip)) return trip.status;
    await closeTrip(t, trip, 'SAFE', 'customer');
    return 'SAFE';
  });
  res.json({ ok: true, trangThai: status });
}));

router.post('/safety/trips/:id/need-help', authenticate, handle(async (req, res) => {
  const pos = point(req.body, false);
  const out = await tx(async t => {
    const trip = await ownTrip(t, req);
    if (!isOpen(trip)) throw bad('Chuyến đi này đã đóng.', 'SAFETY_CLOSED', 409);
    if (pos) await savePosition(t, trip, pos, null);
    if (trip.needs_help) return trip.status; // đã báo rồi, chỉ cập nhật vị trí
    const now = new Date();
    // Giữ báo động; nếu chưa báo người thân thì chuyển sang NOTIFIED_RELATIVES để trang người thân dùng được.
    await sequelize.query(
      `UPDATE hugo_web.safety_trips SET needs_help = true,
              status = CASE WHEN status IN ('ACTIVE', 'OVERDUE_ASKED') THEN 'NOTIFIED_RELATIVES' ELSE status END,
              notified_at = coalesce(notified_at, $2),
              status_changed_at = CASE WHEN status IN ('ACTIVE', 'OVERDUE_ASKED') THEN $2 ELSE status_changed_at END
        WHERE id = $1`, { bind: [trip.id, now], type: QueryTypes.UPDATE, transaction: t });
    const text = `${trip.user_name} đã liên lạc lại lúc ${hhmm(now)} nhưng CẦN GIÚP (chuyến "${trip.di_dau}"). Bạn hãy gọi ngay hoặc gọi 112.`;
    const sent = await alertRelatives(t, trip, 'needhelp', 'Khách cần giúp', text);
    await logEvent(t, trip.id, 'NEED_HELP', 'customer', `Khách bấm [Cần giúp]. Đã báo người thân (chuông ${sent.bell}, SMS giả lập ${sent.sms}).`);
    return trip.status === 'ACTIVE' || trip.status === 'OVERDUE_ASKED' ? 'NOTIFIED_RELATIVES' : trip.status;
  });
  res.json({ ok: true, trangThai: out });
}));

router.post('/safety/trips/:id/complete', authenticate, handle(async (req, res) => {
  const out = await tx(async t => {
    const trip = await ownTrip(t, req);
    const now = new Date();
    if (isOpen(trip)) await closeTrip(t, trip, 'COMPLETED', 'customer', now);
    const pings = await q('SELECT lat, lon FROM hugo_web.safety_trip_pings WHERE trip_id = $1 ORDER BY at, id', [trip.id], t);
    let quangDuongKm = 0;
    for (let i = 1; i < pings.length; i++) quangDuongKm += km(pings[i - 1].lat, pings[i - 1].lon, pings[i].lat, pings[i].lon);
    const start = new Date(trip.created_at).getTime();
    const end = trip.closed_at ? new Date(trip.closed_at).getTime() : now.getTime();
    // Điểm đã qua: lấy mẫu đều tối đa 8 điểm từ các lần ping, dạng "lat, lon".
    const step = Math.max(1, Math.ceil(pings.length / 8));
    const diemDaQua = pings.filter((_, i) => i % step === 0 || i === pings.length - 1).slice(0, 9)
      .map(p => `${p.lat.toFixed(4)}, ${p.lon.toFixed(4)}`);
    return { quangDuongKm: Math.round(quangDuongKm * 10) / 10, thoiGianPhut: Math.max(0, Math.round((end - start) / 60_000)), diemDaQua };
  });
  res.json({ ok: true, ...out });
}));

// ---------------------------------------------------------------- trang người thân (KHÔNG cần đăng nhập)

const ipHits = new Map<string, { count: number; reset: number }>();
const REL_WINDOW_MS = 60_000;
const relMax = () => Number(process.env.HUGO_SAFETY_RELATIVE_PER_MINUTE || 30);
function relativeLimit(req: Request, weight = 1): void {
  const now = Date.now();
  if (ipHits.size > 5000) for (const [k, v] of ipHits) if (v.reset <= now) ipHits.delete(k);
  const key = req.socket.remoteAddress || 'unknown';
  const e = ipHits.get(key);
  if (!e || e.reset <= now) { ipHits.set(key, { count: weight, reset: now + REL_WINDOW_MS }); return; }
  e.count += weight;
  if (e.count > relMax()) throw new HttpError(429, 'Bạn thao tác hơi nhanh. Đợi một phút rồi thử lại nhé.', 'SAFETY_RATE_LIMIT');
}
const notFound = () => bad('Không tìm thấy trang này.', 'NOT_FOUND', 404); // dùng chung cho token sai: không lộ thông tin

async function byToken(t: Transaction, req: Request, lock: boolean): Promise<Row> {
  relativeLimit(req);
  const token = String(req.params.token || '');
  const trip = TOKEN_RE.test(token) ? await loadTrip(t, 's.relative_token = $1', [token], lock) : undefined;
  if (!trip) { relativeLimit(req, 2); throw notFound(); } // đoán sai phạt nặng hơn
  return trip;
}

router.get('/safety/relative/:token', handle(async (req, res) => {
  const trip = await tx(t => byToken(t, req, false));
  const alerted = ALERT_STATES.includes(trip.status);
  // Chưa tới lúc báo (hoặc đã đóng): chỉ cho biết trạng thái, không lộ vị trí / SĐT.
  res.json({
    ok: true,
    tenKhach: trip.user_name,
    sdtKhach: alerted ? trip.user_phone || '' : '',
    viTriCuoi: alerted && trip.last_lat !== null ? { lat: trip.last_lat, lon: trip.last_lon, at: new Date(trip.last_pos_at).toISOString() } : null,
    loTrinh: trip.lo_trinh, veTruoc: new Date(trip.ve_truoc).toISOString(), diDau: trip.di_dau, trangThai: trip.status,
    canGiup: !!trip.needs_help, daGuiCuuHo: trip.status === 'RESCUE_SENT',
    ...(trip.status === 'SAFE' || trip.status === 'COMPLETED' ? { dongLuc: new Date(trip.closed_at).toISOString() } : {}),
  });
}));

router.post('/safety/relative/:token/safe', handle(async (req, res) => {
  const status = await tx(async t => {
    const trip = await byToken(t, req, true);
    if (!isOpen(trip)) return trip.status; // đã đóng: không lỗi (bấm lại)
    if (!ALERT_STATES.includes(trip.status)) throw bad('Chuyến này chưa tới lúc báo người thân.', 'SAFETY_NOT_ALERTED', 409);
    await closeTrip(t, trip, 'SAFE', 'relative');
    return 'SAFE';
  });
  res.json({ ok: true, trangThai: status });
}));

router.post('/safety/relative/:token/rescue', handle(async (req, res) => {
  const out = await tx(async t => {
    const trip = await byToken(t, req, true);
    if (!isOpen(trip)) throw bad('Chuyến này đã đóng nên không gửi cứu hộ được.', 'SAFETY_CLOSED', 409);
    if (!ALERT_STATES.includes(trip.status)) throw bad('Chuyến này chưa tới lúc báo người thân.', 'SAFETY_NOT_ALERTED', 409);
    const [existing] = await q(`SELECT id FROM hugo_web.safety_rescue_requests WHERE trip_id = $1 AND status IN ('PENDING', 'ACCEPTED') LIMIT 1`, [trip.id], t);
    if (existing) return { id: existing.id as string, again: true };
    const payload = {
      nguoiGui: 'nguoi_than', tenKhach: trip.user_name, sdtKhach: trip.user_phone || null, diDau: trip.di_dau, loTrinh: trip.lo_trinh,
      veTruoc: new Date(trip.ve_truoc).toISOString(), mucRuiRo: trip.muc_rui_ro, canGiup: !!trip.needs_help, pin: trip.battery_pct,
      viTriCuoi: trip.last_lat === null ? null : { lat: trip.last_lat, lon: trip.last_lon, at: new Date(trip.last_pos_at).toISOString() },
      guiLuc: new Date().toISOString(),
    };
    const linked = await createRescueFromSafety({
      userId: trip.user_id, lat: trip.last_lat, lon: trip.last_lon, tenKhach: trip.user_name, sdtKhach: trip.user_phone ?? null,
      loTrinh: trip.lo_trinh, diDau: trip.di_dau, veTruoc: payload.veTruoc, pin: trip.battery_pct,
    }, t);
    if (!linked) throw bad('Chưa có vị trí cuối hợp lệ. Hãy gọi 112 để được hỗ trợ.', 'SAFETY_NO_LOCATION', 409);
    if (linked.status === 'NO_TAKER') throw bad('Chưa tìm được đội cứu hộ nhận yêu cầu. Hãy gọi 112 để được hỗ trợ.', 'SAFETY_NO_RESCUER', 409);
    const [row] = await q(
      `INSERT INTO hugo_web.safety_rescue_requests (trip_id, lat, lon, payload, partner_business_id, emergency_request_id) VALUES ($1, $2, $3, $4::jsonb, $5, $6) RETURNING id`,
      [trip.id, trip.last_lat, trip.last_lon, JSON.stringify(payload), linked?.partnerBusinessId ?? null, linked?.requestId ?? null], t);
    await sequelize.query(`UPDATE hugo_web.safety_trips SET status = 'RESCUE_SENT', status_changed_at = now() WHERE id = $1`, { bind: [trip.id], type: QueryTypes.UPDATE, transaction: t });
    await logEvent(t, trip.id, 'RESCUE_SENT', 'relative', 'Người thân gửi yêu cầu cứu hộ kèm vị trí cuối và lộ trình.');
    await bellCustomer(t, trip, 'Người thân đã gửi yêu cầu cứu hộ', 'Nếu bạn ổn, hãy bấm [Tôi an toàn] ngay để huỷ.', 'rescue');
    return { id: row.id as string, again: false };
  });
  res.json({ ok: true, id: out.id, trangThai: 'RESCUE_SENT', daGuiTruocDo: out.again });
}));

export default router;
