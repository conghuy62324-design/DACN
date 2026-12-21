import React, { Suspense } from 'react';
import { Route, Routes } from 'react-router-dom';
import { ProtectedRoute } from './ProtectedRoute';

const PhotoCreditsPage=React.lazy(()=>import('../pages/PhotoCreditsPage'));

const CustomerLayout=React.lazy(()=>import('../layouts/CustomerLayout').then(m=>({default:m.CustomerLayout})));
const AdminLayout=React.lazy(()=>import('../layouts/AdminLayout').then(m=>({default:m.AdminLayout})));
const PartnerLayout=React.lazy(()=>import('../layouts/PartnerLayout').then(m=>({default:m.PartnerLayout})));
const HomePage=React.lazy(()=>import('../pages/HomePage').then(m=>({default:m.HomePage})));
const ExplorePage=React.lazy(()=>import('../pages/ExplorePage').then(m=>({default:m.ExplorePage})));
const TicketsPage=React.lazy(()=>import('../pages/TicketsPage').then(m=>({default:m.TicketsPage})));
const TicketDetailPage=React.lazy(()=>import('../pages/TicketDetailPage').then(m=>({default:m.TicketDetailPage})));
const HotelSearchPage=React.lazy(()=>import('../pages/HotelSearchPage').then(m=>({default:m.HotelSearchPage})));
const HotelsPage=React.lazy(()=>import('../pages/HotelsPage').then(m=>({default:m.HotelsPage})));
const RestaurantsPage=React.lazy(()=>import('../pages/RestaurantsPage').then(m=>({default:m.RestaurantsPage})));
const PlaceDetailPage=React.lazy(()=>import('../pages/PlaceDetailPage').then(m=>({default:m.PlaceDetailPage})));
const DestinationGuidePage=React.lazy(()=>import('../pages/DestinationGuidePage').then(m=>({default:m.DestinationGuidePage})));
const ToursPage=React.lazy(()=>import('../pages/ToursPage').then(m=>({default:m.ToursPage})));
const TourDetailPage=React.lazy(()=>import('../pages/TourDetailPage').then(m=>({default:m.TourDetailPage})));
const TourPlannerPage=React.lazy(()=>import('../pages/TourPlannerPage').then(m=>({default:m.TourPlannerPage})));
const AssistantPage=React.lazy(()=>import('../pages/AssistantPage').then(m=>({default:m.AssistantPage})));
const GoogleExplorePage=React.lazy(()=>import('../pages/GoogleExplorePage').then(m=>({default:m.GoogleExplorePage})));
const PublicAssistantPage=React.lazy(()=>import('../pages/PublicAssistantPage').then(m=>({default:m.PublicAssistantPage})));
const IntegrationPolicyPage=React.lazy(()=>import('../pages/IntegrationPolicyPage').then(m=>({default:m.IntegrationPolicyPage})));
const MyTripsPage=React.lazy(()=>import('../pages/MyTripsPage').then(m=>({default:m.MyTripsPage})));
const TripDetailPage=React.lazy(()=>import('../pages/TripDetailPage').then(m=>({default:m.TripDetailPage})));
const BlogPage=React.lazy(()=>import('../pages/BlogPage').then(m=>({default:m.BlogPage})));
const BlogDetailPage=React.lazy(()=>import('../pages/BlogDetailPage').then(m=>({default:m.BlogDetailPage})));
const BlogCreatePage=React.lazy(()=>import('../pages/BlogCreatePage').then(m=>({default:m.BlogCreatePage})));
const CommunityPage=React.lazy(()=>import('../pages/CommunityPage').then(m=>({default:m.CommunityPage})));
const CommunityCreatePage=React.lazy(()=>import('../pages/CommunityCreatePage').then(m=>({default:m.CommunityCreatePage})));
const CommunityPostDetailPage=React.lazy(()=>import('../pages/CommunityPostDetailPage').then(m=>({default:m.CommunityPostDetailPage})));
const MyTravelMapPage=React.lazy(()=>import('../pages/MyTravelMapPage').then(m=>({default:m.MyTravelMapPage})));
const LoginPage=React.lazy(()=>import('../pages/LoginPage').then(m=>({default:m.LoginPage})));
const RegisterPage=React.lazy(()=>import('../pages/RegisterPage').then(m=>({default:m.RegisterPage})));
const ForgotPasswordPage=React.lazy(()=>import('../pages/ForgotPasswordPage').then(m=>({default:m.ForgotPasswordPage})));
const AdminInvitationPage=React.lazy(()=>import('../pages/AdminInvitationPage').then(m=>({default:m.AdminInvitationPage})));
const AdminTeamPage=React.lazy(()=>import('../pages/admin/AdminTeamPage').then(m=>({default:m.AdminTeamPage})));
const ProfilePage=React.lazy(()=>import('../pages/ProfilePage').then(m=>({default:m.ProfilePage})));
const AccountSettingsPage=React.lazy(()=>import('../pages/AccountSettingsPage').then(m=>({default:m.AccountSettingsPage})));
const FavoritesPage=React.lazy(()=>import('../pages/FavoritesPage').then(m=>({default:m.FavoritesPage})));
const BookingsPage=React.lazy(()=>import('../pages/BookingsPage').then(m=>({default:m.BookingsPage})));
const BecomePartnerPage=React.lazy(()=>import('../pages/BecomePartnerPage').then(m=>({default:m.BecomePartnerPage})));
const ForbiddenPage=React.lazy(()=>import('../pages/ForbiddenPage').then(m=>({default:m.ForbiddenPage})));
const NotFoundPage=React.lazy(()=>import('../pages/NotFoundPage').then(m=>({default:m.NotFoundPage})));
const TravelWebPage=React.lazy(()=>import('../pages/admin/TravelWebPage'));
const AdminDashboardPage=React.lazy(()=>import('../pages/admin/AdminDashboardPage').then(m=>({default:m.AdminDashboardPage})));
const PartnerApplicationsPage=React.lazy(()=>import('../pages/admin/PartnerApplicationsPage').then(m=>({default:m.PartnerApplicationsPage})));
const AdminSectionPage=React.lazy(()=>import('../pages/admin/AdminSectionPage').then(m=>({default:m.AdminSectionPage})));
const LanguageLexiconPage=React.lazy(()=>import('../pages/admin/LanguageLexiconPage'));
const AdminModerationPage=React.lazy(()=>import('../pages/admin/AdminModerationPage').then(m=>({default:m.AdminModerationPage})));
const PartnerDashboardPage=React.lazy(()=>import('../pages/partner/PartnerDashboardPage').then(m=>({default:m.PartnerDashboardPage})));
const PartnerSectionPage=React.lazy(()=>import('../pages/partner/PartnerSectionPage').then(m=>({default:m.PartnerSectionPage})));
const PartnerResourceListPage=React.lazy(()=>import('../pages/partner/PartnerResourceListPage').then(m=>({default:m.PartnerResourceListPage})));
const PartnerResourceFormPage=React.lazy(()=>import('../pages/partner/PartnerResourceFormPage').then(m=>({default:m.PartnerResourceFormPage})));
const PartnerBookingsPage=React.lazy(()=>import('../pages/partner/PartnerBookingsPage').then(m=>({default:m.PartnerBookingsPage})));
const HotelCheckoutPage=React.lazy(()=>import('../pages/HotelCheckoutPage'));
const HotelManagementPage=React.lazy(()=>import('../pages/partner/HotelManagementPage'));
const AdminHotelModerationPage=React.lazy(()=>import('../pages/admin/AdminHotelModerationPage').then(m=>({default:m.AdminHotelModerationPage})));
const AdminBusinessesPage=React.lazy(()=>import('../pages/admin/AdminBusinessesPage').then(m=>({default:m.AdminBusinessesPage})));
const AdminBookingsPage=React.lazy(()=>import('../pages/admin/AdminBookingsPage').then(m=>({default:m.AdminBookingsPage})));
const AdminReviewsPage=React.lazy(()=>import('../pages/admin/AdminReviewsPage').then(m=>({default:m.AdminReviewsPage})));
const AdminUsersPage=React.lazy(()=>import('../pages/admin/AdminUsersPage').then(m=>({default:m.AdminUsersPage})));
const AdminCmsPage=React.lazy(()=>import('../pages/admin/AdminCmsPage').then(m=>({default:m.AdminCmsPage})));
const AdminBannerEditorPage=React.lazy(()=>import('../pages/admin/AdminBannerEditorPage').then(m=>({default:m.AdminBannerEditorPage})));
const AdminPromotionsPage=React.lazy(()=>import('../pages/admin/AdminPromotionsPage').then(m=>({default:m.AdminPromotionsPage})));
const AdminSettingsPage=React.lazy(()=>import('../pages/admin/AdminSettingsPage').then(m=>({default:m.AdminSettingsPage})));
const AdminCommunityPage=React.lazy(()=>import('../pages/admin/AdminCommunityPage').then(m=>({default:m.AdminCommunityPage})));
const PartnerHotelOnboardingPage=React.lazy(()=>import('../pages/partner/PartnerHotelOnboardingPage').then(m=>({default:m.PartnerHotelOnboardingPage})));
const PartnerReviewsPage=React.lazy(()=>import('../pages/partner/PartnerReviewsPage').then(m=>({default:m.PartnerReviewsPage})));
const DirectMessagesPage=React.lazy(()=>import('../pages/DirectMessagesPage').then(m=>({default:m.DirectMessagesPage})));
const OfflineSafetyPage=React.lazy(()=>import('../pages/safety/OfflineSafetyPage'));
const SafetyTimerPage=React.lazy(()=>import('../pages/safety/SafetyTimerPage'));
const RelativePage=React.lazy(()=>import('../pages/safety/RelativePage'));
const AdminEmergencyPage=React.lazy(()=>import('../pages/admin/AdminEmergencyPage'));
const AdminBadAnswersPage=React.lazy(()=>import('../pages/admin/AdminBadAnswersPage'));
const AdminHugoRestaurantPromotionsPage=React.lazy(()=>import('../pages/admin/AdminHugoRestaurantPromotionsPage'));
const PartnerAiRequestsPage=React.lazy(()=>import('../pages/partner/PartnerAiRequestsPage'));
const PartnerEmergencyPage=React.lazy(()=>import('../pages/partner/PartnerEmergencyPage'));
const PartnerPromotionsPage=React.lazy(()=>import('../pages/partner/PartnerPromotionsPage'));
const AiTripPlansPage=React.lazy(()=>import('../pages/AiTripPlansPage'));
const HuGoAssistantPage=React.lazy(()=>import('../pages/HuGoAssistantPage'));
const NavigationPage=React.lazy(()=>import('../pages/NavigationPage'));

