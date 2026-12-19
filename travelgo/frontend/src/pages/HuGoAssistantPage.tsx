import React,{useEffect} from 'react';
import {Link,useLocation} from 'react-router-dom';
import {ArrowUpRight,ChevronDown,Plus,ScanLine,ShieldCheck,CalendarRange,Camera,Check,ConciergeBell,HeartPulse,Languages,MapPin,MessagesSquare,Mic,Navigation,PhoneCall,ShieldPlus,Soup,Timer,Volume2} from 'lucide-react';
import type {LucideIcon} from 'lucide-react';
import {HuGoAiIcon} from '../components/brand/HuGoBrand';
import {openHuGoChat} from '../components/hugo-local-ai/openChat';

import '../styles/hugo-guide.css';

type Feature={
 id:string;
 short:string;
 title:string;
 value:string;
 points:string[];
 Icon:LucideIcon;
 prompt?:string;
};

const FEATURES:Feature[]=[
 {id:'hoi-dap',short:'Hỏi đáp',title:'Hỏi gì cũng biết',value:'Trả lời từ dữ liệu thật của HuGo Travel, không đoán mò.',points:['Khách sạn, phòng trống, quán ăn, tour, vé','Khuyến mãi và đánh giá của khách','Kèm thẻ để mở xem chi tiết'],Icon:MessagesSquare,prompt:'Khách sạn nào ở Hội An có hồ bơi?'},
 {id:'khau-vi',short:'Khẩu vị',title:'Đúng khẩu vị, đúng giờ',value:'Đói, khát hay thèm gì — HuGo gợi ý chỗ gần và hợp giờ.',points:['Chay, cay, ngọt, món nước, đồ mát','Theo bữa sáng, trưa, tối, khuya','Ưu tiên nơi đang mở cửa gần bạn'],Icon:Soup,prompt:'Gợi ý quán chay ngon ở Đà Lạt'},
 {id:'dan-duong',short:'Dẫn đường',title:'Dẫn đường tận nơi',value:'Nói “dẫn tôi tới quán đó” — bản đồ mở ra và chỉ từng chỗ rẽ.',points:['Chỉ đường từng bước trên bản đồ','Đọc to hướng dẫn, rảnh tay khi đi','Đổi quán khác chỉ bằng một câu'],Icon:Navigation,prompt:'Dẫn tôi tới Chợ Hàn'},
 {id:'lich-trinh',short:'Lịch trình',title:'Lịch trình theo ngân sách',value:'Cho biết số ngày và số tiền, HuGo chia lịch từng ngày.',points:['Chi phí dự kiến cho cả nhóm','Bản đồ riêng cho từng ngày','Lưu lại để xem trong “Lịch trình AI”'],Icon:CalendarRange,prompt:'Lên lịch trình Đà Nẵng 2 ngày 3 triệu cho 2 người'},
 {id:'dat-cho',short:'Đặt chỗ',title:'Đặt chỗ hộ bạn',value:'HuGo điền sẵn yêu cầu từ thẻ cá nhân, bạn chỉ cần xác nhận.',points:['Đặt bàn, đặt phòng bằng lời nói','Đọc lại trước khi gửi','Chủ quán gọi lại xác nhận với bạn'],Icon:ConciergeBell,prompt:'Đặt giúp tôi bàn 4 người tối nay ở quán hải sản gần biển'},
 {id:'chup-anh',short:'Chụp ảnh',title:'Chụp ảnh để hỏi',value:'Thực đơn, biển hiệu lạ? Chụp lại, HuGo đọc và giải thích.',points:['Bấm biểu tượng máy ảnh trong khung chat','Hỏi kèm câu như “món này là gì?”'],Icon:Camera},
 {id:'ngon-ngu',short:'5 ngôn ngữ',title:'5 ngôn ngữ, hỏi bằng giọng',value:'Việt, Anh, Hàn, Trung, Nhật — gõ hay nói đều được.',points:['Đổi ngôn ngữ ngay trên khung chat','Hỏi bằng giọng, nghe trả lời đọc to','Chế độ riêng tư xử lý giọng trên máy HuGo'],Icon:Languages,prompt:'What should I eat in Hoi An tonight?'},
 {id:'an-toan',short:'An toàn',title:'An toàn suốt chuyến đi',value:'Khi có chuyện, HuGo giúp bạn gọi và báo đúng nơi.',points:['Nút gọi 115 và thẻ sơ cứu','Gửi yêu cầu tới y tế, cứu hộ gần nhất','Hẹn giờ an toàn khi leo núi, đi biển'],Icon:ShieldPlus},
];

