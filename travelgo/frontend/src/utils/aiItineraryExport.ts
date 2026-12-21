/**
 * Xuất lịch trình ra PDF (qua cửa sổ in của trình duyệt) hoặc file HTML.
 * Mọi nguồn (tour, planner, chuyến đi, lịch của trợ lý) được đổi về một mẫu chung ItineraryDoc rồi dàn trang.
 * Chỉ dùng dữ liệu có thật, không tự thêm hoạt động.
 */
import type { GeneratedItinerary, ItineraryActivity, ItineraryDay, TourPackage, TripSession } from '../types';
import type { TripPlan } from '../components/hugo-local-ai/TripCard';

export interface ExportStop { time?: string; title: string; detail?: string; cost?: string; note?: string }
export interface ExportDay { label: string; title?: string; date?: string; description?: string; cost?: string; notes?: string[]; stops: ExportStop[] }
export interface ExportFact { label: string; value: string }
export interface ExportBlock { title: string; items: string[] }
export interface ItineraryDoc {
  kind: string;
  title: string;
  facts: ExportFact[];
  days: ExportDay[];
  costs?: ExportFact[];
  total?: ExportFact;
  blocks?: ExportBlock[];
  notes?: string[];
  filename: string;
}

const vnd = (n: number | null | undefined) => `${new Intl.NumberFormat('vi-VN').format(Math.round(Number(n) || 0))}đ`;
const SLOT: Record<string, string> = { morning: 'Buổi sáng', lunch: 'Bữa trưa', afternoon: 'Buổi chiều', dinner: 'Bữa tối', evening: 'Buổi tối' };
const AI_SLOT: Record<string, string> = { sang: 'Sáng', trua: 'Trưa', chieu: 'Chiều', toi: 'Tối', dem: 'Tối' };
const TRANSPORT: Record<string, string> = { car: 'Ô tô', motorbike: 'Xe máy', flight: 'Máy bay', train: 'Tàu hỏa' };
const PACE: Record<string, string> = { relaxed: 'Nghỉ dưỡng', balanced: 'Cân bằng', packed: 'Khám phá nhiều' };
const WEEKDAY = ['Chủ nhật', 'Thứ hai', 'Thứ ba', 'Thứ tư', 'Thứ năm', 'Thứ sáu', 'Thứ bảy'];

/** Đổi thuật ngữ nội bộ trong giả định chi phí sang lời thường (giống trang /tour-planner). */
const tidy = (text: string) => text.replace(/Catalog priceFrom/g, 'Giá tham khảo catalog').replace(/priceFrom/g, 'giá tham khảo')
  .replace(/planner T11-B/g, 'lập kế hoạch HuGo').replace(/N−1/g, 'số ngày trừ một').replace(/\bactivity\b/g, 'hoạt động');

/** 2026-10-20 → 20/10/2026 */
export function viDate(iso?: string | null): string {
  const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : String(iso || '');
}
/** 2026-10-20 → Thứ ba, 20/10/2026 */
export function viWeekdayDate(iso?: string | null): string {
  const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return String(iso || '');
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return `${WEEKDAY[d.getDay()]}, ${viDate(iso)}`;
}

/** Tên file không dấu: "Lịch trình Đà Nẵng" → "lich-trinh-da-nang". */
export function fileSlug(text: string): string {
  return (text || 'lich-trinh-hugo').normalize('NFD').replace(/\p{M}/gu, '').replace(/[đĐ]/g, 'd')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 70) || 'lich-trinh-hugo';
}

/** Giờ của một hoạt động planner: ưu tiên giờ đã tính, không có thì dùng tên buổi. */
export function activityTime(a: ItineraryActivity): string {
  if (a.expectedStart) return a.expectedEnd ? `${a.expectedStart}–${a.expectedEnd}` : a.expectedStart;
  return SLOT[a.timeSlot] || a.timeSlot || '';
}