const Loading=()=> <div className="grid min-h-[45vh] place-items-center text-sm font-bold text-slate-500">Đang tải module…</div>;

export const AppRouter:React.FC=()=> <Suspense fallback={<Loading/>}><Routes>
  <Route path="/" element={<CustomerLayout/>}>
    <Route index element={<HomePage/>}/><Route path="explore" element={<ExplorePage/>}/><Route path="destinations/:slug" element={<DestinationGuidePage/>}/><Route path="tours" element={<ToursPage/>}/><Route path="tours/:id" element={<TourDetailPage/>}/><Route path="tour-planner" element={<TourPlannerPage/>}/><Route path="tickets" element={<TicketsPage/>}/><Route path="tickets/:id" element={<TicketDetailPage/>}/><Route path="photo-credits" element={<PhotoCreditsPage/>}/><Route path="hotels" element={<HotelsPage/>}/><Route path="hotels/search" element={<HotelSearchPage/>}/><Route path="hotels/:id/checkout" element={<HotelCheckoutPage/>}/><Route path="hotels/:id" element={<PlaceDetailPage/>}/><Route path="restaurants" element={<RestaurantsPage/>}/><Route path="restaurants/:id" element={<PlaceDetailPage/>}/><Route path="places/:id" element={<PlaceDetailPage/>}/><Route path="blog" element={<BlogPage/>}/><Route path="blog/create" element={<BlogCreatePage/>}/><Route path="blog/:id" element={<BlogDetailPage/>}/><Route path="community" element={<CommunityPage/>}/><Route path="community/create" element={<CommunityCreatePage/>}/><Route path="community/:id" element={<CommunityPostDetailPage/>}/><Route path="travel-map" element={<MyTravelMapPage/>}/><Route path="login" element={<LoginPage/>}/><Route path="register" element={<RegisterPage/>}/><Route path="forgot-password" element={<ForgotPasswordPage/>}/><Route path="admin-invite" element={<AdminInvitationPage/>}/>
    <Route element={<ProtectedRoute roles={['CUSTOMER','PARTNER','SUPER_ADMIN']}/>}><Route path="favorites" element={<FavoritesPage/>}/><Route path="my-trips" element={<MyTripsPage/>}/><Route path="my-trips/:id" element={<TripDetailPage/>}/><Route path="profile" element={<ProfilePage/>}/><Route path="account-settings" element={<AccountSettingsPage/>}/><Route path="bookings" element={<BookingsPage/>}/><Route path="messages" element={<DirectMessagesPage mode="customer"/>}/><Route path="become-partner" element={<BecomePartnerPage/>}/></Route>
    <Route element={<ProtectedRoute roles={['CUSTOMER']}/>}><Route path="assistant" element={<AssistantPage/>}/><Route path="google-explore" element={<GoogleExplorePage/>}/><Route path="assistant-public" element={<PublicAssistantPage/>}/></Route>
    <Route path="an-toan-offline" element={<OfflineSafetyPage/>}/><Route path="hen-gio-an-toan" element={<SafetyTimerPage/>}/><Route path="nguoi-than/:token" element={<RelativePage/>}/>
    <Route path="tro-ly-hugo" element={<HuGoAssistantPage/>}/><Route path="dan-duong" element={<NavigationPage/>}/><Route path="lich-trinh" element={<AiTripPlansPage/>}/><Route path="lich-trinh/:token" element={<AiTripPlansPage/>}/>
    <Route path="privacy" element={<IntegrationPolicyPage/>}/><Route path="terms" element={<IntegrationPolicyPage/>}/>
    <Route path="*" element={<NotFoundPage/>}/>
  </Route>
  <Route element={<ProtectedRoute roles={['SUPER_ADMIN','ADMIN']}/>}><Route path="/admin" element={<AdminLayout/>}><Route index element={<AdminDashboardPage/>}/><Route path="team" element={<AdminTeamPage/>}/><Route path="hotels" element={<AdminHotelModerationPage/>}/><Route path="hotels/:hotelId" element={<AdminHotelModerationPage/>}/><Route path="hotels/:hotelId/:section" element={<AdminHotelModerationPage/>}/><Route path="travel-web" element={<TravelWebPage/>}/><Route path="language-lexicon" element={<LanguageLexiconPage/>}/>
