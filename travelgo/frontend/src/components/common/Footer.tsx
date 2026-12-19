import { Link } from 'react-router-dom';
import { ArrowRight, ArrowUpRight } from 'lucide-react';
import { HuGoLogo } from './Navbar';
import { HuGoBotHead } from '../brand/HuGoBrand';
import { useSectionReveal } from '../../hooks/useSectionReveal';
import '../../styles/hg-shell.css';

const exploreLinks = [
  ['Khách sạn', '/hotels'],
  ['Nhà hàng', '/restaurants'],
  ['Điểm đến & trải nghiệm', '/explore'],
  ['Tour du lịch', '/tours'],
  ['Vé tham quan', '/tickets'],
];

const tripLinks = [
  ['Lập lịch trình', '/tour-planner'],
  ['Lịch trình AI đã lưu', '/lich-trinh'],
  ['Chuyến đi của tôi', '/my-trips'],
  ['Cẩm nang', '/blog'],
  ['Hẹn giờ an toàn', '/hen-gio-an-toan'],
];

export const Footer = () => {
  const ref = useSectionReveal<HTMLDivElement>();
  const email = import.meta.env.VITE_PUBLIC_CONTACT_EMAIL;
  const phone = import.meta.env.VITE_PUBLIC_CONTACT_PHONE;
  return (
    <footer className="hg-footer">
      <div ref={ref} className="hg-footer-inner">
        <div className="hg-footer-grid hg-footer-grid--4">
          <div className="hg-footer-brand">
            <HuGoLogo />
            <p className="hg-footer-intro">Khám phá Việt Nam cùng HuGoTravel, từ những quán ăn trong ngõ nhỏ đến hành trình xuyên Việt.</p>
            <Link to="/tro-ly-hugo" className="hg-footer-hugo-btn">
              <HuGoBotHead size={26} /> Khám phá Trợ lý HuGo
              <ArrowRight size={16} aria-hidden="true" />
            </Link>
          </div>
          <nav className="hg-footer-col hg-footer-col--explore" aria-labelledby="hg-footer-explore">
            <h2 id="hg-footer-explore">Khám phá</h2>
            <ul>
              {exploreLinks.map(([label, to]) => (
                <li key={to}>
                  <Link to={to}>{label}</Link>
                </li>
              ))}
            </ul>
          </nav>
          <nav className="hg-footer-col hg-footer-col--trip" aria-labelledby="hg-footer-trip">
            <h2 id="hg-footer-trip">Chuyến đi &amp; an toàn</h2>
            <ul>
              {tripLinks.map(([label, to]) => (
                <li key={to}>
                  <Link to={to}>{label}</Link>
                </li>
              ))}
            </ul>
          </nav>
          <nav className="hg-footer-col hg-footer-col--support" aria-labelledby="hg-footer-support">
            <h2 id="hg-footer-support">Hỗ trợ &amp; chính sách</h2>
            <ul>
              <li>
                <Link to="/become-partner">
                  Trở thành đối tác
                  <ArrowUpRight size={14} aria-hidden="true" />
                </Link>
              </li>
              <li>
                <Link to="/terms">Điều khoản sử dụng</Link>
              </li>
              <li>
                <Link to="/privacy">Quyền riêng tư</Link>
              </li>
              <li>
                <Link to="/photo-credits">Nguồn ảnh</Link>
              </li>
              {email && (
                <li>
                  <a href={'mailto:' + email}>{email}</a>
                </li>
              )}
              {phone && (
                <li>
                  <a href={'tel:' + phone}>{phone}</a>
                </li>
              )}
            </ul>
          </nav>
        </div>
        <div className="hg-footer-bottom">
          <span>© {new Date().getFullYear()} HuGo Travel</span>
          <span>Thông tin dịch vụ cần được kiểm tra trước khi đặt.</span>
        </div>
      </div>
    </footer>
  );
};
