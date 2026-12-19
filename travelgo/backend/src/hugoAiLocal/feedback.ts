/**
 * Nhật ký hỏi đáp và phản hồi 👍/👎 của trợ lý AI (T021c/T023).
 * Nội dung được che thông tin cá nhân trước khi ghi. Không lưu nội dung thẻ cá nhân.
 */
import { NextFunction, Response, Router } from 'express';
import { appendFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { QueryTypes } from 'sequelize';
import { sequelize } from '../config/database.js';
import { authenticate, AuthenticatedRequest, optionalAuthenticate, requireAdminPermission } from '../middlewares/authMiddleware.js';
import { HttpError } from '../utils/httpError.js';

const router = Router();
const TESTSET_FILE = process.env.HUGO_AI_TESTSET_FILE || 'C:\\HUGO-AI\\eval\\T023\\tu-nguoi-dung.jsonl';
const REASONS = ['sai', 'khong_dung_cau_hoi', 'thieu', 'cham', 'khac'];
const MASK = '[đã ẩn]';

const handle = (fn: (req: AuthenticatedRequest, res: Response) => Promise<void>) =>
  (req: AuthenticatedRequest, res: Response, next: NextFunction) => { fn(req, res).catch(next); };
const q = <T = any>(sql: string, bind: unknown[]) => sequelize.query(sql, { bind, type: QueryTypes.SELECT }) as Promise<T[]>;

/** Che email và chuỗi số dài; ngày ISO được giữ lại. */
export function redact(input: string): string {
  return input
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, MASK)
    .replace(/\+?\d(?:[\d\s.\-]{6,24}\d)/g, (m) => {
      const digits = m.replace(/\D/g, '').length;
      if (digits < 8 || digits > 20) return m;
      if (/^\d{4}-\d{2}-\d{2}$/.test(m.trim())) return m;
      return MASK;
    })
    .replace(/\b[A-Za-z]\d{7,8}\b/g, MASK);
}

/** Không cố suy đoán nội dung y tế, vị trí hoặc hồ sơ cá nhân an toàn để lưu. */
export function sensitiveText(text: string): boolean {
  const s = text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase();
  return /(?:^|[^a-z])(?:ten (?:toi|minh)|nguoi than|benh|dau (?:nguc|bung|hong|dau|tim|rang|lung|chan|tay)|ngat|xiu|dot quy|chay mau|co giat|nong sot|tuc nguc|kho tho|cap cuu|so cuu|chan thuong|di ung|thuoc|ho so|can cuoc|ho chieu|dien thoai|email|dia chi nha|vi tri cua|toa do|latitude|longitude|gps|profile|medical|symptom|emergency|my (?:phone|address|name)|chest pain|breathing|unconscious)(?:[^a-z]|$)/i.test(s)
    || /[私病]|急救|症状|주소|전화|증상|救急|苦しい|息が|胸が|호흡|의식|출혈/.test(s)
    || /[-+]?\d{1,3}\.\d{3,}\s*[,; ]\s*[-+]?\d{1,3}\.\d{3,}/.test(s);
}

export function safeLogText(value: unknown, max: number): string | null {
  if (typeof value !== 'string' || sensitiveText(value)) return null;
  return redact(value.replace(/\u0000/g, '')).slice(0, max);
}

/** Giá trị tự do và đối tượng lồng nhau không được đi vào params. */
export function safeParams(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const p = value as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  if (typeof p.category === 'string' && ['hotel', 'restaurant', 'attraction', 'food', 'transport'].includes(p.category)) out.category = p.category;
  return Object.keys(out).length ? out : null;
}

const SESSION_RE = /^[A-Za-z0-9_-]{16,64}$/;
export function sessionKeyOf(req: AuthenticatedRequest): string | null {
  const raw = req.headers['x-ai-session'] ?? req.body?.session_key;
  const v = Array.isArray(raw) ? raw[0] : raw;
  return typeof v === 'string' && SESSION_RE.test(v) ? v : null;
}

export interface ChatLogInput {
  userId: string | null; sessionKey: string | null; question: string; lang?: unknown; result: any;
}

