import { removeLine, setLine, type Map as BaseMap } from '../maps/baseMap';

export type RoutePoint = [number, number]; // [lat, lon]
export type RouteLegMode = 'road' | 'sea_air';
export type RoutePath = {
  id: string;
  color: string;
  coords: RoutePoint[];
  width?: number;
  legModes?: RouteLegMode[];
};
const cache = new Map<string, RoutePoint[]>();

async function fetchRoadLeg(a: RoutePoint, b: RoutePoint, signal: AbortSignal): Promise<RoutePoint[] | null> {
  const key = `${a[0].toFixed(5)},${a[1].toFixed(5)}->${b[0].toFixed(5)},${b[1].toFixed(5)}`;
  const cached = cache.get(key);
  if (cached) return cached;

  const abort = new AbortController();
  const stop = () => abort.abort();
  signal.addEventListener('abort', stop);
  const timer = window.setTimeout(stop, 7000);
  try {
    const response = await fetch('/api/ai-local/route', {
      method: 'POST',
      signal: abort.signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: { lat: a[0], lon: a[1] },
        to: { lat: b[0], lon: b[1] },
        profile: 'car',
        locale: 'vi',
      }),
    });
    if (!response.ok) return null;
    const points = (await response.json()).data?.points;
    if (
      !Array.isArray(points) ||
      points.length < 2 ||
      !points.every(
        (p) =>
          Array.isArray(p) &&
          Number.isFinite(p[0]) &&
          Number.isFinite(p[1]) &&
          Math.abs(p[0]) <= 90 &&
          Math.abs(p[1]) <= 180
      )
    ) {
      return null;
    }
    if (cache.size >= 400) cache.delete(cache.keys().next().value!);
    cache.set(key, points);
    return points as RoutePoint[];
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', stop);
  }
}

/**
 * Vẽ ngay tuyến nối tạm thời và tự động thay thế từng chặng bằng đường bộ thực tế
 * từ backend `/api/ai-local/route` (GraphHopper / OSRM OpenStreetMap).
 */
export function drawRoutes(map: BaseMap, paths: RoutePath[], status?: (label: string) => void): () => void {
  const controller = new AbortController();
  const { signal } = controller;

  const layerIds: string[] = [];
  const jobs: Array<() => Promise<void>> = [];
  let failures = 0;

  for (const { id, color, coords, width = 4, legModes } of paths) {
    const legs: RoutePoint[][] = coords.slice(1).map((end, index) => [coords[index], end]);
    if (!legs.length) continue;

    const modes: RouteLegMode[] = legs.map((_, index) => legModes?.[index] || 'road');

    const drawRoadLeg = (legIndex: number) => {
      const pts = legs[legIndex];
      const haloId = `${id}-leg-${legIndex}-halo`;
      const lineId = `${id}-leg-${legIndex}`;
      if (!layerIds.includes(haloId)) layerIds.push(haloId);
      if (!layerIds.includes(lineId)) layerIds.push(lineId);

      setLine(map, haloId, pts, {
        'line-color': '#ffffff',
        'line-width': width + 2.5,
        'line-opacity': 0.85,
      });
      setLine(map, lineId, pts, {
        'line-color': color,
        'line-width': width,
        'line-opacity': 0.92,
      });
    };

    const drawSeaAirLeg = (legIndex: number) => {
      const pts = legs[legIndex];
      const haloId = `${id}-sea-${legIndex}-halo`;
      const lineId = `${id}-sea-${legIndex}`;
      if (!layerIds.includes(haloId)) layerIds.push(haloId);
      if (!layerIds.includes(lineId)) layerIds.push(lineId);

      setLine(map, haloId, pts, {
        'line-color': '#ffffff',
        'line-width': width + 2,
        'line-opacity': 0.75,
        'line-dasharray': [2.2, 2.2],
      });
      setLine(map, lineId, pts, {
        'line-color': color,
        'line-width': Math.max(2.5, width - 0.5),
        'line-opacity': 0.88,
        'line-dasharray': [2.2, 2.2],
      });
    };

    legs.forEach(([start, end], index) => {
      if (Math.abs(start[0] - end[0]) < 0.0001 && Math.abs(start[1] - end[1]) < 0.0001) return;
      if (modes[index] === 'sea_air') {
        drawSeaAirLeg(index);
        return;
      }
      drawRoadLeg(index);
      jobs.push(async () => {
        const points = await fetchRoadLeg(start, end, signal);
        if (signal.aborted) return;
        if (points) {
          legs[index] = points;
          drawRoadLeg(index);
        } else {
          failures++;
        }
      });
    });
  }

  status?.(jobs.length ? 'Đang tìm tuyến đường bộ thực tế…' : '');
  const worker = async () => {
    while (jobs.length && !signal.aborted) await jobs.shift()!();
  };
  if (jobs.length) {
    void Promise.all([worker(), worker(), worker()]).then(() => {
      if (!signal.aborted) {
        status?.(failures ? `${failures} chặng nối thẳng (đảo/không có đường bộ)` : 'Đường bộ thực tế');
      }
    });
  }

  return () => {
    controller.abort();
    for (const id of layerIds) {
      try {
        removeLine(map, id);
      } catch {
        // map may already be removed
      }
    }
  };
}
