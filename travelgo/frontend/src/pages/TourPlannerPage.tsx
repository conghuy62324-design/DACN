import {PlanningNotice,ActivityTiming} from '../components/common/PlanningTimeline';
import {LocationCombobox} from '../components/common/LocationCombobox';
import { PlannerBudgetNotice } from '../components/common/PlannerBudgetNotice';
import React, { useState, useEffect } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { ItinerarySplitView, type SplitDay } from '../components/itinerary/ItinerarySplitView';
import { ItineraryExportButton } from '../components/itinerary/ItineraryExportButton';
import { docFromPlanner, viWeekdayDate } from '../utils/itineraryExport';
import {
  Compass,
  MapPin,
  Calendar,
  Clock,
  Sparkles,
  DollarSign,
  Users,
  GripVertical, RefreshCw,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  Bookmark,
  Trash2,
  ChevronDown,
  ChevronUp,
  Bed,
  Utensils,
  Camera,
  Car,
  Bike,
  Heart,
  Share2,
  Layers,
  ArrowUpDown
} from 'lucide-react';
import { TourService, type DayEdit } from '../services/tourService';
import { TripService } from '../services/tripService';
import { PlaceService } from '../services/placeService';
import { PlannerInput, GeneratedItinerary, ItineraryDay, ItineraryActivity, Place, TourPackage } from '../types';
import { useAuth } from '../context/AuthContext';
import { PREFERENCE_OPTIONS, preferenceLabel } from '../constants/travelPreferences';
import { isMandatoryPlannerActivity } from '../utils/plannerCosts';
import { PLANNER_TRANSPORT_OPTIONS, initialPlannerModes, validatePlannerModes } from '../utils/plannerModes';
import { timeSlotLabel } from '../utils/mapPopup';

const costReferenceText=(text:string)=>text.replace(/Catalog priceFrom/g,'Giá tham khảo catalog').replace(/priceFrom/g,'giá tham khảo').replace(/planner T11-B/g,'lập kế hoạch TravelGo').replace(/N−1/g,'số ngày trừ một').replace(/\bactivity\b/g,'hoạt động');

