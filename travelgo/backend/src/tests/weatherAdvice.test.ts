import assert from 'node:assert/strict';
import {test,beforeEach} from 'node:test';
import {asksWeather,readDateRange,weatherAdviceReply,planWeatherReply,numbersGrounded,analyzeWeatherQuestion,weatherToolFacts} from '../agent/weatherAdvice.js';
import {assessDay} from '../agent/weatherReasoning.js';
import {clearWeatherCache,describeWeatherCode,parseForecast,vnToday} from '../services/weatherService.js';
import {routeTravelTools} from '../agent/smartTravelRouting.js';
import {READ_TOOLS,type ReadTool} from '../agent/boundedTravelOrchestration.js';

// Thứ Ba 22/12/2026, 09:00 giờ Việt Nam.
const now=new Date('2026-12-22T02:00:00Z');
const today=vnToday(now);
type Day={code:number;min:number;max:number;prob:number;rain?:number;wind?:number;gust?:number;uv?:number;afternoonRain?:number};

function body(days:Day[]){
  const time=days.map((_,i)=>new Date(Date.parse(`${today}T00:00:00Z`)+i*86400000).toISOString().slice(0,10));
  const hours:string[]=[],temp:number[]=[],prob:number[]=[],rain:number[]=[],code:number[]=[];
  days.forEach((d,i)=>{for(let h=0;h<24;h++){hours.push(`${time[i]}T${String(h).padStart(2,'0')}:00`);temp.push(h<11?d.min:d.max);
    const wet=h>=12&&h<=17?(d.afternoonRain??d.prob):Math.min(d.prob,20);prob.push(wet);rain.push(wet>=60?1:0);code.push(wet>=60?d.code:1);}});
  return {daily:{time,weather_code:days.map(d=>d.code),temperature_2m_min:days.map(d=>d.min),temperature_2m_max:days.map(d=>d.max),
    apparent_temperature_min:days.map(d=>d.min-1),apparent_temperature_max:days.map(d=>d.max+1),
    precipitation_probability_max:days.map(d=>d.prob),precipitation_sum:days.map(d=>d.rain??0),wind_speed_10m_max:days.map(d=>d.wind??10),
    wind_gusts_10m_max:days.map(d=>d.gust??(d.wind??10)+8),uv_index_max:days.map(d=>d.uv??5),sunrise:time.map(t=>`${t}T06:05`),sunset:time.map(t=>`${t}T17:30`)},
    hourly:{time:hours,temperature_2m:temp,precipitation_probability:prob,precipitation:rain,weather_code:code}};
}
function fakeFetch(days:Day[]){
  const calls:string[]=[];
  const fetcher=(async(url:string)=>{calls.push(String(url));return new Response(JSON.stringify(body(days)),{status:200});}) as unknown as typeof fetch;
  return {fetcher,calls};
}
// T7 26/12 và CN 27/12 mưa chiều; các ngày khác đẹp.
const week:Day[]=Array.from({length:16},(_,i)=>({code:i===4||i===5?63:1,min:11,max:20,prob:i===4||i===5?85:10,rain:i===4||i===5?12:0,afternoonRain:i===4||i===5?90:10}));

beforeEach(()=>clearWeatherCache());

test('nhận ra câu hỏi thời tiết và câu hỏi hoạt động theo ngày',()=>{
  assert.equal(asksWeather('Đà Lạt cuối tuần này có mưa không?'),true);
  assert.equal(asksWeather('thời tiết ngày mai ở Huế thế nào'),true);
  assert.equal(asksWeather('mai ra đảo Phú Quốc được không'),true);
  assert.equal(asksWeather('nếu trời mưa thì đi đâu'),false);
  assert.equal(asksWeather('khách sạn Đà Lạt giá rẻ'),false);
  assert.equal(asksWeather('ra đảo Phú Quốc có vui không'),false);
});

test('đọc mốc ngày tương đối và dd/mm',()=>{
  assert.deepEqual(readDateRange('ngày mai',today),{from:'2026-12-23',to:'2026-12-23',label:'ngày mai'});
  assert.equal(readDateRange('mai ra đảo được không',today)?.from,'2026-12-23');
  assert.equal(readDateRange('mùa mai anh đào',today),undefined);
  assert.deepEqual(readDateRange('cuối tuần này',today),{from:'2026-12-26',to:'2026-12-27',label:'cuối tuần này'});
  assert.equal(readDateRange('cuối tuần sau',today)?.from,'2027-01-02');
  assert.equal(readDateRange('tuần sau',today)?.from,'2026-12-28');
  assert.equal(readDateRange('chủ nhật',today)?.from,'2026-12-27');
  assert.equal(readDateRange('từ 25/12 đến 28/12',today)?.to,'2026-12-28');
  assert.equal(readDateRange('ngày 3/1',today)?.from,'2027-01-03');
  assert.equal(describeWeatherCode(95),'Dông, sét');
});

test('gộp dữ liệu theo giờ thành sáng/chiều/tối',()=>{
  const f=parseForecast('Đà Lạt',body(week),now)!;
  const sat=f.days[4];
  assert.equal(sat.parts.length,3);
  assert.equal(sat.parts.find(p=>p.part==='chieu')!.rainProbability,90);
  assert.equal(sat.sunrise,'06:05');
});

