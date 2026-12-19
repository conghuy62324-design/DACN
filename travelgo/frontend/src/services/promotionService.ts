import { useEffect, useState } from 'react';
import { api } from './api';

/** Ưu đãi giảm giá do đối tác (nhà hàng / khách sạn) tự đăng. Hợp đồng: GET /ai-local/promotions/active. */
export interface Promotion {
  id: string;
  placeId: string;
  placeName: string;
  city: string | null;
  category: 'restaurant' | 'hotel' | string;
  title: string;
  percentOff: number;
  minSpendVnd: number | null;
  startsAt: string;
  endsAt: string;
}

/** Ưu đãi trong trang đối tác: có thêm cờ `active` (false = đã kết thúc sớm). */
export type PartnerPromotion = Promotion & { active: boolean };
export type PartnerPromotionPlace = { id: string; name: string; city: string | null; category: string };
export type NewPromotion = { placeId: string; title: string; percentOff: number; minSpendVnd: number | null; startsAt: string; endsAt: string };

const TTL = 2 * 60 * 1000;
let cache: { at: number; data: Promotion[] } | null = null;
let inflight: Promise<Promotion[]> | null = null;
const listeners = new Set<(list: Promotion[]) => void>();

const toList = (body: any): Promotion[] =>
  (Array.isArray(body?.data) ? body.data : [])
    .filter((p: any) => p && p.placeId != null && Number(p.percentOff) > 0)
    .map((p: any) => ({ ...p, id: String(p.id), placeId: String(p.placeId), percentOff: Number(p.percentOff) }));

/** Còn hiệu lực tại thời điểm xem (cache 2 phút có thể chứa ưu đãi vừa hết giờ). */
const running = (p: Promotion, now = Date.now()) => {
  const from = Date.parse(p.startsAt), until = Date.parse(p.endsAt);
  return (!Number.isFinite(from) || from <= now) && (!Number.isFinite(until) || until > now);
};

/** Lấy mọi ưu đãi đang chạy: gọi một lần, giữ 2 phút trong bộ nhớ. 404 / lỗi mạng → mảng rỗng, không báo lỗi. */
export function getActivePromotions(): Promise<Promotion[]> {
  if (cache && Date.now() - cache.at < TTL) return Promise.resolve(cache.data);
  if (inflight) return inflight;
  // validateStatus: 404 (API chưa có) đi nhánh thành công → interceptor không ghi console.error.
  inflight = (api.get('/ai-local/promotions/active', { validateStatus: () => true }) as Promise<any>)
    .then(toList)
    .catch(() => [] as Promotion[])
    .then((data) => {
      cache = { at: Date.now(), data };
      inflight = null;
      listeners.forEach((fn) => fn(data));
      return data;
    });
  return inflight;
}

/** Xoá cache (sau khi đối tác tạo / kết thúc ưu đãi) và tải lại cho các thẻ đang mở. */
export function clearPromotionCache() {
  cache = null;
  if (listeners.size) void getActivePromotions();
}

/** Các ưu đãi đang chạy của một nơi, giảm nhiều nhất trước. */
export function promosFor(placeId: string | number | null | undefined, list: Promotion[] = cache?.data ?? []): Promotion[] {
  if (placeId == null) return [];
  const id = String(placeId), now = Date.now();
  return list.filter((p) => p.placeId === id && running(p, now)).sort((a, b) => b.percentOff - a.percentOff);
}

/** Ưu đãi giảm nhiều nhất của một nơi (null nếu không có). */
export function promoFor(placeId: string | number | null | undefined, list?: Promotion[]): Promotion | null {
  return promosFor(placeId, list)[0] ?? null;
}

/** Hook dùng chung: mọi thẻ cùng chia một lần gọi API. */
export function useActivePromotions(): Promotion[] {
  const [list, setList] = useState<Promotion[]>(() => cache?.data ?? []);
  useEffect(() => {
    let live = true;
    const on = (data: Promotion[]) => { if (live) setList(data); };
    listeners.add(on);
    void getActivePromotions().then(on);
    return () => { live = false; listeners.delete(on); };
  }, []);
  return list;
}

// ---- Định dạng hiển thị dùng chung (nhãn, khung chi tiết, trang đối tác) ----
export const fmtPercentOff = (n: number) => Number(n).toLocaleString('vi-VN', { maximumFractionDigits: 1 });
export const fmtVndPromo = (n: number) => `${Number(n).toLocaleString('vi-VN')} ₫`;
/** "20:00 25/12" (thêm năm nếu khác năm nay). */
export function fmtPromoTime(iso: string) {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return '';
  const two = (n: number) => String(n).padStart(2, '0');
  const year = d.getFullYear() !== new Date().getFullYear() ? `/${d.getFullYear()}` : '';
  return `${two(d.getHours())}:${two(d.getMinutes())} ${two(d.getDate())}/${two(d.getMonth() + 1)}${year}`;
}
export const promoLabel = (p: Promotion) => `Đang giảm ${fmtPercentOff(p.percentOff)}%: ${p.title}`;

// ---- API đối tác (đã đăng nhập) ----
const partnerBase = '/ai-local/partner/promotions';
/** API đối tác chưa triển khai (404) → ném lỗi có cờ `unavailable`, không qua console.error của interceptor. */
export const isPromotionApiUnavailable = (e: unknown) => !!(e as any)?.unavailable;
async function partnerGet(url: string): Promise<any> {
  const body: any = await api.get(url, { validateStatus: (s) => (s >= 200 && s < 300) || s === 404 });
  if (body?.success === false || typeof body !== 'object') throw { unavailable: true, message: 'Chức năng ưu đãi chưa sẵn sàng.' };
  return body;
}
export const PartnerPromotionService = {
  async places(): Promise<PartnerPromotionPlace[]> {
    const body: any = await partnerGet(`${partnerBase}/places`);
    return (Array.isArray(body?.data) ? body.data : []).map((p: any) => ({ ...p, id: String(p.id) }));
  },
  async list(): Promise<PartnerPromotion[]> {
    const body: any = await partnerGet(partnerBase);
    return (Array.isArray(body?.data) ? body.data : []).map((p: any) => ({ ...p, id: String(p.id), placeId: String(p.placeId), percentOff: Number(p.percentOff) }));
  },
  async create(input: NewPromotion) {
    const body = await api.post(partnerBase, input);
    clearPromotionCache();
    return body;
  },
  async end(id: string) {
    const body = await api.post(`${partnerBase}/${encodeURIComponent(id)}/end`);
    clearPromotionCache();
    return body;
  },
};
