/**
 * T025: gửi yêu cầu khẩn cấp tới cơ sở y tế / đội cứu hộ. Hợp đồng: C:\HUGO-AI\eval\T025\HOP-DONG-API.md (mục 1-5, 7).
 * Đây là phần BỔ SUNG, không thay 115/112: không có điều kiện nào ở đây chặn khách xem thẻ sơ cứu hay AI khẩn cấp.
 * Không ghi SĐT / GPS vào nhật ký ứng dụng.
 */
import { createHash, randomUUID } from 'node:crypto';
import { NextFunction, Response, Router } from 'express';
import { QueryTypes, Transaction } from 'sequelize';
import { sequelize } from '../config/database.js';
import { authenticate, AuthenticatedRequest, hasAdminPermission, requireAdminPermission } from '../middlewares/authMiddleware.js';
import { HttpError } from '../utils/httpError.js';
import { securityEnabled } from '../web/common.js';
import { normalizePhone } from './cards.js';
import { findRoute } from './geo.js';

type Row = Record<string, any>;
type Loai = 'y_te' | 'cuu_ho';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const OPEN = ['PENDING', 'ACCEPTED'];
const MAX_PER_DAY = 3;
const MAX_CANDIDATES = 3;
const WARNING = 'Báo tin cấp cứu sai sự thật có thể bị xử phạt theo quy định.';
const CALL_LINE = 'Bạn vẫn gọi được 115 (y tế) và 112 (cứu nạn).';

const bad = (message: string, code: string, status = 400) => new HttpError(status, message, code);
const q = <T extends Row = Row>(text: string, bind: unknown[] = [], t?: Transaction) =>
  sequelize.query<T>(text, { bind, type: QueryTypes.SELECT, transaction: t });
const run = (text: string, bind: unknown[] = [], t?: Transaction) => sequelize.query(text, { bind, transaction: t });
const handle = (fn: (req: AuthenticatedRequest, res: Response) => Promise<void>) =>
  (req: AuthenticatedRequest, res: Response, next: NextFunction) => { fn(req, res).catch(next); };
const idOf = (v: string) => { if (!UUID.test(v)) throw bad('Không tìm thấy yêu cầu.', 'EMERGENCY_NOT_FOUND', 404); return v; };
const ipOf = (req: AuthenticatedRequest) => String(req.ip || req.socket.remoteAddress || '').slice(0, 64);
const iso = (v: any) => (v ? new Date(v).toISOString() : undefined);

// ---------- cấu hình (biến môi trường chỉ để thử nghiệm không có hiệu lực ở production) ----------
const notProd = () => process.env.NODE_ENV !== 'production';
const envNum = (name: string) => (notProd() && Number.isFinite(Number(process.env[name])) && Number(process.env[name]) > 0 ? Number(process.env[name]) : null);
export const waitMs = () => (envNum('HUGO_EMERGENCY_WAIT_MS') ?? 60_000);
const radiusKm = () => Number(process.env.HUGO_EMERGENCY_RADIUS_KM) > 0 ? Number(process.env.HUGO_EMERGENCY_RADIUS_KM) : 80;
export const demoOn = () => process.env.HUGO_DEMO_POIS !== '0';

// ---------- giới hạn tốc độ riêng cho endpoint gửi và OTP ----------
function limiter(windowMs: number) {
  const hits = new Map<string, { count: number; reset: number }>();
  return (key: string, max: number): boolean => {
    const now = Date.now();
    if (hits.size > 5000) for (const [k, v] of hits) if (v.reset <= now) hits.delete(k);
    const e = hits.get(key);
    if (!e || e.reset <= now) { hits.set(key, { count: 1, reset: now + windowMs }); return true; }
    return ++e.count <= max;
  };
}
const sendHit = limiter(10 * 60_000);
const otpHit = limiter(10 * 60_000);
const writeHit = limiter(60_000);

// ---------- tiện ích địa lý ----------
const toRad = (d: number) => (d * Math.PI) / 180;
export function haversineM(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const dLat = toRad(b.lat - a.lat), dLon = toRad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return Math.round(2 * 6_371_000 * Math.asin(Math.min(1, Math.sqrt(h))));
}
/** Hai khung thô: đất liền + đảo gần bờ, và quần đảo xa. Chặn (0,0), nước ngoài xa, giá trị rác. */
export function inVietnam(lat: unknown, lon: unknown): lat is number {
  if (typeof lat !== 'number' || typeof lon !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lon)) return false;
  return (lat >= 8.0 && lat <= 23.5 && lon >= 102.1 && lon <= 109.6) || (lat >= 6.0 && lat <= 12.5 && lon > 109.6 && lon <= 118.0);
}

// ---------- người dùng ----------
async function ensureEu(userId: string, t?: Transaction): Promise<Row> {
  await run('INSERT INTO hugo_web.emergency_users (user_id) VALUES ($1) ON CONFLICT (user_id) DO NOTHING', [userId], t);
  return (await q('SELECT * FROM hugo_web.emergency_users WHERE user_id = $1', [userId], t))[0];
}
const DAY = `(now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date`;
async function usedToday(userId: string, t?: Transaction): Promise<number> {
  const r = await q(
    `SELECT count(*)::int AS n FROM (SELECT group_id FROM hugo_web.emergency_requests WHERE user_id = $1 AND day_vn = ${DAY}
      GROUP BY group_id HAVING bool_or(status <> 'NO_TAKER')) g`, [userId], t);
  return r[0].n;
}
async function openGroup(userId: string, t?: Transaction): Promise<string | null> {
  const r = await q(`SELECT group_id FROM hugo_web.emergency_requests WHERE user_id = $1 AND status IN ('PENDING','ACCEPTED') ORDER BY created_at DESC LIMIT 1`, [userId], t);
  return r[0]?.group_id ?? null;
}
export function trustOf(eu: Row | undefined, doneCount: number) {
  const fakes = eu?.fake_count ?? 0;
  const score = Math.max(0, Math.min(100, 60 + (eu?.phone_verified_at ? 10 : 0) + Math.min(20, doneCount * 10) - fakes * 50));
  const label = eu?.account_locked_at ? 'Đã khóa' : score >= 75 ? 'Tin cậy' : score >= 45 ? 'Bình thường' : 'Cần thận trọng';
  return { score, label, soLanBaoGia: fakes };
}
async function doneCount(userId: string, t?: Transaction) {
  return (await q(`SELECT count(*)::int AS n FROM hugo_web.emergency_requests WHERE user_id = $1 AND status = 'DONE'`, [userId], t))[0].n as number;
}

// ---------- thông báo (chuông) ----------
async function notifyUsers(userIds: string[], title: string, body: string, href: string, key: string, t: Transaction) {
  for (const userId of userIds) {
    await run(
      `INSERT INTO web_notifications (id, user_id, type, title, body, href, event_key) VALUES ($1, $2, 'BOOKING', $3, $4, $5, $6) ON CONFLICT (event_key) DO NOTHING`,
      [randomUUID(), userId, title.slice(0, 160), body.slice(0, 1000), href, `ai-booking:emg:${key}:${userId}`], t);
  }
}
async function notifyBusiness(businessId: string, title: string, body: string, key: string, t: Transaction) {
  const m = await q(`SELECT user_id FROM business_members WHERE business_id = $1 AND permissions ? 'MANAGE_BOOKINGS'`, [businessId], t);
  await notifyUsers(m.map(x => x.user_id), title, body, '/partner/emergency', key, t);
}
const notifyCustomer = (userId: string, title: string, body: string, key: string, t: Transaction) =>
  notifyUsers([userId], title, body, '/?emergency=1', key, t);

async function event(t: Transaction, groupId: string, requestId: string | null, kind: string, actorKind: string, actorId: string | null, text: string) {
  await run('INSERT INTO hugo_web.emergency_events (group_id, request_id, kind, actor_kind, actor_id, text) VALUES ($1,$2,$3,$4,$5,$6)',
    [groupId, requestId, kind, actorKind, actorId, text.slice(0, 500)], t);
}
const fmtKm = (m: number | null) => (m == null ? '' : m < 1000 ? `${Math.max(10, Math.round(m / 10) * 10)} m` : `${(m / 1000).toFixed(1).replace('.', ',')} km`);

