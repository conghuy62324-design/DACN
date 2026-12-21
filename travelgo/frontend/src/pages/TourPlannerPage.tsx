import React, { useEffect, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowLeftRight,
  Bookmark,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  PenLine,
  SlidersHorizontal,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { LocationCombobox } from '../components/common/LocationCombobox';
import { ItineraryExportModal } from '../components/common/ItineraryExportModal';
import { GodyPlannerSplitView, recalculateDaySchedule } from '../components/planner/GodyPlannerSplitView';
import { TourService } from '../services/tourService';
import { TripService } from '../services/tripService';
import { PlaceService } from '../services/placeService';
import { GeneratedItinerary, ItineraryDay, Place, PlannerInput, TourPackage } from '../types';
import { useAuth } from '../context/AuthContext';
import { PREFERENCE_OPTIONS } from '../constants/travelPreferences';
import { initialPlannerModes, PLANNER_TRANSPORT_OPTIONS, validatePlannerModes } from '../utils/plannerModes';
import { fromGeneratedItinerary } from '../utils/itineraryExport';

const DEFAULT_AI_BUDGET_VND = 15000000;

function computeDaysBetween(startIso: string, endIso: string): number {
  const s = Date.parse(startIso);
  const e = Date.parse(endIso);
  if (!Number.isFinite(s) || !Number.isFinite(e) || e < s) return 3;
  return Math.max(1, Math.min(10, Math.round((e - s) / 86400000) + 1));
}

export const TourPlannerPage: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user, loading: authLoading } = useAuth();
  const templateTour = (location.state as any)?.templateTour as TourPackage | undefined;
  const mandatoryPlaceId = searchParams.get('mandatoryPlaceId');

  // Minimal Gody-style Form State (no totalBudget input!)
  const [departureCity, setDepartureCity] = useState(templateTour?.departureCity || 'Hà Nội');
  const [destinationCity, setDestinationCity] = useState(templateTour?.destinationCity || 'Nha Trang');
  const [startDate, setStartDate] = useState('2026-12-17');
  const [endDate, setEndDate] = useState('2026-12-20');
  const [showAdvanced, setShowAdvanced] = useState(false);

  // Optional Advanced Preferences (hidden cleanly inside accordion)
  const [adults, setAdults] = useState(2);
  const [children, setChildren] = useState(0);
  const [transportation, setTransportation] = useState<unknown>(() => initialPlannerModes(templateTour).transportation);
  const [pacing, setPacing] = useState<unknown>(() => initialPlannerModes(templateTour).pacing);
  const [preferences, setPreferences] = useState<string[]>([]);
  const modeSelection = validatePlannerModes(pacing, transportation, 'TIME_AWARE_V2');

  // Generation & Result State
  const [isGenerating, setIsGenerating] = useState(false);
  const [itinerary, setItinerary] = useState<GeneratedItinerary | null>(null);
  const [catalogPlaces, setCatalogPlaces] = useState<Place[]>([]);
  const [isSavingTrip, setIsSavingTrip] = useState(false);
  const [saveSuccessMessage, setSaveSuccessMessage] = useState<string | null>(null);
  const [showExportModal, setShowExportModal] = useState(false);
  const [mandatoryPlace, setMandatoryPlace] = useState<Place | null>(null);
  const [mandatoryPlaceLoading, setMandatoryPlaceLoading] = useState(Boolean(mandatoryPlaceId));
  const [mandatoryPlaceError, setMandatoryPlaceError] = useState<string | null>(null);
  const [generationError, setGenerationError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  // Load mandatory place if navigated from a Place detail page
  useEffect(() => {
    let active = true;
    if (!mandatoryPlaceId) {
      setMandatoryPlace(null);
      setMandatoryPlaceError(null);
      setMandatoryPlaceLoading(false);
      return () => { active = false; };
    }
    if (authLoading) return () => { active = false; };
    if (!user) {
      navigate('/login', {
        replace: true,
        state: { from: `/tour-planner?mandatoryPlaceId=${encodeURIComponent(mandatoryPlaceId)}` },
      });
      return () => { active = false; };
    }
    setMandatoryPlaceLoading(true);
    setMandatoryPlaceError(null);
    PlaceService.getPlaceById(mandatoryPlaceId)
      .then((place) => {
        if (!active) return;
        setMandatoryPlace(place);
        setDestinationCity(place.city || place.province);
      })
      .catch((error: any) => {
        if (!active) return;
        setMandatoryPlace(null);
        setMandatoryPlaceError(error?.response?.data?.message || 'Không thể tải địa điểm đã chọn.');
      })
      .finally(() => {
        if (active) setMandatoryPlaceLoading(false);
      });
    return () => { active = false; };
  }, [mandatoryPlaceId, authLoading, user, navigate]);

  // Load real famous places, restaurants & hotels in destinationCity whenever itinerary is active
  useEffect(() => {
    const city = itinerary?.destinationCity;
    if (!city) return;
    let active = true;
    Promise.all([
      PlaceService.getPage({ city, category: 'attraction', limit: 50 }).catch(() => ({ items: [] as Place[] })),
      PlaceService.getPage({ city, category: 'restaurant', limit: 50 }).catch(() => ({ items: [] as Place[] })),
      PlaceService.getPage({ city, category: 'hotel', limit: 50 }).catch(() => ({ items: [] as Place[] })),
    ])
      .then(([attractions, restaurants, hotels]) => {
        if (!active) return;
        const merged = [...attractions.items, ...restaurants.items, ...hotels.items];
        const seen = new Set<string>();
        setCatalogPlaces(merged.filter((p) => (seen.has(p.id) ? false : (seen.add(p.id), true))));
      })
      .catch(() => {
        if (active) setCatalogPlaces([]);
      });
    return () => {
      active = false;
    };
  }, [itinerary?.destinationCity]);

  const removeMandatoryPlace = () => {
    const next = new URLSearchParams(searchParams);
    next.delete('mandatoryPlaceId');
    setSearchParams(next, { replace: true });
    setMandatoryPlace(null);
    setMandatoryPlaceError(null);
  };

  const togglePreference = (id: string) => {
    setPreferences((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  };

  const swapCities = () => {
    const prevDep = departureCity;
    setDepartureCity(destinationCity);
    setDestinationCity(prevDep);
  };

  // Option A: Let HuGo AI generate full itinerary with real famous spots & restaurants
  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!destinationCity || destinationCity === 'all') {
      setGenerationError('Vui lòng chọn điểm đến bạn muốn đi.');
      return;
    }
    if (modeSelection.valid === false) {
      setGenerationError(modeSelection.message);
      return;
    }
    if (mandatoryPlaceId && !mandatoryPlace) {
      setGenerationError('Địa điểm đã chọn chưa sẵn sàng. Hãy chờ tải xong hoặc bỏ chọn.');
      return;
    }

    setItinerary(null);
    setIsGenerating(true);
    setSaveSuccessMessage(null);
    setGenerationError(null);
    setSaveError(null);

    try {
      const storageKey = `hugo_last_plan_ids_${destinationCity}`;
      let previousPlaceIds: string[] = [];
      try {
        const rawPrev = sessionStorage.getItem(storageKey);
        if (rawPrev) {
          const parsed = JSON.parse(rawPrev);
          if (Array.isArray(parsed)) previousPlaceIds = parsed.filter((x): x is string => typeof x === 'string');
        }
      } catch {
        // ignore storage errors
      }

      const input: PlannerInput = {
        departureCity: departureCity === 'all' ? 'Hà Nội' : departureCity,
        destinationCity,
        startDate,
        endDate,
        adults,
        children,
        totalBudget: DEFAULT_AI_BUDGET_VND,
        transportation: modeSelection.transportation,
        preferences,
        pacing: modeSelection.pacing,
        planningVersion: 'TIME_AWARE_V2',
        mandatoryPlaceIds: mandatoryPlace ? [mandatoryPlace.id] : [],
        variationSeed: (Date.now() ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0,
        previousPlaceIds,
      };

      const result = await TourService.planItinerary(input);
      const recalculated: GeneratedItinerary = {
        ...result,
        days: (result.days || []).map((d) => recalculateDaySchedule(d)),
      };
      try {
        const nextIds = new Set<string>();
        if (recalculated.hotelSuggestion?.id) nextIds.add(recalculated.hotelSuggestion.id);
        for (const d of recalculated.days || []) {
          for (const a of d.activities || []) {
            if (a.placeId) nextIds.add(a.placeId);
          }
        }
        sessionStorage.setItem(storageKey, JSON.stringify(Array.from(nextIds)));
      } catch {
        // ignore storage errors
      }
      setItinerary(recalculated);
    } catch (err: any) {
      console.error('Failed to generate smart itinerary:', err);
      setGenerationError(
        (err?.code ?? err?.response?.data?.code) === 'NO_SIGHTSEEING_FOR_DESTINATION'
          ? 'Chưa đủ dữ liệu để tạo lịch trình tham quan tại điểm đến này. Hãy chọn điểm đến khác hoặc bấm “Tôi muốn tự tạo lịch trình”.'
          : err?.response?.data?.message || err?.message || 'Không thể tạo lịch trình. Vui lòng thử lại.'
      );
    } finally {
      setIsGenerating(false);
    }
  };

  // Option B: Manual custom itinerary builder (starts with empty N days + famous places picker)
  const handleCreateManual = () => {
    if (!destinationCity || destinationCity === 'all') {
      setGenerationError('Vui lòng chọn điểm đến bạn muốn tự tạo lịch trình.');
      return;
    }
    setGenerationError(null);
    const daysCount = computeDaysBetween(startDate, endDate);
    const startObj = new Date(startDate || '2026-12-17');
    const cleanCity = destinationCity.replace(/^destination:/, '');
    const days: ItineraryDay[] = Array.from({ length: daysCount }, (_, idx) => {
      const d = new Date(startObj);
      d.setUTCDate(startObj.getUTCDate() + idx);
      return {
        dayNumber: idx + 1,
        date: d.toISOString().split('T')[0],
        themeTitle: `Ngày ${idx + 1}: Khám phá ${cleanCity}`,
        activities: [],
        dayEstimatedCostVND: 0,
        lodgingNights: idx < daysCount - 1 ? 1 : 0,
        lodgingEstimatedCostVND: 0,
        centroid: { latitude: null, longitude: null },
      };
    });

    setItinerary({
      id: `manual-${Date.now()}`,
      title: `Lịch trình tự thiết kế ${cleanCity} ${daysCount}N${Math.max(0, daysCount - 1)}Đ`,
      departureCity: departureCity === 'all' ? 'Hà Nội' : departureCity,
      destinationCity: cleanCity,
      startDate,
      endDate,
      daysCount,
      nightsCount: Math.max(0, daysCount - 1),
      transportation: modeSelection.valid ? modeSelection.transportation : 'car',
      adults,
      children,
      pacing: modeSelection.valid ? modeSelection.pacing : 'balanced',
      preferences,
      totalBudgetUserVND: DEFAULT_AI_BUDGET_VND,
      totalEstimatedCostVND: 0,
      costDifferenceVND: DEFAULT_AI_BUDGET_VND,
      budgetStatus: 'within_budget',
      budgetAdvice: 'Lịch trình tự thiết kế. Bạn có thể bấm "+ Thêm địa điểm" vào từng ngày.',
      summary: 'Tự chọn điểm tham quan, quán ăn nổi tiếng và kéo thả sắp xếp theo ý muốn.',
      days,
      selectedPlaceIds: [],
      createdAt: new Date().toISOString(),
    });
  };

  // Save to My Trips
  const handleSaveToMyTrips = async () => {
    if (!itinerary) return;
    if (!user) {
      navigate('/login', { state: { from: `${location.pathname}${location.search}` } });
      return;
    }
    setIsSavingTrip(true);
    setSaveError(null);
    try {
      const savedTrip = await TripService.saveTripFromPlanner(itinerary);
      setSaveSuccessMessage('Đã lưu hành trình vào Chuyến đi của tôi!');
      setTimeout(() => {
        navigate(`/my-trips/${savedTrip.id}`);
      }, 1100);
    } catch (err: any) {
      console.error('Failed to save trip:', err);
      setSaveError(err?.response?.data?.message || 'Không thể lưu chuyến đi. Vui lòng thử lại.');
    } finally {
      setIsSavingTrip(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 pb-20">
      {/* Loading Modal while AI generates */}
      {isGenerating && (
        <div role="status" aria-live="polite" className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-xs px-4">
          <div className="w-full max-w-xl rounded-2xl bg-white p-10 text-center shadow-2xl border border-slate-200">
            <div className="mx-auto mb-4 h-11 w-11 animate-spin rounded-full border-4 border-orange-200 border-t-orange-500" />
            <p className="text-base font-bold text-slate-900">Đang tạo gợi ý lịch trình bằng HuGo AI...</p>
            <p className="mt-1 text-xs text-slate-500">Đang sắp xếp điểm tham quan, quán ăn nổi tiếng và tối ưu tuyến đường theo từng ngày.</p>
          </div>
        </div>
      )}

      {/* Header */}
      {!itinerary ? (
        <div
          className="relative py-16 px-4 sm:px-6 lg:px-8 text-center"
          style={{
            backgroundImage:
              "linear-gradient(180deg, rgba(15,23,42,0.52) 0%, rgba(15,23,42,0.28) 65%, rgba(248,250,252,1) 100%), url('/images/travel/nha-trang-1920.webp')",
            backgroundSize: 'cover',
            backgroundPosition: 'center',
          }}
        >
          <div className="max-w-3xl mx-auto pb-10">
            <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-white drop-shadow">
              Lên lịch trình chuyến đi
            </h1>
            <p className="mt-2 text-sm sm:text-base text-white/95 font-medium drop-shadow-sm">
              Nhập thông tin cơ bản và bắt đầu tạo lịch trình theo cách của bạn.
            </p>
          </div>
        </div>
      ) : (
        <div className="bg-slate-900 text-white py-5 px-4 sm:px-6 lg:px-8 border-b border-slate-800">
          <div className="max-w-7xl mx-auto flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div>
              <div className="flex flex-wrap items-center gap-2 mb-1">
                <span className="bg-orange-500 text-white text-[11px] font-extrabold px-2.5 py-0.5 rounded-full">
                  {itinerary.daysCount} ngày {itinerary.nightsCount ?? Math.max(0, itinerary.daysCount - 1)} đêm
                </span>
                <span className="text-slate-300 text-xs font-medium">
                  {itinerary.departureCity} → {itinerary.destinationCity} ({itinerary.startDate} – {itinerary.endDate})
                </span>
              </div>
              <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight">
                {itinerary.title}
              </h1>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setItinerary(null)}
                className="bg-slate-800 hover:bg-slate-700 text-slate-200 px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
              >
                Tạo lịch mới
              </button>
              <button
                type="button"
                onClick={() => setShowExportModal(true)}
                className="bg-white hover:bg-slate-100 text-slate-900 px-3.5 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 shadow-sm cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-orange-600" />
                <span>Tải lịch trình</span>
              </button>
              <button
                type="button"
                onClick={handleSaveToMyTrips}
                disabled={isSavingTrip}
                className="bg-orange-500 hover:bg-orange-600 text-white px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 shadow-md cursor-pointer"
              >
                <Bookmark className="w-3.5 h-3.5" />
                <span>{isSavingTrip ? 'Đang lưu...' : 'Lưu hành trình'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      <div className={`max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 ${!itinerary ? '-mt-14 relative z-10' : 'mt-6'}`}>
        {saveSuccessMessage && (
          <div className="bg-emerald-50 border border-emerald-300 text-emerald-800 px-4 py-3 rounded-2xl mb-5 flex items-center justify-between text-sm shadow-sm">
            <span className="flex items-center gap-2 font-semibold">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              {saveSuccessMessage}
            </span>
            <span className="text-xs text-emerald-600">Đang chuyển sang Chuyến đi của tôi...</span>
          </div>
        )}
        {saveError && (
          <div role="alert" className="bg-rose-50 border border-rose-200 text-rose-800 px-4 py-3 rounded-2xl mb-5 text-sm font-semibold">
            {saveError}
          </div>
        )}
        {generationError && (
          <div role="alert" data-testid="planner-generation-error" className="bg-amber-50 border border-amber-200 text-amber-900 px-4 py-3 rounded-2xl mb-5 text-sm font-semibold">
            {generationError}
          </div>
        )}

        {!itinerary ? (
          /* STEP 1: CLEAN MINIMAL GODY-STYLE FORM (NO TOTAL BUDGET FIELD) */
          <div className="max-w-3xl mx-auto bg-white rounded-3xl shadow-xl border border-slate-200/80 p-6 sm:p-8">
            {(mandatoryPlaceLoading || mandatoryPlace || mandatoryPlaceError) && (
              <div data-testid="mandatory-place-panel" className="mb-5 rounded-2xl border border-orange-200 bg-orange-50/70 p-4">
                {mandatoryPlaceLoading ? (
                  <div className="flex items-center gap-3 text-sm font-semibold text-orange-800">
                    <div className="h-5 w-5 animate-spin rounded-full border-2 border-orange-500 border-t-transparent" />
                    Đang tải địa điểm đã chọn…
                  </div>
                ) : mandatoryPlace ? (
                  <div className="flex items-center gap-3">
                    <img src={mandatoryPlace.heroImage} alt={mandatoryPlace.name} className="h-14 w-16 rounded-xl object-cover" />
                    <div className="min-w-0 flex-1">
                      <p className="text-[11px] font-extrabold uppercase text-orange-700">Địa điểm bắt buộc</p>
                      <h3 className="truncate text-sm font-bold text-slate-900">{mandatoryPlace.name}</h3>
                    </div>
                    <button
                      type="button"
                      onClick={removeMandatoryPlace}
                      className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Bỏ chọn
                    </button>
                  </div>
                ) : (
                  <p role="alert" className="text-sm font-semibold text-rose-700">{mandatoryPlaceError}</p>
                )}
              </div>
            )}

            <form onSubmit={handleGenerate} className="space-y-5">
              {/* Row 1: Từ đâu? ⇄ Bạn muốn đi đâu? */}
              <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] gap-3 items-end">
                <div>
                  <LocationCombobox
                    label="Từ đâu?"
                    value={departureCity}
                    onChange={setDepartureCity}
                    allowAll={false}
                  />
                </div>
                <div className="flex justify-center pb-1">
                  <button
                    type="button"
                    onClick={swapCities}
                    title="Đổi chiều điểm đi và điểm đến"
                    aria-label="Đổi chiều điểm đi và điểm đến"
                    className="w-10 h-10 rounded-full border border-slate-200 bg-slate-50 hover:bg-orange-50 hover:border-orange-300 text-slate-600 hover:text-orange-600 flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <ArrowLeftRight className="w-4 h-4" />
                  </button>
                </div>
                <div>
                  <LocationCombobox
                    label="Bạn muốn đi đâu?"
                    value={destinationCity}
                    onChange={setDestinationCity}
                    allowAll={false}
                  />
                </div>
              </div>

              {/* Row 2: Thời gian đi */}
              <div>
                <label className="flex items-center gap-1.5 text-xs font-bold text-slate-700 mb-2">
                  <Calendar className="w-4 h-4 text-slate-500" />
                  <span>Thời gian đi</span>
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] gap-3 items-center">
                  <input
                    type="date"
                    aria-label="Ngày khởi hành"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    required
                    className="w-full px-4 py-3 rounded-xl border border-slate-200 text-sm font-medium text-slate-800 focus:outline-none focus:border-orange-400"
                  />
                  <span className="hidden sm:inline text-slate-400 font-bold text-center">→</span>
                  <input
                    type="date"
                    aria-label="Ngày kết thúc"
                    value={endDate}
                    min={startDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    required
                    className="w-full px-4 py-3 rounded-xl border border-slate-200 text-sm font-medium text-slate-800 focus:outline-none focus:border-orange-400"
                  />
                </div>
              </div>

              {/* Row 3: Collapsible "Yêu cầu thêm (tùy chọn)" */}
              <div className="rounded-xl border border-slate-200 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowAdvanced((v) => !v)}
                  className="w-full flex items-center justify-between gap-2 px-4 py-3 text-left bg-slate-50/70 hover:bg-slate-100/70 transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-2 text-xs sm:text-sm text-slate-700">
                    <SlidersHorizontal className="w-4 h-4 text-slate-500" />
                    <strong className="text-slate-900">Yêu cầu thêm</strong>
                    <span className="text-slate-400">(tùy chọn) Phong cách, sở thích, số khách, phương tiện…</span>
                  </span>
                  {showAdvanced ? (
                    <ChevronUp className="w-4 h-4 text-slate-500 flex-shrink-0" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-slate-500 flex-shrink-0" />
                  )}
                </button>

                {showAdvanced && (
                  <div className="p-4 border-t border-slate-100 space-y-4 bg-white">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      <div>
                        <label className="block text-[11px] font-bold text-slate-600 mb-1">Người lớn</label>
                        <input
                          type="number"
                          min={1}
                          max={20}
                          value={adults}
                          onChange={(e) => setAdults(Number(e.target.value))}
                          className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-semibold"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-600 mb-1">Trẻ em</label>
                        <input
                          type="number"
                          min={0}
                          max={15}
                          value={children}
                          onChange={(e) => setChildren(Number(e.target.value))}
                          className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-semibold"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-600 mb-1">Phương tiện</label>
                        <select
                          value={String(transportation)}
                          onChange={(e) => setTransportation(e.target.value)}
                          className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white"
                        >
                          {PLANNER_TRANSPORT_OPTIONS.map((t) => (
                            <option key={t.value} value={t.value}>
                              {t.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-600 mb-1">Nhịp độ</label>
                        <select
                          value={String(pacing)}
                          onChange={(e) => setPacing(e.target.value)}
                          className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white"
                        >
                          <option value="relaxed">Nghỉ dưỡng (thư thả)</option>
                          <option value="balanced">Cân bằng</option>
                          <option value="packed">Khám phá nhiều</option>
                        </select>
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-2">
                        Sở thích du lịch (chọn nhiều)
                      </label>
                      <div className="flex flex-wrap gap-2">
                        {PREFERENCE_OPTIONS.map((pref) => {
                          const isSelected = preferences.includes(pref.id);
                          return (
                            <button
                              key={pref.id}
                              type="button"
                              aria-pressed={isSelected}
                              onClick={() => togglePreference(pref.id)}
                              className={`text-xs px-3 py-1.5 rounded-full border font-semibold transition-all flex items-center gap-1 cursor-pointer ${
                                isSelected
                                  ? 'bg-slate-900 text-white border-slate-900'
                                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                              }`}
                            >
                              {isSelected && <CheckCircle2 className="w-3.5 h-3.5 text-orange-400" />}
                              <span>{pref.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Row 4: Two clean Gody-style CTAs */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <button
                  type="button"
                  onClick={handleCreateManual}
                  disabled={isGenerating}
                  className="w-full bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 font-bold py-3.5 px-5 rounded-xl transition-all text-sm flex items-center justify-center gap-2 cursor-pointer"
                >
                  <PenLine className="w-4 h-4 text-slate-600" />
                  <span>Tôi muốn tự tạo lịch trình</span>
                </button>
                <button
                  type="submit"
                  disabled={isGenerating || mandatoryPlaceLoading || modeSelection.valid === false}
                  className="w-full bg-orange-500 hover:bg-orange-600 text-white font-extrabold py-3.5 px-5 rounded-xl shadow-md transition-all text-sm flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Sparkles className="w-4 h-4 text-white" />
                  <span>Nhờ HuGo AI gợi ý lịch trình</span>
                </button>
              </div>

              <p className="text-center text-xs text-slate-500">
                Bạn có thể kéo thả đổi thứ tự, tự động cập nhật giờ giấc, thêm địa điểm và tải lịch trình sau khi tạo.
              </p>
            </form>
          </div>
        ) : (
          /* STEP 2: INTERACTIVE GODY SPLIT-VIEW (DRAG-AND-DROP + AUTO TIME RECALC + ADD PLACE + MAP) */
          <GodyPlannerSplitView
            itinerary={itinerary}
            catalogPlaces={catalogPlaces}
            onChangeItinerary={(next) => setItinerary(next)}
          />
        )}
      </div>

      {showExportModal && itinerary && (
        <ItineraryExportModal
          doc={fromGeneratedItinerary(itinerary, user?.fullName)}
          onClose={() => setShowExportModal(false)}
        />
      )}
    </div>
  );
};
