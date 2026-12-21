import { BadgePercent } from 'lucide-react';
import { fmtPercentOff, promoFor, promoLabel, useActivePromotions, type Promotion } from '../../services/promotionService';
import '../../styles/hg-promo.css';

/** Viên thuốc san hô "−15%" trên ảnh thẻ. `placement`: 'media' = góc dưới-trái khung ảnh (tránh badge trên và nút tim),
 *  'card' = góc trên-trái thẻ không có badge sẵn (nơi lưu trú). Không có ưu đãi → không render gì. */
export function PromoBadge({ placeId, placement = 'media' }: { placeId: string | number; placement?: 'media' | 'card' }) {
  const promo = promoFor(placeId, useActivePromotions());
  if (!promo) return null;
  return <PromoPill promo={promo} className={'hg-promo-badge--' + placement} />;
}

/** Nhãn thuần (dùng cả cho phần xem trước ở trang đối tác). */
export function PromoPill({ promo, className = '' }: { promo: Pick<Promotion, 'percentOff' | 'title'>; className?: string }) {
  const label = promoLabel(promo as Promotion);
  return (
    <span className={('hg-promo-badge ' + className).trim()} role="img" aria-label={label} title={label} data-testid="promo-badge">
      <BadgePercent size={15} strokeWidth={2.4} aria-hidden="true" />
      <span aria-hidden="true">−{fmtPercentOff(promo.percentOff)}%</span>
    </span>
  );
}