function plannerDay(day: ItineraryDay, groupUnit: string): ExportDay {
  const notes: string[] = [];
  if ((day.lodgingNights ?? 0) > 0) notes.push(`Gồm lưu trú ${day.lodgingNights} đêm: ${vnd(day.lodgingEstimatedCostVND)}${groupUnit}.`);
  return {
    label: `Ngày ${day.dayNumber}`,
    title: day.themeTitle,
    date: viWeekdayDate(day.date),
    cost: `${vnd(day.dayEstimatedCostVND)}${groupUnit}`,
    notes,
    stops: day.activities.map((a) => ({
      time: activityTime(a),
      title: a.title,
      detail: a.description,
      cost: vnd(a.estimatedCostVND),
      note: a.aerialDistanceToNextKm !== undefined
        ? `Đến điểm kế tiếp ~${a.aerialDistanceToNextKm.toFixed(1)} km, ~${a.estimatedTransitMinutes ?? '?'} phút (đường chim bay).`
        : undefined,
    })),
  };
}

function guests(adults?: number, children?: number): string | undefined {
  if (adults === undefined) return undefined;
  return `${adults} người lớn${children ? `, ${children} trẻ em` : ''}`;
}

/** Tour đã đóng gói. dayStops: tên các điểm đã nhận ra cho từng ngày (nếu có). */
export function docFromTour(tour: TourPackage, dayStops?: Record<number, string[]>): ItineraryDoc {
  const blocks: ExportBlock[] = [];
  if (tour.highlights?.length) blocks.push({ title: 'Điểm nổi bật', items: tour.highlights });
  if (tour.inclusions?.length) blocks.push({ title: 'Giá tour đã bao gồm', items: tour.inclusions });
  if (tour.exclusions?.length) blocks.push({ title: 'Chưa bao gồm', items: tour.exclusions });
  return {
    kind: 'Tour du lịch',
    title: tour.title,
    facts: [
      { label: 'Thời lượng', value: `${tour.durationDays} ngày ${tour.durationNights} đêm` },
      { label: 'Khởi hành', value: tour.departureCity },
      { label: 'Điểm đến', value: tour.destinationCity },
      { label: 'Giá trọn gói', value: `${vnd(tour.priceVND)} / khách` },
    ],
    days: (tour.itineraryDays || []).map((d) => {
      const schedule = (d as any).schedule as Array<{ title?: string; time?: string; endTime?: string; detail?: string; location?: string }> | undefined;
      if (schedule?.length) return {
        label: 'Ngày ' + d.day, title: d.title, description: d.description,
        stops: schedule.map(slot => ({ title: slot.title || '', time: [slot.time, slot.endTime].filter(Boolean).join(' – '), detail: slot.detail || slot.location })),
      };
      const names = d.places?.length ? d.places : dayStops?.[d.day] || [];
      return { label: `Ngày ${d.day}`, title: d.title, description: d.description, stops: names.map((title) => ({ title })) };
    }),
    blocks,
    notes: ['Giá và lịch có thể thay đổi theo ngày khởi hành; vui lòng xác nhận với nhà cung cấp khi đặt.'],
    filename: fileSlug(`lich-trinh-${tour.destinationCity}-${tour.durationDays}n${tour.durationNights}d`),
  };
}

