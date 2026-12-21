/**
 * Lịch trình lưu từ trợ lý AI (T012): lưu vào tài khoản, xem lại, chia sẻ bằng link chỉ đọc.
 * Nội dung lịch do trình duyệt gửi lên nên chỉ giữ các trường đã biết, đúng kiểu, có giới hạn.
 */
import { NextFunction, Response, Router } from 'express';
import { randomBytes } from 'node:crypto';
import { QueryTypes } from 'sequelize';
import { sequelize } from '../config/database.js';
import { authenticate, AuthenticatedRequest } from '../middlewares/authMiddleware.js';
import { TripSessionService } from '../services/tripSessionService.js';
import { HttpError } from '../utils/httpError.js';

const router = Router();
const MAX_SAVED = 50;

const handle = (fn: (req: AuthenticatedRequest, res: Response) => Promise<void>) =>
  (req: AuthenticatedRequest, res: Response, next: NextFunction) => { fn(req, res).catch(next); };
const q = <T = any>(sql: string, bind: unknown[]) => sequelize.query(sql, { bind, type: QueryTypes.SELECT }) as Promise<T[]>;

const text = (value: unknown, max = 255) => (typeof value === 'string' ? value.replace(/\u0000/g, '').slice(0, max) : null);
const num = (value: unknown, min: number, max: number) => (typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max ? value : null);
const list = (value: unknown, max: number): any[] => (Array.isArray(value) ? value.slice(0, max) : []);
const day = (value: unknown) => (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null);
const bad = () => new HttpError(400, 'Lịch trình không hợp lệ.', 'TRIP_PLAN_INVALID');

export function parsePlan(raw: any) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw bad();
  const city = text(raw.thanh_pho, 100), start = day(raw.tu), days = num(raw.so_ngay, 1, 31), people = num(raw.so_nguoi, 1, 100);
  if (!city || !start || !days || !people) throw bad();
  const hotel = raw.khach_san && typeof raw.khach_san === 'object' ? raw.khach_san : null;
  const plan = {
    thanh_pho: city, tu: start, so_ngay: days, so_nguoi: people,
    khach_san: hotel && text(hotel.ten)
      ? {
          id: text(hotel.id, 80),
          ten: text(hotel.ten),
          dia_chi: text(hotel.dia_chi, 300),
          gia_tu: num(hotel.gia_tu, 0, 1e11),
          diem: num(hotel.diem, 0, 5),
          ly_do: text(hotel.ly_do, 300),
          phong: text(hotel.phong),
          goi: text(hotel.goi),
          so_phong: num(hotel.so_phong, 1, 100),
        }
      : null,
    ngay: list(raw.ngay, 31).map(d => ({
      ngay: day(d?.ngay), so: num(d?.so, 1, 31),
      muc: list(d?.muc, 25).map(i => ({
        buoi: ['sang', 'trua', 'chieu', 'toi', 'dem'].includes(i?.buoi) ? i.buoi : 'sang',
        loai: ['choi', 'an', 'nghi'].includes(i?.loai) ? i.loai : 'nghi',
        gio: text(i?.gio, 5), ten: text(i?.ten) ?? '', mon: text(i?.mon), thoi_luong: text(i?.thoi_luong, 60),
        tien: num(i?.tien, 0, 1e11) ?? 0, uoc: i?.uoc === true,
        xe: text(i?.xe, 20), ghi_chu: text(i?.ghi_chu), nguon: i?.nguon === 'osm' ? 'osm' : null,
        km: num(i?.km, 0, 5000), phut: num(i?.phut, 0, 10000), lat: num(i?.lat, -90, 90), lon: num(i?.lon, -180, 180),
      })),
    })),
    chi_phi: list(raw.chi_phi, 40).map(c => ({ muc: text(c?.muc) ?? '', tien: num(c?.tien, 0, 1e11) ?? 0, uoc: c?.uoc === true })),
    tong: num(raw.tong, 0, 1e12) ?? 0,
    ngan_sach: num(raw.ngan_sach, 1, 1e12),
    canh_bao: list(raw.canh_bao, 20).map(w => text(w, 500)).filter((w): w is string => !!w),
    goi_y: list(raw.goi_y, 5).map(w => text(w, 500)).filter((w): w is string => !!w),
  };
  if (!plan.ngay.length || plan.ngay.some(d => !d.ngay || !d.so)) throw bad();
  return plan;
}

const idOf = (value: string) => {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) throw new HttpError(404, 'Không tìm thấy lịch trình.', 'TRIP_PLAN_NOT_FOUND');
  return value;
};
const missing = () => new HttpError(404, 'Không tìm thấy lịch trình.', 'TRIP_PLAN_NOT_FOUND');

