/** Trình lập lịch dùng đường bộ. Máy chủ tìm đường giả chạy trong tiến trình; không dùng database. */
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { loadRoadTimes, resetRoadNetwork } from '../services/roadNetworkService.js';
import { TourPlannerService } from '../services/tourPlannerService.js';
import { plannedRoadTotals, renderPlanningSummary } from '../agent/planningIntelligence.js';
import { regroupDaysByRoad } from '../utils/roadDayGroups.js';
import { findRoute } from '../services/directionsService.js';
import { prepareTripSnapshot } from '../utils/tripSnapshot.js';
import { MOCK_PLACES } from '../utils/mockData.js';

const id = (n: number) => `${String(n).repeat(8)}-${String(n).repeat(4)}-4${String(n).repeat(3)}-8${String(n).repeat(3)}-${String(n).repeat(12)}`;
const place = (n: number, category: string, longitude: number) => ({ ...MOCK_PLACES[0], id: id(n), name: `Điểm ${n}`, category,
  latitude: 17, longitude, city: 'Đà Nẵng', province: 'Đà Nẵng', status: 'APPROVED', businessId: null, priceFrom: 100_000,
  openingHours: undefined, visitDurationMinutes: undefined }) as any;
// Theo đường chim bay: khách sạn(9) – 1 – 2 – 3 thẳng hàng. Con sông giữa khách sạn và 1 làm 3 thành điểm gần nhất theo đường bộ.
const catalog = [place(9, 'hotel', 108), place(1, 'attraction', 108.01), place(2, 'attraction', 108.02), place(3, 'attraction', 108.03)];
const MINUTES: Record<string, number> = { '9-3': 5, '3-2': 5, '2-1': 5, '9-1': 60, '9-2': 50, '1-2': 5, '2-3': 5, '3-1': 12, '1-3': 12, '1-9': 60, '2-9': 50, '3-9': 5 };
const at = (point: string) => ({ '108.00000': 9, '108.01000': 1, '108.02000': 2, '108.03000': 3 } as Record<string, number>)[point.split(',')[1]];

let mode: 'ok' | 'hang' | 'noMotorbike' = 'ok', hits = 0, profiles: string[] = [];
const server = http.createServer((req, res) => {
  hits++;
  const url = new URL(req.url!, 'http://x'), points = url.searchParams.getAll('point'), profile = url.searchParams.get('profile')!;
  profiles.push(profile);
  if (mode === 'hang') return;
  if (mode === 'noMotorbike' && profile === 'motorbike') { res.statusCode = 400; res.end(JSON.stringify({ message: "The requested profile 'motorbike' does not exist." })); return; }
  const minutes = MINUTES[`${at(points[0])}-${at(points[1])}`] ?? 7;
  res.end(JSON.stringify({ paths: [{ distance: minutes * 500, time: minutes * 60_000, points: { coordinates: [[108, 16], [108.01, 16]] }, instructions: [] }] }));
});
const input = (patch = {}) => ({ departureCity: 'Hà Nội', destinationCity: 'Đà Nẵng', startDate: '2028-03-01', endDate: '2028-03-01', adults: 2, children: 0,
  totalBudget: 10_000_000, preferences: [], mandatoryPlaceIds: catalog.map(p => p.id), pacing: 'balanced', transportation: 'motorbike', planningVersion: 'TIME_AWARE_V2', ...patch }) as any;
const visits = (plan: any) => plan.days[0].activities.filter((a: any) => a.category === 'sightseeing').map((a: any) => Number(a.placeId[0]));

let passed = 0;
async function test(name: string, run: () => Promise<void>) { resetRoadNetwork(); hits = 0; profiles = []; mode = 'ok'; await run(); passed++; console.log('PASS', name); }

