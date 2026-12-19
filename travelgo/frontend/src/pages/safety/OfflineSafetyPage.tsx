/**
 * Trang an toàn xem được khi mất mạng (T025): 21 thẻ sơ cứu, số khẩn cấp (tel:) và tọa độ GPS hiện tại cỡ lớn, chép được.
 * Dữ liệu thẻ lấy từ /so-cuu/<ngôn ngữ>/*.json do service worker /sw-so-cuu.js cache. Không ghi tọa độ ra console.
 */
import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Copy, LocateFixed, Phone, WifiOff } from 'lucide-react';
import { LANGS, LangContext, initialLang, saveLang, translate, type Lang } from '../../components/hugo-local-ai/i18n';
import { FirstAidCard } from '../../components/hugo-local-ai/FirstAidCard';
import type { SoCuu } from '../../components/hugo-local-ai/client';

interface IndexItem { ma: string; ten: string; muc_do?: string }
const NUMBERS = [
  { so: '115', nhan: 'Cấp cứu y tế' }, { so: '112', nhan: 'Cứu nạn, cứu hộ' },
  { so: '114', nhan: 'Cứu hỏa, cứu nạn cứu hộ' }, { so: '113', nhan: 'Công an' },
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
      <main lang={lang} className="hg-p-misc hg-p-safety-offline hg-sf" data-testid="offline-safety">
        <div className="hg-sf__inner">
          <header className="hg-sf-head">
            <div>
              <h1>{t('An toàn khi mất mạng')}</h1>
              <p className={'hg-sf-net ' + (online ? 'is-on' : 'is-off')} role="status"><WifiOff size={16} aria-hidden="true" />{online ? t('Đang có mạng') : t('Đang offline: trang này vẫn dùng được')}</p>
            </div>
            <select value={lang} aria-label={t('Ngôn ngữ')} onChange={e => { const n = e.target.value as Lang; setLang(n); saveLang(n); }} className="hg-sf-lang">
              {Object.entries(LANGS).map(([c, l]) => <option key={c} value={c}>{l}</option>)}
            </select>
          </header>

          <section className="hg-sf-numbers" aria-label={t('Số khẩn cấp')}>
            {NUMBERS.map((n, i) => (
              <a key={n.so} href={`tel:${n.so}`} data-testid={`tel-${n.so}`} className={'hg-sf-call' + (i === 0 ? ' hg-sf-call--main' : '')}>
                <span className="hg-sf-call__num"><Phone size={i === 0 ? 28 : 20} aria-hidden="true" />{n.so}</span>
                <span className="hg-sf-call__label">{t(n.nhan)}</span>
              </a>
            ))}
          </section>

          <section className="hg-sf-loc" aria-label={t('Vị trí hiện tại của tôi')}>
            <div className="hg-sf-loc__text">
              <h2>{t('Vị trí hiện tại của tôi')}</h2>
              {coords ? (
                <button type="button" onClick={copy} className="hg-sf-coords" data-testid="coords">
                  <span>{coords}</span>
                  <small><Copy size={16} aria-hidden="true" />{copied ? t('Đã sao chép') : t('Chạm để sao chép')}</small>
                </button>
              ) : <p className="hg-sf-loc__msg">{gps || t('Chưa có vị trí')}</p>}
              <p className="hg-sf-hint">{t('Đọc tọa độ này cho nhân viên 115/112 khi không có bản đồ.')}</p>
            </div>
            <button type="button" onClick={locate} className="hg-sf-locate"><LocateFixed size={18} aria-hidden="true" />{t('Lấy vị trí của tôi')}</button>
          </section>

          {card ? (
            <div className="hg-sf-card">
              <button type="button" onClick={() => setCard(null)} className="hg-sf-back">{t('← Tất cả thẻ sơ cứu')}</button>
              <FirstAidCard card={card} />
            </div>
          ) : (
            <section className="hg-sf-list" aria-label={t('Thẻ sơ cứu')}>
              <h2>{t('Thẻ sơ cứu (xem được khi không có mạng)')}</h2>
              {loadFail && <p role="alert" className="hg-sf-error">{t('Chưa tải được thẻ. Hãy mở trang này một lần khi có mạng.')}</p>}
              <ul>
                {list.map(x => (
                  <li key={x.ma}><button type="button" onClick={() => open(x.ma)} data-testid={`card-${x.ma}`}
                    className={'hg-sf-item' + (x.muc_do === 'nang' ? ' is-severe' : '')}>{x.ten}</button></li>
                ))}
              </ul>
            </section>
          )}
          <p className="hg-sf-home"><Link to="/">{t('Về trang chủ')}</Link></p>
        </div>
      </main>
    </LangContext.Provider>
  );
}