// ---------- chọn cơ sở ----------
interface Cand { businessId: string; name: string; distanceM: number }
async function carMeters(from: { lat: number; lon: number }, to: { lat: number; lon: number }): Promise<number | null> {
  let timer: NodeJS.Timeout | undefined;
  try {
    const r: any = await Promise.race([
      findRoute({ from, to, profile: 'car' }),
      new Promise((_, rej) => { timer = setTimeout(() => rej(new Error('timeout')), 2500); }),
    ]);
    return Number.isFinite(r?.meters) ? r.meters : null;
  } catch { return null; } finally { if (timer) clearTimeout(timer); }
}
export async function pickCandidates(loai: Loai, lat: number, lon: number): Promise<Cand[]> {
  const rows = await q(
    `SELECT b.id, b.name, b.latitude::float AS lat, b.longitude::float AS lon FROM businesses b
      WHERE b.type = $1 AND b.status = 'ACTIVE' AND b.latitude IS NOT NULL AND b.longitude IS NOT NULL
        AND EXISTS (SELECT 1 FROM business_members m WHERE m.business_id = b.id AND m.permissions ? 'MANAGE_BOOKINGS')
        ${demoOn() ? '' : 'AND NOT EXISTS (SELECT 1 FROM hugo_web.demo_pois d WHERE d.business_id = b.id AND d.is_demo)'}`,
    [loai === 'y_te' ? 'medical' : 'rescue']);
  const from = { lat, lon };
  const near = rows.map(r => ({ businessId: r.id as string, name: r.name as string, lat: r.lat as number, lon: r.lon as number, distanceM: haversineM(from, { lat: r.lat, lon: r.lon }) }))
    .filter(r => r.distanceM <= radiusKm() * 1000).sort((a, b) => a.distanceM - b.distanceM).slice(0, MAX_CANDIDATES);
  if (near.length > 1 && process.env.HUGO_EMERGENCY_ROUTING !== '0') {
    const cars = await Promise.all(near.map(n => carMeters(from, n)));
    if (cars.every(c => c !== null)) {
      near.forEach((n, i) => { n.distanceM = cars[i] as number; });
      near.sort((a, b) => a.distanceM - b.distanceM);
    }
  }
  return near.map(n => ({ businessId: n.businessId, name: n.name, distanceM: n.distanceM }));
}

// ---------- trạng thái nhóm / bản xem ----------
export function groupStatus(statuses: string[]): string {
  const has = (s: string) => statuses.includes(s);
  if (has('ACCEPTED')) return 'ACCEPTED';
  if (has('PENDING')) return 'PENDING';
  if (has('DONE')) return 'DONE';
  if (has('FAKE')) return 'FAKE';
  if (has('CANCELLED')) return 'CANCELLED';
  return 'NO_TAKER';
}
const isOpen = (s: string) => OPEN.includes(s);

async function buildView(groupId: string, t?: Transaction) {
  const reqs = await q(`SELECT * FROM hugo_web.emergency_requests WHERE group_id = $1 ORDER BY CASE loai WHEN 'y_te' THEN 0 ELSE 1 END`, [groupId], t);
  if (!reqs.length) return null;
  const cands = await q(
    `SELECT c.*, b.name, b.phone AS bphone FROM hugo_web.emergency_candidates c JOIN businesses b ON b.id = c.business_id
      WHERE c.request_id = ANY($1::uuid[]) ORDER BY c.request_id, c.rank`, [reqs.map(r => r.id)], t);
  const events = await q('SELECT created_at, text FROM hugo_web.emergency_events WHERE group_id = $1 ORDER BY id', [groupId], t);
  const targets = reqs.map(r => {
    const cs = cands.filter(c => c.request_id === r.id);
    const live = cs.find(c => ['ACCEPTED', 'DONE'].includes(c.status)) ?? cs.find(c => c.status === 'SENT')
      ?? [...cs].reverse().find(c => !['QUEUED', 'SKIPPED'].includes(c.status));
    const accepted = ['ACCEPTED', 'DONE'].includes(r.status);
    return {
      requestId: r.id, loai: r.loai, tenCoSo: live?.name ?? '', ...(accepted && live?.bphone ? { soDienThoai: live.bphone } : {}),
      khoangCachM: live?.distance_m ?? null, status: r.status,
      ...(r.accepted_at ? { acceptedAt: iso(r.accepted_at) } : {}), ...(r.eta_min ? { etaPhut: r.eta_min } : {}),
    };
  });
  return {
    id: groupId, groupId, status: groupStatus(reqs.map(r => r.status)), createdAt: iso(reqs[0].created_at), trieuChung: reqs[0].symptoms,
    targets, timeline: events.map(e => ({ at: iso(e.created_at), text: e.text })),
  };
}

async function saveIncident(groupId: string, t: Transaction) {
  const view = await buildView(groupId, t);
  if (!view) return;
  const reqs = await q('SELECT * FROM hugo_web.emergency_requests WHERE group_id = $1 ORDER BY created_at LIMIT 2', [groupId], t);
  const first = reqs[0];
  const transfers = (await q(
    `SELECT count(*)::int AS n FROM hugo_web.emergency_candidates WHERE request_id = ANY($1::uuid[]) AND status IN ('DECLINED','EXPIRED')`, [reqs.map(r => r.id)], t))[0].n;
  const summary = { ma: first.ma, viTri: { lat: first.lat, lon: first.lon, accuracy: first.accuracy }, buocDaLam: first.done_steps, soLanChuyen: transfers, targets: view.targets };
  const loai = reqs.length > 1 ? 'ca_hai' : first.loai;
  await run(
    `INSERT INTO hugo_web.emergency_incidents (group_id, user_id, status, loai, symptoms, summary, opened_at, closed_at, updated_at)
     VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7, CASE WHEN $8::boolean THEN NULL ELSE now() END, now())
     ON CONFLICT (group_id) DO UPDATE SET status = excluded.status, summary = excluded.summary, updated_at = now(),
       closed_at = CASE WHEN $8::boolean THEN NULL ELSE COALESCE(hugo_web.emergency_incidents.closed_at, now()) END`,
    [groupId, first.user_id, view.status, loai, first.symptoms, JSON.stringify(summary), first.created_at, isOpen(view.status)], t);
}

// ---------- gửi / chuyển cơ sở ----------
async function sendToCandidate(t: Transaction, r: Row, c: Row) {
  await run(`UPDATE hugo_web.emergency_candidates SET status = 'SENT', sent_at = now() WHERE id = $1`, [c.id], t);
  await run(`UPDATE hugo_web.emergency_requests SET status = 'PENDING', current_candidate_id = $2, updated_at = now() WHERE id = $1`, [r.id, c.id], t);
  await event(t, r.group_id, r.id, 'SENT', 'SYSTEM', null, `Đã gửi yêu cầu tới ${c.name}${c.distance_m != null ? ` (cách ${fmtKm(c.distance_m)})` : ''}. Chờ cơ sở tiếp nhận.`);
  await notifyBusiness(c.business_id, r.loai === 'y_te' ? 'Yêu cầu cấp cứu mới' : 'Yêu cầu cứu hộ mới',
    `Có ${r.loai === 'y_te' ? 'yêu cầu cấp cứu' : 'yêu cầu cứu hộ'} mới${c.distance_m != null ? `, cách cơ sở ${fmtKm(c.distance_m)}` : ''}. Mở trang Yêu cầu cấp cứu để xử lý.`,
    `${r.id}:${c.id}:SENT`, t);
}
/** Gửi cho ứng viên kế tiếp; hết thì NO_TAKER. */
async function advance(t: Transaction, r: Row) {
  const next = (await q(
    `SELECT c.*, b.name FROM hugo_web.emergency_candidates c JOIN businesses b ON b.id = c.business_id
      WHERE c.request_id = $1 AND c.status = 'QUEUED' ORDER BY c.rank LIMIT 1`, [r.id], t))[0];
  if (next) { await sendToCandidate(t, r, next); return; }
  await run(`UPDATE hugo_web.emergency_requests SET status = 'NO_TAKER', current_candidate_id = NULL, closed_at = now(), updated_at = now() WHERE id = $1`, [r.id], t);
  await event(t, r.group_id, r.id, 'NO_TAKER', 'SYSTEM', null, 'Chưa có cơ sở nào nhận được yêu cầu. Hãy gọi 115 (y tế) hoặc 112 (cứu nạn) ngay.');
  await notifyCustomer(r.user_id, 'Chưa có cơ sở nhận', 'Hãy gọi 115 hoặc 112 ngay.', `${r.id}:NO_TAKER`, t);
}

