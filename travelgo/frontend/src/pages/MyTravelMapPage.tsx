import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Check,
  Compass,
  Download,
  Heart,
  ListChecks,
  Map as MapIcon,
  MapPin,
  Palette,
  RotateCcw,
  Search,
  Settings2,
  Share2,
  Sparkles,
  X,
} from 'lucide-react';
import { VIETNAM_MAP_VIEWBOX, VIETNAM_PROVINCES, VietnamProvincePath, VietnamRegion } from '../constants/vietnamMapData';
import { TravelMapService } from '../services/communityService';
import { useAuth } from '../context/AuthContext';

type MapMode = '34' | '63';
type ViewTab = 'map' | 'list';

const COLOR_THEMES = [
  { name: 'Cam HuGo', hex: '#f97316', hover: '#fb923c' },
  { name: 'Xanh Ngọc', hex: '#10b981', hover: '#34d399' },
  { name: 'Xanh Biển', hex: '#2563eb', hover: '#60a5fa' },
  { name: 'San Hô', hex: '#f43f5e', hover: '#fb7185' },
  { name: 'Tím Mộng Mơ', hex: '#8b5cf6', hover: '#a78bfa' },
];

const LOCAL_KEY = 'hugo_my_travel_map_v1';

interface LogicalProvince {
  key: string; // province34Id in '34' mode, or id in '63' mode
  name: string;
  subLabel?: string;
  region: VietnamRegion;
  guideSlug?: string;
  memberIds: string[]; // all underlying 63-province ids
}

