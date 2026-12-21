import React, { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Camera, ChevronRight, Database, ExternalLink, LocateFixed, Map as MapIcon, MapPin, Maximize2, Sparkles, Hotel, Utensils, Mountain, Phone, Mic, Navigation, RotateCcw, Send, ShieldCheck, Square, Star, ThumbsDown, ThumbsUp, Volume2, VolumeX, X } from 'lucide-react';
import { HuGoAiIcon } from '../brand/HuGoBrand';
import { TravelPhoto } from '../hotels/TravelPhoto';
import { useAuth } from '../../context/AuthContext';
import { BookingCard, CancelButton, type ArmedBooking, type BookingDraft } from './BookingCard';
import { useVoice } from './useVoice';
import { confirmationStep, shouldReview, speakCommand } from './voiceRules';
import { TripCard, type TripPlan } from './TripCard';
import { EmergencyCard, type Emergency, type EmergencyExtra } from './EmergencyCard';
import { EmergencyDock } from './EmergencyStatus';
import { isEmergency } from './emergencyLogic';
import { SuggestCard } from './SuggestCard';
import { LANGS, LangContext, initialLang, saveLang, translate, useT, type Lang } from './i18n';
import { HUGO_OPEN_CHAT_EVENT, type HuGoOpenChatDetail } from './openChat';
import { HuGoMascot } from './HuGoMascot';
import { ask, askPhoto, sendFeedback, shrinkImage, VoiceApi, type ChatTurn, type FeedbackReason, type NearbyPlace, type PlaceCard, type Position, type Target } from './client';

const MapView = React.lazy(() => import('./MapView'));

interface Message {
  id: number;
  role: 'user' | 'ai';
  text: string;
  /** Ảnh khách gửi kèm, dạng data URL, chỉ nằm trong bộ nhớ của trang. */
  photo?: string;
  /** Bản tiếng Việt của câu trả lời khi trợ lý trả lời bằng ngôn ngữ khác. */
  vi?: string;
  rows?: Record<string, unknown>[];
  cards?: PlaceCard[];
  places?: NearbyPlace[];
  route?: Target | null;
  needPosition?: string;
  /** Nơi khách muốn tới nhưng chưa có vị trí: có thêm nút mở thẳng Google Maps. */
  dest?: Target;
  suggest?: string[];
  booking?: BookingDraft;
  bookings?: BookingDraft[];
  trip?: TripPlan;
  emergency?: Emergency;
  emergencyExtra?: EmergencyExtra;
  cancel?: string;
  link?: { to: string; label: string };
  failed?: boolean;
  logId?: number;
  askBack?: { cau_hoi: string; nut: { nhan: string; hoi: string }[] };
  /** AI đã chắc đích: bản đồ dẫn đường tự mở, không cần bấm "Xem đường đi". */
  autoNav?: boolean;
}

const suggestionIcons = [Hotel, Utensils, Mountain];
const SUGGESTIONS = [
  'Khách sạn nào ở Đà Lạt được đánh giá cao nhất?',
  'Gợi ý quán ăn ngon ở Huế',
  'Tour Sa Pa 3 ngày giá bao nhiêu?',
];

let nextId = 1;

function Cards({ cards, onOpen }: { cards: PlaceCard[]; onOpen(): void }) {
  const t = useT();
  return (
    <ul className="mt-2 space-y-1.5">
      {cards.filter(c => /^\/(hotels|restaurants|places|tours)\/[\w-]+$/.test(c.url)).map(c => (
        <li key={c.url}>
          <Link to={c.url} onClick={onOpen}
            className="flex min-h-11 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-left hover:border-[#F25C05]">
            <span className="min-w-0 flex-1">
              <span className="block text-xs font-semibold text-slate-900">{c.ten}</span>
              <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-slate-500">
                {c.diem != null && <span className="inline-flex items-center gap-0.5"><Star size={11} className="fill-amber-400 text-amber-400" aria-hidden="true" />{c.diem.toLocaleString('vi-VN')}/5</span>}
                {c.gia_tu != null && <span>{c.gia_tu === 0 ? t('Miễn phí') : t('Từ {x}', { x: `${c.gia_tu.toLocaleString('vi-VN')}đ` })}</span>}
              </span>
            </span>
            <ChevronRight size={16} className="shrink-0 text-[#EA580C]" aria-hidden="true" />
          </Link>
        </li>
      ))}
    </ul>
  );
}

const REASONS: [FeedbackReason, string][] = [['sai', 'Sai'], ['khong_dung_cau_hoi', 'Không đúng câu hỏi'], ['thieu', 'Thiếu'], ['cham', 'Chậm'], ['khac', 'Khác']];

