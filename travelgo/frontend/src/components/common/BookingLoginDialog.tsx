import { useLayoutEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowRight, BusFront, CalendarDays, Hotel, Map, Moon, Plane, Sun, TrainFront, Ticket, Utensils, X } from 'lucide-react';
import type { BookingModalData } from '../../context/BookingContext';
import { formatCurrencyVND } from '../../utils/formatters';
import s from './BookingLoginDialog.module.css';

const services = {
  restaurant: { icon: Utensils, label: 'Nhà hàng', action: 'đặt bàn', unit: 'khách' },
  hotel: { icon: Hotel, label: 'Khách sạn', action: 'đặt phòng', unit: 'đêm' },
  tour: { icon: Map, label: 'Tour du lịch', action: 'đặt tour', unit: 'khách' },
  ticket: { icon: Ticket, label: 'Vé', action: 'đặt vé', unit: 'vé' },
};
const tickets = {
  bus: { icon: BusFront, label: 'Vé xe khách', action: 'đặt vé', unit: 'khách' },
  train: { icon: TrainFront, label: 'Vé tàu', action: 'đặt vé', unit: 'khách' },
  flight: { icon: Plane, label: 'Vé máy bay', action: 'đặt vé', unit: 'khách' },
  sightseeing: { icon: Ticket, label: 'Vé tham quan', action: 'mua vé', unit: 'vé' },
  tour: { ...services.tour, label: 'Vé tour' },
};

function Schedule({ data }: { data: BookingModalData }) {
  const departure = data.preview?.ticket?.departureTime;
  if (departure && Number.isFinite(Date.parse(departure))) {
    const when = new Date(departure);
    const clock = new Intl.DateTimeFormat('vi-VN', {
      timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    });
    const hour = Number(clock.formatToParts(when).find(part => part.type === 'hour')?.value);
    const period = hour < 5 ? 'Ban đêm' : hour < 12 ? 'Buổi sáng' : hour < 18 ? 'Buổi chiều' : 'Buổi tối';
    const Icon = hour < 5 || hour >= 18 ? Moon : Sun;
    const date = when.toLocaleDateString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit', year: 'numeric' });
    return (
      <div className={s.schedule}>
        <Icon aria-hidden="true"/>
        <span>{period}</span>
        <small><time dateTime={departure}>{clock.format(when)}</time><span> · </span>{date}</small>
      </div>
    );
  }
  const date = data.initialDate?.slice(0, 10).split('-').reverse().join('/');
  const text = data.preview?.duration || date;
  return text ? <div className={s.schedule}><CalendarDays aria-hidden="true"/>{text}</div> : null;
}

export function BookingLoginDialog({ data, onClose }: { data: BookingModalData; onClose: () => void }) {
  const location = useLocation();
  const dialog = useRef<HTMLDialogElement>(null);
  const [closing, setClosing] = useState(false);
  const ticket = data.preview?.ticket;
  const { icon: Icon, label, action, unit } = (ticket && tickets[ticket.type]) || services[data.serviceType];
  const route = ticket && ['bus', 'train', 'flight'].includes(ticket.type) && ticket.departureCity && ticket.arrivalCity;
  const detail = data.preview?.location || ticket?.arrivalCity;
  const dismiss = () => setClosing(true);

  useLayoutEffect(() => {
    const node = dialog.current!;
    const root = document.documentElement;
    const overflow = root.style.overflow;
    root.style.overflow = 'hidden';
    node.showModal();
    node.querySelector('h2')?.focus({ preventScroll: true });
    return () => {
      node.close();
      root.style.overflow = overflow;
    };
  }, []);

  useLayoutEffect(() => {
    if (!closing) return;
    const timer = window.setTimeout(onClose, 180);
    return () => window.clearTimeout(timer);
  }, [closing, onClose]);

  return (
    <dialog ref={dialog} className={s.dialog} data-closing={closing} aria-labelledby="booking-login-title"
      aria-describedby="booking-login-description" onCancel={e => { e.preventDefault(); dismiss(); }}>
      <div className={s.top}>
        <span><Icon size={34} strokeWidth={2.2} aria-hidden="true"/>{label}</span>
        <button type="button" aria-label="Đóng đặt dịch vụ" onClick={dismiss}><X size={26} aria-hidden="true"/></button>
      </div>
      <h2 id="booking-login-title" tabIndex={-1}>Đăng nhập để {action}</h2>
      <p id="booking-login-description">Đăng nhập để theo dõi trạng thái {action} của bạn.</p>

      {route ? (
        <div className={s.route} title={data.serviceName}>
          <div><span>Điểm đi</span><strong>{ticket.departureCity}</strong></div>
          <ArrowRight size={34} strokeWidth={1.5} aria-label="đến"/>
          <div><span>Điểm đến</span><strong>{ticket.arrivalCity}</strong></div>
        </div>
      ) : (
        <div className={s.service}>
          <strong>{data.serviceName}</strong>
          {detail && detail !== data.serviceName && <div>{detail}</div>}
        </div>
      )}

      <div className={s.summary}>
        <Schedule data={data}/>
        {Number.isFinite(data.unitPrice) && <div className={s.price}>
          <small>Giá ước tính</small>
          <strong>{formatCurrencyVND(data.unitPrice)}</strong> / {unit}
        </div>}
      </div>
      <div className={s.actions}>
        <button type="button" onClick={dismiss}>Quay lại</button>
        <Link to="/login" state={{ from: location.pathname + location.search }} onClick={onClose}>
          Đăng nhập ngay <ArrowRight size={24} aria-hidden="true"/>
        </Link>
      </div>
    </dialog>
  );
}