/** Kết quả /tour-planner (chưa lưu). */
export function docFromPlanner(it: GeneratedItinerary): ItineraryDoc {
  const nights = it.nightsCount ?? Math.max(0, it.daysCount - 1);
  const facts: ExportFact[] = [
    { label: 'Thời gian', value: `${it.daysCount} ngày ${nights} đêm (${viDate(it.startDate)} – ${viDate(it.endDate)})` },
    { label: 'Hành trình', value: `${it.departureCity} → ${it.destinationCity}` },
  ];
  const g = guests(it.adults, it.children);
  if (g) facts.push({ label: 'Số khách', value: g });
  if (it.transportation) facts.push({ label: 'Phương tiện', value: TRANSPORT[it.transportation] || it.transportation });
  facts.push({ label: 'Nhịp độ', value: PACE[it.pacing] || it.pacing });
  return {
    kind: 'Lịch trình tự lập',
    title: it.title,
    facts,
    days: it.days.map((d) => plannerDay(d, ' / nhóm')),
    total: { label: `Tổng ước tính (ngân sách ${vnd(it.totalBudgetUserVND)})`, value: vnd(it.totalEstimatedCostVND) },
    blocks: it.hotelSuggestion ? [{ title: 'Gợi ý nơi lưu trú', items: [`${it.hotelSuggestion.name} · ${it.hotelSuggestion.address}`] }] : [],
    notes: [
      it.budgetAdvice,
      ...(it.costAssumptions || []).map(tidy),
      'Chi phí là ước tính cho cả nhóm, chưa phải báo giá.',
    ],
    filename: fileSlug(`lich-trinh-${it.destinationCity}-${it.daysCount}n${nights}d`),
  };
}

/** Chuyến đi đã lưu (/my-trips/:id). */
export function docFromTrip(trip: TripSession): ItineraryDoc {
  const nights = trip.nightsCount ?? Math.max(0, trip.daysCount - 1);
  const unit = trip.costBasis === 'GROUP_VND_V1' ? ' / nhóm' : '';
  const facts: ExportFact[] = [
    { label: 'Thời gian', value: `${trip.daysCount} ngày ${nights} đêm (${viDate(trip.startDate)} – ${viDate(trip.endDate)})` },
    { label: 'Hành trình', value: `${trip.departureCity} → ${trip.destinationCity}` },
  ];
  const g = guests(trip.adults, trip.children);
  if (g) facts.push({ label: 'Số khách', value: g });
  if (trip.transportation) facts.push({ label: 'Phương tiện', value: TRANSPORT[trip.transportation] || trip.transportation });
  facts.push({ label: 'Nhịp độ', value: PACE[trip.pacing] || trip.pacing });
  return {
    kind: 'Chuyến đi của tôi',
    title: trip.title,
    facts,
    days: trip.days.map((d) => plannerDay(d, unit)),
    total: { label: `Tổng ước tính (ngân sách ${vnd(trip.totalBudgetUserVND)})`, value: vnd(trip.totalEstimatedCostVND) },
    notes: [...(trip.costAssumptions || []).map(tidy), ...(trip.notes ? [`Ghi chú: ${trip.notes}`] : [])],
    filename: fileSlug(`chuyen-di-${trip.destinationCity}-${trip.startDate}`),
  };
}

/** Lịch do trợ lý HuGo lập (/lich-trinh). */
export function docFromAiPlan(plan: TripPlan): ItineraryDoc {
  const facts: ExportFact[] = [
    { label: 'Thời gian', value: `${plan.so_ngay} ngày, từ ${viDate(plan.tu)}` },
    { label: 'Số người', value: `${plan.so_nguoi} người` },
  ];
  if (plan.khach_san?.ten) facts.push({ label: 'Chỗ ở', value: `${plan.khach_san.ten}${plan.khach_san.phong ? ` (${plan.khach_san.phong})` : ''}` });
  return {
    kind: 'Lịch trình trợ lý HuGo',
    title: `Lịch trình ${plan.thanh_pho} ${plan.so_ngay} ngày`,
    facts,
    days: plan.ngay.map((d) => ({
      label: `Ngày ${d.so}`,
      date: viWeekdayDate(d.ngay),
      stops: d.muc.map((m) => ({
        time: [AI_SLOT[m.buoi], m.gio].filter(Boolean).join(' '),
        title: m.ten + (m.mon ? `, thử ${m.mon}` : ''),
        detail: m.thoi_luong ? `Thời lượng: ${m.thoi_luong}` : undefined,
        cost: m.tien > 0 ? `${m.uoc ? 'ước tính ' : ''}${vnd(m.tien)}` : undefined,
        note: [m.ghi_chu, m.km != null ? `${m.xe ? `${m.xe} ` : ''}${m.km.toLocaleString('vi-VN')} km, khoảng ${m.phut ?? '?'} phút` : '']
          .filter(Boolean).join(' · ') || undefined,
      })),
    })),
    costs: plan.chi_phi.map((c) => ({ label: c.muc + (c.uoc ? ' (ước tính)' : ''), value: vnd(c.tien) })),
    total: { label: `Tổng${plan.ngan_sach != null ? ` / ngân sách ${vnd(plan.ngan_sach)}` : ''}`, value: vnd(plan.tong) },
    blocks: plan.goi_y?.length ? [{ title: 'Nếu muốn nâng cấp (chưa tính vào tổng)', items: plan.goi_y }] : [],
    notes: plan.canh_bao.map((w) => `Lưu ý: ${w}`),
    filename: fileSlug(`lich-trinh-${plan.thanh_pho}-${plan.tu}`),
  };
}

