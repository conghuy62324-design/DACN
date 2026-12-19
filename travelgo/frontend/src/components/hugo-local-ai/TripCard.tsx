/**
 * Lịch trình từ trợ lý AI (T012): tổng chi phí, bản đồ từng ngày, lưu vào tài khoản và chia sẻ link chỉ đọc.
 */
import React, { Suspense, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, Link2, Map as MapIcon, Save } from 'lucide-react';
import { api } from '../../services/api';
import { useT } from './i18n';

export interface TripItem {
  buoi: 'sang' | 'trua' | 'chieu' | 'toi' | 'dem';
  xe?: string | null;
  ghi_chu?: string | null;
  nguon?: 'osm' | null;
  loai: 'choi' | 'an' | 'nghi';
  gio: string | null;
  ten: string;
  mon?: string | null;
  thoi_luong?: string | null;
  tien: number;
  uoc: boolean;
  km?: number | null;
  phut?: number | null;
  lat?: number | null;
  lon?: number | null;
}
export interface TripDay { ngay: string; so: number; muc: TripItem[] }
export interface TripPlan {
  thanh_pho: string;
  tu: string;
  so_ngay: number;
  so_nguoi: number;
  khach_san: { ten: string | null; phong?: string | null } | null;
  ngay: TripDay[];
  chi_phi: { muc: string; tien: number; uoc: boolean }[];
  tong: number;
  ngan_sach: number | null;
  canh_bao: string[];
  goi_y?: string[];
}

const TripMap = React.lazy(() => import('./TripMap'));
const money = (v: number) => `${Math.round(v).toLocaleString('vi-VN')}đ`;
const errorText = (error: unknown) => {
  const e = error as { error?: { message?: string }; message?: string };
  return e?.error?.message || e?.message || 'Chưa làm được. Bạn thử lại nhé.';
};

export function DayMaps({ plan }: { plan: TripPlan }) {
  const t = useT();
  const [day, setDay] = useState<TripDay | null>(null);
  const withPoints = plan.ngay.filter(d => d.muc.some(i => i.lat != null && i.lon != null));
  if (!withPoints.length) return null;
  return (
    <>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {withPoints.map(d => (
          <button key={d.so} type="button" onClick={() => setDay(d)}
            className="flex min-h-11 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:border-teal-600">
            <MapIcon size={14} aria-hidden="true" />{t('Bản đồ ngày {n}', { n: d.so })}
          </button>
        ))}
      </div>
      {day && <Suspense fallback={null}><TripMap day={day} city={plan.thanh_pho} onClose={() => setDay(null)} /></Suspense>}
    </>
  );
}

export function TripCard({ plan, loggedIn, onNavigate }: { plan: TripPlan; loggedIn: boolean; onNavigate(): void }) {
  const t = useT();
  const [id, setId] = useState('');
  const [link, setLink] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const save = async () => {
    if (id) return id;
    const saved = ((await api.post('/ai-local/trip-plans', { plan })) as unknown as { data: { id: string } }).data.id;
    setId(saved);
    return saved;
  };
  const run = async (work: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true); setError('');
    try { await work(); } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };
  const share = () => run(async () => {
    const saved = await save();
    const { token } = ((await api.post(`/ai-local/trip-plans/${saved}/share`, {})) as unknown as { data: { token: string } }).data;
    const url = `${window.location.origin}/lich-trinh/${token}`;
    setLink(url);
    await navigator.clipboard?.writeText(url).catch(() => undefined);
  });

  const over = plan.ngan_sach != null && plan.tong > plan.ngan_sach;
  return (
    <div className="mt-2 rounded-xl border border-teal-700 bg-white p-3 text-xs text-slate-800">
      <p className="flex flex-wrap items-baseline justify-between gap-1">
        <span>{t('Tổng dự kiến')} <strong className="text-sm">{money(plan.tong)}</strong></span>
        {plan.ngan_sach != null && (
          <span className={`rounded-full px-2 py-0.5 font-semibold ${over ? 'bg-rose-50 text-rose-700' : 'bg-teal-50 text-teal-800'}`}>
            {over ? t('Thiếu {x}', { x: money(plan.tong - plan.ngan_sach) }) : t('Còn dư {x}', { x: money(plan.ngan_sach - plan.tong) })}
          </span>
        )}
      </p>
      <DayMaps plan={plan} />
      {loggedIn ? (
        <div className="mt-2 flex gap-1.5">
          <button type="button" disabled={busy || !!id} onClick={() => void run(save)}
            className="flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-teal-700 font-semibold text-white disabled:bg-slate-300">
            {id ? <Check size={15} aria-hidden="true" /> : <Save size={15} aria-hidden="true" />}{id ? t('Đã lưu') : t('Lưu lịch trình')}
          </button>
          <button type="button" disabled={busy} onClick={() => void share()}
            className="flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl border border-teal-700 font-semibold text-teal-800">
            <Link2 size={15} aria-hidden="true" />{t('Chia sẻ')}
          </button>
        </div>
      ) : (
        <p className="mt-2 text-slate-500"><Link to="/login" onClick={onNavigate} className="font-semibold text-teal-700 underline">{t('Đăng nhập')}</Link> {t('để lưu và chia sẻ lịch này.')}</p>
      )}
      {id && <p className="mt-2"><Link to="/lich-trinh" onClick={onNavigate} className="font-semibold text-teal-700 underline">{t('Xem các lịch trình đã lưu')}</Link></p>}
      {link && (
        <label className="mt-2 block text-slate-600">{t('Link chỉ đọc, ai có link đều xem được:')}
          <input readOnly value={link} onFocus={e => e.currentTarget.select()} className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 px-2 text-slate-800" />
        </label>
      )}
      {error && <p role="alert" className="mt-2 text-rose-700">{error}</p>}
    </div>
  );
}
