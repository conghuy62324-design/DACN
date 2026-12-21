/**
 * Logic thuần của giao diện khẩn cấp (T025): chọn nút gọi, trạng thái gửi, trạng thái từng nơi nhận, vuốt giữ 1 s.
 * Không đụng DOM, không in dữ liệu cá nhân ra console.
 */

export type Loai = 'y_te' | 'cuu_ho' | 'ca_hai';
export type Status = 'PENDING' | 'ACCEPTED' | 'DECLINED' | 'EXPIRED' | 'CANCELLED' | 'FAKE' | 'DONE' | 'NO_TAKER';

export interface GuiCoSo { cho_phep: boolean; ly_do: 'dua_thu' | null; loai: Loai; ma: string | null; trieu_chung: string }
export interface EmergencyResultLike { intent?: string; nut_115?: boolean; gui_co_so?: Partial<GuiCoSo> | null }

export interface EmergencyMe {
  phoneVerified: boolean; emergencyLocked: boolean; accountLocked: boolean; openRequestId: string | number | null;
  usedToday: number; maxPerDay: number;
  trust?: { score: number; label: string };
  consentShare?: { enabled: boolean; ageOrConditions?: string };
  contacts?: { ten: string; sdt: string; quanHe: string; dongY: boolean }[];
}

export interface Target { requestId: string | number; loai: 'y_te' | 'cuu_ho'; tenCoSo: string; soDienThoai?: string; khoangCachM: number | null; status: Status; acceptedAt?: string; etaPhut?: number }
export interface RequestView { id: string | number; groupId?: string | number; status: Status; createdAt: string; trieuChung?: string; targets: Target[]; timeline: { at: string; text: string }[] }

export const WAIT_SECONDS = 60;
export const HOLD_MS = 1000;
export const POLL_MS = 2500;
export const CHECKIN_MS = 30000;

export const isEmergency = (r: EmergencyResultLike | null | undefined) => !!r && (r.intent === 'khan_cap' || r.nut_115 === true);

/** Nút gọi theo thứ tự: 115 luôn đầu; 112 thêm khi cần cứu hộ; không phụ thuộc đăng nhập/mạng/giới hạn. */
export function callButtons(r: EmergencyResultLike | null | undefined): { so: string; nhan: string }[] {
  if (!isEmergency(r)) return [];
  const out = [{ so: '115', nhan: 'Cấp cứu y tế' }];
  const loai = r?.gui_co_so?.loai;
  if (loai === 'cuu_ho' || loai === 'ca_hai') out.push({ so: '112', nhan: 'Cứu nạn, cứu hộ' });
  return out;
}

export const facilityKind = (loai: Loai | undefined): 'y_te' | 'cuu_ho' | 'ca_hai' => (loai === 'cuu_ho' || loai === 'ca_hai' ? loai : 'y_te');

export type SenderState = 'hidden' | 'login' | 'verify' | 'account_locked' | 'locked' | 'over_limit' | 'open' | 'ready';

/** Khối "Gửi yêu cầu tới cơ sở" ở trạng thái nào. Mọi trạng thái trừ `ready`/`open` chỉ còn 115 + thẻ sơ cứu. */
export function senderState(gui: Partial<GuiCoSo> | null | undefined, loggedIn: boolean, me: EmergencyMe | null): SenderState {
  if (!gui?.cho_phep) return 'hidden';
  if (!loggedIn) return 'login';
  if (!me) return 'login';
  if (me.accountLocked) return 'account_locked';
  if (me.emergencyLocked) return 'locked';
  if (me.openRequestId != null) return 'open';
  if (!me.phoneVerified) return 'verify';
  if (me.usedToday >= (me.maxPerDay || 3)) return 'over_limit';
  return 'ready';
}

export interface Pos { lat: number; lon: number; accuracy?: number }
export const validPos = (p: Partial<Pos> | null | undefined): p is Pos =>
  !!p && typeof p.lat === 'number' && typeof p.lon === 'number' && Number.isFinite(p.lat) && Number.isFinite(p.lon)
  && Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180 && !(p.lat === 0 && p.lon === 0);

/** Phân tích chữ khách gõ tay "16.0544, 108.2022" hoặc "16.0544 108.2022". */
export function parseLatLon(text: string): Pos | null {
  const m = text.trim().match(/^(-?\d{1,3}(?:[.,]\d+)?)\s*[,;\s]\s*(-?\d{1,3}(?:[.,]\d+)?)$/);
  if (!m) return null;
  const p = { lat: Number(m[1].replace(',', '.')), lon: Number(m[2].replace(',', '.')) };
  return validPos(p) ? p : null;
}

export interface SendBody {
  loai: Loai; ma: string | null; trieuChung: string; lat: number; lon: number; accuracy?: number; phone: string; ngonNgu: string;
  shareProfile: boolean; xacNhanVuot: true; thietBi: string; buocDaLam: string[];
}

/** Chỉ dựng được khi đủ điều kiện: GPS hợp lệ, SĐT, đã vuốt xác nhận. */
export function buildSendBody(input: { gui: GuiCoSo; text: string; pos: Pos | null; phone: string; lang: string; share: boolean; device: string; done: string[]; swiped: boolean }): SendBody | null {
  if (!input.swiped || !validPos(input.pos) || !input.phone.trim()) return null;
  return {
    loai: input.gui.loai, ma: input.gui.ma ?? null, trieuChung: (input.text || input.gui.trieu_chung || '').slice(0, 300),
    lat: input.pos.lat, lon: input.pos.lon, accuracy: input.pos.accuracy, phone: input.phone.trim(), ngonNgu: input.lang,
    shareProfile: input.share, xacNhanVuot: true, thietBi: input.device, buocDaLam: input.done.slice(0, 40),
  };
}

