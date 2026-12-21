/**
 * Trợ lý AI local (T009): trình duyệt chỉ nói chuyện với backend; backend gắn danh tính,
 * thêm secret dùng chung rồi chuyển câu hỏi sang app AI ở 127.0.0.1.
 */
import { NextFunction, Response, Router } from 'express';
import { authenticate, AuthenticatedRequest, optionalAuthenticate } from '../middlewares/authMiddleware.js';
import { HttpError } from '../utils/httpError.js';
import { tryAnswerWebsiteEntityQuestion, answerGeneralWebsiteQuery } from '../agent/localSmartAssistant.js';
import { geminiGenerateContentUrl } from '../agent/geminiFunctionProvider.js';
import { tryBuildAiTripPlan } from './itineraryBridge.js';
import { tryResolveNavigationIntent } from './navigationBridge.js';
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

const _unused_ai_host_placeholder = 'local';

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

type DoneHook = (result: any) => Promise<number | null>;

function toPlaceCards(places?: any[]) {
  if (!Array.isArray(places) || !places.length) return [];
  return places.slice(0, 6).map((p) => ({
    ten: String(p.name || 'Địa điểm'),
    diem: typeof p.rating === 'number' ? p.rating : null,
    gia_tu: typeof p.priceFrom === 'number' ? p.priceFrom : null,
    url: p.category === 'tour' ? `/tours/${p.id}` : `/places/${p.id}`,
  }));
}

function startNdjson(res: Response) {
  res.status(200);
  res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();
}

function emitNdjson(res: Response, obj: unknown) {
  if (!res.writableEnded) res.write(JSON.stringify(obj) + '\n');
}

async function askGeminiImage(imageBase64: string, question: string, signal: AbortSignal): Promise<string> {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) return 'Hiện chưa cấu hình GEMINI_API_KEY để phân tích hình ảnh.';
  const model = process.env.GEMINI_MODEL?.trim() || 'gemini-3.5-flash-lite';
  const prompt = question || 'Hãy mô tả hình ảnh du lịch này bằng tiếng Việt và gợi ý thông tin hữu ích cho du khách.';
  const r = await fetch(geminiGenerateContentUrl(model), {
    method: 'POST',
    signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({
      contents: [{
        role: 'user',
        parts: [
          { text: prompt },
          { inlineData: { mimeType: 'image/jpeg', data: imageBase64 } },
        ],
      }],
      generationConfig: { temperature: 0.5, maxOutputTokens: 900 },
    }),
  });
  if (!r.ok) return 'Không thể phân tích ảnh lúc này. Bạn thử lại sau nhé.';
  const json: any = await r.json();
  const parts: any[] = json?.candidates?.[0]?.content?.parts || [];
  return parts.filter((p) => !p.thought && typeof p.text === 'string').map((p) => p.text).join('').trim()
    || 'Mình chưa nhận diện rõ nội dung ảnh này, bạn có thể mô tả thêm giúp mình nhé.';
}

// Câu hỏi kèm ảnh (nối sang Gemini Vision).
router.post('/photo', optionalAuthenticate, handle(async (req, res) => {
  const image = req.body?.image;
  if (typeof image !== 'string' || image.length < 100 || image.length > 1_000_000 || !/^[A-Za-z0-9+/]+=*$/.test(image)) {
    throw new HttpError(400, 'Ảnh không hợp lệ hoặc quá lớn.', 'AI_IMAGE_INVALID');
  }
  const question = typeof req.body.question === 'string' ? req.body.question.trim().slice(0, 500) : '';
  rateLimit(req);
  const abort = new AbortController();
  res.on('close', () => { if (!res.writableFinished) abort.abort(); });
  const t0 = Date.now();
  startNdjson(res);
  emitNdjson(res, { type: 'status', text: 'Đang phân tích hình ảnh...' });
  const answer = await askGeminiImage(image, question, abort.signal);
  emitNdjson(res, { type: 'token', text: answer });
  emitNdjson(res, {
    type: 'done',
    result: { answer, params: {}, rows: [], seconds: Number(((Date.now() - t0) / 1000).toFixed(2)) },
  });
  if (!res.writableEnded) res.end();
}));