export interface GroupInput {
  userId: string; loais: Loai[]; ma: string | null; symptoms: string; lat: number; lon: number; accuracy: number | null; phone: string; lang: string | null;
  shareProfile: boolean; sharedInfo: string; device: string | null; ip: string | null; steps: string[]; actor?: 'CUSTOMER' | 'SYSTEM'; origin?: string;
}
/** Tạo nhóm yêu cầu trong transaction `t`. `picked` đã chọn trước (để không giữ transaction trong lúc gọi GraphHopper). */
async function createGroup(t: Transaction, input: GroupInput, picked: Record<Loai, Cand[]>) {
  const groupId = randomUUID();
  const actor = input.actor ?? 'CUSTOMER';
  const requestIds: string[] = [];
  for (const loai of input.loais) {
    const rows = await q(
      `INSERT INTO hugo_web.emergency_requests (group_id, user_id, loai, ma, symptoms, lat, lon, accuracy, phone, lang, share_profile, shared_info, device, ip, done_steps)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15::jsonb) RETURNING *`,
      [groupId, input.userId, loai, input.ma, input.symptoms, input.lat, input.lon, input.accuracy, input.phone, input.lang, input.shareProfile,
        input.sharedInfo, input.device, input.ip, JSON.stringify(input.steps)], t);
    const r = rows[0];
    requestIds.push(r.id);
    const list = picked[loai] ?? [];
    for (let i = 0; i < list.length; i++) {
      await run('INSERT INTO hugo_web.emergency_candidates (request_id, rank, business_id, distance_m) VALUES ($1,$2,$3,$4)', [r.id, i + 1, list[i].businessId, list[i].distanceM], t);
    }
    await event(t, groupId, r.id, 'CREATED', actor, actor === 'CUSTOMER' ? input.userId : null,
      `${actor === 'CUSTOMER' ? 'Bạn' : 'Hệ thống'} đã gửi yêu cầu ${loai === 'y_te' ? 'cấp cứu y tế' : 'cứu hộ'}${input.origin ? ` (${input.origin})` : ''}.`);
    await advance(t, r);
  }
  await saveIncident(groupId, t);
  return { groupId, requestIds };
}

async function pickAll(loais: Loai[], lat: number, lon: number) {
  const out: Record<Loai, Cand[]> = { y_te: [], cuu_ho: [] };
  for (const l of loais) out[l] = await pickCandidates(l, lat, lon);
  return out;
}

/** Cho phần hẹn giờ an toàn (B2): người thân bấm "Gửi yêu cầu cứu hộ" -> chọn đội cứu hộ thử gần vị trí cuối nhất, tạo yêu cầu loại cuu_ho.
 *  Gọi trong transaction `t` của B2. Trả null nếu chưa có vị trí cuối hợp lệ. Không kiểm xác minh SĐT / giới hạn ngày (không phải khách tự gửi). */
export async function createRescueFromSafety(
  payload: { userId: string; lat: number | null; lon: number | null; tenKhach?: string; sdtKhach?: string | null; loTrinh?: string; diDau?: string; veTruoc?: string; pin?: number | null },
  t: Transaction,
): Promise<{ requestId: string; groupId: string; partnerBusinessId: string | null; status: string } | null> {
  if (!inVietnam(payload.lat, payload.lon)) return null;
  const picked = await pickAll(['cuu_ho'], payload.lat as number, payload.lon as number);
  const symptoms = `Hẹn giờ an toàn quá hạn${payload.diDau ? `: ${payload.diDau}` : ''}${payload.loTrinh ? `. Lộ trình: ${payload.loTrinh}` : ''}${payload.veTruoc ? `. Hẹn về trước ${payload.veTruoc}` : ''}${payload.pin != null ? `. Pin ${payload.pin}%` : ''}`.slice(0, 300);
  const phone = (payload.sdtKhach || '').replace(/[^\d+]/g, '').slice(0, 20);
  const { groupId, requestIds } = await createGroup(t, {
    userId: payload.userId, loais: ['cuu_ho'], ma: null, symptoms, lat: payload.lat as number, lon: payload.lon as number, accuracy: null, phone,
    lang: 'vi', shareProfile: false, sharedInfo: '', device: null, ip: null, steps: [], actor: 'SYSTEM', origin: 'người thân gửi từ hẹn giờ an toàn',
  }, picked);
  const r = (await q('SELECT status, (SELECT business_id FROM hugo_web.emergency_candidates WHERE id = current_candidate_id) AS bid FROM hugo_web.emergency_requests WHERE id = $1', [requestIds[0]], t))[0];
  return { requestId: requestIds[0], groupId, partnerBusinessId: r?.bid ?? null, status: r?.status ?? 'NO_TAKER' };
}

async function cancelRequests(t: Transaction, groupId: string, rows: Row[], actorId: string | null) {
  const message = actorId ? 'Bạn báo đã ổn và hủy yêu cầu.' : 'Chuyến đi đã được xác nhận an toàn. Đã đóng yêu cầu cứu hộ.';
  for (const r of rows) {
    const live = await q(`SELECT business_id FROM hugo_web.emergency_candidates WHERE request_id = $1 AND status IN ('SENT','ACCEPTED')`, [r.id], t);
    await run(`UPDATE hugo_web.emergency_requests SET status = 'CANCELLED', closed_at = now(), updated_at = now() WHERE id = $1`, [r.id], t);
    await run(`UPDATE hugo_web.emergency_candidates SET status = CASE WHEN status = 'QUEUED' THEN 'SKIPPED' ELSE 'CANCELLED' END, responded_at = COALESCE(responded_at, now())
                WHERE request_id = $1 AND status IN ('QUEUED','SENT','ACCEPTED')`, [r.id], t);
    await event(t, groupId, r.id, 'CANCELLED', actorId ? 'CUSTOMER' : 'SYSTEM', actorId, message);
    for (const l of live) await notifyBusiness(l.business_id, 'Yêu cầu đã được hủy', message, `${r.id}:CANCELLED`, t);
  }
}

/** Chỉ đóng yêu cầu cứu hộ gắn với chuyến đi, không ảnh hưởng đến yêu cầu khác của khách. */
export async function closeSafetyRescue(t: Transaction, requestId: string, userId: string) {
  const rows = await q(
    "SELECT id, group_id FROM hugo_web.emergency_requests WHERE id = $1 AND user_id = $2 AND loai = 'cuu_ho' AND status IN ('PENDING','ACCEPTED') FOR UPDATE",
    [requestId, userId], t);
  if (!rows.length) return;
  await cancelRequests(t, rows[0].group_id, rows, null);
  await saveIncident(rows[0].group_id, t);
}

