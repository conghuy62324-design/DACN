import { Flame } from 'lucide-react';
import { fmtPercentOff, fmtPromoTime, fmtVndPromo, promosFor, useActivePromotions, type Promotion } from '../../services/promotionService';
import '../../styles/hg-promo.css';

type PanelItem = Pick<Promotion, 'id' | 'title' | 'percentOff' | 'minSpendVnd' | 'endsAt'>;

/** Khung "Ưu đãi đang chạy" ở trang chi tiết (gần khung đặt chỗ). Tối đa 3 ưu đãi; không có thì không hiện gì. */
export function PromoPanel({ placeId, className = '' }: { placeId: string; className?: string }) {
  const items = promosFor(placeId, useActivePromotions()).slice(0, 3);
  return <PromoPanelView items={items} className={className} />;
}

/** Phần hiển thị thuần (dùng lại cho phần xem trước ở trang đối tác). */
export function PromoPanelView({ items, className = '' }: { items: PanelItem[]; className?: string }) {
  if (!items.length) return null;
  return (
    <section className={('hg-promo-panel ' + className).trim()} aria-label="Ưu đãi đang chạy" data-testid="promo-panel">
      <p className="hg-promo-panel__head"><Flame size={18} aria-hidden="true" />Ưu đãi đang chạy</p>
      <ul className="hg-promo-panel__list">
        {items.map((p) => (
          <li key={p.id} className="hg-promo-panel__item">
            <span className="hg-promo-panel__pct" aria-hidden="true">−{fmtPercentOff(p.percentOff)}%</span>
            <span className="hg-promo-panel__text">
              <b>{p.title}</b>
              <span>
                Giảm {fmtPercentOff(p.percentOff)}%
                {p.minSpendVnd != null && p.minSpendVnd > 0 ? ` · Cho hoá đơn từ ${fmtVndPromo(p.minSpendVnd)}` : ''}
                {fmtPromoTime(p.endsAt) ? ` · Đến ${fmtPromoTime(p.endsAt)}` : ''}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