async function main() {
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const live = String((server.address() as AddressInfo).port);
  process.env.HUGO_ROUTER_PORT = live;

  await test('orders visits by road time, not by straight line', async () => {
    const plan = await TourPlannerService.generatePersonalizedItinerary(input(), { catalog });
    assert.equal(visits(plan)[0], 3);
    const moves = plan.days[0].activities.filter((a: any) => a.transitBasis !== undefined && a.placeId);
    assert.ok(moves.length >= 3 && moves.every((a: any) => a.transitBasis === 'ROAD_NETWORK_ETA' && Number.isInteger(a.transitBeforeMeters)));
    assert.ok(profiles.every(p => p === 'motorbike'));
    assert.match(plan.summary, /đường bộ, chưa tính kẹt xe/);
    prepareTripSnapshot(JSON.parse(JSON.stringify(plan))); // lưu chuyến đi vẫn nhận các trường mới
  });
  await test('every visit leaves enough time for its road leg', async () => {
    const plan = await TourPlannerService.generatePersonalizedItinerary(input(), { catalog });
    const day = plan.days[0].activities as any[];
    day.forEach((a, i) => { if (i && a.transitBeforeMinutes !== undefined && a.category === 'sightseeing') assert.ok(a.startMinute - day[i - 1].endMinute >= a.transitBeforeMinutes); });
  });
  await test('dragged order is kept and still timed by road', async () => {
    const plan = await TourPlannerService.generatePersonalizedItinerary(input(), { catalog });
    const sights = (plan.days[0].activities as any[]).filter(a => a.category === 'sightseeing');
    const orderedIds = [...sights].reverse().map(a => a.id);
    const next = await TourPlannerService.replanItinerary(input(), plan, { dayNumber: 1, orderedIds } as any, { catalog });
    assert.deepEqual(visits(next), visits(plan).reverse());
    assert.ok((next.days[0].activities as any[]).some(a => a.transitBasis === 'ROAD_NETWORK_ETA'));
  });
  await test('router off falls back to the straight-line plan', async () => {
    process.env.HUGO_ROUTER_PORT = '1';
    const plan = await TourPlannerService.generatePersonalizedItinerary(input(), { catalog });
    process.env.HUGO_ROUTER_PORT = live;
    assert.equal(visits(plan)[0], 1);
    assert.ok((plan.days[0].activities as any[]).every(a => a.transitBasis !== 'ROAD_NETWORK_ETA' && a.transitBeforeMeters === undefined));
    assert.equal(plannedRoadTotals(plan), null);
    assert.match(renderPlanningSummary(plan), /đường chim bay/);
  });
  await test('slow router is abandoned in time and not waited for again', async () => {
    mode = 'hang';
    const started = Date.now();
    assert.equal(await loadRoadTimes(catalog, 'car', 300), undefined);
    assert.ok(Date.now() - started < 1500);
    const before = hits;
    assert.equal(await loadRoadTimes(catalog, 'car', 300), undefined);
    assert.equal(hits, before);
  });
  await test('legs are cached in both directions separately', async () => {
    const first = await loadRoadTimes(catalog, 'car');
    assert.equal(first!.leg(catalog[0], catalog[3])!.seconds, 300);
    assert.equal(first!.leg(catalog[0], catalog[1])!.seconds, 3600);
    const asked = hits;
    await loadRoadTimes(catalog, 'car');
    assert.equal(hits, asked);
    assert.equal(asked, 12);
  });
  await test('motorbike directions use car roads on an older router and say so', async () => {
    mode = 'noMotorbike';
    const route = await findRoute({ from: { lat: 17, lon: 108 }, to: { lat: 17, lon: 108.01 }, profile: 'motorbike' });
    assert.equal(route.profile, 'car');
    assert.deepEqual(profiles, ['motorbike', 'car']);
  });
  await test('far places are grouped into one day, near ones into another', async () => {
    // A,B ở gần khách sạn; C,D ở xa nhưng sát nhau. Cách chia ban đầu trộn gần với xa.
    const spot: Record<string, number> = { H: 0, A: 2, B: 3, C: 40, D: 42 };
    const roads = { leg: (a: any, b: any) => ({ meters: 1000, seconds: Math.abs(spot[a] - spot[b]) * 60 }) };
    const days = regroupDaysByRoad([['A', 'C'], ['B', 'D']], roads, 'H');
    assert.deepEqual(days.map(day => [...day].sort().join('')), ['AB', 'CD']);
    const broken = { leg: (a: any, b: any) => a === 'D' || b === 'D' ? undefined : roads.leg(a, b) };
    assert.deepEqual(regroupDaysByRoad([['A', 'C'], ['B', 'D']], broken, 'H'), [['A', 'C'], ['B', 'D']]);
  });
  await test('road totals are stated in the AI summary', async () => {
    const plan = await TourPlannerService.generatePersonalizedItinerary(input(), { catalog });
    const road = plannedRoadTotals(plan)!;
    assert.ok(road.meters > 0 && road.minutes > 0);
    assert.match(renderPlanningSummary(plan), /xếp theo đường đi thực tế/);
  });
  console.log(JSON.stringify({ suite: 'planner-roads', passed, failed: 0, database: 'NOT USED' }));
}
main().then(() => { server.closeAllConnections(); server.close(); process.exit(0); }, error => { console.error(error); process.exit(1); });
