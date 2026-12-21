import { useEffect, useRef, useState } from 'react';
import { UtensilsCrossed } from 'lucide-react';
import type { Place } from '../../types';
import s from './Restaurants.module.css';

// The travel seed contains room interiors and city views, including on food listings.
// Leave real uploads intact. Only use illustrations for matching menu descriptions.
function isStockImage(url: string) {
  return /\/interior-|\/catalog-demo\.svg|\/hotels?\//i.test(url)
    || /\/images\/travel\/(hoi-an|quy-nhon-coast|ha-noi|ho-chi-minh|sa-pa|nha-trang|phu-quoc|vung-tau|da-nang|da-lat-lake|ha-long|hue)-\d+\.webp/i.test(url);
}

const dishes: [RegExp, string[]][] = [
  [/cà phê|ca phe|coffee|trà sữa|trà đạo|sinh tố|chè |kem |sữa chua|dừa dầm|nước mót|yaourt/i, ['__coffee']],
  [/cá hồi|cá tầm/i, ['ca-hoi', 'lau']],
  [/cơm gà/i, ['com-ga', 'ga-nuong']],
  [/cao lầu/i, ['cao-lau-hoi-an', 'cao-lau', 'cao-lau-2']],
  [/chả cá/i, ['cha-ca', 'bun-cha-ca']],
  [/tôm hùm/i, ['tom-hum', 'tom-nuong']],
  [/tôm (sú|nướng)|hải sản|bề bề|mực|nhum|còi biên mai|gỏi cá|sam biển|sá sùng/i, ['tom-nuong', 'cua', 'hau', 'banh-xeo-muc']],
  [/hàu/i, ['hau', 'ngheu']],
  [/ốc|nghêu|ngao|sò|ngán/i, ['ngheu', 'hau', 'cua']],
  [/pizza/i, ['pizza']],
  [/thịt kho|khâu nhục|heo quay|vịt quay|lợn quay|bê thui|bê chao/i, ['thit-kho', 'nuong-vi', 'ga-nuong']],
  [/bánh bèo|bánh nậm|bánh lọc|bánh ít|bánh đập|bánh phu thê|bánh gai|bánh dày/i, ['banh-beo', 'banh-hoi']],
  [/bún riêu|bánh đa cua|bún mắm|bún cá|bún sứa|bún thang|bún ốc/i, ['bun-rieu', 'bun-cha-ca', 'bun-bo']],
  [/cơm hến/i, ['hen', 'com-tam']],
  [/bún đậu/i, ['bun-dau', 'nem-ran']],
  [/thắng cố|nậm pịa/i, ['thang-co', 'lau-bo']],
  [/cơm lam|xôi/i, ['com-lam', 'ga-nuong']],
  [/nem rán|nem cua|nem nướng|nem lụi|chả ram|chả giò|nem chua/i, ['nem-ran', 'xien-nuong', 'bun-thit-nuong']],
  [/bánh khọt|bánh căn/i, ['banh-khot-2', 'banh-khot']],
  [/bún chả cá/i, ['bun-cha-ca']],
  [/mì quảng|mì chũ/i, ['mi-quang']],
  [/bánh xèo/i, ['banh-xeo', 'banh-xeo-muc']],
  [/bún bò|phở|hủ tiếu|bún quậy|bún kèn|cháo/i, ['bun-bo', 'bun-rieu']],
  [/bánh cuốn|bánh ướt|phở cuốn/i, ['banh-cuon', 'banh-hoi']],
  [/bánh hỏi|bánh mì|bánh tráng/i, ['banh-hoi', 'banh-xeo']],
  [/bánh canh/i, ['banh-canh', 'bun-cha-ca']],
  [/bún thịt nướng|bún chả/i, ['bun-thit-nuong', 'xien-nuong']],
  [/cơm tấm|cơm niêu|cơm quê|cơm/i, ['com-tam', 'com-ga', 'thit-kho']],
  [/bò lúc lắc|bò nướng|trâu|dê/i, ['bo-luc-lac', 'bo-la-lot', 'lau-bo']],
  [/canh chua|cá lăng|cá kèo|cá suối|cá nướng|pa pỉnh tộp/i, ['canh-chua', 'ca-hoi']],
  [/bò nướng lá lốt/i, ['bo-la-lot']],
  [/gà nướng|gà đồi|gà đen|vịt/i, ['ga-nuong', 'com-ga']],
  [/lẩu|nhúng giấm/i, ['lau', 'lau-bo', 'lau-cay']],
  [/nướng|xiên|bbq/i, ['xien-nuong', 'nuong-vi']],
  [/cua|ghẹ/i, ['cua', 'tom-hum']],
];

