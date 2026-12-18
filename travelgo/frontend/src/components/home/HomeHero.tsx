import {useEffect, useState} from 'react';
import {Link} from 'react-router-dom';
import {TravelPhoto} from '../hotels/TravelPhoto';

export const HERO_CREDIT='Bãi Sao, Phú Quốc · Ảnh: Trantuonglam · CC BY-SA 4.0';

/** Hero ảnh trang khách sạn (mục 4.4). */
export function HomeHero({general}:{general:boolean}){
 return (
  <section className="hg-hero" aria-labelledby="hg-hero-title">
   <div className="hg-hero-media">
    <TravelPhoto assetId="phu-quoc" className="hg-hero-img" eager sizes="100vw"/>
    <div className="hg-hero-shade" aria-hidden="true"/>
   </div>
   <div className="hg-container hg-hero-content">
    <h1 id="hg-hero-title">{general?'Khám phá Việt Nam theo cách của bạn':'Một nơi nghỉ đẹp. Một kỳ nghỉ đáng nhớ.'}</h1>
    <p>Tìm nơi nghỉ, quán ngon và lên lịch trình cho chuyến đi sắp tới.</p>
   </div>
   <Link className="hg-hero-credit" to="/photo-credits">{HERO_CREDIT}</Link>
  </section>
 );
}

type Cover = {id: string; place: string; title: string; accent: string; text: string};

const COVERS: Cover[] = [
 {id: 'ha-long', place: 'Vịnh Hạ Long', title: 'Giữa những', accent: 'miền xanh', text: 'Theo cánh buồm giữa ngàn đảo đá.'},
 {id: 'hoi-an', place: 'Hội An', title: 'Dọc miền', accent: 'phố cổ', text: 'Dạo bên sông Hoài khi phố vừa lên đèn.'},
 {id: 'da-lat-lake', place: 'Đà Lạt', title: 'Một sớm', accent: 'trên cao', text: 'Đi bộ ven hồ, ghé quán cà phê bên đồi thông.'},
 {id: 'phu-quoc', place: 'Phú Quốc', title: 'Hẹn nhau', accent: 'bên biển', text: 'Dành một ngày thảnh thơi trên bờ cát Bãi Sao.'},
];

const SLIDE_MS = 5500;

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

/** Banner động trang chủ: tự động chuyển ảnh mượt mỗi 5.5 giây (crossfade tự nhiên + Ken Burns). */
export function TravelCover() {
 const [index, setIndex] = useState(0);
 const reduce = useReducedMotion();
 const cover = COVERS[index] ?? COVERS[0];
 const next = (index + 1) % COVERS.length;

 useEffect(() => {
  const timer = window.setInterval(() => {
   setIndex(i => (i + 1) % COVERS.length);
  }, SLIDE_MS);
  return () => window.clearInterval(timer);
 }, []);

 return (
  <section
   className={'hg-cover' + (reduce ? ' is-soft' : '')}
   aria-label="Cảm hứng du lịch"
  >
   {COVERS.map((c, i) => (
    <div key={c.id} className={'hg-cover-slide' + (i === index ? ' is-active' : '')} aria-hidden={i !== index}>
     <TravelPhoto
      assetId={c.id}
      eager={i === index || i === next}
      sizes="(min-width: 961px) and (max-width: 1440px) 960px, 100vw"
      className="hg-cover-image"
     />
    </div>
   ))}
   <div className="hg-container hg-cover-inner">
    <div key={index} className="hg-cover-story">
     <div className="hg-cover-place">{cover.place} · Việt Nam</div>
     <h1>{cover.title} {cover.accent && <em>{cover.accent}<span>.</span></em>}</h1>
     <p>{cover.text}</p>
    </div>
   </div>
  </section>
 );
}
