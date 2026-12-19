/**
 * Trợ lý AI local (T009): trình duyệt chỉ nói chuyện với backend; backend gắn danh tính,
 * thêm secret dùng chung rồi chuyển câu hỏi sang app AI ở 127.0.0.1.
 */
import { NextFunction, Response, Router } from 'express';
import http from 'node:http';
import { authenticate, AuthenticatedRequest, optionalAuthenticate } from '../middlewares/authMiddleware.js';
import { HttpError } from '../utils/httpError.js';
import { deleteCard, parseCard, readCard, saveCard } from './cards.js';
import { findPlacesByName, findRoute, parsePoint } from './geo.js';
import mapTiles from './mapTiles.js';
import voiceLocal from './voiceLocal.js';
import bookings, { recentForAi } from './bookings.js';
import trips from './trips.js';
import emergencyRequests from './emergencyRequests.js';
import restaurantPromotions from './restaurantPromotions.js';
import safetyTimer, { startSafetyScanner } from './safetyTimer.js';
import timely, { clientTime, scheduleFor } from './timely.js';
import feedback, { sessionKeyOf, writeChatLog } from './feedback.js';

const AI_HOST = '127.0.0.1';
const aiPort = () => Number(process.env.HUGO_AI_PORT || 8010);

const router = Router();
// Trước no-store: tile, font, sprite là file tĩnh, trình duyệt được giữ lại.
router.use('/map', mapTiles);
router.use('/voice', voiceLocal);
router.use((_req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next(); });
router.use(bookings);
router.use(trips);
router.use(emergencyRequests);
router.use(restaurantPromotions);
router.use(safetyTimer);
startSafetyScanner();
router.use(timely);
router.use(feedback);

const handle = (fn: (req: AuthenticatedRequest, res: Response) => Promise<void>) =>
  (req: AuthenticatedRequest, res: Response, next: NextFunction) => { fn(req, res).catch(next); };

// Thẻ cá nhân: luôn lấy user id từ JWT, không nhận id từ client.
router.get('/card', authenticate, handle(async (req, res) => {
  res.json({ success: true, data: await readCard(req.user!.id) });
}));
router.put('/card', authenticate, handle(async (req, res) => {
  res.json({ success: true, data: await saveCard(req.user!.id, parseCard(req.body)) });
}));
router.delete('/card', authenticate, handle(async (req, res) => {
  await deleteCard(req.user!.id);
  res.json({ success: true });
}));

const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = Number(process.env.HUGO_AI_RATE_PER_MINUTE || 20);
const hits = new Map<string, { count: number; reset: number }>();

function rateLimit(req: AuthenticatedRequest): void {
  const now = Date.now();
  if (hits.size > 5000) for (const [k, v] of hits) if (v.reset <= now) hits.delete(k);
  const key = req.user ? `u:${req.user.id}` : `ip:${req.socket.remoteAddress}`;
  const entry = hits.get(key);
  if (!entry || entry.reset <= now) { hits.set(key, { count: 1, reset: now + WINDOW_MS }); return; }
  if (++entry.count > MAX_PER_WINDOW) throw new HttpError(429, 'Bạn hỏi hơi nhanh. Đợi một phút rồi hỏi tiếp nhé.', 'AI_RATE_LIMIT');
}

function parseChat(body: any) {
  const question = typeof body?.question === 'string' ? body.question.trim() : '';
  if (!question || question.length > 500) throw new HttpError(400, 'Câu hỏi cần từ 1 đến 500 ký tự.', 'AI_QUESTION_INVALID');
  const raw = Array.isArray(body.history) ? body.history.slice(-4) : [];
  const history = raw
    .filter((t: any) => t && typeof t.question === 'string' && typeof t.answer === 'string')
    .map((t: any) => ({
      question: t.question.slice(0, 500),
      answer: t.answer.slice(0, 1500),
      params: t.params && typeof t.params === 'object' && !Array.isArray(t.params) ? t.params : {},
    }));
  return { question, history, position: parsePoint(body.position) };
}

// Bản đồ: tìm đường và tìm tên nơi. POST để tọa độ không nằm trên URL.
const MAP_PER_WINDOW = 120;
const mapHits = new Map<string, { count: number; reset: number }>();
function mapLimit(req: AuthenticatedRequest): void {
  const now = Date.now();
  if (mapHits.size > 5000) for (const [k, v] of mapHits) if (v.reset <= now) mapHits.delete(k);
  const key = `ip:${req.socket.remoteAddress}`;
  const entry = mapHits.get(key);
  if (!entry || entry.reset <= now) { mapHits.set(key, { count: 1, reset: now + WINDOW_MS }); return; }
  if (++entry.count > MAP_PER_WINDOW) throw new HttpError(429, 'Bạn thao tác hơi nhanh. Đợi một phút nhé.', 'MAP_RATE_LIMIT');
}
router.post('/route', handle(async (req, res) => {
  mapLimit(req);
  res.json({ success: true, data: await findRoute(req.body) });
}));
router.post('/places', handle(async (req, res) => {
  mapLimit(req);
  res.json({ success: true, data: await findPlacesByName(req.body) });
}));

/** Gửi yêu cầu sang app AI và chuyển thẳng luồng NDJSON về trình duyệt. */
type DoneHook = (result: any) => Promise<number | null>;