test('suy luận: dông + gió mạnh → không nên ra đảo; trời đẹp → tốt',()=>{
  const f=parseForecast('Phú Quốc',body([{code:95,min:25,max:31,prob:90,rain:25,wind:45,gust:65},{code:1,min:25,max:31,prob:10}]),now)!;
  const bad=assessDay(f.days[0],'Phú Quốc'),good=assessDay(f.days[1],'Phú Quốc');
  assert.equal(bad.verdict,'XAU');
  assert.equal(bad.activities.island,'KHONG_NEN');
  assert.equal(bad.activities.beach,'KHONG_NEN');
  assert.equal(good.activities.island,'TOT');
  assert.ok(good.score>bad.score);
});

test('tự soạn: kết luận, buổi đẹp, hoạt động khách hỏi, chỗ trong nhà',async()=>{
  const {fetcher,calls}=fakeFetch(week);
  const reply=(await weatherAdviceReply('Đà Lạt cuối tuần này đi săn mây có mưa không?',{fetcher,now}))!;
  assert.match(reply,/Thời tiết Đà Lạt cuối tuần này/);
  assert.match(reply,/T7 26\/12/);
  assert.match(reply,/đẹp nhất buổi sáng/);
  assert.match(reply,/dễ mưa buổi chiều/);
  assert.match(reply,/Săn mây:/);
  assert.match(reply,/Ga Đà Lạt/);
  assert.match(calls[0],/hourly=/);
  await weatherAdviceReply('thời tiết Đà Lạt ngày mai',{fetcher,now});
  assert.equal(calls.length,1); // cache
});

test('Gemini viết lời tư vấn từ dữ kiện; số bịa thì bỏ và tự soạn',async()=>{
  const {fetcher}=fakeFetch(week);
  let seen='';
  const good=async(_s:string,payload:string)=>{seen=payload;return '**Cuối tuần Đà Lạt (26/12, 27/12) mưa chiều, nên đi buổi sáng.** Khả năng mưa chiều 90%, sáng mát khoảng 11°C, nhớ mang áo khoác và áo mưa.';};
  const r1=(await weatherAdviceReply('Đà Lạt cuối tuần này có mưa không?',{fetcher,now,writer:good}))!;
  assert.match(r1,/nên đi buổi sáng/);
  assert.match(r1,/Nguồn: Open-Meteo/);
  assert.match(seen,/theoBuoi/);
  const lying=async()=>'**Trời đẹp.** Nhiệt độ 35°C, khả năng mưa 0%, cứ đi thoải mái nhé các bạn ơi.';
  const r2=(await weatherAdviceReply('Đà Lạt cuối tuần này có mưa không?',{fetcher,now,writer:lying}))!;
  assert.doesNotMatch(r2,/35°C/);
  assert.match(r2,/Thời tiết Đà Lạt cuối tuần này/);
  assert.equal(numbersGrounded('mưa 90%, 11–20°C',{a:'90',b:'11–20°C'}),true);
  assert.equal(numbersGrounded('mưa 70%',{a:'90'}),false);
});

test('chỉ hỏi theo tháng hoặc lỗi mạng: trả null để dùng tư vấn theo mùa',async()=>{
  const {fetcher}=fakeFetch(week);
  assert.equal(await weatherAdviceReply('tháng 10 Đà Nẵng có mưa không',{fetcher,now}),null);
  const broken=(async()=>new Response('x',{status:503})) as unknown as typeof fetch;
  assert.equal(await weatherAdviceReply('Huế ngày mai có mưa không',{fetcher:broken,now}),null);
  assert.equal(await weatherAdviceReply('thời tiết ngày mai thế nào',{fetcher,now}),null);
});

test('soát lịch trình: điểm ngoài trời vào buổi mưa → gợi ý đổi ngày',async()=>{
  const {fetcher}=fakeFetch(week);
  const plan={destinationCity:'Đà Lạt',startDate:'2026-12-25',endDate:'2026-12-27',days:[
    {date:'2026-12-25',activities:[{title:'Hồ Xuân Hương',timeSlot:'morning',category:'sightseeing'}]},
    {date:'2026-12-26',activities:[{title:'Thác Datanla',timeSlot:'afternoon',category:'sightseeing'},{title:'Bánh căn',timeSlot:'lunch',category:'food'}]},
    {date:'2026-12-27',activities:[{title:'Ga Đà Lạt',timeSlot:'morning',category:'sightseeing'}]}]};
  const reply=(await planWeatherReply('lịch của mình mấy ngày đó có mưa không',plan,{fetcher,now}))!;
  assert.match(reply,/lịch trình T6 25\/12 – CN 27\/12/);
  assert.match(reply,/Ngày 2 buổi chiều – Thác Datanla/);
  assert.match(reply,/đổi sang ngày 1/);
  assert.doesNotMatch(reply,/Bánh căn/);
  assert.equal(await planWeatherReply('Phú Quốc ngày mai có mưa không',plan,{fetcher,now}),null);
});

test('công cụ weather_forecast cho bộ điều phối: dữ kiện đúng giới hạn và được định tuyến',async()=>{
  const {fetcher}=fakeFetch(week);
  const a=(await analyzeWeatherQuestion('Đà Lạt cuối tuần có mưa không',{fetcher,now}))!;
  const facts=weatherToolFacts(a);
  assert.ok(Object.keys(facts).length<=8);
  for(const [id,v] of Object.entries(facts)){assert.match(id,/^[a-z][a-z0-9.]{1,40}$/i);assert.ok(v.length<=900);assert.doesNotMatch(v,/[<>]/);}
  assert.ok(Buffer.byteLength(JSON.stringify(facts))<=6500);
  const routed=routeTravelTools('thời tiết Đà Lạt cuối tuần có mưa không',new Set<ReadTool>(READ_TOOLS),{});
  assert.ok(routed.has('weather_forecast'));
});
