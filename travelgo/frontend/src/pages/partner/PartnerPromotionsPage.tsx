/** Ưu đãi giảm giá do đối tác tự đăng (nhà hàng / khách sạn). Ưu đãi đang chạy hiện thành nhãn "−15%" trên thẻ,
 *  khung "Ưu đãi đang chạy" ở trang chi tiết, và trợ lý HuGo dùng để giới thiệu cho khách.
 *  API: /ai-local/partner/promotions (places, list, tạo, kết thúc sớm). Lỗi 400 hiện đúng message tiếng Việt của server. */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { BadgePercent, CalendarClock, Megaphone, Sparkles, Store } from 'lucide-react';
import {
  Alert,
  BoButton,
  ConfirmDialog,
  DateTimeField,
  EmptyState,
  ErrorState,
  FormSection,
  LoadingState,
  NumberField,
  PageHeader,
  SelectField,
  TextField,
  errorMessage,
} from '../../components/backoffice';
import { PromoPill } from '../../components/promo/PromoBadge';
import { PromoPanelView } from '../../components/promo/PromoPanel';
import {
  PartnerPromotionService,
  fmtPercentOff,
  fmtPromoTime,
  fmtVndPromo,
  isPromotionApiUnavailable,
  type PartnerPromotion,
  type PartnerPromotionPlace,
} from '../../services/promotionService';
import '../../styles/hg-partner.css';
import '../../styles/hg-promo.css';

const CATEGORY: Record<string, string> = { restaurant: 'Nhà hàng', hotel: 'Khách sạn' };
const QUICK = [10, 15, 20, 30];
const TITLE_MAX = 120;
const DAY = 24 * 60 * 60 * 1000;

