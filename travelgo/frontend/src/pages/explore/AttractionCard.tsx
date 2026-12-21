import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, CalendarPlus, Clock3, Heart, MapPin, Sparkles } from 'lucide-react';
import type { Place } from '../../types';
import type { RecommendedPlace } from '../../services/recommendationService';
import { recommendationReasonLabels } from '../../utils/exploreRecommendation';
import { useAuth } from '../../context/AuthContext';
import { useFavorites } from '../../context/FavoritesContext';
import { useTelemetry } from '../../context/TelemetryContext';
import { RatingBadge } from '../../components/common/RatingBadge';
import { PromoBadge } from '../../components/promo/PromoBadge';
import { openHuGoChat } from '../../components/hugo-local-ai/openChat';
import { formatCurrencyVND } from '../../utils/formatters';
import { photoFor } from './attractionPhotos';
import s from './Discovery.module.css';

export function AttractionCard({ place, index }: { place: Place & Partial<Pick<RecommendedPlace, 'why' | 'reasonCodes' | 'rank'>>; index: number }) {
  const { user } = useAuth();
  const { toggleFavorite, isFavorite, isPending } = useFavorites();
  const { track } = useTelemetry();
  const [broken, setBroken] = useState(false);
  const highlights = place.highlights.slice(0, 3).join(' · ') || place.summary;
  const reasons = recommendationReasonLabels(place.reasonCodes || []);
  const saved = isFavorite(place.id);
  const detail = '/places/' + place.id;
  const plan = '/tour-planner?mandatoryPlaceId=' + encodeURIComponent(place.id);
  const photo = photoFor(place);
  const click = () => void track({
    itemId: place.id, itemType: 'place', eventType: 'CLICK',
    uiSurface: 'explore_results', context: { position: place.rank || index + 1 },
  });

  return (
    <article className={s.card} data-testid={'recommendation-card-' + place.id} data-attribution-ready="false">
      <div className={s.cover}>
        <Link to={detail} onClick={click} aria-label={'Xem ' + place.name}>
          {broken || !photo.src
            ? <span className={s.missing}><MapPin aria-hidden="true"/>{place.city}</span>
            : <img alt={photo.context ? place.city : place.name} src={photo.src}
                decoding="async" loading="lazy" onError={() => setBroken(true)}/>}
        </Link>
        {photo.context && !broken && <span className={s.caption}>Ảnh khu vực · {place.city}</span>}
        <PromoBadge placeId={place.id} placement="card"/>
        <button type="button" className={s.heart} aria-pressed={saved} disabled={isPending(place.id)}
          aria-label={saved ? 'Bỏ lưu địa điểm' : 'Lưu địa điểm'}
          onClick={() => toggleFavorite(place, 'explore_results')}>
          <Heart size={21} aria-hidden="true"/>
        </button>
      </div>
      <div className={s.body}>
        <div className={s.meta}>
          <span><MapPin size={16}/>{place.city}</span>
          {place.duration && <span><Clock3 size={16}/>{place.duration}</span>}
        </div>
        <div className={s.title}>
          <h3><Link to={detail} onClick={click}>{place.name}</Link></h3>
          <RatingBadge rating={place.rating} reviewCount={place.reviewCount} size="sm"/>
        </div>
        <p>{highlights}</p>
        {place.why && <p data-testid={'recommendation-why-' + place.id}
          className={reasons.length || place.why !== 'Gợi ý cân bằng từ các địa điểm đủ điều kiện hiển thị' ? undefined : 'sr-only'}>{place.why}</p>}
        {reasons.length > 0 && <p data-testid={'recommendation-reasons-' + place.id}>{reasons.join(' · ')}</p>}
        {place.priceFrom > 0 && place.priceUnit && !/chưa xác minh/i.test(place.priceUnit) &&
          <p>Từ {formatCurrencyVND(place.priceFrom)} · {place.priceUnit}</p>}
        <div className={s.actions}>
          <button type="button" aria-label={'Hỏi HuGo về ' + place.name}
            onClick={() => openHuGoChat('Tư vấn cho tôi về ' + place.name)}><Sparkles size={17}/>Hỏi HuGo</button>
          <Link to={user ? plan : '/login'} state={user ? undefined : { from: plan }} onClick={click}
            aria-label={'Thêm ' + place.name + ' vào lịch trình'}><CalendarPlus size={17}/>Lịch trình</Link>
          <Link to={detail} onClick={click}>Chi tiết<ArrowUpRight size={17}/></Link>
        </div>
      </div>
    </article>
  );
}
