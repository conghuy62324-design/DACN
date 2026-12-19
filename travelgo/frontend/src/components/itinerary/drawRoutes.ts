import { removeLine, setLine, type Map as BaseMap } from '../maps/baseMap';

type Point = [number, number]; // lat, lon
type Path = { id: string; color: string; coords: Point[] };
const cache = new Map<string, Point[]>();

async function road(a: Point, b: Point, signal: AbortSignal) {
  const key = JSON.stringify([a, b]);
  const cached = cache.get(key);
  if (cached) return cached;
  const pos = ([lat, lon]: Point) => ({ lat, lon });
  const abort = new AbortController();
  const stop = () => abort.abort();
  signal.addEventListener('abort', stop);
  const timer = window.setTimeout(stop, 5000);
  try {
    const response = await fetch('/api/ai-local/route', {
      method: 'POST', signal: abort.signal, headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: pos(a), to: pos(b), profile: 'car', locale: 'vi' }),
    });
    if (!response.ok) return null;
    const points = (await response.json()).data?.points;
    if (!Array.isArray(points) || points.length < 2 || !points.every(p =>
      Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]) &&
      Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180)) return null;
    if (cache.size >= 100) cache.delete(cache.keys().next().value!);
    cache.set(key, points);
    return points as Point[];
  } catch { return null; }
  finally { clearTimeout(timer); signal.removeEventListener('abort', stop); }
}

/** Show the direct path immediately. Replace it per leg as the local router responds. */
export function drawRoutes(map: BaseMap, paths: Path[], status?: (label: string) => void): () => void {
  const controller = new AbortController();
  const { signal } = controller;
  if (!map.isStyleLoaded() && !map.getStyle()?.layers?.length) {
    let cleanup: (() => void) | undefined;
    const ready = () => { cleanup = drawRoutes(map, paths, status); };
    map.once('style.load', ready);
    return () => { map.off('style.load', ready); cleanup?.(); };
  }
  const layers: string[] = [];
  const jobs: Array<() => Promise<void>> = [];
  let failures = 0;
  for (const { id, color, coords } of paths) {
    const legs = coords.slice(1).map((end, index) => [coords[index], end]);
    if (!legs.length) continue;
    const paint = { 'line-color': color, 'line-width': 4, 'line-opacity': 0.86 };
    const draw = () => setLine(map, id, legs.flat(), paint);
    layers.push(id);
    draw();
    legs.forEach(([start, end], index) => {
      if (start[0] === end[0] && start[1] === end[1]) return;
      jobs.push(async () => {
        const points = await road(start, end, signal);
        if (signal.aborted) return;
        if (points) { legs[index] = points; draw(); }
        else failures++;
      });
    });
  }
  status?.(jobs.length ? 'Đang tìm đường đi…' : '');
  const worker = async () => {
    while (jobs.length && !signal.aborted) await jobs.shift()!();
  };
  if (jobs.length) void Promise.all([worker(), worker(), worker()]).then(() => {
    if (!signal.aborted) status?.(failures ? failures + ' chặng nối thẳng do thiếu tuyến' : 'Đường bộ tham khảo');
  });
  return () => {
    controller.abort();
    for (const id of layers) removeLine(map, id);
  };
}
