import {useEffect,useState} from 'react';
import {Link,useParams} from 'react-router-dom';
import {ArrowRight,Bus,Clock,Info,Plane,TicketIcon,TrainFront,Users} from 'lucide-react';
import {TicketService} from '../services/ticketService';
import type {Ticket} from '../types';
import '../styles/hg-catalog.css';
import {useBooking} from '../context/BookingContext';
import {CatalogBreadcrumb,CatalogState} from '../components/explore/CatalogPageFilters';
import {DetailGallery,DetailMobileBar} from '../components/detail/DetailParts';

const TYPE_LABEL:Record<Ticket['type'],string>={flight:'Vé máy bay',bus:'Vé xe khách',train:'Vé tàu',tour:'Vé tour',sightseeing:'Vé tham quan'};
const timeOf=(iso?:string)=>{if(!iso)return '';const d=new Date(iso);return Number.isNaN(d.getTime())?'':d.toLocaleTimeString('vi-VN',{hour:'2-digit',minute:'2-digit'});};
const dateOf=(iso:string)=>{const d=new Date(iso);return Number.isNaN(d.getTime())?'':d.toLocaleDateString('vi-VN',{weekday:'long',day:'2-digit',month:'2-digit',year:'numeric'});};

export function TicketDetailPage(){
  const {id}=useParams<{id:string}>();
  const [ticket,setTicket]=useState<Ticket|null>(null);
  const [loading,setLoading]=useState(true);
  const {openBooking}=useBooking();
  useEffect(()=>{const controller=new AbortController();setTicket(null);setLoading(true);
    if(id)void TicketService.getTicketById(id).then(value=>{if(!controller.signal.aborted)setTicket(value);}).catch(()=>{if(!controller.signal.aborted)setTicket(null);}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return()=>controller.abort();},[id]);
  const crumbs=(title?:string)=><CatalogBreadcrumb items={[{label:'Trang chủ',to:'/'},{label:'Vé',to:'/tickets'},{label:title||'Chi tiết vé'}]}/>;

  if(loading||!ticket) return <div className="hg-cat hg-collection hg-dt">
    <div className="hg-container hg-cat-main">
      {crumbs()}
      {loading ? <p role="status" className="hg-dt-status">Đang tải vé…</p> : (
        <CatalogState role="status" icon={<TicketIcon size={32} aria-hidden="true"/>} title="Vé không còn mở bán"
          text="Vé không còn được công bố hoặc đã hết chỗ."
          actions={<Link to="/tickets" className="hg-cat-btn hg-cat-btn--outline">Xem vé khác</Link>}/>
      )}
    </div>
  </div>;

  const priceText=new Intl.NumberFormat('vi-VN').format(ticket.price)+' ₫';
  const book=()=>openBooking({
    serviceType:'ticket', serviceId:ticket.id, serviceName:ticket.title, unitPrice:ticket.price,
    preview: { ticket: {
      type: ticket.type, departureCity: ticket.departureCity,
      arrivalCity: ticket.arrivalCity, departureTime: ticket.departureTime,
    } },
    initialDate:ticket.departureTime.slice(0,10), imageUrl:ticket.imageUrl
  });
  const Icon=ticket.type==='flight'?Plane:ticket.type==='train'?TrainFront:Bus;
  const seatsLeft=Number.isFinite(ticket.availableSeats)?ticket.availableSeats:null;

  return <div className="hg-cat hg-collection hg-dt">
    <div className="hg-container hg-cat-main">
      {crumbs(ticket.title)}
      <header className="hg-dt-head">
        <div className="hg-dt-head__text">
          <p className="hg-eyebrow hg-dt-kicker">{TYPE_LABEL[ticket.type]||'Vé'} · {ticket.operator}</p>
          <h1 className="hg-dt-title">{ticket.title}</h1>
          <div className="hg-dt-meta">
            <span><Icon size={16} aria-hidden="true"/>{ticket.departureCity} → {ticket.arrivalCity}</span>
            {ticket.duration&&<span><Clock size={16} aria-hidden="true"/>{ticket.duration}</span>}
          </div>
        </div>
      </header>

      {ticket.imageUrl&&<DetailGallery images={[ticket.imageUrl]} title={ticket.arrivalCity}/>}

      <div className="hg-dt-layout">
        <div className="hg-dt-main">
          <section className="hg-dt-section" aria-labelledby="ticket-route">
            <h2 id="ticket-route" className="hg-dt-h2">Hành trình</h2>
            <p className="hg-dt-text hg-dt-date">{dateOf(ticket.departureTime)}</p>
            <ol className="hg-dt-route">
              <li>
                <b>{timeOf(ticket.departureTime)}</b>
                <span>{ticket.departureCity}</span>
              </li>
              <li className="hg-dt-route__mid" aria-hidden="true"><Icon size={18}/>{ticket.duration&&<small>{ticket.duration}</small>}</li>
              <li>
                <b>{timeOf(ticket.arrivalTime)||'—'}</b>
                <span>{ticket.arrivalCity}</span>
              </li>
            </ol>
          </section>
          {ticket.features?.length>0&&<section className="hg-dt-section" aria-labelledby="ticket-features">
            <h2 id="ticket-features" className="hg-dt-h2">Tiện ích</h2>
            <div className="hg-dt-chips">
              {ticket.features.map(f=><span key={f} className="hg-dt-chip">{f}</span>)}
            </div>
          </section>}
        </div>

        <aside className="hg-dt-aside" aria-label="Đặt vé">
          <div className="hg-dt-book">
            <div className="hg-dt-book__price">
              <span>Giá vé</span>
              <p>{priceText}<small> / khách</small></p>
            </div>
            <div className="hg-dt-book__form">
              <dl className="hg-dt-kv">
                <div><dt>Nhà xe / hãng</dt><dd>{ticket.operator}</dd></div>
                {seatsLeft!=null&&<div><dt><Users size={14} aria-hidden="true"/> Còn chỗ</dt><dd>{seatsLeft}</dd></div>}
              </dl>
              <button type="button" className="hg-cat-btn hg-cat-btn--cta hg-cat-btn--lg hg-cat-btn--block" onClick={book}>
                Đặt vé<ArrowRight size={18} aria-hidden="true"/>
              </button>
              <p className="hg-dt-book__note"><Info size={16} aria-hidden="true"/>Kiểm tra giá và chỗ ở bước xác nhận</p>
            </div>
          </div>
        </aside>
      </div>
    </div>
    <DetailMobileBar label="Giá vé" price={priceText} unit="/ khách">
      <button type="button" className="hg-cat-btn hg-cat-btn--cta hg-cat-btn--lg" onClick={book}>Đặt vé</button>
    </DetailMobileBar>
  </div>;
}
