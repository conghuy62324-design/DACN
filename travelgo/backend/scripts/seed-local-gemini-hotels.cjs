// Local Gemini demo fixture only. Every hotel and review is fictional.
const dotenv = require('dotenv');
const { createHash } = require('node:crypto');
const { Client } = require('pg');
dotenv.config();

const COHORT = 'local-gemini-review-10-v1';
const hotels = [
  { name:'HuGo Mây Thông Đà Lạt', city:'Đà Lạt', province:'Lâm Đồng', lat:11.9432, lon:108.4378, price:680000,
    mix:[17,15,5,2,1], amenities:['Wi-Fi','Bữa sáng','Bãi đỗ xe'],
    good:['Phòng sạch sẽ, giường êm và cửa sổ nhìn ra đồi thông.','Nhân viên thân thiện, hỗ trợ nhận phòng nhanh.','Không gian yên tĩnh, thích hợp nghỉ cùng gia đình.','Bữa sáng ngon và khu vực ăn uống thoáng.','Giá hợp lý so với trải nghiệm ở khu vực này.'],
    bad:['Cách âm giữa các phòng còn kém vào buổi tối.','Wi-Fi yếu khi nhiều khách cùng sử dụng.','Bãi xe hơi chật vào cuối tuần.','Phòng tắm nhỏ và nước nóng lên chậm.','Vị trí xa trung tâm, đi ăn tối hơi bất tiện.']},
  { name:'HuGo Chợ Đêm Central', city:'Đà Lạt', province:'Lâm Đồng', lat:11.9428, lon:108.4381, price:790000,
    mix:[11,15,8,4,2], amenities:['Wi-Fi','Bữa sáng','Thang máy'],
    good:['Vị trí gần trung tâm, đi ăn và dạo chợ rất thuận tiện.','Nhân viên lễ tân nhiệt tình, chỉ đường rõ ràng.','Phòng sạch và máy lạnh hoạt động ổn định.','Giường êm, phòng tắm có đủ đồ dùng.','Bữa sáng ngon với nhiều món địa phương.'],
    bad:['Tiếng ồn từ đường phố lọt vào phòng ban đêm.','Giá cao hơn kỳ vọng trong ngày cuối tuần.','Bãi xe nhỏ, phải chờ lâu khi lấy xe.','Phòng hơi chật với gia đình có trẻ nhỏ.','Wi-Fi chập chờn vào giờ cao điểm.']},
  { name:'HuGo Hồ Xuân Hương View', city:'Đà Lạt', province:'Lâm Đồng', lat:11.9409, lon:108.4453, price:1150000,
    mix:[19,14,5,2,0], amenities:['Wi-Fi','Bữa sáng','Hồ bơi','Bãi đỗ xe'],
    good:['Hướng nhìn ra hồ đẹp, phòng rộng và sạch sẽ.','Nhân viên phục vụ chu đáo, nhận phòng nhanh.','Không gian yên tĩnh và giường rất êm.','Bữa sáng ngon, khu ăn uống thoáng.','Bãi xe rộng, thuận tiện cho gia đình đi ô tô.'],
    bad:['Giá khá cao so với phòng không có view hồ.','Wi-Fi yếu ở tầng trên cùng.','Hồ bơi nhỏ hơn hình dung ban đầu.','Phòng tắm đôi lúc thiếu nước nóng.','Đi bộ đến trung tâm hơi xa với trẻ nhỏ.']},
  { name:'HuGo Vườn Hoa Budget', city:'Đà Lạt', province:'Lâm Đồng', lat:11.9551, lon:108.4470, price:390000,
    mix:[7,14,10,6,3], amenities:['Wi-Fi','Bãi đỗ xe'],
    good:['Giá rẻ, phù hợp chuyến đi tiết kiệm.','Nhân viên thân thiện và hướng dẫn tận tình.','Vị trí gần vườn hoa, dễ đi tham quan.','Phòng sạch ở mức ổn với giá này.','Không gian sân chung thoáng và yên tĩnh buổi sáng.'],
    bad:['Phòng nhỏ, giường hơi cứng.','Cách âm kém nên nghe tiếng hành lang.','Phòng tắm cũ và nước nóng không ổn định.','Wi-Fi yếu trong phòng góc.','Bãi xe chật, xe lớn khó xoay trở.']},
  { name:'HuGo Đồi Sương Family', city:'Đà Lạt', province:'Lâm Đồng', lat:11.9307, lon:108.4246, price:920000,
    mix:[15,16,6,2,1], amenities:['Wi-Fi','Bữa sáng','Bãi đỗ xe','Khu vui chơi trẻ em'],
    good:['Phòng rộng, gia đình có trẻ nhỏ ở thoải mái.','Nhân viên thân thiện và hỗ trợ thêm giường nhanh.','Không gian yên tĩnh, nhìn ra đồi rất đẹp.','Bữa sáng ngon, có món phù hợp trẻ em.','Bãi xe rộng và sạch sẽ.'],
    bad:['Vị trí xa trung tâm, cần xe để đi ăn.','Giá cao nếu chỉ ở một đêm.','Wi-Fi yếu vào buổi tối.','Phòng tắm hơi nhỏ so với diện tích phòng.','Máy lạnh chạy hơi ồn khi bật lâu.']},
  { name:'HuGo Biển Mỹ Khê Sunrise', city:'Đà Nẵng', province:'Đà Nẵng', lat:16.0593, lon:108.2457, price:1050000,
    mix:[18,14,5,2,1], amenities:['Wi-Fi','Bữa sáng','Hồ bơi','Bãi đỗ xe'],
    good:['Vị trí gần biển, đi bộ ra biển rất thuận tiện.','Phòng sạch, hướng nhìn ra biển đẹp.','Nhân viên phục vụ nhiệt tình và nhanh.','Bữa sáng ngon, khu ăn uống rộng.','Hồ bơi sạch và phù hợp gia đình.'],
    bad:['Phòng hướng phố có tiếng ồn xe cộ.','Giá cao vào cuối tuần.','Bãi xe hơi chật khi khách đông.','Wi-Fi yếu ở vài phòng cuối hành lang.','Phòng tắm thoát nước chậm.']},
  { name:'HuGo Cầu Rồng City', city:'Đà Nẵng', province:'Đà Nẵng', lat:16.0619, lon:108.2280, price:720000,
    mix:[12,17,7,3,1], amenities:['Wi-Fi','Bữa sáng','Thang máy'],
    good:['Vị trí gần trung tâm, thuận tiện đi ăn và tham quan.','Nhân viên lễ tân thân thiện, hỗ trợ nhanh.','Phòng sạch và giường êm.','Bữa sáng ngon so với mức giá.','Giá hợp lý cho chuyến công tác ngắn.'],
    bad:['Tiếng ồn ngoài đường rõ vào tối muộn.','Phòng hơi nhỏ khi ở cùng gia đình.','Bãi xe chật, xe lớn đỗ bất tiện.','Máy lạnh làm mát chậm.','Wi-Fi đôi khi yếu khi họp trực tuyến.']},
  { name:'HuGo Sơn Trà Retreat', city:'Đà Nẵng', province:'Đà Nẵng', lat:16.1012, lon:108.2764, price:1380000,
    mix:[20,13,5,1,1], amenities:['Wi-Fi','Bữa sáng','Hồ bơi','Bãi đỗ xe'],
    good:['Không gian yên tĩnh, hướng nhìn ra biển rất đẹp.','Phòng rộng và sạch sẽ, giường êm.','Nhân viên phục vụ chu đáo với gia đình.','Hồ bơi sạch, khu nghỉ thoáng.','Bữa sáng ngon và đa dạng.'],
    bad:['Vị trí xa trung tâm, đi ăn ngoài cần xe.','Giá cao so với khách sạn trong phố.','Wi-Fi yếu ở khu phòng cuối dãy.','Bãi xe đông vào dịp lễ.','Phòng tắm thiếu móc treo đồ.']},
  { name:'HuGo Hải Châu Smart Stay', city:'Đà Nẵng', province:'Đà Nẵng', lat:16.0671, lon:108.2138, price:510000,
    mix:[9,16,9,4,2], amenities:['Wi-Fi','Bãi đỗ xe','Thang máy'],
    good:['Giá hợp lý cho chuyến đi tiết kiệm.','Vị trí gần trung tâm, đi ăn thuận tiện.','Nhân viên thân thiện và nhận phòng nhanh.','Phòng sạch, đủ tiện ích cơ bản.','Wi-Fi mạnh khi làm việc ban ngày.'],
    bad:['Phòng nhỏ và giường hơi cứng.','Cách âm chưa tốt, có tiếng ồn hành lang.','Phòng tắm cũ và hơi chật.','Bãi xe ít chỗ vào buổi tối.','Không có bữa sáng tại khách sạn.']},
  { name:'HuGo Ngũ Hành Sơn Garden', city:'Đà Nẵng', province:'Đà Nẵng', lat:16.0116, lon:108.2608, price:840000,
    mix:[14,16,6,3,1], amenities:['Wi-Fi','Bữa sáng','Bãi đỗ xe','Sân vườn'],
    good:['Không gian sân vườn thoáng và yên tĩnh.','Phòng sạch, giường êm cho gia đình.','Nhân viên nhiệt tình và phục vụ nhanh.','Bữa sáng ngon, có nhiều lựa chọn.','Bãi xe rộng, tiện đi ô tô.'],
    bad:['Vị trí xa trung tâm, đi ăn cần xe.','Wi-Fi yếu ở khu sân vườn.','Giá hơi cao vào cuối tuần.','Phòng tắm nhỏ ở một số phòng.','Máy lạnh hơi ồn lúc khởi động.']},
];
const expansion = [
 {city:'Vũng Tàu',province:'Bà Rịa - Vũng Tàu',lat:10.344,lon:107.084,names:['HuGo Bãi Sau Gió Biển','HuGo Hải Đăng Panorama','HuGo Long Hải Family','HuGo Thùy Vân Budget','HuGo Hồ Tràm Quiet Stay'],image:'/images/travel/da-nang-960.webp',
  good:['Phòng sạch sẽ, nhìn ra biển thoáng và nhiều ánh sáng.','Nhân viên thân thiện, hỗ trợ nhận phòng nhanh.','Đi bộ ra biển thuận tiện, gia đình có trẻ nhỏ dễ di chuyển.','Bữa sáng ngon và phục vụ đúng giờ.','Giường êm, không gian yên tĩnh vào buổi tối.'],
  bad:['Phòng hướng phố có tiếng ồn xe vào ban đêm.','Bãi xe hơi chật trong ngày đông khách.','Wi-Fi yếu ở phòng cuối hành lang.','Phòng tắm nhỏ và nước nóng lên chậm.','Giá cao vào cuối tuần so với kỳ vọng.']},
 {city:'Nha Trang',province:'Khánh Hòa',lat:12.238,lon:109.196,names:['HuGo Trần Phú Morning','HuGo Hòn Chồng Retreat','HuGo Vịnh Nha Trang Family','HuGo Tháp Bà City','HuGo Bãi Dài Budget'],image:'/images/travel/da-nang-960.webp',
  good:['Phòng sạch, hướng nhìn ra vịnh đẹp.','Nhân viên nhiệt tình và chỉ dẫn đi biển rõ ràng.','Vị trí gần biển, thuận tiện đi ăn hải sản.','Bữa sáng ngon, có nhiều lựa chọn cho gia đình.','Hồ bơi sạch và không gian thoáng.'],
  bad:['Tiếng ồn từ đường phố vọng vào phòng.','Giá phòng cao trong dịp cuối tuần.','Thang máy phải chờ lâu vào giờ cao điểm.','Wi-Fi yếu khi nhiều khách cùng truy cập.','Phòng tắm thoát nước chậm.']},
 {city:'Phú Quốc',province:'Kiên Giang',lat:10.219,lon:103.960,names:['HuGo Dương Đông Sunset','HuGo Bãi Sao Palm','HuGo Ông Lang Garden','HuGo An Thới Harbor','HuGo Gành Dầu Budget'],image:'/images/travel/da-nang-960.webp',
  good:['Phòng sạch, hướng nhìn hoàng hôn rất đẹp.','Nhân viên thân thiện, hỗ trợ gọi xe nhanh.','Không gian yên tĩnh, phù hợp nghỉ cùng gia đình.','Bữa sáng ngon và khu vực ăn uống thoáng.','Giường êm, máy lạnh hoạt động ổn định.'],
  bad:['Vị trí xa trung tâm, cần xe để đi ăn tối.','Giá cao so với tiện ích thực tế.','Wi-Fi yếu khi trời mưa.','Phòng tắm hơi nhỏ và thiếu móc treo.','Bãi xe chật vào cuối tuần.']},
 {city:'Hội An',province:'Quảng Nam',lat:15.879,lon:108.338,names:['HuGo Phố Cổ Lantern','HuGo Cẩm Thanh Riverside','HuGo An Bàng Sea Breeze','HuGo Cửa Đại Family','HuGo Thanh Hà Budget'],image:'/images/travel/da-nang-960.webp',
  good:['Phòng sạch, không gian yên tĩnh và dễ nghỉ ngơi.','Nhân viên thân thiện, hướng dẫn đường vào phố cổ rõ ràng.','Vị trí thuận tiện đi ăn và tham quan.','Bữa sáng ngon, có món địa phương.','Giường êm và phòng rộng cho gia đình.'],
  bad:['Phòng gần đường có tiếng ồn buổi tối.','Giá cao vào ngày cuối tuần.','Bãi xe nhỏ, xe lớn khó quay đầu.','Wi-Fi yếu ở khu phòng phía sau.','Phòng tắm chật và nước nóng lên chậm.']},
];
const mixes=[[19,14,5,2,0],[15,16,6,2,1],[12,17,7,3,1],[9,16,9,4,2],[7,14,10,6,3]];
for(const group of expansion)group.names.forEach((name,j)=>hotels.push({
 name,city:group.city,province:group.province,lat:group.lat+j*0.003,lon:group.lon+j*0.003,
 price:[1290000,980000,760000,560000,430000][j],mix:mixes[j],
 amenities:j===4?['Wi-Fi','Bãi đỗ xe']:['Wi-Fi','Bữa sáng','Bãi đỗ xe'],
 good:group.good,bad:group.bad,image:group.image,
}));
const REVIEWS_PER_HOTEL=100;
const contexts = [
  'Trong chuyến nghỉ cuối tuần,', 'Khi đi cùng gia đình,', 'Ở hai đêm tại đây,',
  'Trong lần ghé điểm đến này,', 'Khi nhận phòng buổi chiều,',
  'Sau một ngày tham quan,', 'Trong chuyến đi tiết kiệm,', 'Khi cần nghỉ ngơi yên tĩnh,',
];
const uuid = label => {
  const h = createHash('sha256').update(COHORT + ':' + label).digest('hex');
  return `${h.slice(0,8)}-${h.slice(8,12)}-4${h.slice(13,16)}-a${h.slice(17,20)}-${h.slice(20,32)}`;
};
const ratingAt = (mix,i) => {
  let n=(i*13)%40;
  for(let score=5;score>=1;score--){const count=mix[5-score];if(n<count)return score;n-=count;}
  throw Error('INVALID_MIX');
};
async function main(){
  if(process.env.TRAVELGO_DEPLOYMENT_MODE!=='local-gemini-2156' ||
     process.env.TRAVELGO_COMPOSE_PROJECT!=='hugo_2156_local_gemini' ||
     process.env.DB_HOST!=='127.0.0.1' || process.env.DB_NAME!=='hugo_2156_local_gemini' ||
     process.env.DB_USER!=='local_gemini_runtime' || process.env.NODE_ENV!=='test')
    throw Error('LOCAL_GEMINI_SEED_TARGET_REJECTED');
  const client=new Client({host:process.env.DB_HOST,port:Number(process.env.DB_PORT),database:process.env.DB_NAME,
    user:process.env.DB_USER,password:process.env.DB_PASSWORD,connectionTimeoutMillis:3000});
  await client.connect();
  try{
    const identity=await client.query("SELECT current_database() db,session_user role,shobj_description(oid,'pg_database') sentinel FROM pg_database WHERE datname=current_database()");
    if(identity.rows[0]?.db!=='hugo_2156_local_gemini'||identity.rows[0]?.role!=='local_gemini_runtime'||identity.rows[0]?.sentinel!=='hugotravel-2156-local-gemini-v1')throw Error('LOCAL_GEMINI_SEED_IDENTITY_REJECTED');
    await client.query('BEGIN');
    let createdHotels=0,createdReviews=0;
    for(let index=0;index<hotels.length;index++){
      const h=hotels[index],placeId=uuid('place-'+index),businessId=uuid('business-'+index),slug='demo-gemini-hotel-'+String(index+1).padStart(2,'0');
      if(h.mix.reduce((a,b)=>a+b,0)!==40)throw Error('INVALID_REVIEW_DISTRIBUTION');
      const existing=await client.query('SELECT id FROM places WHERE slug=$1',[slug]);
      if(existing.rows.length&&existing.rows[0].id!==placeId)throw Error('SEED_SLUG_COLLISION');
      if(!existing.rows.length){
        await client.query("INSERT INTO businesses(id,name,type,email,phone,address,city,status) VALUES($1,$2,'HOTEL',$3,$4,$5,$6,'ACTIVE')",
          [businessId,h.name+' (DEMO)',`demo-hotel-${index+1}@example.test`,'0000000000','Địa chỉ mô phỏng tại '+h.city,h.city]);
        const metadata={source:'DEMO',cohort:COHORT,testOnly:true,accommodationType:'hotel',priceBasis:'ASSUMED_DEMO_VND',coordinateBasis:'SYNTHETIC_SCENARIO',demoStarRating:[5,4,3,4,5,3][index%6]};
        await client.query(`INSERT INTO places(id,business_id,name,slug,category,summary,description,city,province,address,latitude,longitude,location,price_from,hero_image,amenities,status,catalog_metadata,approved_at)
          VALUES($1,$2,$3,$4,'hotel',$5,$6,$7,$8,$9,$10,$11,ST_SetSRID(ST_MakePoint($11,$10),4326),$12,$13,$14::jsonb,'APPROVED',$15::jsonb,now())`,
          [placeId,businessId,h.name,slug,'Khách sạn DEMO với đánh giá mô phỏng để thử gợi ý AI.','Dữ liệu mô phỏng; giá và tình trạng phòng không phải báo giá hay tồn kho thật.',h.city,h.province,'Địa chỉ mô phỏng tại '+h.city,h.lat,h.lon,h.price,
            h.image||(h.city==='Đà Lạt'?'/images/travel/da-lat-lake-960.webp':'/images/travel/da-nang-960.webp'),JSON.stringify(h.amenities),JSON.stringify(metadata)]);
        await client.query("INSERT INTO hotel_profiles(place_id,business_id,content_version,approved_content_version,published_snapshot) VALUES($1,$2,1,1,'{}'::jsonb)",[placeId,businessId]);
        createdHotels++;
      }
      await client.query("UPDATE places SET catalog_metadata=jsonb_set(catalog_metadata,'{demoStarRating}',to_jsonb($2::int),true) WHERE id=$1 AND catalog_metadata->>'cohort'=$3 AND catalog_metadata->>'source'='DEMO'",[placeId,[5,4,3,4,5,3][index%6],COHORT]);
      const count=await client.query("SELECT count(*)::int n FROM reviews WHERE target_type='place' AND target_id=$1 AND environment='test' AND user_name LIKE 'Khách mô phỏng %'",[placeId]);
      if(count.rows[0].n>REVIEWS_PER_HOTEL)throw Error('SEED_REVIEW_COHORT_OVERFLOW');
      if(count.rows[0].n<REVIEWS_PER_HOTEL){
        for(let i=count.rows[0].n;i<REVIEWS_PER_HOTEL;i++){
          const rating=ratingAt(h.mix,i),context=contexts[(i+index)%contexts.length],good=h.good[(i*3+index)%5],bad=h.bad[(i*2+index)%5];
          const secondGood=h.good[(i+2)%5],secondBad=h.bad[(i+3)%5];
          const comment=rating>=4?`${context} ${good} ${i%4===0?'Tuy nhiên, '+bad:secondGood}`:
            rating===3?`${context} ${good} Tuy nhiên, ${bad}`:
            `${context} ${bad} ${secondBad} ${i%3===0?'Điểm cộng là '+good:''}`;
          const when=new Date(Date.now()-(i+index*2+1)*86400000);
          await client.query(`INSERT INTO reviews(id,target_type,target_id,user_id,user_name,rating,comment,verification_status,moderation_status,source,environment,ai_usage_allowed,consent_policy_version,created_at,updated_at)
            VALUES($1,'place',$2,NULL,$3,$4,$5,'UNVERIFIED','PUBLISHED','LEGACY','test',true,'REVIEW_INSIGHTS_V1',$6,$6)`,
            [uuid('review-'+index+'-'+i),placeId,'Khách mô phỏng '+String(index*40+i+1).padStart(3,'0'),rating,comment,when]);
          createdReviews++;
        }
      }
      const aggregate=await client.query("SELECT count(*)::int count,avg(rating)::float average FROM reviews WHERE target_type='place' AND target_id=$1 AND moderation_status='PUBLISHED'",[placeId]);
      const {count:published,average}=aggregate.rows[0];
      if(published<REVIEWS_PER_HOTEL)throw Error('SEED_REVIEW_COUNT_INCOMPLETE');
      const bayesian=(average*published+10*4.2)/(published+10);
      await client.query('UPDATE places SET rating=$2,review_count=$3,bayesian_rating=$4,updated_at=now() WHERE id=$1',[placeId,average,published,bayesian]);
    }
    await client.query('COMMIT');
    console.log(JSON.stringify({cohort:COHORT,hotels:hotels.length,reviewsPerHotel:REVIEWS_PER_HOTEL,createdHotels,createdReviews}));
  }catch(e){await client.query('ROLLBACK').catch(()=>{});throw e}
  finally{await client.end()}
}
main().catch(e=>{console.error(JSON.stringify({error:e.code||e.message}));process.exitCode=1});
