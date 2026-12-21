/** Logic thuần cho trang cơ sở y tế / đội cứu hộ và admin (T025). Không phụ thuộc React để test bằng node. */

export type ReqStatus = 'PENDING' | 'ACCEPTED' | 'DECLINED' | 'EXPIRED' | 'CANCELLED' | 'FAKE' | 'DONE' | 'NO_TAKER';
export type TabKey = 'new' | 'enroute' | 'done' | 'fake';

export interface MinimalRequest { id: string; status: ReqStatus | string; createdAt: string; acceptedAt?: string | null }

export const TAB_LABEL: Record<TabKey, string> = { new: 'Mới', enroute: 'Đang đến', done: 'Xong', fake: 'Báo giả' };
export const TAB_ORDER: TabKey[] = ['new', 'enroute', 'done', 'fake'];

export function tabOf(status: string): TabKey {
  if (status === 'PENDING') return 'new';
  if (status === 'ACCEPTED') return 'enroute';
  if (status === 'FAKE') return 'fake';
  return 'done'; // DONE, CANCELLED, EXPIRED, DECLINED, NO_TAKER
}

export function filterByTab<T extends MinimalRequest>(items: T[], tab: TabKey): T[] {
  return items.filter(i => tabOf(i.status) === tab);
}

const time = (iso: string) => { const t = Date.parse(iso); return Number.isFinite(t) ? t : 0; };

/** Tab "Mới": chờ lâu nhất lên đầu (khẩn nhất). Các tab còn lại: mới nhất lên đầu. Không đổi mảng gốc. */
export function sortForTab<T extends MinimalRequest>(items: T[], tab: TabKey): T[] {
  const copy = [...items];
  copy.sort((a, b) => tab === 'new' ? time(a.createdAt) - time(b.createdAt) : time(b.createdAt) - time(a.createdAt));
  return copy;
}

export function tabCounts(items: MinimalRequest[]): Record<TabKey, number> {
  const out: Record<TabKey, number> = { new: 0, enroute: 0, done: 0, fake: 0 };
  for (const i of items) out[tabOf(i.status)]++;
  return out;
}

/** Số giây đã trôi qua từ `iso` tới `now` (ms). Không âm; ISO hỏng thì 0. */
export function elapsedSeconds(iso: string, now: number): number {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return 0;
  return Math.max(0, Math.floor((now - t) / 1000));
}

export function formatElapsed(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  if (s < 60) return `${s} giây`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} phút ${String(s % 60).padStart(2, '0')} giây`;
  return `${Math.floor(m / 60)} giờ ${String(m % 60).padStart(2, '0')} phút`;
}

/**
 * Yêu cầu PENDING chưa từng thấy. Lần tải đầu (seen === null) chỉ ghi nhận, KHÔNG kêu
 * (tránh kêu lại mỗi lần mở trang). Chỉ yêu cầu PENDING mới được kêu; đổi trạng thái không kêu.
 */
export function detectNewPending(seen: Set<string> | null, items: MinimalRequest[]): { fresh: string[]; seen: Set<string> } {
  const next = new Set(seen ?? []);
  const fresh: string[] = [];
  for (const i of items) {
    if (!next.has(i.id)) {
      next.add(i.id);
      if (seen !== null && i.status === 'PENDING') fresh.push(i.id);
    }
  }
  return { fresh, seen: next };
}

/** Số phút ETA hợp lệ 1–180, nhập chữ rác thì null. */
export function parseEta(input: string): number | null {
  const t = String(input).trim();
  if (!/^\d{1,3}$/.test(t)) return null;
  const n = Number(t);
  return n >= 1 && n <= 180 ? n : null;
}

export function trustTone(score: number | null | undefined): { tone: string; text: string } {
  if (score === null || score === undefined || !Number.isFinite(score)) return { tone: 'bg-slate-100 text-slate-700', text: 'Chưa rõ' };
  if (score >= 70) return { tone: 'bg-teal-100 text-teal-900', text: 'Cao' };
  if (score >= 40) return { tone: 'bg-amber-100 text-amber-900', text: 'Trung bình' };
  return { tone: 'bg-rose-100 text-rose-900', text: 'Thấp' };
}

export function formatMeters(m: number | null | undefined): string {
  if (m === null || m === undefined || !Number.isFinite(m)) return '—';
  return m < 1000 ? `${Math.max(10, Math.round(m / 10) * 10)} m` : `${(m / 1000).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} km`;
}

export function formatAvgSeconds(s: number | null | undefined): string {
  if (s === null || s === undefined || !Number.isFinite(s)) return '—';
  return formatElapsed(Math.round(s));
}

/** Nhãn loại đối tác từ chuỗi bất kỳ (MEDICAL/medical...). */
export function partnerKindOf(type: string | null | undefined): 'medical' | 'rescue' | null {
  const t = String(type ?? '').trim().toLowerCase();
  return t === 'medical' ? 'medical' : t === 'rescue' ? 'rescue' : null;
}

/** Khung bbox "minLon,minLat,maxLon,maxLat" từ tâm + bán kính độ (mặc định ~ 0.1° ≈ 11 km), làm tròn 3 số để tránh gọi lại khi nhích nhẹ. */
export function bboxString(west: number, south: number, east: number, north: number): string {
  const r = (n: number) => (Math.round(n * 1000) / 1000).toFixed(3);
  return [west, south, east, north].map(r).join(',');
}

/** Bóc dữ liệu: backend có thể trả {success,data} hoặc {ok,...}. */
export function unwrap<T>(body: unknown): T {
  const b = body as { data?: unknown } | null | undefined;
  return (b && typeof b === 'object' && 'data' in b && b.data !== undefined ? b.data : body) as T;
}
