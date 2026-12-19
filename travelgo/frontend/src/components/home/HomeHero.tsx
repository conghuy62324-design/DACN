import {useEffect, useRef, useState} from 'react';
import {ArrowLeft, ArrowRight, MapPin, Pause, Play} from 'lucide-react';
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

/** Banner động trang chủ: tự chuyển ảnh mỗi 6 giây (mờ dần + phóng chậm), dừng khi rê chuột/focus hoặc bấm tạm dừng.
 *  Thanh tiến trình chạy theo thời gian; hết thanh thì sang ảnh kế.
 *  Máy bật "giảm chuyển động": vẫn tự chuyển nhưng chỉ mờ dần (không phóng, không trượt chữ); luôn có nút tạm dừng. */
export function TravelCover() {
  const [index, setIndex] = useState(0);
  const [hovered, setHovered] = useState(false);
  const [stopped, setStopped] = useState(false);
  const [announce, setAnnounce] = useState(false);
  const reduce = useReducedMotion();
  const banner = useRef<HTMLElement>(null);
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    if (!banner.current || !window.IntersectionObserver) return;
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting));
    observer.observe(banner.current);
    return () => observer.disconnect();
  }, []);
  const playing = visible && !hovered && !stopped;
  const cover = covers[index];
  const next = (index + 1) % covers.length;
  const change = (delta: number) => { setAnnounce(true); setIndex(i => (i + delta + covers.length) % covers.length); };

  return (
    <section
      ref={banner}
      className={'hg-cover' + (reduce ? ' is-soft' : '')}
      aria-roledescription="carousel"
      aria-label="Cảm hứng du lịch"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocusCapture={() => setHovered(true)}
      onBlurCapture={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setHovered(false); }}
    >
      {covers.map((c, i) => (
        <div key={c.id} className={'hg-cover-slide' + (i === index ? ' is-active' : '')} aria-hidden={i !== index}>
          {/* Ảnh hiện tại và ảnh kế được tải sớm để chuyển không giật. */}
          <TravelPhoto assetId={c.id} eager={i === index || i === next} sizes="100vw" className="hg-cover-image"/>
        </div>
      ))}
      <div className="hg-container hg-cover-inner">
        <div key={index} aria-live={announce ? 'polite' : 'off'} aria-atomic="true" className="hg-cover-story">
          <div className="hg-cover-place"><MapPin size={17} aria-hidden="true"/>{cover.place} · Việt Nam</div>
          <h1>{cover.title} <em>{cover.accent}<span>.</span>
            <svg viewBox="0 0 300 18" preserveAspectRatio="none" aria-hidden="true">
              <path d="M2 15Q115 -7 277 6L298 11Q143 4 2 18Z" fill="currentColor"/>
            </svg>
          </em></h1>
          <p>{cover.text}</p>
        </div>
        <div className="hg-cover-switcher">
          <div className="hg-cover-previews">
            {covers.map((item, i) => (
              <button key={item.id} type="button" aria-label={'Xem ảnh ' + item.place}
                aria-pressed={i === index} onClick={() => change(i - index)}>
                <TravelPhoto assetId={item.id} sizes="80px"/>
              </button>
            ))}
          </div>
          <div className="hg-cover-controls">
            <button type="button" aria-label="Ảnh trước" onClick={() => change(-1)}><ArrowLeft size={20}/></button>
            <span aria-hidden="true">0{index + 1}</span>
            <span className="hg-cover-track" aria-hidden="true">
              <i
                key={index}
                className="is-timed"
                style={{animationDuration: SLIDE_MS + 'ms', animationPlayState: playing ? 'running' : 'paused'}}
                onAnimationEnd={() => { setAnnounce(false); setIndex(i => (i + 1) % covers.length); }}
              />
            </span>
            <span aria-hidden="true">0{covers.length}</span>
            <button type="button" aria-label="Ảnh tiếp theo" onClick={() => change(1)}><ArrowRight size={20}/></button>
            {(
              <button type="button" className="hg-cover-pause" aria-label={stopped ? 'Tiếp tục tự chuyển ảnh' : 'Tạm dừng tự chuyển ảnh'} aria-pressed={stopped} onClick={() => setStopped(v => !v)}>
                {stopped ? <Play size={18}/> : <Pause size={18}/>}
              </button>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
