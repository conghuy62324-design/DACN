/**
 * Trạng thái yêu cầu cấp cứu theo thời gian thực (T025): poll 2,5 s, đồng hồ 60 s, hủy, check-in vị trí 30 s.
 * EmergencyDock gắn đầu khung chat: thấy lại yêu cầu đang mở sau khi tải lại trang. Nút 115 luôn có mặt.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Phone, XCircle } from 'lucide-react';
import { useT } from './i18n';
import { EmergencyApi } from './client';
import { CHECKIN_MS, POLL_MS, canCancel, isOpenStatus, needCallNow, secondsLeft, targetView, type RequestView, type Target } from './emergencyLogic';

export const CREATED_EVENT = 'hugo:emergency-created';

/** Nút 115 (và 112 khi cần) — dùng ở mọi trạng thái, không phụ thuộc gì khác. */
export function CallBar({ with112 }: { with112?: boolean }) {
  const t = useT();
  return (
    <div className="flex gap-2" data-testid="call-bar">
      <a href="tel:115" className="flex min-h-14 flex-1 items-center justify-center gap-2 rounded-xl bg-red-700 px-3 text-xl font-extrabold text-white hover:bg-red-800" data-testid="call-115">
        <Phone size={24} aria-hidden="true" />{t('Gọi {so}', { so: '115' })}
      </a>
      {with112 && (
        <a href="tel:112" className="flex min-h-14 flex-1 items-center justify-center gap-2 rounded-xl border-2 border-red-700 bg-white px-3 text-xl font-extrabold text-red-800" data-testid="call-112">
          <Phone size={22} aria-hidden="true" />{t('Gọi {so}', { so: '112' })}
        </a>
      )}
    </div>
  );
}

const asView = (raw: unknown): RequestView | null => {
  const r = (raw as { request?: unknown; data?: unknown } | null) ?? null;
  const v = (r && ((r as any).request ?? (r as any).data ?? r)) as RequestView | null;
  return v && typeof v === 'object' && 'targets' in v && Array.isArray(v.targets) && v.id != null ? { ...v, timeline: v.timeline ?? [] } : null;
};

const TONE = { wait: 'border-amber-500 bg-amber-50 text-amber-950', ok: 'border-green-700 bg-green-50 text-green-950', bad: 'border-red-700 bg-red-50 text-red-950', end: 'border-slate-400 bg-slate-100 text-slate-800' } as const;

