/**
 * Thẻ trợ giúp khẩn cấp (T014): nút gọi lớn và nơi gần nhất. Số điện thoại do app AI trả về từ danh sách cố định.
 */
import React, { useState } from 'react';
import { Navigation, Phone } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useT } from './i18n';
import type { SoCuu, Target } from './client';
import { FirstAidCard } from './FirstAidCard';
import { SendToFacility } from './SendToFacility';
import { callButtons, type EmergencyResultLike, type GuiCoSo, type Pos } from './emergencyLogic';

export interface Emergency {
  loai: string;
  so: { so: string; nhan: string }[];
  noi: { ten: string; nhan: string; lat: number; lon: number; met: number | null; dien_thoai: string | null }[];
}

const distance = (m: number) => (m < 1000 ? `${Math.max(10, Math.round(m / 10) * 10)} m` : `${(m / 1000).toFixed(1)} km`);

/** Phần T025 của kết quả AI: nút 115, thẻ sơ cứu, khối gửi cơ sở. */
export interface EmergencyExtra extends EmergencyResultLike {
  so_cuu?: SoCuu;
  gui_co_so?: GuiCoSo;
  /** Câu khách đã nói (làm triệu chứng gửi đi). */
  question?: string;
  loggedIn?: boolean;
  manualPosition?: Pos | null;
}

export function EmergencyCard({ data, extra, onDirections }: { data?: Emergency; extra?: EmergencyExtra; onDirections(target: Target): void }) {
  const t = useT();
  const [stepsDone, setStepsDone] = useState<string[]>([]);
  // 115 luôn là nút đầu và luôn có mặt, kể cả khi danh sách số từ AI thiếu.
  const fixed = callButtons(extra ?? { intent: 'khan_cap' });
  const so = data?.so?.length ? data.so : fixed.map(x => ({ so: x.so, nhan: t(x.nhan) }));
  const [first, ...rest0] = so[0]?.so === '115' ? so : [{ so: '115', nhan: t('Cấp cứu y tế') }, ...so.filter(x => x.so !== '115')];
  const rest = fixed.some(x => x.so === '112') && !rest0.some(x => x.so === '112') ? [...rest0, { so: '112', nhan: t('Cứu nạn, cứu hộ') }] : rest0;
  const noi = data?.noi ?? [];
  return (
    <div className="mt-2 rounded-xl border-2 border-red-700 bg-red-50 p-3 text-slate-900" data-testid="emergency-card">
      <a href={`tel:${first.so}`} data-testid="call-115" className="flex min-h-16 items-center justify-center gap-2 rounded-xl bg-red-700 px-3 text-2xl font-extrabold text-white hover:bg-red-800">
        <Phone size={26} aria-hidden="true" />{t('Gọi {so}', { so: first.so })}
        <span className="text-sm font-semibold">{t(first.nhan)}</span>
      </a>
      {rest.length > 0 && (
        <div className="mt-2 flex gap-2">
          {rest.map(n => (
            <a key={n.so} href={`tel:${n.so}`} className="flex min-h-12 min-w-0 flex-1 flex-col items-center justify-center rounded-xl border border-red-300 bg-white px-1 text-center text-red-800 hover:border-red-600">
              <span className="text-base font-bold leading-tight">{n.so}</span>
              <span className="text-[10px] leading-tight">{t(n.nhan)}</span>
            </a>
          ))}
        </div>
      )}
      {extra?.so_cuu && <FirstAidCard card={extra.so_cuu} onDoneChange={setStepsDone} />}
      {extra?.gui_co_so?.cho_phep && <SendToFacility gui={extra.gui_co_so} text={extra.question ?? ''} done={stepsDone} loggedIn={!!extra.loggedIn} manualPosition={extra.manualPosition} />}
      <Link to="/an-toan-offline" className="mt-2 flex min-h-11 items-center justify-center rounded-xl border border-red-300 bg-white px-3 text-sm font-bold text-red-900 underline">{t('Xem thẻ sơ cứu offline')}</Link>
      <Link to="/hen-gio-an-toan" className="mt-2 flex min-h-11 items-center justify-center rounded-xl border border-slate-300 bg-white px-3 text-sm font-bold text-slate-800 underline">{t('Hẹn giờ an toàn khi đi leo núi / biển')}</Link>
      {noi.map((p, i) => (
        <div key={i} className="mt-2 flex items-center gap-2 rounded-xl bg-white p-2">
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-semibold">{p.ten}</p>
            <p className="text-[11px] text-slate-600">{p.nhan}{p.met != null ? ` · ${distance(p.met)}` : ''}</p>
          </div>
          {p.dien_thoai && (
            <a href={`tel:${p.dien_thoai.replace(/[^\d+]/g, '')}`} aria-label={t('Gọi {so}', { so: p.dien_thoai })}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-red-300 text-red-800"><Phone size={18} aria-hidden="true" /></a>
          )}
          <button type="button" onClick={() => onDirections({ ten: p.ten, lat: p.lat, lon: p.lon })}
            className="flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl bg-teal-700 px-3 text-xs font-semibold text-white hover:bg-teal-800">
            <Navigation size={16} aria-hidden="true" />{t('Dẫn đường')}
          </button>
        </div>
      ))}
    </div>
  );
}
