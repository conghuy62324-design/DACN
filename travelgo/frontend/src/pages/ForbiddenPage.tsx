import React from 'react';
import { Link } from 'react-router-dom';
import { Home, LogIn, ShieldX } from 'lucide-react';
import '../styles/hg-catalog.css';

export const ForbiddenPage: React.FC = () => (
  <div className="hg-cat hg-cat--standalone hg-collection hg-p-misc hg-p-error hg-err">
    <div className="hg-container hg-cat-errorpage">
      <div className="hg-cat-errorcard">
        <Link to="/" className="hg-cat-brand">HuGo Travel</Link>
        <span className="hg-cat-errorcard__icon hg-cat-errorcard__icon--danger" aria-hidden="true">
          <ShieldX size={36} />
        </span>
        <span className="hg-cat-errorcard__code">403</span>
        <h1>Bạn không có quyền truy cập</h1>
        <p>Tài khoản này chưa được cấp quyền vào khu vực này.</p>
        <div className="hg-cat-errorcard__actions">
          <Link to="/" className="hg-cat-btn hg-cat-btn--cta hg-cat-btn--lg">
            <Home size={18} aria-hidden="true" />
            <span>Về trang chủ</span>
          </Link>
          <Link to="/login" className="hg-cat-btn hg-cat-btn--outline hg-cat-btn--lg">
            <LogIn size={18} aria-hidden="true" />
            <span>Đổi tài khoản</span>
          </Link>
        </div>
      </div>
    </div>
  </div>
);