const FAQ=[
 ['HuGo lấy dữ liệu từ đâu?','Từ khách sạn, quán ăn, tour, vé và đánh giá đang có trên HuGo Travel — không lấy tin trôi nổi trên mạng.'],
 ['HuGo có bịa thông tin không?','HuGo trả lời theo dữ liệu của web; không có dữ liệu thì nói là chưa có. Giá và chỗ trống luôn được xác nhận lại khi đặt.'],
 ['Giọng nói và vị trí của tôi có bị lưu không?','Vị trí chỉ dùng trong lúc trò chuyện. Bật “chế độ riêng tư” để giọng nói được xử lý ngay trên máy của HuGo.'],
 ['Mất mạng thì sao?','Thẻ sơ cứu offline vẫn mở được khi mất mạng. Khi khẩn cấp, hãy gọi ngay 115.'],
];

const media = '/images/hugo-guide/';
function Photo({name, alt, wide = false}: {name:string; alt:string; wide?:boolean}) {
 return <img alt={alt} src={media+name+'.webp'} loading="lazy" decoding="async"
  srcSet={media+name+'-small.webp 640w, '+media+name+'.webp '+(wide?'1920':name==='sea'?'1136':'1200')+'w'}
  sizes={name==='gate'?'(max-width: 800px) 160vw, 1100px':wide?'(max-width: 1280px) 94vw, 1224px':'(max-width: 800px) 94vw, (max-width: 1280px) 46vw, 600px'}/>;
}

function VoiceDemo() {
 const heights = [6,10,12,8,16,26,13,30,42,26,12,14,10,18,31,54,74,50,33,19,26,42,20,13,8,16,34,54,77,98,70,50,32,14,22,42,55,27,19,13,8];
 const wave = <svg viewBox="0 0 410 110" aria-hidden="true" className="guide-wave">
  {heights.map((h,i)=><rect key={i} x={10*i+2} y={(110-h)/2} width="5" height={h} rx="2.5"
    opacity={.28+i*.017} style={{animationDelay:(i%9)*-0.13+'s'}}/>)}
 </svg>;
 return <>
  <div className="guide-voice" aria-hidden="true">{wave}<span><Mic size={42}/></span>{wave}</div>
  <p className="guide-listening">Đang nghe…</p>
  <div className="guide-chips guide-langs"><span className="chosen">Tiếng Việt</span><span lang="en">English</span><span lang="ko">한국어</span><span lang="zh">中文</span><span lang="ja">日本語</span></div>
 </>;
}