/** Ghi một dòng nhật ký, trả về id (null nếu lỗi). Không bao giờ ném lỗi. */
export async function writeChatLog(input: ChatLogInput): Promise<number | null> {
  try {
    const r = input.result && typeof input.result === 'object' ? input.result : {};
    const params = safeParams(r.params);
    // Không lưu nội dung do khách tự gõ trong tham số tự do.
    const intent = typeof r.intent === 'string' && [
      'tim_noi', 'tour', 'chi_tiet', 'khac', 'khan_cap', 'cap_cuu', 'gan_day', 'gan_toi', 'dan_duong',
      'danh_gia_cua_khach', 'danh_gia_ve_noi', 'tong_hop_danh_gia', 'thong_ke', 'so_sanh', 'goi_y', 've',
      'cam_nang', 'phong_trong', 'chinh_sach', 'hang_phong', 'khuyen_mai', 'dat_cho', 'lich_trinh', 'goi_y_gio',
    ].includes(r.intent) ? r.intent : null;
    const category = params && typeof params.category === 'string' ? params.category : null;
    const source = [intent, category].filter(Boolean).join(':') || null;
    const lang = ['vi', 'en', 'ko', 'zh', 'ja'].includes(r.lang ?? input.lang) ? (r.lang ?? input.lang) : null;
    const sensitive = !!r.nut_115 || !!r.so_cuu || !!r.dat_cho || !!r.huy_don || r.intent === 'khan_cap' || r.intent === 'cap_cuu' || sensitiveText(input.question) || (typeof r.answer === 'string' && sensitiveText(r.answer));
    const rows = await q<{ id: string }>(
      `INSERT INTO hugo_web.ai_chat_log (user_id, session_key, question, answer, intent, lang, source, params, n_rows, seconds, asked_back)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$10,$11) RETURNING id`,
      [input.userId, input.sessionKey, sensitive ? MASK : safeLogText(input.question, 1000), sensitive ? null : safeLogText(r.answer, 8000),
        intent, lang, source, params ? JSON.stringify(params) : null,
        Number.isInteger(r.n_rows) ? r.n_rows : null, Number.isFinite(r.seconds) ? r.seconds : null,
        !!r.hoi_lai && typeof r.hoi_lai === 'object']);
    return rows.length ? Number(rows[0].id) : null;
  } catch (error) {
    console.warn('[ai-chat-log] ghi nhật ký lỗi:', (error as Error).message);
    return null;
  }
}

const WINDOW_MS = 60_000, MAX_PER_WINDOW = 30;
const hits = new Map<string, { count: number; reset: number }>();
function limit(req: AuthenticatedRequest): void {
  const now = Date.now();
  if (hits.size > 5000) for (const [k, v] of hits) if (v.reset <= now) hits.delete(k);
  const key = req.user ? `u:${req.user.id}` : `ip:${req.socket.remoteAddress}`;
  const e = hits.get(key);
  if (!e || e.reset <= now) { hits.set(key, { count: 1, reset: now + WINDOW_MS }); return; }
  if (++e.count > MAX_PER_WINDOW) throw new HttpError(429, 'Bạn thao tác hơi nhanh. Đợi một phút nhé.', 'AI_FEEDBACK_RATE_LIMIT');
}

router.post('/feedback', optionalAuthenticate, handle(async (req, res) => {
  limit(req);
  const logId = req.body?.log_id;
  const rating = req.body?.rating === 'up' ? 1 : req.body?.rating === 'down' ? -1 : 0;
  if (!Number.isSafeInteger(logId) || logId <= 0 || !rating) throw new HttpError(400, 'Phản hồi không hợp lệ.', 'AI_FEEDBACK_INVALID');
  let reason: string | null = null;
  if (req.body.reason !== undefined && req.body.reason !== null) {
    if (typeof req.body.reason !== 'string' || !REASONS.includes(req.body.reason)) throw new HttpError(400, 'Lý do không hợp lệ.', 'AI_FEEDBACK_INVALID');
    reason = req.body.reason;
  }
  let note: string | null = null;
  if (req.body.note !== undefined && req.body.note !== null) {
    if (typeof req.body.note !== 'string' || req.body.note.length > 300) throw new HttpError(400, 'Ghi chú tối đa 300 ký tự.', 'AI_FEEDBACK_INVALID');
    note = safeLogText(req.body.note.trim(), 300) || null;
  }
  if (rating === 1) { reason = null; }
  // Đúng chủ: đã đăng nhập thì khớp user_id; khách thì khớp session_key và dòng không có user.
  const session = sessionKeyOf(req);
  if (!req.user && !session) throw new HttpError(400, 'Thiếu mã phiên.', 'AI_FEEDBACK_INVALID');
  const rows = await q(
    `UPDATE hugo_web.ai_chat_log SET rating = $2, reason = $3, note = $4
      WHERE id = $1 AND (($5::uuid IS NOT NULL AND user_id = $5::uuid) OR ($5::uuid IS NULL AND user_id IS NULL AND session_key = $6))
      RETURNING id`, [logId, rating, reason, note, req.user?.id ?? null, session]);
  if (!rows.length) throw new HttpError(404, 'Không tìm thấy câu trả lời này.', 'AI_FEEDBACK_NOT_FOUND');
  res.json({ success: true });
}));

