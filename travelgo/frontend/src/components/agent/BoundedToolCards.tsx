import { Link } from 'react-router-dom';
import type { BoundedToolCardItem, BoundedToolCardsResult, CatalogCard, NativeHotelCard } from '../../utils/boundedToolCards';

const money = (v: number | null) => v === null ? 'Chưa có giá' : `${new Intl.NumberFormat('vi-VN').format(v)} ₫`;

const coordinateLabel = (status: NativeHotelCard['coordinateStatus']) =>
  status === 'VERIFIED' ? 'Tọa độ đã xác minh' : status === 'PARTNER_PROVIDED' ? 'Tọa độ do đối tác cung cấp' : 'Chưa rõ nguồn tọa độ';

const availabilityLabel = (status: NativeHotelCard['availability']) =>
  status === 'VERIFIED_SNAPSHOT' ? 'Snapshot phòng đã kiểm tra; chưa giữ phòng' : 'Tình trạng phòng: chưa xác minh theo ngày';

const budgetStatusLabel = (status: string) => {
  switch (status) {
    case 'BELOW_HISTORICAL_RANGE': return 'Thấp hơn khoảng tham khảo lịch sử';
    case 'WITHIN_HISTORICAL_RANGE': return 'Trong khoảng tham khảo lịch sử';
    case 'ABOVE_HISTORICAL_RANGE': return 'Cao hơn khoảng tham khảo lịch sử';
    default: return 'Chưa đủ dữ liệu để đối chiếu ngân sách';
  }
};

type Props = {
  result: BoundedToolCardsResult;
  busy: boolean;
  ids: string[];
  onToggleId: (id: string) => void;
  onSend: (message: string, extra?: any) => void;
  onChoose: (p: { id: string; category: string }) => void;
  onOpenBooking: (p: { serviceType: any; serviceId: string; serviceName: string; unitPrice: number | null; imageUrl?: string }) => void;
};

function NativeHotelCardView({ item, index, busy, ids, onToggleId, onSend, onChoose }: {
  item: NativeHotelCard;
  index: number;
  busy: boolean;
  ids: string[];
  onToggleId: (id: string) => void;
  onSend: (message: string, extra?: any) => void;
  onChoose: (p: { id: string; category: string }) => void;
}) {
  return (
    <article className="min-w-0 space-y-2 rounded-xl border border-slate-200 bg-white p-3">
      <div className="flex items-start justify-between gap-2">
        <h3 className="font-bold text-slate-900">{index + 1}. {item.name}</h3>
        {item.isDemo && <span className="shrink-0 rounded bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900">DEMO</span>}
      </div>
      <p className="text-sm text-slate-600">{item.address ? `Địa chỉ: ${item.address}` : 'Chưa có địa chỉ chi tiết'}</p>
      {item.distanceMeters !== null ? (
        <p className="text-sm font-medium text-sky-900">
          Cách mốc khoảng {Math.round(item.distanceMeters)} m · Khoảng cách đường chim bay ({coordinateLabel(item.coordinateStatus)})
        </p>
      ) : (
        <p className="text-xs text-slate-500">Chưa có khoảng cách xác minh từ mốc</p>
      )}
      {item.room ? (
        <div className="rounded-lg bg-slate-50 p-2 text-sm">
          <p className="font-semibold">Phòng: {item.room.name}</p>
          {item.room.totalVnd !== null ? (
            <p className="font-semibold text-slate-900">Tổng dự tính kỳ lưu trú: {money(item.room.totalVnd)}</p>
          ) : item.room.referenceVnd !== null ? (
            <p className="font-semibold text-slate-900">Giá tham khảo/đêm (chưa theo ngày): {money(item.room.referenceVnd)}</p>
          ) : (
            <p className="text-slate-600">Chưa có báo giá theo ngày</p>
          )}
          {item.room.amenities.length > 0 && <p className="text-xs text-slate-600">Tiện ích phòng: {item.room.amenities.join(', ')}</p>}
        </div>
      ) : (
        <p className="text-sm text-slate-600">Giá phòng: chưa xác minh theo ngày ({item.priceBasis === 'STAY_TOTAL' ? 'theo kỳ lưu trú' : 'tham khảo theo đêm'})</p>
      )}
      <p className="text-xs text-slate-600">{availabilityLabel(item.availability)}</p>
      {item.propertyAmenities.length > 0 && <p className="text-sm text-slate-700">Tiện ích: {item.propertyAmenities.join(', ')}</p>}
      <p className="text-[11px] text-slate-400">Nguồn: {item.sourceVersion} · Cập nhật {item.asOf.slice(0, 10)}</p>
      <label className="flex gap-2 text-sm">
        <input type="checkbox" checked={ids.includes(item.placeId)} onChange={() => onToggleId(item.placeId)} />
        Chọn để xem/so sánh
      </label>
      <div className="flex flex-wrap gap-3 text-sm">
        <Link to={`/places/${item.placeId}`} className="underline">Xem trang dịch vụ</Link>
        <button disabled={busy} onClick={() => onSend('Xem chi tiết', { selectedIds: [item.placeId] })} className="underline">Chi tiết trong chat</button>
        <button disabled={busy} onClick={() => onChoose({ id: item.placeId, category: 'hotel' })} className="underline">Dùng khách sạn này</button>
        <button disabled={busy} onClick={() => onSend('Chuẩn bị Booking', { selectedIds: [item.placeId] })} className="underline">Xem Booking</button>
      </div>
    </article>
  );
}

