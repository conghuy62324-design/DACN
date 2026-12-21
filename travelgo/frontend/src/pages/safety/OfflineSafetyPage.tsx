/**
 * Trang an toàn xem được khi mất mạng (T025): 21 thẻ sơ cứu, số khẩn cấp (tel:) và tọa độ GPS hiện tại cỡ lớn, chép được.
 * Dữ liệu thẻ lấy từ /so-cuu/<ngôn ngữ>/*.json do service worker /sw-so-cuu.js cache. Không ghi tọa độ ra console.
 */
import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, ChevronRight, Copy, HeartPulse, LocateFixed, Phone, ShieldAlert, Wifi, WifiOff } from 'lucide-react';
import { LANGS, LangContext, initialLang, saveLang, translate, type Lang } from '../../components/hugo-local-ai/i18n';
import { FirstAidCard } from '../../components/hugo-local-ai/FirstAidCard';
import type { SoCuu } from '../../components/hugo-local-ai/client';

interface IndexItem { ma: string; ten: string; muc_do?: string }
const NUMBERS = [
  { so: '115', nhan: 'Cấp cứu y tế', bg: 'bg-rose-600', border: 'border-rose-200 hover:border-rose-400', num: 'text-rose-700' },
  { so: '112', nhan: 'Cứu nạn, cứu hộ', bg: 'bg-[#F25C05]', border: 'border-orange-200 hover:border-[#F25C05]', num: 'text-[#083B63]' },
  { so: '114', nhan: 'Cứu hỏa, cứu nạn cứu hộ', bg: 'bg-amber-600', border: 'border-amber-200 hover:border-amber-400', num: 'text-[#083B63]' },
  { so: '113', nhan: 'Công an', bg: 'bg-[#083B63]', border: 'border-slate-200 hover:border-[#083B63]', num: 'text-[#083B63]' },
];

/** Thẻ lưu trong /so-cuu có `cac_buoc`; giao diện dùng `buoc`. */
const toCard = (raw: Record<string, any>, lang: Lang): SoCuu => {
  const steps: string[] = raw.buoc ?? raw.cac_buoc ?? [];
  return {
    ma: raw.ma, ten: raw.ten, muc_do: raw.muc_do, dau_hieu: raw.dau_hieu ?? [], buoc: steps, khong_lam: raw.khong_lam ?? [],
    khi_nao_goi_115: raw.khi_nao_goi_115 ?? '', nguon: raw.nguon ?? [],
    doc_to: [raw.ten, translate(lang, 'Làm ngay'), ...steps,
      ...(raw.khong_lam?.length ? [translate(lang, 'KHÔNG làm'), ...raw.khong_lam] : []),
      ...(raw.khi_nao_goi_115 ? [translate(lang, 'Khi nào gọi 115'), raw.khi_nao_goi_115] : [])].filter(Boolean).join('. '),
  };
};