function FeedbackBar({ logId }: { logId: number }) {
  const t = useT();
  const [state, setState] = useState<'idle' | 'reason' | 'done'>('idle');
  const [reason, setReason] = useState<FeedbackReason | null>(null);
  const [note, setNote] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(false);
  const submit = async (rating: 'up' | 'down') => {
    if (sending) return;
    setSending(true); setError(false);
    try { await sendFeedback(logId, rating, rating === 'down' ? reason ?? 'khac' : undefined, rating === 'down' ? note : undefined); setState('done'); }
    catch { setError(true); }
    finally { setSending(false); }
  };
  if (state === 'done') return <p role="status" className="mt-2 text-[11px] text-slate-500">{t('Cảm ơn bạn!')}</p>;
  return (
    <div className="mt-2">
      <div className="flex items-center gap-1" role="group" aria-label={t('Câu trả lời này có ích không?')}>
        <button type="button" disabled={sending} onClick={() => void submit('up')} aria-label={t('Hữu ích')} title={t('Hữu ích')}
          className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-white hover:text-[#EA580C] disabled:opacity-50"><ThumbsUp size={15} aria-hidden="true" /></button>
        <button type="button" disabled={sending} onClick={() => setState(state === 'reason' ? 'idle' : 'reason')} aria-expanded={state === 'reason'} aria-label={t('Chưa tốt')} title={t('Chưa tốt')}
          className={`flex h-9 w-9 items-center justify-center rounded-lg hover:bg-white hover:text-rose-700 disabled:opacity-50 ${state === 'reason' ? 'bg-white text-rose-700' : 'text-slate-500'}`}><ThumbsDown size={15} aria-hidden="true" /></button>
      </div>
      {state === 'reason' && (
        <div className="mt-1 space-y-1.5 rounded-xl border border-slate-200 bg-white p-2">
          <p className="text-[11px] font-semibold text-slate-600">{t('Có chỗ nào chưa ổn?')}</p>
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={t('Có chỗ nào chưa ổn?')}>
            {REASONS.map(([code, label]) => (
              <button key={code} type="button" role="radio" aria-checked={reason === code} onClick={() => setReason(code)}
                className={`min-h-8 rounded-full border px-2.5 text-[11px] font-semibold ${reason === code ? 'border-rose-600 bg-rose-50 text-rose-800' : 'border-slate-300 text-slate-700 hover:border-[#F25C05]'}`}>{t(label)}</button>
            ))}
          </div>
          <textarea value={note} onChange={e => setNote(e.target.value)} maxLength={300} rows={2} aria-label={t('Ghi chú thêm (không bắt buộc)')} placeholder={t('Ghi chú thêm (không bắt buộc)')}
            className="w-full resize-none rounded-lg border border-slate-300 px-2 py-1.5 text-xs outline-none focus:border-[#F25C05]" />
          {error && <p role="alert" className="text-[11px] text-rose-700">{t('Chưa gửi được, bạn thử lại nhé.')}</p>}
          <button type="button" disabled={sending} onClick={() => void submit('down')}
            className="min-h-9 rounded-lg bg-[#F25C05] px-3 text-xs font-semibold text-white disabled:bg-slate-300">{t('Gửi')}</button>
        </div>
      )}
      {state !== 'reason' && error && <p role="alert" className="text-[11px] text-rose-700">{t('Chưa gửi được, bạn thử lại nhé.')}</p>}
    </div>
  );
}

function placeDetails(p: NearbyPlace, t: ReturnType<typeof useT>) {
  const meters = p.di_m ?? p.m;
  const bits: string[] = [];
  if (meters != null) bits.push(meters < 1000 ? `${Math.max(10, Math.round(meters / 10) * 10)} m` : `${(meters / 1000).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} km`);
  if (p.diem != null) bits.push(`★ ${p.diem.toLocaleString('vi-VN')}/5`);
  else if (p.nguon === 'osm') bits.push(t('chưa có đánh giá'));
  if (p.gio_mo_cua) bits.push(t('mở {x}', { x: p.gio_mo_cua }));
  return bits.join(' · ');
}

function RowsView({ rows }: { rows: Record<string, unknown>[] }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-2">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open}
        className="inline-flex min-h-9 items-center gap-1.5 text-xs font-semibold text-[#083B63] hover:underline">
        <Database size={14} aria-hidden="true" />
        {open ? t('Ẩn dữ liệu đã dùng') : t('Xem dữ liệu đã dùng ({n})', { n: rows.length })}
      </button>
      {open && (
        <div className="mt-1 max-h-56 space-y-2 overflow-y-auto">
          {rows.map((row, i) => (
            <dl key={i} className="rounded-lg bg-slate-50 p-2 text-[11px] leading-snug text-slate-700">
              {Object.entries(row).map(([key, value]) => (
                <div key={key} className="flex gap-2">
                  <dt className="w-28 shrink-0 text-slate-400">{key.replace(/_/g, ' ')}</dt>
                  <dd className="min-w-0 break-words">{typeof value === 'object' ? JSON.stringify(value) : String(value)}</dd>
                </div>
              ))}
            </dl>
          ))}
        </div>
      )}
    </div>
  );
}

