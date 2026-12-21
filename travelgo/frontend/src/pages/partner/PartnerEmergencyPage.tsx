import { emergencyDuration, emergencyText as t } from '../../components/emergency/locale';
/** Yêu cầu cấp cứu / cứu hộ dành cho đối tác loại `medical` và `rescue` (T025). Poll 3 s, chuông khi có yêu cầu mới. */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Bell, BellOff, MapPinned, Phone } from 'lucide-react';
import { PlatformService } from '../../services/platformService';
import { EmergencyPartnerApi, type PartnerEmergencyRequest, type PartnerStats } from '../../components/emergency/emergencyApi';
import { EmergencyMap } from '../../components/emergency/EmergencyMap';
import { ringAlarm, unlockAudio } from '../../components/emergency/beep';
import {
  TAB_LABEL, TAB_ORDER, detectNewPending, elapsedSeconds, filterByTab, formatAvgSeconds, formatElapsed, formatMeters,
  parseEta, partnerKindOf, sortForTab, tabCounts, trustTone, type TabKey,
} from '../../components/emergency/emergencyLogic';

const POLL_MS = 3000;
const SOUND_KEY = 'hugo_emergency_sound';
const errorText = (e: unknown) => t((e as any)?.error?.message || (e as any)?.message || 'Chưa thực hiện được. Thử lại nhé.');
const KIND_TEXT = { y_te: 'Y tế', cuu_ho: 'Cứu hộ' } as const;
const STATUS_TEXT: Record<string, { label: string; tone: string }> = {
  PENDING: { label: 'Chờ nhận', tone: 'hgp-tone-new' },
  ACCEPTED: { label: 'Đã nhận', tone: 'hgp-tone-proc' },
  DECLINED: { label: 'Không nhận', tone: 'hgp-tone-idle' },
  EXPIRED: { label: 'Hết hạn', tone: 'hgp-tone-idle' },
  CANCELLED: { label: 'Khách đã hủy', tone: 'hgp-tone-bad' },
  FAKE: { label: 'Báo giả', tone: 'hgp-tone-bad' },
  DONE: { label: 'Xong', tone: 'hgp-tone-done' },
  NO_TAKER: { label: 'Không ai nhận', tone: 'hgp-tone-idle' },
};
const pill = (s: string) => STATUS_TEXT[s] ?? { label: s, tone: 'hgp-tone-idle' };

interface Facility { lat: number; lon: number }

