/** Yêu cầu đặt chỗ khách gửi qua trợ lý AI (T011). Backend chỉ trả yêu cầu của doanh nghiệp mà tài khoản này quản lý. */
import React, { useCallback, useEffect, useState } from 'react';
import { Phone } from 'lucide-react';
import { api } from '../../services/api';

type Status = 'PENDING' | 'CONFIRMED' | 'DECLINED' | 'CANCELLED' | 'EXPIRED';
interface Request {
  id: string;
  kind: 'TABLE' | 'ROOM' | 'TOUR';
  targetName: string;
  details: { date: string; time?: string; people: number; nights?: number; checkOut?: string; room?: string };
  status: Status;
  partnerNote: string;
  contactName: string;
  contactPhone: string;
  contactNote: string;
  createdAt: string;
}

const KIND = { TABLE: 'Đặt bàn', ROOM: 'Giữ phòng', TOUR: 'Đặt tour' };
const STATUS: Record<Status, { label: string; tone: string }> = {
  PENDING: { label: 'Đang chờ', tone: 'hgp-tone-new' },
  CONFIRMED: { label: 'Đã xác nhận', tone: 'hgp-tone-proc' },
  DECLINED: { label: 'Đã từ chối', tone: 'hgp-tone-bad' },
  CANCELLED: { label: 'Khách đã hủy', tone: 'hgp-tone-bad' },
  EXPIRED: { label: 'Hết hạn', tone: 'hgp-tone-idle' },
};
// Dữ liệu thiếu (details/date null) không được làm sập cả trang.
const showDate = (iso?: string | null) => (iso ? String(iso).split('-').reverse().join('/') : '—');
const when = (r: Request) => {
  const d = r.details ?? ({} as Partial<Request['details']>);
  return r.kind === 'TABLE' ? `${d.time ?? '—'} ngày ${showDate(d.date)}`
    : r.kind === 'ROOM' ? `${showDate(d.date)} → ${showDate(d.checkOut ?? d.date)}${d.nights ? ` (${d.nights} đêm)` : ''}` : `Ngày ${showDate(d.date)}`;
};
const errorText = (e: unknown) => (e as any)?.error?.message || (e as any)?.message || 'Chưa thực hiện được. Thử lại nhé.';

