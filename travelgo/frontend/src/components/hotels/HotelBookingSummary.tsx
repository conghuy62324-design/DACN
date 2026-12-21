import {useState} from 'react';
import {Link} from 'react-router-dom';
import {Info,AlertTriangle,CheckCircle2} from 'lucide-react';
import {HotelPriceBreakdown,stayDateLabel} from './HotelPriceBreakdown';
import '../../styles/hg-hotel-card.css';
import '../../styles/hg-checkout.css';

const statuses:Record<string,string>={PENDING:'Đã ghi nhận · chờ cơ sở xác nhận',CONFIRMED:'Cơ sở đã xác nhận',COMPLETED:'Đã hoàn thành lưu trú',CANCELLED:'Đã hủy',REJECTED:'Cơ sở từ chối'};
const tone:Record<string,string>={PENDING:'warn',CONFIRMED:'ok',COMPLETED:'ok',CANCELLED:'bad',REJECTED:'bad'};
export {stayDateLabel};

export function HotelBookingSummary({booking:b,onCancel,partner=false}:{booking:any;onCancel?:(id:string)=>Promise<any>;partner?:boolean}){
 const[busy,setBusy]=useState(false);
 const[error,setError]=useState('');
 const[confirmCancel,setConfirmCancel]=useState(false);
  const s=b.hotelStay;
  if(!s)return null;
  const isPaid=String(b.paymentStatus||'').toLowerCase()==='paid';
  const cancellable=['PENDING','CONFIRMED'].includes(b.bookingStatus);
  const hotelName=s.hotel?.name||b.serviceName||'Khách sạn đã đặt';
  const hotelId=s.hotel?.id||b.serviceId||'';
  const roomName=s.room?.name||'Phòng tiêu chuẩn';
  const rateName=s.rate?.name||'Giá niêm yết';
  const checkIn=s.quote?.checkIn||s.checkIn||b.travelDate||'';
  const checkOut=s.quote?.checkOut||s.checkOut||'';
  const nights=s.quote?.nights??1;
  const roomCount=s.quote?.roomCount??1;
  const adults=s.quote?.adults??b.guests??2;
  const children=s.quote?.children??0;
  const occupancyList=Array.isArray(s.occupancy)?s.occupancy:[];
  const cancelTerms=s.cancellation?.terms||'Theo chính sách lưu trú tại thời điểm xác nhận đặt phòng.';
  const cancelDeadline=s.cancellation?.deadlineAt;
  return <article className="hg-scope hg-booking" data-booking-id={b.id}>
   <header className="hg-booking__head">
    <div>
     <small>Mã đặt phòng</small>
     <h2>{b.bookingCode}</h2>
    </div>
    <span className={'hg-booking__status hg-booking__status--'+(tone[b.bookingStatus]||'neutral')}>{statuses[b.bookingStatus]||b.bookingStatus}</span>
   </header>
   <div className="hg-booking__body">
    <div className="hg-booking__info">
     <h3>{hotelName}</h3>
     {s.hotel?.address?.fullAddress&&<p className="hg-booking__address">{s.hotel.address.fullAddress}</p>}
     <dl className="hg-booking__dl">
      <div><dt>Hạng phòng</dt><dd>{roomName}</dd></div>
      <div><dt>Gói giá</dt><dd>{rateName}</dd></div>
      <div><dt>Nhận phòng</dt><dd>{stayDateLabel(checkIn)}</dd></div>
      <div><dt>Trả phòng</dt><dd>{checkOut?stayDateLabel(checkOut):'—'}</dd></div>
      <div><dt>Số đêm / số phòng</dt><dd>{nights} đêm · {roomCount} phòng</dd></div>
      <div><dt>Khách lưu trú</dt><dd>{adults} người lớn · {children} trẻ em</dd></div>
     </dl>
     {occupancyList.length>0&&<details className="hg-booking__details">
      <summary>Phân bổ khách theo phòng</summary>
      {occupancyList.map((r:any,i:number)=><p key={i}>Phòng {i+1}: {r?.adults??1} người lớn{Array.isArray(r?.childAges)&&r.childAges.length?', tuổi trẻ em: '+r.childAges.join(', '):', không có trẻ em'}</p>)}
     </details>}
     <h4>Điều kiện hủy đã xác nhận</h4>
     <p>{cancelTerms}</p>
     {cancelDeadline&&<p className="hg-booking__deadline">Hạn hủy miễn phí: {new Date(cancelDeadline).toLocaleString('vi-VN')}</p>}
     {isPaid?(
      <p className="hg-notice" style={{background:'#ecfdf5',borderColor:'#a7f3d0',color:'#065f46'}}>
       <CheckCircle2 size={16} aria-hidden="true"/>
       <span>Đã thanh toán trực tuyến · Giao dịch đã được xác nhận và lưu biên lai.</span>
      </p>
     ):(
      <p className="hg-notice hg-notice--info">
       <Info size={16} aria-hidden="true"/>
       <span>Chưa thanh toán · Bạn có thể thanh toán trực tuyến qua VNPay / MoMo bên dưới.</span>
      </p>
     )}
     <p className="hg-booking__muted">Yêu cầu đặc biệt: {b.notes||'Không có'} · không đồng nghĩa đã được cơ sở chấp thuận.</p>
     {!partner&&<p className="hg-booking__muted">Liên hệ của đơn: {b.customerName} · {b.customerEmail} · {b.customerPhone}</p>}
    </div>
    <div className="hg-booking__price">
     {s.quote&&<HotelPriceBreakdown quote={s.quote} paid={isPaid}/>}
    </div>
   </div>
   {error&&<p className="hg-notice hg-notice--error" role="alert"><AlertTriangle size={16} aria-hidden="true"/><span>{error}</span></p>}
   <footer className="hg-booking__foot">
    <p className="hg-booking__muted">Giá/điều kiện là bản lưu tại thời điểm xác nhận; không thay bằng giá hiện tại.</p>
    {!s.cancellationAllowed&&cancellable&&<p className="hg-booking__muted">Không đủ điều kiện hủy tự động theo chính sách đã lưu. Không tự khẳng định hoàn tiền.</p>}
    <div className="hg-booking__actions">
     {hotelId&&<Link to={'/places/'+hotelId+'?hotel=1'} className="hg-link">Xem lại khách sạn</Link>}
    {!partner&&onCancel&&s.cancellationAllowed&&cancellable&&<button type="button" className="hg-btn hg-btn--danger" disabled={busy} onClick={()=>setConfirmCancel(true)}>Hủy đặt phòng</button>}
   </div>
  </footer>
  {confirmCancel&&<div className="hg-booking__cancel" role="group" aria-label="Xác nhận hủy">
   <p>Hủy đơn theo điều kiện miễn phí đã lưu? Tồn từng đêm sẽ được trả lại. Đơn không bị xóa và không có giao dịch hoàn tiền.</p>
   <div className="hg-booking__cancel-actions">
    <button type="button" className="hg-btn hg-btn--ghost" disabled={busy} onClick={()=>setConfirmCancel(false)}>Giữ đơn</button>
    <button type="button" className="hg-btn hg-btn--danger-solid" disabled={busy} onClick={()=>{setBusy(true);setError('');void onCancel!(b.id).then(()=>setConfirmCancel(false)).catch(e=>setError(e.message||'Chưa hủy được đặt phòng.')).finally(()=>setBusy(false));}}>{busy?'Đang hủy…':'Xác nhận hủy đặt phòng'}</button>
   </div>
  </div>}
 </article>;
}
