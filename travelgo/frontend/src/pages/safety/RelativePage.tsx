import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import type * as maplibregl from 'maplibre-gl';
import { addPin, createMap } from '../../components/maps/baseMap';
import { LANGS, LangContext, initialLang, saveLang, useT, type Lang } from '../../components/hugo-local-ai/i18n';
import { RelativeApi, type RelativeInfo } from '../../components/hugo-local-ai/safetyClient';

const REFRESH_MS = 10_000;
const fmt = (iso?: string) => { if (!iso) return ''; const d = new Date(iso); return Number.isNaN(d.getTime()) ? '' : d.toLocaleString([], { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' }); };

function MiniMap({ lat, lon }: { lat: number; lon: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const pinRef = useRef<maplibregl.Marker | null>(null);
  useEffect(() => {
    if (!ref.current) return;
    try {
      const map = createMap(ref.current, { lat, lon }, 14);
      mapRef.current = map;
    } catch { /* WebGL không có: vẫn còn tọa độ + link bản đồ */ }
    return () => { pinRef.current?.remove(); mapRef.current?.remove(); mapRef.current = null; pinRef.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    pinRef.current?.remove();
    const dot = document.createElement('div');
    dot.style.cssText = 'width:18px;height:18px;border-radius:9999px;background:#e11d48;border:3px solid #fff;box-shadow:0 0 0 2px #e11d48';
    pinRef.current = addPin(map, lat, lon, dot);
    map.easeTo({ center: [lon, lat], duration: 0 });
  }, [lat, lon]);
  return <div ref={ref} className="h-56 w-full overflow-hidden rounded-xl border border-slate-200" role="img" aria-label="map" />;
}

const STATUS: Record<string, string> = {
  ACTIVE: 'Đang đi, chưa tới giờ hẹn', OVERDUE_ASKED: 'Quá giờ hẹn, HuGo đang nhắc khách', NOTIFIED_RELATIVES: 'Quá giờ hẹn và hết thời gian chờ, khách chưa báo',
  SAFE: 'Đã liên lạc, an toàn', RESCUE_SENT: 'Đã gửi yêu cầu cứu hộ', COMPLETED: 'Khách đã hoàn thành chuyến đi',
};

function Page({ token }: { token: string }) {
  const t = useT();
  const [info, setInfo] = useState<RelativeInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);

  const load = useCallback(async () => {
    try { const { ok: _ok, ...rest } = await RelativeApi.get(token); setInfo(rest as RelativeInfo); setError(null); }
    catch (e) { setError((e as Error).message); }
  }, [token]);
  useEffect(() => { void load(); const id = setInterval(load, REFRESH_MS); return () => clearInterval(id); }, [load]);

  const act = async (fn: () => Promise<unknown>, done: string) => {
    if (busy) return;
    setBusy(true); setMsg(null);
    try { await fn(); setMsg(done); setConfirm(false); await load(); } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); }
  };

  const closed = info?.trangThai === 'SAFE' || info?.trangThai === 'COMPLETED';
  const pos = info?.viTriCuoi;
  return (
    <main className="hg-p-misc hg-p-safety-rel hg-sf hg-sf--narrow">
    <div className="hg-sf__inner hg-sf-rel space-y-4 text-slate-900">
      <header className="hg-sf-head">
        <h1>{t('Tin an toàn từ HuGo')}</h1>
        <select aria-label="Language" value={useLangValue()} onChange={e => { saveLang(e.target.value as Lang); location.reload(); }} className="hg-sf-lang">
          {(Object.keys(LANGS) as Lang[]).map(l => <option key={l} value={l}>{LANGS[l]}</option>)}
        </select>
      </header>
      {error && !info && <p role="alert" className="hg-sf-state">{error}</p>}
      {!info && !error && <p role="status" className="hg-sf-state hg-sf-state--muted">{t('Đang tải…')}</p>}
      {info && (
        <>
          <section className={`rounded-2xl p-4 ${closed ? 'bg-emerald-50' : 'bg-rose-50'}`}>
            <p className="text-sm text-slate-600">{t('Trạng thái')}</p>
            <p role="status" className="text-lg font-extrabold">{t(STATUS[info.trangThai] ?? info.trangThai)}</p>
            <p className="mt-2 text-lg font-bold">{info.tenKhach}</p>
            {info.sdtKhach ? (<a href={`tel:${info.sdtKhach.replace(/[^\d+]/g, '')}`} className="mt-2 flex min-h-14 items-center justify-center rounded-xl bg-teal-700 text-lg font-extrabold text-white">{t('Gọi')} {info.sdtKhach}</a>) : null}
          </section>

          <section className="space-y-1 text-sm">
            <p><strong>{t('Đi đâu')}:</strong> {info.diDau}</p>
            {info.loTrinh && <p><strong>{t('Lộ trình')}:</strong> {info.loTrinh}</p>}
            <p><strong>{t('Hẹn về trước')}:</strong> {fmt(info.veTruoc)}</p>
          </section>

          <section className="space-y-2">
            <h2 className="font-bold">{t('Vị trí cuối')}</h2>
            {pos ? (
              <>
                <MiniMap lat={pos.lat} lon={pos.lon} />
                <p className="text-sm">{pos.lat.toFixed(5)}, {pos.lon.toFixed(5)} · {t('cập nhật lúc')} {fmt(pos.at)}</p>
                <a className="text-sm font-semibold text-teal-800 underline" target="_blank" rel="noreferrer" href={`https://www.openstreetmap.org/?mlat=${pos.lat}&mlon=${pos.lon}#map=16/${pos.lat}/${pos.lon}`}>{t('Mở bản đồ')}</a>
              </>
            ) : <p className="text-sm text-slate-600">{t('Chưa có vị trí.')}</p>}
          </section>

          {!closed && (
            <section className="space-y-3">
              <button type="button" disabled={busy} onClick={() => act(() => RelativeApi.safe(token), t('Đã ghi nhận: đã liên lạc, an toàn.'))} className="min-h-14 w-full rounded-xl bg-emerald-600 text-lg font-extrabold text-white disabled:bg-slate-300">{t('Đã liên lạc – an toàn')}</button>
              <a href="tel:112" className="flex min-h-14 w-full items-center justify-center rounded-xl bg-red-700 text-lg font-extrabold text-white">{t('Gọi 112')}</a>
              {info.trangThai === 'RESCUE_SENT' ? (
                <p role="status" className="rounded-xl bg-emerald-50 p-3 font-bold text-emerald-900">{t('Đã gửi yêu cầu cứu hộ')}</p>
              ) : !confirm ? (
                <button type="button" disabled={busy} onClick={() => setConfirm(true)} className="min-h-14 w-full rounded-xl border-2 border-rose-700 bg-white text-lg font-extrabold text-rose-800 disabled:opacity-50">{t('Gửi yêu cầu cứu hộ')}</button>
              ) : (
                <div role="alertdialog" className="space-y-2 rounded-xl border-2 border-rose-600 p-3">
                  <p className="font-bold">{t('Gửi yêu cầu tới đội cứu hộ?')}</p>
                  <p className="text-sm">{t('HuGo không tự gửi và không có nhân viên đi gọi hay đi tìm. Yêu cầu chỉ được gửi khi bạn xác nhận. Báo tin sai sự thật có thể bị xử phạt. Nếu khẩn cấp, hãy gọi 112.')}</p>
                  <div className="grid grid-cols-2 gap-2">
                    <button type="button" disabled={busy} onClick={() => act(() => RelativeApi.rescue(token), t('Đã gửi yêu cầu tới đội cứu hộ.'))} className="min-h-12 rounded-xl bg-rose-600 font-bold text-white disabled:bg-slate-300">{t('Xác nhận gửi')}</button>
                    <button type="button" onClick={() => setConfirm(false)} className="min-h-12 rounded-xl border border-slate-300 font-semibold">{t('Hủy')}</button>
                  </div>
                </div>
              )}
              <p className="text-xs text-slate-600">{t('HuGo không tự gửi cứu hộ và không có nhân viên gọi hay đi tìm. Bạn là người quyết định.')}</p>
            </section>
          )}
          {msg && <p role="status" className="text-sm font-semibold text-slate-800">{msg}</p>}
        </>
      )}
      {!info && <a href="tel:112" className="hg-sf-call hg-sf-call--main hg-sf-call--inline"><span className="hg-sf-call__num">112</span><span className="hg-sf-call__label">{t('Gọi 112')}</span></a>}
    </div>
    </main>
  );
}

function useLangValue() { return React.useContext(LangContext); }

/** Trang người thân: /nguoi-than/:token, không cần đăng nhập. */
export default function RelativePage() {
  const { token = '' } = useParams();
  const [lang] = useState<Lang>(() => initialLang());
  return <LangContext.Provider value={lang}><Page token={token} /></LangContext.Provider>;
}
export { RelativePage };