// ---------- quét nền ----------
let sweeping = false;
export async function sweepOnce(): Promise<{ expired: number }> {
  if (sweeping) return { expired: 0 };
  sweeping = true;
  let expired = 0;
  try {
    const ms = waitMs();
    const due = await q(
      `SELECT c.id FROM hugo_web.emergency_candidates c JOIN hugo_web.emergency_requests r ON r.id = c.request_id
        WHERE c.status = 'SENT' AND r.status = 'PENDING' AND c.sent_at < now() - ($1::int * interval '1 millisecond')`, [ms]);
    for (const d of due) {
      await sequelize.transaction(async t => {
        const row = (await q(
          `SELECT c.id AS cid, c.request_id, b.name, r.id, r.group_id, r.user_id, r.loai FROM hugo_web.emergency_candidates c
             JOIN hugo_web.emergency_requests r ON r.id = c.request_id JOIN businesses b ON b.id = c.business_id
            WHERE c.id = $1 AND c.status = 'SENT' AND r.status = 'PENDING' FOR UPDATE OF c, r SKIP LOCKED`, [d.id], t))[0];
        if (!row) return;
        await run(`UPDATE hugo_web.emergency_candidates SET status = 'EXPIRED', responded_at = now() WHERE id = $1`, [row.cid], t);
        await event(t, row.group_id, row.id, 'EXPIRED', 'SYSTEM', null, `${row.name} chưa phản hồi sau ${Math.round(ms / 1000)} giây. Tự chuyển cho cơ sở kế bên.`);
        await advance(t, row);
        await saveIncident(row.group_id, t);
        expired++;
      });
    }
    // Yêu cầu PENDING mà không còn ứng viên đang gửi (sự cố giữa chừng): đẩy tiếp.
    const stuck = await q(
      `SELECT r.id FROM hugo_web.emergency_requests r WHERE r.status = 'PENDING' AND r.updated_at < now() - interval '30 seconds'
          AND NOT EXISTS (SELECT 1 FROM hugo_web.emergency_candidates c WHERE c.request_id = r.id AND c.status = 'SENT')`);
    for (const s of stuck) {
      await sequelize.transaction(async t => {
        const r = (await q(`SELECT * FROM hugo_web.emergency_requests WHERE id = $1 AND status = 'PENDING' FOR UPDATE SKIP LOCKED`, [s.id], t))[0];
        if (!r) return;
        await advance(t, r);
        await saveIncident(r.group_id, t);
      });
    }
    // Yêu cầu đã nhận nhưng không ai đóng sau 8 giờ: tự đóng để không khóa tài khoản vĩnh viễn.
    const old = await q(`SELECT id FROM hugo_web.emergency_requests WHERE status = 'ACCEPTED' AND accepted_at < now() - interval '8 hours'`);
    for (const o of old) {
      await sequelize.transaction(async t => {
        const r = (await q(`SELECT * FROM hugo_web.emergency_requests WHERE id = $1 AND status = 'ACCEPTED' FOR UPDATE SKIP LOCKED`, [o.id], t))[0];
        if (!r) return;
        await run(`UPDATE hugo_web.emergency_requests SET status = 'DONE', closed_at = now(), updated_at = now() WHERE id = $1`, [r.id], t);
        await run(`UPDATE hugo_web.emergency_candidates SET status = 'DONE' WHERE request_id = $1 AND status = 'ACCEPTED'`, [r.id], t);
        await event(t, r.group_id, r.id, 'AUTO_DONE', 'SYSTEM', null, 'Yêu cầu tự đóng sau 8 giờ.');
        await saveIncident(r.group_id, t);
      });
    }
  } finally { sweeping = false; }
  return { expired };
}
let timer: NodeJS.Timeout | null = null;
export function startEmergencySweeper() {
  if (timer) return;
  const every = envNum('HUGO_EMERGENCY_SWEEP_MS') ?? 5000;
  timer = setInterval(() => { sweepOnce().catch(e => console.warn('[emergency-sweep] lỗi:', e?.name)); }, every);
  timer.unref();
}
export function stopEmergencySweeper() { if (timer) clearInterval(timer); timer = null; }
if (process.env.HUGO_EMERGENCY_SWEEP !== '0' && process.env.NODE_ENV !== 'test') startEmergencySweeper();

// ---------- routes ----------
const router = Router();
const E = '/emergency';

router.get(`${E}/me`, authenticate, handle(async (req, res) => {
  const userId = req.user!.id;
  const eu = await ensureEu(userId);
  res.json({
    ok: true, phoneVerified: !!eu.phone_verified_at, emergencyLocked: !!eu.emergency_locked_at, accountLocked: !!eu.account_locked_at,
    openRequestId: await openGroup(userId), usedToday: await usedToday(userId), maxPerDay: MAX_PER_DAY,
    trust: (({ score, label }) => ({ score, label }))(trustOf(eu, await doneCount(userId))),
    consentShare: { enabled: !!eu.consent_share, ...(eu.age_or_conditions ? { ageOrConditions: eu.age_or_conditions } : {}) },
    contacts: eu.contacts ?? [],
  });
}));

const cleanText = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, max) : '');

router.post(`${E}/verify-phone/start`, authenticate, handle(async (req, res) => {
  if (!notProd()) throw bad('Chưa có dịch vụ SMS thật nên chưa xác minh được số điện thoại. Bạn vẫn gọi được 115 / 112.', 'OTP_UNAVAILABLE', 503);
  const userId = req.user!.id;
  if (!otpHit(`otp:${userId}`, 5)) throw bad('Bạn yêu cầu mã quá nhiều lần. Đợi vài phút rồi thử lại.', 'OTP_RATE_LIMIT', 429);
  let phone: string;
  try { phone = normalizePhone(req.body?.phone); } catch { throw bad('Số điện thoại chưa đúng. Ví dụ: 0912345678.', 'PHONE_INVALID'); }
  await ensureEu(userId);
  const otp = '123456';
  await run(
    `INSERT INTO hugo_web.emergency_otps (user_id, phone, code_hash, expires_at, attempts) VALUES ($1,$2,$3, now() + interval '10 minutes', 0)
     ON CONFLICT (user_id) DO UPDATE SET phone = excluded.phone, code_hash = excluded.code_hash, expires_at = excluded.expires_at, attempts = 0, created_at = now()`,
    [userId, phone, createHash('sha256').update(`${userId}:${phone}:${otp}`).digest('hex')]);
  res.json({ ok: true, devOtp: otp, warning: 'OTP GIẢ LẬP – chỉ dùng khi phát triển', expiresInSec: 600 });
}));

router.post(`${E}/verify-phone/confirm`, authenticate, handle(async (req, res) => {
  if (!notProd()) throw bad('Chưa có dịch vụ SMS thật.', 'OTP_UNAVAILABLE', 503);
  const userId = req.user!.id;
  let phone: string;
  try { phone = normalizePhone(req.body?.phone); } catch { throw bad('Số điện thoại chưa đúng.', 'PHONE_INVALID'); }
  const otp = typeof req.body?.otp === 'string' ? req.body.otp.trim() : '';
  await sequelize.transaction(async t => {
    const row = (await q('SELECT * FROM hugo_web.emergency_otps WHERE user_id = $1 FOR UPDATE', [userId], t))[0];
    if (!row || new Date(row.expires_at).getTime() < Date.now()) throw bad('Mã đã hết hạn. Hãy lấy mã mới.', 'OTP_EXPIRED');
    if (row.attempts >= 5) throw bad('Nhập sai quá nhiều lần. Hãy lấy mã mới.', 'OTP_LOCKED', 429);
    const ok = row.phone === phone && row.code_hash === createHash('sha256').update(`${userId}:${phone}:${otp}`).digest('hex');
    if (!ok) {
      await run('UPDATE hugo_web.emergency_otps SET attempts = attempts + 1 WHERE user_id = $1', [userId], t);
      // Ghi nhận lần sai rồi mới báo lỗi: dùng sentinel để transaction vẫn commit.
      throw Object.assign(bad('Mã chưa đúng.', 'OTP_WRONG'), { commit: true });
    }
    await run('DELETE FROM hugo_web.emergency_otps WHERE user_id = $1', [userId], t);
    await run(`INSERT INTO hugo_web.emergency_users (user_id, phone, phone_verified_at) VALUES ($1,$2,now())
               ON CONFLICT (user_id) DO UPDATE SET phone = excluded.phone, phone_verified_at = now(), updated_at = now()`, [userId, phone], t);
  }).catch(async (e: any) => {
    if (e?.commit) { await run('UPDATE hugo_web.emergency_otps SET attempts = attempts + 1 WHERE user_id = $1', [userId]); }
    throw e;
  });
  res.json({ ok: true });
}));

router.put(`${E}/profile`, authenticate, handle(async (req, res) => {
  const userId = req.user!.id;
  const cs = req.body?.consentShare;
  if (cs !== undefined && (typeof cs !== 'object' || cs === null || typeof cs.enabled !== 'boolean')) throw bad('Mục đồng ý chia sẻ không hợp lệ.', 'PROFILE_INVALID');
  let contacts: Row[] | undefined;
  if (req.body?.contacts !== undefined) {
    if (!Array.isArray(req.body.contacts) || req.body.contacts.length > 5) throw bad('Tối đa 5 người liên hệ khẩn cấp.', 'PROFILE_INVALID');
    contacts = req.body.contacts.map((c: any) => {
      let sdt: string;
      try { sdt = normalizePhone(c?.sdt); } catch { throw bad('Số điện thoại người liên hệ chưa đúng.', 'CONTACT_INVALID'); }
      const ten = cleanText(c?.ten, 80);
      if (!ten) throw bad('Người liên hệ cần có tên.', 'CONTACT_INVALID');
      return { ten, sdt, quanHe: cleanText(c?.quanHe, 40), dongY: c?.dongY === true };
    });
  }
  const eu = await ensureEu(userId);
  const enabled = cs ? cs.enabled : !!eu.consent_share;
  const info = cs ? (enabled ? cleanText(cs.ageOrConditions, 300) : '') : eu.age_or_conditions;
  const saved = (await q(
    `UPDATE hugo_web.emergency_users SET consent_share = $2, age_or_conditions = $3, contacts = $4::jsonb, updated_at = now() WHERE user_id = $1 RETURNING consent_share, age_or_conditions, contacts`,
    [userId, enabled, info, JSON.stringify(contacts ?? eu.contacts ?? [])]))[0];
  res.json({ ok: true, consentShare: { enabled: saved.consent_share, ...(saved.age_or_conditions ? { ageOrConditions: saved.age_or_conditions } : {}) }, contacts: saved.contacts });
}));

