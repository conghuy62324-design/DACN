import { useEffect, useState } from 'react';
import { BadgeCheck, CookingPot, Fish, Leaf, Soup, Utensils } from 'lucide-react';
import { useCatalogPage } from '../../components/explore/CatalogPageFilters';
import { PlaceService } from '../../services/placeService';
import type { Place } from '../../types';

// The public catalogue can omit cuisine metadata. Use menu terms only for the
// quick selections. The advanced cuisine picker still uses the API as before.
export const categories = [
  { key: '', label: 'Tất cả', Icon: Utensils, menu: /.*/ },
  { key: 'local', label: 'Đặc sản', Icon: BadgeCheck, menu: /đặc sản|cao lầu|mì quảng|bánh (xèo|hỏi|bèo|khọt|cuốn)|cơm (hến|gà hội an|tấm|lam)|bún (bò huế|chả|đậu)|thắng cố|chả cá|nem (nướng|lụi)/i },
  { key: 'seafood', label: 'Hải sản', Icon: Fish, menu: /hải sản|seafood|ghẹ|tôm (hùm|nướng|sú)|cua (biển|hàm ninh|hấp)|mực (nướng|hấp|một nắng)|nghêu|ngao|hàu|sò (điệp|huyết|lông)|ốc (hương|móng tay)|bào ngư/i },
  { key: 'vegetarian', label: 'Món chay', Icon: Leaf, menu: /\bchay\b|thuần thực vật/i },
  { key: 'bbq_hotpot', label: 'Lẩu & nướng', Icon: CookingPot, menu: /lẩu|nướng|bbq/i },
  { key: 'soup', label: 'Món nước', Icon: Soup, menu: /bún (bò|riêu|chả cá|cá|chay|mắm|mọc|thang)|bánh (canh|đa cua)|mì quảng|hủ tiếu|phở |món nước|miến (gà|lươn)/i },
];

type Catalog = ReturnType<typeof useCatalogPage>;

function matches(place: Place, category: typeof categories[number]) {
  return place.catalogMetadata?.cuisines?.includes(category.key)
    || category.menu.test([place.name, ...place.highlights, place.summary].join(' '));
}

// Never filter only the visible page. For a quick selection, keep the same
// ordered API result and collect outstanding pages for the current query.
export function useRestaurantCatalog() {
  const catalog = useCatalogPage('restaurant');
  const { items, meta, city, search, rating, sort, filters, page, loading, error } = catalog;
  const [choice, setChoice] = useState(categories[0]);
  const [localPage, setLocalPage] = useState(1);
  const [extra, setExtra] = useState<{ first: Place[]; rest: Place[]; failed?: boolean }>();
  const active = choice.key !== '';
  const pending = active && meta.pages > 1 && extra?.first !== items;

  useEffect(() => {
    setLocalPage(1);
    if (!pending || loading || error || page !== 1) return;
    let cancelled = false;
    const fetchPages = async () => {
      const rest: Place[] = [];
      for (let i = 2; i <= meta.pages; i++) {
        const result = await PlaceService.getPage({
          category: 'restaurant', page: i, limit: 20, search, sortBy: sort, minRating: rating,
          ...(/^\d{2}$|^destination:|^area:|^all$/.test(city) ? { locationId: city } : { city }),
          minPriceFrom: filters.min === '' ? undefined : Number(filters.min),
          maxPriceFrom: filters.max === '' ? undefined : Number(filters.max),
          amenities: filters.amenity || undefined, cuisine: filters.cuisine || undefined,
        });
        if (cancelled) return;
        rest.push(...result.items);
      }
      setExtra({ first: items, rest });
    };
    void fetchPages().catch(() => {
      if (!cancelled) setExtra({ first: items, rest: [], failed: true });
    });
    return () => { cancelled = true; };
  }, [items, meta.pages, pending, loading, error, page, city, search, rating, sort, filters]);

  const select = (next: typeof choice) => {
    setChoice(next);
    setLocalPage(1);
    catalog.setPage(1);
  };

  if (!active || error) return { catalog, choice, select };
  const ready = !pending && !loading && page === 1;
  const failed = ready && extra?.first === items && extra.failed;
  const all = ready && !failed ? items.concat(extra?.first === items ? extra.rest : []) : [];
  const filtered = all.filter(place => matches(place, choice));
  const pages = Math.ceil(filtered.length / 20);
  const current = Math.min(localPage, Math.max(1, pages));
  const view: Catalog = {
    ...catalog, page: current, setPage: setLocalPage, loading: !ready,
    error: failed ? 'Chưa tải đủ danh sách nhà hàng. Bạn thử lại nhé.' : '',
    items: filtered.slice((current - 1) * 20, current * 20),
    meta: { total: filtered.length, pages },
  };
  return { catalog: view, choice, select };
}
