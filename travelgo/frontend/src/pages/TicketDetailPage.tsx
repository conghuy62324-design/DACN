import {useEffect,useState} from 'react';
import {Link,useParams} from 'react-router-dom';
import {TicketService} from '../services/ticketService';
import type {Ticket} from '../types';
import {useBooking} from '../context/BookingContext';

export function TicketDetailPage(){
  const {id}=useParams<{id:string}>();
  const [ticket,setTicket]=useState<Ticket|null>(null);
  const [loading,setLoading]=useState(true);
  const {openBooking}=useBooking();
  useEffect(()=>{const controller=new AbortController();setTicket(null);setLoading(true);
    if(id)void TicketService.getTicketById(id).then(value=>{if(!controller.signal.aborted)setTicket(value);}).catch(()=>{if(!controller.signal.aborted)setTicket(null);}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return()=>controller.abort();},[id]);
  return <main className="mx-auto max-w-3xl px-4 pb-16 pt-28 text-slate-900">
    <Link to="/tickets" className="text-sky-800 underline">← Tất cả vé</Link>
    {loading?<p className="mt-6">Đang tải vé...</p>:!ticket?<p className="mt-6">Vé không còn được công bố hoặc đã hết chỗ.</p>:<article className="mt-6 rounded-xl border bg-white p-6 space-y-3">
      <h1 className="text-2xl font-bold">{ticket.title}</h1>
      <p>{ticket.departureCity} → {ticket.arrivalCity} · {ticket.operator}</p>
      <p>Khởi hành: {new Date(ticket.departureTime).toLocaleString('vi-VN')}{ticket.duration?` · ${ticket.duration}`:''}</p>
      <p className="font-semibold">Giá công bố: {new Intl.NumberFormat('vi-VN').format(ticket.price)} ₫</p>
      {ticket.features?.length>0&&<p>Thông tin dịch vụ: {ticket.features.join(', ')}</p>}
      <p className="text-sm text-slate-600">Giá và số chỗ cần kiểm tra lại khi đặt; AI chưa đặt hoặc thanh toán.</p>
      <button className="rounded bg-orange-600 px-4 py-2 text-white" onClick={()=>openBooking({serviceType:'ticket',serviceId:ticket.id,serviceName:ticket.title,unitPrice:ticket.price,initialDate:ticket.departureTime.slice(0,10),imageUrl:ticket.imageUrl})}>Mở bước xác nhận đặt vé</button>
    </article>}
  </main>;
}