function parseSend(b: any) {
  if (!b || typeof b !== 'object' || Array.isArray(b)) throw bad('Dữ liệu không hợp lệ.', 'EMERGENCY_INVALID');
  if (!['y_te', 'cuu_ho', 'ca_hai'].includes(b.loai)) throw bad('Loại yêu cầu không hợp lệ.', 'EMERGENCY_INVALID');
  if (!inVietnam(b.lat, b.lon)) throw bad(`Cần vị trí GPS hợp lệ (trong Việt Nam) để gửi yêu cầu tới cơ sở. ${CALL_LINE}`, 'GPS_REQUIRED');
  if (b.xacNhanVuot !== true) throw bad('Cần vuốt để xác nhận trước khi gửi.', 'CONFIRM_REQUIRED');
  const steps = Array.isArray(b.buocDaLam) ? b.buocDaLam.slice(0, 40).map((s: unknown) => cleanText(s, 200)).filter(Boolean) : [];
  return {
    loai: b.loai as 'y_te' | 'cuu_ho' | 'ca_hai',
    ma: typeof b.ma === 'string' && /^[a-z0-9_]{1,40}$/.test(b.ma) ? b.ma : null,
    symptoms: cleanText(b.trieuChung, 300),
    lat: b.lat as number, lon: b.lon as number,
    accuracy: typeof b.accuracy === 'number' && Number.isFinite(b.accuracy) && b.accuracy >= 0 && b.accuracy < 1e6 ? b.accuracy : null,
    lang: cleanText(b.ngonNgu, 10) || null,
    shareProfile: b.shareProfile === true,
    device: cleanText(b.thietBi, 120) || null,
    steps,
  };
}

router.post(`${E}/requests`, authenticate, handle(async (req, res) => {
  const user = req.user!, ip = ipOf(req);
  if (!sendHit(`u:${user.id}`, envNum('HUGO_EMERGENCY_SEND_RATE') ?? 6) || !sendHit(`ip:${ip}`, envNum('HUGO_EMERGENCY_SEND_RATE_IP') ?? 20)) {
    throw bad(`Bạn thao tác quá nhanh. Đợi một chút rồi thử lại. ${CALL_LINE}`, 'EMERGENCY_RATE_LIMIT', 429);
  }
  const eu = await ensureEu(user.id);
  if (eu.account_locked_at) throw bad(`Tài khoản đã bị khóa chức năng gửi cấp cứu do báo tin sai. ${CALL_LINE}`, 'ACCOUNT_LOCKED', 403);
  if (eu.emergency_locked_at) throw bad(`Chức năng gửi yêu cầu tới cơ sở của tài khoản này đang bị khóa vì từng bị báo tin không đúng. ${CALL_LINE}`, 'EMERGENCY_LOCKED', 403);
  if (!eu.phone_verified_at) throw bad(`Cần xác minh số điện thoại trước khi gửi yêu cầu tới cơ sở. ${CALL_LINE}`, 'PHONE_NOT_VERIFIED', 403);
  const input = parseSend(req.body);
  if (input.device) {
    const blocked = await q(`SELECT 1 FROM hugo_web.emergency_blocks WHERE device = $1 AND kind = 'ACCOUNT' AND lifted_at IS NULL LIMIT 1`, [input.device]);
    if (blocked.length) throw bad(`Thiết bị này đã bị khóa chức năng gửi cấp cứu. ${CALL_LINE}`, 'ACCOUNT_LOCKED', 403);
  }
  if (typeof req.body.phone === 'string' && req.body.phone.trim()) {
    let given: string | null = null;
    try { given = normalizePhone(req.body.phone); } catch { given = null; }
    if (given !== eu.phone) throw bad('Số điện thoại không trùng số đã xác minh.', 'PHONE_MISMATCH');
  }
  // Báo trước để trả lỗi sớm; kiểm lại có khóa trong transaction.
  if (await openGroup(user.id)) throw bad('Bạn đang có một yêu cầu đang mở. Hãy xem trạng thái hoặc hủy trước khi gửi yêu cầu mới.', 'OPEN_REQUEST_EXISTS', 409);
  if (await usedToday(user.id) >= MAX_PER_DAY) throw bad(`Bạn đã dùng hết ${MAX_PER_DAY} lần gửi trong ngày. ${CALL_LINE}`, 'over_limit', 429);

  const loais: Loai[] = input.loai === 'ca_hai' ? ['y_te', 'cuu_ho'] : [input.loai];
  const picked = await pickAll(loais, input.lat, input.lon);
  const sharedInfo = input.shareProfile && eu.consent_share ? eu.age_or_conditions : '';
  const view = await sequelize.transaction(async t => {
    await q('SELECT pg_advisory_xact_lock(hashtext($1))', [`hugo-emergency:${user.id}`], t);
    if (await openGroup(user.id, t)) throw bad('Bạn đang có một yêu cầu đang mở.', 'OPEN_REQUEST_EXISTS', 409);
    if (await usedToday(user.id, t) >= MAX_PER_DAY) throw bad(`Bạn đã dùng hết ${MAX_PER_DAY} lần gửi trong ngày. ${CALL_LINE}`, 'over_limit', 429);
    const { groupId } = await createGroup(t, {
      userId: user.id, loais, ma: input.ma, symptoms: input.symptoms, lat: input.lat, lon: input.lon, accuracy: input.accuracy, phone: eu.phone, lang: input.lang,
      shareProfile: input.shareProfile && !!eu.consent_share, sharedInfo, device: input.device, ip, steps: input.steps,
    }, picked);
    return buildView(groupId, t);
  });
  res.status(201).json({ ok: true, id: view!.id, groupId: view!.groupId, status: view!.status, warning: WARNING, targets: view!.targets });
}));

async function resolveGroup(param: string, userId: string): Promise<string> {
  const id = idOf(param);
  const r = await q('SELECT group_id FROM hugo_web.emergency_requests WHERE (group_id = $1 OR id = $1) AND user_id = $2 LIMIT 1', [id, userId]);
  if (!r[0]) throw bad('Không tìm thấy yêu cầu.', 'EMERGENCY_NOT_FOUND', 404);
  return r[0].group_id;
}

router.get(`${E}/requests/mine/open`, authenticate, handle(async (req, res) => {
  const g = await openGroup(req.user!.id);
  const view = g ? await buildView(g) : null;
  res.json(view ? { ok: true, ...view } : { ok: true, request: null });
}));

router.get(`${E}/requests/:id`, authenticate, handle(async (req, res) => {
  const view = await buildView(await resolveGroup(String(req.params.id), req.user!.id));
  res.json({ ok: true, ...view });
}));

router.post(`${E}/requests/:id/cancel`, authenticate, handle(async (req, res) => {
  if (!writeHit(`w:${req.user!.id}`, 30)) throw bad('Bạn thao tác hơi nhanh.', 'EMERGENCY_RATE_LIMIT', 429);
  const groupId = await resolveGroup(String(req.params.id), req.user!.id);
  await sequelize.transaction(async t => {
    const rows = await q(`SELECT * FROM hugo_web.emergency_requests WHERE group_id = $1 AND user_id = $2 AND status IN ('PENDING','ACCEPTED') FOR UPDATE`, [groupId, req.user!.id], t);
    await cancelRequests(t, groupId, rows, req.user!.id);
    await saveIncident(groupId, t);
  });
  res.json({ ok: true, status: (await buildView(groupId))?.status });
}));

router.post(`${E}/requests/:id/checkin`, authenticate, handle(async (req, res) => {
  if (!writeHit(`c:${req.user!.id}`, 30)) throw bad('Bạn thao tác hơi nhanh.', 'EMERGENCY_RATE_LIMIT', 429);
  if (!inVietnam(req.body?.lat, req.body?.lon)) throw bad('Vị trí không hợp lệ.', 'GPS_REQUIRED');
  const groupId = await resolveGroup(String(req.params.id), req.user!.id);
  const n = await q(`UPDATE hugo_web.emergency_requests SET lat = $3, lon = $4, updated_at = now() WHERE group_id = $1 AND user_id = $2 AND status IN ('PENDING','ACCEPTED') RETURNING id`,
    [groupId, req.user!.id, req.body.lat, req.body.lon]);
  res.json({ ok: true, updated: n.length });
}));

