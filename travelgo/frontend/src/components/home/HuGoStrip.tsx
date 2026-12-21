import { Link } from 'react-router-dom';
import { ArrowRight, CalendarDays, CalendarRange, ConciergeBell, MessageCircle, Navigation, ShieldCheck, ShieldPlus, Sparkles } from 'lucide-react';
import { HuGoBotHead } from '../brand/HuGoBrand';
import { openHuGoChat } from '../hugo-local-ai/openChat';
import { TravelPhoto } from '../hotels/TravelPhoto';
import { useSectionReveal } from '../../hooks/useSectionReveal';
import styles from './HuGoStrip.module.css';

const QUICK = [
  { label: 'Dẫn đường', Icon: Navigation, prompt: 'Dẫn tôi tới Chợ Hàn' },
  { label: 'Lịch trình', Icon: CalendarRange, prompt: 'Lên lịch trình Đà Nẵng 2 ngày 3 triệu cho 2 người' },
  { label: 'Đặt chỗ', Icon: ConciergeBell, prompt: 'Đặt giúp tôi bàn 4 người tối nay ở quán hải sản gần biển' },
];

function TripPreview() {
  return (
    <figure className="hg-trip-preview">
      <figcaption>
        <HuGoBotHead size={36}/><b>HuGo</b>
        <span>Hội thoại mẫu</span>
      </figcaption>
      <div className="hg-trip-chat">
        <p className="hg-trip-question">Mình có 2 ngày ở Đà Nẵng, nên đi đâu?</p>
        <p className="hg-trip-reply">Mình gợi ý một ngày bên biển, một ngày dạo phố cổ Hội An nhé!</p>
        <div className="hg-trip-example">
          <ol>
            <li>
              <TravelPhoto assetId="da-nang" sizes="64px"/>
              <div><small>Ngày 1</small><strong>Đà Nẵng</strong></div>
            </li>
            <li>
              <TravelPhoto assetId="hoi-an" sizes="64px"/>
              <div><small>Ngày 2</small><strong>Hội An</strong></div>
            </li>
          </ol>
          <svg className="hg-trip-chart" viewBox="0 0 160 152" preserveAspectRatio="xMidYMid meet"
            role="img" aria-label="Sơ đồ minh họa hành trình từ Đà Nẵng đến Hội An">
            <defs>
              <pattern id="hg-trip-streets" width="24" height="32" patternUnits="userSpaceOnUse" patternTransform="rotate(-28)">
                <path d="M0 0H24V32H0Z M8 0V32 M0 16H24" stroke="#fff" strokeWidth="2" fill="none"/>
              </pattern>
            </defs>
            <path fill="#e6eadf" d="M-240 0h640v152H-240z"/>
            <path fill="#bcdfc5" d="M-170 40 0 45 29 79 12 94l15 18-27 36zM52 152l16-25 15 25zM0 0h40L0 32Z"/>
            <path fill="url(#hg-trip-streets)" d="M-240 0h640v152H-240z"/>
            <path d="M16 0C75 65 12 54 55 73S44 83 26 95M-240 116Q-132 144 0 123Q33 109 70 128T159 135" stroke="#a3dcea" strokeWidth="6" fill="none"/>
            <path fill="#a3dcea" d="M42 0Q33 13 56 19L82 7Q61 27 85 59L160 152H400V0Z"/>
            <path d="M-122 168 67 66 122 152M-156 130 56 22M43 138 128 103" fill="none" stroke="white" strokeWidth="4"/>
            <g fill="none" strokeLinejoin="round" stroke="white" strokeWidth="7"><path id="hg-trip-line" d="M48 36L62 30 70 59 92 88 87 96 109 119"/></g>
            <use fill="none" strokeLinejoin="round" href="#hg-trip-line" stroke="#083b63" strokeWidth="3.5"/>
            {[[48,36],[109,119]].map(([x,y], i) => (
              <g key={x} transform={`translate(${x} ${y})`}>
                <circle r="11" fill={i ? '#f25c05' : '#083b63'} stroke="white" strokeWidth="2"/>
                <text y="4" textAnchor="middle" fill="white" fontSize="12" fontWeight="700">{i + 1}</text>
              </g>
            ))}
          </svg>
        </div>
      </div>
    </figure>
  );
}

