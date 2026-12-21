/**
 * "Chế độ leo núi" (T025 mục F). Trung thực về giới hạn của web:
 * - Screen Wake Lock chỉ giữ màn hình sáng khi trang đang mở (tốn pin).
 * - Web/PWA KHÔNG gửi được GPS khi máy khóa màn hình hoặc đóng trình duyệt. Đây KHÔNG phải "theo dõi ngầm".
 * - Vị trí chỉ gửi mỗi 5–10 phút khi trang đang mở, ngay khi trang hiện lại (visibilitychange) hoặc có mạng lại (online).
 * - Phần chính là hẹn giờ ở máy chủ; chế độ này chỉ giúp có "vị trí cuối" mới hơn.
 * Hướng phát triển: đóng gói Capacitor để gửi vị trí nền thật.
 */
import { SafetyApi, batteryPct, getPosition } from './safetyClient';
import { PING_INTERVAL_MS, clampPingInterval, isClosed, pingDue, pingOnEvent } from './safetyLogic';

interface WakeLockSentinelLike { release(): Promise<void>; addEventListener?(t: string, cb: () => void): void }
export const wakeLockSupported = () => typeof navigator !== 'undefined' && 'wakeLock' in navigator;

export interface HikingOptions {
  tripId: string;
  getStatus(): string;
  intervalMs?: number;
  /** Mỗi lần gửi xong (hoặc lỗi) để giao diện hiện giờ gửi cuối; không truyền toạ độ ra ngoài. */
  onPing?(result: { ok: boolean; at: number; status?: string; noGps?: boolean }): void;
  onWakeLock?(active: boolean): void;
}

export class HikingMode {
  private timer: ReturnType<typeof setInterval> | null = null;
  private lock: WakeLockSentinelLike | null = null;
  private lastPing: number | null = null;
  private running = false;
  private busy = false;
  constructor(private o: HikingOptions) {}

  async start() {
    if (this.running) return;
    this.running = true;
    document.addEventListener('visibilitychange', this.onVisible);
    window.addEventListener('online', this.onOnline);
    this.timer = setInterval(() => this.tick(), 30_000);
    await this.acquireLock();
    await this.ping();
  }

  stop() {
    this.running = false;
    document.removeEventListener('visibilitychange', this.onVisible);
    window.removeEventListener('online', this.onOnline);
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    void this.lock?.release().catch(() => {});
    this.lock = null;
    this.o.onWakeLock?.(false);
  }

  private async acquireLock() {
    if (!wakeLockSupported()) { this.o.onWakeLock?.(false); return; }
    try {
      this.lock = await (navigator as unknown as { wakeLock: { request(t: 'screen'): Promise<WakeLockSentinelLike> } }).wakeLock.request('screen');
      this.lock.addEventListener?.('release', () => this.o.onWakeLock?.(false));
      this.o.onWakeLock?.(true);
    } catch { this.o.onWakeLock?.(false); }
  }

  private onVisible = () => {
    if (document.visibilityState !== 'visible' || !this.running) return;
    // Wake lock tự nhả khi trang bị ẩn; xin lại khi hiện lại.
    void this.acquireLock();
    if (pingOnEvent('visible', this.o.getStatus())) void this.ping();
  };
  private onOnline = () => { if (this.running && pingOnEvent('online', this.o.getStatus())) void this.ping(); };

  private tick() {
    if (pingDue({ hiking: this.running, status: this.o.getStatus(), lastPingMs: this.lastPing, nowMs: Date.now(), intervalMs: clampPingInterval(this.o.intervalMs ?? PING_INTERVAL_MS), visible: document.visibilityState === 'visible' })) void this.ping();
  }

  async ping() {
    if (this.busy || isClosed(this.o.getStatus())) return;
    this.busy = true;
    try {
      const pos = await getPosition();
      if (!pos) { this.o.onPing?.({ ok: false, at: Date.now(), noGps: true }); return; }
      const res = await SafetyApi.ping(this.o.tripId, pos.lat, pos.lon, await batteryPct());
      this.lastPing = Date.now();
      this.o.onPing?.({ ok: true, at: this.lastPing, status: res.trangThai });
    } catch { this.o.onPing?.({ ok: false, at: Date.now() }); }
    finally { this.busy = false; }
  }
}