async function streamFromAi(path: string, secret: string, body: object, res: Response, onDone?: DoneHook): Promise<void> {
  const payload = Buffer.from(JSON.stringify(body), 'utf8');
  await new Promise<void>((resolve, reject) => {
    const upstream = http.request({
      host: AI_HOST, port: aiPort(), path, method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': payload.length, 'X-HuGo-Secret': secret },
      timeout: 120_000,
    }, (answer) => {
      if (answer.statusCode !== 200) {
        answer.resume();
        reject(new HttpError(502, 'Trợ lý AI đang gặp lỗi. Thử lại sau nhé.', 'AI_UPSTREAM_ERROR'));
        return;
      }
      res.status(200);
      res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
      res.setHeader('X-Accel-Buffering', 'no');
      res.flushHeaders();
      if (!onDone) {
        answer.pipe(res);
        answer.on('end', resolve);
      } else {
        // Đọc từng dòng NDJSON; ở sự kiện done thì ghi nhật ký rồi gắn log_id trước khi gửi đi.
        answer.setEncoding('utf8');
        let buf = '';
        let chain: Promise<void> = Promise.resolve();
        const emit = async (line: string) => {
          if (!line.trim()) return;
          let out = line;
          if (line.includes('"done"')) {
            try {
              const ev = JSON.parse(line);
              if (ev?.type === 'done') {
                const id = await onDone(ev.result).catch(() => null);
                if (id) { ev.log_id = id; out = JSON.stringify(ev); }
              }
            } catch { /* giữ nguyên dòng gốc */ }
          }
          if (!res.writableEnded) res.write(out + '\n');
        };
        answer.on('data', (chunk: string) => {
          buf += chunk;
          const parts = buf.split('\n');
          buf = parts.pop() ?? '';
          for (const part of parts) chain = chain.then(() => emit(part));
        });
        answer.on('end', () => { chain = chain.then(() => emit(buf)).then(() => { res.end(); resolve(); }); });
      }
      answer.on('error', () => { res.end(); resolve(); });
    });
    upstream.on('timeout', () => upstream.destroy(new Error('timeout')));
    upstream.on('error', () => {
      if (res.headersSent) { res.end(); resolve(); }
      else reject(new HttpError(503, 'Trợ lý AI chưa bật. Thử lại sau nhé.', 'AI_UNAVAILABLE'));
    });
    // Người dùng đóng khung chat giữa chừng: ngắt luôn để app AI dừng model.
    res.on('close', () => { if (!res.writableFinished) { upstream.destroy(); resolve(); } });
    upstream.end(payload);
  });
}

// Câu hỏi kèm ảnh (T016). Ảnh chỉ đi qua bộ nhớ sang app AI, không ghi xuống đĩa hay database.
router.post('/photo', optionalAuthenticate, handle(async (req, res) => {
  const secret = process.env.HUGO_AI_SHARED_SECRET;
  if (!secret) throw new HttpError(503, 'Trợ lý AI chưa được cấu hình.', 'AI_NOT_CONFIGURED');
  const image = req.body?.image;
  if (typeof image !== 'string' || image.length < 100 || image.length > 1_000_000 || !/^[A-Za-z0-9+/]+=*$/.test(image)) {
    throw new HttpError(400, 'Ảnh không hợp lệ hoặc quá lớn.', 'AI_IMAGE_INVALID');
  }
  const question = typeof req.body.question === 'string' ? req.body.question.trim().slice(0, 500) : '';
  rateLimit(req);
  let profile: { so_nguoi: number; ghi_chu: string; dong_y: boolean } | null = null;
  if (req.user) {
    const card = await readCard(req.user.id);
    if (card) profile = { so_nguoi: card.partySize, ghi_chu: card.notes, dong_y: card.shareConsent };
  }
  await streamFromAi('/api/ask/image', secret, { anh: image, question, lang: req.body.lang, ca_nhan: profile, vi_tri: parsePoint(req.body.position) }, res);
}));

router.post('/chat', optionalAuthenticate, handle(async (req, res) => {
  const secret = process.env.HUGO_AI_SHARED_SECRET;
  if (!secret) throw new HttpError(503, 'Trợ lý AI chưa được cấu hình.', 'AI_NOT_CONFIGURED');
  const { question, history, position } = parseChat(req.body);
  rateLimit(req);

  // Chỉ gửi phần cần để cá nhân hóa câu trả lời. Tên, số điện thoại, email không rời backend.
  let profile: { so_nguoi: number; ghi_chu: string; dong_y: boolean } | null = null;
  // Đơn đặt chỗ gần đây của chính khách này, để AI trả lời trạng thái. null = chưa đăng nhập.
  const orders = req.user ? await recentForAi(req.user.id) : null;
  if (req.user) {
    const card = await readCard(req.user.id);
    if (card) profile = { so_nguoi: card.partySize, ghi_chu: card.notes, dong_y: card.shareConsent };
  }

  // Lịch chỉ để nhắc giờ; lỗi ở đây không được chặn câu hỏi (nhất là câu khẩn cấp).
  const schedule = req.user ? await scheduleFor(req.user.id).catch(() => []) : [];

  // Chưa có cờ "không lưu lịch sử" trong thẻ cá nhân nên luôn ghi nhật ký (đã che thông tin cá nhân; không lưu thẻ).
  const userId = req.user?.id ?? null, sessionKey = sessionKeyOf(req), lang = req.body?.lang;
  const onDone: DoneHook = (result) => writeChatLog({ userId, sessionKey, question, lang, result });
  await streamFromAi('/api/ask/stream', secret, { question, history, ca_nhan: profile, vi_tri: position, don: orders, lich: schedule, gio: clientTime(req.body) }, res, onDone);
}));

export default router;