const bannerImages = '/images/hugo-banner/';

function ItineraryPreview() {
  return (
    <figure className={styles.card}>
      <figcaption>
        <HuGoBotHead size={38}/><b>HuGo</b>
        <span>Lịch trình mẫu</span>
      </figcaption>
      <p>2 ngày ở Đà Nẵng</p>
      <ol>
        <li>
          <img src={bannerImages + 'my-khe.webp'} loading="lazy" decoding="async" alt=""/>
          <span>Ngày 1 · Mỹ Khê</span>
        </li>
        <li>
          <img src={bannerImages + 'hoi-an.webp'} loading="lazy" decoding="async" alt=""
            title="Lanterns in Hoi An 3 · Christophe95 / Wikimedia Commons · CC BY-SA 4.0 · Đã thu nhỏ, chuyển WebP"/>
          <span>Ngày 2 · Hội An</span>
        </li>
      </ol>
    </figure>
  );
}

export function HuGoStrip({ home = false }: { home?: boolean }) {
  const ref = useSectionReveal<HTMLElement>();
  const ChatIcon = home ? MessageCircle : Sparkles;
  const SafetyIcon = home ? ShieldCheck : ShieldPlus;
  const iconSize = home ? 21 : 16;

  return (
    <section ref={ref} className={home ? styles.banner : 'hg-hs'} aria-labelledby="hg-hs-title">
      {home && <img className={styles.coast} alt="" loading="lazy" decoding="async"
        src="/images/travel/da-nang-1920.webp"
        srcSet="/images/travel/da-nang-960.webp 960w, /images/travel/da-nang-1920.webp 1920w"
        sizes="(max-width: 720px) 960px, (max-width: 1340px) 96vw, 1280px"/>}
      <div className={home ? styles.copy : 'hg-hs-copy'}>
        {home ? (
          <>
            <p className={styles.label}><Sparkles size={20} aria-hidden="true"/>TRỢ LÝ AI HUGO</p>
            <h2 id="hg-hs-title">Hành trình của bạn. <span>HuGo lo phần còn lại.</span></h2>
            <p className={styles.description}>Tìm quán ngon, lên lịch trình, hỏi đường và đặt chỗ bằng 5 ngôn ngữ.</p>
          </>
        ) : (
          <>
            <p className="hg-hs-eyebrow"><Sparkles size={18} aria-hidden="true"/>HUGO INTELLIGENCE</p>
            <h2 id="hg-hs-title">Hành trình của bạn. <span>Thông minh hơn <span className="hg-hs-name">cùng HuGo.</span></span></h2>
            <p className="hg-hs-lead">Tìm quán ngon, lên lịch trình, hỏi đường hay đặt chỗ. Trợ lý AI HuGo đồng hành cùng bạn bằng 5 ngôn ngữ.</p>
          </>
        )}
        <div className={home ? styles.actions : 'hg-hs-actions'}>
          <button type="button" onClick={() => openHuGoChat()}>
            <ChatIcon size={home ? 21 : 18} aria-hidden="true"/>Trò chuyện với HuGo
          </button>
          <Link to="/tro-ly-hugo">Khám phá tính năng<ArrowRight size={18} aria-hidden="true"/></Link>
        </div>
        <ul className={home ? styles.quick : 'hg-hs-chips'} aria-label="Thử nhanh">
          {QUICK.map(({ label, Icon, prompt }) => {
            const QuickIcon = home && Icon === CalendarRange ? CalendarDays : Icon;
            return (
              <li key={label}>
                <button type="button" onClick={() => openHuGoChat(prompt)}>
                  <QuickIcon size={iconSize} aria-hidden="true"/>{label}
                </button>
              </li>
            );
          })}
          <li>
            <Link to="/tro-ly-hugo#an-toan"><SafetyIcon size={iconSize} aria-hidden="true"/>An toàn</Link>
          </li>
        </ul>
      </div>
      {home ? <ItineraryPreview/> : <TripPreview/>}
    </section>
  );
}