router.post('/chat', optionalAuthenticate, handle(async (req, res) => {
  const { question, history, position } = parseChat(req.body);
  rateLimit(req);
  const abort = new AbortController();
  res.on('close', () => { if (!res.writableFinished) abort.abort(); });
  const t0 = Date.now();

  const userId = req.user?.id ?? null;
  const sessionKey = sessionKeyOf(req);
  const lang = req.body?.lang;
  const recentTurns = history.map((h: any) => ({ user: String(h.question || ''), assistant: String(h.answer || '') }));

  let profile: { so_nguoi: number; ghi_chu: string; dong_y: boolean } | null = null;
  if (userId) {
    const card = await readCard(userId).catch(() => null);
    if (card) profile = { so_nguoi: card.partySize, ghi_chu: card.notes, dong_y: card.shareConsent };
  }

  startNdjson(res);
  emitNdjson(res, { type: 'status', text: 'HuGo đang tra cứu dữ liệu du lịch...' });

  let reply = '';
  let suggestedPlaces: any[] = [];
  let lichTrinh: any = undefined;
  let goiY: string[] | undefined = undefined;
  let navExtra: Record<string, unknown> = {};
  let resultParams: Record<string, unknown> = {};

  const navHit = await tryResolveNavigationIntent({
    question,
    position,
    history,
  }).catch(() => null);

  if (navHit) {
    reply = navHit.answer;
    resultParams = navHit.params || {};
    navExtra = {
      ...(navHit.dan_duong !== undefined ? { dan_duong: navHit.dan_duong } : {}),
      ...(navHit.dich !== undefined ? { dich: navHit.dich } : {}),
      ...(navHit.auto_dan_duong ? { auto_dan_duong: true } : {}),
      ...(navHit.can_vi_tri ? { can_vi_tri: true } : {}),
      ...(navHit.diem?.length ? { diem: navHit.diem } : {}),
      ...(navHit.hoi_lai ? { hoi_lai: navHit.hoi_lai } : {}),
    };
    if (navHit.cards?.length) {
      suggestedPlaces = navHit.cards.map((c) => ({
        id: c.url.replace(/^\/(places|tours)\//, ''),
        name: c.ten,
        rating: c.diem,
        priceFrom: c.gia_tu,
        category: c.url.startsWith('/tours/') ? 'tour' : 'place',
      }));
    }
  } else {
    const tripHit = await tryBuildAiTripPlan({
      question,
      userId,
      partySize: profile?.so_nguoi,
      notes: profile?.ghi_chu,
    }).catch(() => null);

    if (tripHit) {
      reply = tripHit.answer;
      lichTrinh = tripHit.lich_trinh;
      goiY = tripHit.goi_y;
    } else {
      const entityHit = await tryAnswerWebsiteEntityQuestion({
        message: question,
        recentTurns,
        signal: abort.signal,
      }).catch(() => null);

      if (entityHit) {
        reply = entityHit.reply;
        suggestedPlaces = entityHit.suggestedPlaces || [];
      } else {
        const generalHit = await answerGeneralWebsiteQuery({
          message: question,
          userId,
          recentTurns,
          signal: abort.signal,
        }).catch(() => null);
        if (generalHit) {
          reply = generalHit.reply;
          suggestedPlaces = generalHit.suggestedPlaces || [];
        }
      }
    }
  }

  // Ghi nhớ địa điểm đầu tiên vừa gợi ý để hỗ trợ câu kế tiếp "dẫn tôi tới quán đó"
  if (!resultParams.last_place && suggestedPlaces.length > 0) {
    const first = suggestedPlaces[0];
    if (first && typeof first.latitude === 'number' && typeof first.longitude === 'number') {
      resultParams.last_place = {
        ten: String(first.name || 'Địa điểm'),
        lat: Number(first.latitude),
        lon: Number(first.longitude),
        dia_chi: first.address ? String(first.address) : undefined,
        thanh_pho: first.city ? String(first.city) : undefined,
        url: first.id ? `/places/${first.id}` : null,
        diem: typeof first.rating === 'number' ? first.rating : null,
        gia_tu: typeof first.priceFrom === 'number' ? first.priceFrom : null,
      };
    }
  }

  if (!reply) {
    reply = 'Mình chưa tìm thấy thông tin khớp trong dữ liệu HuGo Travel. Bạn có thể hỏi rõ tên địa điểm, thành phố (ví dụ: Đà Nẵng, Đà Lạt, Phú Quốc, Nha Trang) hoặc yêu cầu lập lịch trình du lịch nhé!';
  }

  const cards = toPlaceCards(suggestedPlaces);
  if (cards.length) emitNdjson(res, { type: 'cards', cards });
  emitNdjson(res, { type: 'token', text: reply });

  const result = {
    answer: reply,
    cards: cards.length ? cards : undefined,
    ...(lichTrinh ? { lich_trinh: lichTrinh } : {}),
    ...(goiY ? { goi_y: goiY } : {}),
    ...navExtra,
    params: resultParams,
    rows: [],
    seconds: Number(((Date.now() - t0) / 1000).toFixed(2)),
  };
  const logId = await writeChatLog({ userId, sessionKey, question, lang, result }).catch(() => null);
  emitNdjson(res, { type: 'done', result: { ...result, ...(logId ? { log_id: logId } : {}) }, ...(logId ? { log_id: logId } : {}) });
  if (!res.writableEnded) res.end();
}));

export default router;