const examples:Record<string,React.ReactNode>={
 'hoi-dap': <>
  <p className="guide-question">Khách sạn nào ở Hội An có hồ bơi?</p>
  <div className="guide-reply"><HuGoAiIcon size={24}/>Có 3 nơi còn phòng cuối tuần này, gần phố cổ nhất là:</div>
  <div className="guide-hotel">
   <img src={media+'pool-small.webp'} alt="" loading="lazy" width="92" height="72"/>
   <div><b>Khách sạn ven sông Hoài</b><span><MapPin size={16}/>Hội An · Hồ bơi · Bữa sáng</span></div>
  </div>
 </>,
 'khau-vi': <>
  <div className="guide-time"><Timer size={18}/>11:30 · gợi ý bữa trưa</div>
  <div className="guide-chips"><span>Chay</span><span className="chosen">Cay</span><span>Ngọt</span><span className="chosen">Món nước</span><span>Đồ mát</span></div>
  <div className="guide-reply"><HuGoAiIcon size={24}/>Bún bò cay cách bạn 400 m, đang mở cửa. Muốn mình dẫn đường không?</div>
 </>,
 'dan-duong': <div className="guide-map">
  <img loading="lazy" src={media+'han.svg'} alt="Sơ đồ minh họa tuyến đường đến Chợ Hàn bên sông Hàn, Đà Nẵng"/>
  <div><Navigation size={22}/><span><b>Rẽ phải vào Trần Phú</b><small>200 m · còn 6 phút</small></span><Volume2 size={20}/></div>
 </div>,
 'lich-trinh': <div className="guide-plan">
  <b><MapPin size={20}/>Đà Nẵng · 2 ngày</b>
  <div className="guide-budget"><span>Ngân sách 3.000.000đ</span><span>Dự kiến 2.460.000đ</span></div>
  <div className="guide-progress" aria-hidden="true"/>
  <div className="guide-day"><div><b>Ngày 1</b>Bãi biển Mỹ Khê · Chợ Hàn · Cầu Rồng</div><img src="/images/travel/da-nang-480.webp" alt="" loading="lazy"/></div>
  <div className="guide-day"><div><b>Ngày 2</b>Bà Nà · Phố cổ Hội An</div><img src="/images/travel/hoi-an-480.webp" alt="" loading="lazy"/></div>
 </div>,
 'dat-cho': <>
  <div className="guide-photo"><Photo name="sea" alt="Bàn ăn dưới hàng dừa bên bờ biển Phú Quốc lúc hoàng hôn"/></div>
  <div className="guide-caption"><ConciergeBell size={24}/><div><b>Bàn 4 người · 19:00 tối nay</b>Quán hải sản gần biển
   <small>Liên hệ: số trong thẻ cá nhân của bạn</small>
   <span><Check size={16}/>Chủ quán sẽ gọi xác nhận</span></div></div>
 </>,
 'chup-anh': <>
  <div className="guide-photo guide-camera"><Photo name="gate" alt="Ngọ Môn, Đại Nội Huế"/><i/><i/></div>
  <div className="guide-caption"><ScanLine size={24}/><div><b>Ngọ Môn · Huế</b>Cổng chính phía nam của Hoàng thành Huế.</div></div>
 </>,
 'ngon-ngu': <VoiceDemo/>,
};

function GuideFeature({f}:{f:Feature}) {
 const safety=f.id==='an-toan';
 const lead=f.id==='hoi-dap'||f.id==='khau-vi';
 return <section id={f.id} aria-labelledby={'hg-ha-'+f.id} className={'guide-feature'+(lead?' guide-lead':'')}>
  <div className="guide-heading">
   {safety&&<ShieldCheck size={48} aria-hidden="true"/>}
   <h2 id={'hg-ha-'+f.id}>{f.title}</h2>
   <p>{f.value}</p>
  </div>
  {lead&&<div className="guide-photo">{f.id==='hoi-dap'
   ? <Photo name="pool" alt="Hồ bơi ngoài trời giữa khu vườn khách sạn Hội An"/>
   : <><Photo name="soup" alt="Bún bò Huế với rau thơm"/><img className="guide-coffee" src={media+'coffee.webp'} loading="lazy" alt="Cà phê sữa đá"/></>}</div>}
  {!safety&&<div className="guide-example" role="group" aria-label="Ví dụ minh họa">{examples[f.id]}</div>}
  <div className="guide-actions">
   {safety?<div className="guide-safety">
    <a href="tel:115"><PhoneCall size={20} aria-hidden="true"/>Gọi 115</a>
    <Link to="/hen-gio-an-toan"><Timer size={20} aria-hidden="true"/>Hẹn giờ an toàn</Link>
    <Link to="/an-toan-offline"><HeartPulse size={20} aria-hidden="true"/>Sơ cứu offline</Link>
   </div>:<button type="button" aria-describedby={'hg-ha-'+f.id} onClick={()=>openHuGoChat(f.prompt)}>
    Thử ngay<ArrowUpRight size={20} aria-hidden="true"/>
   </button>}
   <details>
    <summary>Chi tiết<ChevronDown size={16} aria-hidden="true"/></summary>
    <ul>{f.points.map(p=><li key={p}><Check size={16} aria-hidden="true"/>{p}</li>)}</ul>
    {f.id==='khau-vi'&&<p className="guide-credit">Ảnh đã thu nhỏ và chuyển sang WebP · <a href="https://commons.wikimedia.org/wiki/File:Bun_Bo_Hue_(23956146212).jpg">Bún bò Huế, pelican</a> (<a href="https://creativecommons.org/licenses/by-sa/2.0/">CC BY-SA 2.0</a>) · <a href="https://commons.wikimedia.org/wiki/File:2023-12-10_Coffee_and_b%C3%A1nh_m%C3%AC_in_Saigon.jpg">Cà phê sữa đá, 源義信</a> (<a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>).</p>}
    {f.id==='chup-anh'&&<p className="guide-credit"><a href="https://commons.wikimedia.org/wiki/File:Ngo_Mon.jpg">Ảnh Ngọ Môn, Lưu Ly</a> · <a href="https://creativecommons.org/licenses/by-sa/3.0/">CC BY-SA 3.0</a> · Đã thu nhỏ và chuyển sang WebP.</p>}
    {f.id==='chup-anh'&&<p>Ví dụ đọc thực đơn: “Đây là thực đơn bún bò: tô đặc biệt có giò, chả và thịt bò tái.”</p>}
    {safety&&<p>Gọi 115 · Cấp cứu y tế<br/>Hẹn giờ an toàn · 17:30<br/>Quá giờ chưa trả lời → báo người thân</p>}
   </details>
   {f.prompt&&f.id!=='hoi-dap'&&<p className="guide-sample" lang={f.id==='ngon-ngu'?'en':undefined}>“{f.prompt}”</p>}
  </div>
 </section>;
}

