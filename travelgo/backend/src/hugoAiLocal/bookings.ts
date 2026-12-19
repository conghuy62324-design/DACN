/**
 * Đặt chỗ qua trợ lý AI (T011). App AI chỉ soạn nháp; mọi kiểm tra và mọi lần ghi nằm ở đây.
 * Yêu cầu chỉ được tạo bởi POST /booking-requests, tức là khi khách bấm nút [Đặt].
 */
import { randomUUID } from 'node:crypto';
import { NextFunction, Response, Router } from 'express';
import { QueryTypes, Transaction } from 'sequelize';
import { sequelize } from '../config/database.js';
import { authenticate, AuthenticatedRequest } from '../middlewares/authMiddleware.js';
import { HttpError } from '../utils/httpError.js';
import { readCard } from './cards.js';

type Kind = 'TABLE' | 'ROOM' | 'TOUR';
type Row = Record<string, any>;

const MAX_PER_HOUR = 5;
const MAX_DAYS_AHEAD = 365;
const VN_OFFSET = '+07:00';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const bad = (message: string, code = 'BOOKING_INVALID', status = 400) => new HttpError(status, message, code);
const q = <T extends Row = Row>(text: string, bind: unknown[] = [], transaction?: Transaction) =>
  sequelize.query<T>(text, { bind, type: QueryTypes.SELECT, transaction });

const fold = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd')
  .replace(/[^a-z0-9]+/g, ' ').trim();
const showDate = (iso: string) => iso.split('-').reverse().join('/');
const addDays = (iso: string, days: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
const todayVn = () => new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10);

interface Draft {
  kind: Kind;
  target: string;
  date: string;
  time: string | null;
  people: number;
  nights: number | null;
  room: string | null;
  note: string | null;
}

function parseDraft(body: any): Draft {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw bad('Dữ liệu đặt chỗ không hợp lệ.');
  const kind = body.kind as Kind;
  if (!['TABLE', 'ROOM', 'TOUR'].includes(kind)) throw bad('Loại đặt chỗ không hợp lệ.');
  const target = typeof body.target === 'string' ? body.target.trim() : '';
  if (!target || target.length > 255) throw bad('Chưa rõ bạn muốn đặt ở đâu.');
  const date = typeof body.date === 'string' ? body.date : '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(`${date}T00:00:00Z`)) || addDays(date, 0) !== date) throw bad('Ngày chưa hợp lệ.', 'BOOKING_DATE');
  let time: string | null = null;
  if (kind === 'TABLE') {
    time = typeof body.time === 'string' ? body.time : '';
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw bad('Giờ đến chưa hợp lệ.', 'BOOKING_TIME');
  }
  const people = body.people;
  if (!Number.isInteger(people) || people < 1 || people > 100) throw bad('Số người cần từ 1 đến 100.', 'BOOKING_PEOPLE');
  let nights: number | null = null;
  if (kind === 'ROOM') {
    nights = body.nights;
    if (!Number.isInteger(nights) || nights! < 1 || nights! > 30) throw bad('Số đêm cần từ 1 đến 30.', 'BOOKING_NIGHTS');
  }
  const room = kind === 'ROOM' && typeof body.room === 'string' && body.room.trim() ? body.room.trim().slice(0, 160) : null;
  const note = typeof body.note === 'string' ? body.note.trim() : null;
  if (note !== null && note.length > 500) throw bad('Ghi chú tối đa 500 ký tự.');
  return { kind, target, date, time, people, nights, room, note };
}

interface Checked {
  businessId: string;
  placeId: string | null;
  tourId: string | null;
  targetName: string;
  details: Row;
  expiresAt: Date;
  rooms: string[];
}