<Route path="ai-bi-che" element={<AdminBadAnswersPage/>}/>
<Route path="hugo-restaurant-promotions" element={<AdminHugoRestaurantPromotionsPage/>}/>
<Route path="emergency" element={<AdminEmergencyPage/>}/>
<Route path="emergency/sms-gia-lap" element={<AdminEmergencyPage/>}/>
<Route path="emergency/hen-gio" element={<AdminEmergencyPage/>}/><Route path="partner-applications" element={<PartnerApplicationsPage/>}/><Route path="places" element={<AdminModerationPage/>}/><Route path="places/:id" element={<AdminModerationPage/>}/><Route path="tours" element={<AdminModerationPage/>}/><Route path="tours/:id" element={<AdminModerationPage/>}/><Route path="blogs" element={<AdminModerationPage/>}/><Route path="blogs/:id" element={<AdminModerationPage/>}/><Route path="community" element={<AdminCommunityPage/>}/><Route path="partner-applications/:id" element={<PartnerApplicationsPage/>}/><Route path="businesses" element={<AdminBusinessesPage/>}/><Route path="businesses/:id" element={<AdminBusinessesPage/>}/><Route path="bookings" element={<AdminBookingsPage/>}/><Route path="bookings/:code" element={<AdminBookingsPage/>}/><Route path="reviews" element={<AdminReviewsPage/>}/><Route path="users" element={<AdminUsersPage/>}/><Route path="users/:id" element={<AdminUsersPage/>}/><Route path="cms" element={<AdminCmsPage/>}/><Route path="cms/:tab" element={<AdminCmsPage/>}/><Route path="cms/banners/new" element={<AdminBannerEditorPage/>}/><Route path="cms/banners/:id" element={<AdminBannerEditorPage/>}/><Route path="promotions" element={<AdminPromotionsPage/>}/><Route path="settings" element={<AdminSettingsPage/>}/><Route path=":section" element={<AdminSectionPage/>}/></Route></Route>
  <Route element={<ProtectedRoute roles={['PARTNER']}/>}><Route path="/partner" element={<PartnerLayout/>}><Route index element={<PartnerDashboardPage/>}/><Route path="hotels" element={<HotelManagementPage/>}/><Route path="hotels/new" element={<PartnerHotelOnboardingPage/>}/><Route path="hotels/:hotelId/setup" element={<PartnerHotelOnboardingPage/>}/><Route path="hotels/:hotelId" element={<HotelManagementPage/>}/><Route path="hotels/:hotelId/:section" element={<HotelManagementPage/>}/><Route path="reviews" element={<PartnerReviewsPage/>}/><Route path="ai-requests" element={<PartnerAiRequestsPage/>}/><Route path="promotions" element={<PartnerPromotionsPage/>}/><Route path="emergency" element={<PartnerEmergencyPage/>}/><Route path="messages" element={<DirectMessagesPage mode="partner"/>}/><Route path="bookings" element={<PartnerBookingsPage/>}/><Route path="bookings/:id" element={<PartnerBookingsPage/>}/><Route path=":resource/new" element={<PartnerResourceFormPage/>}/><Route path=":resource/:id/edit" element={<PartnerResourceFormPage/>}/><Route path=":resource/:id" element={<PartnerResourceFormPage/>}/><Route path=":resource" element={<PartnerResourceListPage/>}/><Route path="workspace/:section" element={<PartnerSectionPage/>}/></Route></Route>
  <Route path="/403" element={<ForbiddenPage/>}/>
</Routes></Suspense>;