export function deviceId(store: Pick<Storage, 'getItem' | 'setItem'>, rand: () => string = () => Math.random().toString(36).slice(2) + Date.now().toString(36)): string {
  try {
    const old = store.getItem('hugo_device_id');
    if (old) return old;
    const id = `d-${rand()}`;
    store.setItem('hugo_device_id', id);
    return id;
  } catch { return `d-${rand()}`; }
}

// ----- vuốt giữ -----
/** Tiến độ 0..1: cần vừa kéo tới cuối (dist = tỉ lệ quãng đường, đạt ở 0.9) vừa giữ đủ HOLD_MS. */
export function holdProgress(dist: number, elapsedMs: number, holdMs = HOLD_MS): number {
  const d = Math.min(1, Math.max(0, dist / 0.9));
  const e = Math.min(1, Math.max(0, elapsedMs / holdMs));
  return Math.min(d, e);
}
export const holdDone = (dist: number, elapsedMs: number, holdMs = HOLD_MS) => holdProgress(dist, elapsedMs, holdMs) >= 1;
/** Phương án bàn phím: giữ phím Enter/Space đủ HOLD_MS. */
export const keyHoldDone = (elapsedMs: number, holdMs = HOLD_MS) => elapsedMs >= holdMs;

// ----- trạng thái -----
export const TERMINAL: Status[] = ['CANCELLED', 'FAKE', 'DONE', 'NO_TAKER'];
export const isOpenStatus = (s: Status) => !TERMINAL.includes(s);

export interface TargetView { text: string; vars: Record<string, string | number>; tone: 'wait' | 'ok' | 'bad' | 'end'; counting: boolean }

export const kmText = (m: number | null | undefined): string => (m == null ? '' : m < 1000 ? `${Math.max(10, Math.round(m / 10) * 10)} m` : `${(m / 1000).toFixed(1).replace('.', ',')} km`);

/** Dòng trạng thái cho một nơi nhận. `next` là tên nơi được chuyển tới (nếu biết). */
export function targetView(t: Target, next?: string): TargetView {
  const who = t.tenCoSo;
  const d = kmText(t.khoangCachM);
  const vars = { ten: who, km: d, phut: t.etaPhut ?? '', next: next ?? '', so: t.loai === 'cuu_ho' ? '112' : '115' };
  switch (t.status) {
    case 'ACCEPTED': return { text: d ? '{ten} đã tiếp nhận, cách {km} — đang đến' : '{ten} đã tiếp nhận — đang đến', vars, tone: 'ok', counting: false };
    case 'PENDING': return { text: 'Đang chờ {ten}… (60 s chưa ai nhận sẽ tự gửi cơ sở kế)', vars, tone: 'wait', counting: true };
    case 'DECLINED': case 'EXPIRED':
      return { text: next ? '{ten} không nhận được → đã chuyển sang {next}' : '{ten} không nhận được', vars, tone: 'bad', counting: false };
    case 'NO_TAKER': return { text: 'Hết cơ sở nhận: hãy gọi {so}', vars, tone: 'bad', counting: false };
    case 'CANCELLED': return { text: 'Đã hủy yêu cầu tới {ten}', vars, tone: 'end', counting: false };
    case 'FAKE': return { text: 'Yêu cầu bị cơ sở đánh dấu không đúng sự thật', vars, tone: 'bad', counting: false };
    case 'DONE': return { text: '{ten} đã xử lý xong', vars, tone: 'end', counting: false };
    default: return { text: '{ten}', vars, tone: 'wait', counting: false };
  }
}

/** Giây còn lại của đồng hồ 60 s tính từ mốc gần nhất (tạo yêu cầu / sự kiện cuối của timeline). */
export function secondsLeft(view: Pick<RequestView, 'createdAt' | 'timeline'>, nowMs: number, waitS = WAIT_SECONDS): number {
  const last = [...(view.timeline ?? [])].reverse().map(e => Date.parse(e.at)).find(x => Number.isFinite(x));
  const from = Math.max(Date.parse(view.createdAt) || 0, last ?? 0);
  return Math.max(0, waitS - Math.floor((nowMs - from) / 1000));
}

/** Cần nhắc gọi 115/112 khi mọi nơi đã hết hoặc tất cả đều không nhận. */
export function needCallNow(view: RequestView): boolean {
  const ts = view.targets;
  if (!ts.length) return false;
  if (ts.some(t => t.status === 'NO_TAKER') || view.status === 'NO_TAKER') return true;
  return ts.every(t => t.status === 'DECLINED' || t.status === 'EXPIRED' || t.status === 'FAKE');
}

export const canCancel = (view: RequestView) => isOpenStatus(view.status) && !view.targets.every(t => !isOpenStatus(t.status));

export const SPEECH_LOCALE: Record<string, string> = { vi: 'vi-VN', en: 'en-US', ko: 'ko-KR', zh: 'zh-CN', ja: 'ja-JP' };
export const speechLocale = (lang: string) => SPEECH_LOCALE[lang] ?? 'vi-VN';

/** Gợi ý ngôn ngữ đọc: ưu tiên giọng trùng mã ngôn ngữ. */
export function pickVoice<V extends { lang: string }>(voices: V[], lang: string): V | undefined {
  const loc = speechLocale(lang).toLowerCase();
  return voices.find(v => v.lang.toLowerCase().replace('_', '-') === loc) ?? voices.find(v => v.lang.toLowerCase().startsWith(loc.slice(0, 2)));
}
