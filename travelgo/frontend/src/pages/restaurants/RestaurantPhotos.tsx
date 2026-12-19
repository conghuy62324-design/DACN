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
  [/cá hồi/i, ['ca-hoi']],
  [/cơm gà/i, ['com-ga']],
  [/cao lầu/i, ['cao-lau-hoi-an', 'cao-lau', 'cao-lau-2']],
  [/chả cá (hà nội|lã vọng)/i, ['cha-ca']],
  [/tôm hùm/i, ['tom-hum']],
  [/tôm (sú|nướng)|hải sản nướng/i, ['tom-nuong']],
  [/hàu/i, ['hau']],
  [/pizza hải sản/i, ['pizza']],
  [/thịt kho/i, ['thit-kho']],
  [/bánh bèo/i, ['banh-beo']],
  [/bún riêu/i, ['bun-rieu']],
  [/cơm hến/i, ['hen']],
  [/bún đậu/i, ['bun-dau']],
  [/thắng cố/i, ['thang-co']],
  [/cơm lam/i, ['com-lam']],
  [/nem rán/i, ['nem-ran']],
  [/bánh khọt/i, ['banh-khot-2','banh-khot']],
  [/bún chả cá/i, ['bun-cha-ca']],
  [/mì quảng/i, ['mi-quang']],
  [/bánh xèo/i, ['banh-xeo','banh-xeo-muc']],
  [/bún bò huế/i, ['bun-bo']],
  [/bánh cuốn/i, ['banh-cuon']],
  [/bánh hỏi/i, ['banh-hoi']],
  [/bánh canh/i, ['banh-canh']],
  [/bún thịt nướng/i, ['bun-thit-nuong']],
  [/cơm tấm/i, ['com-tam']],
  [/bò lúc lắc/i, ['bo-luc-lac']],
  [/canh chua/i, ['canh-chua']],
  [/bò nướng lá lốt/i, ['bo-la-lot']],
  [/gà nướng/i, ['ga-nuong']],
  [/lẩu|nhúng giấm/i, ['lau','lau-bo','lau-cay']],
  [/thịt.*nướng|xiên.*nướng|bún chả(?! cá)|nướng than/i, ['xien-nuong','nuong-vi']],
  [/cua (hàm ninh|biển|hấp)|ghẹ/i, ['cua']],
  [/nghêu|ngao/i, ['ngheu']],
];

function illustrations(place: Place) {
  const menu = [...place.highlights, place.name, place.summary || ''];
  if (menu.some(d => /\bchay\b/i.test(d))) return ['chay', 'mi-chay'];
  return menu.flatMap(d => dishes.filter(([pattern]) => pattern.test(d)).flatMap(([, names]) => names));
}

function source(name: string) {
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