export default function OfflineSafetyPage() {
  const [lang, setLang] = useState<Lang>(initialLang);
  const t = (text: string, vars?: Record<string, string | number>) => translate(lang, text, vars);
  const [list, setList] = useState<IndexItem[]>([]);
  const [loadFail, setLoadFail] = useState(false);
  const [card, setCard] = useState<SoCuu | null>(null);
  const [online, setOnline] = useState(() => navigator.onLine);
  const [coords, setCoords] = useState('');
  const [gps, setGps] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const on = () => setOnline(true), off = () => setOnline(false);
    window.addEventListener('online', on); window.addEventListener('offline', off);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, []);

  useEffect(() => {
    let alive = true;
    setCard(null); setLoadFail(false);
    fetch(`/so-cuu/${lang}/index.json`).then(r => { if (!r.ok) throw new Error('x'); return r.json(); })
      .then((d: IndexItem[]) => { if (alive) setList(d); })
      .catch(() => { if (alive) { setList([]); setLoadFail(true); } });
    return () => { alive = false; };
  }, [lang]);

  const open = (ma: string) => {
    fetch(`/so-cuu/${lang}/${ma}.json`).then(r => r.json()).then(raw => { setCard(toCard(raw, lang)); window.scrollTo?.({ top: 0 }); }).catch(() => setLoadFail(true));
  };

  const locate = () => {
    if (!navigator.geolocation) { setGps(t('Trình duyệt này không lấy được vị trí. Bạn chọn trên bản đồ nhé.')); return; }
    setGps(t('Đang lấy vị trí…'));
    navigator.geolocation.getCurrentPosition(
      p => { setCoords(`${p.coords.latitude.toFixed(5)}, ${p.coords.longitude.toFixed(5)}`); setGps(''); },
      () => setGps(t('Chưa lấy được vị trí. Hãy bật định vị rồi thử lại.')),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 10000 });
  };
  useEffect(locate, []); // eslint-disable-line react-hooks/exhaustive-deps

  const copy = async () => {
    try { await navigator.clipboard.writeText(coords); setCopied(true); setTimeout(() => setCopied(false), 2000); }
    catch { setGps(t('Không sao chép được, hãy chạm giữ để chọn chữ.')); }
  };

  return (
    <LangContext.Provider value={lang}>
      <div lang={lang} className="min-h-[calc(100vh-64px)] bg-[#F6F8FB] pb-14" data-testid="offline-safety">
        {/* Banner Navy chuẩn HuGo Travel */}
        <header className="bg-gradient-to-r from-[#083B63] via-[#0C4D7D] to-[#083B63] text-white">
          <div className="mx-auto flex max-w-5xl flex-wrap items-start justify-between gap-4 px-4 py-8 sm:px-6">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-bold text-orange-200 backdrop-blur-xs">
                  <HeartPulse size={14} aria-hidden="true" />
                  <span>Sơ cứu ngoại tuyến</span>
                </span>
                <span
                  role="status"
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${
                    online ? 'bg-emerald-500/20 text-emerald-100' : 'bg-amber-500/25 text-amber-100'
                  }`}
                >
                  {online ? <Wifi size={13} aria-hidden="true" /> : <WifiOff size={13} aria-hidden="true" />}
                  <span>{online ? t('Đang có mạng') : t('Đang offline: trang này vẫn dùng được')}</span>
                </span>
              </div>
              <h1 className="mt-3 text-2xl font-extrabold tracking-tight sm:text-3xl">{t('An toàn khi mất mạng')}</h1>
              <p className="mt-1.5 max-w-2xl text-sm text-slate-200">
                21 thẻ hướng dẫn sơ cứu khẩn cấp, số điện thoại cứu hộ và tọa độ GPS có thể xem ngay cả khi không có sóng điện thoại.
              </p>
            </div>

            <select
              value={lang}
              aria-label={t('Ngôn ngữ')}
              onChange={e => { const n = e.target.value as Lang; setLang(n); saveLang(n); }}
              className="min-h-10 rounded-xl border border-white/25 bg-white/10 px-3.5 py-2 text-sm font-semibold text-white outline-none backdrop-blur-xs cursor-pointer"
            >
              {Object.entries(LANGS).map(([c, l]) => <option key={c} value={c} className="text-slate-900">{l}</option>)}
            </select>
          </div>
        </header>

        <div className="mx-auto -mt-5 max-w-5xl space-y-5 px-4 sm:px-6">
          {/* 4 số khẩn cấp */}
          <section className="grid grid-cols-2 gap-3 sm:grid-cols-4" aria-label={t('Số khẩn cấp')}>
            {NUMBERS.map((n) => (
              <a
                key={n.so}
                href={`tel:${n.so}`}
                data-testid={`tel-${n.so}`}
                className={`flex items-center gap-3 rounded-2xl border bg-white p-3.5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md ${n.border}`}
              >
                <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-white shadow-xs ${n.bg}`}>
                  <Phone size={20} aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <div className={`text-xl font-black leading-none ${n.num}`}>{n.so}</div>
                  <div className="mt-1 truncate text-xs font-semibold text-slate-600">{t(n.nhan)}</div>
                </div>
              </a>
            ))}
          </section>

          {/* Khối tọa độ GPS */}
          <section
            className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:flex-row sm:items-center"
            aria-label={t('Vị trí hiện tại của tôi')}
          >
            <div className="space-y-1.5">
              <h2 className="text-sm font-extrabold uppercase tracking-wide text-[#083B63]">{t('Vị trí hiện tại của tôi')}</h2>
              {coords ? (
                <button
                  type="button"
                  onClick={copy}
                  data-testid="coords"
                  className="inline-flex flex-wrap items-center gap-2.5 rounded-xl border border-[#083B63]/20 bg-[#F6F8FB] px-3.5 py-2 text-left transition hover:border-[#F25C05] cursor-pointer"
                >
                  <span className="font-mono text-lg font-extrabold text-[#083B63]">{coords}</span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#083B63] px-2.5 py-0.5 text-xs font-bold text-white">
                    <Copy size={12} aria-hidden="true" />
                    {copied ? t('Đã sao chép') : t('Chạm để sao chép')}
                  </span>
                </button>
              ) : (
                <p className="text-sm font-medium text-slate-600">{gps || t('Chưa có vị trí')}</p>
              )}
              <p className="text-xs text-slate-500">{t('Đọc tọa độ này cho nhân viên 115/112 khi không có bản đồ.')}</p>
            </div>

            <button
              type="button"
              onClick={locate}
              className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-[#083B63] px-4 py-2.5 text-sm font-bold text-white shadow-xs transition hover:bg-[#062C4A] cursor-pointer"
            >
              <LocateFixed size={17} aria-hidden="true" />
              {t('Lấy vị trí của tôi')}
            </button>
          </section>

          {/* Chi tiết thẻ hoặc Danh sách 21 thẻ sơ cứu */}
          {card ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
              <button
                type="button"
                onClick={() => setCard(null)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm font-bold text-[#083B63] transition hover:border-[#083B63] cursor-pointer"
              >
                <ArrowLeft size={16} aria-hidden="true" />
                {t('Tất cả thẻ sơ cứu')}
              </button>
              <FirstAidCard card={card} />
            </div>
          ) : (
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm" aria-label={t('Thẻ sơ cứu')}>
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg font-extrabold text-[#083B63]">{t('Thẻ sơ cứu (xem được khi không có mạng)')}</h2>
                <span className="rounded-full bg-orange-50 px-3 py-1 text-xs font-bold text-[#F25C05]">
                  {list.length} tình huống
                </span>
              </div>
              {loadFail && (
                <p role="alert" className="mb-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700">
                  {t('Chưa tải được thẻ. Hãy mở trang này một lần khi có mạng.')}
                </p>
              )}
              <ul className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {list.map(x => {
                  const severe = x.muc_do === 'nang';
                  return (
                    <li key={x.ma}>
                      <button
                        type="button"
                        onClick={() => open(x.ma)}
                        data-testid={`card-${x.ma}`}
                        className={`flex min-h-12 w-full items-center justify-between gap-2 rounded-xl border px-4 py-3 text-left text-sm font-bold transition cursor-pointer ${
                          severe
                            ? 'border-rose-200 bg-rose-50/70 text-rose-900 hover:border-rose-400 hover:bg-rose-50'
                            : 'border-slate-200 bg-white text-[#083B63] hover:border-[#F25C05] hover:bg-orange-50/40'
                        }`}
                      >
                        <span className="flex items-center gap-2">
                          {severe && <ShieldAlert size={16} className="shrink-0 text-rose-600" aria-hidden="true" />}
                          <span>{x.ten}</span>
                        </span>
                        <ChevronRight size={16} className="shrink-0 text-slate-400" aria-hidden="true" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          {/* Chân trang điều hướng */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <Link
              to="/hen-gio-an-toan"
              className="inline-flex items-center gap-1.5 text-sm font-bold text-[#083B63] hover:text-[#F25C05]"
            >
              <ArrowLeft size={16} aria-hidden="true" />
              Quay lại Hẹn giờ an toàn
            </Link>
            <Link to="/" className="text-sm font-semibold text-slate-600 hover:text-[#083B63]">
              {t('Về trang chủ')}
            </Link>
          </div>
        </div>
      </div>
    </LangContext.Provider>
  );
}