// ---------- Dàn trang HTML ----------

const esc = (s: unknown) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Logo thuyền buồm, chép từ HuGoMark (components/brand/HuGoBrand.tsx). */
const LOGO_SVG = `<svg width="44" height="44" viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="20" fill="#00A6A6"/><circle cx="27.5" cy="11.5" r="5" fill="#FFB627"/><path d="M19 8.5v19.5H8.5z" fill="#FFFFFF"/><path d="M21 13v15h9.5z" fill="#FFE1E8"/><path d="M7.5 30h25l-3.2 4.2H10.7z" fill="#EF476F"/></svg>`;

/** Cùng bảng màu ngày với bản đồ (ItinerarySplitView). */
const DAY_INK = ['#008090', '#D93A61', '#A86400', '#2563EB', '#7C3AED', '#15803D', '#C2410C', '#475569'];

const CSS = `
*{box-sizing:border-box}
html{-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{margin:0;background:#FFF8F0;color:#1E293B;font:14px/1.55 'Be Vietnam Pro',system-ui,-apple-system,'Segoe UI',Roboto,Arial,sans-serif}
.bar{position:sticky;top:0;z-index:2;display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between;padding:10px 20px;background:#1E293B;color:#fff;font-size:13px}
.bar button{min-height:40px;padding:0 16px;border:0;border-radius:10px;background:#EF476F;color:#fff;font:700 14px 'Be Vietnam Pro',system-ui,sans-serif;cursor:pointer}
.sheet{max-width:820px;margin:24px auto;background:#fff;border-radius:16px;box-shadow:0 10px 30px #1E293B14;overflow:hidden}
.top{display:flex;gap:14px;align-items:center;padding:22px 32px;border-bottom:4px solid #FFB627;background:linear-gradient(120deg,#008090 0%,#0091A8 55%,#0284C7 100%);color:#fff}
.brand{font-weight:800;font-size:20px;letter-spacing:-.01em}.brand span{color:#FFD166}
.brand small{display:block;font-weight:500;font-size:12px;color:#E0F4F4;letter-spacing:0}
.kind{margin-left:auto;padding:4px 12px;border-radius:999px;background:#ffffff26;font-size:12px;font-weight:700}
.head{padding:24px 32px 8px}
h1{margin:0 0 14px;font-size:26px;line-height:1.25;letter-spacing:-.02em;color:#1E293B}
.facts{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px;margin:0;padding:0}
.facts div{padding:10px 12px;border-radius:10px;background:#E0F4F4}
.facts dt{font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:#007A7A}
.facts dd{margin:2px 0 0;font-weight:600}
main{padding:8px 32px 24px}
.day{margin-top:22px}
.day-h{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 12px;padding:10px 0 8px;border-bottom:2px solid var(--c)}
.day-h b{display:inline-flex;align-items:center;min-height:26px;padding:0 10px;border-radius:999px;background:var(--c);color:#fff;font-size:13px}
.day-h h2{margin:0;font-size:17px;flex:1;min-width:200px}
.day-h .date{color:#5B6B7B;font-size:13px}
.day-h .cost{font-weight:700;color:#C22A53;white-space:nowrap}
.desc{margin:10px 0 4px;color:#334155}
.note{margin:6px 0 0;font-size:12.5px;color:#5B6B7B}
ol{list-style:none;margin:6px 0 0;padding:0}
ol>li{display:grid;grid-template-columns:28px 104px minmax(0,1fr) auto;gap:4px 12px;padding:10px 0;border-bottom:1px dashed #1E293B26;break-inside:avoid;page-break-inside:avoid}
ol>li.nt{grid-template-columns:28px minmax(0,1fr) auto}
li .n{display:grid;place-items:center;width:24px;height:24px;border-radius:50%;background:var(--c);color:#fff;font-size:12px;font-weight:800}
li .t{color:#007A7A;font-weight:700;font-size:13px;font-variant-numeric:tabular-nums;padding-top:2px}
li .x b{display:block;font-size:14.5px}
li .x p{margin:2px 0 0;font-size:13px;color:#475569}
li .x .note{font-size:12px}
li .c{font-weight:700;white-space:nowrap;font-size:13px;padding-top:2px}
.empty{margin:8px 0 0;font-size:13px;color:#5B6B7B;font-style:italic}
section.extra{margin-top:26px;break-inside:avoid;page-break-inside:avoid}
section.extra h3{margin:0 0 8px;font-size:15px;color:#007A7A}
section.extra ul{margin:0;padding-left:18px}
section.extra ul li{padding:2px 0}
table{width:100%;border-collapse:collapse}
td{padding:6px 0;border-bottom:1px solid #1E293B14}
td:last-child{text-align:right;white-space:nowrap;font-weight:600}
tr.total td{border-bottom:0;padding-top:10px;font-weight:800;font-size:15px}
tr.total td:last-child{color:#C22A53}
.notes{margin-top:22px;padding:12px 14px;border-left:4px solid #FFB627;border-radius:8px;background:#FFF6E5;font-size:12.5px;color:#6F4A00}
.notes p{margin:2px 0}
footer{display:flex;flex-wrap:wrap;justify-content:space-between;gap:6px;padding:14px 32px;border-top:1px solid #1E293B14;background:#FFF8F0;color:#5B6B7B;font-size:12px}
@page{size:A4;margin:14mm 12mm 16mm}
@media print{
  body{background:#fff;font-size:12.5px}
  .bar{display:none}
  .sheet{max-width:none;margin:0;border-radius:0;box-shadow:none}
  .top{padding:14px 0 14px 16px;border-radius:10px}
  .head,main{padding-left:0;padding-right:0}
  footer{padding:10px 0;background:none}
  .day-h{break-after:avoid;page-break-after:avoid}
  h1{font-size:22px}
}
@media (max-width:600px){
  .top,.head,main,footer{padding-left:16px;padding-right:16px}
  ol>li{grid-template-columns:28px minmax(0,1fr) auto}
  li .t{grid-column:2/4;grid-row:1}
  li .x{grid-column:2/3}
  ol>li.nt .x{grid-row:1}
  .kind{display:none}
}`;