export function HugoLocalChat() {
  const { user } = useAuth();
  const location = useLocation();
  const isFullAssistantPage = location.pathname === '/assistant';
  const [lang, setLang] = useState<Lang>(initialLang);
  const t = (text: string, vars?: Record<string, string | number>) => translate(lang, text, vars);
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [history, setHistory] = useState<ChatTurn[]>([]);
  const [input, setInput] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const abort = useRef<AbortController | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  // Vị trí chỉ nằm trong bộ nhớ của trang này, không lưu xuống đâu cả.
  const [position, setPosition] = useState<Position | null>(null);
  const [map, setMap] = useState<{ target: Target | null; auto?: boolean } | null>(null);
  const [locating, setLocating] = useState('');
  const waiting = useRef('');
  const [photo, setPhoto] = useState<string | null>(null);
  // id tin đã bấm một nút hỏi lại: mỗi câu hỏi lại chỉ bấm được một lần.
  const [answeredBack, setAnsweredBack] = useState<Set<number>>(new Set());
  const picker = useRef<HTMLInputElement>(null);

  // ----- giọng nói (T017) -----
  const [speak, setSpeak] = useState(false);
  const speaking = useRef(false);
  speaking.current = speak;
  const [handsFree, setHandsFree] = useState(false);
  // Chế độ riêng tư: nhận giọng (Whisper) và đọc (Piper) ngay trong máy này. Nhớ trong trình duyệt.
  const [privateVoice, setPrivateVoice] = useState(() => { try { return localStorage.getItem('hugo_voice_private') === '1'; } catch { return false; } });
  const changePrivate = (on: boolean) => {
    voice.stop(); voice.hush(); setHandsFree(false); setPrivateVoice(on);
    try { if (on) localStorage.setItem('hugo_voice_private', '1'); else localStorage.removeItem('hugo_voice_private'); } catch { /* trình duyệt chặn lưu trữ */ }
  };
  const [usedMic, setUsedMic] = useState(false);
  const armed = useRef(new Map<string, ArmedBooking>());
  const [armedTick, setArmedTick] = useState(0);
  // id của thẻ đã được đọc lại cho khách; xác nhận bằng giọng chỉ tính với đúng thẻ này.
  const readBack = useRef('');
  const onArm = useCallback((id: string, card: ArmedBooking | null) => {
    if (card) armed.current.set(id, card); else armed.current.delete(id);
    setArmedTick(n => n + 1);
  }, []);
  const note = (text: string) => {
    setMessages(m => [...m, { id: nextId++, role: 'ai', text }]);
    if (speaking.current) voice.say(text);
  };
  const applySpeak = (on: boolean) => {
    setSpeak(on); speaking.current = on;
    if (!on) { voice.hush(); setHandsFree(false); }
  };
  const readBooking = (card: ArmedBooking) => {
    readBack.current = card.id;
    const text = t('Mình đọc lại: {kind} ở {place}, {when}, {people} người. Số điện thoại sẽ gửi: {phone}. Nói hoặc gõ “xác nhận”, hoặc bấm Đặt để mình gửi; cần sửa gì bạn cứ nói.',
      { kind: card.kind, place: card.place, when: card.when, people: card.people, phone: card.phone });
    setMessages(m => [...m, { id: nextId++, role: 'ai', text }]);
    if (speaking.current) voice.say(text.replace(card.phone, card.phone.split('').join(' ')));
  };
  /** Xử lý tại chỗ lệnh đọc to và lời xác nhận đặt chỗ. Trả về true nếu câu này không cần gửi cho trợ lý. */
  const handleLocally = (said: string, confidence: number | null): boolean => {
    const command = speakCommand(said);
    if (command) {
      applySpeak(command.on);
      if (command.remember || !command.on) void VoiceApi.rememberSpeak(command.on && command.remember, !!user);
      if (command.only) {
        setMessages(m => [...m, { id: nextId++, role: 'user', text: said }]);
        setInput('');
        note(t(command.on ? 'Đã bật đọc to. Nói “thôi đừng đọc nữa” để tắt.' : 'Đã tắt đọc to.'));
        return true;
      }
    }
    const cards = [...armed.current.values()];
    const step = confirmationStep(said, lang, confidence, cards.map(c => c.id), readBack.current);
    if (step === 'pass') return false;
    const own = () => { setMessages(m => [...m, { id: nextId++, role: 'user', text: said }]); setInput(''); };
    const log = (outcome: string) => { if (confidence !== null && user) VoiceApi.logConfirm({ transcript: said, confidence, decision: outcome, lang }); };
    own();
    if (step === 'many') { log('hoi_lai_nhieu_the'); note(t('Có nhiều thẻ đặt chỗ đang chờ, bạn bấm nút Đặt trên từng thẻ nhé.')); return true; }
    const card = cards[0];
    if (step === 'ask') { log('hoi_lai'); note(t('Mình nghe chưa rõ, bạn nói lại hoặc bấm nút Đặt nhé.')); return true; }
    if (step === 'read_back') { log('doc_lai_truoc'); readBooking(card); return true; }
    log('gui');
    armed.current.clear();
    note(t('Đang gửi yêu cầu…'));
    card.book();
    return true;
  };
  const voice = useVoice(lang, {
    onInterim: text => setInput(text),
    onFinal: (text, confidence) => {
      if (!text || busy) return;
      if (handleLocally(text, confidence)) return;
      if (shouldReview(text, lang, confidence)) {
        setInput(text);
        note(t('Mình nghe: “{x}”. Đúng không? Sửa nếu cần rồi bấm Gửi.', { x: text }));
        return;
      }
      void send(text, position, true);
    },
    onError: code => setLocating(t(code === 'local-down' ? 'Giọng nói trong máy chưa chạy. Bạn gõ chữ hoặc tắt chế độ riêng tư nhé.'
      : code === 'local' ? 'Mình chưa nghe được. Bạn thử lại hoặc gõ chữ nhé.'
      : 'Trình duyệt chưa cho dùng mic. Bạn cho phép mic hoặc gõ chữ nhé.')),
  }, privateVoice);
  // Thẻ đặt chỗ vừa hiện, hoặc chi tiết vừa đổi: đọc lại ngay, để khách chỉ cần xác nhận một lần.
  useEffect(() => {
    const cards = [...armed.current.values()];
    if (cards.length === 1 && readBack.current !== cards[0].id) readBooking(cards[0]);
  }, [armedTick]);
  // Hội thoại liên tục: đọc xong câu trả lời thì nghe tiếp.
  useEffect(() => {
    if (!handsFree || !speak || !open || busy || voice.listening) return;
    const timer = window.setInterval(() => {
      if (!voice.isSpeaking()) { window.clearInterval(timer); voice.listen(); }
    }, 700);
    return () => window.clearInterval(timer);
  }, [handsFree, speak, open, busy, voice.listening, voice.listen]);

  const reset = () => {
    voice.stop(); voice.hush();
    armed.current.clear(); readBack.current = '';
    abort.current?.abort();
    abort.current = null;
    setMessages([]); setHistory([]); setAnsweredBack(new Set()); setStatus(''); setBusy(false);
    setMap(null); setLocating(''); waiting.current = ''; setPhoto(null);
  };

  // Đổi tài khoản (đăng nhập / đăng xuất) thì không giữ hội thoại của người trước.
  const owner = user?.id ?? null;
  // Riêng trường hợp khách vừa đăng nhập để đặt chỗ thì giữ lại, để chỉ cần nói "đặt đi".
  const previousOwner = useRef(owner);
  const latest = useRef(history);
  latest.current = history;
  useEffect(() => {
    const wasGuest = previousOwner.current === null && owner !== null;
    previousOwner.current = owner;
    if (wasGuest && latest.current[latest.current.length - 1]?.params.intent === 'dat_cho') return;
    reset(); setPosition(null);
  }, [owner]);
  useEffect(() => () => abort.current?.abort(), []);
  useEffect(() => { let live = true; void VoiceApi.getSpeak(owner !== null).then(on => { if (live && on) applySpeak(true); }); return () => { live = false; }; }, [owner]);
  useEffect(() => { if (!open) { voice.stop(); voice.hush(); setHandsFree(false); } }, [open]);
  useEffect(() => { list.current?.scrollTo({ top: list.current.scrollHeight }); }, [messages, status]);
  useEffect(() => { if (open) field.current?.focus(); }, [open]);

  const send = async (raw: string, at: Position | null = position, spoken = false) => {
    const question = raw.trim();
    const attached = photo;
    if ((!question && !attached) || busy) return;
    if (!spoken && !attached && handleLocally(question, null)) return;
    voice.hush();
    const controller = new AbortController();
    abort.current = controller;
    const answerId = nextId++;
    setMessages(m => [...m, { id: nextId++, role: 'user', text: question, photo: attached ? `data:image/jpeg;base64,${attached}` : undefined }]);
    setInput(''); setPhoto(null); setBusy(true); setStatus(t(attached ? 'Đang xem ảnh…' : 'Đang hiểu câu hỏi…'));
    let text = '';
    const show = (patch: Partial<Message>) => setMessages(m =>
      m.some(x => x.id === answerId) ? m.map(x => x.id === answerId ? { ...x, ...patch } : x) : [...m, { id: answerId, role: 'ai', text: '', ...patch }]);
    try {
      const handlers = {
        onStatus: (s: string) => { if (abort.current === controller) setStatus(attached ? t('Đang xem ảnh…') : s); },
        onToken: (piece: string) => { if (abort.current !== controller) return; text += piece; setStatus(''); show({ text }); if (speaking.current) voice.feed(text, false); },
        onCards: (cards: PlaceCard[]) => { if (abort.current === controller) show({ cards }); },
      };
      const result = attached ? await askPhoto(attached, question, lang, controller.signal, handlers, at) : await ask(question, history, controller.signal, handlers, at);
      if (abort.current !== controller) return;
      if (speaking.current) voice.feed(result.answer, true);
      // T024: AI đã chắc đích và dặn tự dẫn đường: mở bản đồ ngay; chưa có vị trí thì tự xin GPS.
      const navTarget = result.auto_dan_duong ? (result.dan_duong ?? (result.can_vi_tri ? result.dich : undefined)) ?? null : null;
      const waitGps = !!navTarget && !at;
      if (navTarget && at) setMap({ target: navTarget, auto: true });
      else if (spoken && result.dan_duong && !navTarget) setMap({ target: result.dan_duong });
      show({
        text: result.answer, vi: typeof result.params?.tra_loi_vi === 'string' ? result.params.tra_loi_vi : undefined, rows: result.rows, cards: result.cards, places: result.diem, route: waitGps ? undefined : result.dan_duong, autoNav: !!navTarget, needPosition: result.can_vi_tri && !waitGps ? question : undefined, dest: result.dich, suggest: result.goi_y,
        booking: result.dat_cho, bookings: result.dat_het, trip: result.lich_trinh, cancel: result.huy_don?.id, emergency: result.khan_cap,
        emergencyExtra: isEmergency(result) || result.so_cuu ? { intent: result.intent, nut_115: result.nut_115, so_cuu: result.so_cuu, gui_co_so: result.gui_co_so, question, loggedIn: !!user, manualPosition: at } : undefined,
        logId: result.log_id, askBack: result.hoi_lai?.nut?.length ? result.hoi_lai : undefined,
        link: result.dang_nhap ? { to: '/login', label: t('Đăng nhập') } : result.can_the ? { to: '/profile', label: t('Mở thẻ cá nhân') } : undefined,
      });
      if (question) setHistory(h => [...h, { question, answer: result.answer, params: result.params }].slice(-4));
      if (navTarget && waitGps) autoLocate(navTarget, question, show);
    } catch (error) {
      if (abort.current !== controller || controller.signal.aborted) return;
      show({ text: error instanceof Error && error.message !== 'Failed to fetch' ? error.message : t('Không kết nối được tới máy chủ. Thử lại nhé.'), failed: true });
    } finally {
      if (abort.current === controller) { abort.current = null; setBusy(false); setStatus(''); }
    }
  };

  // Mở khung chat từ nơi khác trên web (openHuGoChat): có câu mẫu thì gửi luôn, đang bận thì điền sẵn vào ô nhập.
  const latestSend = useRef({ send, busy });
  latestSend.current = { send, busy };
  useEffect(() => {
    const onOpen = (e: Event) => {
      const prompt = (e as CustomEvent<HuGoOpenChatDetail>).detail?.prompt?.trim();
      setOpen(true);
      if (!prompt) return;
      if (latestSend.current.busy) setInput(prompt);
      else void latestSend.current.send(prompt);
    };
    window.addEventListener(HUGO_OPEN_CHAT_EVENT, onOpen);
    return () => window.removeEventListener(HUGO_OPEN_CHAT_EVENT, onOpen);
  }, []);

  const gotPosition = (p: Position) => {
    setPosition(p); setLocating('');
    const question = waiting.current;
    waiting.current = '';
    if (question) { setMap(null); void send(question, p); }
  };
  /** Dẫn đường tự động mà chưa có vị trí: xin GPS; được thì mở bản đồ, không thì mở bản đồ tại đích để chọn điểm xuất phát ngay. */
  const autoLocate = (dest: Target, question: string, show: (patch: Partial<Message>) => void) => {
    const refused = () => {
      setLocating('');
      show({ needPosition: question, dest, route: dest });
      setMap({ target: dest, auto: false });
    };
    if (!navigator.geolocation) { refused(); return; }
    setLocating(t('Đang lấy vị trí…'));
    navigator.geolocation.getCurrentPosition(
      p => { setLocating(''); setPosition({ lat: p.coords.latitude, lon: p.coords.longitude }); setMap({ target: dest, auto: true }); },
      refused,
      { enableHighAccuracy: true, timeout: 6000 },
    );
  };
  const useMyLocation = (question: string) => {
    waiting.current = question;
    if (!navigator.geolocation) { setLocating(t('Trình duyệt này không lấy được vị trí. Bạn chọn trên bản đồ nhé.')); return; }
    setLocating(t('Đang lấy vị trí…'));
    navigator.geolocation.getCurrentPosition(
      p => gotPosition({ lat: p.coords.latitude, lon: p.coords.longitude }),
      () => setLocating(t('Chưa lấy được vị trí. Bạn chọn trên bản đồ hoặc gõ tên nơi nhé.')),
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  // Chỉ thẻ đặt chỗ mới nhất còn bấm được, kẻo khách đổi ý rồi lại bấm nhầm thẻ cũ.
  const activeBooking = [...messages].reverse().find(m => m.booking || m.bookings || m.role === 'ai' && (m.vi ?? m.text).startsWith('Ok, mình không gửi yêu cầu nào'));

  /** Dữ liệu quán đã hiện trong chat (giờ mở cửa, link) để dựng thẻ "đã đến nơi". */
  const placeInfo = (target: Target | null) => {
    if (!target) return null;
    const norm = (x: string) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
    const name = norm(target.ten);
    for (const m of [...messages].reverse()) {
      const near = m.places?.find(p => norm(p.ten) === name);
      if (near) return { url: near.url, gio_mo_cua: near.gio_mo_cua };
      const card = m.cards?.find(c => norm(c.ten) === name);
      if (card) return { url: card.url };
    }
    return null;
  };

  if (map) {
    return (
      <LangContext.Provider value={lang}>
        <Suspense fallback={null}>
          <MapView position={position} target={map.target} onMove={setPosition} auto={map.auto}
            speak={speak || usedMic} privateVoice={privateVoice} info={placeInfo(map.target)}
            onPick={p => { if (map.target) setPosition(p); else gotPosition(p); }}
            onNotThis={() => { setMap(null); void send('Không phải quán này'); }}
            onOther={() => { setMap(null); void send('quán khác'); }}
            onOpenPlace={() => { setMap(null); setOpen(false); }}
            onBookTable={name => {
              // Chỉ soạn lời nhắn, không xác nhận hoặc gửi yêu cầu đặt bàn.
              setMap(null);
              setInput(t('Đặt bàn tại {name}', { name }));
              requestAnimationFrame(() => field.current?.focus());
            }}
            onClose={() => setMap(null)} />
        </Suspense>
      </LangContext.Provider>
    );
  }

  // Không hiển thị popup chat nổi chồng lên trang Trợ lý AI toàn màn hình (/assistant)
  if (isFullAssistantPage) return null;

  if (!open) {
    return (
      <HuGoMascot lang={lang} open={open} onOpen={() => setOpen(true)} />
    );
  }

  return (
    <LangContext.Provider value={lang}>
    <section role="dialog" lang={lang} aria-label={t('Trợ lý HuGo')} onKeyDown={e => { if (e.key === 'Escape') setOpen(false); }}
      className="hg-conversation">
      <header className="hg-chat-head">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#F25C05] text-white shadow-xs"><Sparkles size={16} aria-hidden="true" /></span>
        <h2>{t('Trợ lý HuGo AI')}</h2>
        <select value={lang} aria-label={t('Ngôn ngữ')} onChange={e => { const next = e.target.value as Lang; setLang(next); saveLang(next); }}
          className="h-10 max-w-24 rounded-lg border border-white/25 bg-white/10 px-1.5 text-xs text-white">
          {Object.entries(LANGS).map(([code, label]) => <option key={code} value={code} className="text-slate-900">{label}</option>)}
        </select>
        {user && (
          <Link to="/assistant" onClick={() => setOpen(false)} aria-label={t('Mở toàn màn hình')} title={t('Mở toàn màn hình & Cá nhân hóa')}
            className="flex h-10 w-10 items-center justify-center rounded-full text-white hover:bg-white/15"><Maximize2 size={17} aria-hidden="true" /></Link>
        )}
        <button type="button" onClick={reset} aria-label={t('Cuộc trò chuyện mới')} title={t('Cuộc trò chuyện mới')}
          className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-white/15"><RotateCcw size={18} aria-hidden="true" /></button>
        <button type="button" onClick={() => setOpen(false)} aria-label={t('Đóng')}
          className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-white/15"><X size={20} aria-hidden="true" /></button>
      </header>

      <div className="hg-chat-info">
        <p>{user ? t('Đang hỏi với tài khoản {name}', { name: user.fullName }) : t('Trả lời từ dữ liệu của HuGo Travel')}</p>
        <a href="tel:115"><Phone size={16} aria-hidden="true" />{t('Gọi {so}', { so: '115' })}</a>
      </div>
      <div className="hg-chat-dock max-h-[55%] overflow-y-auto"><EmergencyDock /></div>
      <div ref={list} className="hg-chat-history flex-1 space-y-3 overflow-y-auto overscroll-contain px-3 py-4" aria-live="polite">
        {messages.length === 0 && (
          <div className="hg-chat-intro">
            <div className="hg-chat-welcome">
              <div aria-hidden="true"><TravelPhoto assetId="hoi-an" sizes="420px" /></div>
              <p>{t('Chào bạn! Mình có thể gợi ý nơi nghỉ, quán ăn, điểm tham quan, tour và vé, giúp bạn đặt chỗ và dẫn đường. Bạn có thể gõ, hỏi bằng giọng nói hoặc chụp ảnh để hỏi mình nhé!')}</p>
            </div>
            {open && <SuggestCard key={owner ?? 'guest'} lang={lang} position={position} loggedIn={!!user} onDirections={target => setMap({ target })} onOpenPlace={() => setOpen(false)} />}
            {SUGGESTIONS.map((s, i) => {
              const Icon = suggestionIcons[i] ?? Sparkles;
              return (
                <button key={s} type="button" onClick={() => void send(t(s))}>
                  <Icon size={20} aria-hidden="true" />
                  <span>{t(s)}</span>
                  <ChevronRight size={18} aria-hidden="true" />
                </button>
              );
            })}
          </div>
        )}
        {messages.map(m => m.role === 'user' ? (
          <div key={m.id} className="hg-chat-user ml-auto w-fit max-w-[88%] whitespace-pre-wrap break-words rounded-2xl rounded-br-md bg-[#EA580C] px-3.5 py-2 text-sm text-white">
            {m.photo && <img src={m.photo} alt={t('Ảnh của bạn')} className={`max-h-40 rounded-xl ${m.text ? 'mb-2' : ''}`} />}
            {m.text}
          </div>
        ) : (
          <div key={m.id} className={`hg-chat-answer w-fit max-w-[92%] rounded-2xl rounded-bl-md px-3.5 py-2 text-sm ${m.failed ? 'bg-rose-50 text-rose-800' : 'bg-white border border-slate-200/90 text-slate-800 shadow-2xs'}`}>
            {/* Câu khẩn cấp: nút gọi đứng trước mọi thứ, chữ chỉ còn lời nhắn (danh sách nơi đã có trong thẻ). */}
            {(m.emergency || m.emergencyExtra) && <EmergencyCard data={m.emergency} extra={m.emergencyExtra} onDirections={target => setMap({ target })} />}
            <p className={`whitespace-pre-wrap break-words ${m.emergency ? 'mt-2 text-xs' : ''}`}>{m.emergency ? m.text.split('\n').filter(line => !line.startsWith('- ') && !(m.emergency!.noi.length > 0 && /[:：]$/.test(line))).join('\n').replace(/\*\*/g, '') : m.text}</p>
            {m.needPosition && (
              <div className="mt-2 space-y-1.5">
                <button type="button" disabled={busy} onClick={() => useMyLocation(m.needPosition!)}
                  className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#F25C05] px-3 text-xs font-semibold text-white disabled:bg-slate-300">
                  <LocateFixed size={16} aria-hidden="true" />{t(m.dest ? 'Bật vị trí để chỉ đường' : 'Dùng vị trí của tôi')}
                </button>
                <button type="button" disabled={busy} onClick={() => { if (m.dest) { setMap({ target: m.dest }); } else { waiting.current = m.needPosition!; setMap({ target: null }); } }}
                  className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-[#083B63]/35 bg-white px-3 text-xs font-semibold text-[#083B63]">
                  <MapIcon size={16} aria-hidden="true" />{t(m.dest ? 'Chọn chỗ tôi đang đứng trên bản đồ' : 'Chọn trên bản đồ hoặc gõ tên nơi')}
                </button>
                {m.dest && (
                  <a href={`https://www.google.com/maps/dir/?api=1&destination=${m.dest.lat},${m.dest.lon}`} target="_blank" rel="noopener noreferrer"
                    className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700">
                    <ExternalLink size={16} aria-hidden="true" />{t('Mở bằng Google Maps (điện thoại tự chỉ đường)')}
                  </a>
                )}
              </div>
            )}
            {m.suggest && m.suggest.length > 0 && (
              <div className="mt-2 space-y-1.5">
                {m.suggest.map(s => (
                  <button key={s} type="button" disabled={busy} onClick={() => void send(s)}
                    className="block min-h-11 w-full rounded-xl border border-[#083B63]/25 bg-white px-3 py-2 text-left text-xs font-semibold text-[#083B63] transition hover:border-[#F25C05] hover:bg-orange-50/50 hover:text-[#EA580C]">{s}</button>
                ))}
              </div>
            )}
            {m.places && m.places.length > 0 && (
              <ul className="mt-2 space-y-1.5">
                {m.places.map((p, i) => (
                  <li key={`${p.ten}-${i}`} className="flex items-stretch gap-1">
                    <button type="button" onClick={() => setMap({ target: { ten: p.ten, lat: p.lat, lon: p.lon } })}
                      className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-left hover:border-[#F25C05]">
                      <MapPin size={16} className="shrink-0 text-rose-600" aria-hidden="true" />
                      <span className="min-w-0 flex-1">
                        <span className="block text-xs font-semibold text-slate-900">{p.ten}</span>
                        <span className="mt-0.5 block text-[11px] text-slate-500">{placeDetails(p, t)}</span>
                      </span>
                      <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-semibold text-[#EA580C]"><Navigation size={13} aria-hidden="true" />{t('Đường đi')}</span>
                    </button>
                    {p.url && (
                      <Link to={p.url} onClick={() => setOpen(false)} aria-label={t('Xem chi tiết {name}', { name: p.ten })} title={t('Xem chi tiết {name}', { name: p.ten })}
                        className="flex w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-500 hover:border-[#F25C05] hover:text-[#EA580C]"><ChevronRight size={16} aria-hidden="true" /></Link>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {m.route && (
              <button type="button" onClick={() => setMap({ target: m.route! })}
                className="mt-2 flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#083B63] px-3 text-xs font-semibold text-white hover:bg-[#0B4978]">
                <Navigation size={16} aria-hidden="true" />{t('Xem đường đi')}
              </button>
            )}
            {m.booking && m.id === activeBooking?.id && <BookingCard draft={m.booking} onArm={onArm} onNavigate={() => setOpen(false)} />}
            {m.bookings && m.id === activeBooking?.id && m.bookings.map((draft, i) => <BookingCard key={i} draft={draft} onArm={onArm} onNavigate={() => setOpen(false)} />)}
            {m.trip && <TripCard plan={m.trip} loggedIn={!!user} onNavigate={() => setOpen(false)} />}
            {m.cancel && <CancelButton id={m.cancel} />}
            {m.link && (
              <Link to={m.link.to} onClick={() => setOpen(false)}
                className="mt-2 flex min-h-11 items-center justify-center rounded-xl bg-[#F25C05] px-3 text-xs font-semibold text-white hover:bg-[#D94E04]">{m.link.label}</Link>
            )}
            {(() => {
              // Nơi đã hiện ở danh sách có nút Đường đi thì không hiện lại lần nữa dưới dạng thẻ.
              const extra = (m.cards ?? []).filter((c, i, all) => !m.places?.some(p => p.ten === c.ten) && all.findIndex(x => x.ten === c.ten) === i);
              return extra.length > 0 && <Cards cards={extra} onOpen={() => setOpen(false)} />;
            })()}
            {m.askBack && (
              <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label={m.askBack.cau_hoi}>
                {m.askBack.nut.map(b => (
                  <button key={b.nhan} type="button" disabled={busy || answeredBack.has(m.id)}
                    onClick={() => { setAnsweredBack(s => new Set(s).add(m.id)); void send(b.hoi); }}
                    className="min-h-11 rounded-xl border border-[#083B63]/30 bg-white px-3 py-2 text-left text-xs font-semibold text-[#083B63] hover:border-[#F25C05] hover:text-[#EA580C] disabled:border-slate-200 disabled:text-slate-400">{b.nhan}</button>
                ))}
              </div>
            )}
            {m.logId != null && !m.failed && <FeedbackBar logId={m.logId} />}
            {m.rows && m.rows.length > 0 && <RowsView rows={m.rows} />}
          </div>
        ))}
        {locating && <p role="status" className="px-1 text-xs text-slate-500">{locating}</p>}
        {status && <p role="status" className="animate-pulse px-1 text-xs text-slate-500">{status}</p>}
      </div>

      {(usedMic || speak) && (
        <div className="space-y-1 border-t border-slate-200 px-3 pt-2 text-[11px] leading-snug text-slate-500">
          {usedMic && <p>{t(privateVoice ? 'Giọng nói được xử lý ngay trong máy này, không gửi ra ngoài.' : 'Nhận giọng nói do trình duyệt làm và có thể gửi âm thanh tới máy chủ của hãng trình duyệt.')}</p>}
          {speak && voice.supported && (
            <label className="flex min-h-9 items-center gap-2">
              <input type="checkbox" checked={handsFree} onChange={e => { setHandsFree(e.target.checked); if (e.target.checked) setUsedMic(true); else voice.stop(); }} />
              {t('Hội thoại liên tục')}
            </label>
          )}
        </div>
      )}
      {photo && (
        <div className="flex items-center gap-2 border-t border-slate-200 px-3 pt-2">
          <img src={`data:image/jpeg;base64,${photo}`} alt={t('Ảnh của bạn')} className="h-14 w-14 rounded-lg object-cover" />
          <p className="min-w-0 flex-1 text-[11px] leading-snug text-slate-500">{t('Ảnh chỉ dùng cho câu hỏi này, không được lưu.')}</p>
          <button type="button" onClick={() => setPhoto(null)} aria-label={t('Bỏ ảnh')}
            className="flex h-11 w-11 shrink-0 items-center justify-center text-slate-500 hover:text-slate-800"><X size={18} aria-hidden="true" /></button>
        </div>
      )}
      <form onSubmit={e => { e.preventDefault(); void send(input); }} className={`hg-chat-compose flex items-end gap-2 p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] ${photo ? '' : 'border-t border-slate-200'}`}>
        <input ref={picker} type="file" accept="image/*" className="hidden" data-testid="photo-input"
          onChange={e => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) void shrinkImage(file).then(setPhoto, () => setLocating(t('Không mở được ảnh này. Bạn thử ảnh khác nhé.')));
          }} />
        <textarea ref={field} value={input} onChange={e => setInput(e.target.value)} rows={1} maxLength={500}
          placeholder={t(voice.recognizing ? 'Đang nhận giọng…' : voice.listening ? 'Đang nghe…' : 'Hỏi HuGo…')} aria-label={t('Câu hỏi cho trợ lý HuGo')}
          onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(input); } }}
          className="max-h-28 min-h-11 min-w-0 flex-1 resize-none rounded-xl border border-slate-300 px-3 py-2.5 text-base outline-none focus:border-[#F25C05] sm:text-sm" />
        <button type="button" disabled={busy} onClick={() => picker.current?.click()} aria-label={t('Chụp hoặc chọn ảnh để hỏi')} title={t('Chụp hoặc chọn ảnh để hỏi')}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-300 text-orange-600 hover:border-orange-500 disabled:text-slate-300"><Camera size={19} aria-hidden="true" /></button>
        <button type="button" onClick={() => applySpeak(!speak)} aria-pressed={speak} aria-label={t(speak ? 'Tắt đọc to' : 'Bật đọc to')} title={t(speak ? 'Tắt đọc to' : 'Bật đọc to')}
          className={`flex h-11 w-9 shrink-0 items-center justify-center rounded-xl border ${speak ? 'border-orange-600 bg-orange-50 text-orange-700' : 'border-slate-300 text-slate-500 hover:border-orange-500'}`}>
          {speak ? <Volume2 size={19} aria-hidden="true" /> : <VolumeX size={19} aria-hidden="true" />}
        </button>
        <button type="button" onClick={() => changePrivate(!privateVoice)} aria-pressed={privateVoice}
          aria-label={t('Chế độ riêng tư: xử lý giọng nói trong máy')} title={t('Chế độ riêng tư: xử lý giọng nói trong máy')}
          className={`flex h-11 w-9 shrink-0 items-center justify-center rounded-xl border ${privateVoice ? 'border-orange-600 bg-orange-50 text-orange-700' : 'border-slate-300 text-slate-500 hover:border-orange-500'}`}>
          <ShieldCheck size={18} aria-hidden="true" />
        </button>
        {voice.supported && (
          <button type="button" disabled={busy} onClick={() => { if (voice.listening) voice.stop(); else { setUsedMic(true); setLocating(''); voice.listen(); } }}
            aria-label={t(voice.listening ? 'Dừng nghe' : 'Nói với HuGo')} title={t(voice.listening ? 'Dừng nghe' : 'Nói với HuGo')}
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl disabled:text-slate-300 ${voice.listening ? 'bg-rose-600 text-white' : 'border border-slate-300 text-orange-600 hover:border-orange-500'}`}>
            {voice.listening ? <Square size={17} aria-hidden="true" /> : <Mic size={19} aria-hidden="true" />}
          </button>
        )}
        <button type="submit" disabled={busy || (!input.trim() && !photo)} aria-label={t('Gửi')}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-orange-600 text-white hover:bg-orange-700 disabled:bg-slate-300"><Send size={19} aria-hidden="true" /></button>
      </form>
    </section>
    </LangContext.Provider>
  );
}
