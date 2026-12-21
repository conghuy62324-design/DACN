import {useEffect, useRef, useState} from 'react';
import {MapPin} from 'lucide-react';
import {TravelPhoto} from '../hotels/TravelPhoto';

/** Ghi công ảnh (CC BY-SA) chỉ hiển thị ở trang /photo-credits; giữ hằng này để tra cứu. */

export const HERO_CREDIT='Bãi Sao, Phú Quốc · Ảnh: Trantuonglam · CC BY-SA 4.0';

/** Ảnh trang khách sạn (mục 4.4). */
export function HomeHero(){
 return (
  <section className="hg-hero" aria-labelledby="hg-hero-title">
   <div className="hg-hero-media">
    <TravelPhoto assetId="phu-quoc" className="hg-hero-img" eager sizes="100vw"/>
    <div className="hg-hero-shade" aria-hidden="true"/>
   </div>
   <div className="hg-container hg-hero-content">
    <h1 id="hg-hero-title">Một nơi nghỉ đẹp. Một kỳ nghỉ đáng nhớ.</h1>
    <p>Tìm nơi nghỉ, quán ngon và lên lịch trình cho chuyến đi sắp tới.</p>
   </div>
  </section>
 );
}

const covers = [
  {id: 'phu-quoc', place: 'Phú Quốc', title: 'Hẹn nhau', accent: 'bên biển', text: 'Dành một ngày thảnh thơi trên bờ cát Bãi Sao.'},
  {id: 'ha-long', place: 'Vịnh Hạ Long', title: 'Giữa những', accent: 'miền xanh', text: 'Theo cánh buồm giữa ngàn đảo đá.'},
  {id: 'hoi-an', place: 'Hội An', title: 'Dọc miền', accent: 'phố cổ', text: 'Dạo bên sông Hoài khi phố vừa lên đèn.'},
  {id: 'da-lat-lake', place: 'Đà Lạt', title: 'Một sớm', accent: 'trên cao', text: 'Đi bộ ven hồ, ghé quán cà phê bên đồi thông.'},
];

const SLIDE_MS = 6000;

function useReducedMotion() {
  const query = '(prefers-reduced-motion: reduce)';
  const [reduce, setReduce] = useState(() => typeof window !== 'undefined' && window.matchMedia?.(query).matches);
  useEffect(() => {
    const m = window.matchMedia?.(query);
    if (!m) return;
    const on = () => setReduce(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return !!reduce;
}

/** Banner động trang chủ: tự động chuyển ảnh mượt mà mỗi 6 giây (crossfade + Ken Burns), không hiển thị thanh điều khiển rối mắt. */
export function TravelCover() {
  const [index, setIndex] = useState(0);
  const reduce = useReducedMotion();
  const banner = useRef<HTMLElement>(null);
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    if (!banner.current || !window.IntersectionObserver) return;
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting));
    observer.observe(banner.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!visible) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) setIndex((i) => (i + 1) % covers.length);
    }, SLIDE_MS);
    return () => window.clearInterval(timer);
  }, [visible]);

  const cover = covers[index];
  const next = (index + 1) % covers.length;

  return (
    <section
      ref={banner}
      className={'hg-cover' + (reduce ? ' is-soft' : '')}
      aria-roledescription="carousel"
      aria-label="Cảm hứng du lịch"
    >
      {covers.map((c, i) => (
        <div key={c.id} className={'hg-cover-slide' + (i === index ? ' is-active' : '')} aria-hidden={i !== index}>
          <TravelPhoto assetId={c.id} eager={i === index || i === next} sizes="100vw" className="hg-cover-image"/>
        </div>
      ))}
      <div className="hg-container hg-cover-inner">
        <div key={index} className="hg-cover-story">
          <div className="hg-cover-place"><MapPin size={17} aria-hidden="true"/>{cover.place} · Việt Nam</div>
          <h1>{cover.title} <em>{cover.accent}<span>.</span>
            <svg viewBox="0 0 300 18" preserveAspectRatio="none" aria-hidden="true">
              <path d="M2 15Q115 -7 277 6L298 11Q143 4 2 18Z" fill="currentColor"/>
            </svg>
          </em></h1>
          <p>{cover.text}</p>
        </div>
      </div>
    </section>
  );
}