const Card: React.FC<{ r: PartnerEmergencyRequest; now: number; facility: Facility | null; onChanged(): Promise<void> }> = ({ r, now, facility, onChanged }) => {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [mode, setMode] = useState<'' | 'accept' | 'fake'>('');
  const [eta, setEta] = useState('15');
  const [fakeSure, setFakeSure] = useState(false);
  const [note, setNote] = useState(r.ghiChu ?? '');
  const [showMap, setShowMap] = useState(r.status === 'PENDING' || r.status === 'ACCEPTED');
  const [ownPos, setOwnPos] = useState<Facility | null>(null);
  const pending = r.status === 'PENDING';
  const accepted = r.status === 'ACCEPTED';
  const trust = r.nguoiGui?.trust;
  const tone = trustTone(trust?.score);
  const fac = r.coSo ?? facility ?? ownPos;

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true); setError('');
    try { await fn(); setMode(''); setFakeSure(false); await onChanged(); } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };
  const accept = () => {
    const minutes = parseEta(eta);
    if (minutes === null) { setError(t('Nhập số phút từ 1 đến 180.')); return; }
    void run(() => EmergencyPartnerApi.decide(r.id, { action: 'accept', etaPhut: minutes, ghiChu: note.trim() || undefined }));
  };
  const useMyLocation = () => {
    navigator.geolocation?.getCurrentPosition(p => setOwnPos({ lat: p.coords.latitude, lon: p.coords.longitude }), () => setError(t('Không lấy được vị trí của bạn.')), { enableHighAccuracy: true, timeout: 8000 });
  };

  return (
    <li className={`hgp-emg-card rounded-2xl border bg-white p-4 ${pending ? 'border-rose-300 ring-2 ring-rose-100 is-pending' : 'border-slate-200'}`} data-testid="emergency-card">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-base font-bold text-slate-900">{t(KIND_TEXT[r.loai] ?? r.loai)} · {r.nguoiGui?.ten || t('Khách')}</h3>
        <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${pill(r.status).tone}`}>{t(pill(r.status).label)}</span>
        <span className="ml-auto text-xs text-slate-500">
          {new Date(r.createdAt).toLocaleTimeString()}{pending && <b className="ml-2 text-rose-700">{t('chờ')} {emergencyDuration(formatElapsed(elapsedSeconds(r.createdAt, now)))}</b>}
        </span>
      </div>

      <p className="mt-2 rounded-xl bg-rose-50 p-3 text-sm font-semibold text-rose-900">{t('Triệu chứng / tình huống')}: <span className="whitespace-pre-wrap font-normal">{r.trieuChung || '—'}</span></p>

      <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
        <div><dt className="text-xs text-slate-500">{t('Người gửi')}</dt><dd className="font-semibold">{r.nguoiGui?.ten || '—'}</dd></div>
        <div><dt className="text-xs text-slate-500">{t('Số điện thoại')}</dt>
          <dd className="flex items-center gap-2 font-semibold">{r.nguoiGui?.sdt || '—'}
            {r.nguoiGui?.sdt && <a href={`tel:${r.nguoiGui.sdt}`} className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-[#083B63]/40 px-3 text-xs font-semibold text-[#083B63]"><Phone size={14} aria-hidden="true" />{t('Gọi lại')}</a>}</dd></div>
        <div><dt className="text-xs text-slate-500">{t('Độ tin cậy người gửi')}</dt>
          <dd><span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${tone.tone}`}>{trust ? `${trust.score}/100 · ${t(trust.label || tone.text)}` : t(tone.text)}</span>
            <span className="ml-2 text-xs text-slate-600">{t('Đã bị báo giả')}: {trust?.soLanBaoGia ?? 0} {t('lần')}</span></dd></div>
        <div><dt className="text-xs text-slate-500">{t('Khoảng cách')}</dt><dd className="font-semibold">{formatMeters(r.khoangCachM)}</dd></div>
        {r.tuoi !== undefined && r.tuoi !== null && r.tuoi !== '' && <div><dt className="text-xs text-slate-500">{t('Tuổi (khách cho phép chia sẻ)')}</dt><dd className="font-semibold">{String(r.tuoi)}</dd></div>}
        {r.benhNen && <div><dt className="text-xs text-slate-500">{t('Bệnh nền (khách cho phép chia sẻ)')}</dt><dd className="font-semibold">{r.benhNen}</dd></div>}
        {(r.buocDaLam?.length ?? 0) > 0 && <div className="sm:col-span-2"><dt className="text-xs text-slate-500">{t('Khách đã làm')}</dt><dd><ul className="list-inside list-disc">{r.buocDaLam!.map((s, i) => <li key={i}>{s}</li>)}</ul></dd></div>}
        {r.etaPhut ? <div><dt className="text-xs text-slate-500">{t('Dự kiến đến')}</dt><dd className="font-semibold">{r.etaPhut} {t('phút')}</dd></div> : null}
      </dl>

      {(r.bonCungNhom?.length ?? 0) > 0 && (
        <div className="mt-3 rounded-xl border border-slate-200 p-3">
          <p className="text-xs font-semibold text-slate-600">{t('Các nơi nhận cùng sự việc')}</p>
          <ul className="mt-1 space-y-1 text-sm">
            {r.bonCungNhom!.map((m, i) => <li key={i} className="flex flex-wrap items-center gap-2">
              <span className="font-semibold">{m.tenCoSo}</span><span className="text-xs text-slate-500">({t(KIND_TEXT[m.loai] ?? m.loai)})</span>
              <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${pill(m.status).tone}`}>{t(m.status === 'ACCEPTED' ? 'Đã nhận – đang đến' : pill(m.status).label)}</span></li>)}
          </ul>
        </div>
      )}

      <div className="mt-3">
        <button type="button" onClick={() => setShowMap(!showMap)} className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-300 px-3 text-sm font-semibold text-slate-700">
          <MapPinned size={16} aria-hidden="true" />{t(showMap ? 'Ẩn bản đồ' : 'Xem bản đồ & đường đi')}
        </button>
        {showMap && Number.isFinite(r.lat) && Number.isFinite(r.lon) && (
          <div className="mt-2 hgp-emg-map">
            <EmergencyMap customer={{ lat: r.lat, lon: r.lon }} facility={fac} />
            {!fac && <button type="button" onClick={useMyLocation} className="mt-1 min-h-9 text-xs font-semibold text-[#EA580C] underline">{t('Dùng vị trí hiện tại của tôi làm điểm xuất phát')}</button>}
          </div>
        )}
      </div>

      {error && <p role="alert" className="mt-2 text-sm text-rose-700">{error}</p>}

      {pending && mode === '' && (
        <div className="mt-3 grid gap-2 sm:grid-cols-3">
          <button type="button" disabled={busy} onClick={() => { setMode('accept'); setError(''); }} className="hgp-emg-accept min-h-14 rounded-xl bg-[#F25C05] hover:bg-[#D94E04] px-4 text-base font-bold text-white disabled:bg-slate-300">{t('Đã tiếp nhận – đang đến')}</button>
          <button type="button" disabled={busy} onClick={() => { if (window.confirm(t('Không nhận yêu cầu này? Yêu cầu sẽ chuyển cho cơ sở khác và không hoàn tác được.'))) void run(() => EmergencyPartnerApi.decide(r.id, { action: 'decline', ghiChu: note.trim() || undefined })); }} className="hgp-emg-decline min-h-14 rounded-xl border-2 border-slate-400 px-4 text-base font-bold text-slate-800 disabled:opacity-50">{t('Không nhận được')}</button>
          <button type="button" disabled={busy} onClick={() => { setMode('fake'); setFakeSure(false); setError(''); }} className="hgp-emg-fake min-h-14 rounded-xl border-2 border-rose-500 px-4 text-base font-bold text-rose-700 disabled:opacity-50">{t('Báo giả')}</button>
        </div>
      )}
      {pending && mode === 'accept' && (
        <div className="mt-3 space-y-2 rounded-xl border border-orange-200 bg-orange-50/70 p-3">
          <label className="block text-sm font-semibold text-[#083B63]">{t('Bao nhiêu phút nữa tới nơi?')}
            <input value={eta} onChange={e => setEta(e.target.value)} inputMode="numeric" maxLength={3} className="ml-2 w-20 rounded-lg border border-slate-300 p-2 text-base" aria-label={t('Số phút dự kiến')} /> {t('phút')}</label>
          <div className="flex gap-2">
            <button type="button" disabled={busy} onClick={accept} className="min-h-12 rounded-xl bg-[#F25C05] hover:bg-[#D94E04] px-5 text-base font-bold text-white disabled:bg-slate-300">{t('Xác nhận đang đến')}</button>
            <button type="button" onClick={() => setMode('')} className="min-h-12 rounded-xl border border-slate-300 px-4 text-sm font-semibold">{t('Quay lại')}</button>
          </div>
        </div>
      )}
      {(pending || accepted) && mode === 'fake' && (
        <div className="mt-3 space-y-2 rounded-xl border border-rose-400 bg-rose-50 p-3" role="alertdialog" aria-label={t('Xác nhận báo giả')}>
          <p className="flex gap-2 text-sm font-semibold text-rose-900"><AlertTriangle size={18} aria-hidden="true" className="shrink-0" />{t('Báo giả sẽ KHÓA chức năng cấp cứu của tài khoản này (lần 2 khóa cả tài khoản). Chỉ báo khi chắc chắn đây là tin sai sự thật.')}</p>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={fakeSure} onChange={e => setFakeSure(e.target.checked)} className="h-5 w-5" />{t('Tôi chắc chắn đây là yêu cầu giả')}</label>
          <div className="flex gap-2">
            <button type="button" disabled={busy || !fakeSure} onClick={() => void run(() => EmergencyPartnerApi.decide(r.id, { action: 'fake', ghiChu: note.trim() || undefined }))} className="min-h-12 rounded-xl bg-rose-700 px-5 text-base font-bold text-white disabled:bg-slate-300">{t('Xác nhận báo giả')}</button>
            <button type="button" onClick={() => setMode('')} className="min-h-12 rounded-xl border border-slate-300 px-4 text-sm font-semibold">{t('Quay lại')}</button>
          </div>
        </div>
      )}

      {(pending || accepted) && (
        <label className="mt-3 block text-xs text-slate-500">{t('Ghi chú xử lý')}
          <textarea value={note} onChange={e => setNote(e.target.value)} maxLength={500} rows={2} className="mt-1 w-full rounded-xl border border-slate-300 p-2 text-base text-slate-900 sm:text-sm" />
        </label>
      )}
      {accepted && mode === '' && (
        <div className="mt-2 flex flex-wrap gap-2">
          <button type="button" disabled={busy} onClick={() => { setMode('fake'); setFakeSure(false); setError(''); }} className="hgp-emg-fake min-h-14 rounded-xl border-2 border-rose-500 px-4 text-base font-bold text-rose-700 disabled:opacity-50">{t('Báo giả')}</button>
          <button type="button" disabled={busy || !note.trim()} onClick={() => void run(() => EmergencyPartnerApi.note(r.id, note.trim()))} className="min-h-11 rounded-xl border border-[#083B63]/40 px-4 text-sm font-semibold text-[#083B63] disabled:opacity-50">{t('Lưu ghi chú')}</button>
          <button type="button" disabled={busy} onClick={() => { if (window.confirm(t('Đánh dấu đã xử lý xong? Yêu cầu sẽ đóng lại.'))) void run(async () => { if (note.trim()) await EmergencyPartnerApi.note(r.id, note.trim()); await EmergencyPartnerApi.done(r.id); }); }} className="min-h-11 rounded-xl bg-slate-800 px-5 text-sm font-bold text-white disabled:bg-slate-300">{t('Xong')}</button>
        </div>
      )}
      {!pending && !accepted && r.ghiChu && <p className="mt-2 text-sm"><span className="text-xs text-slate-500">{t('Ghi chú')}: </span>{r.ghiChu}</p>}

      {(r.timeline?.length ?? 0) > 0 && (
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer text-xs font-semibold text-slate-600">{t('Lịch sử xử lý')}</summary>
          <ul className="mt-1 space-y-0.5 text-xs text-slate-700">{r.timeline!.map((t, i) => <li key={i}><span className="text-slate-400">{new Date(t.at).toLocaleTimeString('vi-VN')}</span> {t.text}</li>)}</ul>
        </details>
      )}
    </li>
  );
};

export const PartnerEmergencyPage: React.FC = () => {
  const [items, setItems] = useState<PartnerEmergencyRequest[] | null>(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<TabKey>('new');
  const [now, setNow] = useState(Date.now());
  const [sound, setSound] = useState(() => localStorage.getItem(SOUND_KEY) !== '0');
  const [needGesture, setNeedGesture] = useState(false);
  const [banner, setBanner] = useState(0);
  const [stats, setStats] = useState<PartnerStats | null>(null);
  const [kinds, setKinds] = useState<Set<'medical' | 'rescue'>>(new Set());
  const [kindsLoaded, setKindsLoaded] = useState(false);
  const [facility, setFacility] = useState<Facility | null>(null);
  const seen = useRef<Set<string> | null>(null);
  const soundRef = useRef(sound); soundRef.current = sound;
  const inflight = useRef(false);

  useEffect(() => {
    let live = true;
    PlatformService.getPartnerDashboard().then(d => {
      if (!live) return;
      setKinds(new Set((d.businesses ?? []).map(b => partnerKindOf(b.type as string)).filter(Boolean) as ('medical' | 'rescue')[]));
      setKindsLoaded(true);
      const b: any = d.selectedBusiness ?? (d.businesses ?? []).find(x => partnerKindOf(x.type as string)) ?? null;
      const lat = Number(b?.latitude ?? b?.lat), lon = Number(b?.longitude ?? b?.lon);
      if (Number.isFinite(lat) && Number.isFinite(lon) && (lat || lon)) setFacility({ lat, lon });
    }).catch(() => undefined);
    return () => { live = false; };
  }, []);

  const load = useCallback(async () => {
    if (inflight.current) return;
    inflight.current = true;
    try {
      const list = await EmergencyPartnerApi.list();
      const d = detectNewPending(seen.current, list);
      seen.current = d.seen;
      if (d.fresh.length) {
        setBanner(b => b + d.fresh.length);
        setTab('new');
        if (soundRef.current && !ringAlarm()) setNeedGesture(true);
        document.title = `🚨 ${t('Yêu cầu cấp cứu')}`;
      }
      setItems(list); setError('');
    } catch (e) { setError(errorText(e)); }
    finally { inflight.current = false; }
  }, []);
  const loadStats = useCallback(async () => { try { setStats(await EmergencyPartnerApi.stats()); } catch { /* thống kê không quan trọng */ } }, []);

  useEffect(() => {
    void load(); void loadStats();
    const poll = window.setInterval(() => void load(), POLL_MS);
    const stat = window.setInterval(() => void loadStats(), 30_000);
    const tick = window.setInterval(() => setNow(Date.now()), 1000);
    return () => { window.clearInterval(poll); window.clearInterval(stat); window.clearInterval(tick); if (document.title.startsWith('🚨 ')) document.title = 'HuGo'; };
  }, [load, loadStats]);

  const counts = useMemo(() => tabCounts(items ?? []), [items]);
  const shown = useMemo(() => sortForTab(filterByTab(items ?? [], tab), tab), [items, tab]);
  const toggleSound = () => { const next = !sound; setSound(next); localStorage.setItem(SOUND_KEY, next ? '1' : '0'); if (next) { unlockAudio(); setNeedGesture(false); ringAlarm(); } };
  const title = kinds.has('medical') && kinds.has('rescue') ? 'Yêu cầu cấp cứu & cứu hộ' : kinds.has('rescue') ? 'Yêu cầu cứu hộ' : 'Yêu cầu cấp cứu';

  return (
    <div className="mx-auto max-w-4xl space-y-4 hg-p-partner hgp-emg" onClick={() => { if (needGesture) { unlockAudio(); setNeedGesture(false); } }}>
      <header className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-bold text-slate-900">{t(title)}</h1>
          <p className="mt-1 text-sm text-slate-600">{t('Dữ liệu thử để trình bày. Khách gửi yêu cầu qua HuGo là BỔ SUNG cho 115/112, không thay thế. Cập nhật tự động mỗi 3 giây.')}</p>
        </div>
        <button type="button" onClick={toggleSound} aria-pressed={sound} className={`hgp-emg-bell inline-flex min-h-11 items-center gap-2 rounded-xl border px-4 text-sm font-semibold ${sound ? 'border-[#F25C05] bg-orange-50 text-[#C2410C]' : 'border-slate-300 text-slate-600'}`}>
          {sound ? <Bell size={18} aria-hidden="true" /> : <BellOff size={18} aria-hidden="true" />}{t(sound ? 'Chuông: bật' : 'Chuông: tắt')}
        </button>
      </header>

      {banner > 0 && <button type="button" onClick={() => { setBanner(0); document.title = 'HuGo'; }} className="hgp-emg-banner w-full animate-pulse rounded-xl bg-rose-600 p-3 text-center text-base font-bold text-white" role="alert">{banner} · {t('Có yêu cầu mới — bấm để tắt thông báo')}</button>}
      {needGesture && <p role="status" className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{t('Trình duyệt đang chặn âm thanh. Bấm vào bất kỳ đâu trên trang hoặc nút “Chuông” để bật tiếng.')}</p>}

      {stats && (
        <div className="grid grid-cols-2 gap-2 text-center sm:grid-cols-3">
          <div className="hgp-emg-stat rounded-xl border border-slate-200 bg-white p-3"><div className="text-2xl font-bold text-slate-900">{stats.tongYeuCau ?? 0}</div><div className="text-xs text-slate-500">{t('Tổng số yêu cầu')}</div></div>
          <div className="hgp-emg-stat rounded-xl border border-slate-200 bg-white p-3"><div className="text-lg font-bold text-slate-900">{emergencyDuration(formatAvgSeconds(stats.thoiGianTiepNhanTBGiay))}</div><div className="text-xs text-slate-500">{t('Thời gian tiếp nhận trung bình')}</div></div>
        </div>
      )}

      <div role="tablist" aria-label={t('Lọc yêu cầu')} className="flex gap-2 overflow-x-auto">
        {TAB_ORDER.map(k => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
            className={`min-h-11 shrink-0 rounded-full border px-4 text-sm font-semibold ${tab === k ? 'border-[#083B63] bg-[#083B63] text-white' : 'border-slate-300 text-slate-700'}`}>
            {t(TAB_LABEL[k])} <span className={`ml-1 rounded-full px-2 text-xs ${k === 'new' && counts.new > 0 ? 'bg-rose-600 text-white' : 'bg-black/10'}`}>{counts[k]}</span>
          </button>
        ))}
      </div>

      {kindsLoaded && kinds.size === 0 && <p role="status" className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{t('Cơ sở của bạn không phải cơ sở y tế hoặc đội cứu hộ nên không nhận yêu cầu cấp cứu / cứu hộ.')}</p>}
      {error && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
      {items === null && !error && <p role="status" className="text-sm text-slate-500">{t('Đang tải…')}</p>}
      {items !== null && shown.length === 0 && <p className="rounded-2xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">{t('Không có yêu cầu nào ở mục này.')}</p>}
      <ul className="space-y-3">{shown.map(r => <Card key={r.id} r={r} now={now} facility={facility} onChanged={load} />)}</ul>
    </div>
  );
};

export default PartnerEmergencyPage;