/** Ngày (giờ máy người dùng) cách hôm nay `days` ngày, dạng YYYY-MM-DD. */
function plannerDateOffset(days: number) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export const TourPlannerPage: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user, loading: authLoading } = useAuth();
  const templateTour = (location.state as any)?.templateTour as TourPackage | undefined;
  const mandatoryPlaceId = searchParams.get('mandatoryPlaceId');


  // Form State
  const [departureCity, setDepartureCity] = useState(templateTour?.departureCity || 'Hà Nội');
  const [destinationCity, setDestinationCity] = useState(templateTour?.destinationCity || 'Đà Nẵng');
  // Mặc định: đi sau 7 ngày, ở 3 ngày (tránh ngày cố định đã trôi về quá khứ).
  const [startDate, setStartDate] = useState(() => plannerDateOffset(7));
  const [endDate, setEndDate] = useState(() => plannerDateOffset(6 + Math.max(1, Math.min(10, templateTour?.durationDays || 3))));
  const [adults, setAdults] = useState(2);
  const [children, setChildren] = useState(0);
  const [totalBudget, setTotalBudget] = useState(templateTour ? templateTour.priceVND * 2 : 6000000);
  const [transportation, setTransportation] = useState<unknown>(() => initialPlannerModes(templateTour).transportation);
  const [preferences, setPreferences] = useState<string[]>([]);
  const [pacing, setPacing] = useState<unknown>(() => initialPlannerModes(templateTour).pacing);
  const modeSelection = validatePlannerModes(pacing, transportation,'TIME_AWARE_V2');

  // Generation & Result State
  const [isGenerating, setIsGenerating] = useState(false);
  const [itinerary, setItinerary] = useState<GeneratedItinerary | null>(null);
  const [selectedDayTab, setSelectedDayTab] = useState<number | 'all'>('all');
  const [selectedActivityId, setSelectedActivityId] = useState<string | null>(null);
  const [isSavingTrip, setIsSavingTrip] = useState(false);
  const [saveSuccessMessage, setSaveSuccessMessage] = useState<string | null>(null);
  const [showBookingModal, setShowBookingModal] = useState(false);
  const [mandatoryPlace, setMandatoryPlace] = useState<Place | null>(null);
  const [mandatoryPlaceLoading, setMandatoryPlaceLoading] = useState(Boolean(mandatoryPlaceId));
  const [mandatoryPlaceError, setMandatoryPlaceError] = useState<string | null>(null);
  const [generationError, setGenerationError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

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
        setMandatoryPlaceError(error?.response?.data?.message || 'Không thể tải địa điểm đã chọn. Hãy bỏ chọn và thử lại.');
      })
      .finally(() => {
        if (active) setMandatoryPlaceLoading(false);
      });
    return () => { active = false; };
  }, [authLoading, mandatoryPlaceId, navigate, user]);

  const removeMandatoryPlace = () => {
    const next = new URLSearchParams(searchParams);
    next.delete('mandatoryPlaceId');
    setSearchParams(next, { replace: true });
    setMandatoryPlace(null);
    setMandatoryPlaceError(null);
  };

  const togglePreference = (id: string) => {
    if (preferences.includes(id)) {
      setPreferences(preferences.filter((p) => p !== id));
    } else {
      setPreferences([...preferences, id]);
    }
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (modeSelection.valid === false) {
      setGenerationError(modeSelection.message);
      return;
    }
    if (!startDate || !endDate || endDate < startDate) {
      setGenerationError('Ngày về phải cùng ngày hoặc sau ngày đi.');
      return;
    }
    if (startDate < plannerDateOffset(0)) {
      setGenerationError('Ngày đi không được ở trong quá khứ.');
      return;
    }
    if (!(adults >= 1) || !(totalBudget > 0)) {
      setGenerationError('Cần ít nhất 1 người lớn và ngân sách lớn hơn 0.');
      return;
    }
    if (mandatoryPlaceId && !mandatoryPlace) {
      setGenerationError('Địa điểm đã chọn chưa sẵn sàng. Hãy bỏ chọn hoặc chờ tải xong trước khi tạo lịch trình.');
      return;
    }
    setItinerary(null);
    setIsGenerating(true);
    setSaveSuccessMessage(null);
    setGenerationError(null);
    setSaveError(null);

    try {
      const input: PlannerInput = {
        departureCity,
        destinationCity,
        startDate,
        endDate,
        adults,
        children,
        totalBudget,
        transportation: modeSelection.transportation,
        preferences,
        pacing: modeSelection.pacing,
        planningVersion:'TIME_AWARE_V2',
        mandatoryPlaceIds: mandatoryPlace ? [mandatoryPlace.id] : [],
      };

      const result = await TourService.planItinerary(input);
      setDayPaces({});
      setEditMessage(null);
      setItinerary(result);
      requestAnimationFrame(() => document.querySelector(".hg-tp-result")?.scrollIntoView({block:"start"}));
      setSelectedActivityId(null);
      setSelectedDayTab('all');
    } catch (err: any) {
      console.error('Failed to generate smart itinerary:', err);
      setGenerationError((err?.code ?? err?.response?.data?.code) === 'NO_SIGHTSEEING_FOR_DESTINATION'
        ? '\u0043h\u01b0a \u0111\u1ee7 d\u1eef li\u1ec7u \u0111\u1ec3 t\u1ea1o l\u1ecbch tr\u00ecnh tham quan t\u1ea1i \u0111i\u1ec3m \u0111\u1ebfn. H\u00e3y s\u1eeda y\u00eau c\u1ea7u ho\u1eb7c ch\u1ecdn \u0111i\u1ec3m \u0111\u1ebfn kh\u00e1c r\u1ed3i t\u1ea1o l\u1ea1i.'
        : err?.response?.data?.message || err?.message || 'Không thể tạo lịch trình. Vui lòng kiểm tra lại thông tin đầu vào.');
    } finally {
      setIsGenerating(false);
    }
  };

  const [busyDay, setBusyDay] = useState<number | null>(null);
  const [editMessage, setEditMessage] = useState<{ day: number; error?: boolean; text: string } | null>(null);
  const [dayPaces, setDayPaces] = useState<Record<number, GeneratedItinerary['pacing']>>({});
  const pending = React.useRef(false);
  const editDay = async (day: number, edit: DayEdit) => {
    if (!itinerary || pending.current || isSavingTrip) return;
    pending.current = true;
    setBusyDay(day);
    setEditMessage(null);
    try {
      const result = await TourService.replanItinerary(itinerary, day, edit);
      setItinerary(result);
      setSelectedActivityId(null);
      setEditMessage({ day, text: 'Đã cập nhật ngày ' + day + '. Các ngày khác được giữ nguyên.' });
    } catch (e: any) {
      setEditMessage({ day, error: true, text: e?.response?.data?.message || e?.message || 'Chưa sửa được ngày này.' });
    } finally {
      pending.current = false;
      setBusyDay(null);
    }
  };

  function plannerDay(day: ItineraryDay, plan: GeneratedItinerary): SplitDay {
    const n = day.dayNumber;
    const visits = day.activities.filter(a => a.category === 'sightseeing').map(a => a.id);
    const locked = busyDay !== null || isSavingTrip;
    const move = (from: number, to: number) => {
      if (locked || from === to || !visits[from] || !visits[to]) return;
      const orderedIds = [...visits];
      orderedIds.splice(to, 0, ...orderedIds.splice(from, 1));
      void editDay(n, { orderedIds });
    };
    const pace = dayPaces[n] || plan.pacing;
    return {
      day: n, title: day.themeTitle, date: viWeekdayDate(day.date),
      cost: vnd(day.dayEstimatedCostVND) + 'đ / nhóm',
      extra: <>
        <div className="hg-day-edit" aria-busy={busyDay === n}>
          <select aria-label={'Nhịp độ ngày ' + n} value={pace} disabled={locked}
            onChange={e => setDayPaces({ ...dayPaces, [n]: e.target.value as GeneratedItinerary['pacing'] })}>
            <option value="relaxed">Nghỉ dưỡng</option>
            <option value="balanced">Cân bằng</option>
            <option value="packed">Khám phá nhiều</option>
          </select>
          <button type="button" disabled={locked} onClick={() => editDay(n, { pace })}>
            <RefreshCw size={16} />{busyDay === n ? 'Đang tính lại…' : 'Lập lại ngày ' + n}
          </button>
        </div>
        {editMessage?.day === n && <p className="hg-day-message" role={editMessage.error ? 'alert' : 'status'}>{editMessage.text}</p>}
        {visits.length > 1 && <p className="hg-tp-hint">Kéo điểm tham quan hoặc dùng mũi tên để đổi thứ tự trong ngày.</p>}
        {!!day.lodgingNights && <details className="hg-tp-details" data-testid="day-lodging-cost">
          <summary>Gồm lưu trú {day.lodgingNights} đêm · {vnd(day.lodgingEstimatedCostVND ?? 0)}đ / nhóm</summary>
          <p>{costReferenceText(day.lodgingCostSource || 'Ước tính một phòng cho cả nhóm.')}</p>
        </details>}
      </>,
      stops: day.activities.map(act => {
        const index = visits.indexOf(act.id);
        const draggable = index >= 0 && visits.length > 1 && !locked;
        const fixed = act.category === 'hotel' || act.category === 'leisure' ||
          isMandatoryPlannerActivity(act) || !!(act.placeId && plan.planning?.mandatoryIds.includes(act.placeId));
        return {
          id: act.id, title: act.title,
          time: act.expectedStart ? act.expectedStart + ' – ' + act.expectedEnd : timeSlotLabel(act.timeSlot),
          tag: act.durationMinutes + ' phút', detail: act.description,
          cost: vnd(act.estimatedCostVND) + 'đ', lat: act.latitude, lng: act.longitude,
          attrs: {
            'data-testid': 'itinerary-activity', 'data-place-id': act.placeId || '', draggable,
            onDragStart: e => {
              e.dataTransfer.effectAllowed = 'move';
              e.dataTransfer.setData('application/x-hugo-visit', act.id);
            },
            onDragOver: e => { if (draggable && e.dataTransfer.types.includes('application/x-hugo-visit')) e.preventDefault(); },
            onDrop: e => {
              e.preventDefault();
              if (draggable) move(visits.indexOf(e.dataTransfer.getData('application/x-hugo-visit')), index);
            },
          },
          extra: <details className="hg-tp-details">
            <summary>Thời gian và chi phí</summary>
            <ActivityTiming activity={act}/>
            {act.recommendationReason && <p>{act.recommendationReason}</p>}
            {act.costSource && <p data-testid="activity-cost-source">{costReferenceText(act.costSource)}</p>}
            {act.aerialDistanceToNextKm !== undefined && <p>Đến điểm kế tiếp khoảng {act.aerialDistanceToNextKm.toFixed(1)} km đường chim bay · {act.estimatedTransitMinutes} phút</p>}
          </details>,
          actions: <div className="hg-tp-act__tools">
            {index >= 0 && visits.length > 1 && <>
              <GripVertical size={18} aria-hidden="true"/>
              <button type="button" disabled={locked || index === 0} aria-label={'Đưa ' + act.title + ' lên trước'} onClick={() => move(index,index-1)}><ChevronUp size={18}/></button>
              <button type="button" disabled={locked || index === visits.length-1} aria-label={'Đưa ' + act.title + ' xuống sau'} onClick={() => move(index,index+1)}><ChevronDown size={18}/></button>
            </>}
            {!fixed && <button type="button" className="is-danger" disabled={locked} aria-label={'Xóa ' + act.title}
              onClick={() => editDay(n, { removeActivityId: act.id })}><Trash2 size={18}/></button>}
          </div>,
        };
      }),
    };
  }

  // Save to My Trips
  const handleSaveToMyTrips = async () => {
    if (!itinerary || pending.current) return;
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
      }, 1200);
    } catch (err: any) {
      console.error('Failed to save trip:', err);
      setSaveError(err?.response?.data?.message || 'Không thể lưu chuyến đi. Vui lòng thử lại.');
    } finally {
      setIsSavingTrip(false);
    }
  };

  const vnd = (n: number) => new Intl.NumberFormat('vi-VN').format(n);

  const plannerDays = itinerary?.days.map(day => plannerDay(day, itinerary)) ?? [];

  return (
    <div className="hg-tp">
      {/* Đầu trang: cùng kiểu hero danh mục (sáng, chủ đề Nhiệt đới, khung 1192px) */}
      <header className="hg-tp-hero">
        <div className="hg-container hg-tp-hero__inner">
          <div className="hg-tp-hero__text">
            <p className="hg-tp-eyebrow">Lập lịch trình</p>
            <h1 className="hg-tp-h1">Lên lịch trình theo cách của bạn</h1>
            <p className="hg-tp-lead">Chọn điểm đến, ngày đi và ngân sách — có ngay lịch từng ngày kèm bản đồ.</p>
          </div>

          {itinerary && (
            <div className="hg-tp-hero__actions">
              <button type="button" onClick={() => { if (!pending.current) setItinerary(null); }} className="hg-tp-btn hg-tp-btn--light">
                Nhập lại thông tin
              </button>
              <button type="button" onClick={handleSaveToMyTrips} disabled={isSavingTrip || busyDay !== null} className="hg-tp-btn hg-tp-btn--cta">
                <Bookmark size={18} aria-hidden="true" />
                <span>{isSavingTrip ? 'Đang lưu...' : (itinerary.totalEstimatedCostVND > itinerary.totalBudgetUserVND ? 'Lưu phương án tham khảo' : 'Lưu hành trình này')}</span>
              </button>
            </div>
          )}
        </div>
      </header>

      <div className="hg-container hg-tp-main">
        {saveSuccessMessage && (
          <div role="status" className="hg-tp-alert hg-tp-alert--ok">
            <CheckCircle2 size={18} aria-hidden="true" />
            <span><b>{saveSuccessMessage}</b> Đang chuyển sang Chuyến đi của tôi…</span>
          </div>
        )}
        {saveError && <div role="alert" className="hg-tp-alert hg-tp-alert--err">{saveError}</div>}
        {generationError && <div role="alert" data-testid="planner-generation-error" className="hg-tp-alert hg-tp-alert--warn">{generationError}</div>}

        {!itinerary ? (
          /* BƯỚC 1: FORM LẬP LỊCH */
          <section className="hg-tp-card hg-tp-form" aria-labelledby="hg-tp-form-title">
            <h2 id="hg-tp-form-title" className="hg-tp-h2">Thông tin chuyến đi</h2>

            {(mandatoryPlaceLoading || mandatoryPlace || mandatoryPlaceError) && (
              <div data-testid="mandatory-place-panel" className="hg-tp-mandatory">
                {mandatoryPlaceLoading ? (
                  <p className="hg-tp-mandatory__loading"><span className="hg-tp-spinner" aria-hidden="true" />Đang xác minh địa điểm đã chọn…</p>
                ) : mandatoryPlace ? (
                  <div className="hg-tp-mandatory__row">
                    <img src={mandatoryPlace.heroImage} alt={mandatoryPlace.name} />
                    <div className="hg-tp-mandatory__text">
                      <p className="hg-tp-eyebrow hg-tp-eyebrow--dark">Địa điểm bắt buộc</p>
                      <h3>{mandatoryPlace.name}</h3>
                      <p>{mandatoryPlace.city || mandatoryPlace.province} · {mandatoryPlace.category}</p>
                    </div>
                    <button type="button" data-testid="remove-mandatory-place" onClick={removeMandatoryPlace} className="hg-tp-btn hg-tp-btn--ghost">
                      <Trash2 size={16} aria-hidden="true" /> Bỏ chọn
                    </button>
                  </div>
                ) : (
                  <div className="hg-tp-mandatory__row">
                    <p role="alert" className="hg-tp-mandatory__error">{mandatoryPlaceError}</p>
                    <button type="button" onClick={removeMandatoryPlace} className="hg-tp-btn hg-tp-btn--ghost">Bỏ địa điểm lỗi</button>
                  </div>
                )}
              </div>
            )}

            <form onSubmit={handleGenerate} className="hg-tp-formgrid">
              <fieldset className="hg-tp-group">
                <legend>Hành trình</legend>
                <div className="hg-tp-row hg-tp-row--2">
                  <div className="hg-tp-field"><LocationCombobox label="Điểm khởi hành" value={departureCity} onChange={setDepartureCity} allowAll={false}/></div>
                  <div className="hg-tp-field"><LocationCombobox label="Điểm đến" value={destinationCity} onChange={setDestinationCity} allowAll={false}/></div>
                </div>
                <div className="hg-tp-row hg-tp-row--2">
                  <label className="hg-tp-field">
                    <span className="hg-tp-label"><Calendar size={16} aria-hidden="true" /> Ngày đi</span>
                    <input name="startDate" type="date" min={plannerDateOffset(0)} value={startDate} onChange={(e) => setStartDate(e.target.value)} className="hg-tp-input" />
                  </label>
                  <label className="hg-tp-field">
                    <span className="hg-tp-label"><Calendar size={16} aria-hidden="true" /> Ngày về</span>
                    <input name="endDate" type="date" min={startDate} value={endDate} onChange={(e) => setEndDate(e.target.value)} className="hg-tp-input" />
                  </label>
                </div>
              </fieldset>

              <fieldset className="hg-tp-group">
                <legend>Đoàn &amp; ngân sách</legend>
                <div className="hg-tp-row hg-tp-row--3">
                  <label className="hg-tp-field">
                    <span className="hg-tp-label"><Users size={16} aria-hidden="true" /> Người lớn</span>
                    <input name="adults" type="number" min="1" max="20" value={adults} onChange={(e) => setAdults(Number(e.target.value))} className="hg-tp-input" />
                  </label>
                  <label className="hg-tp-field">
                    <span className="hg-tp-label">Trẻ em</span>
                    <input name="children" type="number" min="0" max="10" value={children} onChange={(e) => setChildren(Number(e.target.value))} className="hg-tp-input" />
                  </label>
                  <label className="hg-tp-field">
                    <span className="hg-tp-label"><DollarSign size={16} aria-hidden="true" /> Tổng ngân sách (VNĐ)</span>
                    <input name="totalBudget" type="number" step="any" min="0.01" value={totalBudget} onChange={(e) => setTotalBudget(Number(e.target.value))} className="hg-tp-input hg-tp-input--money" />
                  </label>
                </div>
              </fieldset>

              <fieldset className="hg-tp-group">
                <legend>Di chuyển &amp; nhịp độ</legend>
                <div className="hg-tp-row hg-tp-row--split">
                  <div className="hg-tp-field">
                    <span className="hg-tp-label" id="hg-tp-transport">Phương tiện giữa các điểm</span>
                    <div className="hg-tp-choices hg-tp-choices--2" role="group" aria-labelledby="hg-tp-transport">
                      {PLANNER_TRANSPORT_OPTIONS.map((item) => {
                        const Icon = item.value === 'car' ? Car : Bike;
                        const active = transportation === item.value;
                        return (
                          <button key={item.value} type="button" onClick={() => setTransportation(item.value)} aria-pressed={active}
                            data-testid={`planner-transport-${item.value}`} className="hg-tp-choice">
                            <Icon size={20} aria-hidden="true" />
                            <b>{item.label}</b>
                          </button>
                        );
                      })}
                    </div>
                    <p className="hg-tp-hint">Thời gian di chuyển là ước lượng; chưa tính máy bay, tàu hay chặng liên tỉnh.</p>
                  </div>
                  <div className="hg-tp-field">
                    <span className="hg-tp-label" id="hg-tp-pacing">Nhịp độ</span>
                    <div className="hg-tp-choices hg-tp-choices--3" role="group" aria-labelledby="hg-tp-pacing">
                      {[
                        { id: 'balanced', label: 'Cân bằng', desc: 'Tối đa 5 điểm tham quan nếu đủ giờ.' },
                        { id: 'relaxed', label: 'Nghỉ dưỡng', desc: 'Ít điểm hơn, thêm thời gian nghỉ.' },
                        { id: 'packed', label: 'Khám phá nhiều', desc: 'Thêm điểm khi vừa thời gian.' },
                      ].map((item) => (
                        <button key={item.id} type="button" onClick={() => setPacing(item.id)} aria-pressed={pacing === item.id}
                          data-testid={'planner-pacing-'+item.id} className="hg-tp-choice hg-tp-choice--text" title={item.desc}>
                          <b>{item.label}</b>
                          <small>{item.desc}</small>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
                {modeSelection.valid === false && (
                  <p role="alert" data-testid="planner-legacy-mode-warning" className="hg-tp-alert hg-tp-alert--warn">
                    {modeSelection.message} Dữ liệu gốc vẫn được giữ nguyên; cần chọn lại trước khi tạo lịch mới.
                  </p>
                )}
              </fieldset>

              <fieldset className="hg-tp-group">
                <legend>Sở thích <span className="hg-tp-legend-note">(chọn nhiều)</span></legend>
                <div className="hg-tp-chips">
                  {PREFERENCE_OPTIONS.map((pref) => {
                    const isSelected = preferences.includes(pref.id);
                    return (
                      <button key={pref.id} type="button" data-testid={`planner-preference-${pref.id}`} aria-pressed={isSelected}
                        onClick={() => togglePreference(pref.id)} className="hg-tp-chip">
                        {isSelected && <CheckCircle2 size={16} aria-hidden="true" />}
                        <span>{pref.label}</span>
                      </button>
                    );
                  })}
                </div>
              </fieldset>

              <div className="hg-tp-submit">
                <button type="submit" disabled={isGenerating || mandatoryPlaceLoading || modeSelection.valid === false} className="hg-tp-btn hg-tp-btn--cta hg-tp-btn--lg">
                  {isGenerating ? (
                    <>
                      <span className="hg-tp-spinner hg-tp-spinner--light" aria-hidden="true" />
                      <span>Đang lập lịch trình…</span>
                    </>
                  ) : (
                    <>
                      <Sparkles size={18} aria-hidden="true" />
                      <span>Tạo lịch trình cho tôi</span>
                      <ArrowRight size={18} aria-hidden="true" />
                    </>
                  )}
                </button>
              </div>
            </form>
          </section>
        ) : (
          /* BƯỚC 2: KẾT QUẢ 2 CỘT */
          <div className="hg-tp-result">
            <section className="hg-tp-card hg-tp-summary" aria-labelledby="hg-tp-plan-title">
              <div className="hg-tp-summary__text">
                <div className="hg-tp-summary__meta">
                  <span className="hg-tp-badge">{itinerary.daysCount} ngày {itinerary.nightsCount ?? Math.max(0, itinerary.daysCount - 1)} đêm</span>
                  <span>{itinerary.departureCity} → {itinerary.destinationCity}</span>
                </div>
                <h2 id="hg-tp-plan-title" className="hg-tp-h2">{itinerary.title}</h2>
                {itinerary.summary && <p className="hg-tp-summary__lead">{itinerary.summary}</p>}
                <div data-testid="generated-preferences" className="hg-tp-tags">
                  {itinerary.preferences.length > 0 ? itinerary.preferences.map((preference) => (
                    <span key={preference} className="hg-tp-tag">{preferenceLabel(preference)}</span>
                  )) : (
                    <span className="hg-tp-hint">Chưa chọn sở thích.</span>
                  )}
                </div>
                <p className="hg-tp-hint">Chi phí ước tính cho cả nhóm, lưu trú tính theo số đêm; chưa phải báo giá.</p>
                {itinerary.costAssumptions?.length ? (
                  <details className="hg-tp-details">
                    <summary>Giả định chi phí và khoản chưa bao gồm</summary>
                    <ul>
                      {itinerary.costAssumptions.map((assumption) => <li key={assumption}>{costReferenceText(assumption)}</li>)}
                    </ul>
                  </details>
                ) : null}
              </div>
              <div className="hg-tp-summary__budget">
                <PlannerBudgetNotice budget={itinerary.totalBudgetUserVND} estimate={itinerary.totalEstimatedCostVND} onRevise={() => { if (!pending.current) setItinerary(null); }} />
              </div>
            </section>

            <ItinerarySplitView
              days={plannerDays}
              activeDay={selectedDayTab}
              onActiveDayChange={setSelectedDayTab}
              selectedId={selectedActivityId}
              onSelect={setSelectedActivityId}
              toolbar={<ItineraryExportButton build={() => docFromPlanner(itinerary)} disabled={busyDay !== null} />}
              listTop={<details className="hg-plan-notice"><summary>Giờ mở cửa và lưu ý khi di chuyển</summary><PlanningNotice plan={itinerary}/></details>}
              listBottom={itinerary.hotelSuggestion ? (
                  <section className="hg-tp-card hg-tp-hotel" aria-labelledby="hg-tp-hotel-title">
                    <header className="hg-tp-hotel__head">
                      <Bed size={20} aria-hidden="true" />
                      <h3 id="hg-tp-hotel-title">Gợi ý nơi lưu trú</h3>
                      <span>{itinerary.hotelSuggestion.city}</span>
                    </header>
                    <div className="hg-tp-hotel__row">
                      <img src={itinerary.hotelSuggestion.heroImage} alt={itinerary.hotelSuggestion.name} />
                      <div>
                        <h4>{itinerary.hotelSuggestion.name}</h4>
                        <p className="hg-tp-hint">{itinerary.hotelSuggestion.address}</p>
                        <p className="hg-tp-hint" data-testid="hotel-estimate-source">
                          {costReferenceText((itinerary.nightsCount ?? Math.max(0, itinerary.daysCount - 1)) > 0
                            ? itinerary.days.find((day) => (day.lodgingNights ?? 0) > 0)?.lodgingCostSource || 'Ước tính một phòng/nhóm/đêm; xem lưu trú từng ngày, chưa xác minh giá.'
                            : 'Chuyến đi 0 đêm: khách sạn chỉ để tham khảo, không tính phí lưu trú.')}
                        </p>
                        <span className="hg-tp-tag">Chưa xác nhận còn chỗ</span>
                      </div>
                    </div>
                  </section>
                ) : undefined}
              aside={(
                <div className="hg-tp-save">
                  <h4>Ưng lịch trình này?</h4>
                  <p>Lưu vào tài khoản để check-in từng điểm khi đi và chia sẻ thành bài viết.</p>
                  <div className="hg-tp-save__actions">
                    <button type="button" onClick={handleSaveToMyTrips} disabled={isSavingTrip || busyDay !== null} className="hg-tp-btn hg-tp-btn--cta">
                      {isSavingTrip ? 'Đang lưu...' : (itinerary.totalEstimatedCostVND > itinerary.totalBudgetUserVND ? 'Lưu phương án tham khảo' : 'Lưu vào Chuyến đi')}
                    </button>
                    <button type="button" onClick={() => navigate('/tours')} className="hg-tp-btn hg-tp-btn--light">
                      Xem tour có thể đặt
                    </button>
                  </div>
                </div>
              )}
            />
          </div>
        )}
      </div>
    </div>
  );
};

