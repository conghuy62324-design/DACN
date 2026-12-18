import { GeneratedItinerary, TourPackage, TripSession } from '../types';

export interface ExportScheduleRow {
  timeRange: string;
  title: string;
  detail?: string;
}

export interface ExportScheduleDay {
  dayNumber: number;
  heading: string;
  dateLabel?: string;
  rows: ExportScheduleRow[];
}

export interface ExportItineraryDocument {
  title: string;
  author: string;
  durationLabel: string;
  transportLabel: string;
  guestsLabel?: string;
  budgetLabel?: string;
  filenameBase: string;
  days: ExportScheduleDay[];
}

const WEEKDAYS_VI = ['Chủ nhật', 'Thứ hai', 'Thứ ba', 'Thứ tư', 'Thứ năm', 'Thứ sáu', 'Thứ bảy'];

function escapeHtml(s: string): string {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatDateVi(iso?: string): string {
  if (!iso) return '';
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return iso;
  return `${m[3]}/${m[2]}/${m[1]}`;
}

function formatWeekdayDateVi(iso?: string): string {
  if (!iso) return '';
  const d = new Date(`${iso}T00:00:00+07:00`);
  if (Number.isNaN(d.getTime())) return iso;
  const wd = WEEKDAYS_VI[d.getDay()];
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  return `${wd}, ${dd}-${mm}-${yyyy}`;
}

function formatClock(totalMinutes?: number): string {
  if (typeof totalMinutes !== 'number' || !Number.isFinite(totalMinutes)) return '';
  const mins = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function slugifyFile(name: string): string {
  return (name || 'lich-trinh-hugo')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60);
}

const TRANSPORT_LABELS: Record<string, string> = {
  car: 'Ô tô',
  motorbike: 'Xe máy',
  flight: 'Ô tô - Máy bay',
  train: 'Tàu hỏa - Ô tô',
  bus: 'Xe khách / Limousine',
  mixed: 'Ô tô - Máy bay',
};

const SLOT_DEFAULT_TIMES: Record<string, string> = {
  morning: '08:30 - 11:00',
  lunch: '12:00 - 13:30',
  afternoon: '14:00 - 16:30',
  evening: '17:00 - 18:15',
  dinner: '18:30 - 20:00',
  night: '20:15 - 21:30',
};

function enrichPlannerDayRows(
  dayNumber: number,
  totalDays: number,
  departureCity: string,
  destinationCity: string,
  activities: any[],
  transportLabel: string
): ExportScheduleRow[] {
  const rows: ExportScheduleRow[] = [];

  // Outbound leg on Day 1 if departing from another city
  const sameCity =
    departureCity.trim().toLowerCase() === destinationCity.trim().toLowerCase();
  if (dayNumber === 1 && departureCity && !sameCity) {
    const hasTransit = activities.some((a) => a.category === 'transit' || /di chuyển/i.test(a.title || ''));
    if (!hasTransit) {
      rows.push({
        timeRange: '06:00 - 08:30',
        title: `Di chuyển ${departureCity} → ${destinationCity} (${transportLabel})`,
        detail: 'Khởi hành, làm thủ tục nhận phòng/gửi hành lý và bắt đầu hành trình.',
      });
    }
  } else if (dayNumber > 1) {
    const hasBreakfast = activities.some((a) => /ăn sáng|bữa sáng/i.test(a.title || ''));
    if (!hasBreakfast) {
      rows.push({
        timeRange: '07:00 - 07:45',
        title: 'Ăn sáng',
        detail: 'Dùng bữa sáng tại khách sạn hoặc thưởng thức đặc sản địa phương.',
      });
    }
  }

  activities.forEach((act, idx) => {
    const startStr =
      typeof act.expectedStart === 'string' && act.expectedStart
        ? act.expectedStart
        : typeof act.startMinute === 'number'
        ? formatClock(act.startMinute)
        : typeof act.startTime === 'string' && act.startTime
        ? act.startTime
        : '';
    const endStr =
      typeof act.expectedEnd === 'string' && act.expectedEnd
        ? act.expectedEnd
        : typeof act.endMinute === 'number'
        ? formatClock(act.endMinute)
        : typeof act.endTime === 'string' && act.endTime
        ? act.endTime
        : '';

    const timeRange =
      startStr && endStr
        ? `${startStr} - ${endStr}`
        : SLOT_DEFAULT_TIMES[act.timeSlot] || `${String(8 + idx * 2).padStart(2, '0')}:00 - ${String(10 + idx * 2).padStart(2, '0')}:00`;

    rows.push({
      timeRange,
      title: act.title || 'Hoạt động tham quan',
      detail: act.description,
    });
  });

  // Evening walk if not already present on non-final days
  if (dayNumber < totalDays) {
    const hasWalk = activities.some((a) => /dạo |ngắm hoàng hôn|chợ đêm|phố đi bộ/i.test(a.title || ''));
    if (!hasWalk) {
      rows.push({
        timeRange: '19:45 - 21:30',
        title: `Dạo phố đêm & thư giãn tại ${destinationCity}`,
        detail: 'Tản bộ tận hưởng không khí địa phương, thưởng thức cà phê hoặc ẩm thực đêm.',
      });
    }
  }

  // Return leg on final day
  if (dayNumber === totalDays && departureCity && !sameCity) {
    const hasReturn = activities.some((a) => /về|trở về|sân bay/i.test(a.title || ''));
    if (!hasReturn) {
      rows.push({
        timeRange: '17:00 - 19:30',
        title: `Di chuyển ${destinationCity} → ${departureCity} (${transportLabel})`,
        detail: 'Mua sắm đặc sản địa phương, trả phòng và di chuyển trở về kết thúc chuyến đi.',
      });
    }
  }

  return rows;
}

export function fromGeneratedItinerary(
  itinerary: GeneratedItinerary,
  authorName?: string
): ExportItineraryDocument {
  const nights = itinerary.nightsCount ?? Math.max(0, itinerary.daysCount - 1);
  const transportLabel = (itinerary.transportation && TRANSPORT_LABELS[itinerary.transportation]) || itinerary.transportation || 'Ô tô';
  const startVi = formatDateVi(itinerary.startDate);
  const endVi = formatDateVi(itinerary.endDate);
  const dateSpan = startVi && endVi ? ` (${startVi} - ${endVi})` : '';

  return {
    title: `Việt Nam – ${itinerary.destinationCity} ${itinerary.daysCount} ngày ${nights} đêm`,
    author: authorName || 'HuGo Travel Planner',
    durationLabel: `${itinerary.daysCount} ngày ${nights} đêm${dateSpan}`,
    transportLabel,
    guestsLabel: `${itinerary.adults} người lớn${itinerary.children ? `, ${itinerary.children} trẻ em` : ''}`,
    budgetLabel: `${new Intl.NumberFormat('vi-VN').format(itinerary.totalEstimatedCostVND || 0)} ₫ (ước tính)`,
    filenameBase: slugifyFile(`lich-trinh-${itinerary.destinationCity}-${itinerary.daysCount}N${nights}D`),
    days: itinerary.days.map((d) => ({
      dayNumber: d.dayNumber,
      heading: `Ngày ${d.dayNumber}: ${itinerary.destinationCity}`,
      dateLabel: formatWeekdayDateVi(d.date),
      rows: enrichPlannerDayRows(
        d.dayNumber,
        itinerary.days.length,
        itinerary.departureCity,
        itinerary.destinationCity,
        d.activities || [],
        transportLabel
      ),
    })),
  };
}

export function fromTourPackage(tour: TourPackage, authorName?: string): ExportItineraryDocument {
  return {
    title: tour.title,
    author: authorName || 'HuGo Travel',
    durationLabel: `${tour.durationDays} ngày ${tour.durationNights} đêm`,
    transportLabel: `Khởi hành từ ${tour.departureCity} → ${tour.destinationCity}`,
    budgetLabel: `${new Intl.NumberFormat('vi-VN').format(tour.priceVND)} ₫ / khách`,
    filenameBase: slugifyFile(`lich-trinh-${tour.destinationCity}-${tour.durationDays}N${tour.durationNights}D`),
    days: (tour.itineraryDays || []).map((d: any) => {
      const schedule = Array.isArray(d.schedule) && d.schedule.length > 0 ? d.schedule : null;
      const rows: ExportScheduleRow[] = schedule
        ? schedule.map((s: any) => ({
            timeRange: s.endTime ? `${s.time} - ${s.endTime}` : s.time,
            title: s.title,
            detail: s.detail,
          }))
        : (d.places || []).map((place: string, i: number) => ({
            timeRange: `${String(8 + i * 2).padStart(2, '0')}:00 - ${String(10 + i * 2).padStart(2, '0')}:00`,
            title: place,
            detail: d.description,
          }));
      return {
        dayNumber: d.day,
        heading: `Ngày ${d.day}: ${d.title}`,
        rows,
      };
    }),
  };
}

export function fromTripSession(trip: TripSession, authorName?: string): ExportItineraryDocument {
  const days = trip.days || [];
  const nights = Math.max(0, days.length - 1);
  const transportLabel = (trip.transportation && TRANSPORT_LABELS[trip.transportation]) || trip.transportation || 'Ô tô';
  const startVi = formatDateVi(trip.startDate);
  const endVi = formatDateVi(trip.endDate);
  const dateSpan = startVi && endVi ? ` (${startVi} - ${endVi})` : '';

  return {
    title: trip.title || `Việt Nam – ${trip.destinationCity} ${days.length} ngày ${nights} đêm`,
    author: authorName || trip.userName || 'Chuyến đi của tôi · HuGo Travel',
    durationLabel: `${days.length} ngày ${nights} đêm${dateSpan}`,
    transportLabel,
    guestsLabel: trip.adults !== undefined ? `${trip.adults} người lớn${trip.children ? `, ${trip.children} trẻ em` : ''}` : undefined,
    budgetLabel: `${new Intl.NumberFormat('vi-VN').format(trip.totalEstimatedCostVND || 0)} ₫ (ước tính)`,
    filenameBase: slugifyFile(`lich-trinh-${trip.destinationCity}-${days.length}N${nights}D`),
    days: days.map((d) => ({
      dayNumber: d.dayNumber,
      heading: `Ngày ${d.dayNumber}: ${trip.destinationCity}`,
      dateLabel: formatWeekdayDateVi(d.date),
      rows: enrichPlannerDayRows(
        d.dayNumber,
        days.length,
        trip.departureCity,
        trip.destinationCity,
        d.activities || [],
        transportLabel
      ),
    })),
  };
}

export function buildExportHtml(doc: ExportItineraryDocument): string {
  const daysHtml = doc.days
    .map(
      (d) => `
      <section class="day-section">
        <h2 class="day-heading">
          <span class="day-title">${escapeHtml(d.heading)}</span>
          ${d.dateLabel ? `<span class="day-date">(${escapeHtml(d.dateLabel)})</span>` : ''}
        </h2>
        <div class="rows">
          ${d.rows
            .map(
              (r) => `
            <div class="row">
              <div class="time">${escapeHtml(r.timeRange)}</div>
              <div class="content">
                <div class="act-title">${escapeHtml(r.title)}</div>
                ${r.detail ? `<div class="act-detail">${escapeHtml(r.detail)}</div>` : ''}
              </div>
            </div>
          `
            )
            .join('')}
        </div>
      </section>
    `
    )
    .join('');

  return `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(doc.title)} – HuGo Travel</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
      color: #1e293b;
      background: #f8fafc;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    .sheet {
      max-width: 820px;
      margin: 24px auto;
      background: #ffffff;
      border-radius: 12px;
      overflow: hidden;
      box-shadow: 0 10px 30px rgba(15, 23, 42, 0.08);
    }
    .hero {
      background: linear-gradient(135deg, #f97316 0%, #f59e0b 100%);
      color: #ffffff;
      padding: 28px 34px 26px;
    }
    .hero-brand {
      font-size: 13px;
      font-weight: 600;
      opacity: 0.92;
      margin-bottom: 8px;
    }
    .hero-title {
      margin: 0 0 8px;
      font-size: 28px;
      font-weight: 800;
      letter-spacing: -0.02em;
      line-height: 1.25;
    }
    .hero-author {
      font-size: 14px;
      font-weight: 500;
      opacity: 0.94;
    }
    .meta {
      padding: 20px 34px;
      border-bottom: 1px solid #f1f5f9;
      display: grid;
      grid-template-columns: 140px 1fr;
      row-gap: 8px;
      font-size: 14px;
    }
    .meta-k { color: #64748b; }
    .meta-v { color: #0f172a; font-weight: 600; }
    .body {
      padding: 12px 34px 36px;
    }
    .day-section {
      margin-top: 26px;
      page-break-inside: avoid;
    }
    .day-heading {
      margin: 0 0 10px;
      font-size: 17px;
      font-weight: 800;
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: 8px;
    }
    .day-title { color: #ea580c; }
    .day-date { color: #64748b; font-size: 14px; font-weight: 500; }
    .rows {
      border-top: 1px solid #f1f5f9;
    }
    .row {
      display: grid;
      grid-template-columns: 126px 1fr;
      gap: 16px;
      padding: 11px 0;
      border-bottom: 1px solid #f1f5f9;
      align-items: start;
    }
    .time {
      font-size: 13.5px;
      color: #64748b;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
      padding-top: 1px;
    }
    .act-title {
      font-size: 14.5px;
      font-weight: 700;
      color: #0f172a;
      line-height: 1.4;
    }
    .act-detail {
      font-size: 13px;
      color: #64748b;
      margin-top: 3px;
      line-height: 1.5;
    }
    .footer {
      padding: 16px 34px;
      background: #f8fafc;
      border-top: 1px solid #e2e8f0;
      font-size: 12px;
      color: #64748b;
      display: flex;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 8px;
    }
    @media print {
      body { background: #fff; }
      .sheet { max-width: 100%; margin: 0; border-radius: 0; box-shadow: none; }
    }
  </style>
</head>
<body>
  <article class="sheet">
    <header class="hero">
      <div class="hero-brand">HuGo Travel · Lịch trình du lịch thông minh</div>
      <h1 class="hero-title">${escapeHtml(doc.title)}</h1>
      <div class="hero-author">${escapeHtml(doc.author)}</div>
    </header>
    <div class="meta">
      <div class="meta-k">Số ngày</div>
      <div class="meta-v">${escapeHtml(doc.durationLabel)}</div>
      <div class="meta-k">Phương tiện</div>
      <div class="meta-v">${escapeHtml(doc.transportLabel)}</div>
      ${doc.guestsLabel ? `<div class="meta-k">Số khách</div><div class="meta-v">${escapeHtml(doc.guestsLabel)}</div>` : ''}
      ${doc.budgetLabel ? `<div class="meta-k">Chi phí dự kiến</div><div class="meta-v">${escapeHtml(doc.budgetLabel)}</div>` : ''}
    </div>
    <main class="body">
      ${daysHtml}
    </main>
    <footer class="footer">
      <span>Tạo bởi HuGo Travel AI Planner</span>
      <span>Xuất lúc ${new Date().toLocaleString('vi-VN')}</span>
    </footer>
  </article>
</body>
</html>`;
}

export function downloadItineraryHtml(doc: ExportItineraryDocument): void {
  const html = buildExportHtml(doc);
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${doc.filenameBase}.html`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadItineraryPdf(doc: ExportItineraryDocument): void {
  const html = buildExportHtml(doc);
  const win = window.open('', '_blank', 'width=900,height=1000');
  if (!win) {
    // Fallback to direct HTML download if popup blocked
    downloadItineraryHtml(doc);
    return;
  }
  win.document.open();
  win.document.write(html);
  win.document.close();
  win.focus();
  setTimeout(() => {
    win.print();
  }, 350);
}