function CatalogCardView({ item, index, busy, ids, onToggleId, onSend, onChoose }: {
  item: CatalogCard;
  index: number;
  busy: boolean;
  ids: string[];
  onToggleId: (id: string) => void;
  onSend: (message: string, extra?: any) => void;
  onChoose: (p: { id: string; category: string }) => void;
}) {
  return (
    <article className="min-w-0 space-y-2 rounded-xl border border-slate-200 bg-white p-3">
      {item.heroImage && <img src={item.heroImage} alt={item.name} loading="lazy" className="h-32 w-full rounded object-cover" />}
      <h3 className="font-bold">{index + 1}. {item.name}</h3>
      <p>{item.city || 'Chưa rõ khu vực'}{item.province ? ` · ${item.province}` : ''}</p>
      {item.address && <p className="text-sm">Địa chỉ: {item.address}</p>}
      <p className="text-xs">{item.category === 'hotel' ? 'Lưu trú' : item.category === 'restaurant' ? 'Ăn uống' : 'Tham quan'}</p>
      <p className="font-semibold">Giá từ: {money(item.priceFrom)}</p>
      <p className="text-xs">{item.isDemo && 'DEMO: giá giả định, không phải Booking thật. '}Đơn vị giá chưa xác minh; chưa xác nhận còn phòng/bàn.</p>
      <p className="text-sm">{item.reviewCount && item.reviewCount > 0 && item.rating !== null ? `${item.rating} / 5 · ${item.reviewCount} đánh giá` : 'Chưa có đánh giá'}</p>
      {item.amenities.length > 0 && <p className="text-sm">Tiện ích: {item.amenities.join(', ')}</p>}
      {item.reasons.length > 0 && <ul className="text-xs">{item.reasons.map((r, i) => <li key={i}>{r}</li>)}</ul>}
      <label className="flex gap-2 text-sm">
        <input type="checkbox" checked={ids.includes(item.id)} onChange={() => onToggleId(item.id)} />
        Chọn để xem/so sánh
      </label>
      <div className="flex flex-wrap gap-3 text-sm">
        <Link to={item.href} className="underline">Xem trang dịch vụ</Link>
        <button disabled={busy} onClick={() => onSend('Xem chi tiết', { selectedIds: [item.id] })} className="underline">Chi tiết trong chat</button>
        <button disabled={busy} onClick={() => onChoose(item)} className="underline">
          Dùng {item.category === 'hotel' ? 'khách sạn' : item.category === 'restaurant' ? 'nhà hàng' : 'điểm tham quan'} này
        </button>
        <button disabled={busy} onClick={() => onSend('Chuẩn bị Booking', { selectedIds: [item.id] })} className="underline">Xem Booking</button>
      </div>
    </article>
  );
}

