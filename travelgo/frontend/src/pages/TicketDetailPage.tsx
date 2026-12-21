import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Bus,
  CalendarDays,
  CheckCircle2,
  Clock,
  Info,
  MapPin,
  Plane,
  ShieldCheck,
  Sparkles,
  Ticket as TicketIcon,
  TrainFront,
} from 'lucide-react';
import { TicketService } from '../services/ticketService';
import type { Ticket } from '../types';
import { useBooking } from '../context/BookingContext';

const TYPE_LABEL: Record<Ticket['type'], string> = {
  flight: 'Vé máy bay',
  bus: 'Vé xe khách',
  train: 'Vé tàu hỏa',
  tour: 'Vé tour & du thuyền',
  sightseeing: 'Vé tham quan',
};

const timeOf = (iso?: string) => {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
};

const dateOf = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? ''
    : d.toLocaleDateString('vi-VN', { weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' });
};

const vnd = (n: number) => new Intl.NumberFormat('vi-VN').format(Math.round(Number(n) || 0)) + ' ₫';

export function TicketDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [loading, setLoading] = useState(true);
  const { openBooking } = useBooking();

  useEffect(() => {
    window.scrollTo(0, 0);
    const controller = new AbortController();
    setTicket(null);
    setLoading(true);
    if (id) {
      void TicketService.getTicketById(id)
        .then((value) => {
          if (!controller.signal.aborted) setTicket(value);
        })
        .catch(() => {
          if (!controller.signal.aborted) setTicket(null);
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false);
        });
    } else {
      setLoading(false);
    }
    return () => controller.abort();
  }, [id]);

  if (loading) {
    return (
      <div className="min-h-[70vh] bg-[#F6F8FB] py-10">
        <div className="mx-auto max-w-6xl space-y-5 px-4 sm:px-6" role="status">
          <div className="h-5 w-64 animate-pulse rounded-lg bg-slate-200" />
          <div className="h-10 w-2/3 animate-pulse rounded-xl bg-slate-200" />
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_360px]">
            <div className="aspect-[16/9] animate-pulse rounded-2xl bg-slate-200" />
            <div className="h-80 animate-pulse rounded-2xl bg-slate-200" />
          </div>
        </div>
      </div>
    );
  }

  if (!ticket) {
    return (
      <div className="min-h-[70vh] bg-[#F6F8FB] py-14">
        <div className="mx-auto max-w-xl px-4 text-center">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-[#083B63]/10 text-[#083B63]">
            <TicketIcon size={32} aria-hidden="true" />
          </div>
          <h1 className="mt-4 text-2xl font-extrabold text-[#083B63]">Vé không còn mở bán</h1>
          <p className="mt-2 text-sm text-slate-600">
            Vé này không còn được công bố hoặc đã hết chỗ. Bạn có thể chọn các vé tham quan và phương tiện khác trên HuGo Travel.
          </p>
          <Link
            to="/tickets"
            className="mt-6 inline-flex items-center gap-2 rounded-xl bg-[#083B63] px-5 py-2.5 text-sm font-bold text-white transition hover:bg-[#062C4A]"
          >
            <ArrowLeft size={16} aria-hidden="true" />
            Xem danh sách vé khác
          </Link>
        </div>
      </div>
    );
  }

  const price = Number(ticket.price || 0);
  const originalPrice = Number((ticket as any).originalPrice || 0);
  const discountPct = originalPrice > price ? Math.round(((originalPrice - price) / originalPrice) * 100) : 0;
  const sameCity = !ticket.departureCity || ticket.departureCity === ticket.arrivalCity;
  const isSightseeing = ticket.type === 'sightseeing' || sameCity;
  const Icon =
    ticket.type === 'flight'
      ? Plane
      : ticket.type === 'train'
      ? TrainFront
      : ticket.type === 'bus'
      ? Bus
      : TicketIcon;

  const book = () =>
    openBooking({
      serviceType: 'ticket',
      serviceId: ticket.id,
      serviceName: ticket.title,
      unitPrice: price,
      preview: {
        ticket: {
          type: ticket.type,
          departureCity: ticket.departureCity,
          arrivalCity: ticket.arrivalCity,
          departureTime: ticket.departureTime,
        },
      },
      initialDate: ticket.departureTime?.slice(0, 10),
      imageUrl: ticket.imageUrl,
    });

  return (
    <div className="min-h-[calc(100vh-64px)] bg-[#F6F8FB] pb-24 lg:pb-14">
      {/* Header Navy chuẩn HuGo Travel */}
      <header className="bg-gradient-to-r from-[#083B63] via-[#0C4D7D] to-[#083B63] text-white">
        <div className="mx-auto max-w-6xl px-4 py-7 sm:px-6">
          <nav aria-label="Đường dẫn" className="flex flex-wrap items-center gap-1.5 text-xs font-medium text-slate-300">
            <Link to="/" className="hover:text-white">Trang chủ</Link>
            <span>/</span>
            <Link to="/tickets" className="hover:text-white">Vé &amp; di chuyển</Link>
            <span>/</span>
            <span className="line-clamp-1 text-orange-200">{ticket.title}</span>
          </nav>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F25C05] px-3 py-1 text-xs font-bold text-white">
              <Icon size={13} aria-hidden="true" />
              {TYPE_LABEL[ticket.type] || 'Vé'}
            </span>
            {ticket.operator && (
              <span className="rounded-full bg-white/15 px-3 py-1 text-xs font-semibold text-slate-100 backdrop-blur-xs">
                {ticket.operator}
              </span>
            )}
          </div>

          <h1 className="mt-3 max-w-4xl text-2xl font-extrabold tracking-tight sm:text-3xl">{ticket.title}</h1>

          <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-slate-200">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <MapPin size={15} className="text-orange-300" aria-hidden="true" />
              {sameCity ? ticket.arrivalCity : `${ticket.departureCity} → ${ticket.arrivalCity}`}
            </span>
            {ticket.duration && (
              <span className="inline-flex items-center gap-1.5 font-medium">
                <Clock size={15} className="text-orange-300" aria-hidden="true" />
                Thời lượng: {ticket.duration}
              </span>
            )}
          </div>
        </div>
      </header>

      {/* Main 2-column content */}
      <div className="mx-auto max-w-6xl px-4 pt-6 sm:px-6">
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[1fr_360px]">
          {/* Left column */}
          <div className="space-y-5">
            {/* Hero Image */}
            {ticket.imageUrl && (
              <div className="relative overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 shadow-sm">
                <img
                  src={ticket.imageUrl}
                  alt={ticket.title}
                  className="aspect-[16/9] w-full object-cover"
                />
                <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-slate-900/60 to-transparent" />
                <div className="absolute bottom-3 left-4 inline-flex items-center gap-1.5 rounded-full bg-white/95 px-3 py-1 text-xs font-bold text-[#083B63] shadow-xs">
                  <MapPin size={13} className="text-[#F25C05]" aria-hidden="true" />
                  {ticket.arrivalCity}
                </div>
              </div>
            )}

            {/* Thông tin sử dụng / Hành trình */}
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6" aria-labelledby="ticket-route">
              <h2 id="ticket-route" className="text-lg font-extrabold text-[#083B63]">
                {isSightseeing ? 'Thông tin vé tham quan' : 'Thông tin hành trình'}
              </h2>

              {isSightseeing ? (
                <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="rounded-xl border border-slate-100 bg-[#F6F8FB] p-3.5">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-500">
                      <MapPin size={14} className="text-[#F25C05]" aria-hidden="true" />
                      Địa điểm áp dụng
                    </div>
                    <div className="mt-1 text-sm font-extrabold text-[#083B63]">{ticket.arrivalCity}</div>
                  </div>
                  <div className="rounded-xl border border-slate-100 bg-[#F6F8FB] p-3.5">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-500">
                      <Clock size={14} className="text-[#F25C05]" aria-hidden="true" />
                      Thời lượng trải nghiệm
                    </div>
                    <div className="mt-1 text-sm font-extrabold text-[#083B63]">{ticket.duration || 'Trong ngày'}</div>
                  </div>
                  <div className="rounded-xl border border-slate-100 bg-[#F6F8FB] p-3.5">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-500">
                      <CalendarDays size={14} className="text-[#F25C05]" aria-hidden="true" />
                      Ngày mở bán gần nhất
                    </div>
                    <div className="mt-1 text-sm font-extrabold text-[#083B63]">{dateOf(ticket.departureTime) || 'Hàng ngày'}</div>
                  </div>
                </div>
              ) : (
                <div className="mt-4 rounded-xl border border-slate-100 bg-[#F6F8FB] p-4">
                  <p className="text-xs font-semibold text-slate-500">{dateOf(ticket.departureTime)}</p>
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <div className="text-xl font-black text-[#083B63]">{timeOf(ticket.departureTime) || '08:00'}</div>
                      <div className="text-sm font-semibold text-slate-700">{ticket.departureCity}</div>
                    </div>
                    <div className="flex flex-1 flex-col items-center px-3">
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-xs font-bold text-[#F25C05] shadow-2xs">
                        <Icon size={14} aria-hidden="true" />
                        {ticket.duration || 'Di chuyển thẳng'}
                      </span>
                      <div className="mt-2 h-0.5 w-full bg-slate-300" />
                    </div>
                    <div className="text-right">
                      <div className="text-xl font-black text-[#083B63]">{timeOf(ticket.arrivalTime) || '—'}</div>
                      <div className="text-sm font-semibold text-slate-700">{ticket.arrivalCity}</div>
                    </div>
                  </div>
                </div>
              )}
            </section>

            {/* Điểm nổi bật & Tiện ích */}
            {ticket.features && ticket.features.length > 0 && (
              <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6" aria-labelledby="ticket-features">
                <div className="flex items-center gap-2">
                  <Sparkles size={18} className="text-[#F25C05]" aria-hidden="true" />
                  <h2 id="ticket-features" className="text-lg font-extrabold text-[#083B63]">
                    Điểm nổi bật &amp; Tiện ích bao gồm
                  </h2>
                </div>
                <ul className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {ticket.features.map((f) => (
                    <li
                      key={f}
                      className="flex items-start gap-2.5 rounded-xl border border-slate-100 bg-[#F6F8FB] px-3.5 py-3 text-sm font-medium text-slate-700"
                    >
                      <CheckCircle2 size={17} className="mt-0.5 shrink-0 text-[#F25C05]" aria-hidden="true" />
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {/* Chính sách sử dụng */}
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
              <div className="flex items-center gap-2">
                <ShieldCheck size={18} className="text-[#083B63]" aria-hidden="true" />
                <h2 className="text-lg font-extrabold text-[#083B63]">Lưu ý &amp; Chính sách đặt vé</h2>
              </div>
              <ul className="mt-3 space-y-2 text-sm text-slate-600">
                <li>• Sau khi đặt, mã đơn và trạng thái xác nhận sẽ được lưu trực tiếp trong mục <b>Đơn đặt chỗ</b> của tài khoản.</li>
                <li>• Hỗ trợ thanh toán trực tuyến qua cổng mô phỏng VNPay / MoMo và xuất hóa đơn PDF.</li>
                <li>• Trẻ em (2–11 tuổi) được áp dụng chính sách giảm 30% giá vé tiêu chuẩn.</li>
              </ul>
            </section>

            <div>
              <Link
                to="/tickets"
                className="inline-flex items-center gap-1.5 text-sm font-bold text-[#083B63] hover:text-[#F25C05]"
              >
                <ArrowLeft size={16} aria-hidden="true" />
                Quay lại danh sách tất cả vé
              </Link>
            </div>
          </div>

          {/* Right sticky booking card */}
          <aside className="lg:sticky lg:top-24" aria-label="Đặt vé">
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-md">
              <div className="bg-gradient-to-r from-[#083B63] to-[#0C4D7D] p-5 text-white">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wide text-slate-200">Giá vé ưu đãi</span>
                  {discountPct > 0 && (
                    <span className="rounded-full bg-[#F25C05] px-2.5 py-0.5 text-xs font-extrabold text-white">
                      Giảm {discountPct}%
                    </span>
                  )}
                </div>
                <div className="mt-2 flex items-baseline gap-2">
                  <span className="text-3xl font-black text-white">{vnd(price)}</span>
                  <span className="text-xs font-medium text-slate-200">/ khách</span>
                </div>
                {originalPrice > price && (
                  <div className="mt-0.5 text-xs text-slate-300 line-through">{vnd(originalPrice)}</div>
                )}
              </div>

              <div className="space-y-4 p-5">
                <dl className="divide-y divide-slate-100 text-sm">
                  <div className="flex items-center justify-between gap-3 py-2.5">
                    <dt className="text-slate-500">Đơn vị cung cấp</dt>
                    <dd className="text-right font-bold text-[#083B63]">{ticket.operator}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-3 py-2.5">
                    <dt className="text-slate-500">{isSightseeing ? 'Khu vực' : 'Tuyến'}</dt>
                    <dd className="text-right font-bold text-slate-800">
                      {sameCity ? ticket.arrivalCity : `${ticket.departureCity} → ${ticket.arrivalCity}`}
                    </dd>
                  </div>
                  {ticket.duration && (
                    <div className="flex items-center justify-between gap-3 py-2.5">
                      <dt className="text-slate-500">Thời lượng</dt>
                      <dd className="text-right font-bold text-slate-800">{ticket.duration}</dd>
                    </div>
                  )}
                </dl>

                <button
                  type="button"
                  onClick={book}
                  className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#F25C05] px-5 text-sm font-extrabold text-white shadow-sm transition hover:bg-[#D94E00] cursor-pointer"
                >
                  Đặt vé ngay
                  <ArrowRight size={18} aria-hidden="true" />
                </button>

                <p className="flex items-start gap-2 rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
                  <Info size={15} className="mt-0.5 shrink-0 text-[#083B63]" aria-hidden="true" />
                  <span>Kiểm tra lại số lượng khách, ngày đi và tổng tiền chi tiết ở bước xác nhận đặt vé.</span>
                </p>
              </div>
            </div>
          </aside>
        </div>
      </div>

      {/* Mobile bottom CTA bar */}
      <div className="fixed inset-x-0 bottom-0 z-30 flex items-center justify-between border-t border-slate-200 bg-white/95 px-4 py-3 shadow-lg backdrop-blur lg:hidden">
        <div>
          <div className="text-xs text-slate-500">Giá vé từ</div>
          <div className="text-lg font-black text-[#F25C05]">
            {vnd(price)} <span className="text-xs font-normal text-slate-500">/ khách</span>
          </div>
        </div>
        <button
          type="button"
          onClick={book}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-[#F25C05] px-5 text-sm font-extrabold text-white shadow-xs"
        >
          Đặt vé ngay
          <ArrowRight size={16} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