/** "Ngày 1: Khám phá…" → "Khám phá…" (nhãn ngày đã có sẵn ở huy hiệu). */
const stripDayPrefix = (t?: string) => (t || '').replace(/^\s*Ngày\s*\d+\s*[:–-]\s*/i, '') || t || '';

export function buildItineraryHtml(doc: ItineraryDoc, withPrintBar = true): string {
  const days = doc.days.map((d, i) => {
    const color = DAY_INK[i % DAY_INK.length];
    const stops = d.stops.length
      ? `<ol>${d.stops.map((s, j) => `<li${s.time ? '' : ' class="nt"'}><span class="n">${j + 1}</span>${s.time ? `<span class="t">${esc(s.time)}</span>` : ''}<div class="x"><b>${esc(s.title)}</b>${s.detail ? `<p>${esc(s.detail)}</p>` : ''}${s.note ? `<p class="note">${esc(s.note)}</p>` : ''}</div><span class="c">${esc(s.cost || '')}</span></li>`).join('')}</ol>`
      : (d.description ? '' : '<p class="empty">Chưa có điểm cụ thể cho ngày này.</p>');
    return `<section class="day" style="--c:${color}">
<div class="day-h"><b>${esc(d.label)}</b><h2>${esc(stripDayPrefix(d.title))}</h2>${d.date ? `<span class="date">${esc(d.date)}</span>` : ''}${d.cost ? `<span class="cost">${esc(d.cost)}</span>` : ''}</div>
${d.description ? `<p class="desc">${esc(d.description)}</p>` : ''}${(d.notes || []).map((n) => `<p class="note">${esc(n)}</p>`).join('')}${stops}
</section>`;
  }).join('\n');

  const costRows = [...(doc.costs || []).map((c) => `<tr><td>${esc(c.label)}</td><td>${esc(c.value)}</td></tr>`),
    doc.total ? `<tr class="total"><td>${esc(doc.total.label)}</td><td>${esc(doc.total.value)}</td></tr>` : ''].join('');
  const costs = costRows ? `<section class="extra"><h3>Chi phí ước tính</h3><table><tbody>${costRows}</tbody></table></section>` : '';
  const blocks = (doc.blocks || []).filter((b) => b.items.length)
    .map((b) => `<section class="extra"><h3>${esc(b.title)}</h3><ul>${b.items.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></section>`).join('');
  const notes = doc.notes?.length ? `<div class="notes">${doc.notes.map((n) => `<p>${esc(n)}</p>`).join('')}</div>` : '';
  const now = new Date().toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' });

  return `<!DOCTYPE html>
<html lang="vi">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(doc.title)} · HuGo Travel</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:wght@400;500;600;700;800&display=swap" rel="stylesheet">
<style>${CSS}</style>
</head>
<body>
${withPrintBar ? '<div class="bar"><span>Chọn máy in “Lưu dưới dạng PDF” để tải file PDF.</span><button type="button" onclick="window.print()">In / Lưu PDF</button></div>' : ''}
<article class="sheet">
<header class="top">${LOGO_SVG}<div class="brand">Hu<span>Go</span> Travel<small>Lịch trình du lịch của bạn</small></div><span class="kind">${esc(doc.kind)}</span></header>
<div class="head"><h1>${esc(doc.title)}</h1><dl class="facts">${doc.facts.map((f) => `<div><dt>${esc(f.label)}</dt><dd>${esc(f.value)}</dd></div>`).join('')}</dl></div>
<main>
${days}
${costs}
${blocks}
${notes}
</main>
<footer><span>HuGo Travel · Lịch trình du lịch thông minh</span><span>Xuất lúc ${esc(now)}</span></footer>
</article>
</body>
</html>`;
}

export function downloadItineraryHtml(doc: ItineraryDoc): void {
  const blob = new Blob([buildItineraryHtml(doc, false)], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${doc.filename}.html`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/**
 * Mở cửa sổ mới chứa trang đã dàn rồi gọi in; người dùng chọn "Lưu dưới dạng PDF".
 * Trả về false nếu trình duyệt chặn cửa sổ bật lên.
 */
export function printItineraryPdf(doc: ItineraryDoc): boolean {
  const win = window.open('', '_blank', 'width=920,height=1000');
  if (!win) return false;
  win.document.open();
  win.document.write(buildItineraryHtml(doc));
  win.document.close();
  win.focus();
  let printed = false;
  const go = () => { if (printed || win.closed) return; printed = true; win.print(); };
  // Đợi font tải xong để bản PDF đúng font; quá 1,5 giây thì in luôn.
  win.document.fonts?.ready.then(() => setTimeout(go, 150), go);
  setTimeout(go, 1500);
  return true;
}
