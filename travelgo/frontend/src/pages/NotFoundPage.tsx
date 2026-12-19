import React from 'react';
import { Link } from 'react-router-dom';
import { Compass, Home, MapPin } from 'lucide-react';
import '../styles/hg-catalog.css';

export const NotFoundPage: React.FC = () => {
  return (
    <div className="hg-cat hg-collection hg-p-misc hg-p-error hg-err">
      <div className="hg-container hg-cat-errorpage">
        <div className="hg-cat-errorcard">
          <span className="hg-cat-errorcard__icon" aria-hidden="true">
            <Compass size={36} />
          </span>
          <span className="hg-cat-errorcard__code">404</span>
          <h1>Không tìm thấy trang</h1>
          <p>Đường dẫn có thể đã đổi hoặc không còn tồn tại.</p>

          <div className="hg-cat-errorcard__actions">
            <Link to="/" className="hg-cat-btn hg-cat-btn--cta hg-cat-btn--lg">
              <Home size={18} aria-hidden="true" />
              <span>Về trang chủ</span>
            </Link>
            <Link to="/explore" className="hg-cat-btn hg-cat-btn--outline hg-cat-btn--lg">
              <MapPin size={18} aria-hidden="true" />
              <span>Khám phá</span>
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
};
