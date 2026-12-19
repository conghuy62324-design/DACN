import {useEffect,useState} from 'react';
import {Link} from 'react-router-dom';
import {api} from '../../services/api';
import {CardPhotoCycle} from '../common/CardPhotoCycle';
import {PromoBadge} from '../promo/PromoBadge';

type CatalogHotel={heroImage?:string;galleryImages?:string[];id:string;name:string;city:string;address?:string;summary?:string;rating:number|null;reviewCount:number|null;isDemo?:boolean};
type PublicReview={id:string;rating:number;comment:string;userName:string};
type Preview={hotel:CatalogHotel;reviews:PublicReview[];publishedCount:number;publishedRating:number|null};

export function CatalogHotelPreview({locationId,nameOrAddress,sort}:{locationId:string;nameOrAddress:string;sort?:string}){
 const [items,setItems]=useState<Preview[]>([]);
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState(false);
 useEffect(()=>{
  let active=true;
  setItems([]);setLoading(true);setError(false);
  const params=new URLSearchParams({category:'hotel',limit:'24'});
  const sorts:Record<string,string>={rating:'bayesian',recent:'approvedDesc',price_asc:'priceAsc',price_desc:'priceDesc'};
  if(sort && sorts[sort])params.set('sortBy',sorts[sort]);
  if(locationId)params.set('locationId',locationId);
  if(nameOrAddress)params.set('search',nameOrAddress);
  void api.get('/places?'+params).then(async(response:any)=>{
   const hotels=(Array.isArray(response.data)?response.data:[]) as CatalogHotel[];
   const total=Number(response.meta?.total||hotels.length);
   for(let page=2;page<=Math.min(3,Math.ceil(total/24));page++){
    const next=new URLSearchParams(params);next.set('page',String(page));
    const batch:any=await api.get('/places?'+next);
    if(Array.isArray(batch.data))hotels.push(...batch.data);
   }
   const previews=await Promise.all(hotels.map(async hotel=>{
    try{
     const result:any=await api.get('/places/'+encodeURIComponent(hotel.id)+'/reviews');
     const reviews=(Array.isArray(result.data)?result.data:[]) as PublicReview[];
     const positive=reviews.find(r=>r.rating>=4);
     const critical=reviews.find(r=>r.rating<=3&&r.id!==positive?.id);
     return{hotel,reviews:[positive,critical].filter(Boolean) as PublicReview[],publishedCount:reviews.length,publishedRating:reviews.length?reviews.reduce((sum,r)=>sum+r.rating,0)/reviews.length:null};
    }catch{return{hotel,reviews:[],publishedCount:0,publishedRating:null};}
   }));
   if(active){setItems(previews);setLoading(false);}
  }).catch(()=>{if(active){setError(true);setLoading(false);}});
  return()=>{active=false;};
 },[locationId,nameOrAddress,sort]);
 if(loading)return <p role="status">Đang tải khách sạn tham khảo và đánh giá…</p>;
 if(error)return <p role="alert">Chưa tải được danh mục khách sạn tham khảo.</p>;
 if(!items.length)return <p className="hg-state" role="status">Chưa tìm thấy nơi lưu trú. Hãy đổi điểm đến hoặc từ khóa.</p>;
 return <section aria-label="Khách sạn tham khảo từ danh mục" className="hg-preview-list space-y-4">
  <div><h2 className="text-xl font-bold">Nơi lưu trú trong danh mục ({items.length})</h2><p className="text-sm text-slate-600">Các nơi này chưa có báo giá và tồn phòng xác minh trong bộ tìm kiếm đặt phòng. Khách sạn DEMO và nhận xét mô phỏng được ghi rõ.</p></div>
  <div className="grid gap-4 md:grid-cols-2">
   {items.map(({hotel,reviews,publishedCount,publishedRating})=><article key={hotel.id} data-testid="catalog-hotel-preview" className="hg-preview-card">
    <Link tabIndex={-1} aria-hidden="true" to={'/places/'+hotel.id+'?catalog=1'}>
     <CardPhotoCycle className="hg-pc--stay" images={[hotel.heroImage?.includes('/t028-') ? hotel.heroImage : hotel.galleryImages?.[1] || hotel.heroImage, ...(hotel.galleryImages || []), hotel.heroImage]} />
    </Link>
    <PromoBadge placeId={hotel.id} placement="card" />
    <div className="hg-preview-info">
    <div className="flex items-start justify-between gap-2"><h3 className="font-bold"><Link className="underline" to={'/places/'+hotel.id+'?catalog=1'}>{hotel.name}</Link></h3>{hotel.isDemo&&<span className="rounded bg-amber-100 px-2 py-1 text-xs font-bold text-amber-900">DEMO</span>}</div>
    <p className="text-sm">{hotel.city}{hotel.address?' · '+hotel.address:''}</p>
    <p className="mt-2 text-sm">{hotel.summary}</p>
    <p className="mt-2 font-semibold">{publishedCount?Number(publishedRating).toLocaleString('vi-VN',{maximumFractionDigits:1})+'/5 · '+publishedCount+' bình luận công khai':'Chưa có bình luận công khai để đọc'}</p>
    {!publishedCount&&Boolean(hotel.reviewCount)&&<p className="text-xs text-slate-600">Danh mục ghi {hotel.reviewCount} lượt đánh giá, nhưng hiện chưa có nội dung bình luận công khai để đối chiếu.</p>}
    {reviews.length>0&&<details><summary>Bình luận nổi bật</summary>{reviews.map(r=><blockquote key={r.id} className="mt-2 border-l-2 border-slate-300 pl-3 text-sm"><span className="font-semibold">{r.rating}/5 sao · {hotel.isDemo?'Khách mô phỏng':r.userName}</span><p>{r.comment}</p></blockquote>)}</details>}
    {hotel.isDemo&&<p className="mt-2 text-xs text-amber-900">Giá và bình luận DEMO chỉ phục vụ kiểm thử, không phải trải nghiệm khách thật.</p>}
    <Link className="mt-3 inline-block font-semibold text-blue-700 underline" to={'/places/'+hotel.id+'?catalog=1&tab=reviews'}>Xem tất cả bình luận và phân tích</Link>
    </div>
   </article>)}
  </div>
 </section>;
}