export function EmergencyStatus({ id, onClose }: { id: string | number; onClose?(): void }) {
  const t = useT();
  const [view, setView] = useState<RequestView | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const viewRef = useRef<RequestView | null>(null);
  viewRef.current = view;

  const load = useCallback(async () => {
    try { const v = asView(await EmergencyApi.get(id)); if (v) setView(v); } catch { /* mất mạng tạm thời: giữ trạng thái cũ */ }
  }, [id]);

  useEffect(() => {
    void load();
    const poll = setInterval(() => { if (!viewRef.current || isOpenStatus(viewRef.current.status)) void load(); }, POLL_MS);
    const clock = setInterval(() => setNow(Date.now()), 1000);
    return () => { clearInterval(poll); clearInterval(clock); };
  }, [load]);

  // Gửi vị trí mỗi 30 s khi yêu cầu còn mở và trang đang mở. Không ghi vị trí ra console.
  useEffect(() => {
    const timer = setInterval(() => {
      const v = viewRef.current;
      if (!v || !isOpenStatus(v.status) || !navigator.geolocation) return;
      navigator.geolocation.getCurrentPosition(
        p => { void EmergencyApi.checkin(id, { lat: p.coords.latitude, lon: p.coords.longitude }).catch(() => undefined); },
        () => undefined, { enableHighAccuracy: true, timeout: 10000, maximumAge: 15000 });
    }, CHECKIN_MS);
    return () => clearInterval(timer);
  }, [id]);

  const cancel = async () => {
    setBusy(true); setErr('');
    try { await EmergencyApi.cancel(id); await load(); } catch (e) { setErr((e as { message?: string })?.message || t('Chưa hủy được, bạn thử lại nhé.')); }
    setBusy(false);
  };

  if (!view) return <div className="rounded-xl border-2 border-red-700 bg-red-50 p-3" data-testid="emergency-status"><CallBar /><p role="status" className="mt-2 text-sm font-semibold">{t('Đang tải trạng thái yêu cầu…')}</p></div>;

  const open = isOpenStatus(view.status);
  const with112 = view.targets.some(x => x.loai === 'cuu_ho');
  const groups = (['y_te', 'cuu_ho'] as const).map(k => ({ k, list: view.targets.filter(x => x.loai === k) })).filter(g => g.list.length);
  const left = secondsLeft(view, now);
  const nextOf = (x: Target, list: Target[]) => { const i = list.indexOf(x); return list.slice(i + 1).find(y => y.requestId !== x.requestId)?.tenCoSo; };

  return (
    <div className="rounded-xl border-2 border-red-700 bg-white p-3 text-slate-950" data-testid="emergency-status" aria-live="polite">
      <CallBar with112={with112 || needCallNow(view)} />
      <h3 className="mt-2 text-base font-extrabold">{t('Yêu cầu cấp cứu của bạn')}</h3>
      <div className={`mt-1 grid gap-2 ${groups.length > 1 ? 'grid-cols-2' : 'grid-cols-1'}`}>
        {groups.map(g => (
          <div key={g.k} className="space-y-1.5" data-testid={`status-${g.k}`}>
            {groups.length > 1 && <p className="text-xs font-extrabold uppercase text-slate-700">{g.k === 'y_te' ? t('Y tế') : t('Cứu hộ')}</p>}
            {g.list.map(x => {
              const v = targetView(x, nextOf(x, g.list));
              return (
                <div key={String(x.requestId)} className={`rounded-lg border-2 p-2 text-sm font-semibold leading-snug ${TONE[v.tone]}`}>
                  {t(v.text, v.vars)}
                  {v.counting && open && <span className="mt-1 block text-lg font-extrabold tabular-nums" data-testid="countdown">{t('Còn {s} giây', { s: left })}</span>}
                  {x.status === 'ACCEPTED' && x.soDienThoai && <a href={`tel:${x.soDienThoai.replace(/[^\d+]/g, '')}`} className="mt-1 inline-flex min-h-11 items-center gap-1 rounded-lg bg-green-700 px-3 text-sm font-bold text-white"><Phone size={16} aria-hidden="true" />{t('Gọi cơ sở')}</a>}
                </div>
              );
            })}
          </div>
        ))}
      </div>
      {needCallNow(view) && <p className="mt-2 rounded-lg bg-red-700 p-2 text-base font-extrabold text-white" role="alert">{t('Chưa ai nhận được: hãy gọi 115/112 ngay.')}</p>}
      {view.timeline.length > 0 && (
        <ul className="mt-2 space-y-0.5 text-[11px] text-slate-600">{view.timeline.slice(-4).map((e, i) => <li key={i}>{new Date(e.at).toLocaleTimeString()} · {e.text}</li>)}</ul>
      )}
      {err && <p role="alert" className="mt-1 text-xs font-semibold text-red-800">{err}</p>}
      <div className="mt-2 flex gap-2">
        {canCancel(view) && (
          <button type="button" disabled={busy} onClick={cancel} data-testid="cancel-request"
            className="flex min-h-12 flex-1 items-center justify-center gap-1.5 rounded-xl border-2 border-slate-700 bg-white px-3 text-sm font-extrabold text-slate-900 disabled:opacity-50">
            <XCircle size={18} aria-hidden="true" />{t('Tôi ổn rồi, hủy')}
          </button>
        )}
        {!open && onClose && <button type="button" onClick={onClose} className="min-h-12 rounded-xl bg-slate-800 px-4 text-sm font-bold text-white">{t('Đóng')}</button>}
      </div>
    </div>
  );
}

/** Khung ghim đầu chat: hiện yêu cầu đang mở (kể cả sau khi tải lại trang) hoặc yêu cầu vừa gửi. */
export function EmergencyDock() {
  const [id, setId] = useState<string | number | null>(null);
  useEffect(() => {
    let alive = true;
    if (localStorage.getItem('travelgo_token')) {
      EmergencyApi.mineOpen().then(raw => { const v = asView(raw); if (alive && v && isOpenStatus(v.status)) setId(v.id); }).catch(() => undefined);
    }
    const on = (e: Event) => setId((e as CustomEvent<{ id: string | number }>).detail?.id ?? null);
    window.addEventListener(CREATED_EVENT, on);
    return () => { alive = false; window.removeEventListener(CREATED_EVENT, on); };
  }, []);
  if (id == null) return null;
  return <div className="border-b-2 border-red-700 bg-red-50 p-2"><EmergencyStatus id={id} onClose={() => setId(null)} /></div>;
}
