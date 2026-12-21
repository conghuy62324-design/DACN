import '../styles/hotels.css';
import '../styles/hotelStay.css';
import '../styles/hotelPremium.css';
import {useEffect,useRef,useState} from 'react';
import {Link,useLocation,useParams} from 'react-router-dom';
import {ArrowRight,ArrowLeft,LockKeyhole,Check,ChevronDown,Info,AlertTriangle,RefreshCw} from 'lucide-react';
import {useAuth} from '../context/AuthContext';
import {api} from '../services/api';
import {hotelBookingRequest} from '../services/hotelBookingClient';
import {readSearch,stayError} from '../utils/hotelSearchState';
import {HotelPriceBreakdown} from '../components/hotels/HotelPriceBreakdown';
import {HotelBookingSummary,stayDateLabel} from '../components/hotels/HotelBookingSummary';
import {HgPhoto} from '../components/hotels/HotelGallery';
import {vnd} from '../components/hotels/HotelResultCard';
import '../styles/hg-hotel-card.css';
import '../styles/hg-checkout.css';

const mobileQuery='(max-width:767px)';
function useIsMobile(){
 const[mobile,setMobile]=useState(()=>typeof window!=='undefined'&&window.matchMedia(mobileQuery).matches);
 useEffect(()=>{
  const m=window.matchMedia(mobileQuery);
  const fn=()=>setMobile(m.matches);
  fn();
  m.addEventListener('change',fn);
  return()=>m.removeEventListener('change',fn);
 },[]);
 return mobile;
}

function Steps({done}:{done:boolean}){
 const steps=[
  {label:'Chọn phòng',state:'done'},
  {label:'Thông tin & xác nhận',state:done?'done':'current'},
  {label:'Hoàn tất',state:done?'current':'todo'},
 ];
 return <ol className="hg-co-steps" aria-label="Các bước đặt phòng">
  {steps.map((s,i)=><li key={s.label} className={'hg-co-step hg-co-step--'+s.state} aria-current={s.state==='current'?'step':undefined}>
   <span className="hg-co-step__dot" aria-hidden="true">{s.state==='done'?<Check size={16}/>:i+1}</span>
   <span className="hg-co-step__label">{s.label}{s.state==='done'?<span className="hg-sr"> (đã xong)</span>:null}</span>
  </li>)}
 </ol>;
}

type ComboLeg = { ratePlanId: string; promotionId?: string; rooms: Array<{ adults: number; childAges: number[] }> };

