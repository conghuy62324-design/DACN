import React, { useEffect, useRef, useState } from 'react';
import { HUGO_OPEN_CHAT_EVENT, openHuGoChat } from './openChat';
import { translate, type Lang } from './i18n';
import '../../styles/hg-mascot.css';

/** Linh vật robot HuGo: nút mở khung chat + bong bóng chào / gợi ý lâu lâu một lần. */

type Line = { vi: string; en: string };
type Tip = Line & { ask?: Line };

const GREETING: Tip = { vi: 'Xin chào! Mình là HuGo 👋', en: "Hi! I'm HuGo 👋" };

// Câu ngắn (≤ 8 từ). `ask` = câu gửi luôn vào chat khi bấm bong bóng; không có thì chỉ mở chat trống.
const TIPS: Tip[] = [
  { vi: 'Bạn muốn đi đâu?', en: 'Where to next?' },
  { vi: 'Đói chưa? Mình biết quán ngon gần đây!', en: 'Hungry? I know good spots nearby!', ask: { vi: 'Gợi ý quán ăn ngon gần tôi', en: 'Suggest good restaurants near me' } },
  { vi: 'Cần lịch trình 2 ngày không?', en: 'Need a 2-day plan?', ask: { vi: 'Lên lịch trình du lịch 2 ngày giúp tôi', en: 'Plan a 2-day trip for me' } },
  { vi: 'Lạc đường? Để mình dẫn!', en: 'Lost? Let me guide you!', ask: { vi: 'Chỉ đường giúp tôi', en: 'Give me directions' } },
  { vi: 'Trời nóng, kiếm ly nước mát nhé?', en: 'Hot day? Grab a cold drink?', ask: { vi: 'Gợi ý quán nước mát gần tôi', en: 'Suggest a place for cold drinks near me' } },
  { vi: 'Hỏi mình bằng giọng nói cũng được!', en: 'You can ask me by voice!' },
  { vi: 'Chụp thực đơn, mình đọc giúp!', en: "Snap a menu, I'll read it!" },
  { vi: 'Đi biển hay lên núi đây?', en: 'Beach or mountains?', ask: { vi: 'Gợi ý điểm đi biển hoặc lên núi', en: 'Suggest beach or mountain destinations' } },
  { vi: 'Có ưu đãi mới hôm nay đó!', en: 'New deals today!', ask: { vi: 'Hiện có ưu đãi nào không?', en: 'Are there any deals right now?' } },
  { vi: 'Tìm khách sạn gần biển nhé?', en: 'Hotel near the beach?', ask: { vi: 'Tìm khách sạn gần biển', en: 'Find hotels near the beach' } },
  { vi: 'Đi nhóm đông? Mình tìm phòng vừa!', en: "Group trip? I'll find rooms!", ask: { vi: 'Tìm khách sạn cho nhóm 4 người', en: 'Find a hotel for 4 people' } },
  { vi: 'Tối nay ăn món gì đây ta?', en: "What's for dinner tonight?", ask: { vi: 'Gợi ý món ngon địa phương cho bữa tối', en: 'Suggest local dishes for dinner' } },
  { vi: 'Cà phê view đẹp không?', en: 'Fancy a cafe with a view?', ask: { vi: 'Gợi ý quán cà phê view đẹp gần tôi', en: 'Suggest cafes with a nice view near me' } },
  { vi: 'Chỗ nào chụp hình đẹp nhỉ?', en: 'Looking for photo spots?', ask: { vi: 'Gợi ý điểm chụp ảnh đẹp gần đây', en: 'Suggest nice photo spots nearby' } },
  { vi: 'Cuối tuần này đi đâu chơi?', en: 'Weekend plans yet?', ask: { vi: 'Gợi ý chỗ đi chơi cuối tuần', en: 'Suggest a weekend getaway' } },
  { vi: 'Mưa rồi, chơi gì trong nhà?', en: 'Rainy? Try something indoors!', ask: { vi: 'Gợi ý chỗ chơi trong nhà khi trời mưa', en: 'Suggest indoor activities for a rainy day' } },
  { vi: 'Cần số khẩn cấp? Hỏi mình!', en: 'Need emergency numbers? Ask me!', ask: { vi: 'Số điện thoại khẩn cấp', en: 'Emergency phone numbers' } },
  { vi: 'Đặt phòng sớm cho chắc nhé!', en: 'Book early, rest easy!', ask: { vi: 'Tìm khách sạn còn phòng', en: 'Find hotels with rooms available' } },
];

const QUIET_KEY = 'hugo_mascot_quiet';
const GREET_MS = 4000;
const TIP_MS = 5000;
const WAVE_MS = 1900;

// Trạng thái theo lần tải trang (component bị tháo ra khi mở chat / dẫn đường, nên không giữ trong state).
let greeted = false;
let chatOpened = false;
if (typeof window !== 'undefined') window.addEventListener(HUGO_OPEN_CHAT_EVENT, () => { chatOpened = true; });

