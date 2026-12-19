import { useMemo, useState } from 'react';
import { MapPin, Search, SlidersHorizontal, UtensilsCrossed } from 'lucide-react';
import { CatalogBreadcrumb, CatalogFeedback, CatalogPagination, CatalogState } from '../components/explore/CatalogPageFilters';
import { ServiceFilters } from '../components/explore/ServiceFilters';
import { LocationCombobox } from '../components/common/LocationCombobox';
import { categories, useRestaurantCatalog } from './restaurants/useRestaurantCatalog';
import { restaurantImages } from './restaurants/RestaurantPhotos';
import { RestaurantCard } from './restaurants/RestaurantCard';
import '../styles/hg-catalog.css';
import s from './restaurants/Restaurants.module.css';

function RestaurantSearchBar({ catalog: c, choice, select }: ReturnType<typeof useRestaurantCatalog>) {
  const [open, setOpen] = useState(false);
  const count = Object.values(c.filters).filter(Boolean).length + Number(c.rating > 0) + Number(c.sort !== 'relevance');
  return (
    <section aria-label="Tìm và lọc dịch vụ">
      <div className={s.bar}>
        <div className={s.location}>
          <MapPin size={22} aria-hidden="true"/>
          <LocationCombobox label="Điểm đến dịch vụ" value={c.city} onChange={c.setCity}/>
        </div>
        <label className={s.search}>
          <Search size={22} aria-hidden="true"/>
          <input type="search" aria-label="Tìm kiếm dịch vụ" placeholder="Tìm nhà hàng, món ăn, địa chỉ"
            value={c.search} onChange={e => c.setSearch(e.target.value)}/>
        </label>
        <button className={s.filters} type="button" aria-expanded={open} aria-controls="restaurant-filters"
          onClick={() => setOpen(!open)}>
          <SlidersHorizontal size={20} aria-hidden="true"/>Bộ lọc{count > 0 && <span>{count}</span>}
        </button>
      </div>
      <div id="restaurant-filters" className={s.panel} hidden={!open}>
        <ServiceFilters value={c.filters} onChange={c.setFilters} category={c.category} sort={c.sort} onSort={c.setSort}
          extra={<label className="hg-cat-field">
            <span>Đánh giá khách hàng</span>
            <select aria-label="Đánh giá dịch vụ" className="hg-cat-select" value={c.rating} onChange={e => c.setRating(Number(e.target.value))}>
              <option value={0}>Tất cả</option>
              <option value={4}>Từ 4/5, có lượt đánh giá</option>
              <option value={4.5}>Từ 4,5/5, có lượt đánh giá</option>
            </select>
          </label>}/>
      </div>
      <div className={s.categories} role="group" aria-label="Danh mục ẩm thực">
        {categories.map(category => (
          <button key={category.key} type="button" aria-pressed={choice.key === category.key}
            onClick={() => select(category)}>
            <category.Icon size={20} aria-hidden="true"/>{category.label}
          </button>
        ))}
      </div>
    </section>
  );
}

export function RestaurantsPage() {
  const view = useRestaurantCatalog();
  const { catalog } = view;
  const photos = useMemo(() => restaurantImages(catalog.items), [catalog.items]);
  return (
    <div className={'hg-cat ' + s.page}>
      <div className={s.inner}>
        <CatalogBreadcrumb items={[{ label:'Trang chủ', to:'/' }, { label:'Nhà hàng' }]}/>
        <h1>Hôm nay <span>ăn gì<svg viewBox="0 0 146 15" preserveAspectRatio="none" aria-hidden="true">
          <path fill="currentColor" d="M1 12C26 1 97-5 141 6Q149 9 143 11C96 5 53 7 4 15Q0 15 1 12Z"/>
        </svg></span>?</h1>
        <RestaurantSearchBar {...view}/>
        <section aria-label="Danh sách nhà hàng">
          <h2 className={s.result} aria-live="polite">
            {catalog.loading ? 'Đang lọc…' : catalog.error ? 'Nhà hàng' : catalog.meta.total + ' nhà hàng'}
          </h2>
          <CatalogFeedback {...catalog}/>
          {catalog.loading ? (
            <div className={s.grid} role="status" aria-label="Đang tải nhà hàng…">
              {Array.from({ length: 6 }, (_, i) => <div className={s.skeleton} key={i} aria-hidden="true"><i/><i/><i/></div>)}
            </div>
          ) : !catalog.error && (catalog.items.length ? (
            <div className={s.grid}>
              {catalog.items.map((place, i) => <RestaurantCard key={place.id} rest={place} order={i} images={photos[i]}/>)}
            </div>
          ) : <CatalogState role="status" icon={<UtensilsCrossed size={32} aria-hidden="true"/>}
              title="Chưa có nhà hàng phù hợp"
              text="Chưa có nhà hàng tại địa điểm này. Bạn có thể đổi điểm đến hoặc nới bộ lọc." />)}
          <CatalogPagination {...catalog}/>
        </section>
      </div>
    </div>
  );
}
