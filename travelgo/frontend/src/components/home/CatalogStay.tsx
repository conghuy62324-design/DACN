import {useEffect, useState} from 'react';
import {Link} from 'react-router-dom';
import {ArrowUpRight, MapPin, Star} from 'lucide-react';
import {PlaceService} from '../../services/placeService';
import type {Place} from '../../types';
import {CardPhotoCycle} from '../common/CardPhotoCycle';
import {PromoBadge} from '../promo/PromoBadge';

export function useCatalogStays(enabled: boolean, mode: string) {
  const [items, setItems] = useState<Place[]>([]);
  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState('');
  const [revision, retry] = useState(0);

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    setLoading(true);
    setError('');
    PlaceService.getPage({category: 'hotel', limit: 12, sortBy: mode === 'recent' ? 'approvedDesc' : 'relevance'})
      .then(({items}) => { if (active) setItems(items); })
      .catch(() => { if (active) setError('Chưa tải được nơi lưu trú. Vui lòng thử lại.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [enabled, mode, revision]);

  return {items, loading, error, refresh: () => retry(n => n + 1)};
}

export function CatalogStay({hotel, order = 0}: {hotel: Place; order?: number}) {
  const image = hotel.heroImage?.includes('/t028-') ? hotel.heroImage : hotel.galleryImages?.[1] || hotel.heroImage;
  return (
    <Link className="hg-stay" to={'/places/' + hotel.id + '?catalog=1'}>
      {image && <CardPhotoCycle className="hg-pc--stay" images={[image, ...(hotel.galleryImages || []), hotel.heroImage]} order={order} />}
      {image && <PromoBadge placeId={hotel.id} placement="card" />}
      <div className="hg-stay-body">
        <div><MapPin size={16} aria-hidden="true"/>{hotel.city}
          {hotel.reviewCount > 0 && <span><Star size={15} aria-hidden="true"/>{Number(hotel.rating).toLocaleString('vi-VN')} ({hotel.reviewCount})</span>}
        </div>
        <h3>{hotel.name}{hotel.isDemo && ' · DEMO'}</h3>
        <p>{hotel.summary}</p>
        <strong>Xem chi tiết <ArrowUpRight size={16} aria-hidden="true"/></strong>
      </div>
    </Link>
  );
}