const storedQuiet = () => { try { return localStorage.getItem(QUIET_KEY) === '1'; } catch { return false; } };
/** Đang mở menu điện thoại / drawer / hộp thoại thì im lặng. */
const busyScreen = () => !!document.querySelector('.hg-drawer-layer, .hg-dialog-layer, .hgbo-navdrawer, .hgbo-drawer, .hg-conversation');

export function HuGoMascot({ lang, open = false, onOpen }: { lang: Lang; open?: boolean; onOpen(): void }) {
  // Chào 1 lần mỗi lần tải trang (bỏ bong bóng nếu khách đã tắt gợi ý hoặc đã mở chat).
  const [tip, setTip] = useState<Tip | null>(() => (greeted || storedQuiet() || chatOpened ? null : GREETING));
  const [waving, setWaving] = useState(() => (greeted ? 0 : 1));
  const lastTip = useRef(-1);
  const say = (line: Line) => (lang === 'vi' ? line.vi : line.en);

  useEffect(() => { greeted = true; }, []);
  useEffect(() => { if (open) chatOpened = true; }, [open]);
  useEffect(() => {
    if (!tip) return;
    const t = window.setTimeout(() => setTip(null), tip === GREETING ? GREET_MS : TIP_MS);
    return () => clearTimeout(t);
  }, [tip]);
  useEffect(() => {
    if (!waving) return;
    const t = window.setTimeout(() => setWaving(0), WAVE_MS);
    return () => clearTimeout(t);
  }, [waving]);

  const show = (next: Tip) => { setTip(next); setWaving(w => w + 1); };

  // Lâu lâu (25–45 giây) nói một câu gợi ý.
  useEffect(() => {
    // Câu gợi ý là nội dung (không phải chuyển động) nên vẫn hiện cả khi máy bật "giảm chuyển động".
    let timer = 0;
    const schedule = () => {
      timer = window.setTimeout(() => {
        if (!chatOpened && !storedQuiet() && !document.hidden && !busyScreen()) {
          let i = Math.floor(Math.random() * TIPS.length);
          if (i === lastTip.current) i = (i + 1) % TIPS.length;
          lastTip.current = i;
          show(TIPS[i]);
        }
        schedule();
      }, 25000 + Math.random() * 20000);
    };
    schedule();
    return () => clearTimeout(timer);
  }, []);

  // Điện thoại, trang chủ: ô tìm kiếm chiếm góc dưới màn hình → nâng robot lên ngay trên ô tìm kiếm
  // (theo vị trí thật của form khi cuộn), để không che nút "Tìm kiếm".
  const [lift, setLift] = useState(0);
  useEffect(() => {
    let raf = 0;
    const measure = () => {
      raf = 0;
      if (window.innerWidth >= 640) { setLift(0); return; }
      const vh = window.innerHeight;
      const botTop = vh - 16 - 56; // vị trí robot mặc định (CSS điện thoại: cách đáy 16px, cao 56px)
      const form = document.querySelector('.hg-journal form');
      let f: { top: number; bottom: number } | null = null;
      if (form) {
        const r = form.getBoundingClientRect();
        const tabs = document.querySelector('.hg-journal .hg-tabs'); // hàng tab dịch vụ nằm ngay trên form
        f = { top: Math.min(r.top, tabs?.getBoundingClientRect().top ?? r.top), bottom: r.bottom };
      } else {
        // Trang khác: chỉ né nút gửi/tìm (nút submit trong nội dung) nếu nó đang nằm ở góc dưới phải
        const vw = window.innerWidth;
        for (const b of document.querySelectorAll<HTMLElement>('.hg-main button[type=submit]')) {
          const r = b.getBoundingClientRect();
          if (r.height && r.right > vw - 16 - 56 && r.bottom > botTop && r.top < vh - 16) { f = { top: r.top, bottom: r.bottom }; break; }
        }
      }
      if (!f || f.bottom <= botTop || f.top >= vh - 16) { setLift(0); return; }
      const target = Math.max(72, f.top - 12 - 56); // đặt robot ngay trên mép trên form, không lấn header
      setLift(Math.max(0, Math.round(botTop - target)));
    };
    const onChange = () => { if (!raf) raf = requestAnimationFrame(measure); };
    measure();
    window.addEventListener('scroll', onChange, { passive: true });
    window.addEventListener('resize', onChange);
    const late = window.setInterval(onChange, 800); // đổi trang / ảnh, font nạp xong làm form xê dịch
    return () => { window.removeEventListener('scroll', onChange); window.removeEventListener('resize', onChange); cancelAnimationFrame(raf); clearInterval(late); };
  }, []);

  const openChat = () => { chatOpened = true; setTip(null); onOpen(); };
  const openTip = () => {
    if (!tip) return;
    chatOpened = true;
    setTip(null);
    if (tip.ask) openHuGoChat(say(tip.ask));
    else onOpen();
  };
  const mute = () => {
    try { localStorage.setItem(QUIET_KEY, '1'); } catch { /* bỏ qua */ }
    setTip(null);
  };

  const label = translate(lang, 'Mở trợ lý HuGo');
  return (
    <div className={`hg-mascot${waving ? ' is-waving' : ''}`}
      style={lift ? ({ '--hgm-lift': `${lift}px` } as React.CSSProperties) : undefined}>
      {tip && (
        <div className="hg-mascot-bubble" key={tip.vi}>
          <button type="button" className="hg-mascot-say" onClick={openTip}>{say(tip)}</button>
          <button type="button" className="hg-mascot-mute" onClick={mute}
            aria-label={lang === 'vi' ? 'Tắt câu gợi ý của HuGo' : 'Turn off HuGo tips'}
            title={lang === 'vi' ? 'Tắt câu gợi ý' : 'Turn off tips'}>×</button>
        </div>
      )}
      <button type="button" className="hg-mascot-bot" onClick={openChat} aria-label={label} title={label}>
        <MascotSvg />
      </button>
    </div>
  );
}

