/**
 * Gợi ý theo thời điểm (T015): gom lịch của chính khách đang đăng nhập và hỏi app AI thẻ gợi ý khi mở khung chat.
 */
import { NextFunction, Response, Router } from 'express';
import http from 'node:http';
import { QueryTypes } from 'sequelize';
import { sequelize } from '../config/database.js';
import { authenticate, AuthenticatedRequest, optionalAuthenticate } from '../middlewares/authMiddleware.js';
import { HttpError } from '../utils/httpError.js';
import { parsePoint } from './geo.js';

interface ScheduleItem {
  loai: 'tour' | 'bay' | 'xe' | 'ban' | 'phong' | 'lich_trinh';
  ten: string; ngay: string; gio: string; noi: string; thanh_pho: string; cho_duyet: boolean;
}

const VN_DATE = `(now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date`;
const select = (sql: string, userId: string) => sequelize.query<Record<string, any>>(sql, { bind: [userId], type: QueryTypes.SELECT });
const text = (value: unknown) => (typeof value === 'string' ? value : '');

/** Việc của khách từ hôm qua tới ngày mai; app AI tự quyết cái nào đáng nhắc vào giờ này. */
export async function scheduleFor(userId: string): Promise<ScheduleItem[]> {
  const [requests, bookings, plans] = await Promise.all([
    select(`SELECT r.kind, r.target_name, r.details, r.status, t.meeting_point, t.destination_city
      FROM hugo_web.booking_requests r LEFT JOIN public.tours t ON t.id = r.tour_id
      WHERE r.user_id = $1 AND r.status IN ('PENDING', 'CONFIRMED')
        AND (r.details->>'date') BETWEEN (${VN_DATE} - 1)::text AND (${VN_DATE} + 1)::text LIMIT 12`, userId),
    select(`SELECT b.service_type, b.service_name, b.booking_date::text AS day, b.booking_status, t.meeting_point, t.destination_city,
        k.type AS ticket_type, k.departure_city,
        to_char(k.departure_time AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD') AS dep_day,
        to_char(k.departure_time AT TIME ZONE 'Asia/Ho_Chi_Minh', 'HH24:MI') AS dep_time
      FROM public.bookings b
      LEFT JOIN public.tickets k ON k.id = b.ticket_id
      LEFT JOIN public.tours t ON t.id = coalesce(b.tour_id, k.tour_id)
      WHERE b.user_id = $1 AND b.booking_status IN ('PENDING', 'CONFIRMED')
        AND coalesce((k.departure_time AT TIME ZONE 'Asia/Ho_Chi_Minh')::date, b.booking_date::date) BETWEEN ${VN_DATE} - 1 AND ${VN_DATE} + 1 LIMIT 12`, userId),
    select(`SELECT plan FROM hugo_web.ai_trip_plans WHERE user_id = $1 ORDER BY created_at DESC LIMIT 3`, userId),
  ]);

  const out: ScheduleItem[] = [];
  for (const r of requests) {
    const loai = ({ TABLE: 'ban', ROOM: 'phong', TOUR: 'tour' } as const)[r.kind as 'TABLE' | 'ROOM' | 'TOUR'];
    if (!loai) continue;
    out.push({ loai, ten: r.target_name, ngay: text(r.details?.date), gio: text(r.details?.time), noi: text(r.meeting_point), thanh_pho: text(r.destination_city), cho_duyet: r.status === 'PENDING' });
  }
  for (const b of bookings) {
    let loai: ScheduleItem['loai'] | null = null;
    if (b.ticket_type === 'flight') loai = 'bay';
    else if (b.ticket_type === 'bus' || b.ticket_type === 'train') loai = 'xe';
    else if (b.service_type === 'tour' || b.ticket_type === 'tour') loai = 'tour';
    else if (b.service_type === 'hotel') loai = 'phong';
    if (!loai) continue;
    out.push({ loai, ten: b.service_name, ngay: text(b.dep_day) || text(b.day).slice(0, 10), gio: text(b.dep_time), noi: text(b.meeting_point), thanh_pho: text(b.departure_city) || text(b.destination_city), cho_duyet: b.booking_status === 'PENDING' });
  }
  const seen = new Set<string>();
  for (const { plan } of plans) {
    for (const day of Array.isArray(plan?.ngay) ? plan.ngay : []) {
      for (const item of Array.isArray(day?.muc) ? day.muc : []) {
        const key = `${day.ngay}|${item?.gio}|${item?.ten}`;
        if (typeof item?.ten !== 'string' || typeof item?.gio !== 'string' || seen.has(key) || out.length >= 30) continue;
        seen.add(key);
        out.push({ loai: 'lich_trinh', ten: item.ten, ngay: text(day.ngay), gio: item.gio, noi: '', thanh_pho: text(plan.thanh_pho), cho_duyet: false });
      }
    }
  }
  return out;
}

/** Giờ trên máy khách, chỉ nhận chuỗi ISO ngắn; app AI tự đổi sang giờ Việt Nam. */
export const clientTime = (body: any): string | null =>
  typeof body?.client_time === 'string' && body.client_time.length <= 40 && !Number.isNaN(Date.parse(body.client_time)) ? body.client_time : null;

