import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AreYouOkDialog } from './AreYouOkDialog';
import { HikingMode, wakeLockSupported } from './HikingMode';
import { LangContext, translate } from './i18n';
import { SafetyApi, batteryPct, getPosition, type SafetyTrip, type TripSummary } from './safetyClient';
import { countdown, formatCountdown, isClosed, needAreYouOk, shouldAskHome } from './safetyLogic';
import { useContext } from 'react';

const fmtTime = (iso: string) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '' : d.toLocaleString([], { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' }); };

/** Thẻ chuyến đang chạy: đếm ngược, check-in, về an toàn, hoàn thành, chế độ leo núi, hộp "Bạn ổn không?". */
export function SafetyTripCard({ trip, speak = false, onChange }: { trip: SafetyTrip; speak?: boolean; onChange(trip: SafetyTrip | null): void }) {
  const lang = useContext(LangContext);
  const t = useCallback((text: string, vars?: Record<string, string | number>) => translate(lang, text, vars), [lang]);
  const [now, setNow] = useState(() => Date.now());
  const [status, setStatus] = useState(trip.trangThai);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [hiking, setHiking] = useState(false);
  const [lock, setLock] = useState(false);
  const [lastPingAt, setLastPingAt] = useState<number | null>(null);
  const [ayoOpen, setAyoOpen] = useState(false);
  const [summary, setSummary] = useState<TripSummary | null>(null);
  const statusRef = useRef(status);
  statusRef.current = status;
  const hikingRef = useRef<HikingMode | null>(null);
  const deadline = useMemo(() => new Date(trip.veTruoc).getTime(), [trip.veTruoc]);
  const c = countdown(deadline, now);

  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(id); }, []);

  const refresh = useCallback(async () => {
    try {
      const { trips } = await SafetyApi.mine();
      const me = trips.find(x => x.id === trip.id);
      if (me) setStatus(me.trangThai);
    } catch { /* mất mạng: giữ trạng thái cũ */ }
  }, [trip.id]);
  useEffect(() => { const id = setInterval(refresh, 30_000); return () => clearInterval(id); }, [refresh]);

  const pingNow = useCallback(async (manual: boolean) => {
    if (isClosed(statusRef.current)) return;
    const pos = await getPosition();
    if (!pos) { if (manual) setMsg(t('Chưa lấy được vị trí. Bật định vị rồi thử lại.')); return; }
    try {
      await SafetyApi.ping(trip.id, pos.lat, pos.lon, await batteryPct());
      setLastPingAt(Date.now());
      if (manual) setMsg(t('Đã gửi vị trí. Người thân sẽ thấy bạn vẫn ổn.'));
      void refresh();
    } catch { if (manual) setMsg(t('Chưa gửi được (mất mạng?). Sẽ tự gửi lại khi có mạng.')); }
  }, [trip.id, refresh, t]);

  // Có mạng lại / mở lại trang: ping ngay; nếu quá giờ hoặc đang báo động thì hiện "Bạn ổn không?". Không tự tắt báo động.
  useEffect(() => {
    const check = () => { if (needAreYouOk(statusRef.current, deadline, Date.now())) setAyoOpen(true); };
    const onOnline = () => { void pingNow(false).then(() => refresh()).then(check); };
    window.addEventListener('online', onOnline);
    void pingNow(false).then(() => refresh()).then(check);
    return () => window.removeEventListener('online', onOnline);
  }, [deadline, pingNow, refresh]);

  useEffect(() => {
    if (!hiking) return;
    const h = new HikingMode({ tripId: trip.id, getStatus: () => statusRef.current, onPing: r => { if (r.ok) setLastPingAt(r.at); }, onWakeLock: setLock });
    hikingRef.current = h;
    void h.start();
    return () => { h.stop(); hikingRef.current = null; };
  }, [hiking, trip.id]);

  const run = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true); setMsg(null);
    try { await fn(); } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); }
  };
  const markSafe = () => run(async () => { await SafetyApi.safe(trip.id); setStatus('SAFE'); setAyoOpen(false); setHiking(false); setMsg(t('Đã báo bạn về an toàn. Người thân đã được báo.')); });
  const complete = () => run(async () => {
    const r = await SafetyApi.complete(trip.id);
    setStatus('COMPLETED'); setHiking(false);
    setSummary({ quangDuongKm: r.quangDuongKm ?? 0, thoiGianPhut: r.thoiGianPhut ?? 0, diemDaQua: r.diemDaQua ?? [] });
  });

  const closed = isClosed(status);
  const alarm = !closed && (status === 'NOTIFIED_RELATIVES' || status === 'RESCUE_SENT');
  const askHome = shouldAskHome(status, deadline, now);

  if (summary) {
    return (
      <section className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-slate-800">
        <h3 className="text-base font-extrabold text-emerald-800">{t('Chuyến đi đã hoàn thành')}</h3>
        <p className="mt-1">{trip.diDau}</p>
        <ul className="mt-2 space-y-1">
          <li>{t('Quãng đường')}: <strong>{summary.quangDuongKm.toFixed(1)} km</strong></li>
          <li>{t('Thời gian')}: <strong>{Math.floor(summary.thoiGianPhut / 60)} {t('giờ')} {summary.thoiGianPhut % 60} {t('phút')}</strong></li>
          {summary.diemDaQua.length > 0 && <li>{t('Điểm đã qua')}: {summary.diemDaQua.join(', ')}</li>}
        </ul>
        <p className="mt-3">{t('Bạn có muốn viết đánh giá hoặc blog về chuyến đi này?')}</p>
        <div className="mt-2 flex flex-wrap gap-2">
          <Link to="/blog/create" className="flex min-h-11 items-center rounded-xl bg-teal-700 px-4 font-bold text-white">{t('Viết blog')}</Link>
          <button type="button" onClick={() => onChange(null)} className="min-h-11 rounded-xl border border-slate-300 px-4 font-semibold">{t('Đóng')}</button>
        </div>
      </section>
    );
  }

  return (
    <section aria-label={t('Hẹn giờ an toàn')} className={`rounded-2xl border p-4 text-sm ${alarm ? 'border-rose-400 bg-rose-50' : 'border-slate-200 bg-white'}`}>
      <h3 className="text-base font-extrabold text-slate-900">{t('Hẹn giờ an toàn')}: {trip.diDau}</h3>
      <p className="mt-1 text-slate-600">{t('Về trước')} {fmtTime(trip.veTruoc)}</p>
      <p role="timer" aria-live="off" className={`mt-2 text-3xl font-extrabold tabular-nums ${c.overdue ? 'text-rose-700' : 'text-slate-900'}`}>{formatCountdown(c)}</p>
      <p className="text-xs text-slate-500">{c.overdue ? t('Đã quá giờ hẹn') : t('Còn lại tới giờ hẹn')}</p>

      {askHome && !closed && (
        <p role="alert" className="mt-3 rounded-xl bg-amber-100 p-3 font-bold text-amber-900">{t('Bạn đã về chưa?')} {alarm && t('Người thân đã được báo. Bấm “Tôi đã về an toàn” để họ yên tâm.')}</p>
      )}
      {closed && <p role="status" className="mt-3 font-bold text-emerald-700">{status === 'SAFE' ? t('Bạn đã về an toàn.') : t('Chuyến đi đã hoàn thành')}</p>}

      {!closed && (
        <div className="mt-3 grid gap-2">
          <button type="button" disabled={busy} onClick={() => run(() => pingNow(true))} className="min-h-12 rounded-xl bg-teal-700 font-bold text-white disabled:bg-slate-300">{t('Check-in: tôi vẫn ổn')}</button>
          <button type="button" disabled={busy} onClick={markSafe} className="min-h-12 rounded-xl bg-emerald-600 font-bold text-white disabled:bg-slate-300">{t('Tôi đã về an toàn')}</button>
          <button type="button" disabled={busy} onClick={complete} className="min-h-12 rounded-xl border border-slate-300 font-bold text-slate-800 disabled:opacity-50">{t('Hoàn thành chuyến đi')}</button>
        </div>
      )}

      {!closed && (
        <div className="mt-3 rounded-xl bg-slate-50 p-3">
          <label className="flex min-h-11 items-start gap-3">
            <input type="checkbox" className="mt-1 h-5 w-5 accent-teal-700" checked={hiking} onChange={e => setHiking(e.target.checked)} />
            <span className="font-semibold">{t('Chế độ leo núi')}</span>
          </label>
          <p className="mt-1 text-xs text-slate-600">{t('Giữ màn hình sáng (tốn pin) và gửi vị trí mỗi 5 phút khi trang này đang mở. Web không gửi được vị trí khi bạn khóa màn hình hoặc đóng trình duyệt, nên đây không phải theo dõi ngầm. Phần chính là hẹn giờ ở máy chủ: quá giờ mà bạn không báo thì người thân được báo.')}</p>
          {hiking && !wakeLockSupported() && <p className="mt-1 text-xs font-semibold text-amber-800">{t('Trình duyệt này không hỗ trợ giữ màn hình sáng. Hãy tự để màn hình sáng hoặc dùng Check-in.')}</p>}
          {hiking && wakeLockSupported() && <p className="mt-1 text-xs text-slate-600">{lock ? t('Đang giữ màn hình sáng.') : t('Chưa giữ được màn hình sáng.')}</p>}
          {lastPingAt && <p className="mt-1 text-xs text-slate-600">{t('Đã gửi vị trí lúc')} {new Date(lastPingAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</p>}
        </div>
      )}
      {msg && <p role="status" className="mt-2 text-sm text-slate-700">{msg}</p>}
      <a href="tel:112" className="mt-3 flex min-h-11 items-center justify-center rounded-xl border-2 border-rose-600 font-bold text-rose-700">{t('Gọi 112')}</a>

      <AreYouOkDialog open={ayoOpen && !closed} speak={speak} lang={lang} onSafe={() => void markSafe()} onKeep={() => { setAyoOpen(false); void SafetyApi.needHelp(trip.id).then(() => { setMsg(t('Đã báo cần giúp. Người thân sẽ được báo ngay. Nếu nguy hiểm, hãy gọi 112.')); void refresh(); }).catch(() => { /* mất mạng: vẫn giữ báo động */ }); }} />
    </section>
  );
}