/** Robot vẽ bằng SVG; các lớp hg-m-* được CSS làm chuyển động. */
function MascotSvg() {
  return (
    <svg viewBox="0 0 120 120" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="hgm-visor" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#008090" />
          <stop offset="1" stopColor="#0284C7" />
        </linearGradient>
      </defs>
      <ellipse className="hg-m-shadow" cx="60" cy="115" rx="24" ry="3.5" />
      <g className="hg-m-body">
        {/* tay trái (buông) */}
        <rect x="23" y="84" width="11" height="22" rx="5.5" className="hg-m-shell" transform="rotate(14 28 86)" />
        {/* thân */}
        <rect x="33" y="78" width="54" height="32" rx="15" className="hg-m-shell" />
        <circle cx="60" cy="96" r="7" fill="#FFB627" stroke="#1E293B" strokeWidth="2.5" />
        <path d="M60 100.6s-3.4-3.3-3.4-5.7a3.4 3.4 0 0 1 6.8 0c0 2.4-3.4 5.7-3.4 5.7z" fill="#EF476F" />
        <circle cx="60" cy="94.8" r="1.2" fill="#FFF8F0" />
        <g className="hg-m-head">
          {/* ăng-ten */}
          <path d="M60 22V11" stroke="#1E293B" strokeWidth="3" strokeLinecap="round" />
          <circle className="hg-m-glow" cx="60" cy="8" r="7" fill="#FFB627" />
          <circle cx="60" cy="8" r="4.5" fill="#FFB627" stroke="#1E293B" strokeWidth="2.5" />
          {/* tai */}
          <rect x="13" y="40" width="11" height="20" rx="5" fill="#EF476F" stroke="#1E293B" strokeWidth="3" />
          <rect x="96" y="40" width="11" height="20" rx="5" fill="#EF476F" stroke="#1E293B" strokeWidth="3" />
          {/* đầu + màn hình mặt */}
          <rect x="21" y="20" width="78" height="58" rx="25" className="hg-m-shell" />
          <rect x="30" y="30" width="60" height="39" rx="17" fill="url(#hgm-visor)" />
          <path d="M38 34.5c4-2 9-3 14-3" stroke="#ffffff" strokeOpacity=".25" strokeWidth="3" strokeLinecap="round" fill="none" />
          <g className="hg-m-eyes">
            <ellipse cx="47.5" cy="47" rx="5.2" ry="6.6" fill="#D8FFF8" />
            <ellipse cx="72.5" cy="47" rx="5.2" ry="6.6" fill="#D8FFF8" />
            <circle cx="49.3" cy="44.6" r="1.8" fill="#1E293B" />
            <circle cx="74.3" cy="44.6" r="1.8" fill="#1E293B" />
          </g>
          <circle cx="39" cy="58" r="3.6" fill="#EF476F" opacity=".85" />
          <circle cx="81" cy="58" r="3.6" fill="#EF476F" opacity=".85" />
          <path d="M51 57.5q9 8 18 0" fill="none" stroke="#FFD166" strokeWidth="3.2" strokeLinecap="round" />
        </g>
        {/* khăn quàng du lịch */}
        <rect x="36" y="74" width="48" height="10" rx="5" fill="#EF476F" stroke="#1E293B" strokeWidth="2.5" />
        <path d="M70 80l9 12-11-1.5z" fill="#EF476F" stroke="#1E293B" strokeWidth="2.5" strokeLinejoin="round" />
        {/* tay phải (vẫy) */}
        <g className="hg-m-arm">
          <rect x="85" y="66" width="11" height="24" rx="5.5" className="hg-m-shell" />
          <circle cx="90.5" cy="62" r="7" fill="#FFB627" stroke="#1E293B" strokeWidth="3" />
        </g>
      </g>
    </svg>
  );
}
