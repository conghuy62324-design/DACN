import { emergencyText, emergencyText as t } from '../../components/emergency/locale';
/** Admin: sự việc khẩn cấp, SMS giả lập, nhật ký hẹn giờ an toàn (T025). Chỉ xem, admin KHÔNG điều phối. */
import React, { useCallback, useEffect, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { EmergencyAdminApi, type Incident, type SafetyTimerLog, type SmsFake } from '../../components/emergency/emergencyApi';
import { TAB_LABEL, tabOf } from '../../components/emergency/emergencyLogic';

const errorText = (e: unknown) => t((e as any)?.error?.message || (e as any)?.message || 'Không tải được. Thử lại nhé.');
const dt = (iso?: string) => (iso && Number.isFinite(Date.parse(iso)) ? new Date(iso).toLocaleString() : '—');
const STATUS_FILTER = [['', 'Tất cả'], ['PENDING', 'Chờ nhận'], ['ACCEPTED', 'Đã nhận'], ['DONE', 'Xong'], ['CANCELLED', 'Khách hủy'], ['DECLINED', 'Không nhận'], ['EXPIRED', 'Hết hạn'], ['NO_TAKER', 'Không ai nhận'], ['FAKE', 'Báo giả']] as const;
const TIMER_STATUS: Record<string, string> = { ACTIVE: 'Đang theo dõi', OVERDUE_ASKED: 'Quá giờ – đã nhắc khách', NOTIFIED_RELATIVES: 'Đã báo người thân', SAFE: 'An toàn', RESCUE_SENT: 'Đã gửi cứu hộ', COMPLETED: 'Hoàn thành chuyến đi' };

const Tabs: React.FC = () => {
  const link = (to: string, label: string, end = false) => (
    <NavLink to={to} end={end} className={({ isActive }) => `min-h-11 shrink-0 rounded-full border px-4 py-2.5 text-sm font-semibold ${isActive ? 'border-[#083B63] bg-[#083B63] text-white' : 'border-slate-300 text-slate-700 hover:border-[#F25C05]'}`}>{t(label)}</NavLink>
  );
  return <nav aria-label={t('Mục khẩn cấp')} className="flex gap-2 overflow-x-auto">{link('/admin/emergency', 'Sự việc', true)}{link('/admin/emergency/sms-gia-lap', 'SMS giả lập')}{link('/admin/emergency/hen-gio', 'Hẹn giờ an toàn')}</nav>;
};

function useList<T>(fn: () => Promise<T[]>, deps: unknown[]) {
  const [items, setItems] = useState<T[] | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(async () => { try { setItems(await fn()); setError(''); } catch (e) { setError(errorText(e)); setItems(prev => prev ?? []); } }, deps);
  useEffect(() => { setItems(null); void load(); const id = window.setInterval(() => void load(), 10_000); return () => window.clearInterval(id); }, [load]);
  return { items, error, reload: load };
}

const IncidentsTab: React.FC = () => {
  const [status, setStatus] = useState('');
  const { items, error } = useList<Incident>(() => EmergencyAdminApi.incidents(status || undefined), [status]);
  const [openId, setOpenId] = useState<string | null>(null);
  const [detail, setDetail] = useState<Record<string, unknown> | null>(null);
  const [detailError, setDetailError] = useState('');
  const open = async (id: string) => {
    if (openId === id) { setOpenId(null); return; }
    setOpenId(id); setDetail(null); setDetailError('');
    try { setDetail(await EmergencyAdminApi.incident(id)); } catch (e) { setDetailError(errorText(e)); }
  };
  const timeline = (detail?.timeline ?? (detail as any)?.incident?.timeline) as { at: string; text: string }[] | undefined;
  return (
    <section className="space-y-3">
      <div role="group" aria-label={t('Lọc trạng thái')} className="flex flex-wrap gap-2">
        {STATUS_FILTER.map(([v, label]) => <button key={label} type="button" aria-pressed={status === v} onClick={() => setStatus(v)} className={`min-h-10 rounded-full border px-3 text-sm font-semibold ${status === v ? 'border-[#F25C05] bg-[#F25C05] text-white' : 'border-slate-300 text-slate-700 hover:border-[#083B63]'}`}>{t(label)}</button>)}
      </div>
      {error && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
      {items === null ? <p role="status" className="text-sm text-slate-500">{t('Đang tải…')}</p> : items.length === 0 ? <p className="text-sm text-slate-500">{t('Chưa có sự việc nào.')}</p> : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="p-3">{t('Giờ')}</th><th className="p-3">{t('Loại')}</th><th className="p-3">{t('Tình huống')}</th><th className="p-3">{t('Nơi nhận')}</th><th className="p-3">{t('Trạng thái')}</th><th className="p-3" /></tr></thead>
            <tbody>
              {items.map(i => (
                <React.Fragment key={i.id}>
                  <tr className="border-t border-slate-100 align-top">
                    <td className="whitespace-nowrap p-3 text-xs text-slate-500">{dt(i.createdAt)}</td>
                    <td className="p-3">{i.loai === 'cuu_ho' ? t('Cứu hộ') : i.loai === 'y_te' ? t('Y tế') : i.loai ?? '—'}</td>
                    <td className="max-w-[280px] break-words p-3">{i.trieuChung || '—'}</td>
                    <td className="p-3">{i.tenCoSo || '—'}</td>
                    <td className="p-3"><span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold">{t(STATUS_FILTER.find(([v]) => v === i.status)?.[1] ?? i.status)}</span> <span className="text-[11px] text-slate-400">{t(TAB_LABEL[tabOf(i.status)])}</span></td>
                    <td className="p-3"><button type="button" onClick={() => void open(i.id)} aria-expanded={openId === i.id} className="min-h-9 rounded-lg border border-[#083B63]/40 px-3 text-xs font-semibold text-[#083B63] hover:bg-slate-50">{t(openId === i.id ? 'Đóng hồ sơ' : 'Xem hồ sơ')}</button></td>
                  </tr>
                  {openId === i.id && (
                    <tr className="bg-slate-50"><td colSpan={6} className="p-4">
                      {detailError && <p role="alert" className="text-sm text-rose-700">{detailError}</p>}
                      {!detail && !detailError && <p role="status" className="text-sm text-slate-500">{t('Đang tải hồ sơ…')}</p>}
                      {detail && (
                        <div className="space-y-2 text-sm">
                          {timeline?.length ? <ul className="space-y-0.5">{timeline.map((t, k) => <li key={k}><span className="text-xs text-slate-400">{dt(t.at)}</span> {t.text}</li>)}</ul> : null}
                          <details><summary className="cursor-pointer text-xs font-semibold text-slate-600">{t('Toàn bộ hồ sơ sự việc')}</summary>
                            <pre className="mt-1 max-h-72 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-white p-3 text-xs">{JSON.stringify(detail, null, 2)}</pre></details>
                        </div>
                      )}
                    </td></tr>
                  )}
                </React.Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};

const SmsTab: React.FC = () => {
  const { items, error } = useList<SmsFake>(() => EmergencyAdminApi.sms(), []);
  return (
    <section className="space-y-3">
      <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{t('SMS GIẢ LẬP: chỉ lưu trong cơ sở dữ liệu để trình bày, không gửi tin thật. Muốn gửi thật cần dịch vụ SMS trả phí.')}</p>
      {error && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
      {items === null ? <p role="status" className="text-sm text-slate-500">{t('Đang tải…')}</p> : items.length === 0 ? <p className="text-sm text-slate-500">{t('Chưa có tin nào.')}</p> : (
        <ul className="space-y-2">
          {items.map((s, i) => { const link = s.link as string | undefined; return (
            <li key={String(s.id ?? i)} className="rounded-xl border border-slate-200 bg-white p-3 text-sm">
              <div className="flex flex-wrap gap-2 text-xs text-slate-500"><span>{dt(s.createdAt as string)}</span><span>{t('Tới')}: {String(s.sdt ?? s.to ?? '—')}</span></div>
              <p className="mt-1 whitespace-pre-wrap break-words">{String(s.noiDung ?? s.body ?? '')}</p>
              {link && <a href={link} target="_blank" rel="noreferrer" className="mt-1 inline-block break-all text-xs font-semibold text-[#EA580C] underline">{link}</a>}
            </li>); })}
        </ul>
      )}
    </section>
  );
};

const TimersTab: React.FC = () => {
  const { items, error } = useList<SafetyTimerLog>(() => EmergencyAdminApi.timers(), []);
  return (
    <section className="space-y-3">
      <p className="text-sm text-slate-600">{t('Chỉ xem nhật ký. HuGo không có nhân viên gọi xác minh hay đi tìm; người thân là người quyết định gửi cứu hộ.')}</p>
      {error && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
      {items === null ? <p role="status" className="text-sm text-slate-500">{t('Đang tải…')}</p> : items.length === 0 ? <p className="text-sm text-slate-500">{t('Chưa có hẹn giờ nào.')}</p> : (
        <ul className="space-y-2">
          {items.map((t, i) => (
            <li key={String(t.id ?? i)} className="rounded-xl border border-slate-200 bg-white p-3 text-sm">
              <div className="flex flex-wrap items-center gap-2"><b>{t.tenKhach || emergencyText('Khách')}</b><span className="text-slate-600">{t.diDau}</span>
                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold">{emergencyText(TIMER_STATUS[String(t.trangThai)] ?? String(t.trangThai ?? ""))}</span>
                <span className="ml-auto text-xs text-slate-500">{emergencyText('Hẹn về trước')} {dt(t.veTruoc)}</span></div>
              {t.nhatKy?.length ? <ul className="mt-2 space-y-0.5 text-xs text-slate-700">{t.nhatKy.map((n, k) => <li key={k}><span className="text-slate-400">{dt(n.at)}</span> {n.text}</li>)}</ul> : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
};

export const AdminEmergencyPage: React.FC = () => {
  const { pathname } = useLocation();
  const tab = pathname.endsWith('/sms-gia-lap') ? 'sms' : pathname.endsWith('/hen-gio') ? 'timer' : 'incidents';
  return (
    <main className="hg-p-admin space-y-4 p-4">
      <h1 className="text-2xl font-bold">{t('Sự việc khẩn cấp')}</h1>
      <Tabs />
      {tab === 'incidents' ? <IncidentsTab /> : tab === 'sms' ? <SmsTab /> : <TimersTab />}
    </main>
  );
};
export default AdminEmergencyPage;
