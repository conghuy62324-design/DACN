const fmtVnd = (n: number) => `${Math.round(Number(n || 0)).toLocaleString('vi-VN')} ₫`;
const fmtDate = (iso?: string | null) => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleDateString('vi-VN');
};
const escHtml = (v: unknown) =>
  String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const STATUS_VI: Record<string, string> = {
  PENDING: 'Chờ xác nhận',
  CONFIRMED: 'Đã xác nhận',
  COMPLETED: 'Hoàn thành',
  CANCELLED: 'Đã hủy',
  REJECTED: 'Đã từ chối',
};

const SERVICE_VI: Record<string, string> = {
  hotel: 'Khách sạn',
  tour: 'Tour du lịch',
  ticket: 'Vé tham quan',
  restaurant: 'Nhà hàng',
};

const PAY_VI: Record<string, string> = {
  paid: 'Đã thanh toán',
  PAID: 'Đã thanh toán',
  unpaid: 'Chưa thanh toán',
  UNPAID: 'Chưa thanh toán',
  refunded: 'Đã hoàn tiền',
  REFUNDED: 'Đã hoàn tiền',
};

function csvCell(val: unknown): string {
  const s = String(val ?? '').replace(/\r?\n/g, ' ');
  if (/[",]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

/** Exports bookings to a UTF-8 BOM CSV file that opens cleanly with Vietnamese accents in Microsoft Excel. */
export function exportBookingsToExcelCsv(bookings: any[], filenamePrefix = 'bao-cao-doanh-thu-hugo') {
  const headers = [
    'Mã đặt chỗ',
    'Khách hàng',
    'Điện thoại',
    'Email',
    'Loại dịch vụ',
    'Tên dịch vụ / Khách sạn',
    'Ngày nhận / đi',
    'Ngày trả / về',
    'Số lượng',
    'Tổng tiền (VND)',
    'Trạng thái đơn',
    'Thanh toán',
    'Ngày tạo',
  ];

  const rows = bookings.map((b) => [
    b.bookingCode || b.id,
    b.customerName || '',
    b.customerPhone || '',
    b.customerEmail || '',
    SERVICE_VI[b.serviceType] || b.serviceType || '',
    b.serviceName || b.hotelStay?.hotel?.name || '',
    fmtDate(b.hotelStay?.quote?.checkIn || b.bookingDate),
    fmtDate(b.hotelStay?.quote?.checkOut || b.returnDate),
    b.quantity ?? 1,
    Math.round(Number(b.totalAmount || 0)),
    STATUS_VI[b.bookingStatus] || b.bookingStatus || '',
    PAY_VI[b.paymentStatus] || b.paymentStatus || '',
    fmtDate(b.createdAt),
  ]);

  const totalConfirmed = bookings
    .filter((b) => ['CONFIRMED', 'COMPLETED'].includes(b.bookingStatus))
    .reduce((sum, b) => sum + Number(b.totalAmount || 0), 0);

  const lines = [
    headers.map(csvCell).join(','),
    ...rows.map((r) => r.map(csvCell).join(',')),
    '',
    ['TỔNG CỘNG ĐƠN XÁC NHẬN / HOÀN THÀNH', '', '', '', '', '', '', '', bookings.length, Math.round(totalConfirmed), '', '', '']
      .map(csvCell)
      .join(','),
  ];

  // UTF-8 BOM ensures Microsoft Excel displays Vietnamese characters cleanly
  const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const stamp = new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = `${filenamePrefix}-${stamp}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Opens a crisp, formatted Revenue Report ready to Print / Save as PDF. */
export function printRevenueReportPdf(opts: {
  title: string;
  subtitle?: string;
  bookings: any[];
  summary?: { totalRevenue?: number; confirmedRevenue?: number; pendingRevenue?: number };
}) {
  const totalConfirmed =
    opts.summary?.confirmedRevenue ??
    opts.bookings.filter((b) => ['CONFIRMED', 'COMPLETED'].includes(b.bookingStatus)).reduce((s, b) => s + Number(b.totalAmount || 0), 0);
  const totalPending =
    opts.summary?.pendingRevenue ??
    opts.bookings.filter((b) => b.bookingStatus === 'PENDING').reduce((s, b) => s + Number(b.totalAmount || 0), 0);
  const totalAll = opts.summary?.totalRevenue ?? totalConfirmed + totalPending;

  const rowsHtml = opts.bookings
    .slice(0, 200)
    .map(
      (b, idx) => `
      <tr>
        <td>${idx + 1}</td>
        <td style="font-family:monospace;font-weight:600;">${escHtml(b.bookingCode)}</td>
        <td>${escHtml(b.customerName || '—')}</td>
        <td>${escHtml(SERVICE_VI[b.serviceType] || b.serviceType)}</td>
        <td>${escHtml(b.serviceName || b.hotelStay?.hotel?.name || '—')}</td>
        <td>${escHtml(fmtDate(b.bookingDate))}</td>
        <td style="text-align:right;font-weight:700;">${escHtml(fmtVnd(b.totalAmount))}</td>
        <td>${escHtml(STATUS_VI[b.bookingStatus] || b.bookingStatus)}</td>
        <td>${escHtml(PAY_VI[b.paymentStatus] || b.paymentStatus)}</td>
      </tr>`
    )
    .join('');

  const html = `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <title>${escHtml(opts.title)} - HuGo Travel</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #0f172a; margin: 28px; }
    .head { display:flex; justify-content:space-between; align-items:flex-start; border-bottom:2px solid #0f294a; padding-bottom:14px; margin-bottom:20px; }
    .brand { font-size:22px; font-weight:800; color:#0f294a; }
    .sub { color:#475569; font-size:12px; margin-top:4px; }
    .kpis { display:grid; grid-template-columns:repeat(3,1fr); gap:12px; margin-bottom:20px; }
    .kpi { border:1px solid #cbd5e1; border-radius:10px; padding:12px 14px; background:#f8fafc; }
    .kpi-label { font-size:11px; color:#64748b; text-transform:uppercase; font-weight:700; }
    .kpi-val { font-size:18px; font-weight:800; margin-top:4px; color:#0f294a; }
    table { width:100%; border-collapse:collapse; font-size:11.5px; }
    th, td { border:1px solid #e2e8f0; padding:7px 8px; text-align:left; }
    th { background:#0f294a; color:#ffffff; font-weight:700; }
    tr:nth-child(even) { background:#f8fafc; }
    .foot { margin-top:20px; font-size:11px; color:#64748b; display:flex; justify-content:space-between; }
    @media print { body { margin: 12px; } }
  </style>
</head>
<body>
  <div class="head">
    <div>
      <div class="brand">HuGo Travel · ${escHtml(opts.title)}</div>
      <div class="sub">${escHtml(opts.subtitle || 'Báo cáo tổng hợp doanh thu và đơn đặt dịch vụ')}</div>
    </div>
    <div style="text-align:right;font-size:12px;color:#475569;">
      <div>Ngày xuất: <strong>${new Date().toLocaleString('vi-VN')}</strong></div>
      <div>Tổng số đơn hiển thị: <strong>${opts.bookings.length}</strong></div>
    </div>
  </div>
  <div class="kpis">
    <div class="kpi"><div class="kpi-label">Doanh thu đã xác nhận</div><div class="kpi-val" style="color:#047857;">${escHtml(fmtVnd(totalConfirmed))}</div></div>
    <div class="kpi"><div class="kpi-label">Đang chờ xác nhận</div><div class="kpi-val" style="color:#b45309;">${escHtml(fmtVnd(totalPending))}</div></div>
    <div class="kpi"><div class="kpi-label">Tổng giá trị đơn hàng</div><div class="kpi-val">${escHtml(fmtVnd(totalAll))}</div></div>
  </div>
  <table>
    <thead>
      <tr><th>#</th><th>Mã đơn</th><th>Khách hàng</th><th>Loại</th><th>Dịch vụ</th><th>Ngày</th><th style="text-align:right;">Tổng tiền</th><th>Trạng thái</th><th>Thanh toán</th></tr>
    </thead>
    <tbody>${rowsHtml || '<tr><td colspan="9" style="text-align:center;color:#64748b;">Không có đơn đặt nào.</td></tr>'}</tbody>
  </table>
  <div class="foot">
    <span>Xuất từ hệ thống quản trị HuGo Travel</span>
    <span>Vui lòng chọn "Save as PDF" trong hộp thoại in để lưu tệp PDF</span>
  </div>
  <script>window.onload = function(){ window.print(); };</script>
</body>
</html>`;

  const w = window.open('', '_blank', 'width=1024,height=760');
  if (!w) return;
  w.document.open();
  w.document.write(html);
  w.document.close();
}

/** Opens a formatted Vietnamese Invoice / Booking Voucher ready to Print / Save as PDF. */
export function printBookingInvoicePdf(b: any) {
  const html = `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <title>Hóa đơn ${escHtml(b.bookingCode)} - HuGo Travel</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #0f172a; margin: 32px auto; max-width: 720px; }
    .card { border: 1.5px solid #cbd5e1; border-radius: 14px; overflow: hidden; }
    .banner { background: #0f294a; color: #fff; padding: 22px 26px; display:flex; justify-content:space-between; align-items:center; }
    .body { padding: 24px 26px; }
    .grid { display:grid; grid-template-columns:1fr 1fr; gap:16px; margin-bottom:20px; font-size:13px; }
    .box { background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px; padding:12px 14px; }
    .lbl { font-size:11px; color:#64748b; text-transform:uppercase; font-weight:700; margin-bottom:4px; }
    table { width:100%; border-collapse:collapse; margin:16px 0; font-size:13px; }
    th, td { border-bottom:1px solid #e2e8f0; padding:10px 8px; text-align:left; }
    th { background:#f1f5f9; font-weight:700; }
    .total { text-align:right; font-size:20px; font-weight:800; color:#ea580c; margin-top:12px; }
    .badge { display:inline-block; padding:4px 10px; border-radius:999px; font-size:12px; font-weight:700; background:#ecfdf5; color:#047857; border:1px solid #a7f3d0; }
  </style>
</head>
<body>
  <div class="card">
    <div class="banner">
      <div>
        <div style="font-size:22px;font-weight:800;">HuGo Travel</div>
        <div style="font-size:12px;color:#bae6fd;">HÓA ĐƠN ĐIỆN TỬ &amp; XÁC NHẬN ĐẶT CHỖ</div>
      </div>
      <div style="text-align:right;">
        <div style="font-size:12px;color:#cbd5e1;">Mã đặt chỗ</div>
        <div style="font-family:monospace;font-size:15px;font-weight:800;">${escHtml(b.bookingCode)}</div>
      </div>
    </div>
    <div class="body">
      <div class="grid">
        <div class="box">
          <div class="lbl">Thông tin khách hàng</div>
          <div><strong>${escHtml(b.customerName || 'Quý khách')}</strong></div>
          <div>Email: ${escHtml(b.customerEmail || '—')}</div>
          <div>SĐT: ${escHtml(b.customerPhone || '—')}</div>
        </div>
        <div class="box">
          <div class="lbl">Trạng thái hóa đơn</div>
          <div style="margin-bottom:6px;"><span class="badge">${escHtml(PAY_VI[b.paymentStatus] || b.paymentStatus || 'Chưa thanh toán')}</span></div>
          <div>Trạng thái đơn: <strong>${escHtml(STATUS_VI[b.bookingStatus] || b.bookingStatus)}</strong></div>
          <div>Ngày tạo: ${escHtml(fmtDate(b.createdAt))}</div>
        </div>
      </div>
      <table>
        <thead>
          <tr><th>Dịch vụ</th><th>Loại</th><th>Thời gian</th><th>Số lượng</th><th style="text-align:right;">Thành tiền</th></tr>
        </thead>
        <tbody>
          <tr>
            <td><strong>${escHtml(b.serviceName || b.hotelStay?.hotel?.name || 'Dịch vụ HuGo Travel')}</strong>${b.hotelStay?.room?.name ? `<div style="font-size:12px;color:#64748b;">Hạng phòng: ${escHtml(b.hotelStay.room.name)}</div>` : ''}</td>
            <td>${escHtml(SERVICE_VI[b.serviceType] || b.serviceType)}</td>
            <td>${escHtml(fmtDate(b.hotelStay?.quote?.checkIn || b.bookingDate))}${b.hotelStay?.quote?.checkOut || b.returnDate ? ` → ${escHtml(fmtDate(b.hotelStay?.quote?.checkOut || b.returnDate))}` : ''}</td>
            <td>${escHtml(b.quantity || 1)}</td>
            <td style="text-align:right;font-weight:700;">${escHtml(fmtVnd(b.totalAmount))}</td>
          </tr>
        </tbody>
      </table>
      <div class="total">Tổng thanh toán: ${escHtml(fmtVnd(b.totalAmount))}</div>
      <p style="margin-top:24px;font-size:12px;color:#64748b;border-top:1px dashed #cbd5e1;padding-top:12px;">
        Hóa đơn điện tử xuất từ hệ thống HuGo Travel · Hotline hỗ trợ 24/7: 1900 1234 · Cảm ơn quý khách đã đồng hành!
      </p>
    </div>
  </div>
  <script>window.onload = function(){ window.print(); };</script>
</body>
</html>`;

  const w = window.open('', '_blank', 'width=820,height=720');
  if (!w) return;
  w.document.open();
  w.document.write(html);
  w.document.close();
}