function openAt(hours: unknown, time: string): boolean | null {
  const daily = hours && typeof hours === 'object' ? (hours as Row).daily : null;
  const m = typeof daily === 'string' ? daily.match(/^(\d{2}:\d{2})\s*[–-]\s*(\d{2}:\d{2})$/) : null;
  if (!m) return null;
  return m[1] <= m[2] ? time >= m[1] && time <= m[2] : time >= m[1] || time <= m[2];
}

async function check(draft: Draft): Promise<Checked> {
  const today = todayVn();
  if (draft.date < today) throw bad(`Ngày ${showDate(draft.date)} đã qua rồi. Bạn chọn ngày khác nhé.`, 'BOOKING_PAST');
  if (draft.date > addDays(today, MAX_DAYS_AHEAD)) throw bad('Ngày đặt xa quá một năm. Bạn chọn ngày gần hơn nhé.', 'BOOKING_DATE');

  if (draft.kind === 'TOUR') {
    const tours = await q(
      `SELECT t.id, t.title, t.business_id, t.available_capacity, to_char(t.start_date, 'YYYY-MM-DD') AS start_date, to_char(t.end_date, 'YYYY-MM-DD') AS end_date
         FROM tours t JOIN businesses b ON b.id = t.business_id AND b.status = 'ACTIVE'
        WHERE t.status = 'APPROVED' AND t.title = $1 LIMIT 1`, [draft.target]);
    const tour = tours[0];
    if (!tour) throw bad(`Mình không tìm thấy tour “${draft.target}” đang nhận khách.`, 'BOOKING_TARGET', 404);
    if ((tour.start_date && draft.date < tour.start_date) || (tour.end_date && draft.date > tour.end_date)) {
      const range = tour.start_date && tour.end_date ? `từ ${showDate(tour.start_date)} đến ${showDate(tour.end_date)}` : tour.start_date ? `từ ${showDate(tour.start_date)}` : `đến ${showDate(tour.end_date)}`;
      throw bad(`${tour.title} chỉ nhận khách ${range}. Bạn chọn ngày khác nhé.`, 'BOOKING_DATE');
    }
    if (draft.people > tour.available_capacity) throw bad(`${tour.title} hiện chỉ còn ${tour.available_capacity} chỗ.`, 'BOOKING_FULL');
    return {
      businessId: tour.business_id, placeId: null, tourId: tour.id, targetName: tour.title, rooms: [],
      details: { date: draft.date, people: draft.people },
      expiresAt: new Date(`${draft.date}T23:59:00${VN_OFFSET}`),
    };
  }

  const category = draft.kind === 'TABLE' ? 'restaurant' : 'hotel';
  const places = await q(
    `SELECT p.id, p.name, p.business_id, p.opening_hours
       FROM places p JOIN businesses b ON b.id = p.business_id AND b.status = 'ACTIVE'
      WHERE p.status = 'APPROVED' AND p.category = $2 AND p.name = $1 LIMIT 1`, [draft.target, category]);
  const place = places[0];
  if (!place) throw bad(`Mình không tìm thấy ${draft.kind === 'TABLE' ? 'nhà hàng' : 'khách sạn'} “${draft.target}” đang nhận đặt chỗ.`, 'BOOKING_TARGET', 404);

  if (draft.kind === 'TABLE') {
    const at = new Date(`${draft.date}T${draft.time}:00${VN_OFFSET}`);
    if (at.getTime() < Date.now()) throw bad(`${draft.time} ngày ${showDate(draft.date)} đã qua rồi. Bạn chọn giờ khác nhé.`, 'BOOKING_PAST');
    if (openAt(place.opening_hours, draft.time!) === false) throw bad(`${place.name} mở cửa ${place.opening_hours.daily}. Bạn chọn giờ trong khoảng đó nhé.`, 'BOOKING_CLOSED');
    return {
      businessId: place.business_id, placeId: place.id, tourId: null, targetName: place.name, rooms: [],
      details: { date: draft.date, time: draft.time, people: draft.people },
      expiresAt: at,
    };
  }

  // Khách sạn: chỉ kiểm còn phòng, không trừ tồn. Chủ khách sạn xác nhận mới tính.
  const out = addDays(draft.date, draft.nights!);
  const rooms = await q(
    `SELECT rt.id, rt.name, rt.max_occupancy
       FROM hotel_room_types rt
       JOIN hotel_room_inventory i ON i.room_type_id = rt.id AND i.stay_date >= $2::date AND i.stay_date < $3::date
      WHERE rt.place_id = $1 AND rt.status = 'ACTIVE' AND NOT i.closed AND i.sellable_quantity > i.allocated_quantity
      GROUP BY rt.id, rt.name, rt.max_occupancy
     HAVING count(*) = $4
      ORDER BY rt.max_occupancy, rt.name`, [place.id, draft.date, out, draft.nights]);
  if (!rooms.length) throw bad(`${place.name} không còn phòng trống đủ ${draft.nights} đêm từ ${showDate(draft.date)} (theo dữ liệu trên HuGo). Bạn thử ngày khác nhé.`, 'BOOKING_FULL');
  const fits = rooms.filter(r => r.max_occupancy >= draft.people);
  let room: Row | undefined;
  if (draft.room) {
    const words = fold(draft.room).split(' ').filter(w => w !== 'phong');
    const matches = rooms.filter(r => { const name = ` ${fold(r.name)} `; return words.every(w => name.includes(` ${w} `)); });
    room = matches.find(r => r.max_occupancy >= draft.people) ?? matches[0];
    if (!room) throw bad(`${place.name} không còn loại “${draft.room}” cho những ngày này. Còn: ${rooms.map(r => r.name).join(', ')}.`, 'BOOKING_ROOM');
  } else room = fits[0];
  if (!room || room.max_occupancy < draft.people) {
    const biggest = Math.max(...rooms.map(r => r.max_occupancy));
    throw bad(`Phòng còn trống ở ${place.name} ${room ? `loại ${room.name} chỉ ở được ${room.max_occupancy} người` : `ở được tối đa ${biggest} người`}. Bạn đổi loại phòng hoặc số người nhé.`, 'BOOKING_PEOPLE');
  }
  return {
    businessId: place.business_id, placeId: place.id, tourId: null, targetName: place.name, rooms: rooms.map(r => r.name),
    details: { date: draft.date, checkOut: out, nights: draft.nights, people: draft.people, room: room.name, roomTypeId: room.id },
    expiresAt: new Date(`${draft.date}T23:59:00${VN_OFFSET}`),
  };
}

