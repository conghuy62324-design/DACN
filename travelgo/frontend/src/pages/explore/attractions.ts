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
};

export function destinations(places: Place[]) {
  const grouped = new Map<string, { id: string; name: string; image: string; count: number }>();
  for (const p of places) {
    const id = p.geography?.locationId;
    if (!id || !p.city) continue;
    const city = grouped.get(id);
    if (city) city.count++;
    else grouped.set(id, { id, name: p.city, image: cityImages[p.city] || p.heroImage, count: 1 });
  }
  const first = ['Hội An', 'Phú Quốc', 'Sa Pa', 'Đà Nẵng', 'Đà Lạt', 'Huế'];
  const order = (name: string) => first.includes(name) ? first.indexOf(name) : first.length;
  return Array.from(grouped.values()).sort((a, b) => order(a.name) - order(b.name));
}

// Fetch every matching page before applying a theme. This also keeps the
// destination counts independent of which page of cards is visible.
export function useAttractions(query: CatalogSearchParams | null) {
  const [places, setPlaces] = useState<Place[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  const key = query && JSON.stringify(query);
  useEffect(() => {
    if (!key) return;
    let current = true;
    setLoading(true);
    setError(false);
    const load = async () => {
      const params: CatalogSearchParams = JSON.parse(key);
      const found = new Map<string, Place>();
      let page = 1;
      while (current) {
        const result = await PlaceService.getPage({ ...params, category: 'attraction', page, limit: 100 });
        if (!current) return;
        for (const p of result.items) if (p.category === 'attraction') found.set(p.id, p);
        if (!result.items.length || page >= result.meta.pages) break;
        page++;
      }
      if (current) setPlaces([...found.values()]);
    };
    const timer = setTimeout(() => {
      void load().catch(() => { if (current) setError(true); })
        .finally(() => { if (current) setLoading(false); });
    }, 250);
    return () => { current = false; clearTimeout(timer); };
  }, [key, retry]);
  return { places, loading, error, retry: () => setRetry(n => n + 1) };
}