function askAi(payload: object, secret: string): Promise<unknown> {
  const body = Buffer.from(JSON.stringify(payload), 'utf8');
  return new Promise((resolve, reject) => {
    const upstream = http.request({
      host: '127.0.0.1', port: Number(process.env.HUGO_AI_PORT || 8010), path: '/api/suggest', method: 'POST', timeout: 5000,
      headers: { 'Content-Type': 'application/json', 'Content-Length': body.length, 'X-HuGo-Secret': secret },
    }, answer => {
      const chunks: Buffer[] = [];
      answer.on('data', c => chunks.push(c));
      answer.on('end', () => {
        try { resolve(answer.statusCode === 200 ? JSON.parse(Buffer.concat(chunks).toString('utf8')).card ?? null : null); } catch { resolve(null); }
      });
      answer.on('error', reject);
    });
    upstream.on('timeout', () => upstream.destroy(new Error('timeout')));
    upstream.on('error', () => resolve(null));
    upstream.end(body);
  });
}

const router = Router();
const handle = (fn: (req: AuthenticatedRequest, res: Response) => Promise<void>) =>
  (req: AuthenticatedRequest, res: Response, next: NextFunction) => { fn(req, res).catch(next); };

// Thẻ gợi ý là phụ: thiếu cấu hình hay app AI tắt thì trả null, khung chat vẫn mở bình thường.
router.post('/suggest', optionalAuthenticate, handle(async (req, res) => {
  const secret = process.env.HUGO_AI_SHARED_SECRET;
  if (!secret) { res.json({ success: true, data: null }); return; }
  let schedule: ScheduleItem[] = [];
  let profile: { ghi_chu: string } | null = null;
  if (req.user) {
    const rows = await select('SELECT suggest_off, notes FROM hugo_web.personal_cards WHERE user_id = $1', req.user.id);
    if (rows[0]?.suggest_off) { res.json({ success: true, data: null }); return; }
    if (typeof rows[0]?.notes === 'string' && rows[0].notes) profile = { ghi_chu: rows[0].notes };
    schedule = await scheduleFor(req.user.id);
  }
  const lang = ['vi', 'en', 'ko', 'zh', 'ja'].includes(req.body?.lang) ? req.body.lang : 'vi';
  const card = await askAi({ gio: clientTime(req.body), vi_tri: parsePoint(req.body?.position), lich: schedule, lang, ca_nhan: profile }, secret);
  res.json({ success: true, data: card });
}));

// saved = false: khách chưa có thẻ cá nhân, trình duyệt tự nhớ lựa chọn.
router.put('/suggest-off', authenticate, handle(async (req, res) => {
  if (typeof req.body?.off !== 'boolean') throw new HttpError(400, 'Dữ liệu không hợp lệ.', 'SUGGEST_INVALID');
  const rows = await sequelize.query('UPDATE hugo_web.personal_cards SET suggest_off = $2 WHERE user_id = $1 RETURNING user_id',
    { bind: [req.user!.id, req.body.off], type: QueryTypes.SELECT });
  res.json({ success: true, data: { saved: rows.length > 0 } });
}));

// Giọng nói (T017): lựa chọn đọc to lưu trong thẻ cá nhân, và nhật ký các lần xác nhận đặt chỗ bằng giọng.
router.get('/voice-pref', authenticate, handle(async (req, res) => {
  const rows = await select('SELECT speak_on FROM hugo_web.personal_cards WHERE user_id = $1', req.user!.id);
  res.json({ success: true, data: { speak: rows.length ? Boolean(rows[0].speak_on) : null } });
}));
router.put('/voice-pref', authenticate, handle(async (req, res) => {
  if (typeof req.body?.speak !== 'boolean') throw new HttpError(400, 'Dữ liệu không hợp lệ.', 'VOICE_INVALID');
  const rows = await sequelize.query('UPDATE hugo_web.personal_cards SET speak_on = $2 WHERE user_id = $1 RETURNING user_id',
    { bind: [req.user!.id, req.body.speak], type: QueryTypes.SELECT });
  res.json({ success: true, data: { saved: rows.length > 0 } });
}));
router.post('/voice-confirm-log', authenticate, handle(async (req, res) => {
  const { transcript, confidence, decision, lang } = req.body ?? {};
  if (typeof transcript !== 'string' || !transcript || transcript.length > 500 || typeof confidence !== 'number' || !(confidence >= 0 && confidence <= 1)
    || !['gui', 'hoi_lai', 'hoi_lai_nhieu_the', 'doc_lai_truoc'].includes(decision) || !['vi', 'en', 'ko', 'zh', 'ja'].includes(lang)) {
    throw new HttpError(400, 'Dữ liệu không hợp lệ.', 'VOICE_INVALID');
  }
  await sequelize.query(`INSERT INTO hugo_web.voice_confirm_log (user_id, transcript, confidence, decision, lang)
    SELECT $1, $2, $3, $4, $5 WHERE (SELECT count(*) FROM hugo_web.voice_confirm_log WHERE user_id = $1 AND created_at > now() - interval '1 hour') < 200`,
  { bind: [req.user!.id, transcript, confidence, decision, lang] });
  res.json({ success: true });
}));

export default router;
