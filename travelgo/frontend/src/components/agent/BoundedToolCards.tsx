import { Link } from 'react-router-dom';
import { ArrowRight, Bed, MapPin, Star } from 'lucide-react';
import type { BoundedToolCardItem, BoundedToolCardsResult, CatalogCard, NativeHotelCard, ItineraryPreviewDetails, PublishedTravelCard } from '../../utils/boundedToolCards';

const money = (v: number | null) => v === null ? 'Chưa có giá' : `${new Intl.NumberFormat('vi-VN').format(v)} ₫`;

const AMENITY_VI: Record<string, string> = {
  WIFI: 'Wi-Fi',
  PARKING: 'Bãi đỗ xe',
  POOL: 'Hồ bơi',
  TV: 'TV',
  AIR_CONDITIONING: 'Điều hòa',
  REFRIGERATOR: 'Tủ lạnh',
  SHOWER: 'Vòi sen',
  HAIR_DRYER: 'Máy sấy tóc',
  BALCONY: 'Ban công',
  SAFE: 'Két an toàn',
  TOWELS: 'Khăn tắm',
  KITCHEN: 'Bếp',
  BATHTUB: 'Bồn tắm',
};
const labelAmenity = (code: string) => AMENITY_VI[code] || code;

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

function ItineraryDetailsView({details}:{details:ItineraryPreviewDetails}) {
  return <div className="space-y-2 text-sm">
    <p>Dự toán cả nhóm: {money(details.cost.estimatedVnd)} · Ngân sách: {money(details.cost.budgetVnd)}
      {details.cost.overBudgetVnd>0&&` · Vượt ${money(details.cost.overBudgetVnd)}`}</p>
    {details.cost.lodgingVnd!==null&&<p>Lưu trú: {money(details.cost.lodgingVnd)} · Ăn uống: {money(details.cost.foodVnd)} · Tham quan: {money(details.cost.sightseeingVnd)}</p>}
    <p className="text-xs text-slate-600">Chưa cộng chi phí vận chuyển vì chưa có giá xác minh.</p>
    {details.hotel&&<p>Khách sạn: <Link to={`/places/${details.hotel.id}`} className="underline">{details.hotel.name}</Link>
      {details.hotel.priceFrom!==null&&` · giá tham khảo từ ${money(details.hotel.priceFrom)}`}</p>}
    {details.routeKm!==null&&<p>Quãng đường ước tính: {details.routeKm.toFixed(1)} km theo đường chim bay; chưa phải đường lái xe.</p>}
    {details.feasibility&&details.feasibility!=='FEASIBLE_UNDER_ASSUMPTIONS'&&<p className="text-amber-900">Lịch còn điều kiện cần kiểm tra hoặc điều chỉnh.</p>}
    {details.signals.length>0&&<ul className="space-y-1 rounded border border-amber-200 bg-amber-50 p-2 text-amber-950">
      {details.signals.map(signal=><li key={signal.code}><strong>{signal.detail}</strong> {signal.suggestion}</li>)}
    </ul>}
    <ol className="space-y-2">{details.days.map(day=><li key={day.dayNumber} className="rounded border p-2">
      <p className="font-semibold">Ngày {day.dayNumber} · {day.date}{day.dayCostVnd!==null&&` · ${money(day.dayCostVnd)}`}</p>
      {day.lodgingVnd!==null&&day.lodgingVnd>0&&<p className="text-xs">Lưu trú trong ngày: {money(day.lodgingVnd)}</p>}
      <ul className="mt-1 space-y-1">{day.activities.map((activity,index)=><li key={index}>
        {activity.placeId?<Link to={`/places/${activity.placeId}`} className="underline">{activity.title}</Link>:activity.title}{activity.costVnd!==null&&` · ${money(activity.costVnd)}`}
        {activity.reason&&<p className="text-xs text-sky-900">Lý do gợi ý: {activity.reason}</p>}
      </li>)}</ul>
    </li>)}</ol>
  </div>;
}

type Props = {
  result: BoundedToolCardsResult;
  busy: boolean;
  ids: string[];
  onToggleId: (id: string) => void;
  onSend: (message: string, extra?: any) => void;
  onChoose: (p: { id: string; category: string }) => void;
  onOpenBooking: (p: { serviceType: any; serviceId: string; serviceName: string; unitPrice: number | null; imageUrl?: string }) => void;
};