const RequestCard: React.FC<{ request: Request; onChanged(): Promise<void> }> = ({ request: r, onChanged }) => {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const decide = async (action: 'CONFIRM' | 'DECLINE') => {
    // Từ chối không hoàn tác được: hỏi lại trước khi gửi.
    if (action === 'DECLINE' && !window.confirm(`Từ chối yêu cầu của ${r.contactName || 'khách'}? Khách sẽ nhận thông báo và không hoàn tác được.`)) return;
    setBusy(true); setError('');
    try {
      await api.post(`/ai-local/partner/booking-requests/${encodeURIComponent(r.id)}/decision`, { action, note });
      await onChanged();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const pending = r.status === 'PENDING';
  return (
    <li className={`hgp-req-card rounded-2xl border bg-white p-4 ${pending ? 'border-amber-300 shadow-sm ring-2 ring-amber-100' : 'border-slate-200'}`}>
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="min-w-0 break-words text-sm font-bold text-slate-900">{KIND[r.kind] ?? 'Yêu cầu'} · {r.targetName || '—'}</h3>
        <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${(STATUS[r.status] ?? STATUS.EXPIRED).tone}`}>{STATUS[r.status]?.label ?? r.status}</span>
        <span className="ml-auto text-[11px] text-slate-400">{r.createdAt && Number.isFinite(Date.parse(r.createdAt)) ? `Gửi lúc ${new Date(r.createdAt).toLocaleString('vi-VN')}` : ''}</span>
      </div>
      <dl className="mt-3 grid gap-1.5 text-sm sm:grid-cols-2">
        <div><dt className="text-xs text-slate-500">Thời gian</dt><dd className="font-semibold">{when(r)}</dd></div>
        <div><dt className="text-xs text-slate-500">Số người</dt><dd className="font-semibold">{r.details?.people ?? '—'}</dd></div>
        {r.details?.room && <div><dt className="text-xs text-slate-500">Loại phòng</dt><dd className="font-semibold">{r.details.room}</dd></div>}
        <div><dt className="text-xs text-slate-500">Khách</dt><dd className="font-semibold">{r.contactName || '—'}</dd></div>
        <div><dt className="text-xs text-slate-500">Số điện thoại</dt><dd className="font-semibold">{r.contactPhone || '—'}</dd></div>
        {r.contactNote && <div className="sm:col-span-2"><dt className="text-xs text-slate-500">Ghi chú của khách</dt><dd className="whitespace-pre-wrap">{r.contactNote}</dd></div>}
        {r.partnerNote && <div className="sm:col-span-2"><dt className="text-xs text-slate-500">Lời nhắn đã gửi khách</dt><dd className="whitespace-pre-wrap">{r.partnerNote}</dd></div>}
      </dl>
      {pending && (
        <div className="mt-3 space-y-2">
          <label className="block text-xs text-slate-500">Lời nhắn cho khách (không bắt buộc)
            <textarea value={note} onChange={e => setNote(e.target.value)} maxLength={500} rows={2}
              className="mt-1 w-full rounded-xl border border-slate-300 p-2 text-base text-slate-900 sm:text-sm" />
          </label>
          {error && <p role="alert" className="text-xs text-rose-700">{error}</p>}
          <div className="flex flex-wrap gap-2">
            {r.contactPhone && <a href={`tel:${r.contactPhone.replace(/[^\d+]/g, '')}`} className="hgp-req-call inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#083B63]/40 px-4 text-sm font-semibold text-[#083B63] hover:bg-slate-50"><Phone size={16} aria-hidden="true" />Gọi cho khách</a>}
            <button type="button" disabled={busy} onClick={() => void decide('CONFIRM')} className="hgp-req-confirm min-h-11 rounded-xl bg-[#F25C05] hover:bg-[#D94E04] px-4 text-sm font-semibold text-white disabled:bg-slate-300">Đã xác nhận</button>
            <button type="button" disabled={busy} onClick={() => void decide('DECLINE')} className="hgp-req-decline min-h-11 rounded-xl border border-rose-300 px-4 text-sm font-semibold text-rose-700 disabled:opacity-50">Từ chối</button>
          </div>
        </div>
      )}
    </li>
  );
};

export const PartnerAiRequestsPage: React.FC = () => {
  const [items, setItems] = useState<Request[] | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    try {
      setItems(((await api.get('/ai-local/partner/booking-requests')) as unknown as { data: Request[] }).data);
      setError('');
    } catch (e) {
      setError(errorText(e));
    }
  }, []);
  useEffect(() => {
    void load();
    const timer = window.setInterval(() => { if (!document.hidden) void load(); }, 30_000);
    return () => window.clearInterval(timer);
  }, [load]);

  const pending = items?.filter(r => r.status === 'PENDING').length ?? 0;
  return (
    <div className="mx-auto max-w-4xl space-y-4 hg-p-partner hgp-req-page">
      <header>
        <h1 className="text-xl font-bold text-slate-900">Yêu cầu từ trợ lý AI</h1>
        <p className="mt-1 text-sm text-slate-600">Khách gửi yêu cầu giữ bàn, phòng hoặc tour qua trợ lý HuGo. Gọi cho khách rồi bấm xác nhận hoặc từ chối.{pending > 0 ? ` Đang chờ: ${pending}.` : ''}</p>
      </header>
      {error && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
      {items === null && !error && <p role="status" className="text-sm text-slate-500">Đang tải…</p>}
      {items?.length === 0 && <p className="rounded-2xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">Chưa có yêu cầu nào.</p>}
      <ul className="space-y-3">
        {items?.map(r => <RequestCard key={r.id} request={r} onChanged={load} />)}
      </ul>
    </div>
  );
};

export default PartnerAiRequestsPage;