export function BoundedToolCards({ result, busy, ids, onToggleId, onSend, onChoose, onOpenBooking }: Props) {
  const hotelAndCatalogItems = result.items.filter(
    (x): x is { tool: 'nearby_hotels'; card: NativeHotelCard } | { tool: 'catalog_hotels'; card: CatalogCard | NativeHotelCard } | { tool: 'catalog_restaurants' | 'catalog_places'; card: CatalogCard } =>
      x.tool === 'nearby_hotels' || x.tool === 'catalog_hotels' || x.tool === 'catalog_restaurants' || x.tool === 'catalog_places'
  );
  const compareItems = result.items
    .filter((x): x is { tool: 'compare_listings'; card: CatalogCard } => x.tool === 'compare_listings')
    .map(x => x.card);
  const otherItems = result.items.filter(
    x => !['nearby_hotels', 'catalog_hotels', 'catalog_restaurants', 'catalog_places', 'compare_listings'].includes(x.tool)
  );

  return (
    <div className="space-y-4">
      {hotelAndCatalogItems.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2">
          {hotelAndCatalogItems.map((entry, idx) =>
            'placeId' in entry.card ? (
              <NativeHotelCardView key={`native-${entry.card.placeId}-${idx}`} item={entry.card} index={idx} busy={busy} ids={ids} onToggleId={onToggleId} onSend={onSend} onChoose={onChoose} />
            ) : (
              <CatalogCardView key={`cat-${entry.card.id}-${idx}`} item={entry.card} index={idx} busy={busy} ids={ids} onToggleId={onToggleId} onSend={onSend} onChoose={onChoose} />
            )
          )}
        </div>
      )}

      {compareItems.length > 0 && (
        <div role="region" aria-label="Bảng so sánh dịch vụ" tabIndex={0} className="overflow-x-auto rounded-xl border border-slate-200 bg-white p-3">
          <table className="min-w-[600px] w-full text-left text-sm [&_th]:px-3 [&_th]:py-2 [&_td]:px-3 [&_td]:py-2">
            <thead><tr><th>Dịch vụ</th><th>Giá từ</th><th>Tiện ích</th><th>Đánh giá</th></tr></thead>
            <tbody>
              {compareItems.map(p => (
                <tr key={p.id}>
                  <td><Link to={p.href} className="underline">{p.name}</Link></td>
                  <td className="whitespace-nowrap">{money(p.priceFrom)}</td>
                  <td>{p.amenities.join(', ') || 'Chưa có'}</td>
                  <td>{p.reviewCount && p.reviewCount > 0 && p.rating !== null ? `${p.rating}/5 (${p.reviewCount})` : 'Chưa có'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2 text-xs text-slate-600">So sánh giá tham khảo trong TravelGo; đơn vị giá chưa xác minh và chưa xác nhận còn phòng/bàn.</p>
        </div>
      )}

      {otherItems.map((entry, idx) => {
        switch (entry.tool) {
          case 'review_insights':
            return (
              <section key={`rev-${idx}`} aria-label="Tổng hợp đánh giá" className="rounded-xl border border-slate-200 bg-white p-3 text-sm space-y-1">
                <h4 className="font-bold">Thông tin đánh giá</h4>
                <p>Số đánh giá đã phân tích: {entry.card.analyzedReviewCount}</p>
                <p className="text-xs text-slate-600">
                  {entry.card.status === 'READY'
                    ? `Nguồn đã kiểm duyệt${entry.card.sourceRevision ? ` (phiên bản ${entry.card.sourceRevision})` : ''}.`
                    : 'Dữ liệu đánh giá chưa đủ để kết luận chi tiết.'}
                </p>
              </section>
            );
          case 'cost_advice':
            return (
              <section key={`cost-${idx}`} aria-label="Ước tính chi phí lưu trú và chuyến đi" className="rounded-xl border border-sky-200 bg-sky-50 p-3 text-sm space-y-2">
                <h4 className="font-bold text-sky-950">Tham khảo chi phí ({budgetStatusLabel(entry.card.budgetComparison.status)})</h4>
                {(entry.card.budgetComparison.groupMin !== null || entry.card.budgetComparison.groupMax !== null) && (
                  <p>Khoảng tham khảo cả nhóm: {money(entry.card.budgetComparison.groupMin)} – {money(entry.card.budgetComparison.groupMax)}</p>
                )}
                {entry.card.allocations.length > 0 && (
                  <ul className="list-disc pl-5 text-xs space-y-1">
                    {entry.card.allocations.map((a, i) => <li key={i}>{a.category}: {money(a.min)} – {money(a.max)}</li>)}
                  </ul>
                )}
                {entry.card.missing.length > 0 && <p className="text-xs text-amber-900">Thiếu dữ liệu: {entry.card.missing.join(', ')}</p>}
                <p className="text-xs text-slate-600">Chỉ là tham khảo lịch sử bên ngoài ({entry.card.sourceCount} nguồn), không phải báo giá hiện tại.</p>
              </section>
            );
          case 'approved_knowledge':
            return (
              <section key={`know-${idx}`} aria-label="Kiến thức đã duyệt" className="rounded-xl border border-slate-200 bg-white p-3 text-sm space-y-1">
                <h4 className="font-bold">{entry.card.title}</h4>
                <p className="text-xs text-slate-600">Nguồn: {entry.card.sourceType} · Duyệt {entry.card.reviewedAt.slice(0, 10)} · v{entry.card.version}</p>
              </section>
            );
          case 'destination_discovery':
            return (
              <section key={`dest-${idx}`} aria-label="Gợi ý điểm đến đã duyệt" className="rounded-xl border border-slate-200 bg-white p-3 text-sm space-y-2">
                <h4 className="font-bold">{entry.card.title}</h4>
                <p className="text-xs text-slate-600">Nguồn: {entry.card.sourceType} · Duyệt {entry.card.reviewedAt.slice(0, 10)} · v{entry.card.version}</p>
                {entry.card.highlights.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {entry.card.highlights.map(h => (
                      <Link key={h.id} to={`/places/${h.id}`} className="rounded border px-2 py-1 text-xs underline">{h.name}</Link>
                    ))}
                  </div>
                )}
              </section>
            );
          case 'booking_preview':
            return (
              <section key={`book-${idx}`} aria-label="Xem trước Booking" className="rounded-xl border border-slate-200 bg-white p-3 text-sm space-y-2">
                <h4 className="font-bold">Booking: {entry.card.listing.name}</h4>
                {entry.card.pricing && (
                  <>
                    <p>Đơn giá: {money(entry.card.pricing.unitPrice)} · Số đơn vị: {entry.card.pricing.quantity}</p>
                    <p>Giảm giá: {money(entry.card.pricing.discountAmount)} · Tổng dự tính: {money(entry.card.pricing.totalAmount)}</p>
                  </>
                )}
                <p className="text-xs text-slate-600">Chưa tạo Booking, chưa thanh toán hoặc xác nhận availability. Giá MVP tính theo khách, không phải phòng theo đêm.</p>
                {entry.card.bookable && (
                  <button
                    className="rounded border px-4 py-2"
                    onClick={() => onOpenBooking({
                      serviceType: entry.card.listing.category,
                      serviceId: entry.card.listing.id,
                      serviceName: entry.card.listing.name,
                      unitPrice: entry.card.listing.priceFrom,
                      imageUrl: entry.card.listing.heroImage || undefined
                    })}
                  >
                    Mở màn hình xác nhận Booking
                  </button>
                )}
              </section>
            );
          case 'plan_itinerary':
            return (
              <section key={`plan-${idx}`} aria-label="Dự tính lịch trình" className="rounded-xl border border-slate-200 bg-white p-3 text-sm space-y-2">
                <h4 className="font-bold">Dự tính lịch trình (chưa lưu Trip)</h4>
                <p>Dự toán: {money(entry.card.cost.estimatedVnd)} · Ngân sách: {money(entry.card.cost.budgetVnd)}</p>
                <ol className="space-y-1">
                  {entry.card.days.map(d => (
                    <li key={d.dayNumber} className="rounded border p-2">
                      <p className="font-semibold">Ngày {d.dayNumber} · {d.date}</p>
                      <p className="text-xs text-slate-600">{d.activities.map(a => a.title).join(' · ') || 'Chưa có hoạt động chi tiết'}</p>
                    </li>
                  ))}
                </ol>
              </section>
            );
          case 'replan_itinerary':
            return (
              <section key={`replan-${idx}`} aria-label="Điều chỉnh lịch trình" className="rounded-xl border border-slate-200 bg-white p-3 text-sm space-y-1">
                <h4 className="font-bold">Dự tính điều chỉnh ngày {entry.card.changedDay} (chưa lưu Trip)</h4>
                <p>Dự toán mới: {money(entry.card.estimatedVnd)} · Các ngày giữ nguyên: {entry.card.unchangedDays.join(', ') || 'Không có'}</p>
              </section>
            );
          default:
            return null;
        }
      })}
    </div>
  );
}
