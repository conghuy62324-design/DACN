import React, { useEffect, useMemo, useState } from 'react';
import {
  BadgePercent,
  BookOpen,
  Building2,
  CalendarCheck,
  FileCheck2,
  Languages,
  LayoutDashboard,
  LayoutTemplate,
  MapPinned,
  MessageSquareWarning,
  Newspaper,
  Route,
  Settings,
  ShieldOff,
  Siren,
  Store,
  ThumbsDown,
  Users,
} from 'lucide-react';
import { Outlet, useLocation } from 'react-router-dom';
import { BackofficeShell, EmptyState, NavGroup } from '../components/backoffice';
import { AdminDashboardData, PlatformService } from '../services/platformService';
import {useAuth} from '../context/AuthContext';
import {AdminTeamService,type AdminPermission} from '../services/adminTeamService';

type Badges = Partial<Pick<AdminDashboardData, 'pendingPartners' | 'pendingPlaces' | 'pendingTours' | 'pendingBlogs' | 'pendingBookings'>>;

const hotelDomainEnabled = import.meta.env.VITE_HOTEL_DOMAIN_ENABLED === 'true';

export const AdminLayout: React.FC = () => {
  const [badges, setBadges] = useState<Badges>({});
  const {hasRole}=useAuth();
  const delegated=hasRole('ADMIN')&&!hasRole('SUPER_ADMIN');
  const [isOwner,setIsOwner]=useState(false);
  const [grants,setGrants]=useState<AdminPermission[]>([]);
  const [grantsLoaded,setGrantsLoaded]=useState(false);
  const {pathname}=useLocation();
  useEffect(()=>{
    if(delegated)void AdminTeamService.myPermissions().then(setGrants).catch(()=>setGrants([])).finally(()=>setGrantsLoaded(true));
    else void AdminTeamService.ownerStatus().then(v=>setIsOwner(v.isOwner)).catch(()=>setIsOwner(false));
  },[delegated]);
  // Khớp quyền backend: /ai-local/admin/emergency/* và restaurant-promotions cần MANAGE_BOOKINGS, bad-answers cần MANAGE_REVIEWS.
  const required=(route:string):AdminPermission|null=>route==='/admin'||route==='/admin/'?'VIEW_ANALYTICS':
    route.includes('partner-applications')||route.includes('businesses')?'MANAGE_PARTNERS':
    route.includes('hugo-restaurant-promotions')||route.includes('emergency')?'MANAGE_BOOKINGS':
    route.includes('ai-bi-che')?'MANAGE_REVIEWS':
    route.includes('promotions')?'MANAGE_HOTELS':
    route.includes('hotels')?'APPROVE_HOTELS':route.includes('bookings')?'MANAGE_BOOKINGS':
    route.includes('reviews')?'MANAGE_REVIEWS':route.includes('users')?'MANAGE_CUSTOMERS':
    route.includes('travel-web')||route.includes('language-lexicon')?null:'MANAGE_WEBSITE_CONTENT';
  // Quản trị viên được uỷ quyền vào thẳng URL không được cấp: chặn ở giao diện (menu đã ẩn mục này).
  const routeNeed=required(pathname);
  const blocked=delegated&&grantsLoaded&&(pathname.startsWith('/admin/team')||routeNeed===null||!grants.includes(routeNeed));

  useEffect(() => {
    let live = true;
    // Một lần khi layout mount. Lỗi thì không hiện badge, không chặn layout.
    PlatformService.getAdminDashboard()
      .then((data) => {
        if (live && data) setBadges(data);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);

  const nav = useMemo<NavGroup[]>(() => [
    {
      items: [
        { to: '/admin', label: 'Bảng điều khiển', icon: LayoutDashboard, end: true },
      ],
    },
    {
      label: 'Đối tác',
      items: [
        { to: '/admin/partner-applications', label: 'Hồ sơ đối tác', icon: FileCheck2, badge: badges.pendingPartners },
        { to: '/admin/businesses', label: 'Cơ sở kinh doanh', icon: Store },
      ],
    },
    {
      label: 'Kiểm duyệt',
      items: [
        { to: '/admin/hotels', label: 'Khách sạn', icon: Building2, hidden: !hotelDomainEnabled },
        { to: '/admin/places', label: 'Địa điểm', icon: MapPinned, badge: badges.pendingPlaces },
        { to: '/admin/tours', label: 'Tour', icon: Route, badge: badges.pendingTours },
        { to: '/admin/blogs', label: 'Bài viết', icon: Newspaper, badge: badges.pendingBlogs },
        { to: '/admin/reviews', label: 'Đánh giá & báo cáo', icon: MessageSquareWarning },
      ],
    },
    {
      label: 'Vận hành',
      items: [
        { to: '/admin/bookings', label: 'Booking toàn hệ thống', icon: CalendarCheck, badge: badges.pendingBookings },
        { to: '/admin/users', label: 'Người dùng & vai trò', icon: Users },
        { to: '/admin/emergency', label: 'Sự việc khẩn cấp', icon: Siren },
        { to: '/admin/team', label: 'Quản trị viên', icon: Users, hidden: !isOwner },
      ],
    },
    {
      label: 'Nội dung website',
      items: [
        { to: '/admin/cms', label: 'CMS trang chủ', icon: LayoutTemplate },
        { to: '/admin/promotions', label: 'Ưu đãi', icon: BadgePercent },
        { to: '/admin/hugo-restaurant-promotions', label: 'Khuyến mãi nhà hàng HuGo', icon: BadgePercent },
      ],
    },
    {
      label: 'Hệ thống',
      items: [
        { to: '/admin/settings', label: 'Cài đặt', icon: Settings },
      ],
    },
    {
      label: 'Trí tuệ nhân tạo',
      items: [
        { to: '/admin/travel-web', label: 'Nguồn web & kiến thức', icon: BookOpen },
        { to: '/admin/language-lexicon', label: 'Từ điển tiếng Việt', icon: Languages },
        { to: '/admin/ai-bi-che', label: 'Câu trả lời bị chê', icon: ThumbsDown },
      ],
    },
  ].map(group=>({...group,items:group.items.map(item=>{const req=required(item.to);return {...item,
    hidden:item.hidden || (delegated && (item.to==='/admin/team' || req===null || !grants.includes(req)))
  };})})), [badges,delegated,grants,isOwner]);

  return (
    <BackofficeShell
      area="admin"
      brandSubtitle="Quản trị hệ thống"
      roleLabel="Quản trị viên"
      nav={nav}
    >
      {blocked ? (
        <div className="hg-p-admin">
          <EmptyState icon={ShieldOff} title="Bạn chưa được cấp quyền vào mục này." description="Liên hệ quản trị viên chính nếu cần quyền truy cập." />
        </div>
      ) : delegated && !grantsLoaded ? (
        <p role="status" className="hgbo-note">Đang kiểm tra quyền…</p>
      ) : (
        <Outlet />
      )}
    </BackofficeShell>
  );
};
