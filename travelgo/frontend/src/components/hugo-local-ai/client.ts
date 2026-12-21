import { api } from '../../services/api';

export interface ChatTurn {
  question: string;
  answer: string;
  params: Record<string, unknown>;
}

export interface PlaceCard {
  ten: string;
  diem: number | null;
  gia_tu: number | null;
  url: string;
}

export interface Position { lat: number; lon: number }
export interface Target extends Position { ten: string }
export interface NearbyPlace extends Target { di_m?: number; phut?: number; m?: number | null; nguon?: string; diem?: number | null; gio_mo_cua?: string; url?: string | null }
export interface FoundPlace extends Target {}
import type { NavStep } from './navMath';
export type { NavStep };
export interface RouteResult { meters: number; seconds: number; points: [number, number][]; steps?: NavStep[] }

async function postJson<T>(path: string, body: unknown): Promise<T> {
  const response = await fetch(`/api/ai-local/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data?.success) throw new Error(data?.error?.message || data?.message || 'Dịch vụ bản đồ đang gặp lỗi. Thử lại sau nhé.');
  return data.data as T;
}
export const findRoute = (from: Position, to: Position, profile: 'foot' | 'motorbike' | 'car', locale = 'vi') =>
  postJson<RouteResult>('route', { from: { lat: from.lat, lon: from.lon }, to: { lat: to.lat, lon: to.lon }, profile, locale });
export const findPlaces = (q: string) => postJson<FoundPlace[]>('places', { q });

export interface SoCuu {
  ma: string; ten: string; muc_do?: string; dau_hieu: string[]; buoc: string[]; khong_lam: string[]; khi_nao_goi_115: string; nguon: string[];
  doc_to: string; cpr?: unknown; nguoi_khac?: boolean; loai_nhan?: string;
}

export interface ChatResult {
  dat_cho?: import('./BookingCard').BookingDraft;
  dat_het?: import('./BookingCard').BookingDraft[];
  lich_trinh?: import('./TripCard').TripPlan;
  huy_don?: { id: string; mo_ta: string };
  dang_nhap?: boolean;
  can_the?: boolean;
  cards?: PlaceCard[];
  diem?: NearbyPlace[];
  dan_duong?: Target | null;
  /** true: mở bản đồ dẫn đường ngay (không cần bấm "Xem đường đi"). */
  auto_dan_duong?: boolean;
  can_vi_tri?: boolean;
  /** Nơi khách muốn tới khi chưa có vị trí (chỉ đường chờ vị trí). */
  dich?: Target;
  /** Câu bấm nhanh trả lời thay cho gõ. */
  goi_y?: string[];
  khan_cap?: import('./EmergencyCard').Emergency;
  /** T025: khẩn cấp. `nut_115` luôn true khi intent = khan_cap. */
  intent?: string;
  nut_115?: boolean;
  so_cuu?: SoCuu;
  gui_co_so?: import('./emergencyLogic').GuiCoSo;
  /** Mã dòng nhật ký của câu trả lời này, dùng để chấm 👍/👎. */
  log_id?: number;
  /** Câu hỏi lại ngắn kèm 2–4 nút chọn nhanh; bấm nút = gửi `hoi` như câu của khách. */
  hoi_lai?: { cau_hoi: string; nut: { nhan: string; hoi: string }[] };
  answer: string;
  params: Record<string, unknown>;
  rows: Record<string, unknown>[];
  seconds: number;
}

type StreamEvent =
  | { type: 'status'; text: string }
  | { type: 'token'; text: string }
  | { type: 'cards'; cards: NonNullable<ChatResult['cards']> }
  | { type: 'done'; result: ChatResult; log_id?: number }
  | { type: 'error'; detail: string };

interface Handlers {
  onStatus(text: string): void;
  onToken(text: string): void;
  /** Thẻ nơi / tour gửi trước khi AI viết xong lời; kết quả cuối thay bộ thẻ này. */
  onCards?(cards: NonNullable<ChatResult['cards']>): void;
}

function post(body: string, signal: AbortSignal, token: string | null, path = 'chat') {
  return fetch(`/api/ai-local/${path}`, {
    method: 'POST',
    signal,
    headers: { 'Content-Type': 'application/json', 'X-AI-Session': sessionKey(), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body,
  });
}

export function ask(question: string, history: ChatTurn[], signal: AbortSignal, handlers: Handlers, position: Position | null = null): Promise<ChatResult> {
  return stream('chat', JSON.stringify({ question, history: history.slice(-4), position, client_time: new Date().toISOString() }), signal, handlers);
}

/** Thu ảnh xuống tối đa 1 megapixel và mã hóa JPEG ngay trong trình duyệt (cũng bỏ luôn EXIF, gồm vị trí chụp). */
export async function shrinkImage(file: Blob): Promise<string> {
  const bitmap = await createImageBitmap(file);
  let scale = Math.min(1, Math.sqrt(1_000_000 / (bitmap.width * bitmap.height)));
  for (let attempt = 0; ; attempt++) {
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('canvas');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const data = canvas.toDataURL('image/jpeg', 0.82).split(',')[1];
    if (data.length <= 900_000 || attempt >= 4) { bitmap.close(); return data; }
    scale *= 0.8;
  }
}

export function askPhoto(image: string, question: string, lang: string, signal: AbortSignal, handlers: Handlers, position: Position | null = null): Promise<ChatResult> {
  return stream('photo', JSON.stringify({ image, question, lang, position }), signal, handlers);
}

async function stream(path: string, body: string, signal: AbortSignal, handlers: Handlers): Promise<ChatResult> {
  const token = localStorage.getItem('travelgo_token');
  let response = await post(body, signal, token, path);
  // Phiên đăng nhập hết hạn thì vẫn cho hỏi như khách.
  if (response.status === 401 && token) response = await post(body, signal, null, path);
  if (!response.ok || !response.body) {
    const data = await response.json().catch(() => null);
    throw new Error(data?.error?.message || data?.message || 'Trợ lý AI đang gặp lỗi. Thử lại sau nhé.');
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  for (;;) {
    const { done, value } = await reader.read();
    buffer += done ? decoder.decode() : decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = done ? '' : lines.pop() || '';
    for (const line of lines) {
      if (!line.trim()) continue;
      const event = JSON.parse(line) as StreamEvent;
      if (event.type === 'status') handlers.onStatus(event.text);
      else if (event.type === 'token') handlers.onToken(event.text);
      else if (event.type === 'cards') handlers.onCards?.(event.cards);
      else if (event.type === 'error') throw new Error(event.detail);
      else if (event.type === 'done') return { ...event.result, log_id: event.log_id ?? event.result.log_id };
    }
    if (done) throw new Error('Kết nối bị ngắt giữa chừng. Thử lại nhé.');
  }
}

export interface Suggestion {
  tieu_de: string;
  nhac: string[];
  su_kien: string | null;
  muc: (Target & { url: string | null; ly_do: string; trang_thai: string; con: number | null })[];
}

const MUTED_KEY = 'hugo_ai_suggest_off';
export const SuggestApi = {
  mutedHere: () => { try { return localStorage.getItem(MUTED_KEY) === '1'; } catch { return false; } },
  get: async (lang: string, position: Position | null): Promise<Suggestion | null> => {
    const body = JSON.stringify({ lang, position, client_time: new Date().toISOString() });
    const send = (token: string | null) => fetch('/api/ai-local/suggest', {
      method: 'POST', body, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    });
    try {
      const token = localStorage.getItem('travelgo_token');
      let response = await send(token);
      if (response.status === 401 && token) response = await send(null);
      const data = response.ok ? await response.json() : null;
      return (data?.data as Suggestion | null) ?? null;
    } catch { return null; }
  },
  /** Có thẻ cá nhân thì lưu trên máy chủ; khách vãng lai hoặc chưa có thẻ thì trình duyệt tự nhớ. */
  setOff: async (off: boolean, loggedIn: boolean) => {
    let saved = false;
    if (loggedIn) {
      try { saved = ((await api.put('/ai-local/suggest-off', { off })) as unknown as { data: { saved: boolean } }).data.saved; } catch { saved = false; }
    }
    try {
      if (off && !saved) localStorage.setItem(MUTED_KEY, '1');
      else localStorage.removeItem(MUTED_KEY);
    } catch { /* trình duyệt chặn lưu trữ */ }
  },
};

export const VoiceApi = {
  getSpeak: async (loggedIn: boolean): Promise<boolean> => {
    if (loggedIn) {
      try {
        const saved = ((await api.get('/ai-local/voice-pref')) as unknown as { data: { speak: boolean | null } }).data.speak;
        if (saved !== null) return saved;
      } catch { /* dùng lựa chọn trong trình duyệt */ }
    }
    try { return localStorage.getItem('hugo_ai_speak') === '1'; } catch { return false; }
  },
  rememberSpeak: async (on: boolean, loggedIn: boolean) => {
    let saved = false;
    if (loggedIn) {
      try { saved = ((await api.put('/ai-local/voice-pref', { speak: on })) as unknown as { data: { saved: boolean } }).data.saved; } catch { saved = false; }
    }
    try {
      if (on && !saved) localStorage.setItem('hugo_ai_speak', '1');
      else localStorage.removeItem('hugo_ai_speak');
    } catch { /* trình duyệt chặn lưu trữ */ }
  },
  logConfirm: (entry: { transcript: string; confidence: number; decision: string; lang: string }) => {
    void api.post('/ai-local/voice-confirm-log', entry).catch(() => undefined);
  },
};

export interface PersonalCard {
  fullName: string;
  phone: string;
  email: string | null;
  partySize: number;
  notes: string;
  shareConsent: boolean;
}

// Interceptor của `api` trả thẳng body {success, data}.
export const CardApi = {
  get: async () => ((await api.get('/ai-local/card')) as unknown as { data: PersonalCard | null }).data,
  save: async (card: PersonalCard) => ((await api.put('/ai-local/card', card)) as unknown as { data: PersonalCard }).data,
  remove: async () => { await api.delete('/ai-local/card'); },
};

export type FeedbackReason = 'sai' | 'khong_dung_cau_hoi' | 'thieu' | 'cham' | 'khac';

export function sessionKey(): string {
  try {
    let key = sessionStorage.getItem('hugo_ai_session_key');
    if (!key) {
      key = (crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`).replace(/[^A-Za-z0-9_-]/g, '-').slice(0, 64).padEnd(16, '0');
      sessionStorage.setItem('hugo_ai_session_key', key);
    }
    return key;
  } catch { return 'anonymous'; }
}