/** Giá trị cho ô datetime-local theo giờ máy: "2026-12-18T09:30". */
function localInput(ms: number) {
  const d = new Date(ms);
  const two = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}T${two(d.getHours())}:${two(d.getMinutes())}`;
}

type Phase = 'live' | 'soon' | 'over';
const phaseOf = (p: PartnerPromotion, now = Date.now()): Phase =>
  !p.active || Date.parse(p.endsAt) <= now ? 'over' : Date.parse(p.startsAt) > now ? 'soon' : 'live';
const PHASE_LABEL: Record<Phase, string> = { live: 'Đang chạy', soon: 'Sắp bắt đầu', over: 'Đã kết thúc' };

export default function PartnerPromotionsPage() {
  const [places, setPlaces] = useState<PartnerPromotionPlace[]>([]);
  const [items, setItems] = useState<PartnerPromotion[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [unavailable, setUnavailable] = useState(false);

  const [placeId, setPlaceId] = useState('');
  const [title, setTitle] = useState('');
  const [percent, setPercent] = useState<number | null>(15);
  const [minimum, setMinimum] = useState<number | null>(null);
  const [start, setStart] = useState(() => localInput(Date.now()));
  const [end, setEnd] = useState(() => localInput(Date.now() + 7 * DAY));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [ending, setEnding] = useState<PartnerPromotion | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    setUnavailable(false);
    try {
      const [p, list] = await Promise.all([PartnerPromotionService.places(), PartnerPromotionService.list()]);
      setPlaces(p);
      setItems(list);
      setPlaceId((cur) => (cur && p.some((x) => x.id === cur) ? cur : p.length === 1 ? p[0].id : ''));
    } catch (e) {
      if (isPromotionApiUnavailable(e)) setUnavailable(true);
      else setLoadError(errorMessage(e, 'Không tải được danh sách ưu đãi. Vui lòng thử lại.'));
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const place = places.find((p) => p.id === placeId);
  const groups = useMemo(() => {
    const now = Date.now();
    const sorted = [...items].sort((a, b) => Date.parse(b.startsAt) - Date.parse(a.startsAt));
    return {
      running: sorted.filter((p) => phaseOf(p, now) !== 'over'),
      over: sorted.filter((p) => phaseOf(p, now) === 'over'),
    };
  }, [items]);

  const validate = () => {
    const next: Record<string, string> = {};
    const from = new Date(start).getTime(), until = new Date(end).getTime();
    if (!place) next.place = 'Chọn nhà hàng hoặc khách sạn áp dụng.';
    if (!title.trim()) next.title = 'Nhập tiêu đề ưu đãi, ví dụ "Giảm 15% cho bàn từ 4 người".';
    if (percent == null || !Number.isFinite(percent) || percent < 1 || percent > 90) next.percent = 'Mức giảm từ 1 đến 90%.';
    if (minimum != null && (!Number.isSafeInteger(minimum) || minimum < 0)) next.minimum = 'Số tiền tối thiểu là số nguyên không âm.';
    if (!Number.isFinite(from)) next.start = 'Chọn thời điểm bắt đầu.';
    if (!Number.isFinite(until)) next.end = 'Chọn thời điểm kết thúc.';
    else if (Number.isFinite(from) && until <= from) next.end = 'Thời điểm kết thúc phải sau thời điểm bắt đầu.';
    else if (until <= Date.now()) next.end = 'Thời điểm kết thúc phải ở tương lai.';
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSubmitError('');
    setNotice('');
    if (!validate() || !place) return;
    setBusy(true);
    try {
      await PartnerPromotionService.create({
        placeId: place.id,
        title: title.trim(),
        percentOff: Number(percent),
        minSpendVnd: minimum,
        startsAt: new Date(start).toISOString(),
        endsAt: new Date(end).toISOString(),
      });
      setNotice(`Đã đăng ưu đãi "${title.trim()}" cho ${place.name}.`);
      setTitle('');
      setMinimum(null);
      setStart(localInput(Date.now()));
      setEnd(localInput(Date.now() + 7 * DAY));
      await load();
    } catch (e) {
      setSubmitError(errorMessage(e, 'Chưa đăng được ưu đãi. Vui lòng thử lại.'));
    } finally {
      setBusy(false);
    }
  };

  const endNow = async () => {
    if (!ending) return;
    await PartnerPromotionService.end(ending.id); // lỗi → ConfirmDialog giữ mở và hiện message server
    setNotice(`Đã kết thúc ưu đãi "${ending.title}".`);
    await load();
  };

  // Bản nháp cho phần xem trước
  const draft = {
    id: 'draft',
    title: title.trim() || 'Tiêu đề ưu đãi của bạn',
    percentOff: percent != null && percent >= 1 && percent <= 90 ? percent : 15,
    minSpendVnd: minimum,
    endsAt: Number.isFinite(new Date(end).getTime()) ? new Date(end).toISOString() : '',
  };

  const header = (
    <PageHeader
      eyebrow="Kênh đối tác"
      title="Ưu đãi giảm giá"
      subtitle="Đăng ưu đãi cho nhà hàng hoặc khách sạn của bạn và theo dõi ưu đãi đang chạy."
    />
  );
  const intro = (
    <p className="hgpr-intro"><Sparkles size={18} aria-hidden="true" />Ưu đãi hiện trên trang của bạn và trợ lý HuGo sẽ giới thiệu cho khách.</p>
  );
  const shell = 'hgp-page hgbo-stack hg-p-partner hgpr-page';

  if (loading) return <div className={shell}>{header}{intro}<LoadingState variant="form" rows={3} label="Đang tải ưu đãi…" /></div>;
  if (unavailable) {
    return (
      <div className={shell}>
        {header}{intro}
        <EmptyState icon={Megaphone} title="Chức năng ưu đãi đang được kết nối" description="Hệ thống chưa sẵn sàng nhận ưu đãi. Bạn quay lại sau ít phút nhé." action={<BoButton onClick={() => void load()}>Tải lại</BoButton>} />
      </div>
    );
  }
  if (loadError) return <div className={shell}>{header}{intro}<ErrorState message={loadError} onRetry={() => void load()} /></div>;

  const placeOptions = places.map((p) => ({ value: p.id, label: `${p.name}${p.city ? ' · ' + p.city : ''} · ${CATEGORY[p.category] || 'Cơ sở'}` }));

  return (
    <div className={shell} data-testid="partner-promotions">
      {header}
      {intro}
      {notice && <Alert tone="success" role="status">{notice}</Alert>}

      <div className="hgpr-layout">
        <form onSubmit={submit} noValidate className="hgpr-form" aria-label="Tạo ưu đãi mới">
          <FormSection title="Tạo ưu đãi mới" description="Khách thấy ưu đãi ngay khi đến giờ bắt đầu." columns={2}>
            {places.length === 0 ? (
              <div className="hgbo-field--span">
                <EmptyState plain icon={Store} title="Chưa có nơi nào để áp dụng" description="Ưu đãi chỉ áp dụng cho nhà hàng hoặc khách sạn đã được duyệt trên HuGo." />
              </div>
            ) : (
              <>
                <SelectField
                  span required label="Nơi áp dụng" placeholder="Chọn nhà hàng hoặc khách sạn"
                  value={placeId} onChange={(v) => { setPlaceId(v); setErrors((e) => ({ ...e, place: '' })); }}
                  options={placeOptions} error={errors.place || null}
                />
                <TextField
                  span required counter label="Tiêu đề" maxLength={TITLE_MAX}
                  placeholder="Giảm 15% cho bàn từ 4 người"
                  value={title} onChange={setTitle} error={errors.title || null}
                />
                <div>
                  <NumberField
                    required label="Giảm (%)" min={1} max={90} step={1}
                    value={percent} onChange={setPercent} error={errors.percent || null} hint="Từ 1 đến 90%."
                  />
                  <div className="hgpr-percent" role="group" aria-label="Chọn nhanh mức giảm">
                    {QUICK.map((n) => (
                      <button key={n} type="button" aria-pressed={percent === n} onClick={() => setPercent(n)}>{n}%</button>
                    ))}
                  </div>
                </div>
                <NumberField
                  label="Chi tiêu tối thiểu (₫)" min={0} step={1000} placeholder="Không bắt buộc"
                  value={minimum} onChange={setMinimum} error={errors.minimum || null}
                  hint={minimum ? `Áp dụng cho hoá đơn từ ${fmtVndPromo(minimum)}.` : 'Để trống nếu áp dụng mọi hoá đơn.'}
                />
                <DateTimeField required label="Từ" value={start} onChange={setStart} error={errors.start || null} />
                <DateTimeField required label="Đến" value={end} onChange={setEnd} error={errors.end || null} hint="Mặc định 7 ngày kể từ bây giờ." />
                <div className="hgbo-field--span">
                  {submitError && <Alert tone="danger">{submitError}</Alert>}
                  <div className="hgpr-form__actions">
                    <BoButton type="submit" variant="primary" icon={BadgePercent} loading={busy}>Đăng ưu đãi</BoButton>
                  </div>
                </div>
              </>
            )}
          </FormSection>
        </form>

        <aside className="hgpr-preview" aria-label="Xem trước ưu đãi">
          <div className="hgpr-preview__card" aria-hidden="true">
            <div className="hgpr-preview__media">
              <span className="hgpr-preview__fakebadge">{place ? CATEGORY[place.category] || 'Cơ sở' : 'Nhà hàng'}</span>
              <PromoPill promo={draft} className="hg-promo-badge--media" />
            </div>
            <div className="hgpr-preview__body">
              <b>{place?.name || 'Tên nhà hàng / khách sạn'}</b>
              <span>{place?.city || 'Thành phố'}</span>
            </div>
          </div>
          <PromoPanelView items={[draft]} />
          <p className="hgpr-preview__cap">Xem trước: nhãn trên thẻ danh sách và khung ưu đãi ở trang chi tiết.</p>
        </aside>
      </div>

      <section className="hgbo-stack" aria-labelledby="hgpr-list-title">
        <h2 id="hgpr-list-title" className="hgbo-section-title">Ưu đãi của bạn</h2>
        <div>
          <h3 className="hgpr-sub">Đang chạy<small>{groups.running.length}</small></h3>
          {groups.running.length === 0
            ? <p className="hgpr-empty">Chưa có ưu đãi nào đang chạy.</p>
            : <ul className="hgpr-list">{groups.running.map((p) => <PromoRow key={p.id} promo={p} onEnd={() => setEnding(p)} />)}</ul>}
        </div>
        <div>
          <h3 className="hgpr-sub">Đã kết thúc<small>{groups.over.length}</small></h3>
          {groups.over.length === 0
            ? <p className="hgpr-empty">Chưa có ưu đãi đã kết thúc.</p>
            : <ul className="hgpr-list">{groups.over.map((p) => <PromoRow key={p.id} promo={p} />)}</ul>}
        </div>
      </section>

      <ConfirmDialog
        open={!!ending}
        tone="danger"
        title="Kết thúc ưu đãi sớm?"
        description={ending ? `"${ending.title}" (giảm ${fmtPercentOff(ending.percentOff)}%) tại ${ending.placeName} sẽ ngừng hiện với khách ngay.` : undefined}
        impact="Nhãn giảm giá trên web và lời giới thiệu của trợ lý HuGo sẽ dừng. Không mở lại được ưu đãi này, bạn cần tạo ưu đãi mới."
        confirmLabel="Kết thúc sớm"
        cancelLabel="Giữ ưu đãi"
        onConfirm={endNow}
        onClose={() => setEnding(null)}
      />
    </div>
  );
}

function PromoRow({ promo: p, onEnd }: { promo: PartnerPromotion; onEnd?: () => void }) {
  const phase = phaseOf(p);
  return (
    <li className={`hgpr-item ${phase === 'over' ? 'is-over' : 'is-live'}`} data-testid="partner-promo-row">
      <span className="hgpr-item__pct" aria-hidden="true">−{fmtPercentOff(p.percentOff)}%</span>
      <div className="hgpr-item__main">
        <b>{p.title}</b>
        <span>{p.placeName}{p.city ? ` · ${p.city}` : ''} · Giảm {fmtPercentOff(p.percentOff)}%{p.minSpendVnd != null && p.minSpendVnd > 0 ? ` · Hoá đơn từ ${fmtVndPromo(p.minSpendVnd)}` : ''}</span>
        <span className="hgpr-item__time"><CalendarClock size={14} aria-hidden="true" />{fmtPromoTime(p.startsAt)} → {fmtPromoTime(p.endsAt)}</span>
      </div>
      <span className={`hgpr-item__state ${phase === 'live' ? '' : 'is-' + phase}`.trim()}>{!p.active ? 'Đã kết thúc sớm' : PHASE_LABEL[phase]}</span>
      {onEnd && <BoButton size="sm" variant="ghost-danger" onClick={onEnd}>Kết thúc sớm</BoButton>}
    </li>
  );
}