export const MyTravelMapPage: React.FC = () => {
  const { user } = useAuth();
  const svgRef = useRef<SVGSVGElement | null>(null);

  const [mode, setMode] = useState<MapMode>('34');
  const [viewTab, setViewTab] = useState<ViewTab>('map');
  const [visitedIds, setVisitedIds] = useState<string[]>([]); // stored as underlying 63-province ids
  const [wishlistIds, setWishlistIds] = useState<string[]>([]);
  const [notes, setNotes] = useState<Record<string, { year?: string; note?: string }>>({});
  const [mapColor, setMapColor] = useState<string>('#f97316');

  const [hoveredKey, setHoveredKey] = useState<string | null>(null);
  const [tooltipPos, setTooltipPos] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [selectedProvince, setSelectedProvince] = useState<LogicalProvince | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [searchList, setSearchList] = useState('');
  const [regionFilter, setRegionFilter] = useState<'ALL' | VietnamRegion>('ALL');
  const [toast, setToast] = useState('');
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved'>('idle');

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(''), 2800);
  };

  // Load saved travel map (localStorage immediately, then sync from PostgreSQL if logged in)
  useEffect(() => {
    window.scrollTo(0, 0);
    try {
      const raw = localStorage.getItem(LOCAL_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed.visitedProvinces)) setVisitedIds(parsed.visitedProvinces);
        if (Array.isArray(parsed.wishlistProvinces)) setWishlistIds(parsed.wishlistProvinces);
        if (parsed.notes && typeof parsed.notes === 'object') setNotes(parsed.notes);
        if (typeof parsed.mapColor === 'string') setMapColor(parsed.mapColor);
      }
    } catch {
      // ignore storage errors
    }

    if (user) {
      TravelMapService.load()
        .then((remote) => {
          if (remote.visitedProvinces.length || remote.wishlistProvinces.length || Object.keys(remote.notes || {}).length) {
            setVisitedIds(remote.visitedProvinces);
            setWishlistIds(remote.wishlistProvinces);
            setNotes(remote.notes || {});
            setMapColor(remote.mapColor || '#f97316');
          }
        })
        .catch(() => {});
    }
  }, [user?.id]);

  // Persist helper
  const persistState = (
    nextVisited: string[],
    nextWishlist: string[],
    nextNotes: Record<string, { year?: string; note?: string }>,
    nextColor: string
  ) => {
    const payload = {
      visitedProvinces: nextVisited,
      wishlistProvinces: nextWishlist,
      notes: nextNotes,
      mapColor: nextColor,
    };
    try {
      localStorage.setItem(LOCAL_KEY, JSON.stringify(payload));
    } catch {
      // ignore
    }
    if (user) {
      setSaveState('saving');
      TravelMapService.save(payload)
        .then(() => {
          setSaveState('saved');
          window.setTimeout(() => setSaveState('idle'), 1800);
        })
        .catch(() => setSaveState('idle'));
    }
  };

  // Build logical provinces for current mode ('34' or '63')
  const logicalProvinces = useMemo<LogicalProvince[]>(() => {
    if (mode === '63') {
      return VIETNAM_PROVINCES.map((p) => ({
        key: p.id,
        name: p.name63,
        region: p.region,
        guideSlug: p.guideSlug,
        memberIds: [p.id],
      })).sort((a, b) => a.name.localeCompare(b.name, 'vi'));
    }
    const grouped = new Map<string, VietnamProvincePath[]>();
    for (const p of VIETNAM_PROVINCES) {
      const list = grouped.get(p.province34Id) || [];
      list.push(p);
      grouped.set(p.province34Id, list);
    }
    return [...grouped.entries()]
      .map(([p34Id, list]) => {
        const legacy = list.map((x) => x.name63).filter((n) => n !== list[0].province34Name);
        return {
          key: p34Id,
          name: list[0].province34Name,
          subLabel: legacy.length ? `Gồm: ${list.map((x) => x.name63).join(', ')}` : undefined,
          region: list[0].region,
          guideSlug: list.find((x) => x.guideSlug)?.guideSlug,
          memberIds: list.map((x) => x.id),
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name, 'vi'));
  }, [mode]);

  const provinceByKey = useMemo(() => {
    const m = new Map<string, LogicalProvince>();
    logicalProvinces.forEach((lp) => m.set(lp.key, lp));
    return m;
  }, [logicalProvinces]);

  const visitedSet = useMemo(() => new Set(visitedIds), [visitedIds]);
  const wishlistSet = useMemo(() => new Set(wishlistIds), [wishlistIds]);

  const isLogicalVisited = (lp: LogicalProvince) => lp.memberIds.some((id) => visitedSet.has(id));
  const isLogicalWishlist = (lp: LogicalProvince) =>
    !isLogicalVisited(lp) && lp.memberIds.some((id) => wishlistSet.has(id));

  const visitedCount = useMemo(
    () => logicalProvinces.filter((lp) => isLogicalVisited(lp)).length,
    [logicalProvinces, visitedSet]
  );
  const totalCount = logicalProvinces.length; // 34 or 63
  const percentage = ((visitedCount / Math.max(1, totalCount)) * 100).toFixed(2);

  const toggleProvinceVisited = (lp: LogicalProvince, selectAfter = true) => {
    const currentlyVisited = isLogicalVisited(lp);
    const nextVisited = currentlyVisited
      ? visitedIds.filter((id) => !lp.memberIds.includes(id))
      : [...new Set([...visitedIds, ...lp.memberIds])];
    const nextWishlist = currentlyVisited
      ? wishlistIds
      : wishlistIds.filter((id) => !lp.memberIds.includes(id));

    setVisitedIds(nextVisited);
    setWishlistIds(nextWishlist);
    if (selectAfter) setSelectedProvince(lp);
    persistState(nextVisited, nextWishlist, notes, mapColor);
  };

  const toggleProvinceWishlist = (lp: LogicalProvince) => {
    const currentlyWish = isLogicalWishlist(lp);
    const nextVisited = visitedIds.filter((id) => !lp.memberIds.includes(id));
    const nextWishlist = currentlyWish
      ? wishlistIds.filter((id) => !lp.memberIds.includes(id))
      : [...new Set([...wishlistIds, ...lp.memberIds])];

    setVisitedIds(nextVisited);
    setWishlistIds(nextWishlist);
    persistState(nextVisited, nextWishlist, notes, mapColor);
  };

  const updateNote = (lp: LogicalProvince, field: 'year' | 'note', value: string) => {
    const primaryId = lp.memberIds[0];
    const nextNotes = {
      ...notes,
      [primaryId]: { ...(notes[primaryId] || {}), [field]: value },
    };
    setNotes(nextNotes);
    persistState(visitedIds, wishlistIds, nextNotes, mapColor);
  };

  const handleThemeChange = (hex: string) => {
    setMapColor(hex);
    persistState(visitedIds, wishlistIds, notes, hex);
  };

  const handleResetMap = () => {
    if (!window.confirm('Bạn muốn xóa toàn bộ tỉnh thành đã đánh dấu trên bản đồ?')) return;
    setVisitedIds([]);
    setWishlistIds([]);
    setNotes({});
    setSelectedProvince(null);
    persistState([], [], {}, mapColor);
    showToast('Đã làm mới bản đồ của bạn.');
  };

  // Download map as crisp PNG image!
  const handleDownloadPng = () => {
    const svgEl = svgRef.current;
    if (!svgEl) return;
    const serializer = new XMLSerializer();
    const cloned = svgEl.cloneNode(true) as SVGSVGElement;
    cloned.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    cloned.setAttribute('width', '900');
    cloned.setAttribute('height', '1140');
    const svgString = serializer.serializeToString(cloned);
    const svgBlob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = 1080;
      canvas.height = 1320;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        // Header banner in exported PNG
        ctx.fillStyle = '#0f172a';
        ctx.font = 'bold 34px system-ui, sans-serif';
        ctx.fillText(`MY TRAVEL MAP – ${user?.fullName || 'HUGO TRAVEL'}`, 60, 74);

        ctx.fillStyle = mapColor;
        ctx.font = 'bold 26px system-ui, sans-serif';
        ctx.fillText(`Đã khám phá ${visitedCount}/${totalCount} tỉnh thành (${percentage}% Việt Nam)`, 60, 118);

        ctx.drawImage(img, 90, 145, 900, 1135);

        ctx.fillStyle = '#64748b';
        ctx.font = '18px system-ui, sans-serif';
        ctx.fillText('Tạo bởi HuGo Travel · My Travel Map Việt Nam', 60, 1295);

        const pngUrl = canvas.toDataURL('image/png');
        const a = document.createElement('a');
        a.href = pngUrl;
        a.download = `my-travel-map-${mode}-tinh-thanh.png`;
        a.click();
      }
      URL.revokeObjectURL(url);
      showToast('Đã tải xuống ảnh bản đồ PNG!');
    };
    img.src = url;
  };

  const handleShare = () => {
    const names = logicalProvinces
      .filter((lp) => isLogicalVisited(lp))
      .map((lp) => lp.name)
      .slice(0, 8)
      .join(', ');
    const shareText = `Mình đã check-in ${visitedCount}/${totalCount} tỉnh thành (${percentage}% Việt Nam) trên HuGo Travel Map${
      names ? `: ${names}${visitedCount > 8 ? '...' : ''}` : ''
    }! ${window.location.href}`;
    navigator.clipboard?.writeText(shareText).catch(() => {});
    showToast('Đã sao chép thành tích & đường dẫn chia sẻ!');
  };

  const hoveredProvince = hoveredKey ? provinceByKey.get(hoveredKey) : null;
  const activeTheme = COLOR_THEMES.find((c) => c.hex === mapColor) || COLOR_THEMES[0];

  const filteredList = useMemo(() => {
    const q = searchList.trim().toLowerCase();
    return logicalProvinces.filter((lp) => {
      if (regionFilter !== 'ALL' && lp.region !== regionFilter) return false;
      if (!q) return true;
      return lp.name.toLowerCase().includes(q) || (lp.subLabel || '').toLowerCase().includes(q);
    });
  }, [logicalProvinces, searchList, regionFilter]);

  const userInitial = (user?.fullName || 'H').trim().split(/\s+/).slice(-1)[0]?.charAt(0).toUpperCase() || 'H';

  return (
    <div className="min-h-screen bg-white pb-16">
      {/* TOP BAR (Matching Gody Image 4!) */}
      <div className="border-b border-slate-100 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6 lg:px-8">
          {/* User Identity */}
          <div className="flex items-center gap-3">
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-gradient-to-br from-blue-400 to-blue-600 text-base font-extrabold text-white shadow-sm">
              {userInitial}
            </span>
            <div>
              <p className="text-base font-extrabold text-slate-900">
                {user?.fullName || 'Khách du lịch HuGo'}
              </p>
              <p className="text-xs text-slate-500">
                {saveState === 'saving'
                  ? 'Đang lưu lên hệ thống...'
                  : saveState === 'saved'
                    ? '✓ Đã đồng bộ vào tài khoản'
                    : 'Bấm trực tiếp vào tỉnh thành trên bản đồ để đánh dấu'}
              </p>
            </div>
          </div>

          {/* Center Progress Counter Pill (Exact Gody Image 4 Style!) */}
          <div className="flex items-center divide-x divide-orange-200 rounded-2xl border border-orange-200 bg-orange-50/70 px-6 py-2.5 shadow-2xs">
            <div className="pr-5 text-center">
              <p className="text-2xl font-black leading-none" style={{ color: mapColor }}>
                {visitedCount}/{totalCount}
              </p>
              <p className="mt-1 text-xs font-medium text-slate-500">Tỉnh thành</p>
            </div>
            <div className="pl-5 text-center">
              <p className="text-2xl font-black leading-none" style={{ color: mapColor }}>
                {percentage} %
              </p>
              <p className="mt-1 text-xs font-medium text-slate-500">Việt Nam</p>
            </div>
          </div>

          {/* Top-right Export & Share buttons (Exact Gody Image 4!) */}
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={handleDownloadPng}
              className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm transition-colors hover:bg-emerald-700 cursor-pointer"
            >
              <Download className="h-4 w-4" />
              Tải map
            </button>
            <button
              type="button"
              onClick={handleShare}
              className="inline-flex items-center gap-1.5 rounded-full bg-blue-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm transition-colors hover:bg-blue-700 cursor-pointer"
            >
              <Share2 className="h-4 w-4" />
              Chia sẻ
            </button>
          </div>
        </div>
      </div>

      {toast && (
        <div className="fixed right-6 bottom-6 z-50 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white shadow-lg">
          {toast}
        </div>
      )}

      {/* MAIN MAP WORKSPACE */}
      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8">
        {viewTab === 'map' ? (
          <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[1fr_320px]">
            {/* INTERACTIVE VIETNAM SVG MAP */}
            <div
              className="relative flex min-h-[580px] flex-col items-center justify-center rounded-3xl border border-slate-100 bg-gradient-to-b from-slate-50/50 to-white p-4 sm:p-6"
              onMouseMove={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                setTooltipPos({ x: e.clientX - rect.left, y: e.clientY - rect.top });
              }}
            >
              {/* Map legend */}
              <div className="mb-2 flex flex-wrap items-center justify-center gap-4 text-xs font-semibold text-slate-600">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-3.5 w-3.5 rounded-sm" style={{ backgroundColor: mapColor }} />
                  Đã đặt chân ({visitedCount})
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-3.5 w-3.5 rounded-sm bg-amber-300" />
                  Muốn đi ({logicalProvinces.filter((lp) => isLogicalWishlist(lp)).length})
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-3.5 w-3.5 rounded-sm bg-slate-300" />
                  Chưa đi ({totalCount - visitedCount - logicalProvinces.filter((lp) => isLogicalWishlist(lp)).length})
                </span>
              </div>

              <svg
                ref={svgRef}
                viewBox={VIETNAM_MAP_VIEWBOX}
                className="h-[580px] w-full max-w-[540px] select-none sm:h-[660px]"
                role="img"
                aria-label={`Bản đồ Việt Nam ${totalCount} tỉnh thành`}
              >
                {/* All 63 province polygons (grouped seamlessly when mode === '34') */}
                <g>
                  {VIETNAM_PROVINCES.map((prov) => {
                    const logicalKey = mode === '34' ? prov.province34Id : prov.id;
                    const lp = provinceByKey.get(logicalKey)!;
                    const visited = isLogicalVisited(lp);
                    const wishlist = isLogicalWishlist(lp);
                    const isHovered = hoveredKey === logicalKey;
                    const isSelected = selectedProvince?.key === logicalKey;

                    const fill = visited
                      ? mapColor
                      : wishlist
                        ? '#fcd34d'
                        : isHovered
                          ? activeTheme.hover
                          : '#a3a8b0';

                    return (
                      <path
                        key={prov.id}
                        d={prov.d}
                        fill={fill}
                        fillOpacity={isHovered && visited ? 0.88 : 1}
                        stroke={isSelected ? '#0f172a' : '#ffffff'}
                        strokeWidth={isSelected ? 1.8 : 0.85}
                        strokeLinejoin="round"
                        className="cursor-pointer transition-colors duration-150"
                        onMouseEnter={() => setHoveredKey(logicalKey)}
                        onMouseLeave={() => setHoveredKey((cur) => (cur === logicalKey ? null : cur))}
                        onClick={() => toggleProvinceVisited(lp, true)}
                      >
                        <title>{lp.name}</title>
                      </path>
                    );
                  })}
                </g>

                {/* Quần đảo Hoàng Sa (Việt Nam) */}
                <g className="pointer-events-none">
                  <circle cx="468" cy="378" r="3" fill="#94a3b8" />
                  <circle cx="480" cy="370" r="2.5" fill="#94a3b8" />
                  <circle cx="492" cy="382" r="2" fill="#94a3b8" />
                  <circle cx="475" cy="390" r="2.2" fill="#94a3b8" />
                  <circle cx="498" cy="373" r="1.8" fill="#94a3b8" />
                  <circle cx="462" cy="386" r="1.8" fill="#94a3b8" />
                  <text
                    x="480"
                    y="409"
                    textAnchor="middle"
                    fontSize="10"
                    fontWeight="700"
                    fill="#334155"
                    letterSpacing="0.3"
                  >
                    QUẦN ĐẢO HOÀNG SA
                  </text>
                  <text x="480" y="422" textAnchor="middle" fontSize="9" fontWeight="600" fill="#64748b">
                    (VIỆT NAM)
                  </text>
                </g>

                {/* Quần đảo Trường Sa (Việt Nam) */}
                <g className="pointer-events-none">
                  <circle cx="515" cy="610" r="2.6" fill="#94a3b8" />
                  <circle cx="534" cy="602" r="2.4" fill="#94a3b8" />
                  <circle cx="552" cy="615" r="2.2" fill="#94a3b8" />
                  <circle cx="526" cy="628" r="2.5" fill="#94a3b8" />
                  <circle cx="545" cy="638" r="2.1" fill="#94a3b8" />
                  <circle cx="566" cy="628" r="2" fill="#94a3b8" />
                  <circle cx="510" cy="645" r="1.9" fill="#94a3b8" />
                  <circle cx="536" cy="656" r="2.2" fill="#94a3b8" />
                  <circle cx="558" cy="652" r="1.8" fill="#94a3b8" />
                  <circle cx="576" cy="644" r="1.8" fill="#94a3b8" />
                  <text
                    x="542"
                    y="678"
                    textAnchor="middle"
                    fontSize="10"
                    fontWeight="700"
                    fill="#334155"
                    letterSpacing="0.3"
                  >
                    QUẦN ĐẢO TRƯỜNG SA
                  </text>
                  <text x="542" y="691" textAnchor="middle" fontSize="9" fontWeight="600" fill="#64748b">
                    (VIỆT NAM)
                  </text>
                </g>
              </svg>

              {/* Floating Hover Tooltip */}
              {hoveredProvince && (
                <div
                  className="pointer-events-none absolute z-20 rounded-xl border border-slate-200 bg-white/95 px-3.5 py-2 shadow-lg backdrop-blur-xs"
                  style={{
                    left: Math.min(Math.max(16, tooltipPos.x + 16), 360),
                    top: Math.max(16, tooltipPos.y - 12),
                  }}
                >
                  <p className="text-sm font-extrabold text-slate-900">{hoveredProvince.name}</p>
                  <p className="text-[11px] text-slate-500">
                    {hoveredProvince.region} ·{' '}
                    {isLogicalVisited(hoveredProvince)
                      ? '✓ Đã đặt chân'
                      : isLogicalWishlist(hoveredProvince)
                        ? '★ Muốn đi'
                        : 'Bấm để đánh dấu đã đi'}
                  </p>
                  {hoveredProvince.subLabel && (
                    <p className="mt-0.5 text-[10px] text-slate-400">{hoveredProvince.subLabel}</p>
                  )}
                </div>
              )}
            </div>

            {/* RIGHT SIDEBAR: Selected Province Inspector & Regional Progress */}
            <aside className="space-y-5">
              {/* Selected Province Detail & Memory Card */}
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                {selectedProvince ? (
                  <div className="space-y-4">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="text-[11px] font-bold uppercase tracking-wider text-orange-600">
                          {selectedProvince.region}
                        </span>
                        <h2 className="text-xl font-extrabold text-slate-900">{selectedProvince.name}</h2>
                        {selectedProvince.subLabel && (
                          <p className="mt-0.5 text-xs text-slate-500">{selectedProvince.subLabel}</p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelectedProvince(null)}
                        className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 cursor-pointer"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => toggleProvinceVisited(selectedProvince, true)}
                        className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition-colors cursor-pointer ${
                          isLogicalVisited(selectedProvince)
                            ? 'text-white shadow-xs'
                            : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                        }`}
                        style={isLogicalVisited(selectedProvince) ? { backgroundColor: mapColor } : undefined}
                      >
                        <Check className="h-3.5 w-3.5" />
                        {isLogicalVisited(selectedProvince) ? 'Đã đi ✓' : 'Đánh dấu đã đi'}
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleProvinceWishlist(selectedProvince)}
                        className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition-colors cursor-pointer ${
                          isLogicalWishlist(selectedProvince)
                            ? 'bg-amber-400 text-slate-900'
                            : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-amber-50'
                        }`}
                      >
                        <Heart className="h-3.5 w-3.5" />
                        Muốn đi
                      </button>
                    </div>

                    <div className="space-y-2.5 border-t border-slate-100 pt-3">
                      <label className="block">
                        <span className="mb-1 block text-xs font-bold text-slate-700">Năm ghé thăm</span>
                        <input
                          type="text"
                          value={notes[selectedProvince.memberIds[0]]?.year || ''}
                          onChange={(e) => updateNote(selectedProvince, 'year', e.target.value)}
                          placeholder="VD: 2025, 2026..."
                          className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-xs focus:border-orange-400 focus:outline-none"
                        />
                      </label>
                      <label className="block">
                        <span className="mb-1 block text-xs font-bold text-slate-700">Kỷ niệm chuyến đi</span>
                        <textarea
                          rows={3}
                          value={notes[selectedProvince.memberIds[0]]?.note || ''}
                          onChange={(e) => updateNote(selectedProvince, 'note', e.target.value)}
                          placeholder="Ghi lại món ăn ngon, khách sạn hay kỷ niệm đáng nhớ tại đây..."
                          className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs focus:border-orange-400 focus:outline-none"
                        />
                      </label>
                    </div>

                    {selectedProvince.guideSlug && (
                      <Link
                        to={`/destinations/${selectedProvince.guideSlug}`}
                        className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white hover:bg-slate-800 transition-colors"
                      >
                        <Compass className="h-3.5 w-3.5 text-orange-400" />
                        Xem cẩm nang &amp; khách sạn {selectedProvince.name}
                      </Link>
                    )}
                  </div>
                ) : (
                  <div className="space-y-2 text-center py-3">
                    <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl bg-orange-50 text-orange-600">
                      <MapPin className="h-5 w-5" />
                    </div>
                    <h2 className="text-sm font-extrabold text-slate-900">Chọn một tỉnh thành trên bản đồ</h2>
                    <p className="text-xs leading-relaxed text-slate-500">
                      Click trực tiếp vào bất kỳ tỉnh thành nào để tô màu đã đặt chân, thêm vào danh sách muốn đi hoặc ghi chú kỷ niệm chuyến đi của bạn!
                    </p>
                  </div>
                )}
              </div>

              {/* Regional Breakdown Progress */}
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3.5">
                <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-1.5">
                  <Sparkles className="h-4 w-4 text-orange-500" />
                  Hành trình theo 3 miền
                </h3>
                {(['Miền Bắc', 'Miền Trung', 'Miền Nam'] as VietnamRegion[]).map((reg) => {
                  const totalReg = logicalProvinces.filter((lp) => lp.region === reg).length;
                  const doneReg = logicalProvinces.filter((lp) => lp.region === reg && isLogicalVisited(lp)).length;
                  const pct = Math.round((doneReg / Math.max(1, totalReg)) * 100);
                  return (
                    <div key={reg}>
                      <div className="flex items-center justify-between text-xs font-semibold">
                        <span className="text-slate-700">{reg}</span>
                        <span className="text-slate-900">
                          {doneReg}/{totalReg} ({pct}%)
                        </span>
                      </div>
                      <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{ width: `${pct}%`, backgroundColor: mapColor }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Quick Theme Color Swatches */}
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                  <Palette className="h-3.5 w-3.5" /> Màu tô bản đồ
                </h3>
                <div className="mt-3 flex flex-wrap gap-2">
                  {COLOR_THEMES.map((c) => (
                    <button
                      key={c.hex}
                      type="button"
                      onClick={() => handleThemeChange(c.hex)}
                      title={c.name}
                      className={`h-8 w-8 rounded-full border-2 transition-transform hover:scale-110 cursor-pointer ${
                        mapColor === c.hex ? 'border-slate-900 ring-2 ring-slate-200 scale-110' : 'border-white shadow'
                      }`}
                      style={{ backgroundColor: c.hex }}
                    />
                  ))}
                </div>
              </div>
            </aside>
          </div>
        ) : (
          /* LIST CHECKLIST TAB: Super fast bulk selection by province name & region */
          <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-2">
                {(['ALL', 'Miền Bắc', 'Miền Trung', 'Miền Nam'] as const).map((reg) => (
                  <button
                    key={reg}
                    type="button"
                    onClick={() => setRegionFilter(reg)}
                    className={`rounded-full px-4 py-1.5 text-xs font-bold cursor-pointer ${
                      regionFilter === reg
                        ? 'bg-orange-500 text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {reg === 'ALL' ? `Tất cả (${totalCount})` : reg}
                  </button>
                ))}
              </div>
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={searchList}
                  onChange={(e) => setSearchList(e.target.value)}
                  placeholder="Tìm tên tỉnh thành..."
                  className="w-60 rounded-full border border-slate-300 py-1.5 pr-3 pl-9 text-xs focus:border-orange-400 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
              {filteredList.map((lp) => {
                const visited = isLogicalVisited(lp);
                return (
                  <button
                    key={lp.key}
                    type="button"
                    onClick={() => toggleProvinceVisited(lp, false)}
                    className={`flex items-center justify-between rounded-xl border p-3 text-left transition-all cursor-pointer ${
                      visited
                        ? 'border-orange-300 bg-orange-50/70 shadow-2xs'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <div className="min-w-0 pr-2">
                      <p className="truncate text-sm font-bold text-slate-900">{lp.name}</p>
                      <p className="truncate text-[11px] text-slate-500">{lp.subLabel || lp.region}</p>
                    </div>
                    <span
                      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border ${
                        visited ? 'border-transparent text-white' : 'border-slate-300 bg-white'
                      }`}
                      style={visited ? { backgroundColor: mapColor } : undefined}
                    >
                      {visited && <Check className="h-3.5 w-3.5" />}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* BOTTOM CONTROL BAR (Matching Gody Image 4!) */}
        <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 pt-5">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => setViewTab('map')}
              className={`inline-flex items-center gap-2 rounded-xl px-6 py-3 text-sm font-extrabold transition-all cursor-pointer ${
                viewTab === 'map'
                  ? 'bg-orange-500 text-white shadow-sm'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              <MapIcon className="h-4 w-4" />
              Bản đồ Việt Nam
            </button>
            <button
              type="button"
              onClick={() => setViewTab('list')}
              className={`inline-flex items-center gap-2 rounded-xl px-6 py-3 text-sm font-extrabold transition-all cursor-pointer ${
                viewTab === 'list'
                  ? 'bg-orange-500 text-white shadow-sm'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              <ListChecks className="h-4 w-4" />
              Danh sách tỉnh thành
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => {
                setSelectedProvince(null);
                setMode((m) => (m === '34' ? '63' : '34'));
              }}
              className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm transition-colors hover:bg-blue-700 cursor-pointer"
            >
              <Palette className="h-4 w-4" />
              {mode === '34' ? 'Bản 63 tỉnh thành' : 'Bản 34 tỉnh thành'}
            </button>

            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-5 py-2.5 text-sm font-bold text-slate-700 transition-colors hover:bg-slate-100 cursor-pointer"
            >
              <Settings2 className="h-4 w-4" />
              Cập nhật bản đồ của bạn
            </button>
          </div>
        </div>
      </div>

      {/* UPDATE MAP MODAL */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => setDrawerOpen(false)}
        >
          <div
            className="max-h-[85vh] w-full max-w-2xl overflow-hidden rounded-3xl bg-white shadow-2xl flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
              <div>
                <h2 className="text-lg font-extrabold text-slate-900">
                  Cập nhật bản đồ của bạn ({visitedCount}/{totalCount} tỉnh thành)
                </h2>
                <p className="text-xs text-slate-500">Chọn nhanh các tỉnh thành bạn đã từng ghé thăm</p>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-5">
              {(['Miền Bắc', 'Miền Trung', 'Miền Nam'] as VietnamRegion[]).map((reg) => {
                const group = logicalProvinces.filter((lp) => lp.region === reg);
                return (
                  <div key={reg}>
                    <h3 className="mb-2.5 text-xs font-extrabold uppercase tracking-wider text-slate-500">
                      {reg} ({group.filter((lp) => isLogicalVisited(lp)).length}/{group.length})
                    </h3>
                    <div className="flex flex-wrap gap-2">
                      {group.map((lp) => {
                        const visited = isLogicalVisited(lp);
                        return (
                          <button
                            key={lp.key}
                            type="button"
                            onClick={() => toggleProvinceVisited(lp, false)}
                            className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                              visited
                                ? 'text-white shadow-2xs'
                                : 'border border-slate-200 bg-white text-slate-700 hover:border-orange-300'
                            }`}
                            style={visited ? { backgroundColor: mapColor } : undefined}
                          >
                            {visited ? '✓ ' : ''}
                            {lp.name}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex items-center justify-between border-t border-slate-100 bg-slate-50 px-6 py-4">
              <button
                type="button"
                onClick={handleResetMap}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-white px-4 py-2 text-xs font-bold text-rose-600 hover:bg-rose-50 cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Đặt lại bản đồ
              </button>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="rounded-xl bg-orange-500 px-6 py-2 text-xs font-bold text-white hover:bg-orange-600 cursor-pointer"
              >
                Hoàn tất
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
