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
  MessageCircle,
  MessageSquareWarning,
  Newspaper,
  Route,
  Settings,
  ShieldCheck,
  Store,
  Users,
} from 'lucide-react';
import { BackofficeShell, NavGroup } from '../components/backoffice';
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
  useEffect(()=>{
    if(delegated)void AdminTeamService.myPermissions().then(setGrants).catch(()=>setGrants([]));
    else void AdminTeamService.ownerStatus().then(v=>setIsOwner(v.isOwner)).catch(()=>setIsOwner(false));
  },[delegated]);
  const required=(route:string):AdminPermission|null=>route==='/admin'?'VIEW_ANALYTICS':
    route.includes('partner-applications')||route.includes('businesses')?'MANAGE_PARTNERS':
    route.includes('promotions')?'MANAGE_HOTELS':
    route.includes('hotels')?'APPROVE_HOTELS':route.includes('bookings')?'MANAGE_BOOKINGS':
    route.includes('reviews')?'MANAGE_REVIEWS':route.includes('users')?'MANAGE_CUSTOMERS':
    route.includes('travel-web')||route.includes('language-lexicon')?null:'MANAGE_WEBSITE_CONTENT';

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

  // Thứ tự nhóm dùng chung với Kênh đối tác: Tổng quan → Vận hành hằng ngày → Đối tác/dịch vụ → Nội dung → Hệ thống (cuối).
  const nav = useMemo<NavGroup[]>(() => [
    {
      items: [
        { to: '/admin', label: 'Bảng điều khiển', icon: LayoutDashboard, end: true },
      ],
    },
    {
      label: 'Vận hành',
      items: [
        { to: '/admin/bookings', label: 'Booking toàn hệ thống', icon: CalendarCheck, badge: badges.pendingBookings },
        { to: '/admin/users', label: 'Người dùng & vai trò', icon: Users },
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
        { to: '/admin/blogs', label: 'Cẩm nang / Blog', icon: Newspaper, badge: badges.pendingBlogs },
        { to: '/admin/reviews', label: 'Đánh giá & báo cáo', icon: MessageSquareWarning },
        { to: '/admin/community', label: 'Cộng đồng du lịch', icon: MessageCircle },
      ],
    },
    {
      label: 'Nội dung website',
      items: [
        { to: '/admin/cms', label: 'CMS trang chủ', icon: LayoutTemplate },
        { to: '/admin/promotions', label: 'Ưu đãi', icon: BadgePercent },
      ],
    },
    {
      label: 'Trí tuệ nhân tạo',
      items: [
        { to: '/admin/travel-web', label: 'Nguồn web & kiến thức', icon: BookOpen },
        { to: '/admin/language-lexicon', label: 'Từ điển tiếng Việt', icon: Languages },
      ],
    },
    {
      label: 'Hệ thống',
      items: [
        { to: '/admin/team', label: 'Quản trị viên', icon: ShieldCheck, hidden: !isOwner },
        { to: '/admin/settings', label: 'Cài đặt', icon: Settings },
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
    />
  );
};
