import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useSearchParams } from 'react-router-dom';
import { ArrowUpRight, ChevronLeft, ChevronRight, Compass, MapPin, Search, SlidersHorizontal, Sparkles, X } from 'lucide-react';
import { LocationCombobox } from '../components/common/LocationCombobox';
import { CatalogState } from '../components/explore/CatalogPageFilters';
import { PREFERENCE_OPTIONS } from '../constants/travelPreferences';
import { useAuth } from '../context/AuthContext';
import { validateDailyBudget } from '../utils/exploreRecommendation';
import { AttractionCard } from './explore/AttractionCard';
import { belongs, destinations, themes, useAttractions } from './explore/attractions';
import s from './explore/Discovery.module.css';

const PAGE_SIZE = 12;
const links = new Map([['hotel', '/hotels'], ['restaurant', '/restaurants'], ['tour', '/tours']]);

export function ExplorePage() {
  const [params] = useSearchParams();
  const target = links.get(params.get('category') || '');
  if (target) {
    const query = new URLSearchParams(params);
    query.delete('category');
    return <Navigate replace to={{ pathname: target, search: query.toString() }}/>;
  }
  return <Discovery key={params.toString()} params={params}/>;
}

function Discovery({ params }: { params: URLSearchParams }) {
  const { user } = useAuth();
  const location = useLocation();
  const results = useRef<HTMLElement>(null);
  const rail = useRef<HTMLDivElement>(null);
  const [city, setCity] = useState(params.get('locationId') || params.get('city') || 'all');
  const [search, setSearch] = useState(params.get('search') || '');
  const [theme, setTheme] = useState(themes[0]);
  const [page, setPage] = useState(1);
  const [panel, setPanel] = useState<'filters' | 'hugo' | null>(null);
  const [rating, setRating] = useState(0);
  const [sort, setSort] = useState('relevance');
  const [min, setMin] = useState('');
  const [max, setMax] = useState('');
  const [amenity, setAmenity] = useState('');
  const [preferences, setPreferences] = useState<string[]>([]);
  const [budget, setBudget] = useState('');
  const validated = validateDailyBudget(budget);
  const count = [rating, min, max, amenity, sort !== 'relevance'].filter(Boolean).length;
  const allCities = !search && city === 'all' && !count;
  // The destination rail and available facilities come from the full catalog,
  // including when someone lands here with a city or search in the URL.
  const catalog = useAttractions({ locationId: 'all', sortBy: 'relevance', preferences: '', dailyBudgetPerPerson: 0 });
  const cities = useMemo(() => destinations(catalog.places), [catalog.places]);
  const amenities = useMemo(() => Array.from(new Set(catalog.places.flatMap(p => p.amenities)))
    .sort((a, b) => a.localeCompare(b, 'vi')), [catalog.places]);
  const useCatalog = allCities && !preferences.length && !validated.value;
  const filtered = useAttractions(useCatalog ? null : {
    ...(/^\d{2}$|^destination:|^area:|^all$/.test(city) ? { locationId: city } : { city }),
    search, minRating: rating, sortBy: sort,
    minPriceFrom: min ? Number(min) : undefined, maxPriceFrom: max ? Number(max) : undefined,
    amenities: amenity || undefined, preferences: user ? preferences.join(',') : '',
    dailyBudgetPerPerson: user && validated.valid ? validated.value : 0,
  });
  const { places, loading, error, retry } = useCatalog ? catalog : filtered;
  const selectedCity = cities.find(c => c.id === city)?.name;
  useEffect(() => { setPreferences([]); setBudget(''); }, [user?.id]);
  useEffect(() => { setPage(1); }, [places, theme]);
  const matches = places.filter(p => belongs(p, theme));
  const pages = Math.ceil(matches.length / PAGE_SIZE);
  const start = (page - 1) * PAGE_SIZE;
  const toResults = () => requestAnimationFrame(() => {
    results.current?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  });
  const resetFilters = () => {
    setRating(0); setMin(''); setMax(''); setAmenity(''); setSort('relevance');
  };
  const clear = () => {
    resetFilters(); setSearch(''); setCity('all'); setTheme(themes[0]); setPage(1);
  };
  const slide = (sign: number) => {
    const el = rail.current;
    if (el) el.scrollBy({ left: sign * el.clientWidth, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  };

  return <div className={s.page}>
    <header className={s.hero}>
      <img src="/images/travel/ha-long-1920.webp" srcSet="/images/travel/ha-long-960.webp 960w, /images/travel/ha-long-1920.webp 1920w" sizes="(max-width: 760px) 100vw, 1320px" alt="" fetchPriority="high"/>
      <div className={s.intro}>
        <span className={s.kicker}><Compass size={20}/>Khám phá Việt Nam</span>
        <h1>Hôm nay, bạn muốn đi đâu?</h1>
        <form role="search" className={s.search} onSubmit={e => { e.preventDefault(); setPage(1); toResults(); }}>
          <div className={s.location}>
            <MapPin size={21}/>
            <LocationCombobox label="Điểm đến" value={city} onChange={setCity}/>
          </div>
          <label>
            <Search size={21}/>
            <input type="search" aria-label="Tìm địa danh" value={search}
              onChange={e => setSearch(e.target.value)} placeholder="Tìm địa danh…"/>
          </label>
          <button type="submit">Tìm kiếm</button>
        </form>
      </div>
      <span className={s.credit}><MapPin size={15}/>Vịnh Hạ Long</span>
    </header>

    <nav className={s.themes} aria-label="Khám phá theo sở thích">
      {themes.map(t => <button key={t.id} type="button" aria-pressed={theme.id === t.id}
        data-testid={'explore-category-' + t.id} onClick={() => { setTheme(t); setPage(1); toResults(); }}>
        <t.icon size={23} strokeWidth={1.8}/>{t.title}
      </button>)}
    </nav>

    {cities.length > 0 && <section className={s.featured} aria-label="Điểm đến nổi bật">
      <div className={s.heading}>
        <h2>Điểm đến nổi bật</h2>
        <div className={s.arrows}>
          <button onClick={() => slide(-1)} aria-label="Điểm đến trước"><ChevronLeft/></button>
          <button onClick={() => slide(1)} aria-label="Điểm đến tiếp theo"><ChevronRight/></button>
        </div>
      </div>
      <div className={s.rail} ref={rail}>
        {cities.map(c => <button key={c.id} aria-pressed={city === c.id} onClick={() => {
          setCity(c.id); setSearch(''); setTheme(themes[0]); resetFilters(); setPage(1); toResults();
        }}>
          <img loading="lazy" src={c.image} alt=""/>
          <span><strong>{c.name}</strong>{c.count} điểm tham quan</span><ArrowUpRight/>
        </button>)}
      </div>
    </section>}

    <section className={s.results} ref={results} aria-label="Danh sách điểm tham quan" data-testid="explore-category-attraction">
      <div className={s.heading}>
        <h2>{theme.id === 'all' ? 'Địa điểm đáng trải nghiệm' : theme.title}</h2>
        <div className={s.controls}>
          <button aria-expanded={panel === 'hugo'} aria-controls="discover-options"
            onClick={() => setPanel(panel === 'hugo' ? null : 'hugo')}><Sparkles size={18}/>HuGo gợi ý</button>
          <button aria-expanded={panel === 'filters'} aria-controls="discover-options"
            onClick={() => setPanel(panel === 'filters' ? null : 'filters')}><SlidersHorizontal size={18}/>Bộ lọc{count ? ' (' + count + ')' : ''}</button>
        </div>
      </div>
      <div id="discover-options" hidden={!panel} className={s.panel}>
        <div hidden={panel !== 'filters'}>
          <div className={s.fields}>
            <label>Đánh giá
              <select aria-label="Đánh giá dịch vụ" value={rating} onChange={e => setRating(Number(e.target.value))}>
                <option value={0}>Tất cả</option><option value={4}>Từ 4/5</option><option value={4.5}>Từ 4,5/5</option>
              </select>
            </label>
            <label>Sắp xếp
              <select aria-label="Sắp xếp dịch vụ" value={sort} onChange={e => setSort(e.target.value)}>
                <option value="relevance">Mức độ phù hợp</option><option value="bayesian">Đánh giá đáng tin nhất</option>
                <option value="approvedDesc">Mới được duyệt</option><option value="priceAsc">Giá tăng dần</option><option value="priceDesc">Giá giảm dần</option>
              </select>
            </label>
            <label>Tiện ích
              <select aria-label="Tiện ích dịch vụ" value={amenity} onChange={e => setAmenity(e.target.value)}>
                <option value="">Tất cả</option>
                {amenities.map(a => <option key={a}>{a}</option>)}
              </select>
            </label>
            <label>Giá tối thiểu (đ)<input type="number" min="0" value={min} onChange={e => setMin(e.target.value)}/></label>
            <label>Giá tối đa (đ)<input type="number" min="0" value={max} onChange={e => setMax(e.target.value)}/></label>
          </div>
          <p>Giá trong danh mục chưa được xác minh. Giá 0 đ không có nghĩa là miễn phí.</p>
          <button onClick={resetFilters}>Xóa bộ lọc</button>
        </div>
        <div hidden={panel !== 'hugo'}>
          <h3>Gợi ý theo sở thích và ngân sách</h3>
          <p>{user ? 'HuGo dùng lựa chọn này để sắp xếp các địa điểm trong lần tìm kiếm này.' :
            <><Link to="/login" state={{ from: location.pathname + location.search }}>Đăng nhập</Link> để nhận gợi ý riêng cho bạn.</>}</p>
          <div className={s.prefs}>
            {PREFERENCE_OPTIONS.map(p => <button key={p.id} data-testid={'explore-preference-' + p.id} disabled={!user}
              aria-pressed={preferences.includes(p.id)}
              onClick={() => setPreferences(old => old.includes(p.id) ? old.filter(x => x !== p.id) : [...old,p.id])}>{p.label}</button>)}
          </div>
          <label>Ngân sách mỗi ngày / người (đ)
            <input data-testid="explore-budget" inputMode="numeric" disabled={!user} aria-invalid={!validated.valid}
              value={budget} onChange={e => setBudget(e.target.value)} placeholder="Ví dụ 1500000"/>
          </label>
          {!validated.valid && <p role="alert">{validated.error}</p>}
        </div>
      </div>
      <div className={s.status}>
        <span aria-live="polite" data-testid="catalog-result-total">{loading ? 'Đang tìm…' : error ? '' :
          matches.length + ' điểm tham quan' + (selectedCity ? ' tại ' + selectedCity : '')}</span>
        {(!allCities || theme.id !== 'all') && <button onClick={clear}><X size={16}/>Xóa lựa chọn</button>}
      </div>
      {loading ? <div className={s.grid} data-testid="explore-loading" aria-label="Đang tải điểm tham quan…">
        {Array.from({ length: 6 }, (_, i) => <div key={i} className={s.placeholder}/>)}
      </div> : error ? <CatalogState role="alert" tone="error" title="Chưa tải được điểm tham quan" actions={<button onClick={retry}>Thử lại</button>}/>
        : !matches.length ? <CatalogState role="status" testId="explore-empty" title="Chưa tìm thấy địa điểm phù hợp"
          text={sort === 'approvedDesc' ? 'Chưa có điểm mới được duyệt phù hợp. Hãy thử cách sắp xếp khác.' : 'Thử đổi điểm đến, chủ đề hoặc từ khóa.'} actions={<button onClick={clear}>Xem tất cả địa điểm</button>}/>
        : <div className={s.grid}>
          {matches.slice(start, start + PAGE_SIZE).map((place,i) =>
            <AttractionCard key={place.id} place={place} index={start + i}/>)}
        </div>}
      {!loading && !error && pages > 1 && <nav className={s.pager} aria-label="Phân trang điểm tham quan">
        <button aria-label="Trang trước" disabled={page === 1} onClick={() => { setPage(page - 1); toResults(); }}><ChevronLeft/></button>
        <span>Trang {page} / {pages}</span>
        <button aria-label="Trang sau" disabled={page === pages} onClick={() => { setPage(page + 1); toResults(); }}><ChevronRight/></button>
      </nav>}
      <a className={s.sources} href="/images/explore/credits.txt" target="_blank" rel="noreferrer">Nguồn ảnh điểm tham quan</a>
    </section>
  </div>;
}
