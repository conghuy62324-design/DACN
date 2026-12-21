import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  BookOpen,
  CalendarDays,
  Heart,
  Map,
  MapPinned,
  MessageCircle,
  Navigation,
  Route,
  ShieldCheck,
  Sparkles,
  Ticket,
  Users,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

interface RailItem {
  label: string;
  path: string;
  icon: React.ReactNode;
}

export const SideHoverRail: React.FC = () => {
  const location = useLocation();
  const { user } = useAuth();
  const canUseAssistant = !user || user.roles.includes('CUSTOMER');

  const isActive = (path: string) =>
    path === '/' ? location.pathname === '/' : location.pathname === path || location.pathname.startsWith(path + '/');

  const groupServices: RailItem[] = [
    { label: 'Lịch trình', path: '/tour-planner', icon: <CalendarDays size={20} aria-hidden="true" /> },
    { label: 'Tour du lịch', path: '/tours', icon: <Route size={20} aria-hidden="true" /> },
    { label: 'Vé tham quan', path: '/tickets', icon: <Ticket size={20} aria-hidden="true" /> },
    { label: 'Chỉ đường', path: '/dan-duong', icon: <Navigation size={20} aria-hidden="true" /> },
  ];

  const groupCommunity: RailItem[] = [
    { label: 'Cẩm nang du lịch', path: '/blog', icon: <BookOpen size={20} aria-hidden="true" /> },
    { label: 'Cộng đồng du lịch', path: '/community', icon: <Users size={20} aria-hidden="true" /> },
  ];

  const groupPersonal: RailItem[] = [
    { label: 'My Travel Map', path: '/travel-map', icon: <MapPinned size={20} aria-hidden="true" /> },
    { label: 'Chuyến đi của tôi', path: '/my-trips', icon: <Map size={20} aria-hidden="true" /> },
    { label: 'Tin nhắn đối tác', path: '/messages', icon: <MessageCircle size={20} aria-hidden="true" /> },
    { label: 'Yêu thích', path: '/favorites', icon: <Heart size={20} aria-hidden="true" /> },
    { label: 'Hẹn giờ an toàn', path: '/hen-gio-an-toan', icon: <ShieldCheck size={20} aria-hidden="true" /> },
  ];

  const renderGroup = (items: RailItem[]) => (
    <div className="hg-rail-group">
      {items.map((item) => {
        const active = isActive(item.path);
        return (
          <Link
            key={item.path}
            to={item.path}
            className={'hg-rail-item' + (active ? ' is-active' : '')}
            aria-current={active ? 'page' : undefined}
            title={item.label}
          >
            <span className="hg-rail-icon">{item.icon}</span>
            <span className="hg-rail-label">{item.label}</span>
          </Link>
        );
      })}
    </div>
  );

  return (
    <aside className="hg-rail" aria-label="Thanh công cụ bên trái">
      <div className="hg-rail-scroll">
        {renderGroup(groupServices)}
        <div className="hg-rail-divider" role="separator" />
        {renderGroup(groupCommunity)}
        <div className="hg-rail-divider" role="separator" />
        {renderGroup(groupPersonal)}
      </div>

      {canUseAssistant && (
        <div className="hg-rail-footer">
          <Link
            to="/assistant"
            className={'hg-rail-ai' + (isActive('/assistant') ? ' is-active' : '')}
            aria-current={isActive('/assistant') ? 'page' : undefined}
            title="Trò chuyện với HuGo AI"
          >
            <span className="hg-rail-ai-icon">
              <Sparkles size={18} aria-hidden="true" />
            </span>
            <span className="hg-rail-ai-label">Trò chuyện với HuGo AI</span>
          </Link>
        </div>
      )}
    </aside>
  );
};