const admin = [authenticate, requireAdminPermission('MANAGE_REVIEWS')];
const adminId = (value: string) => {
  if (!/^\d{1,15}$/.test(value)) throw new HttpError(404, 'Không tìm thấy dòng nhật ký.', 'AI_LOG_NOT_FOUND');
  return value;
};

router.get('/admin/bad-answers', ...admin, handle(async (req, res) => {
  const limitN = Math.min(200, Math.max(1, parseInt(String(req.query.limit ?? '50'), 10) || 50));
  const fixed = req.query.fixed === 'true';
  const items = await q(
    `SELECT id, created_at AS "createdAt", session_key AS "sessionKey", question, answer, intent, lang, source, params, n_rows AS "nRows",
            seconds, asked_back AS "askedBack", rating, reason, note, fixed, fixed_at AS "fixedAt", in_testset AS "inTestset"
       FROM hugo_web.ai_chat_log WHERE rating = -1 AND fixed = $1 ORDER BY created_at DESC LIMIT ${limitN}`, [fixed]);
  // Câu bị hỏi lại ≥ 2 lần liền trong cùng phiên (chưa ai chấm điểm cũng cần xem).
  const repeated = fixed ? [] : await q(
    `SELECT id, created_at AS "createdAt", session_key AS "sessionKey", question, answer, intent, seconds, asked_back AS "askedBack"
       FROM (SELECT *, asked_back AND lag(asked_back) OVER (PARTITION BY session_key ORDER BY created_at, id) AS twice
               FROM hugo_web.ai_chat_log WHERE session_key IS NOT NULL AND created_at > now() - interval '30 days') t
      WHERE twice ORDER BY created_at DESC LIMIT ${limitN}`, []);
  res.json({ success: true, data: { items, repeatedAskBack: repeated } });
}));

router.post('/admin/bad-answers/:id/fixed', ...admin, handle(async (req, res) => {
  const rows = await q('UPDATE hugo_web.ai_chat_log SET fixed = true, fixed_at = now() WHERE id = $1 RETURNING id', [adminId(String(req.params.id))]);
  if (!rows.length) throw new HttpError(404, 'Không tìm thấy dòng nhật ký.', 'AI_LOG_NOT_FOUND');
  res.json({ success: true });
}));

router.post('/admin/bad-answers/:id/to-testset', ...admin, handle(async (req, res) => {
  const id = adminId(String(req.params.id));
  const existing = await q<any>('SELECT question, answer, note, intent FROM hugo_web.ai_chat_log WHERE id = $1', [id]);
  if (!existing.length) throw new HttpError(404, 'Không tìm thấy dòng nhật ký.', 'AI_LOG_NOT_FOUND');
  const old = existing[0];
  const fields = [old.question, old.answer, old.note].filter((v): v is string => typeof v === 'string');
  if (!old.question || ['khan_cap', 'cap_cuu'].includes(old.intent) || fields.some(v => v.includes(MASK) || sensitiveText(v) || redact(v) !== v)) {
    throw new HttpError(422, 'Nội dung có thể chứa dữ liệu riêng tư, không đưa vào bộ kiểm.', 'AI_LOG_PRIVATE');
  }
  const rows = await q<any>(
    `UPDATE hugo_web.ai_chat_log SET in_testset = true WHERE id = $1 AND in_testset = false
      AND question IS NOT DISTINCT FROM $2 AND answer IS NOT DISTINCT FROM $3 AND note IS NOT DISTINCT FROM $4 AND intent IS NOT DISTINCT FROM $5
      RETURNING id, question, answer, reason, note, created_at`, [id, old.question, old.answer, old.note, old.intent]);
  if (!rows.length) {
    const exists = await q<{ in_testset: boolean }>('SELECT in_testset FROM hugo_web.ai_chat_log WHERE id = $1', [id]);
    if (!exists.length) throw new HttpError(404, 'Không tìm thấy dòng nhật ký.', 'AI_LOG_NOT_FOUND');
    if (!exists[0].in_testset) throw new HttpError(409, 'Nhật ký đã thay đổi, hãy thử lại.', 'AI_LOG_CHANGED');
    res.json({ success: true, alreadyAdded: true });
    return;
  }
  const r = rows[0];
  const line = JSON.stringify({ id: Number(r.id), question: r.question, answer: r.answer, reason: r.reason, note: r.note, created_at: new Date(r.created_at).toISOString() });
  try {
    await mkdir(path.dirname(TESTSET_FILE), { recursive: true });
    await appendFile(TESTSET_FILE, line + '\n', 'utf8');
  } catch (error) {
    await q('UPDATE hugo_web.ai_chat_log SET in_testset = false WHERE id = $1 RETURNING id', [r.id]);
    throw error;
  }
  res.json({ success: true });
}));

export default router;