export default function HotelCheckoutPage(){
 const{id}=useParams(),location=useLocation(),{user,sessionGeneration}=useAuth(),params=new URLSearchParams(location.search),criteria=readSearch(location.search),rateId=params.get('ratePlanId')||'',promo=params.get('promotionId')||'';
 const comboRaw=params.get('combo')||'';
 const comboLegs:ComboLeg[]= (() => {
  if(!comboRaw)return [];
  try{
   const parsed=JSON.parse(comboRaw);
   return Array.isArray(parsed)?parsed.filter((x:any)=>x?.ratePlanId&&Array.isArray(x?.rooms)&&x.rooms.length>0):[];
  }catch{return [];}
 })();
 const isCombo=comboLegs.length>0;
 const [data,setData]=useState<any>(),[selected,setSelected]=useState<any>(),[comboSelected,setComboSelected]=useState<Array<{leg:ComboLeg;room:any;offer:any;quote:any}>>([]),[error,setError]=useState(''),[prepared,setPrepared]=useState<any>(),[accepted,setAccepted]=useState(false),[busy,setBusy]=useState(false),[booking,setBooking]=useState<any>(),[comboBookings,setComboBookings]=useState<any[]>([]),[unknown,setUnknown]=useState(false),[expired,setExpired]=useState(false),[retry,setRetry]=useState(0),[contact,setContact]=useState({name:'',email:'',phone:'',notes:''});
 const lock=useRef(false),controller=useRef<AbortController>(),keyRef=useRef(''),generation=useRef(sessionGeneration);generation.current=sessionGeneration;
 const storageKey='hotel-stay-intent:'+user?.id+':'+JSON.stringify([id,isCombo?comboLegs:rateId,criteria.checkIn,criteria.checkOut,criteria.rooms,promo]);
 useEffect(()=>{
  const c=new AbortController();
  setData(undefined);setSelected(undefined);setComboSelected([]);setPrepared(undefined);setAccepted(false);setExpired(false);setError('');
  const invalid=stayError(criteria);
  if(invalid||!criteria.checkIn||(!rateId&&!isCombo)){setError(invalid||'Cần chọn đủ ngày, khách và gói giá trước khi xem checkout.');return;}
  if(isCombo){
   void Promise.all(comboLegs.map(leg=>api.get('/hotels/'+id,{params:{checkIn:criteria.checkIn,checkOut:criteria.checkOut,rooms:JSON.stringify(leg.rooms),offers:'true'},signal:c.signal}).then((r:any)=>{
    const room=r.data.rooms.find((x:any)=>x.offers.some((o:any)=>o.ratePlanId===leg.ratePlanId));
    const offer=room?.offers.find((o:any)=>o.ratePlanId===leg.ratePlanId);
    const quote=leg.promotionId?offer?.promotionChoices?.find((p:any)=>p.id===leg.promotionId)?.quote:offer?.quote;
    return {hotelData:r.data,leg,room,offer,quote};
   }))).then(results=>{
    if(c.signal.aborted)return;
    setData(results[0]?.hotelData);
    if(results.some(x=>!x.quote)){setError('Một hoặc nhiều hạng phòng trong combo không còn đáp ứng yêu cầu. Quay lại chọn phòng.');return;}
    setComboSelected(results.map(({leg,room,offer,quote})=>({leg,room,offer,quote})));
   }).catch(e=>{if(!c.signal.aborted)setError(e.message||'Chưa tải được báo giá cho combo phòng.');});
   return()=>c.abort();
  }
  void api.get('/hotels/'+id,{params:{checkIn:criteria.checkIn,checkOut:criteria.checkOut,rooms:JSON.stringify(criteria.rooms),offers:'true'},signal:c.signal}).then((r:any)=>{if(c.signal.aborted)return;const room=r.data.rooms.find((x:any)=>x.offers.some((o:any)=>o.ratePlanId===rateId)),offer=room?.offers.find((x:any)=>x.ratePlanId===rateId);const quote=promo?offer?.promotionChoices?.find((p:any)=>p.id===promo)?.quote:offer?.quote;setData(r.data);if(!quote){setError('Gói giá/ưu đãi không còn đáp ứng yêu cầu. Quay lại chọn phòng, không tự thay bằng giá khác.');return;}setSelected({room,offer,quote});}).catch(e=>{if(!c.signal.aborted)setError(e.message||'Chưa tải được báo giá.');});
  return()=>c.abort();
 },[id,location.search,retry]);
 useEffect(()=>{controller.current?.abort();setPrepared(undefined);setAccepted(false);setBooking(undefined);setUnknown(false);setError('');setContact({name:user?.fullName||'',email:user?.email||'',phone:user?.phone||'',notes:''});if(user){let saved:any;try{saved=JSON.parse(sessionStorage.getItem(storageKey)||'null');}catch{}keyRef.current=saved?.key||crypto.randomUUID();sessionStorage.setItem(storageKey,JSON.stringify({key:keyRef.current}));}else keyRef.current='';return()=>controller.current?.abort();},[user?.id,sessionGeneration,storageKey]);
 useEffect(()=>{const until=prepared?.validUntil||data?.validUntil;if(!until)return;const timer=setTimeout(()=>{setExpired(true);setPrepared(undefined);setAccepted(false);},Math.max(50,Date.parse(until)-Date.now()+50));return()=>clearTimeout(timer);},[prepared,data]);
 const change=(key:string,value:string)=>{setContact(c=>({...c,[key]:value}));setPrepared(undefined);setAccepted(false);};
 const request=async(action:'prepare'|'confirm'|'status')=>{if(lock.current)return;lock.current=true;setBusy(true);setError('');const captured=sessionGeneration,c=new AbortController();controller.current=c;const timer=setTimeout(()=>c.abort(),15000);try{
  if(action==='prepare'){setAccepted(false);const result=await hotelBookingRequest('/bookings/hotel/'+id+'/prepare',{ratePlanId:rateId,stay:{checkIn:criteria.checkIn,checkOut:criteria.checkOut,rooms:criteria.rooms,...(promo?{promotionId:promo}:{})},contact},keyRef.current,c.signal);if(generation.current===captured){setPrepared(result);setExpired(false);setUnknown(false);}}
  else if(action==='confirm'){if(!accepted||!prepared||Date.now()>=Date.parse(prepared.validUntil))throw{code:'EXPIRED',message:'Cần xem báo giá hợp lệ và chủ động xác nhận lại.'};const result=await hotelBookingRequest('/bookings/hotel/confirm',{confirmation:prepared.confirmation,accepted:true},keyRef.current,c.signal);if(generation.current===captured){setBooking(result);setPrepared(undefined);setAccepted(false);setUnknown(false);sessionStorage.setItem(storageKey,JSON.stringify({key:keyRef.current,bookingId:result.id}));}}
  else{const result=await hotelBookingRequest('/bookings/hotel/intent-status',{idempotencyKey:keyRef.current},undefined,c.signal);if(generation.current===captured){setUnknown(false);if(result){setBooking(result);setPrepared(undefined);setAccepted(false);}else setError('Chưa có đơn đã ghi nhận cho ý định này. Bạn có thể lấy lại báo giá, vẫn giữ cùng mã chống trùng.');}}
 }catch(e:any){if(generation.current!==captured)return;const uncertain=action==='confirm'&&(e.name==='AbortError'||e instanceof TypeError);if(uncertain){setUnknown(true);setError('Chưa rõ đơn đã được ghi nhận hay chưa. Hãy kiểm tra đơn trước khi thử lại; không tạo mã ý định khác.');}else{setError(e.message||'Chưa hoàn thành yêu cầu.');if(action==='confirm'){setPrepared(undefined);setAccepted(false);}}}finally{clearTimeout(timer);lock.current=false;if(generation.current===captured)setBusy(false);}};
 const submitBooking=async()=>{
  const ready=isCombo?comboSelected.length>0:!!selected;
  if(!accepted||busy||expired||!ready||!data?.bookingEnabled||unknown)return;
  if(!isCombo&&prepared&&Date.now()<Date.parse(prepared.validUntil)){
   await request('confirm');
   return;
  }
  if(lock.current)return;
  lock.current=true;setBusy(true);setError('');
  const captured=sessionGeneration,c=new AbortController();controller.current=c;
  const timer=setTimeout(()=>c.abort(),25000);
  try{
   if(isCombo){
    const created:any[]=[];
    for(let i=0;i<comboSelected.length;i++){
     const item=comboSelected[i];
     const legKey=`${keyRef.current}:combo:${i}`;
     const prep=await hotelBookingRequest('/bookings/hotel/'+id+'/prepare',{ratePlanId:item.leg.ratePlanId,stay:{checkIn:criteria.checkIn,checkOut:criteria.checkOut,rooms:item.leg.rooms,...(item.leg.promotionId?{promotionId:item.leg.promotionId}:{})},contact},legKey,c.signal);
     const res=await hotelBookingRequest('/bookings/hotel/confirm',{confirmation:prep.confirmation,accepted:true},legKey,c.signal);
     created.push(res);
    }
    if(generation.current===captured){setComboBookings(created);setBooking(created[0]);setPrepared(undefined);setAccepted(false);setUnknown(false);}
   }else{
    const prep=await hotelBookingRequest('/bookings/hotel/'+id+'/prepare',{ratePlanId:rateId,stay:{checkIn:criteria.checkIn,checkOut:criteria.checkOut,rooms:criteria.rooms,...(promo?{promotionId:promo}:{})},contact},keyRef.current,c.signal);
    const result=await hotelBookingRequest('/bookings/hotel/confirm',{confirmation:prep.confirmation,accepted:true},keyRef.current,c.signal);
    if(generation.current===captured){setBooking(result);setPrepared(undefined);setAccepted(false);setUnknown(false);sessionStorage.setItem(storageKey,JSON.stringify({key:keyRef.current,bookingId:result.id}));}
   }
  }catch(e:any){
   if(generation.current!==captured)return;
   const uncertain=e.name==='AbortError'||e instanceof TypeError;
   if(uncertain){setUnknown(true);setError('Chưa rõ đơn đã được ghi nhận hay chưa. Vui lòng kiểm tra lại trước khi thử lại.');}
   else{setError(e.message||'Chưa hoàn thành đặt phòng.');}
  }finally{clearTimeout(timer);lock.current=false;if(generation.current===captured)setBusy(false);}
 };
 const stay=prepared?.snapshot,quote=stay?.quote||selected?.quote;
 const comboTotalVnd=comboSelected.reduce((s,x)=>s+Number(x.quote?.totalVnd||0),0);
 const comboRoomCount=comboSelected.reduce((s,x)=>s+x.leg.rooms.length,0);
 const readySelection=isCombo?comboSelected.length>0:!!selected;
 const mobile=useIsMobile();
 const[summaryOpen,setSummaryOpen]=useState(false);

 const errorNotice=error&&<div className="hg-notice hg-notice--error hg-co-error" role="alert">
  <AlertTriangle size={16} aria-hidden="true"/>
  <p>{error}</p>
 </div>;

 const summaryBody=data&&readySelection?<>
  {data.hotelMedia[0]&&<div className="hg-co-sum__photo">
   <HgPhoto src={data.hotelMedia[0].url} alt={data.hotelMedia[0].altText||data.identity.name} lazy={false}/>
  </div>}
  <div className="hg-co-sum__inner">
   <p className="hg-co-sum__eyebrow">{isCombo?'Combo phòng bạn đã chọn':'Lựa chọn của bạn'}</p>
   <h2 className="hg-co-sum__hotel">{data.identity.name}</h2>
   {data.address?.fullAddress&&<p className="hg-co-sum__address">{data.address.fullAddress}</p>}
   <hr/>
   {isCombo?<>
    <div className="hg-co-sum__dates">
     <div><span>Nhận phòng</span><b>{stayDateLabel(criteria.checkIn)}</b></div>
     <div><span>Trả phòng</span><b>{stayDateLabel(criteria.checkOut)}</b></div>
    </div>
    <p className="hg-co-sum__stay">{comboSelected[0]?.quote?.nights} đêm · {comboRoomCount} phòng ({comboSelected.length} hạng/gói giá)</p>
    <ul className="hg-co-sum__guests">
     {comboSelected.map((item,idx)=><li key={item.leg.ratePlanId+':'+idx}><strong>{item.leg.rooms.length} × {item.room.name}</strong> ({item.offer.terms?.name||'Gói giá'}) — {vnd(item.quote.totalVnd)}</li>)}
    </ul>
    <hr/>
    <p style={{display:'flex',justifyContent:'space-between',alignItems:'baseline',margin:'8px 0',fontSize:'18px',fontWeight:800,color:'#083B63'}}>
     <span>Tổng cộng</span>
     <span>{vnd(comboTotalVnd)}</span>
    </p>
    <p className="hg-notice hg-notice--info hg-co-sum__pay"><Info size={16} aria-hidden="true"/><span>Đã gồm thuế/phí bắt buộc. Chưa thanh toán trong bước này.</span></p>
   </>:<>
    <h3 className="hg-co-sum__room">{selected.room.name}</h3>
    {selected.offer.terms?.name&&<p className="hg-co-sum__rate">{selected.offer.terms.name}</p>}
    <div className="hg-co-sum__dates">
     <div><span>Nhận phòng</span><b>{stayDateLabel(criteria.checkIn)}</b></div>
     <div><span>Trả phòng</span><b>{stayDateLabel(criteria.checkOut)}</b></div>
    </div>
    <p className="hg-co-sum__stay">{quote?.nights} đêm · {criteria.rooms.length} phòng</p>
    <ul className="hg-co-sum__guests">
     {criteria.rooms.map((r:any,i:number)=><li key={i}>Phòng {i+1}: {r.adults} người lớn{r.childAges.length?', trẻ em tuổi '+r.childAges.join(', '):''}</li>)}
    </ul>
    <hr/>
    {quote&&!expired?<HotelPriceBreakdown quote={quote}/>:<p className="hg-notice"><Info size={16} aria-hidden="true"/><span>Chưa có tổng giá còn hiệu lực. Hãy kiểm tra lại.</span></p>}
    {selected.offer.terms?.cancellation?.terms&&<p className="hg-co-sum__terms">{selected.offer.terms.cancellation.terms}</p>}
    <p className="hg-notice hg-notice--info hg-co-sum__pay"><Info size={16} aria-hidden="true"/><span>Chưa thanh toán. Không có cổng thanh toán/thẻ trong bước này.</span></p>
   </>}
  </div>
 </>:!data&&!error?<div className="hg-co-sum__inner" role="status" aria-label="Đang tải lựa chọn">
  <span className="hg-skel hg-co-skel--photo" aria-hidden="true"/>
  <span className="hg-skel hg-co-skel--line" aria-hidden="true"/>
  <span className="hg-skel hg-co-skel--line hg-co-skel--short" aria-hidden="true"/>
  <span className="hg-skel hg-co-skel--block" aria-hidden="true"/>
  <span className="hg-sr">Đang tải lựa chọn…</span>
 </div>:null;

 const summary=summaryBody&&(mobile
  ?<details className="hg-co-sum hg-co-sum--acc" open={summaryOpen} onToggle={e=>setSummaryOpen(e.currentTarget.open)}>
   <summary>
    <span>Tóm tắt đặt phòng</span>
    {quote&&!expired&&<b>{vnd(quote.totalVnd)}</b>}
    <ChevronDown size={18} aria-hidden="true"/>
   </summary>
   {summaryBody}
  </details>
  :<aside className="hg-co-sum" aria-label="Tóm tắt đặt phòng">{summaryBody}</aside>);

 return <div className="hotel-ui hd-checkout-page hg-scope hg-page-checkout">
  <div className="hg-container">
   <nav className="hg-breadcrumb" aria-label="Đường dẫn trang">
    <Link to={'/places/'+id+'?hotel=1&'+location.search.slice(1)}><ArrowLeft size={14} aria-hidden="true"/>Quay lại khách sạn</Link>
   </nav>
   <Steps done={!!booking}/>
   <header className="hg-co-heading">
    <h1>{booking?'Đơn đặt phòng của bạn':'Xem lại lựa chọn & xác nhận'}</h1>
    <p>Chỉ xác nhận sau khi bạn đã xem giá, thông tin khách và điều kiện.</p>
   </header>
   {booking?<div className="hg-co-done">
    <p className="hg-notice hg-notice--success" role="status">
     <Check size={16} aria-hidden="true"/>
     <span>{comboBookings.length>1?`Đã ghi nhận ${comboBookings.length} đơn đặt phòng trong combo của bạn. Các đơn đang chờ cơ sở xác nhận và chưa thanh toán.`:booking.idempotentReplay?'Đơn này đã được ghi nhận trước đó; đây là bản lưu đã xác nhận, không tạo đơn thứ hai.':'Đã ghi nhận đặt phòng thử nghiệm. Đơn đang chờ cơ sở xác nhận và chưa thanh toán.'}</span>
    </p>
    {comboBookings.length>1
     ? comboBookings.map((b,idx)=><div key={b.id||idx} style={{marginBottom:16}}><HotelBookingSummary booking={b} onCancel={async bid=>{const result=await hotelBookingRequest('/bookings/'+bid+'/cancel',{},undefined);setComboBookings(prev=>prev.map(x=>x.id===bid?result:x));}}/></div>)
     : <HotelBookingSummary booking={booking} onCancel={async bid=>{const result=await hotelBookingRequest('/bookings/'+bid+'/cancel',{},undefined);setBooking(result);}}/>}
    <div className="hg-co-after">
     <Link className="hg-btn hg-btn--cta hg-btn--lg" to="/bookings">Xem đơn của tôi<ArrowRight size={16} aria-hidden="true"/></Link>
     <button type="button" className="hg-btn hg-btn--outline hg-btn--lg" onClick={()=>{keyRef.current=crypto.randomUUID();sessionStorage.setItem(storageKey,JSON.stringify({key:keyRef.current}));setBooking(undefined);setComboBookings([]);setPrepared(undefined);setAccepted(false);setRetry(v=>v+1);}}>Bắt đầu một đơn mới</button>
    </div>
   </div>:<div className="hg-co-layout">
    {summary}
    <section className="hg-co-main" aria-label="Thông tin đặt phòng">
     {!user?<div className="hg-co-block hg-co-login">
      <LockKeyhole size={32} aria-hidden="true"/>
      <h2>Đăng nhập để tiếp tục</h2>
      <p>Lựa chọn ngày, khách và gói giá được giữ khi quay lại. Đăng nhập không tự tạo đơn.</p>
      <Link to="/login" state={{from:location.pathname+location.search}} className="hg-btn hg-btn--cta hg-btn--lg">Đăng nhập</Link>
     </div>:!user.roles.includes('CUSTOMER')?<div role="alert" className="hg-notice hg-notice--error">
      <AlertTriangle size={16} aria-hidden="true"/>
      <p>Cần tài khoản khách hàng (CUSTOMER) để tạo đặt phòng. Không dùng tài khoản quản trị/đối tác thay khách.</p>
     </div>:<>
      <div className="hg-co-block">
       <h2>Thông tin liên hệ</h2>
       <p className="hg-co-block__sub">Sửa thông tin đơn không thay đổi hồ sơ tài khoản.</p>
       <div className="hg-co-grid">
        <label className="hg-co-field hg-co-field--full">
         <span>Họ tên</span>
         <input aria-label="Họ tên liên hệ" autoComplete="name" value={contact.name} maxLength={120} onChange={e=>change('name',e.target.value)}/>
        </label>
        <label className="hg-co-field">
         <span>Email</span>
         <input aria-label="Email liên hệ" type="email" autoComplete="email" value={contact.email} maxLength={255} onChange={e=>change('email',e.target.value)}/>
        </label>
        <label className="hg-co-field">
         <span>Số điện thoại</span>
         <input aria-label="Điện thoại liên hệ" type="tel" autoComplete="tel" value={contact.phone} maxLength={20} onChange={e=>change('phone',e.target.value)}/>
        </label>
       </div>
      </div>
      <div className="hg-co-block">
       <h2>Yêu cầu đặc biệt <span className="hg-co-optional">(không bắt buộc)</span></h2>
       <label className="hg-co-field">
        <span className="hg-sr">Yêu cầu đặc biệt</span>
        <textarea aria-label="Yêu cầu đặc biệt" value={contact.notes} maxLength={2000} onChange={e=>change('notes',e.target.value)}/>
       </label>
       <div className="hg-co-note-row">
        <small>Chỉ là yêu cầu, chưa có nghĩa cơ sở đã chấp thuận.</small>
        <small className="hg-co-counter" aria-live="polite">{contact.notes.length}/2000</small>
       </div>
      </div>
      <div className="hg-co-block">
       <h2>Xác nhận đặt phòng</h2>
       {expired&&!booking&&<div className="hg-notice hg-co-gap" role="alert">
        <Info size={16} aria-hidden="true"/>
        <p>Báo giá đã hết hiệu lực. Vui lòng cập nhật lại giá mới.</p>
        <button type="button" className="hg-btn hg-btn--outline" onClick={()=>{setRetry(v=>v+1);setExpired(false);}}><RefreshCw size={16} aria-hidden="true"/>Lấy lại báo giá</button>
       </div>}
       {data&&!data.bookingEnabled&&<p className="hg-notice hg-notice--info hg-co-gap">
        <Info size={16} aria-hidden="true"/>
        <span>Bản xem trước chỉ đọc. Bạn có thể xem thông tin nhưng chưa thể gửi đặt phòng.</span>
       </p>}
       {selected?.offer?.terms?.cancellation?.terms&&<p className="text-sm text-slate-600 mb-3">{selected.offer.terms.cancellation.terms}</p>}
       <label className="hg-co-accept">
        <input type="checkbox" aria-label="Đồng ý giá và điều kiện đặt phòng" checked={accepted} onChange={e=>setAccepted(e.target.checked)}/>
        <span>Tôi đã xem thông tin, tổng giá và chính sách; tôi đồng ý xác nhận đặt phòng này.</span>
       </label>
       <button type="button" className="hg-btn hg-btn--cta hg-btn--lg hg-co-primary" disabled={!accepted||busy||!readySelection||expired||!data?.bookingEnabled||unknown} onClick={()=>void submitBooking()}>{busy?'Đang xử lý đặt phòng…':isCombo?`Xác nhận đặt ${comboRoomCount} phòng`:'Xác nhận đặt phòng'}</button>
       {errorNotice}
       {unknown&&<button type="button" className="hg-link hg-co-status" disabled={busy} onClick={()=>void request('status')}>Kiểm tra trạng thái đơn vừa gửi</button>}
      </div>
     </>}
     {(!user||!user.roles.includes('CUSTOMER'))&&errorNotice}
    </section>
   </div>}
  </div>
 </div>;
}