/** Khách chấm một câu trả lời. Ném lỗi nếu máy chủ từ chối để giao diện cho bấm lại. */
export async function sendFeedback(logId: number, rating: 'up' | 'down', reason?: FeedbackReason, note?: string): Promise<void> {
  const token = localStorage.getItem('travelgo_token');
  const body = JSON.stringify({ log_id: logId, rating, reason, note: note?.trim().slice(0, 300) || undefined, session_key: sessionKey() });
  const send = (t: string | null) => fetch('/api/ai-local/feedback', {
    method: 'POST', body, headers: { 'Content-Type': 'application/json', 'X-AI-Session': sessionKey(), ...(t ? { Authorization: `Bearer ${t}` } : {}) },
  });
  let response = await send(token);
  if (response.status === 401 && token) response = await send(null);
  const data = await response.json().catch(() => null);
  if (!response.ok || !data?.success) throw new Error(data?.error?.message || data?.message || 'feedback');
}

export interface BadAnswer {
  id: number; createdAt: string; sessionKey?: string | null; question: string; answer: string; intent: string | null; lang: string | null;
  source?: string | null; nRows?: number | null; seconds: number | null; askedBack: boolean; rating: string; reason: FeedbackReason | null;
  note: string | null; fixed: boolean; fixedAt?: string | null; inTestset: boolean;
}
/** Câu bị hỏi lại từ 2 lần liền trở lên; hình dạng chi tiết do backend quyết định nên đọc thoáng. */
export type RepeatedAskBack = string | { question?: string; cau_hoi?: string; count?: number; n?: number; times?: number; lang?: string | null };

