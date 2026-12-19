import { Link } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';
import { useSectionReveal } from '../../hooks/useSectionReveal';
import { TravelPhoto } from '../hotels/TravelPhoto';

const services = [
  { title: 'Khám phá', description: 'Tìm điểm đến cho chuyến đi tiếp theo', to: '/explore', photo: 'fansipan-clouds', layout: 'feature' },
  { title: 'Nhà hàng', description: 'Thưởng thức đặc sản địa phương', to: '/restaurants', photo: 'bun-cha-ha-noi', layout: 'food' },
  { title: 'Lập lịch trình', description: 'Sắp xếp hành trình trên bản đồ', to: '/tour-planner', photo: 'xuan-huong', layout: 'wide' },
  { title: 'Tour du lịch', description: 'Chọn hành trình trọn gói', to: '/tours', photo: 'ha-long-bay' },
  { title: 'Vé tham quan', description: 'Tìm vé cho điểm đến', to: '/tickets', photo: 'fansipan-cable' },
  { title: 'Cẩm nang', description: 'Kinh nghiệm từ người đi trước', to: '/blog', photo: 'hue-citadel' },
];

export function ServiceLinks() {
  const ref = useSectionReveal<HTMLElement>();
  return (
    <section ref={ref} className="hg-discover" aria-labelledby="hg-services-title">
      <header>
        <h2 id="hg-services-title">Khám phá theo&nbsp;cách <span>của bạn</span></h2>
        <p>Mọi trải nghiệm bạn cần cho một hành trình đáng nhớ.</p>
      </header>
      <nav className="hg-services" aria-label="Các dịch vụ du lịch">
        {services.map(({ title, description, to, photo, layout }) => (
          <Link key={to} to={to} className="hg-service" data-layout={layout}>
            <span className="hg-service-photo" aria-hidden="true">
              <TravelPhoto assetId={photo} sizes={layout === 'wide' ? '1280px' :
                '(max-width: 767px) 96vw, (max-width: 1023px) 50vw, (max-width: 1366px) 34vw, 432px'} />
            </span>
            <span className="hg-service-arrow" aria-hidden="true"><ArrowUpRight size={20}/></span>
            <span className="hg-service-text">
              <b>{title}</b>
              <small>{description}</small>
            </span>
          </Link>
        ))}
      </nav>
    </section>
  );
}
