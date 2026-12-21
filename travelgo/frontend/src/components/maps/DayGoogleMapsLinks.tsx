import React from 'react';
import { ExternalLink } from 'lucide-react';
import { googleMapsTripLinks, type TravelProfile } from '../../utils/roads';
import { stopNumbers, type MapStop } from './DayRouteMap';

interface Props { stops: MapStop[]; profile: TravelProfile; compact?: boolean }

/**
 * Mở cả ngày bằng Google Maps theo đúng thứ tự ★ → 1 → 2 … → ★.
 * Trên điện thoại Google chỉ nhận 3 điểm dừng một lần nên tự chia thành nhiều phần nối tiếp.
 */
export const DayGoogleMapsLinks: React.FC<Props> = ({ stops, profile, compact }) => {
  const links = googleMapsTripLinks(stops, profile);
  if (!links.length) return null;
  const numbers = stopNumbers(stops), label = (i: number) => (stops[i]?.kind === 'hotel' ? '★' : String(numbers.get(stops[i]?.id) ?? i));
  const base = compact ? 'text-[11px] px-2 py-1' : 'text-xs px-2.5 py-1.5';
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {links.map((link, i) => (
        <a key={link.url} href={link.url} target="_blank" rel="noreferrer"
          title={`Mở Google Maps: ${label(link.from)} → ${label(link.to)} theo đúng thứ tự trong lịch`}
          className={`inline-flex items-center gap-1 rounded-full border border-blue-200 bg-blue-50 font-bold text-blue-700 hover:bg-blue-100 ${base}`}>
          <ExternalLink className="h-3.5 w-3.5" />
          {links.length === 1 ? 'Mở cả ngày bằng Google Maps' : `Google Maps phần ${i + 1}: ${label(link.from)} → ${label(link.to)}`}
        </a>
      ))}
    </div>
  );
};