async function contactOf(userId: string) {
  const card = await readCard(userId);
  if (!card) throw bad('Bạn chưa có thẻ cá nhân (họ tên, số điện thoại). Điền thẻ rồi mình đặt giúp nhé.', 'CARD_MISSING', 409);
  if (!card.shareConsent) throw bad('Bạn chưa đồng ý cho gửi thông tin liên hệ tới nơi đặt. Tích ô đồng ý trong thẻ cá nhân rồi mình đặt giúp nhé.', 'CARD_CONSENT', 409);
  return card;
}

/** Yêu cầu chờ quá hạn chuyển sang EXPIRED, có ghi nhật ký. Gọi trước mỗi lần đọc hoặc đổi trạng thái. */
async function expireOld(): Promise<void> {
  await sequelize.query(
    `WITH gone AS (
       UPDATE hugo_web.booking_requests SET status = 'EXPIRED', updated_at = now()
        WHERE status = 'PENDING' AND expires_at < now() RETURNING id)
     INSERT INTO hugo_web.booking_request_events (request_id, from_status, to_status, actor_kind)
     SELECT id, 'PENDING', 'EXPIRED', 'SYSTEM' FROM gone`);
}

async function notify(userIds: string[], title: string, body: string, href: string, key: string, t: Transaction) {
  for (const userId of userIds) {
    await sequelize.query(
      `INSERT INTO web_notifications (id, user_id, type, title, body, href, event_key)
       VALUES ($1, $2, 'BOOKING', $3, $4, $5, $6) ON CONFLICT (event_key) DO NOTHING`,
      { bind: [randomUUID(), userId, title.slice(0, 160), body.slice(0, 1000), href, `${key}:${userId}`], transaction: t });
  }
}

