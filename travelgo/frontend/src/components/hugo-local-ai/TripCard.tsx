/**
 * Lịch trình từ trợ lý AI (T012): tổng chi phí, bản đồ từng ngày, lưu vào tài khoản và chia sẻ link chỉ đọc.
 */
import React, { Suspense, useState } from 'react';
import { Link } from 'react-router-dom';
import { BedDouble, Check, Link2, Map as MapIcon, Save } from 'lucide-react';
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
  khach_san: {
    id?: string | null;
    ten: string | null;
    dia_chi?: string | null;
    gia_tu?: number | null;
    diem?: number | null;
    ly_do?: string | null;
    phong?: string | null;
  } | null;
  ngay: TripDay[];
  chi_phi: { muc: string; tien: number; uoc: boolean }[];
  tong: number;
  ngan_sach: number | null;
  canh_bao: string[];
  goi_y?: string[];
  planner_itinerary?: unknown;
}

const TripMap = React.lazy(() => import('./TripMap'));
const money = (v: number) => `${Math.round(v).toLocaleString('vi-VN')}đ`;
const errorText = (error: unknown) => {
  const e = error as { error?: { message?: string }; message?: string };
  return e?.error?.message || e?.message || 'Chưa làm được. Bạn thử lại nhé.';
};

export function DayMaps({
  plan,
  onSave,
  saving,
  savedTripId,
  onNavigate,
}: {
  plan: TripPlan;
  onSave?: () => void;
  saving?: boolean;
  savedTripId?: string;
  onNavigate?: () => void;
}) {
  const t = useT();
  const [day, setDay] = useState<TripDay | null>(null);
  const withPoints = plan.ngay.filter(d => d.muc.some(i => i.lat != null && i.lon != null));
  if (!withPoints.length) return null;
  return (
    <>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {withPoints.map(d => (
          <button key={d.so} type="button" onClick={() => setDay(d)}
            className="flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-[#083B63] transition hover:border-[#F25C05] hover:bg-orange-50/60 hover:text-[#EA580C]">
            <MapIcon size={14} className="text-[#F25C05]" aria-hidden="true" />{t('Bản đồ ngày {n}', { n: d.so })}
          </button>
        ))}
      </div>
      {day && (
        <Suspense fallback={null}>
          <TripMap
            day={day}
            city={plan.thanh_pho}
            onClose={() => setDay(null)}
            onSave={onSave}
            saving={saving}
            savedTripId={savedTripId}
            onNavigate={onNavigate}
          />
        </Suspense>
      )}
    </>
  );
}

export function TripCard({ plan, loggedIn, onNavigate }: { plan: TripPlan; loggedIn: boolean; onNavigate(): void }) {
  const t = useT();
  const [id, setId] = useState('');
  const [tripId, setTripId] = useState('');
  const [link, setLink] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const save = async () => {
    if (id) return id;
    const res = ((await api.post('/ai-local/trip-plans', {
      plan,
      plannerItinerary: plan.planner_itinerary,
    })) as unknown as { data: { id: string; tripId?: string | null } }).data;
    setId(res.id);
    if (res.tripId) setTripId(res.tripId);
    return res.id;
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
    <div className="mt-2 rounded-2xl border border-[#083B63]/20 bg-white p-3 text-xs text-slate-800 shadow-xs">
      <p className="flex flex-wrap items-baseline justify-between gap-1">
        <span>{t('Tổng dự kiến')} <strong className="text-sm text-[#083B63]">{money(plan.tong)}</strong></span>
        {plan.ngan_sach != null && (
          <span className={`rounded-full px-2 py-0.5 font-semibold ${over ? 'bg-rose-50 text-rose-700' : 'bg-orange-50 text-[#EA580C]'}`}>
            {over ? t('Thiếu {x}', { x: money(plan.tong - plan.ngan_sach) }) : t('Còn dư {x}', { x: money(plan.ngan_sach - plan.tong) })}
          </span>
        )}
      </p>
      {plan.khach_san?.ten && (
        <div className="mt-2 rounded-xl border border-[#083B63]/15 bg-gradient-to-r from-orange-50/70 to-sky-50/50 p-2.5">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="inline-flex items-center gap-1 text-[10.5px] font-bold text-[#EA580C]">
                <BedDouble size={12} aria-hidden="true" /> Khách sạn AI đề xuất tiện đường nhất
              </p>
              <p className="mt-0.5 font-bold text-slate-900 leading-snug">{plan.khach_san.ten}</p>
              {plan.khach_san.ly_do && (
                <p className="mt-0.5 text-[11px] text-slate-600 leading-snug">{plan.khach_san.ly_do}</p>
              )}
              {typeof plan.khach_san.gia_tu === 'number' && plan.khach_san.gia_tu > 0 && (
                <p className="mt-0.5 text-[11px] font-semibold text-[#083B63]">
                  Tham khảo từ {money(plan.khach_san.gia_tu)}/đêm
                </p>
              )}
            </div>
            {plan.khach_san.id && (
              <Link
                to={`/places/${encodeURIComponent(plan.khach_san.id)}`}
                onClick={onNavigate}
                className="shrink-0 rounded-lg bg-[#083B63] px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-[#0B4978]"
              >
                Xem phòng →
              </Link>
            )}
          </div>
        </div>
      )}
      <DayMaps
        plan={plan}
        onSave={loggedIn ? () => void run(save) : undefined}
        saving={busy}
        savedTripId={tripId}
        onNavigate={onNavigate}
      />
      {loggedIn ? (
        <div className="mt-2.5 flex gap-1.5">
          <button type="button" disabled={busy || !!id} onClick={() => void run(save)}
            className="flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#F25C05] px-2 font-bold text-white shadow-xs transition hover:bg-[#D94E04] disabled:bg-slate-300">
            {id ? <Check size={15} aria-hidden="true" /> : <Save size={15} aria-hidden="true" />}
            {id ? t('Đã lưu vào Chuyến đi') : t('Lưu vào Chuyến đi của tôi')}
          </button>
          <button type="button" disabled={busy} onClick={() => void share()}
            className="flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-[#083B63]/30 bg-white px-3 font-semibold text-[#083B63] transition hover:border-[#083B63] hover:bg-slate-50">
            <Link2 size={15} aria-hidden="true" />{t('Chia sẻ')}
          </button>
        </div>
      ) : (
        <p className="mt-2 text-slate-500"><Link to="/login" onClick={onNavigate} className="font-semibold text-[#EA580C] underline">{t('Đăng nhập')}</Link> {t('để lưu vào Chuyến đi của tôi và chia sẻ lịch này.')}</p>
      )}
      {(tripId || id) && (
        <div className="mt-2 flex flex-wrap items-center gap-3 rounded-xl bg-orange-50/70 px-2.5 py-2">
          <Link
            to={tripId ? `/my-trips/${tripId}` : '/my-trips'}
            onClick={onNavigate}
            className="font-bold text-[#EA580C] underline hover:text-[#C2410C]"
          >
            {t('Mở trong Chuyến đi của tôi →')}
          </Link>
          <Link to="/my-trips" onClick={onNavigate} className="font-semibold text-[#083B63] underline">
            {t('Tất cả chuyến đi')}
          </Link>
        </div>
      )}
      {link && (
        <label className="mt-2 block text-slate-600">{t('Link chỉ đọc, ai có link đều xem được:')}
          <input readOnly value={link} onFocus={e => e.currentTarget.select()} className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-2 text-slate-800" />
        </label>
      )}
      {error && <p role="alert" className="mt-2 text-rose-700">{error}</p>}
    </div>
  );
}
