import {useEffect,useState} from 'react';
import {Link,useLocation,useNavigate} from 'react-router-dom';
import '../styles/hotels.css';
import '../styles/hotelStay.css';
import '../styles/hotelPremium.css';
import '../styles/hg-home.css';
import {useAuth} from '../context/AuthContext';
import {useHotelSearch} from '../components/hotels/useHotelSearch';
import {readSearch,type SearchState} from '../utils/hotelSearchState';
import {HomeHero,TravelCover} from '../components/home/HomeHero';
import {ServiceSearchTabs} from '../components/home/ServiceSearchTabs';
import {OfferStrip} from '../components/home/OfferStrip';
import {DestinationMosaic} from '../components/home/DestinationMosaic';
import {useCatalogStays} from '../components/home/CatalogStay';
import {FeaturedStays} from '../components/home/FeaturedStays';
import {StayTypeStrip} from '../components/home/StayTypeStrip';
import {ServiceLinks} from '../components/home/ServiceLinks';
import {HuGoStrip} from '../components/home/HuGoStrip';

/** Trang chủ (general) và trang /hotels. Thứ tự section theo mục 4.12 của spec. */
export function HotelLandingPage({general=false}:{general?:boolean}){
 const location=useLocation();
 const navigate=useNavigate();
 const {user}=useAuth();
 const canUseAssistant=!user||user.roles.includes('CUSTOMER');
 const [criteria,setCriteria]=useState<SearchState>(()=>location.state?.hotelDraft||readSearch(location.search));
 const [mode,setMode]=useState('relevance');
 const enabled=import.meta.env.VITE_HOTEL_DOMAIN_ENABLED==='true';
 const {data,error,loading,refresh}=useHotelSearch({...readSearch(''),limit:6,sort:mode},enabled);

 useEffect(()=>setCriteria(location.state?.hotelDraft||readSearch(location.search)),[location.search]);

 const hotels=data?.items||[];
 const useCatalog=!enabled || (!loading && !hotels.length);
 const catalog=useCatalogStays(useCatalog,mode);
 const offers=hotels.filter((h:any)=>h.promotions?.length);
 const changeCriteria=(s:SearchState)=>{
  setCriteria(s);
  navigate({pathname:location.pathname,search:location.search},{replace:true,state:{...location.state,hotelDraft:s}});
 };

 return (
  <div className={general ? "hg-scope hg-home hg-journal" : "hg-scope hg-home hg-stays-page"}>
   {general ? <TravelCover/> : <HomeHero/>}
   <div className="hg-container hg-search-wrap">
    <ServiceSearchTabs general={general} criteria={criteria} onCriteriaChange={changeCriteria} canUseAssistant={canUseAssistant}/>
   </div>
   {/* OfferStrip tự ẩn khi không có ưu đãi đối tác lẫn promotion khách sạn */}
   <OfferStrip offers={offers} criteria={criteria}/>
   <DestinationMosaic criteria={criteria} journal={general}/>
   <FeaturedStays
    hotels={hotels}
    catalog={useCatalog ? catalog.items : undefined}
    loading={useCatalog ? catalog.loading : loading}
    error={useCatalog ? catalog.error : error}
    refresh={useCatalog ? catalog.refresh : refresh}
    mode={mode}
    onModeChange={setMode}
    criteria={criteria}
   />
   <StayTypeStrip criteria={criteria}/>
   <div className="hg-travel-end">
    {general&&<ServiceLinks/>}
    <HuGoStrip home={general}/>
   </div>
  </div>
 );
}