const COLUMNS = `r.id, r.kind, r.target_name AS "targetName", r.details, r.status, r.partner_note AS "partnerNote",
  r.expires_at AS "expiresAt", r.created_at AS "createdAt", r.updated_at AS "updatedAt"`;

/** Đơn gần đây của một khách, dạng gọn để app AI trả lời "đơn của tôi sao rồi". Không kèm tên, số điện thoại. */
export async function recentForAi(userId: string) {
  await expireOld();
  return q(`SELECT ${COLUMNS} FROM hugo_web.booking_requests r WHERE r.user_id = $1 ORDER BY r.created_at DESC LIMIT 8`, [userId]);
}

const router = Router();
const handle = (fn: (req: AuthenticatedRequest, res: Response) => Promise<void>) =>
  (req: AuthenticatedRequest, res: Response, next: NextFunction) => { fn(req, res).catch(next); };
const idOf = (value: string) => {
  if (!UUID.test(value)) throw bad('Không tìm thấy yêu cầu.', 'BOOKING_NOT_FOUND', 404);
  return value;
};

// Dựng thẻ tóm tắt cho nháp của AI. Chỉ đọc, không tạo gì.
router.post('/booking-requests/preview', authenticate, handle(async (req, res) => {
  const draft = parseDraft(req.body);
  const card = await contactOf(req.user!.id);
  const checked = await check(draft);
  res.json({ success: true, data: {
    kind: draft.kind, targetName: checked.targetName, details: checked.details, rooms: checked.rooms,
    contact: { name: card.fullName, phone: card.phone }, note: draft.note ?? card.notes,
  } });
}));

router.post('/booking-requests', authenticate, handle(async (req, res) => {
  const key = typeof req.body?.idempotencyKey === 'string' ? req.body.idempotencyKey : '';
  if (!/^[\w-]{8,100}$/.test(key)) throw bad('Thiếu khóa chống trùng.');
  const userId = req.user!.id;
  const draft = parseDraft(req.body);
  const card = await contactOf(userId);
  await expireOld();
  const same = () => q(`SELECT ${COLUMNS} FROM hugo_web.booking_requests r WHERE r.user_id = $1 AND r.idempotency_key = $2`, [userId, key]);
  const before = await same();
  if (before[0]) { res.json({ success: true, data: before[0] }); return; }
  const checked = await check(draft);

  const created = await sequelize.transaction(async t => {
    // Khóa theo khách để giới hạn tần suất không bị lách bằng nhiều lần bấm cùng lúc.
    await q('SELECT pg_advisory_xact_lock(hashtext($1))', [`hugo-booking:${userId}`], t);
    const again = await q(`SELECT ${COLUMNS} FROM hugo_web.booking_requests r WHERE r.user_id = $1 AND r.idempotency_key = $2`, [userId, key], t);
    if (again[0]) return again[0];
    const recent = await q(`SELECT count(*)::int AS n FROM hugo_web.booking_requests WHERE user_id = $1 AND created_at > now() - interval '1 hour'`, [userId], t);
    if (recent[0].n >= MAX_PER_HOUR) throw bad(`Bạn đã gửi ${MAX_PER_HOUR} yêu cầu trong một giờ qua. Đợi một lúc rồi đặt tiếp nhé.`, 'BOOKING_RATE_LIMIT', 429);
    const rows = await q(
      `INSERT INTO hugo_web.booking_requests AS r
         (user_id, business_id, kind, place_id, tour_id, target_name, details, contact_name, contact_phone, contact_note, idempotency_key, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9, $10, $11, $12) RETURNING ${COLUMNS}`,
      [userId, checked.businessId, draft.kind, checked.placeId, checked.tourId, checked.targetName, JSON.stringify(checked.details),
        card.fullName, card.phone, draft.note ?? card.notes, key, checked.expiresAt], t);
    const row = rows[0];
    await sequelize.query(
      `INSERT INTO hugo_web.booking_request_events (request_id, to_status, actor_kind, actor_id) VALUES ($1, 'PENDING', 'CUSTOMER', $2)`,
      { bind: [row.id, userId], transaction: t });
    const members = await q(`SELECT user_id FROM business_members WHERE business_id = $1 AND permissions ? 'MANAGE_BOOKINGS'`, [checked.businessId], t);
    await notify(members.map(m => m.user_id), 'Yêu cầu đặt chỗ mới', `${checked.targetName}: có yêu cầu đặt chỗ mới ngày ${showDate(draft.date)}.`, '/partner/ai-requests', `ai-booking:${row.id}:PENDING`, t);
    return row;
  });
  res.status(201).json({ success: true, data: created });
}));