const FALLBACK_FOOD_POOL = [
  'bun-bo', 'mi-quang', 'cao-lau-hoi-an', 'com-tam', 'banh-xeo', 'tom-nuong',
  'lau', 'nem-ran', 'cha-ca', 'com-ga', 'banh-khot', 'bun-dau',
  'ga-nuong', 'cua', 'banh-cuon', 'bo-luc-lac', 'bun-rieu', 'xien-nuong',
  'banh-beo', 'hau', 'canh-chua', 'com-lam', 'lau-bo', 'bun-thit-nuong',
];

function hashPlace(seed: string): number {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return h;
}

function illustrations(place: Place) {
  const menu = [...(place.highlights || []), place.name, place.summary || ''];
  if (menu.some(d => /\bchay\b/i.test(d))) return ['chay', 'mi-chay'];
  const matched = menu.flatMap(d => dishes.filter(([pattern]) => pattern.test(d)).flatMap(([, names]) => names));
  if (matched.length) return matched;
  const h = hashPlace(place.id || place.name);
  return [
    FALLBACK_FOOD_POOL[h % FALLBACK_FOOD_POOL.length],
    FALLBACK_FOOD_POOL[(h + 7) % FALLBACK_FOOD_POOL.length],
  ];
}

function source(name: string) {
  if (name === '__coffee') return '/images/hugo-guide/coffee.webp';
  return name === 'bun-bo' ? '/images/hugo-guide/soup.webp' : '/images/dining/' + name + '.webp';
}

// Spread matching covers across the grid. Keep the same cover during state updates.
export function restaurantImages(items: Place[]) {
  const used = new Map<string, number>();
  const sets = items.map(place => {
    const actual = [place.heroImage, ...(place.galleryImages || [])].filter((url): url is string =>
      !!url && !isStockImage(url));
    const options = [...new Set(illustrations(place).map(source))];
    options.sort((a, b) => (used.get(a) || 0) - (used.get(b) || 0));
    if (!actual.length && options.length) used.set(options[0], (used.get(options[0]) || 0) + 1);
    return { actual: [...new Set(actual)], options };
  });
  // Don't cycle through a neighbour's cover when there are alternatives.
  return sets.map(({ actual, options }) => ({
    actual, options: options.filter((url, i) => i === 0 || !used.has(url)),
  }));
}

type Images = ReturnType<typeof restaurantImages>[number];
export function RestaurantPhotos({ images, name, order }: { images: Images; name: string; order: number }) {
  const root = useRef<HTMLDivElement>(null);
  const start = useRef<number>();
  const [failed, setFailed] = useState<string[]>([]);
  const [index, setIndex] = useState(0);
  const [visible, setVisible] = useState(false);
  const [paused, setPaused] = useState(false);
  const real = images.actual.filter(url => !failed.includes(url));
  const example = !real.length;
  const urls = (example ? images.options.filter(url => !failed.includes(url)) : real).slice(0, 3);
  const count = urls.length;
  const active = count ? index % count : 0;

  useEffect(() => {
    const el = root.current;
    if (!el || count < 2) return;
    if (typeof IntersectionObserver === 'undefined') { setVisible(true); return; }
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting));
    observer.observe(el);
    const card = el.closest('article');
    const stop = () => setPaused(true);
    const play = () => setPaused(false);
    card?.addEventListener('mouseenter', stop);
    card?.addEventListener('mouseleave', play);
    return () => {
      observer.disconnect();
      card?.removeEventListener('mouseenter', stop);
      card?.removeEventListener('mouseleave', play);
    };
  }, [count]);

  useEffect(() => {
    if (!visible || paused || count < 2) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) setIndex(i => (i + 1) % count);
    }, 5400 + (order % 4) * 800);
    return () => clearInterval(timer);
  }, [count, order, paused, visible]);

  return <div ref={root} className={s.photos}
    onTouchStart={e => { start.current = e.touches[0].clientX; }}
    onTouchEnd={e => {
      const dx = e.changedTouches[0].clientX - (start.current ?? e.changedTouches[0].clientX);
      if (count > 1 && Math.abs(dx) > 45) setIndex((active + (dx < 0 ? 1 : count - 1)) % count);
    }}>
    {!count && <span className={s.fallback}><UtensilsCrossed/>Chưa có ảnh món ăn</span>}
    {urls.map((url, i) => <img key={url} src={url} alt={example ? 'Ảnh món ăn minh họa' : name}
      aria-hidden={active !== i} decoding="async" loading={order < 3 && !i ? 'eager' : 'lazy'}
      onError={() => setFailed(old => [...old, url])}/>)}
    {example && count > 0 && <a className={s.credit} href="/images/dining/credits.txt"
      target="_blank" rel="noreferrer" title="Xem nguồn ảnh minh họa">Ảnh minh họa</a>}
    {count > 1 && <span className={s.dots} aria-hidden="true">
      {urls.map((url, i) => <i className={i === active ? s.active : undefined} key={url}/>)}
    </span>}
  </div>;
}