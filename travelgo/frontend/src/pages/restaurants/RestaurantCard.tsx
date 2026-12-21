import { Link } from 'react-router-dom';
import { ArrowUpRight, Heart, MapPin, Sparkles, Utensils } from 'lucide-react';
import { useFavorites } from '../../context/FavoritesContext';
import { useBooking } from '../../context/BookingContext';
import { openHuGoChat } from '../../components/hugo-local-ai/openChat';
import { RatingBadge } from '../../components/common/RatingBadge';
import { PromoBadge } from '../../components/promo/PromoBadge';
import { cuisineLabels } from '../../components/explore/ServiceFilters';
import { formatCurrencyVND } from '../../utils/formatters';
import type { Place } from '../../types';
import { RestaurantPhotos, type restaurantImages } from './RestaurantPhotos';
import s from './Restaurants.module.css';

export function RestaurantCard({ rest, order, images }: { rest: Place; order: number; images: ReturnType<typeof restaurantImages>[number] }) {
  const { toggleFavorite, isFavorite } = useFavorites();
  const { openBooking } = useBooking();
  const favorited = isFavorite(rest.id);
  const cuisines = (rest.catalogMetadata?.cuisines || []).map(k => cuisineLabels[k]).filter(Boolean);
  const dishes = rest.highlights.slice(0, 2).join(' · ');
  const detail = '/places/' + rest.id;

  return (
    <article data-testid="service-catalog-card" className={s.card}>
      <div className={s.media}>
        <RestaurantPhotos images={images} name={rest.name} order={order}/>
        <PromoBadge placeId={rest.id} placement="card"/>
        <button type="button" aria-pressed={favorited} className={s.heart}
          aria-label={favorited ? 'Bỏ lưu nhà hàng' : 'Lưu nhà hàng'} onClick={() => toggleFavorite(rest)}>
          <Heart size={21} aria-hidden="true"/>
        </button>
      </div>
      <div className={s.content}>
        <div className={s.name}>
          <h3><Link to={detail} title={rest.name}>{rest.name}</Link></h3>
          <div className={s.rating}>
            <RatingBadge rating={rest.rating} reviewCount={rest.reviewCount} showBayesianDetail size="sm"/>
          </div>
        </div>
        <p className={s.address}>
          <MapPin size={16} aria-hidden="true"/><span title={rest.address || rest.city}>{rest.address || rest.city}</span>
        </p>
        <p className={s.dishes} title={[rest.highlights.join(' · '), cuisines.join(' · '), rest.summary].filter(Boolean).join(' — ')}>
          {dishes || cuisines.join(' · ') || rest.summary}
        </p>
        <div className={s.actions}>
          <button type="button" onClick={() => openHuGoChat('Tư vấn cho tôi về ' + rest.name)}>
            <Sparkles size={17} aria-hidden="true"/>Hỏi HuGo
          </button>
          <Link to={detail}>Xem chi tiết<ArrowUpRight size={18} aria-hidden="true"/></Link>
        </div>
        <div className={s.foot}>
          <div className={s.price} title="Đơn vị giá chưa xác minh">
            {rest.priceFrom == null ? 'Chưa có giá' : <><span>Từ</span> <b>{formatCurrencyVND(rest.priceFrom)}</b></>}
          </div>
          <button type="button" disabled={rest.isDemo || rest.priceFrom == null}
            onClick={() => openBooking({
              serviceType: 'restaurant', serviceId: rest.id, serviceName: rest.name,
              preview: { location: rest.address || rest.city },
              unitPrice: rest.priceFrom, imageUrl: images.actual[0] || images.options[0] || undefined,
            })}>
            <Utensils size={17} aria-hidden="true"/>{rest.isDemo ? 'Chưa nhận đặt' : 'Đặt dịch vụ'}
          </button>
        </div>
      </div>
    </article>
  );
}