router.get('/booking-requests/mine', authenticate, handle(async (req, res) => {
  res.json({ success: true, data: await recentForAi(req.user!.id) });
}));

router.post('/booking-requests/:id/cancel', authenticate, handle(async (req, res) => {
  const id = idOf(String(req.params.id));
  await expireOld();
  const row = await sequelize.transaction(async t => {
    const rows = await q(`SELECT ${COLUMNS}, r.business_id FROM hugo_web.booking_requests r WHERE r.id = $1 AND r.user_id = $2 FOR UPDATE`, [id, req.user!.id], t);
    const current = rows[0];
    if (!current) throw bad('Không tìm thấy yêu cầu.', 'BOOKING_NOT_FOUND', 404);
    if (current.status === 'CANCELLED') return { ...current, business_id: undefined };
    if (current.status !== 'PENDING') throw bad(current.status === 'CONFIRMED' ? 'Nơi đặt đã xác nhận yêu cầu này. Bạn gọi cho họ để hủy nhé.' : 'Yêu cầu này đã đóng, không cần hủy nữa.', 'BOOKING_STATE', 409);
    const updated = await q(`UPDATE hugo_web.booking_requests AS r SET status = 'CANCELLED', updated_at = now() WHERE r.id = $1 RETURNING ${COLUMNS}`, [id], t);
    await sequelize.query(
      `INSERT INTO hugo_web.booking_request_events (request_id, from_status, to_status, actor_kind, actor_id) VALUES ($1, 'PENDING', 'CANCELLED', 'CUSTOMER', $2)`,
      { bind: [id, req.user!.id], transaction: t });
    const members = await q(`SELECT user_id FROM business_members WHERE business_id = $1 AND permissions ? 'MANAGE_BOOKINGS'`, [current.business_id], t);
    await notify(members.map(m => m.user_id), 'Khách đã hủy yêu cầu', `${current.targetName}: khách đã hủy yêu cầu đặt chỗ.`, '/partner/ai-requests', `ai-booking:${id}:CANCELLED`, t);
    return updated[0];
  });
  res.json({ success: true, data: row });
}));

// Phía chủ dịch vụ: quyền lấy từ business_members, không nhận business id từ client.
router.get('/partner/booking-requests', authenticate, handle(async (req, res) => {
  await expireOld();
  const rows = await q(
    `SELECT ${COLUMNS}, r.contact_name AS "contactName", r.contact_phone AS "contactPhone", r.contact_note AS "contactNote", b.name AS "businessName"
       FROM hugo_web.booking_requests r
       JOIN business_members m ON m.business_id = r.business_id AND m.user_id = $1 AND m.permissions ? 'MANAGE_BOOKINGS'
       JOIN businesses b ON b.id = r.business_id
      ORDER BY (r.status = 'PENDING') DESC, r.created_at DESC LIMIT 200`, [req.user!.id]);
  res.json({ success: true, data: rows });
}));