function GuideContent() {
 const root=React.useRef<HTMLDivElement>(null);
 useEffect(()=>{
  if(!root.current||!('IntersectionObserver' in window))return;
  const observer=new IntersectionObserver(entries=>{
   for(const {target,isIntersecting} of entries)if(isIntersecting){
    target.classList.add('guide-enter');
    observer.unobserve(target);
   }
  },{rootMargin:'0px 0px -24px'});
  root.current.querySelectorAll('.guide-feature:not(#an-toan), .guide-faq, .guide-end').forEach(el=>{
   if(el.getBoundingClientRect().top>window.innerHeight)observer.observe(el);
  });
  return ()=>observer.disconnect();
 },[]);
 return <div className="hugo-guide" ref={root}>
  <div className="guide-inner">
   {FEATURES.map(f=><GuideFeature key={f.id} f={f}/>)}
   <section className="guide-faq" aria-labelledby="hg-ha-faq-title">
    <h2 id="hg-ha-faq-title">Hỏi thường gặp</h2>
    {FAQ.map(([q,a])=><details key={q}>
     <summary>{q}<Plus size={24} aria-hidden="true"/></summary>
     <p>{a}</p>
    </details>)}
   </section>
   <section className="guide-end" aria-label="Bắt đầu với HuGo">
    <Photo name="terraces" alt="" wide/>
    <h2>Sẵn sàng cho chuyến đi?</h2>
    <button type="button" onClick={()=>openHuGoChat()}>
     <HuGoAiIcon size={22}/>Trò chuyện với HuGo
    </button>
   </section>
  </div>
 </div>;
}

/** Trang giới thiệu trợ lý HuGo (/tro-ly-hugo): 8 tính năng, mỗi tính năng có nút thử ngay trong khung chat. */
export default function HuGoAssistantPage(){
 const {hash}=useLocation();
 // Mở thẳng tới một tính năng (vd /tro-ly-hugo#an-toan từ trang chủ).
 useEffect(()=>{if(hash)document.getElementById(hash.slice(1))?.scrollIntoView({block:'start'});},[hash]);
 return (
  <div className="hg-ha">
   <header className="hg-ha-hero">
    <div className="hg-container hg-ha-hero__inner">
     <span className="hg-ha-hero__mark" aria-hidden="true"><HuGoAiIcon size={34}/></span>
     <p className="hg-ha-eyebrow">Trợ lý AI HuGo</p>
     <h1 className="hg-ha-h1">Hướng dẫn viên AI đi cùng bạn</h1>
     <p className="hg-ha-lead">Hỏi quán ngon, đường đi, lịch trình hay đặt chỗ — bằng 5 ngôn ngữ, gõ hoặc nói.</p>
     <div className="hg-ha-hero__actions">
      <button type="button" className="hg-ha-btn hg-ha-btn--cta hg-ha-btn--lg" onClick={()=>openHuGoChat()}>
       <HuGoAiIcon size={22}/>Trò chuyện với HuGo
      </button>
      <Link to="/lich-trinh" className="hg-ha-btn hg-ha-btn--glass">Lịch trình AI đã lưu</Link>
     </div>
     <nav className="hg-ha-jump" aria-label="Các tính năng">
      {FEATURES.map(({id,short,Icon})=>(
       <a key={id} href={'#'+id}><Icon size={16} aria-hidden="true"/>{short}</a>
      ))}
     </nav>
    </div>
   </header>

   <GuideContent/>
  </div>
 );
}
