// Xuất báo cáo doanh thu (CSV/in PDF) và hoá đơn đặt chỗ (in PDF) — chạy hoàn toàn ở trình duyệt.
// Mọi chuỗi chèn vào HTML đều qua esc() để tránh XSS; CSV có BOM + chặn CSV injection.
import type { Booking } from '../types';

type AnyBooking = Booking & Record<string, any>;

// ---------- Định dạng ----------
const vnd = (n: unknown): string => {
  const v = Number(n);
  return Number.isFinite(v) ? `${Math.round(v).toLocaleString('vi-VN')} ₫` : '—';
};

/** Ngày "YYYY-MM-DD" đọc thẳng (không lệch múi giờ); chuỗi khác đưa qua Date. */
const dateVi = (value?: string | null): string => {
  if (!value) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value));
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? String(value) : d.toLocaleDateString('vi-VN', DMY);
};
const DMY: Intl.DateTimeFormatOptions = { day: '2-digit', month: '2-digit', year: 'numeric' };

const dateTimeVi = (d: Date) => `${d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })} ${d.toLocaleDateString('vi-VN', DMY)}`;

const esc = (v: unknown): string =>
  String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

// ---------- Nhãn ----------
export const STATUS_VI: Record<string, string> = {
  PENDING: 'Chờ xác nhận',
  CONFIRMED: 'Đã xác nhận',
  COMPLETED: 'Hoàn thành',
  CANCELLED: 'Đã huỷ',
  REJECTED: 'Bị từ chối',
};
const STATUS_ORDER = ['PENDING', 'CONFIRMED', 'COMPLETED', 'CANCELLED', 'REJECTED'];

const SERVICE_VI: Record<string, string> = { hotel: 'Lưu trú', tour: 'Tour', restaurant: 'Nhà hàng', ticket: 'Vé' };
const SERVICE_ORDER = ['hotel', 'tour', 'ticket', 'restaurant'];

const PAY_VI: Record<string, string> = { paid: 'Đã thanh toán', refunded: 'Đã hoàn tiền', unpaid: 'Chưa thanh toán' };
/** Trạng thái lạ/thiếu coi như chưa thanh toán — không tự khẳng định đã thu tiền. */
const payLabel = (s?: string) => PAY_VI[String(s || '').toLowerCase()] || 'Chưa thanh toán';
const isPaid = (s?: string) => String(s || '').toLowerCase() === 'paid';

/** Đơn tính vào doanh thu ghi nhận. */
const REVENUE_STATUSES = ['CONFIRMED', 'COMPLETED'];

const serviceKey = (b: AnyBooking) => (b.hotelStay ? 'hotel' : b.serviceType);
const serviceLabel = (b: AnyBooking) => SERVICE_VI[serviceKey(b)] || b.serviceType || 'Dịch vụ';
const serviceName = (b: AnyBooking) => b.serviceName || b.hotelStay?.hotel?.name || '';
const useFrom = (b: AnyBooking) => b.hotelStay?.quote?.checkIn || b.bookingDate;
const useTo = (b: AnyBooking) => b.hotelStay?.quote?.checkOut || b.returnDate;
const useRange = (b: AnyBooking) => {
  const from = dateVi(useFrom(b));
  const to = dateVi(useTo(b));
  return to ? `${from} → ${to}` : from;
};
const amount = (b: AnyBooking) => {
  const v = Number(b.totalAmount);
  return Number.isFinite(v) ? v : 0;
};

// ---------- Logo (đồng bộ HuGoMark trong components/brand/HuGoBrand.tsx) ----------
const LOGO_SVG = `<svg width="44" height="44" viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="20" fill="#00A6A6"/><circle cx="27.5" cy="11.5" r="5" fill="#FFB627"/><path d="M19 8.5v19.5H8.5z" fill="#FFFFFF"/><path d="M21 13v15h9.5z" fill="#FFE1E8"/><path d="M7.5 30h25l-3.2 4.2H10.7z" fill="#EF476F"/></svg>`;