async function incidentOf(groupId: string) {
  const view = await buildView(groupId);
  if (!view) return null;
  const reqs = await q(`SELECT r.*, u.full_name FROM hugo_web.emergency_requests r JOIN users u ON u.id = r.user_id WHERE r.group_id = $1 ORDER BY r.created_at`, [groupId]);
  const first = reqs[0];
  const cands = await q(
    `SELECT c.request_id, c.rank, c.status, c.distance_m, c.sent_at, c.responded_at, b.name FROM hugo_web.emergency_candidates c JOIN businesses b ON b.id = c.business_id
      WHERE c.request_id = ANY($1::uuid[]) AND c.status NOT IN ('QUEUED','SKIPPED') ORDER BY c.request_id, c.rank`, [reqs.map(r => r.id)]);
  const inc = (await q('SELECT closed_at FROM hugo_web.emergency_incidents WHERE group_id = $1', [groupId]))[0];
  return {
    ok: true, id: groupId, groupId, createdAt: view.createdAt, closedAt: iso(inc?.closed_at) ?? null, ketQua: view.status,
    loai: reqs.length > 1 ? 'ca_hai' : first.loai, ma: first.ma, trieuChung: first.symptoms,
    viTri: { lat: first.lat, lon: first.lon, accuracy: first.accuracy }, buocDaLam: first.done_steps,
    nguoiGui: { ten: first.full_name, sdt: first.phone }, ...(first.share_profile && first.shared_info ? { thongTinChiaSe: first.shared_info } : {}),
    cacLanChuyen: cands.map(c => ({ requestId: c.request_id, tenCoSo: c.name, khoangCachM: c.distance_m, status: c.status, guiLuc: iso(c.sent_at), phanHoiLuc: iso(c.responded_at) })),
    targets: view.targets, timeline: view.timeline,
  };
}

router.get(`${E}/requests/:id/incident`, authenticate, handle(async (req, res) => {
  const id = idOf(String(req.params.id)), user = req.user!;
  const r = (await q('SELECT group_id, user_id FROM hugo_web.emergency_requests WHERE group_id = $1 OR id = $1 LIMIT 1', [id]))[0];
  if (!r) throw bad('Không tìm thấy yêu cầu.', 'EMERGENCY_NOT_FOUND', 404);
  let allowed = r.user_id === user.id;
  if (!allowed) allowed = user.roles.includes('SUPER_ADMIN') || await hasAdminPermission(user, 'MANAGE_BOOKINGS');
  if (!allowed) {
    const m = await q(
      `SELECT 1 FROM hugo_web.emergency_candidates c JOIN hugo_web.emergency_requests x ON x.id = c.request_id
         JOIN business_members m ON m.business_id = c.business_id AND m.user_id = $2 AND m.permissions ? 'MANAGE_BOOKINGS'
        WHERE x.group_id = $1 AND c.status IN ('SENT','ACCEPTED','DONE','FAKE') LIMIT 1`, [r.group_id, user.id]);
    allowed = m.length > 0;
  }
  if (!allowed) throw bad('Không tìm thấy yêu cầu.', 'EMERGENCY_NOT_FOUND', 404);
  res.json(await incidentOf(r.group_id));
}));

// ---------- phía cơ sở / đội cứu hộ ----------
const MEMBER = `JOIN business_members m ON m.business_id = c.business_id AND m.user_id = $1 AND m.permissions ? 'MANAGE_BOOKINGS'`;
const effective = (cs: string, rs: string) => (cs === 'SENT' ? rs : cs === 'ACCEPTED' ? rs : cs);
const REVEAL = ['PENDING', 'ACCEPTED', 'DONE', 'FAKE'];
const age = (s: string) => { const m = /(\d{1,3})\s*tuổi/i.exec(s || ''); return m ? Number(m[1]) : undefined; };

router.get('/partner/emergency-requests', authenticate, handle(async (req, res) => {
  const want = typeof req.query.status === 'string' && req.query.status ? req.query.status.toUpperCase().split(',').map(s => s.trim()) : null;
  const rows = await q(
    `SELECT r.id, r.group_id, r.loai, r.status AS rstatus, r.created_at, r.accepted_at, r.symptoms, r.lat, r.lon, r.eta_min, r.partner_note, r.share_profile, r.shared_info,
            r.done_steps, r.user_id, r.phone, c.status AS cstatus, c.distance_m, c.business_id, b.name AS bname, b.latitude::float AS blat, b.longitude::float AS blon,
            u.full_name, eu.fake_count, eu.phone_verified_at, eu.account_locked_at,
            (SELECT count(*)::int FROM hugo_web.emergency_requests x WHERE x.user_id = r.user_id AND x.status = 'DONE') AS done_n
       FROM hugo_web.emergency_candidates c JOIN hugo_web.emergency_requests r ON r.id = c.request_id JOIN businesses b ON b.id = c.business_id
       ${MEMBER} JOIN users u ON u.id = r.user_id LEFT JOIN hugo_web.emergency_users eu ON eu.user_id = r.user_id
      WHERE c.status NOT IN ('QUEUED','SKIPPED')
      ORDER BY (c.status = 'SENT' AND r.status = 'PENDING') DESC, r.created_at DESC LIMIT 200`, [req.user!.id]);
  const groups = [...new Set(rows.map(r => r.group_id))];
  const mates = groups.length ? await q(
    `SELECT r.id, r.group_id, r.loai, r.status,
            (SELECT b.name FROM hugo_web.emergency_candidates c JOIN businesses b ON b.id = c.business_id WHERE c.request_id = r.id AND c.status NOT IN ('QUEUED','SKIPPED')
              ORDER BY (c.status IN ('SENT','ACCEPTED','DONE')) DESC, c.rank DESC LIMIT 1) AS ten
       FROM hugo_web.emergency_requests r WHERE r.group_id = ANY($1::uuid[])`, [groups]) : [];
  const events = groups.length ? await q('SELECT group_id, created_at, text FROM hugo_web.emergency_events WHERE group_id = ANY($1::uuid[]) ORDER BY id', [groups]) : [];
  const out = rows.map(r => {
    const eff = effective(r.cstatus, r.rstatus);
    const reveal = REVEAL.includes(eff);
    const trust = trustOf({ fake_count: r.fake_count ?? 0, phone_verified_at: r.phone_verified_at, account_locked_at: r.account_locked_at }, r.done_n);
    const shared = r.share_profile && r.shared_info ? r.shared_info : '';
    return {
      id: r.id, groupId: r.group_id, loai: r.loai, status: eff, createdAt: iso(r.created_at), ...(r.accepted_at ? { acceptedAt: iso(r.accepted_at) } : {}),
      trieuChung: r.symptoms, lat: reveal ? r.lat : Math.round(r.lat * 100) / 100, lon: reveal ? r.lon : Math.round(r.lon * 100) / 100,
      khoangCachM: r.distance_m, ...(r.eta_min ? { etaPhut: r.eta_min } : {}), ghiChu: r.partner_note,
      nguoiGui: { ten: r.full_name, sdt: reveal ? r.phone : '', trust },
      ...(shared ? { benhNen: shared, ...(age(shared) !== undefined ? { tuoi: age(shared) } : {}) } : {}),
      buocDaLam: r.done_steps, coSo: { ten: r.bname, lat: r.blat, lon: r.blon },
      bonCungNhom: mates.filter(x => x.group_id === r.group_id && x.id !== r.id).map(x => ({ loai: x.loai, tenCoSo: x.ten ?? '', status: x.status })),
      timeline: events.filter(e => e.group_id === r.group_id).slice(-20).map(e => ({ at: iso(e.created_at), text: e.text })),
    };
  }).filter(x => !want || want.includes(x.status));
  res.json({ ok: true, success: true, data: out });
}));

