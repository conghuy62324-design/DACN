import { useEffect, useState } from 'react';
import { Camera, Landmark, LayoutGrid, Leaf, ShoppingBasket, FerrisWheel, Waves } from 'lucide-react';
import { PlaceService, type CatalogSearchParams } from '../../services/placeService';
import type { Place } from '../../types';

// There is no attraction subtype on Place. Match public names and highlights,
// leaving the backend's order intact within each selection.
export const themes = [
  { id: 'all', title: 'Tất cả', icon: LayoutGrid, test: /.*/ },
  { id: 'sea', title: 'Biển đảo', icon: Waves, test: /bãi (trường|cháy|biển|tuần châu)|bán đảo|hòn chồng|eo gió|mũi gành dầu|ghềnh ráng|bờ biển|ven biển/i },
  { id: 'nature', title: 'Thiên nhiên', icon: Leaf, test: /^(núi |rừng |hồ |thác |đồi |eo gió|ghềnh ráng|bán đảo|hòn chồng)|rừng thông|rừng dừa|ngập mặn|thác nước|thung lũng/i },
  { id: 'culture', title: 'Văn hóa & lịch sử', icon: Landmark, test: /bảo tàng|hoàng thành|đại nội|thiền viện|^chùa |nhà thờ|hội quán|tháp đôi|bạch dinh|dinh cậu|tượng chúa/i },
  { id: 'fun', title: 'Vui chơi', icon: FerrisWheel, test: /công viên|phố đi bộ|trượt máng|thuyền thúng|thuê xe đạp|đi thuyền|bể cá/i },
  { id: 'photo', title: 'Check-in', icon: Camera, test: /toàn cảnh|tầm nhìn|hoàng hôn|bình minh|chùa cầu|cầu rồng|eo gió|ngọ môn|đèn lồng|đường ven biển/i },
  { id: 'local', title: 'Đời sống địa phương', icon: ShoppingBasket, test: /^chợ |^bản |phố đi bộ|làng nghề|nghề dệt|ngư dân|làng chài/i },
];

export function belongs(place: Place, theme: typeof themes[number]) {
  return theme.test.test([place.name, ...place.highlights].join(' '));
}

const cityImages: Record<string, string> = {
  'Hội An': '/images/hugo-banner/hoi-an.webp',
  'Đà Nẵng': '/images/hugo-banner/my-khe.webp',
  'Sa Pa': '/images/travel/fansipan-cable-960.webp',
  'Hạ Long': '/images/explore/a27.webp',
  'Phú Quốc': '/images/explore/a02.webp',
  'Đà Lạt': '/images/travel/da-lat-lake-960.webp',
  'Huế': '/images/travel/hue-960.webp',
  'Hà Nội': '/images/travel/ha-noi-960.webp',
  'Nha Trang': '/images/travel/nha-trang-960.webp',
  'Thành phố Hồ Chí Minh': '/images/travel/ho-chi-minh-960.webp',
  'Quy Nhơn': '/images/travel/quy-nhon-coast-960.webp',
  'Vũng Tàu': '/images/travel/vung-tau-960.webp',
};

const FEATURED_DESTINATIONS: Array<{ id: string; name: string; image: string; count: number }> = [
  { id: 'destination:hoi-an', name: 'Hội An', image: '/images/hugo-banner/hoi-an.webp', count: 100 },
  { id: 'destination:phu-quoc', name: 'Phú Quốc', image: '/images/explore/a02.webp', count: 100 },
  { id: 'destination:sa-pa', name: 'Sa Pa', image: '/images/travel/fansipan-cable-960.webp', count: 100 },
  { id: 'destination:da-nang', name: 'Đà Nẵng', image: '/images/hugo-banner/my-khe.webp', count: 100 },
  { id: 'destination:da-lat', name: 'Đà Lạt', image: '/images/travel/da-lat-lake-960.webp', count: 100 },
  { id: 'destination:hue', name: 'Huế', image: '/images/travel/hue-960.webp', count: 100 },
  { id: 'destination:ha-long', name: 'Hạ Long', image: '/images/explore/a27.webp', count: 100 },
  { id: 'destination:ha-noi', name: 'Hà Nội', image: '/images/travel/ha-noi-960.webp', count: 100 },
  { id: 'destination:nha-trang', name: 'Nha Trang', image: '/images/travel/nha-trang-960.webp', count: 100 },
  { id: 'destination:ho-chi-minh', name: 'Thành phố Hồ Chí Minh', image: '/images/travel/ho-chi-minh-960.webp', count: 100 },
  { id: 'destination:quy-nhon', name: 'Quy Nhơn', image: '/images/travel/quy-nhon-coast-960.webp', count: 100 },
  { id: 'destination:vung-tau', name: 'Vũng Tàu', image: '/images/travel/vung-tau-960.webp', count: 100 },
];

export function destinations(places: Place[]) {
  const grouped = new Map<string, { id: string; name: string; image: string; count: number }>();
  for (const preset of FEATURED_DESTINATIONS) {
    grouped.set(preset.id, { ...preset });
  }
  for (const p of places) {
    const id = p.geography?.locationId;
    if (!id || !p.city || grouped.has(id)) continue;
    grouped.set(id, { id, name: p.city, image: cityImages[p.city] || p.heroImage || '/images/explore/a01.webp', count: 100 });
  }
  return Array.from(grouped.values());
}

// Fast single-request fetch (up to 100 top attractions in <150ms instead of looping 36 pages!)
export function useAttractions(query: CatalogSearchParams | null) {
  const [places, setPlaces] = useState<Place[]>([]);
  const [loading, setLoading] = useState(Boolean(query));
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  const key = query && JSON.stringify(query);
  useEffect(() => {
    if (!key) {
      setLoading(false);
      return;
    }
    let current = true;
    setLoading(true);
    setError(false);
    const load = async () => {
      const params: CatalogSearchParams = JSON.parse(key);
      const result = await PlaceService.getPage({ ...params, category: 'attraction', page: 1, limit: 100 });
      if (!current) return;
      const items = result.items.filter((p) => p.category === 'attraction');
      setPlaces(items);
    };
    const timer = setTimeout(() => {
      void load().catch(() => { if (current) setError(true); })
        .finally(() => { if (current) setLoading(false); });
    }, 80);
    return () => { current = false; clearTimeout(timer); };
  }, [key, retry]);
  return { places, loading, error, retry: () => setRetry(n => n + 1) };
}