function NativeHotelCardView({ item, index }: {
  item: NativeHotelCard;
  index: number;
  busy?: boolean;
  ids?: string[];
  onToggleId?: (id: string) => void;
  onSend?: (message: string, extra?: any) => void;
  onChoose?: (p: { id: string; category: string }) => void;
}) {
  const amenities = [...new Set([...(item.propertyAmenities || []), ...(item.room?.amenities || [])])].slice(0, 5);
  return (
    <article className="flex min-w-0 flex-col justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs hover:border-orange-300 hover:shadow-sm transition-all">
      <div className="space-y-2.5">
        <div className="flex items-start justify-between gap-2">
          <h3 className="text-sm font-extrabold text-slate-900 leading-snug">
            <span className="mr-1.5 inline-flex h-5 w-5 items-center justify-center rounded-full bg-orange-100 text-[11px] font-bold text-orange-700">{index + 1}</span>
            {item.name}
          </h3>
          <span className="shrink-0 rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-bold text-sky-700">Lưu trú</span>
        </div>

        {item.address && (
          <p className="flex items-start gap-1.5 text-xs text-slate-600 leading-relaxed">
            <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-orange-500" />
            <span>{item.address}</span>
          </p>
        )}

        {item.distanceMeters !== null && (
          <p className="text-xs font-medium text-sky-800">
            Cách mốc khoảng {Math.round(item.distanceMeters)} m
          </p>
        )}

        {item.room && (
          <div className="rounded-xl border border-orange-100/80 bg-orange-50/40 px-3 py-2.5">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
              <Bed className="h-3.5 w-3.5 text-orange-500 shrink-0" />
              {item.room.name}
            </p>
            {item.room.totalVnd !== null ? (
              <p className="mt-1 text-base font-extrabold text-orange-600">
                {money(item.room.totalVnd)} <span className="text-xs font-medium text-slate-500">/ kỳ lưu trú</span>
              </p>
            ) : item.room.referenceVnd !== null ? (
              <p className="mt-1 text-base font-extrabold text-orange-600">
                {money(item.room.referenceVnd)} <span className="text-xs font-medium text-slate-500">/ đêm (tham khảo)</span>
              </p>
            ) : null}
          </div>
        )}

        {amenities.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {amenities.map((a) => (
              <span key={a} className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                {labelAmenity(a)}
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="border-t border-slate-100 pt-2.5">
        <Link
          to={`/places/${item.placeId}`}
          className="inline-flex items-center gap-1 text-xs font-bold text-orange-600 hover:text-orange-700 transition-colors"
        >
          Xem trang dịch vụ <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>
    </article>
  );
}

function CatalogCardView({ item, index }: {
  item: CatalogCard;
  index: number;
  busy?: boolean;
  ids?: string[];
  onToggleId?: (id: string) => void;
  onSend?: (message: string, extra?: any) => void;
  onChoose?: (p: { id: string; category: string }) => void;
}) {
  const catLabel = item.category === 'hotel' ? 'Lưu trú' : item.category === 'restaurant' ? 'Ẩm thực' : 'Tham quan';
  const catStyle = item.category === 'hotel' ? 'bg-sky-50 text-sky-700' : item.category === 'restaurant' ? 'bg-amber-50 text-amber-700' : 'bg-emerald-50 text-emerald-700';
  return (
    <article className="flex min-w-0 flex-col justify-between overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xs hover:border-orange-300 hover:shadow-sm transition-all">
      <div>
        {item.heroImage && (
          <div className="relative h-32 w-full bg-slate-100">
            <img src={item.heroImage} alt={item.name} loading="lazy" className="h-full w-full object-cover" />
            <span className={`absolute top-2.5 left-2.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold shadow-xs ${catStyle}`}>
              {catLabel}
            </span>
          </div>
        )}
        <div className="space-y-2 p-3.5">
          <div className="flex items-start justify-between gap-2">
            <h3 className="text-sm font-extrabold text-slate-900 leading-snug">
              <span className="mr-1.5 inline-flex h-5 w-5 items-center justify-center rounded-full bg-orange-100 text-[11px] font-bold text-orange-700">{index + 1}</span>
              {item.name}
            </h3>
            {item.reviewCount && item.reviewCount > 0 && item.rating !== null && (
              <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-bold text-amber-700">
                <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
                {Number(item.rating).toFixed(1)}
              </span>
            )}
          </div>

          <p className="flex items-start gap-1.5 text-xs text-slate-600">
            <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-orange-500" />
            <span className="line-clamp-2">{item.address || `${item.city || ''}${item.province ? ` · ${item.province}` : ''}`}</span>
          </p>

          {item.category === 'hotel' && item.priceFrom !== null && (
            <p className="text-sm font-extrabold text-orange-600">
              Từ {money(item.priceFrom)} <span className="text-xs font-medium text-slate-500">/ đêm</span>
            </p>
          )}

          {item.amenities.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-0.5">
              {item.amenities.slice(0, 4).map((a) => (
                <span key={a} className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                  {labelAmenity(a)}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="border-t border-slate-100 px-3.5 py-2.5">
        <Link
          to={item.href}
          className="inline-flex items-center gap-1 text-xs font-bold text-orange-600 hover:text-orange-700 transition-colors"
        >
          Xem trang dịch vụ <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>
    </article>
  );
}

export function BoundedToolCards({ result, busy, ids, onToggleId, onSend, onChoose, onOpenBooking }: Props) {
  const bundleListings=result.items.filter(x=>x.tool==='travel_bundle'&&!('kind' in x.card)).map(x=>x.card as CatalogCard|NativeHotelCard);
  const publishedItems=result.items.filter(x=>['catalog_tours','catalog_tickets','travel_blogs'].includes(x.tool)||x.tool==='travel_bundle'&&'kind' in x.card).map(x=>x.card as PublishedTravelCard);
  const hotelAndCatalogItems = result.items.filter(
    (x): x is { tool: 'nearby_hotels'; card: NativeHotelCard } | { tool: 'catalog_hotels'; card: CatalogCard | NativeHotelCard } | { tool: 'catalog_restaurants' | 'catalog_places'; card: CatalogCard } =>
      x.tool === 'nearby_hotels' || x.tool === 'catalog_hotels' || x.tool === 'catalog_restaurants' || x.tool === 'catalog_places'
  );
  const compareItems = result.items
    .filter((x): x is { tool: 'compare_listings'; card: CatalogCard } => x.tool === 'compare_listings')
    .map(x => x.card);
  const otherItems = result.items.filter(
    x => !['nearby_hotels', 'catalog_hotels', 'catalog_restaurants', 'catalog_places', 'compare_listings','catalog_tours','catalog_tickets','travel_blogs','travel_bundle'].includes(x.tool)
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
      {bundleListings.length>0&&<div className="grid gap-3 sm:grid-cols-2">{bundleListings.map((item,idx)=>
        'placeId' in item?<NativeHotelCardView key={`bundle-native-${item.placeId}`} item={item} index={idx} busy={busy} ids={ids} onToggleId={onToggleId} onSend={onSend} onChoose={onChoose}/>
        :<CatalogCardView key={`bundle-catalog-${item.id}`} item={item} index={idx} busy={busy} ids={ids} onToggleId={onToggleId} onSend={onSend} onChoose={onChoose}/>)}
      </div>}
      {publishedItems.length>0&&<div className="grid gap-3 sm:grid-cols-2">{publishedItems.map(item=><article key={`${item.kind}-${item.id}`} className="rounded-xl border border-slate-200 bg-white p-3 text-sm space-y-2">
        <h3 className="font-bold">{item.kind==='tour'?'Tour':item.kind==='ticket'?'Vé tham quan':'Bài viết du lịch'}: {item.title}</h3>
        <p>{item.location}{item.durationDays!==null?` · ${item.durationDays} ngày`:''}</p>
        <p>{item.summary}</p>
        {item.priceVnd!==null&&<p className="font-semibold">Giá công bố: {money(item.priceVnd)}</p>}
        {item.rating!==null&&item.reviewCount!==null&&<p>Đánh giá {item.rating}/5 · {item.reviewCount} lượt</p>}
        <p className="text-xs text-slate-600">Giá và chỗ cần xác nhận lại trước khi đặt.</p>
        <Link to={item.href} className="underline">Xem chi tiết trên TravelGo</Link>
      </article>)}</div>}

      {compareItems.length > 0 && (
        <div role="region" aria-label="Bảng so sánh dịch vụ" tabIndex={0} className="overflow-x-auto rounded-xl border border-slate-200 bg-white p-3">
          <table className="min-w-[600px] w-full text-left text-sm [&_th]:px-3 [&_th]:py-2 [&_td]:px-3 [&_td]:py-2">
            <thead><tr><th>Dịch vụ</th><th>Giá từ</th><th>Tiện ích</th><th>Đánh giá</th><th>Phù hợp</th><th>Căn cứ và giới hạn</th></tr></thead>
            <tbody>
              {[...compareItems].sort((a,b)=>(a.decision?.rank??99)-(b.decision?.rank??99)).map(p => (
                <tr key={p.id}>
                  <td><Link to={p.href} className="underline">{p.name}</Link></td>
                  <td className="whitespace-nowrap">{money(p.priceFrom)}</td>
                  <td>{p.amenities.join(', ') || 'Chưa có'}</td>
                  <td>{p.reviewCount && p.reviewCount > 0 && p.rating !== null ? `${p.rating}/5 (${p.reviewCount})` : 'Chưa có'}</td>
                  <td>{p.decision?`${p.decision.score}/100 · hạng ${p.decision.rank}`:'Chưa đủ dữ liệu'}</td>
                  <td className="min-w-[240px]">
                    {p.decision?.strengths.map((reason,i)=><p key={`s-${i}`} className="text-sky-900">{reason}</p>)}
                    {p.decision?.limitations.map((reason,i)=><p key={`l-${i}`} className="text-amber-900">{reason}</p>)}
                    {p.reviewSummary&&<p className="text-xs text-slate-700">Nhận xét khách hàng: {p.reviewSummary}</p>}
                    {p.retrievalEvidence.map((reason,i)=><p key={`e-${i}`} className="text-xs text-slate-600">{reason}</p>)}
                  </td>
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
                <ItineraryDetailsView details={entry.card}/>
              </section>
            );
          case 'compare_itineraries':
            return (
              <section key={`options-${idx}`} aria-label="So sánh phương án lịch trình" className="rounded-xl border border-sky-200 bg-sky-50 p-3 text-sm space-y-3">
                <h4 className="font-bold text-sky-950">So sánh phương án · ngân sách nhóm {money(entry.card.budgetVnd)}</h4>
                <div className="grid gap-3 lg:grid-cols-3">
                  {[...entry.card.options].sort((a,b)=>a.rank-b.rank).map(option=><article key={option.mode} className="rounded-lg border border-slate-200 bg-white p-3 space-y-2">
                    <h5 className="font-semibold">{option.rank}. {option.mode==='ECONOMY'?'Tiết kiệm':option.mode==='BALANCED'?'Cân bằng':'Ưu tiên trải nghiệm'}</h5>
                    <p className="text-lg font-bold">{money(option.estimatedVnd)}</p>
                    {option.overBudgetVnd>0&&<p className="font-semibold text-amber-900">Vượt {money(option.overBudgetVnd)} · ngân sách chưa đổi</p>}
                    <p>Điểm phù hợp: {option.score}/100 · {option.daysCount} ngày · {option.sightseeingCount} lượt tham quan</p>
                    {option.hotel&&<p>Khách sạn: <Link to={`/places/${option.hotel.id}`} className="underline">{option.hotel.name}</Link></p>}
                    {option.routeKm!==null&&<p>Khoảng {option.routeKm.toFixed(1)} km đường chim bay giữa các điểm; chưa phải đường lái xe.</p>}
                    <ul className="list-disc pl-5 text-sky-950">{option.strengths.map((reason,i)=><li key={i}>{reason}</li>)}</ul>
                    <ul className="list-disc pl-5 text-amber-900">{option.limitations.map((reason,i)=><li key={i}>{reason}</li>)}</ul>
                    {option.assumptions.length>0&&<details><summary className="cursor-pointer">Giả định chi phí</summary><ul className="list-disc pl-5">{option.assumptions.map((assumption,i)=><li key={i}>{assumption}</li>)}</ul></details>}
                  </article>)}
                </div>
                <p className="text-xs text-slate-600">Ba bản dự toán từ Planner TravelGo; chưa lưu Trip, đặt dịch vụ hoặc xác minh giá và còn chỗ.</p>
              </section>
            );
          case 'replan_itinerary':
            return (
              <section key={`replan-${idx}`} aria-label="Điều chỉnh lịch trình" className="rounded-xl border border-slate-200 bg-white p-3 text-sm space-y-1">
                <h4 className="font-bold">Dự tính điều chỉnh ngày {entry.card.changedDay} (chưa lưu Trip)</h4>
                <p>Dự toán mới: {money(entry.card.estimatedVnd)} · Các ngày giữ nguyên: {entry.card.unchangedDays.join(', ') || 'Không có'}</p>
                {entry.card.details&&<ItineraryDetailsView details={entry.card.details}/>}
              </section>
            );
          default:
            return null;
        }
      })}
    </div>
  );
}
