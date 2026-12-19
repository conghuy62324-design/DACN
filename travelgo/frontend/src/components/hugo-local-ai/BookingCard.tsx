/**
 * Thẻ tóm tắt đặt chỗ trong khung chat (T011). Yêu cầu chỉ được gửi khi khách bấm nút Đặt ở đây.
 */
import React, { useContext, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarCheck, Loader2, Pencil } from 'lucide-react';
import { api } from '../../services/api';
import { LangContext, roomLabel, useT } from './i18n';

export interface BookingDraft {
  kind: 'TABLE' | 'ROOM' | 'TOUR';
  target: string;
  date: string;
  time: string | null;
  people: number;
  nights: number | null;
  room: string | null;
  note?: string | null;
}

interface Preview {
  kind: BookingDraft['kind'];
  targetName: string;
  details: { date: string; time?: string; people: number; nights?: number; checkOut?: string; room?: string };
  rooms: string[];
  contact: { name: string; phone: string };
  note: string;
}

/** Thẻ đang hiện, đã kiểm xong và chờ khách quyết: cho phép xác nhận bằng cách gõ hoặc nói (T017). */
export interface ArmedBooking {
  id: string;
  kind: string;
  place: string;
  when: string;
  people: number;
  phone: string;
  book(): void;
}

const KIND_LABEL = { TABLE: 'Đặt bàn', ROOM: 'Giữ phòng', TOUR: 'Đặt tour' };
const showDate = (iso: string) => iso.split('-').reverse().join('/');
const newKey = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`);

function messageOf(error: unknown): { text: string; code: string } {
  const e = error as { response?: { data?: { error?: { message?: string; code?: string }; message?: string; code?: string } }; message?: string; code?: string };
  const data = e?.response?.data ?? (e as any);
  return { text: data?.error?.message || data?.message || 'Chưa gửi được. Bạn thử lại nhé.', code: data?.error?.code || data?.code || '' };
}

const post = async <T,>(path: string, body: unknown) => ((await api.post(`/ai-local/${path}`, body)) as unknown as { data: T }).data;

export function BookingCard({ draft: initial, onNavigate, onArm }: { draft: BookingDraft; onNavigate(): void; onArm?(id: string, armed: ArmedBooking | null): void }) {
  const t = useT();
  const lang = useContext(LangContext);
  const [draft, setDraft] = useState<BookingDraft>(initial);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState<{ text: string; code: string } | null>(null);
  const [editing, setEditing] = useState(false);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  // Một khóa cho một thẻ: bấm Đặt hai lần hoặc mạng chập chờn vẫn chỉ tạo một yêu cầu.
  const key = useRef(newKey());

  useEffect(() => {
    let live = true;
    setPreview(null); setError(null);
    post<Preview>('booking-requests/preview', draft)
      .then(p => { if (live) setPreview(p); })
      .catch(e => { if (live) { const m = messageOf(e); setError(m); if (!m.code.startsWith('CARD')) setEditing(true); } });
    return () => { live = false; };
  }, [draft]);

  const book = async () => {
    if (!preview || sending || sent) return;
    setSending(true); setError(null);
    try {
      await post('booking-requests', { ...draft, room: preview.details.room ?? draft.room, note: preview.note, idempotencyKey: key.current });
      setSent(true);
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setSending(false);
    }
  };

  const bookRef = useRef(book);
  bookRef.current = book;
  const armable = !!preview && !editing && !sending && !sent && !error;
  useEffect(() => {
    if (!onArm || !armable || !preview) return;
    const id = key.current;
    const d = preview.details;
    onArm(id, {
      id: `${id}|${JSON.stringify(d)}`,
      kind: t(KIND_LABEL[preview.kind]) + (d.room ? ` ${roomLabel(lang, d.room)}` : ''),
      place: preview.targetName,
      when: preview.kind === 'TABLE' ? t('{time} ngày {date}', { time: d.time ?? '', date: showDate(d.date) }) : preview.kind === 'ROOM' ? t('{a} → {b} ({n} đêm)', { a: showDate(d.date), b: showDate(d.checkOut!), n: d.nights ?? 1 }) : t('Ngày {date}', { date: showDate(d.date) }),
      people: d.people,
      phone: preview.contact.phone,
      book: () => void bookRef.current(),
    });
    return () => onArm(id, null);
  }, [armable, preview, lang]);

  if (sent && preview) {
    return (
      <div className="mt-2 rounded-xl border border-teal-200 bg-teal-50 p-3 text-xs text-teal-900" role="status">
        {t('Đã gửi yêu cầu tới {name}. Họ sẽ gọi số {phone} để xác nhận.', { name: preview.targetName, phone: preview.contact.phone })}
      </div>
    );
  }

  if (editing) {
    return (
      <form className="mt-2 space-y-2 rounded-xl border border-slate-200 bg-white p-3 text-xs" onSubmit={e => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        setEditing(false);
        setDraft({
          ...draft,
          date: String(f.get('date')),
          time: draft.kind === 'TABLE' ? String(f.get('time')) : null,
          people: Number(f.get('people')),
          nights: draft.kind === 'ROOM' ? Number(f.get('nights')) : null,
          room: draft.kind === 'ROOM' ? (String(f.get('room') || '') || null) : null,
          note: String(f.get('note') || ''),
        });
      }}>
        <p className="font-semibold text-slate-900">{t('Sửa: {name}', { name: draft.target })}</p>
        {error && <p role="alert" className="text-rose-700">{error.text}</p>}
        <label className="block">{draft.kind === 'ROOM' ? t('Ngày nhận phòng') : t('Ngày')}
          <input name="date" type="date" required defaultValue={draft.date} className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 px-2 text-base sm:text-sm" />
        </label>
        {draft.kind === 'TABLE' && (
          <label className="block">{t('Giờ đến')}
            <input name="time" type="time" required defaultValue={draft.time ?? ''} className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 px-2 text-base sm:text-sm" />
          </label>
        )}
        {draft.kind === 'ROOM' && (
          <>
            <label className="block">{t('Số đêm')}
              <input name="nights" type="number" min={1} max={30} required defaultValue={draft.nights ?? 1} className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 px-2 text-base sm:text-sm" />
            </label>
            <label className="block">{t('Loại phòng')}
              <input name="room" defaultValue={preview?.details.room ?? draft.room ?? ''} list="hugo-room-types" placeholder={t('Để trống để mình chọn loại vừa đủ người')} className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 px-2 text-base sm:text-sm" />
              <datalist id="hugo-room-types">{preview?.rooms.map(r => <option key={r} value={r} />)}</datalist>
            </label>
          </>
        )}
        <label className="block">{t('Số người')}
          <input name="people" type="number" min={1} max={100} required defaultValue={draft.people} className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 px-2 text-base sm:text-sm" />
        </label>
        <label className="block">{t('Ghi chú gửi kèm')}
          <textarea name="note" maxLength={500} rows={2} defaultValue={draft.note ?? preview?.note ?? ''} className="mt-1 w-full rounded-lg border border-slate-300 p-2 text-base sm:text-sm" />
        </label>
        <button type="submit" className="min-h-11 w-full rounded-xl bg-teal-700 font-semibold text-white">{t('Xem lại')}</button>
      </form>
    );
  }

  if (error && !preview) {
    return (
      <div className="mt-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
        <p role="alert">{error.text}</p>
        {error.code.startsWith('CARD') && <Link to="/profile" onClick={onNavigate} className="mt-2 flex min-h-11 items-center justify-center rounded-xl bg-teal-700 font-semibold text-white">{t('Mở thẻ cá nhân')}</Link>}
      </div>
    );
  }

  if (!preview) {
    return <p className="mt-2 flex items-center gap-2 text-xs text-slate-500" role="status"><Loader2 size={14} className="animate-spin" aria-hidden="true" />{t('Đang kiểm tra chỗ…')}</p>;
  }

  const d = preview.details;
  const rows: [string, string][] = [
    [t('Nơi'), preview.targetName],
    [t('Loại'), t(KIND_LABEL[preview.kind]) + (d.room ? ` · ${roomLabel(lang, d.room)}` : '')],
    [t('Thời gian'), preview.kind === 'TABLE' ? t('{time} ngày {date}', { time: d.time ?? '', date: showDate(d.date) }) : preview.kind === 'ROOM' ? t('{a} → {b} ({n} đêm)', { a: showDate(d.date), b: showDate(d.checkOut!), n: d.nights ?? 1 }) : t('Ngày {date}', { date: showDate(d.date) })],
    [t('Số người'), String(d.people)],
    [t('Liên hệ'), `${preview.contact.name} · ${preview.contact.phone}`],
    ...(preview.note ? [[t('Ghi chú'), preview.note] as [string, string]] : []),
  ];
  return (
    <div className="mt-2 rounded-xl border border-teal-700 bg-white p-3 text-xs">
      <dl className="space-y-1">
        {rows.map(([label, value]) => (
          <div key={label} className="flex gap-2">
            <dt className="w-20 shrink-0 text-slate-500">{label}</dt>
            <dd className="min-w-0 break-words font-semibold text-slate-900">{value}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-2 text-[11px] text-slate-600">{t(preview.note ? 'Bạn xem lại rồi bấm “Đặt”. Số điện thoại của bạn và ghi chú trên sẽ được gửi cho {name}.' : 'Bạn xem lại rồi bấm “Đặt”. Số điện thoại của bạn sẽ được gửi cho {name}.', { name: preview.targetName })}</p>
      {error && <p role="alert" className="mt-2 text-rose-700">{error.text}</p>}
      <div className="mt-2 flex gap-2">
        <button type="button" onClick={() => void book()} disabled={sending}
          className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-teal-700 font-semibold text-white disabled:bg-slate-300">
          {sending ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <CalendarCheck size={16} aria-hidden="true" />}{t('Đặt')}
        </button>
        <button type="button" onClick={() => setEditing(true)} disabled={sending}
          className="flex min-h-11 items-center justify-center gap-2 rounded-xl border border-slate-300 px-4 font-semibold text-slate-700">
          <Pencil size={15} aria-hidden="true" />{t('Sửa')}
        </button>
      </div>
    </div>
  );
}

export function CancelButton({ id }: { id: string }) {
  const t = useT();
  const [state, setState] = useState<'idle' | 'busy' | 'done'>('idle');
  const [error, setError] = useState('');
  if (state === 'done') return <p className="mt-2 text-xs text-teal-800" role="status">{t('Đã hủy yêu cầu.')}</p>;
  return (
    <div className="mt-2">
      <button type="button" disabled={state === 'busy'} onClick={async () => {
        setState('busy'); setError('');
        try { await post(`booking-requests/${encodeURIComponent(id)}/cancel`, {}); setState('done'); }
        catch (e) { setError(messageOf(e).text); setState('idle'); }
      }} className="min-h-11 w-full rounded-xl border border-rose-300 bg-white text-xs font-semibold text-rose-700 disabled:opacity-50">
        {t('Hủy yêu cầu')}
      </button>
      {error && <p role="alert" className="mt-1 text-xs text-rose-700">{error}</p>}
    </div>
  );
}
