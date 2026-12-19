/**
 * Thẻ gợi ý theo thời điểm khi mở khung chat (T015). Tối đa một thẻ mỗi lần mở, tắt được.
 */
import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Clock, MapPin, Navigation, X } from 'lucide-react';
import { useT, type Lang } from './i18n';
import { SuggestApi, type Position, type Suggestion, type Target } from './client';

interface Props {
  lang: Lang;
  position: Position | null;
  loggedIn: boolean;
  onDirections(target: Target): void;
  onOpenPlace(): void;
}

export function SuggestCard({ lang, position, loggedIn, onDirections, onOpenPlace }: Props) {
  const t = useT();
  const [card, setCard] = useState<Suggestion | null>(null);
  const [closed, setClosed] = useState(false);
  const [turnedOff, setTurnedOff] = useState(false);

  // Chỉ hỏi một lần mỗi lần thẻ này xuất hiện (tức là mỗi lần mở khung chat).
  useEffect(() => {
    if (SuggestApi.mutedHere()) return;
    let gone = false;
    void SuggestApi.get(lang, position).then(c => { if (!gone) setCard(c); });
    return () => { gone = true; };
  }, [lang]);

  if (turnedOff) {
    return (
      <p className="rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-600" role="status">
        {t('Đã tắt gợi ý.')}{' '}
        <button type="button" className="font-semibold text-teal-700 hover:underline"
          onClick={() => { void SuggestApi.setOff(false, loggedIn); setTurnedOff(false); }}>{t('Bật lại')}</button>
      </p>
    );
  }
  if (!card || closed) return null;
  return (
    <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-slate-800" data-testid="suggest-card">
      <div className="flex items-center gap-2">
        <Clock size={16} className="shrink-0 text-amber-700" aria-hidden="true" />
        <p className="min-w-0 flex-1 text-xs font-semibold">{card.tieu_de}</p>
        <button type="button" onClick={() => setClosed(true)} aria-label={t('Đóng gợi ý')}
          className="-m-2 flex h-11 w-11 items-center justify-center text-slate-500 hover:text-slate-800"><X size={16} aria-hidden="true" /></button>
      </div>
      {card.nhac.map(line => <p key={line} className="mt-1.5 rounded-lg bg-white px-2 py-1.5 text-xs font-medium">{line}</p>)}
      {card.muc.map((p, i) => (
        <div key={`${p.ten}-${i}`} className="mt-1.5 flex items-center gap-2 rounded-lg bg-white px-2 py-1.5">
          <MapPin size={15} className="shrink-0 text-rose-600" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            {p.url && /^\/(restaurants|places)\/[\w-]+$/.test(p.url)
              ? <Link to={p.url} onClick={onOpenPlace} className="block truncate text-xs font-semibold text-slate-900 hover:underline">{p.ten}</Link>
              : <p className="truncate text-xs font-semibold text-slate-900">{p.ten}</p>}
            <p className={`text-[11px] ${p.con != null && p.con <= 60 ? 'font-semibold text-amber-800' : 'text-slate-500'}`}>{p.ly_do} · {p.trang_thai}</p>
          </div>
          <button type="button" onClick={() => onDirections({ ten: p.ten, lat: p.lat, lon: p.lon })} aria-label={t('Dẫn đường')}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-teal-700 hover:bg-teal-50"><Navigation size={16} aria-hidden="true" /></button>
        </div>
      ))}
      {card.su_kien && <p className="mt-1.5 text-[11px] leading-snug text-slate-600">{card.su_kien}</p>}
      <button type="button" className="mt-1 min-h-9 text-[11px] text-slate-500 hover:underline"
        onClick={() => { void SuggestApi.setOff(true, loggedIn); setTurnedOff(true); }}>{t('Đừng gợi ý nữa')}</button>
    </div>
  );
}
