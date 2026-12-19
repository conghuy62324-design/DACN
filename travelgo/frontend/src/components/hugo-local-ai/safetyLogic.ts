/**
 * Logic thuần của Hẹn giờ an toàn (T025): đếm ngược, chu kỳ ping, quy tắc "Bạn ổn không?".
 * Không đụng DOM, mạng hay console để test bằng node.
 */
export const WAIT_HOURS = [24, 12, 6, 3, 1] as const;
export type WaitHours = (typeof WAIT_HOURS)[number];
export const DEFAULT_WAIT_HOURS: WaitHours = 24;
export type RiskLevel = 'pho' | 'nui_bien_dao';

/** Chu kỳ gửi vị trí khi bật "Chế độ leo núi": 5 phút, trong khoảng 5–10 phút. */
export const PING_INTERVAL_MS = 5 * 60_000;
export const PING_MIN_MS = 5 * 60_000;
export const PING_MAX_MS = 10 * 60_000;
/** Không bấm gì trong 5 phút thì giữ nguyên báo động. */
export const ARE_YOU_OK_TIMEOUT_MS = 5 * 60_000;

export const clampPingInterval = (ms: number) => Math.min(PING_MAX_MS, Math.max(PING_MIN_MS, Math.round(ms)));

/** Chuyến rủi ro mà chọn 24 giờ thì gợi ý ngắn hơn (chỉ gợi ý, không ép). */
export const shouldSuggestShorterWait = (risk: RiskLevel, hours: number) => risk === 'nui_bien_dao' && hours >= 24;

export type TripStatus = 'ACTIVE' | 'OVERDUE_ASKED' | 'NOTIFIED_RELATIVES' | 'SAFE' | 'RESCUE_SENT' | 'COMPLETED' | string;
export const isClosed = (s: TripStatus) => s === 'SAFE' || s === 'COMPLETED';
export const isAlarm = (s: TripStatus) => s === 'OVERDUE_ASKED' || s === 'NOTIFIED_RELATIVES' || s === 'RESCUE_SENT';

export interface Countdown { overdue: boolean; ms: number; h: number; m: number; s: number }
/** Còn bao lâu tới giờ hẹn; quá giờ thì `overdue` và `ms` là thời gian đã quá (luôn >= 0). */
export function countdown(deadlineMs: number, nowMs: number): Countdown {
  const diff = deadlineMs - nowMs;
  const overdue = diff < 0;
  const ms = Math.abs(diff);
  const total = Math.floor(ms / 1000);
  return { overdue, ms, h: Math.floor(total / 3600), m: Math.floor((total % 3600) / 60), s: total % 60 };
}
export const formatCountdown = (c: Countdown) => {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${c.overdue ? '-' : ''}${p(c.h)}:${p(c.m)}:${p(c.s)}`;
};

/** Hiện nhắc "Bạn đã về chưa?" khi trạng thái là quá giờ, hoặc đã quá giờ hẹn mà máy chủ chưa kịp đổi trạng thái. */
export const shouldAskHome = (status: TripStatus, deadlineMs: number, nowMs: number) =>
  !isClosed(status) && (status === 'OVERDUE_ASKED' || status === 'NOTIFIED_RELATIVES' || status === 'RESCUE_SENT' || nowMs > deadlineMs);

/** Có phải gửi ping định kỳ lúc này không (chỉ khi chế độ leo núi bật, chuyến chưa đóng, trang đang hiện). */
export function pingDue(opts: { hiking: boolean; status: TripStatus; lastPingMs: number | null; nowMs: number; intervalMs?: number; visible?: boolean }): boolean {
  if (!opts.hiking || isClosed(opts.status) || opts.visible === false) return false;
  if (opts.lastPingMs == null) return true;
  return opts.nowMs - opts.lastPingMs >= clampPingInterval(opts.intervalMs ?? PING_INTERVAL_MS);
}

/** Sự kiện cần ping ngay: có mạng lại hoặc mở lại trang. */
export const pingOnEvent = (event: 'online' | 'visible' | 'load', status: TripStatus) => !isClosed(status) && (event === 'online' || event === 'visible' || event === 'load');

/** Hộp "Bạn ổn không?" cần hiện khi chuyến quá giờ hoặc đang báo động (và chưa đóng). */
export const needAreYouOk = (status: TripStatus, deadlineMs: number, nowMs: number) => !isClosed(status) && (isAlarm(status) || nowMs > deadlineMs);

export type AreYouOkAnswer = 'safe' | 'help' | 'timeout' | null;
export interface AreYouOkOutcome {
  /** gửi `safe` lên máy chủ */
  sendSafe: boolean;
  /** giữ báo động; không bao giờ tự tắt */
  keepAlarm: boolean;
  /** tiếp tục ping mỗi lần có mạng */
  keepPinging: boolean;
}
/** Quy tắc: chỉ [Tôi an toàn] mới tắt. [Cần giúp] hoặc hết 5 phút không bấm thì giữ báo động. */
export function resolveAreYouOk(answer: AreYouOkAnswer): AreYouOkOutcome {
  if (answer === 'safe') return { sendSafe: true, keepAlarm: false, keepPinging: false };
  return { sendSafe: false, keepAlarm: true, keepPinging: true };
}
export const isAreYouOkTimedOut = (shownAtMs: number, nowMs: number) => nowMs - shownAtMs >= ARE_YOU_OK_TIMEOUT_MS;

/** Khoảng cách đường chim bay (km) giữa hai điểm, để hiện tạm trên thẻ nếu cần. */
export function trailKm(points: { lat: number; lon: number }[]): number {
  const R = 6371;
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    const dLat = ((b.lat - a.lat) * Math.PI) / 180, dLon = ((b.lon - a.lon) * Math.PI) / 180;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
    total += 2 * R * Math.asin(Math.sqrt(h));
  }
  return total;
}