const SLOT_REVERSE: Record<string, 'morning' | 'lunch' | 'afternoon' | 'dinner' | 'evening'> = {
  sang: 'morning',
  trua: 'lunch',
  chieu: 'afternoon',
  toi: 'dinner',
  dem: 'evening',
};

const CAT_REVERSE: Record<string, 'sightseeing' | 'food' | 'hotel'> = {
  choi: 'sightseeing',
  an: 'food',
  nghi: 'hotel',
};

function planToFallbackItinerary(plan: ReturnType<typeof parsePlan>) {
  const daysCount = plan.ngay.length;
  const startDate = plan.tu;
  const endDate = plan.ngay[daysCount - 1]?.ngay || startDate;
  const nightsCount = Math.max(0, daysCount - 1);
  const lodgingCostRow = plan.chi_phi.find((c) => /lưu trú|khách sạn/i.test(c.muc));
  const perNightLodging = nightsCount > 0 ? Math.round((lodgingCostRow?.tien || 0) / nightsCount) : 0;

  const days = plan.ngay.map((d, dayIdx) => {
    const lodgingNights = dayIdx < daysCount - 1 ? 1 : 0;
    const lodgingEstimatedCostVND = lodgingNights ? perNightLodging : 0;
    const validCoords = d.muc.filter((m) => m.lat != null && m.lon != null);
    const centroid = validCoords.length
      ? {
          latitude: Number((validCoords.reduce((s, m) => s + Number(m.lat), 0) / validCoords.length).toFixed(6)),
          longitude: Number((validCoords.reduce((s, m) => s + Number(m.lon), 0) / validCoords.length).toFixed(6)),
        }
      : { latitude: 16.0544, longitude: 108.2022 };

    const activities = d.muc.slice(0, 20).map((m, idx) => {
      const category = CAT_REVERSE[m.loai] || 'sightseeing';
      const estimatedCostVND = category === 'hotel' ? 0 : Math.max(0, Math.round(m.tien || 0));
      const durMatch = m.thoi_luong?.match(/\d+/);
      const durationMinutes = durMatch ? Math.min(480, Math.max(15, Number(durMatch[0]))) : 60;
      return {
        id: `ai_d${dayIdx + 1}_a${idx + 1}`,
        timeSlot: SLOT_REVERSE[m.buoi] || 'morning',
        title: (m.ten || `Hoạt động ${idx + 1}`).slice(0, 250),
        description: (m.ghi_chu || m.mon || '').slice(0, 1000),
        category,
        durationMinutes,
        estimatedCostVND,
        latitude: m.lat ?? centroid.latitude,
        longitude: m.lon ?? centroid.longitude,
        ...(m.ghi_chu ? { recommendationReason: m.ghi_chu.slice(0, 500) } : {}),
        ...(typeof m.km === 'number' && m.km >= 0 ? { aerialDistanceToNextKm: m.km } : {}),
        ...(typeof m.phut === 'number' && m.phut >= 0 ? { estimatedTransitMinutes: m.phut } : {}),
      };
    });

    const dayEstimatedCostVND =
      lodgingEstimatedCostVND + activities.reduce((s, a) => s + a.estimatedCostVND, 0);

    return {
      dayNumber: dayIdx + 1,
      date: d.ngay!,
      themeTitle: `Ngày ${dayIdx + 1} – Khám phá ${plan.thanh_pho}`.slice(0, 250),
      activities,
      dayEstimatedCostVND,
      lodgingNights,
      lodgingEstimatedCostVND,
      centroid,
    };
  });

  const totalEstimatedCostVND = days.reduce((s, d) => s + d.dayEstimatedCostVND, 0);

  return {
    title: `Lịch trình ${plan.thanh_pho} ${daysCount} ngày (HuGo AI)`.slice(0, 250),
    departureCity: plan.thanh_pho.toLowerCase().includes('hồ chí minh') ? 'Hà Nội' : 'TP.HCM',
    destinationCity: plan.thanh_pho,
    startDate,
    endDate,
    daysCount,
    nightsCount,
    costBasis: 'GROUP_VND_V1',
    costAssumptions: plan.canh_bao.length
      ? plan.canh_bao.slice(0, 10)
      : ['Chi phí ước tính theo dữ liệu HuGo Travel.'],
    transportation: 'car' as const,
    pacing: 'balanced' as const,
    adults: Math.max(1, Math.round(plan.so_nguoi)),
    children: 0,
    preferences: ['van-hoa', 'am-thuc'],
    totalBudgetUserVND: Math.max(0, Math.round(plan.ngan_sach || plan.tong || totalEstimatedCostVND)),
    totalEstimatedCostVND,
    days,
  };
}