/** Lấy dòng của yêu cầu mà người dùng (đối tác) được phép xử lý, khóa dòng để đổi trạng thái. */
async function partnerRow(t: Transaction, requestId: string, userId: string, statuses: string[]) {
  const row = (await q(
    `SELECT r.*, c.id AS cid, c.status AS cstatus, c.business_id, c.distance_m, b.name AS bname FROM hugo_web.emergency_candidates c
       JOIN hugo_web.emergency_requests r ON r.id = c.request_id JOIN businesses b ON b.id = c.business_id ${MEMBER.replace('$1', '$2')}
      WHERE r.id = $1 AND c.status = ANY($3::text[]) ORDER BY c.rank DESC LIMIT 1 FOR UPDATE OF r, c`, [requestId, userId, statuses], t))[0];
  if (row) return row;
  const any = (await q(`SELECT 1 FROM hugo_web.emergency_candidates c ${MEMBER} WHERE c.request_id = $2 AND c.status NOT IN ('QUEUED','SKIPPED') LIMIT 1`, [userId, requestId], t))[0];
  if (any) throw bad('Yêu cầu này đã chuyển cho cơ sở khác hoặc đã đóng.', 'EMERGENCY_STATE', 409);
  throw bad('Không tìm thấy yêu cầu.', 'EMERGENCY_NOT_FOUND', 404);
}
const note500 = (v: unknown) => { const s = cleanText(v, 501); if (s.length > 500) throw bad('Ghi chú tối đa 500 ký tự.', 'NOTE_TOO_LONG'); return s; };

router.post('/partner/emergency-requests/:id/decision', authenticate, handle(async (req, res) => {
  const id = idOf(String(req.params.id)), userId = req.user!.id;
  const action = req.body?.action;
  if (!['accept', 'decline', 'fake'].includes(action)) throw bad('Chọn Tiếp nhận, Không nhận được hoặc Báo giả.', 'DECISION_INVALID');
  const ghiChu = note500(req.body?.ghiChu);
  let eta: number | null = null;
  if (req.body?.etaPhut !== undefined && req.body?.etaPhut !== null) {
    if (!Number.isInteger(req.body.etaPhut) || req.body.etaPhut < 1 || req.body.etaPhut > 720) throw bad('Thời gian đến cần từ 1 đến 720 phút.', 'DECISION_INVALID');
    eta = req.body.etaPhut;
  }
  const status = await sequelize.transaction(async t => {
    if (action === 'fake') {
      const [group] = await q('SELECT group_id FROM hugo_web.emergency_requests WHERE id = $1', [id], t);
      if (group) await q('SELECT pg_advisory_xact_lock(hashtext($1))', ['emergency-fake:' + group.group_id], t);
    }
    const r = await partnerRow(t, id, userId, action === 'fake' ? ['SENT', 'ACCEPTED'] : ['SENT']);
    if (!['PENDING', 'ACCEPTED'].includes(r.status) || (action !== 'fake' && r.status !== 'PENDING')) throw bad('Yêu cầu này không còn ở trạng thái chờ.', 'EMERGENCY_STATE', 409);
    if (action === 'accept') {
      await run(`UPDATE hugo_web.emergency_candidates SET status = 'ACCEPTED', responded_at = now(), partner_user_id = $2 WHERE id = $1`, [r.cid, userId], t);
      await run(`UPDATE hugo_web.emergency_candidates SET status = 'SKIPPED' WHERE request_id = $1 AND status = 'QUEUED'`, [r.id], t);
      await run(`UPDATE hugo_web.emergency_requests SET status = 'ACCEPTED', accepted_at = now(), eta_min = $2, partner_note = CASE WHEN $3 <> '' THEN $3 ELSE partner_note END, updated_at = now() WHERE id = $1`, [r.id, eta, ghiChu], t);
      await event(t, r.group_id, r.id, 'ACCEPTED', 'PARTNER', userId, `${r.bname} đã tiếp nhận – đang đến${eta ? ` (khoảng ${eta} phút)` : ''}.`);
      await notifyCustomer(r.user_id, 'Đã có cơ sở tiếp nhận', `${r.bname} đã tiếp nhận và đang đến${eta ? ` (khoảng ${eta} phút)` : ''}. Vẫn gọi 115 / 112 nếu nguy cấp.`, `${r.id}:ACCEPTED`, t);
    } else if (action === 'decline') {
      await run(`UPDATE hugo_web.emergency_candidates SET status = 'DECLINED', responded_at = now(), partner_user_id = $2 WHERE id = $1`, [r.cid, userId], t);
      await event(t, r.group_id, r.id, 'DECLINED', 'PARTNER', userId, `${r.bname} không nhận được. Tự chuyển cho cơ sở kế bên.`);
      await advance(t, r);
    } else {
      await run(`UPDATE hugo_web.emergency_candidates SET status = 'FAKE', responded_at = now(), partner_user_id = $2 WHERE id = $1`, [r.cid, userId], t);
      await run(`UPDATE hugo_web.emergency_candidates SET status = CASE WHEN status = 'QUEUED' THEN 'SKIPPED' ELSE status END WHERE request_id = $1`, [r.id], t);
      await run(`UPDATE hugo_web.emergency_requests SET status = 'FAKE', closed_at = now(), partner_note = CASE WHEN $2 <> '' THEN $2 ELSE partner_note END, updated_at = now() WHERE id = $1`, [r.id, ghiChu], t);
      await event(t, r.group_id, r.id, 'FAKE', 'PARTNER', userId, 'Cơ sở báo đây là yêu cầu không đúng sự thật. Chức năng gửi cấp cứu của tài khoản bị khóa.');
      const [priorFake] = await q("SELECT 1 FROM hugo_web.emergency_requests WHERE group_id = $1 AND id <> $2 AND status = 'FAKE' LIMIT 1", [r.group_id, r.id], t);
      if (!priorFake) await applyFake(t, r);
    }
    await saveIncident(r.group_id, t);
    return (await q('SELECT status FROM hugo_web.emergency_requests WHERE id = $1', [r.id], t))[0].status as string;
  });
  res.json({ ok: true, success: true, status });
}));

/** Báo giả: lần 1 khóa cấp cứu, lần 2 khóa tài khoản. Lưu tài khoản, thiết bị, IP, lý do, thời điểm. */
async function applyFake(t: Transaction, r: Row) {
  await ensureEu(r.user_id, t);
  const eu = (await q(
    `UPDATE hugo_web.emergency_users SET fake_count = fake_count + 1, emergency_locked_at = COALESCE(emergency_locked_at, now()),
       emergency_lock_reason = 'Bị cơ sở báo yêu cầu không đúng sự thật', updated_at = now() WHERE user_id = $1 RETURNING fake_count`, [r.user_id], t))[0];
  await run(`INSERT INTO hugo_web.emergency_blocks (user_id, kind, reason, device, ip, request_id) VALUES ($1,'EMERGENCY','Cơ sở báo giả lần ' || $2::text,$3,$4,$5)`,
    [r.user_id, eu.fake_count, r.device, r.ip, r.id], t);
  if (eu.fake_count >= 2) {
    await run(`UPDATE hugo_web.emergency_users SET account_locked_at = COALESCE(account_locked_at, now()) WHERE user_id = $1`, [r.user_id], t);
    await run(`INSERT INTO hugo_web.emergency_blocks (user_id, kind, reason, device, ip, request_id) VALUES ($1,'ACCOUNT','Báo giả lần 2: khóa tài khoản',$2,$3,$4)`, [r.user_id, r.device, r.ip, r.id], t);
    if (securityEnabled()) {
      await run(`INSERT INTO web_account_security (user_id, status, status_reason) VALUES ($1,'SUSPENDED','Báo tin cấp cứu sai sự thật nhiều lần')
                 ON CONFLICT (user_id) DO UPDATE SET status = 'SUSPENDED', status_reason = excluded.status_reason, token_version = web_account_security.token_version + 1, version = web_account_security.version + 1, updated_at = now()`, [r.user_id], t);
    }
  }
}

router.post('/partner/emergency-requests/:id/note', authenticate, handle(async (req, res) => {
  const id = idOf(String(req.params.id));
  const ghiChu = note500(req.body?.ghiChu);
  await sequelize.transaction(async t => {
    const r = await partnerRow(t, id, req.user!.id, ['SENT', 'ACCEPTED', 'DONE']);
    await run('UPDATE hugo_web.emergency_requests SET partner_note = $2, updated_at = now() WHERE id = $1', [r.id, ghiChu], t);
    await event(t, r.group_id, r.id, 'NOTE', 'PARTNER', req.user!.id, `${r.bname} đã cập nhật ghi chú xử lý.`);
  });
  res.json({ ok: true, success: true });
}));