// Interceptor của `api` trả thẳng body {success, data}.
export const BadAnswerApi = {
  list: async (fixed: boolean, limit = 50) =>
    ((await api.get('/ai-local/admin/bad-answers', { params: { fixed, limit } })) as unknown as { data: { items: BadAnswer[]; repeatedAskBack: RepeatedAskBack[] } }).data,
  markFixed: async (id: number) => { await api.post(`/ai-local/admin/bad-answers/${id}/fixed`); },
  toTestset: async (id: number) => ((await api.post(`/ai-local/admin/bad-answers/${id}/to-testset`)) as unknown as { alreadyAdded?: boolean }),
};

// ----- T025: khẩn cấp (body trả về qua interceptor là {ok, ...}; lỗi là {ok:false, code, message}) -----
import type { EmergencyMe, RequestView, SendBody } from './emergencyLogic';

const E = '/ai-local/emergency';
const body = <T>(p: Promise<unknown>) => p as unknown as Promise<T>;
export interface SendResult { ok: boolean; id: string | number; groupId?: string | number; warning?: string; targets: RequestView['targets'] }

export const EmergencyApi = {
  me: () => body<EmergencyMe & { ok?: boolean }>(api.get(`${E}/me`)),
  startPhone: (phone: string) => body<{ ok?: boolean; devOtp?: string; warning?: string }>(api.post(`${E}/verify-phone/start`, { phone })),
  confirmPhone: (phone: string, otp: string) => body<{ ok: boolean }>(api.post(`${E}/verify-phone/confirm`, { phone, otp })),
  send: (b: SendBody) => body<SendResult>(api.post(`${E}/requests`, b)),
  get: (id: string | number) => body<RequestView>(api.get(`${E}/requests/${id}`)),
  mineOpen: () => body<RequestView | null>(api.get(`${E}/requests/mine/open`)),
  cancel: (id: string | number) => body<{ ok: boolean }>(api.post(`${E}/requests/${id}/cancel`, {})),
  checkin: (id: string | number, pos: Position) => body<{ ok: boolean }>(api.post(`${E}/requests/${id}/checkin`, { lat: pos.lat, lon: pos.lon })),
};