router.post('/trip-plans', authenticate, handle(async (req, res) => {
  const plan = parsePlan(req.body?.plan);
  const rows = await sequelize.transaction(async transaction => {
    await sequelize.query('SELECT pg_advisory_xact_lock(hashtext($1))', { bind: [`ai-trip:${req.user!.id}`], transaction });
    const [{ n }] = await sequelize.query('SELECT count(*)::int AS n FROM hugo_web.ai_trip_plans WHERE user_id = $1',
      { bind: [req.user!.id], type: QueryTypes.SELECT, transaction }) as { n: number }[];
    if (n >= MAX_SAVED) throw new HttpError(409, `Bạn đã lưu ${MAX_SAVED} lịch trình. Xóa bớt rồi lưu tiếp nhé.`, 'TRIP_PLAN_LIMIT');
    return sequelize.query('INSERT INTO hugo_web.ai_trip_plans (user_id, plan) VALUES ($1, $2::jsonb) RETURNING id',
      { bind: [req.user!.id, JSON.stringify(plan)], type: QueryTypes.SELECT, transaction }) as Promise<{ id: string }[]>;
  });

  // Đồng bộ lưu thẳng vào "Chuyến đi của tôi" (trip_sessions) để hiện ngay trong /my-trips!
  let tripId: string | null = null;
  const rawPlannerItinerary = req.body?.plannerItinerary || req.body?.plan?.planner_itinerary;
  if (rawPlannerItinerary && typeof rawPlannerItinerary === 'object') {
    try {
      const savedTrip = await TripSessionService.createTripFromPlanner(
        rawPlannerItinerary,
        req.user!.id,
        req.user!.fullName || 'HuGo Traveler'
      );
      tripId = savedTrip.id;
    } catch (err) {
      console.warn('[HuGo AI] Direct plannerItinerary sync fallback:', (err as Error)?.message || err);
    }
  }
  if (!tripId) {
    try {
      const fallbackTrip = await TripSessionService.createTripFromPlanner(
        planToFallbackItinerary(plan) as any,
        req.user!.id,
        req.user!.fullName || 'HuGo Traveler'
      );
      tripId = fallbackTrip.id;
    } catch (err) {
      console.warn('[HuGo AI] Fallback My Trips sync failed:', (err as Error)?.message || err);
    }
  }

  res.status(201).json({ success: true, data: { id: rows[0].id, tripId } });
}));

router.get('/trip-plans/mine', authenticate, handle(async (req, res) => {
  const items = await q(`SELECT id, plan, share_token AS "shareToken", created_at AS "createdAt"
    FROM hugo_web.ai_trip_plans WHERE user_id = $1 ORDER BY created_at DESC LIMIT ${MAX_SAVED}`, [req.user!.id]);
  res.json({ success: true, data: items });
}));

// Công khai, chỉ đọc; không trả về người tạo.
router.get('/trip-plans/shared/:token', handle(async (req, res) => {
  const token = String(req.params.token);
  if (!/^[\w-]{32,64}$/.test(token)) throw missing();
  const rows = await q('SELECT plan FROM hugo_web.ai_trip_plans WHERE share_token = $1', [token]);
  if (!rows.length) throw missing();
  res.json({ success: true, data: rows[0].plan });
}));

router.post('/trip-plans/:id/share', authenticate, handle(async (req, res) => {
  const rows = await q<{ token: string }>(
    `WITH u AS (UPDATE hugo_web.ai_trip_plans SET share_token = coalesce(share_token, $3)
                 WHERE id = $1 AND user_id = $2 RETURNING share_token AS token)
     SELECT token FROM u`,
    [idOf(String(req.params.id)), req.user!.id, randomBytes(24).toString('base64url')]);
  if (!rows.length) throw missing();
  res.json({ success: true, data: { token: rows[0].token } });
}));

router.delete('/trip-plans/:id/share', authenticate, handle(async (req, res) => {
  const rows = await q(
    `WITH u AS (UPDATE hugo_web.ai_trip_plans SET share_token = NULL WHERE id = $1 AND user_id = $2 RETURNING id) SELECT id FROM u`,
    [idOf(String(req.params.id)), req.user!.id]);
  if (!rows.length) throw missing();
  res.json({ success: true });
}));

router.delete('/trip-plans/:id', authenticate, handle(async (req, res) => {
  const rows = await q(
    `WITH d AS (DELETE FROM hugo_web.ai_trip_plans WHERE id = $1 AND user_id = $2 RETURNING id) SELECT id FROM d`,
    [idOf(String(req.params.id)), req.user!.id]);
  if (!rows.length) throw missing();
  res.json({ success: true });
}));

export default router;