router.post('/partner/emergency-requests/:id/done', authenticate, handle(async (req, res) => {
  const id = idOf(String(req.params.id));
  await sequelize.transaction(async t => {
    const r = await partnerRow(t, id, req.user!.id, ['ACCEPTED']);
    if (r.status !== 'ACCEPTED') throw bad('Chỉ đóng được yêu cầu đã tiếp nhận.', 'EMERGENCY_STATE', 409);
    await run(`UPDATE hugo_web.emergency_requests SET status = 'DONE', closed_at = now(), updated_at = now() WHERE id = $1`, [r.id], t);
    await run(`UPDATE hugo_web.emergency_candidates SET status = 'DONE' WHERE id = $1`, [r.cid], t);
    await event(t, r.group_id, r.id, 'DONE', 'PARTNER', req.user!.id, `${r.bname} đã hoàn tất xử lý.`);
    await notifyCustomer(r.user_id, 'Yêu cầu đã hoàn tất', `${r.bname} đã hoàn tất xử lý yêu cầu của bạn.`, `${r.id}:DONE`, t);
    await saveIncident(r.group_id, t);
  });
  res.json({ ok: true, success: true });
}));

router.get('/partner/emergency-stats', authenticate, handle(async (req, res) => {
  const s = (await q(
    `SELECT count(*)::int AS tong,
            count(*) FILTER (WHERE c.status = 'SENT' AND r.status = 'PENDING')::int AS moi,
            count(*) FILTER (WHERE c.status = 'ACCEPTED' AND r.status = 'ACCEPTED')::int AS dang_den,
            count(*) FILTER (WHERE c.status = 'DONE')::int AS xong,
            count(*) FILTER (WHERE c.status = 'FAKE')::int AS bao_gia,
            count(*) FILTER (WHERE c.status = 'DECLINED')::int AS tu_choi,
            count(*) FILTER (WHERE c.status = 'EXPIRED')::int AS het_han,
            avg(extract(epoch FROM (c.responded_at - c.sent_at))) FILTER (WHERE c.status IN ('ACCEPTED','DONE')) AS avg_s
       FROM hugo_web.emergency_candidates c JOIN hugo_web.emergency_requests r ON r.id = c.request_id ${MEMBER}
      WHERE c.status NOT IN ('QUEUED','SKIPPED')`, [req.user!.id]))[0];
  res.json({ ok: true, success: true, data: {
    tongYeuCau: s.tong, moi: s.moi, dangDen: s.dang_den, hoanThanh: s.xong, baoGia: s.bao_gia, tuChoi: s.tu_choi, hetHan: s.het_han,
    thoiGianTiepNhanTBGiay: s.avg_s === null ? null : Math.round(Number(s.avg_s)),
  } });
}));

// ---------- admin ----------
const admin = [authenticate, requireAdminPermission('MANAGE_BOOKINGS')];
const camel = (row: Row) => {
  const out: Row = { ...row };
  for (const [k, v] of Object.entries(row)) { const c = k.replace(/_([a-z])/g, (_m, x) => x.toUpperCase()); if (!(c in out)) out[c] = v; }
  return out;
};

router.get('/admin/emergency/incidents', ...admin, handle(async (req, res) => {
  const want = typeof req.query.status === 'string' && req.query.status ? req.query.status.toUpperCase().split(',').map(s => s.trim()) : null;
  const rows = await q(
    `SELECT i.group_id, i.status, i.loai, i.symptoms, i.summary, i.opened_at, i.closed_at, u.full_name,
            (SELECT phone FROM hugo_web.emergency_requests x WHERE x.group_id = i.group_id LIMIT 1) AS phone
       FROM hugo_web.emergency_incidents i JOIN users u ON u.id = i.user_id
      WHERE ($1::text[] IS NULL OR i.status = ANY($1::text[])) ORDER BY i.opened_at DESC LIMIT 300`, [want]);
  res.json({ ok: true, success: true, data: rows.map(r => ({
    id: r.group_id, groupId: r.group_id, loai: r.loai, status: r.status, createdAt: iso(r.opened_at), closedAt: iso(r.closed_at) ?? null, trieuChung: r.symptoms,
    tenCoSo: ((r.summary?.targets ?? []) as Row[]).map(x => x.tenCoSo).filter(Boolean).join(' + '),
    nguoiGui: { ten: r.full_name, sdt: r.phone }, soLanChuyen: r.summary?.soLanChuyen ?? 0,
  })) });
}));

/** Đọc bảng do agent hẹn giờ tạo; chưa có thì trả mảng rỗng. */
async function readIfExists(table: string, sqlText: string): Promise<Row[]> {
  try {
    const ex = await q('SELECT to_regclass($1) AS t', [table]);
    if (!ex[0]?.t) return [];
    return (await q(sqlText)).map(camel);
  } catch { return []; }
}
router.get('/admin/emergency/sms-gia-lap', ...admin, handle(async (_req, res) => {
  const rows = await readIfExists('hugo_web.sms_gia_lap', 'SELECT * FROM hugo_web.sms_gia_lap ORDER BY created_at DESC LIMIT 200');
  res.json({ ok: true, success: true, data: rows.map(r => ({ ...r, sdt: r.nguoiNhan, to: r.nguoiNhan, noiDung: r.noiDung, body: r.noiDung })) });
}));
router.get('/admin/emergency/safety-timers', ...admin, handle(async (_req, res) => {
  const trips = await readIfExists('hugo_web.safety_trips',
    `SELECT t.id, u.full_name AS ten_khach, t.di_dau, t.lo_trinh, t.ve_truoc, t.muc_rui_ro, t.wait_hours, t.status, t.needs_help,
            t.last_lat, t.last_lon, t.last_pos_at, t.battery_pct, t.created_at, t.closed_at
       FROM hugo_web.safety_trips t JOIN users u ON u.id = t.user_id ORDER BY t.created_at DESC LIMIT 100`);
  const ids = trips.map(t => t.id);
  const evs = ids.length ? await readIfExists('hugo_web.safety_trip_events',
    `SELECT * FROM hugo_web.safety_trip_events WHERE trip_id IN (${ids.map(i => `'${String(i).replace(/[^0-9a-f-]/gi, '')}'`).join(',')}) ORDER BY created_at`) : [];
  res.json({ ok: true, success: true, data: trips.map(t => ({
    ...t, tenKhach: t.tenKhach, diDau: t.diDau, veTruoc: t.veTruoc, trangThai: t.status,
    viTriCuoi: t.lastLat == null ? null : { lat: t.lastLat, lon: t.lastLon, at: t.lastPosAt },
    nhatKy: evs.filter(e => e.tripId === t.id).map(e => ({ at: e.createdAt, text: e.noiDung ?? e.text ?? e.kind ?? '' })),
  })) });
}));

// ---------- điểm ảo ----------
router.get('/demo-pois', handle(async (req, res) => {
  if (!demoOn()) { res.json([]); return; }
  const bboxRaw = typeof req.query.bbox === 'string' ? req.query.bbox.split(',').map(Number) : null;
  const bbox = bboxRaw && bboxRaw.length === 4 && bboxRaw.every(Number.isFinite) ? bboxRaw : null; // minLon,minLat,maxLon,maxLat
  const kinds = typeof req.query.kind === 'string' && req.query.kind ? req.query.kind.split(',').map(s => s.trim()) : null;
  const rows = await q(
    `SELECT id, ten, loai, lat, lon FROM hugo_web.demo_pois WHERE is_demo
       AND ($1::float8 IS NULL OR (lon BETWEEN $1 AND $3 AND lat BETWEEN $2 AND $4)) AND ($5::text[] IS NULL OR loai = ANY($5::text[])) ORDER BY ten LIMIT 500`,
    [bbox?.[0] ?? null, bbox?.[1] ?? null, bbox?.[2] ?? null, bbox?.[3] ?? null, kinds]);
  res.json(rows.map(r => ({ id: r.id, ten: r.ten, loai: r.loai, lat: r.lat, lon: r.lon, is_demo: true, nhanTin: 'Dữ liệu thử' })));
}));

// Lỗi của riêng nhóm này: {ok:false, code, message}. Lỗi hệ thống không lộ chi tiết.
router.use((err: any, _req: any, res: Response, next: NextFunction) => {
  if (res.headersSent) { next(err); return; }
  const status = err?.statusCode || err?.status || 500;
  if (status >= 500) console.error('[emergency] lỗi', { name: err?.name, code: err?.code, status });
  res.status(status).json({ ok: false, success: false, code: err?.code || 'EMERGENCY_ERROR',
    message: status >= 500 ? 'Hệ thống đang bận. Hãy gọi 115 (y tế) hoặc 112 (cứu nạn) ngay.' : err.message });
});

export default router;