// ---------- CSV ----------
/** Một ô CSV: chặn công thức (= + - @, tab, CR) rồi bọc ngoặc kép nếu có dấu phẩy/ngoặc kép/xuống dòng. */
function csvCell(value: unknown): string {
  if (typeof value === 'number') return Number.isFinite(value) ? String(Math.round(value)) : '';
  let s = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function buildBookingsCsv(bookings: AnyBooking[]): string {
  const header = ['Mã đơn', 'Loại dịch vụ', 'Tên dịch vụ', 'Khách', 'Ngày đặt', 'Ngày sử dụng', 'Số lượng', 'Tổng tiền (VND)', 'Trạng thái', 'Trạng thái thanh toán'];
  const rows = bookings.map((b) => [
    b.bookingCode || b.id,
    serviceLabel(b),
    serviceName(b),
    b.customerName || '',
    dateVi(b.createdAt),
    useRange(b),
    Number(b.quantity) || 0,
    amount(b),
    STATUS_VI[b.bookingStatus] || b.bookingStatus || '',
    payLabel(b.paymentStatus),
  ]);
  // BOM để Excel nhận đúng UTF-8 tiếng Việt
  return '﻿' + [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

/** Tải CSV về máy. Tên file chỉ giữ ký tự an toàn, tự thêm .csv. */
export function exportBookingsCsv(bookings: AnyBooking[], fileName: string): void {
  const base =
    (fileName || '')
      .replace(/\.csv$/i, '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '') // bỏ dấu tiếng Việt
      .replace(/đ/g, 'd')
      .replace(/Đ/g, 'D')
      .replace(/[^\w.-]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'hugo-don-dat';
  const blob = new Blob([buildBookingsCsv(bookings)], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${base}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ---------- Khung trang in ----------
const PRINT_CSS = `
@page { size: A4; margin: 14mm 12mm; }
* { box-sizing: border-box; }
html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
body { margin: 0; background: #F1F5F9; color: #1E293B; font: 13px/1.5 'Be Vietnam Pro', system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif; }
.sheet { width: 210mm; min-height: 297mm; margin: 16px auto; padding: 14mm 12mm; background: #fff; box-shadow: 0 2px 14px rgba(15,23,42,.12); }
.head { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; padding-bottom: 12px; border-bottom: 3px solid #008090; }
.brand { display: flex; align-items: center; gap: 10px; }
.brand b { display: block; font-size: 20px; font-weight: 800; color: #008090; letter-spacing: -.01em; }
.brand small { display: block; color: #64748B; font-size: 11px; }
.doc { text-align: right; }
.doc h1 { margin: 0; font-size: 18px; font-weight: 800; color: #1E293B; }
.doc p { margin: 2px 0 0; color: #475569; font-size: 12px; }
.code { font-variant-numeric: tabular-nums; font-weight: 700; color: #1E293B; white-space: nowrap; }
.nw { white-space: nowrap; }
h2 { margin: 18px 0 8px; font-size: 13px; font-weight: 700; color: #008090; text-transform: uppercase; letter-spacing: .04em; }
table { width: 100%; border-collapse: collapse; font-size: 12px; }
th { background: #E6F4F5; color: #0F4F57; font-weight: 700; text-align: left; padding: 6px 8px; border-bottom: 1px solid #B9DFE2; }
td { padding: 6px 8px; border-bottom: 1px solid #E2E8F0; vertical-align: top; }
tr { break-inside: avoid; }
thead { display: table-header-group; }
.r { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
.muted { color: #64748B; }
tfoot td { font-weight: 800; border-top: 2px solid #008090; border-bottom: 0; }
.kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin-top: 14px; }
.kpi { border: 1px solid #D5E6E8; border-radius: 10px; padding: 10px 12px; }
.kpi span { display: block; font-size: 11px; color: #64748B; font-weight: 600; }
.kpi b { display: block; margin-top: 2px; font-size: 16px; font-weight: 800; font-variant-numeric: tabular-nums; }
.kpi--main { background: #008090; border-color: #008090; color: #fff; }
.kpi--main span { color: #D9F2F3; }
.cols { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
.box { border: 1px solid #E2E8F0; border-radius: 10px; padding: 10px 12px; }
.box h2 { margin-top: 0; }
.box dl { margin: 0; display: grid; grid-template-columns: 110px 1fr; gap: 3px 8px; }
.box dt { color: #64748B; }
.box dd { margin: 0; overflow-wrap: anywhere; }
.badge { display: inline-block; padding: 3px 10px; border-radius: 999px; font-size: 12px; font-weight: 700; border: 1.5px solid currentColor; }
.badge--unpaid { color: #EF476F; background: #FDECF0; }
.badge--paid { color: #008090; background: #E6F4F5; }
.badge--refunded { color: #475569; background: #F1F5F9; }
.total { display: flex; justify-content: flex-end; margin-top: 10px; }
.total div { min-width: 260px; padding: 10px 14px; border-radius: 10px; background: #E6F4F5; text-align: right; }
.total span { display: block; font-size: 12px; color: #0F4F57; font-weight: 600; }
.total b { display: block; font-size: 22px; font-weight: 800; color: #008090; font-variant-numeric: tabular-nums; }
.unpaid-note { margin-top: 10px; padding: 8px 12px; border-left: 4px solid #EF476F; background: #FDECF0; color: #9F1239; font-weight: 600; }
.note { margin-top: 12px; color: #64748B; font-size: 11px; }
.foot { margin-top: 24px; padding-top: 8px; border-top: 1px solid #E2E8F0; display: flex; justify-content: space-between; gap: 12px; color: #64748B; font-size: 11px; }
.foot strong { color: #EF476F; }
@media print {
  body { background: #fff; }
  .sheet { width: auto; min-height: 0; margin: 0; padding: 0; box-shadow: none; }
  .kpis, .cols, .total, .box { break-inside: avoid; }
}`;

function pageHtml(title: string, body: string): string {
  return `<!DOCTYPE html><html lang="vi"><head><meta charset="utf-8"><title>${esc(title)}</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:wght@400;600;700;800&display=swap" rel="stylesheet">
<style>${PRINT_CSS}</style></head><body><main class="sheet">${body}</main></body></html>`;
}

const brandHtml = (sub: string) => `<div class="brand">${LOGO_SVG}<div><b>HuGo Travel</b><small>${esc(sub)}</small></div></div>`;

/** Mở cửa sổ mới, ghi HTML rồi gọi in sau khi font tải xong. Popup bị chặn → false. */
function openPrintWindow(html: string): boolean {
  let w: Window | null = null;
  try {
    w = window.open('', '_blank', 'width=960,height=1000');
  } catch {
    w = null;
  }
  if (!w) return false;
  w.document.open();
  w.document.write(html);
  w.document.close();
  const fire = () => {
    try {
      w!.focus();
      w!.print();
    } catch {
      /* người dùng đã đóng cửa sổ */
    }
  };
  const fonts = (w.document as Document & { fonts?: FontFaceSet }).fonts;
  const timer = new Promise((r) => setTimeout(r, 1500)); // không chờ font quá 1,5 giây
  Promise.race([fonts ? fonts.ready : Promise.resolve(), timer]).then(() => setTimeout(fire, 100));
  return true;
}

// ---------- Báo cáo doanh thu ----------
export interface RevenueReportOptions {
  title: string;
  bookings: AnyBooking[];
  /** Kỳ báo cáo (YYYY-MM-DD) — bỏ trống nếu không lọc ngày. */
  from?: string | null;
  to?: string | null;
  /** Dòng phụ, vd. tên cơ sở hoặc bộ lọc đang dùng. */
  subtitle?: string;
}

export function buildRevenueReportHtml({ title, bookings, from, to, subtitle }: RevenueReportOptions, now = new Date()): string {
  const revenueRows = bookings.filter((b) => REVENUE_STATUSES.includes(b.bookingStatus));
  const revenue = revenueRows.reduce((s, b) => s + amount(b), 0);
  const pending = bookings.filter((b) => b.bookingStatus === 'PENDING').reduce((s, b) => s + amount(b), 0);
  const paid = bookings.filter((b) => isPaid(b.paymentStatus) && REVENUE_STATUSES.includes(b.bookingStatus)).reduce((s, b) => s + amount(b), 0);

  const period =
    from || to
      ? `Kỳ báo cáo: ${from ? `từ ${dateVi(from)}` : ''}${from && to ? ' ' : ''}${to ? `đến ${dateVi(to)}` : ''}`
      : 'Kỳ báo cáo: toàn bộ đơn trong danh sách đang lọc';

  // Số đơn theo trạng thái
  const statuses = [...STATUS_ORDER, ...Array.from(new Set(bookings.map((b) => b.bookingStatus))).filter((s) => !STATUS_ORDER.includes(s))];
  const statusRows = statuses
    .map((s) => {
      const list = bookings.filter((b) => b.bookingStatus === s);
      return list.length
        ? `<tr><td>${esc(STATUS_VI[s] || s)}</td><td class="r">${list.length.toLocaleString('vi-VN')}</td><td class="r">${vnd(list.reduce((t, b) => t + amount(b), 0))}</td></tr>`
        : '';
    })
    .join('');

  // Doanh thu theo loại dịch vụ (chỉ đơn ghi nhận)
  const types = [...SERVICE_ORDER, ...Array.from(new Set(revenueRows.map(serviceKey))).filter((k) => !SERVICE_ORDER.includes(k))];
  const typeRows = types
    .map((k) => {
      const list = revenueRows.filter((b) => serviceKey(b) === k);
      if (!list.length) return '';
      const sum = list.reduce((t, b) => t + amount(b), 0);
      const pct = revenue > 0 ? ((sum / revenue) * 100).toLocaleString('vi-VN', { maximumFractionDigits: 1 }) + '%' : '—';
      return `<tr><td>${esc(SERVICE_VI[k] || k)}</td><td class="r">${list.length.toLocaleString('vi-VN')}</td><td class="r">${vnd(sum)}</td><td class="r">${pct}</td></tr>`;
    })
    .join('');

  const orderRows = bookings
    .map(
      (b, i) => `<tr>
<td class="r muted">${i + 1}</td>
<td class="code">${esc(b.bookingCode || b.id)}</td>
<td>${esc(serviceName(b) || '—')}<div class="muted">${esc(serviceLabel(b))}</div></td>
<td>${esc(b.customerName || '—')}</td>
<td class="nw">${esc(useRange(b) || '—')}</td>
<td class="r">${vnd(b.totalAmount)}</td>
<td class="nw">${esc(STATUS_VI[b.bookingStatus] || b.bookingStatus || '')}<div class="muted">${esc(payLabel(b.paymentStatus))}</div></td>
</tr>`,
    )
    .join('');

  const body = `
<header class="head">${brandHtml('Báo cáo nội bộ')}<div class="doc"><h1>${esc(title)}</h1>
${subtitle ? `<p>${esc(subtitle)}</p>` : ''}<p>${esc(period)}</p><p>Xuất lúc ${esc(dateTimeVi(now))}</p></div></header>
<section class="kpis">
<div class="kpi kpi--main"><span>Doanh thu ghi nhận</span><b>${vnd(revenue)}</b></div>
<div class="kpi"><span>Giá trị chờ xác nhận</span><b>${vnd(pending)}</b></div>
<div class="kpi"><span>Đã thanh toán</span><b>${vnd(paid)}</b></div>
<div class="kpi"><span>Tổng số đơn</span><b>${bookings.length.toLocaleString('vi-VN')}</b></div>
</section>
<div class="cols">
<section><h2>Số đơn theo trạng thái</h2><table><thead><tr><th>Trạng thái</th><th class="r">Số đơn</th><th class="r">Giá trị</th></tr></thead>
<tbody>${statusRows || '<tr><td colspan="3" class="muted">Không có đơn.</td></tr>'}</tbody></table></section>
<section><h2>Doanh thu theo loại dịch vụ</h2><table><thead><tr><th>Loại</th><th class="r">Số đơn</th><th class="r">Doanh thu</th><th class="r">Tỷ trọng</th></tr></thead>
<tbody>${typeRows || '<tr><td colspan="4" class="muted">Chưa có đơn được ghi nhận doanh thu.</td></tr>'}</tbody>
<tfoot><tr><td>Tổng</td><td class="r">${revenueRows.length.toLocaleString('vi-VN')}</td><td class="r">${vnd(revenue)}</td><td class="r">${revenue > 0 ? '100%' : '—'}</td></tr></tfoot></table></section>
</div>
<section><h2>Danh sách đơn (${bookings.length.toLocaleString('vi-VN')})</h2>
<table><thead><tr><th class="r">#</th><th>Mã đơn</th><th>Dịch vụ</th><th>Khách</th><th>Ngày sử dụng</th><th class="r">Tổng tiền</th><th>Trạng thái</th></tr></thead>
<tbody>${orderRows || '<tr><td colspan="7" class="muted">Không có đơn trong danh sách đang lọc.</td></tr>'}</tbody></table></section>
<p class="note">Doanh thu ghi nhận = tổng tiền các đơn “Đã xác nhận” và “Hoàn thành”; không gồm đơn chờ xác nhận, đã huỷ hoặc bị từ chối. Tổng tiền là giá chốt lúc đặt do máy chủ tính.</p>
<footer class="foot"><span>HuGo Travel · báo cáo tự động từ hệ thống</span><span>Số liệu theo danh sách đang hiển thị lúc xuất</span></footer>`;
  return pageHtml(`${title} – HuGo Travel`, body);
}

export function printRevenueReport(options: RevenueReportOptions): boolean {
  return openPrintWindow(buildRevenueReportHtml(options));
}

// ---------- Hoá đơn một đơn ----------
export interface InvoiceOptions {
  /** Ẩn email khách (vd. phía đối tác không được xem email). */
  hideEmail?: boolean;
}

/** Các dòng chi tiết giá. Lưu trú dùng bảng giá server đã tính; dịch vụ khác dùng đơn giá × số lượng. */
function invoiceLines(b: AnyBooking): string {
  const q = b.hotelStay?.quote;
  const line = (desc: string, unit: string, qty: string, total: string, cls = '') =>
    `<tr${cls ? ` class="${cls}"` : ''}><td>${desc}</td><td class="r">${unit}</td><td class="r">${qty}</td><td class="r">${total}</td></tr>`;
  if (q && q.baseVnd !== undefined) {
    const rows = [
      line(
        `Tiền phòng${b.hotelStay?.room?.name ? ` – ${esc(b.hotelStay.room.name)}` : ''}`,
        '',
        esc(`${q.nights} đêm × ${q.roomCount} phòng`),
        vnd(q.baseVnd),
      ),
    ];
    const extra = Number(q.extraAdultsVnd ?? q.extraGuestsVnd ?? 0);
    if (extra) rows.push(line('Phụ thu người lớn', '', '', vnd(extra)));
    if (Number(q.childrenVnd)) rows.push(line('Phụ thu trẻ em', '', '', vnd(q.childrenVnd)));
    if (Number(q.discountVnd)) rows.push(line('Ưu đãi', '', '', '−' + vnd(q.discountVnd)));
    if (q.taxVnd !== undefined) rows.push(line('Thuế', '', '', vnd(q.taxVnd)));
    if (q.feesVnd !== undefined) rows.push(line('Phí bắt buộc', '', '', vnd(q.feesVnd)));
    return rows.join('');
  }
  const qty = Number(b.quantity) || 1;
  const unit = Number(b.unitPrice);
  const rows = [
    line(
      `${esc(serviceName(b) || 'Dịch vụ')}<div class="muted">${esc(serviceLabel(b))}</div>`,
      Number.isFinite(unit) ? vnd(unit) : '—',
      qty.toLocaleString('vi-VN'),
      Number.isFinite(unit) ? vnd(unit * qty) : '—',
    ),
  ];
  if (Number(b.discountAmount)) rows.push(line('Giảm giá', '', '', '−' + vnd(b.discountAmount)));
  return rows.join('');
}

export function buildInvoiceHtml(booking: AnyBooking, opts: InvoiceOptions = {}, now = new Date()): string {
  const b = booking;
  const hotel = b.hotelStay?.hotel;
  const pay = String(b.paymentStatus || '').toLowerCase();
  const payCls = pay === 'paid' ? 'paid' : pay === 'refunded' ? 'refunded' : 'unpaid';
  const adults = b.hotelStay?.quote?.adults ?? b.adultsCount;
  const children = b.hotelStay?.quote?.children ?? b.childrenCount;
  const guests = adults !== undefined && adults !== null ? `${adults} người lớn · ${children ?? 0} trẻ em` : '';
  const dl = (rows: [string, unknown][]) =>
    `<dl>${rows.filter(([, v]) => v !== undefined && v !== null && v !== '').map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>`;

  const body = `
<header class="head">${brandHtml('Nền tảng đặt dịch vụ du lịch')}<div class="doc"><h1>HOÁ ĐƠN ĐẶT CHỖ</h1>
<p>Mã đơn: <span class="code">${esc(b.bookingCode || b.id)}</span></p>
<p>Ngày đặt: ${esc(dateVi(b.createdAt) || '—')}</p><p>Ngày xuất: ${esc(dateTimeVi(now))}</p>
<p style="margin-top:6px"><span class="badge badge--${payCls}">${esc(payLabel(b.paymentStatus))}</span></p></div></header>
<div class="cols" style="margin-top:16px">
<section class="box"><h2>Khách hàng</h2>${dl([
    ['Họ tên', b.customerName],
    ['Điện thoại', b.customerPhone],
    ['Email', opts.hideEmail ? '' : b.customerEmail],
  ])}</section>
<section class="box"><h2>Dịch vụ</h2>${dl([
    ['Loại', serviceLabel(b)],
    ['Tên', serviceName(b)],
    ['Địa chỉ', hotel?.address?.fullAddress],
    ['Hạng phòng', b.hotelStay?.room?.name],
    ['Gói giá', b.hotelStay?.rate?.name],
    [b.hotelStay ? 'Nhận → trả phòng' : 'Ngày sử dụng', useRange(b)],
    ['Số khách', guests],
    ['Trạng thái đơn', STATUS_VI[b.bookingStatus] || b.bookingStatus],
  ])}</section>
</div>
<section><h2>Chi tiết thanh toán</h2>
<table><thead><tr><th>Mô tả</th><th class="r">Đơn giá</th><th class="r">Số lượng</th><th class="r">Thành tiền</th></tr></thead>
<tbody>${invoiceLines(b)}</tbody></table>
<div class="total"><div><span>Tổng cộng (VND)</span><b>${vnd(b.totalAmount)}</b><span>Thanh toán: ${esc(payLabel(b.paymentStatus))}</span></div></div>
${payCls === 'unpaid' ? '<p class="unpaid-note">Chưa thanh toán — đơn này chưa ghi nhận khoản thu nào.</p>' : ''}
${b.notes ? `<p class="note">Ghi chú của khách: ${esc(b.notes)}</p>` : ''}
<p class="note">Tổng tiền là giá chốt tại thời điểm đặt do hệ thống tính, không thay bằng giá hiện tại.</p>
</section>
<footer class="foot"><span><strong>Chứng từ tham khảo, không phải hoá đơn GTGT.</strong></span><span>HuGo Travel · xuất lúc ${esc(dateTimeVi(now))}</span></footer>`;
  return pageHtml(`Hoá đơn ${b.bookingCode || ''} – HuGo Travel`, body);
}

export function printBookingInvoice(booking: AnyBooking, opts: InvoiceOptions = {}): boolean {
  return openPrintWindow(buildInvoiceHtml(booking, opts));
}

/** Câu báo chung khi trình duyệt chặn cửa sổ in. */
export const POPUP_BLOCKED_MESSAGE = 'Trình duyệt đã chặn cửa sổ in. Hãy cho phép cửa sổ bật lên (pop-up) cho trang này rồi thử lại.';