router.post('/partner/booking-requests/:id/decision', authenticate, handle(async (req, res) => {
  const id = idOf(String(req.params.id));
  const to = req.body?.action === 'CONFIRM' ? 'CONFIRMED' : req.body?.action === 'DECLINE' ? 'DECLINED' : null;
  if (!to) throw bad('Chọn Đã xác nhận hoặc Từ chối.');
  const note = typeof req.body.note === 'string' ? req.body.note.trim() : '';
  if (note.length > 500) throw bad('Ghi chú tối đa 500 ký tự.');
  await expireOld();
  const row = await sequelize.transaction(async t => {
    const rows = await q(
      `SELECT r.status, r.user_id, r.target_name FROM hugo_web.booking_requests r
         JOIN business_members m ON m.business_id = r.business_id AND m.user_id = $2 AND m.permissions ? 'MANAGE_BOOKINGS'
        WHERE r.id = $1 FOR UPDATE OF r`, [id, req.user!.id], t);
    const current = rows[0];
    if (!current) throw bad('Không tìm thấy yêu cầu.', 'BOOKING_NOT_FOUND', 404);
    if (current.status !== 'PENDING') throw bad('Yêu cầu này không còn ở trạng thái chờ.', 'BOOKING_STATE', 409);
    const updated = await q(`UPDATE hugo_web.booking_requests AS r SET status = $2, partner_note = $3, updated_at = now() WHERE r.id = $1 RETURNING ${COLUMNS}`, [id, to, note], t);
    await sequelize.query(
      `INSERT INTO hugo_web.booking_request_events (request_id, from_status, to_status, actor_kind, actor_id, note) VALUES ($1, 'PENDING', $2, 'PARTNER', $3, $4)`,
      { bind: [id, to, req.user!.id, note], transaction: t });
    const body = to === 'CONFIRMED'
      ? `${current.target_name} đã xác nhận yêu cầu đặt chỗ của bạn.`
      : `${current.target_name} chưa nhận được yêu cầu đặt chỗ của bạn.`;
    await notify([current.user_id], to === 'CONFIRMED' ? 'Đặt chỗ đã được xác nhận' : 'Đặt chỗ bị từ chối', note ? `${body} Lời nhắn: ${note}` : body, '/bookings', `ai-booking:${id}:${to}`, t);
    return updated[0];
  });
  res.json({ success: true, data: row });
}));

// Thông báo đặt chỗ cho chuông trên web. API /notifications có sẵn nằm sau cờ web foundation nên không dùng ở đây.
router.get('/notifications', authenticate, handle(async (req, res) => {
  const items = await q(
    `SELECT id, title, body, href, read_at AS "readAt", created_at AS "createdAt" FROM web_notifications
      WHERE user_id = $1 AND type = 'BOOKING' AND event_key LIKE 'ai-booking:%' ORDER BY created_at DESC, id LIMIT 10`, [req.user!.id]);
  const unread = await q(`SELECT count(*)::int AS n FROM web_notifications WHERE user_id = $1 AND type = 'BOOKING' AND event_key LIKE 'ai-booking:%' AND read_at IS NULL`, [req.user!.id]);
  res.json({ success: true, data: { items, unreadCount: unread[0].n } });
}));
router.post('/notifications/read', authenticate, handle(async (req, res) => {
  const id = req.body?.id === undefined ? null : idOf(String(req.body.id));
  await sequelize.query(
    `UPDATE web_notifications SET read_at = now()
      WHERE user_id = $1 AND type = 'BOOKING' AND event_key LIKE 'ai-booking:%' AND read_at IS NULL AND ($2::uuid IS NULL OR id = $2)`,
    { bind: [req.user!.id, id] });
  res.json({ success: true });
}));

export default router;
