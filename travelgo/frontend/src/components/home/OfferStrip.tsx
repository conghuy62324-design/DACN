import {Link} from 'react-router-dom';
import {ArrowRight,ImageOff} from 'lucide-react';
import {searchHref,type SearchState} from '../../utils/hotelSearchState';
import {SectionHeading} from './SectionHeading';
import {fmtPercentOff,fmtPromoTime,fmtVndPromo,promosFor,useActivePromotions,type Promotion} from '../../services/promotionService';
import '../../styles/hg-promo.css';

const SCOPE_NOTE='Chỉ áp dụng cho phòng/gói giá trong phạm vi ưu đãi.';
const day=(v?:string)=>v&&/^\d{4}-\d{2}-\d{2}/.test(v)?v.slice(0,10).split('-').reverse().join('/'):v||'';

/** Ưu đãi đối tác tự đăng đang chạy (tối đa 4, mỗi nơi lấy mức giảm cao nhất). Không có → giữ section cũ. */
function livePromos(list:Promotion[]){
 const seen=new Set<string>();
 return list.filter(p=>promosFor(p.placeId,list)[0]?.id===p.id&&!seen.has(p.placeId)&&seen.add(p.placeId))
  .sort((a,b)=>b.percentOff-a.percentOff).slice(0,4);
}

/** Section "Ưu đãi" (mục 4.7). Ưu tiên ưu đãi đối tác đang chạy; không có thì hiện promotion khách sạn như cũ (hoặc ẩn). */
export function OfferStrip({offers,criteria}:{offers:any[];criteria:SearchState}){
 const live=livePromos(useActivePromotions());
 if(live.length)return (
  <section className="hg-container hg-section hg-offers" aria-labelledby="hg-offers-title" data-testid="promo-strip">
   <SectionHeading id="hg-offers-title" title="Ưu đãi đang chạy"/>
   <div className="hg-promo-strip">
    {live.map(p=>(
     <Link key={p.id} to={'/places/'+encodeURIComponent(p.placeId)+(p.category==='hotel'?'?catalog=1':'')} className="hg-promo-card">
      <span className="hg-promo-card__pct">−{fmtPercentOff(p.percentOff)}%</span>
      <b className="hg-promo-card__title">{p.title}</b>
      <span className="hg-promo-card__place">{p.placeName}{p.city?' · '+p.city:''}</span>
      <span className="hg-promo-card__terms">{p.minSpendVnd?'Hoá đơn từ '+fmtVndPromo(p.minSpendVnd)+' · ':''}Đến {fmtPromoTime(p.endsAt)}</span>
     </Link>
    ))}
   </div>
  </section>
 );
 if(!offers.length)return null;
 return (
  <section className="hg-container hg-section hg-offers" aria-labelledby="hg-offers-title">
   <SectionHeading
    id="hg-offers-title"
    title="Ưu đãi cho kỳ nghỉ của bạn"
    action={{to:searchHref({...criteria,promotion:'true'}),label:'Xem ưu đãi'}}
   />
   <div className="hg-offer-track">
    {offers.slice(0,2).map((h:any)=>{
     const p=h.promotions[0];
     const media=h.hotelMedia?.[0];
     return (
      <Link
       key={p.id}
       to={searchHref({...criteria,nameOrAddress:h.identity.name,promotion:'true',page:'1'})}
       className="hg-offer"
       title={SCOPE_NOTE}
      >
       <span className="hg-offer-media">
        {media?.url?(
         <img src={media.url} alt={media.altText||'Ảnh nơi lưu trú'} loading="lazy"/>
        ):(
         <span className="hg-offer-noimg"><ImageOff size={24} aria-hidden="true"/>Chưa có ảnh</span>
        )}
       </span>
       <span className="hg-offer-body">
        <span className="hg-offer-badge">{p.kind==='PERCENT_BPS'?'Giảm '+p.value/100+'%':'Ưu đãi kỳ lưu trú'}</span>
        <b className="hg-offer-name">{p.name}</b>
        <span className="hg-offer-hotel">{h.identity.name}</span>
        <span className="hg-offer-terms">Lưu trú từ {day(p.stayFrom)} đến trước {day(p.stayUntil)} · tối thiểu {p.minNights} đêm</span>
        <span className="hg-offer-more">Xem chi tiết <ArrowRight size={15} aria-hidden="true"/></span>
       </span>
      </Link>
     );
    })}
   </div>
   <p className="hg-offers-foot">{SCOPE_NOTE}</p>
  </section>
 );
}
