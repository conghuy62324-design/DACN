/** Synthetic, frozen-clock, model-OFF benchmark. Holdout rows are scored once,
 * never fed back into rule changes in this task. Empty expected fields are N/A. */
import {readVietnameseConversation,parseVietnameseTravelDates} from '../agent/vietnameseConversation.js';
import {currentGeographicRoles} from '../agent/geographicEvidence.js';
import {naturalIntentEvidence} from '../agent/naturalIntent.js';

type Case={id:string;message:string;origin?:string;destination?:string;date?:string;adults?:number;budget?:number;goal?:string;awaiting?:'adults'|'endDate'|'destination'|'departure';values?:Record<string,any>;selected?:{hotel?:boolean;restaurant?:boolean};expectQuestion?:boolean};
const HCM='Thành phố Hồ Chí Minh',VT='Vũng Tàu',HN='Hà Nội',DN='Đà Nẵng',DL='Đà Lạt';
export const development:Case[]=[
 {id:'D01',message:'đi vt, 30/11 từ hcm',origin:HCM,destination:VT,date:'2026-11-30'},
 {id:'D02',message:'HCM đi Vũng Tàu',origin:HCM,destination:VT},
 {id:'D03',message:'Từ Sài Gòn xuống Vũng Tàu',origin:HCM,destination:VT},
 {id:'D04',message:'Mai đi Đà Lạt từ Đồng Nai',destination:DL,date:'2026-11-30'},
 {id:'D05',message:'Xuất phát ở Biên Hòa, muốn đi Nha Trang',destination:'Nha Trang'},
 {id:'D06',message:'Đi Đà Nẵng rồi qua Hội An',expectQuestion:true},
 {id:'D07',message:'Tôi đang ở Vũng Tàu, tìm khách sạn gần biển',goal:'FIND_HOTEL'},
 {id:'D08',message:'từ hcm đến đà nẵng',origin:HCM,destination:DN},
 {id:'D09',message:'30/11',date:'2026-11-30'},
 {id:'D10',message:'30-11-2026',date:'2026-11-30'},
 {id:'D11',message:'31/12 đến 02/01',date:'2026-12-31'},
 {id:'D12',message:'30/02/2026',expectQuestion:true},
 {id:'D13',message:'01/11',expectQuestion:true},
 {id:'D14',message:'01/12',values:{startDate:'2026-11-30'},awaiting:'endDate'},
 {id:'D15',message:'2 người lớn',adults:2},
 {id:'D16',message:'2ng',adults:2},
 {id:'D17',message:'2 người lớn 1 bé',adults:2},
 {id:'D18',message:'2',awaiting:'adults',adults:2},
 {id:'D19',message:'thôi đi 3 người',adults:3},
 {id:'D20',message:'3tr hết chuyến',budget:3000000},
 {id:'D21',message:'tầm 5 củ cho 3 ngày',budget:5000000},
 {id:'D22',message:'ngân sách cả nhóm 7 triệu',budget:7000000},
 {id:'D23',message:'800k một đêm',expectQuestion:true},
 {id:'D24',message:'tăng ngân sách thêm 2 triệu',values:{totalBudget:5000000},budget:7000000},
 {id:'D25',message:'Tìm khách sạn ở Hà Nội',goal:'FIND_HOTEL',destination:HN},
 {id:'D26',message:'Tìm nhà hàng ở Đà Nẵng',goal:'FIND_RESTAURANT',destination:DN},
 {id:'D27',message:'So sánh hai lựa chọn này',goal:'COMPARE'},
 {id:'D28',message:'Lập lịch trình Vũng Tàu 2 ngày',goal:'TRAVEL_ADVICE',destination:VT},
 {id:'D29',message:'Có hồ bơi càng tốt',goal:'CLARIFY'},
 {id:'D30',message:'Bắt buộc có hồ bơi',goal:'CLARIFY'},
 {id:'D31',message:'Chỗ nào sạch sẽ và yên tĩnh',goal:'CLARIFY'},
 {id:'D32',message:'Không cần sang, miễn ổn',goal:'CLARIFY'},
 {id:'D33',message:'Đổi qua Đà Lạt đi',destination:DL},
 {id:'D34',message:'Về trễ thêm một ngày',values:{startDate:'2026-11-30',endDate:'2026-12-01'}},
 {id:'D35',message:'Khách sạn lúc nãy có bãi xe không?',goal:'LISTING_DETAILS',selected:{hotel:true}},
 {id:'D36',message:'đi vt mai từ hcm',origin:HCM,destination:VT,date:'2026-11-30'},
 {id:'D37',message:'tìm phòng gần biển ở Đà Nẵng',goal:'FIND_HOTEL',destination:DN},
 {id:'D38',message:'giá phòng ở Hà Nội bao nhiêu?',goal:'LISTING_DETAILS'},
 {id:'D39',message:'khách sạn có đánh giá tốt không?',goal:'REVIEWS'},
 {id:'D40',message:'hello',goal:'CLARIFY'}
];
export const holdout:Case[]=[
 {id:'H01',message:'SG đi VT ngày mai',origin:HCM,destination:VT,date:'2026-11-30'},
 {id:'H02',message:'từ HCM ra Nha Trang',origin:HCM,destination:'Nha Trang'},
 {id:'H03',message:'rời Hà Nội để tới Đà Nẵng',destination:DN},
 {id:'H04',message:'đang ở Sài Gòn, tìm chỗ ngủ tối nay',goal:'CLARIFY'},
 {id:'H05',message:'tôi muốn ghé Hội An sau Đà Nẵng',expectQuestion:true},
 {id:'H06',message:'01.12.2026',date:'2026-12-01'},
 {id:'H07',message:'02/01/2027',date:'2027-01-02'},
 {id:'H08',message:'31/04',expectQuestion:true},
 {id:'H09',message:'4 khách, 2 bé',expectQuestion:true},
 {id:'H10',message:'3ng',adults:3},
 {id:'H11',message:'6 củ cho cả nhóm',budget:6000000},
 {id:'H12',message:'mỗi đêm dưới 900k',expectQuestion:true},
 {id:'H13',message:'kiếm khách sạn Đà Lạt',goal:'FIND_HOTEL',destination:DL},
 {id:'H14',message:'so sánh khách sạn vừa thấy',goal:'COMPARE'},
 {id:'H15',message:'cho mình xem đánh giá nơi này',goal:'CLARIFY'},
 {id:'H16',message:'đổi từ Vũng Tàu sang Đà Lạt',destination:DL},
 {id:'H17',message:'đi 1 ngày 0 đêm vào 30/11',date:'2026-11-30'},
 {id:'H18',message:'thêm một ngày nữa',values:{startDate:'2026-11-30',endDate:'2026-12-01'}},
 {id:'H19',message:'hồ bơi là điều kiện bắt buộc',goal:'CLARIFY'},
 {id:'H20',message:'nếu trời mưa thì đổi khách sạn',expectQuestion:true}
];

const now=Date.parse('2026-11-29T03:00:00Z');
export function evaluate(rows:Case[]){
 return rows.map(c=>{
  const previous=c.awaiting?{awaiting:c.awaiting}:{};
  const reading=readVietnameseConversation(c.message,c.values||{}, {},previous,now);
  const canonical=reading.interpretation.canonical;
  const geo=currentGeographicRoles(c.message,c.awaiting);
  const date=parseVietnameseTravelDates(c.message,now,c.values?.startDate,c.awaiting);
  const intent=naturalIntentEvidence(c.message,c.values||{},{awaiting:c.awaiting,selected:c.selected}).goal;
  const checks:Record<string,boolean>={};
  if(c.origin)checks.origin=geo.patch.departureCity===c.origin||canonical.includes('Nơi xuất phát: '+c.origin);
  if(c.destination)checks.destination=geo.patch.destinationCity===c.destination||canonical.includes('Điểm đến: '+c.destination);
  if(c.date)checks.date=date.startDate===c.date||canonical.includes(c.date);
  if(c.adults!==undefined)checks.adults=canonical.includes('Số người lớn: '+c.adults);
  if(c.budget!==undefined)checks.budget=canonical.includes('Ngân sách cả nhóm: '+c.budget+' VND');
  if(c.goal)checks.intent=intent===c.goal;
  if(c.expectQuestion)checks.clarification=!!reading.question||!!reading.interpretation.error||!!date.error||!!date.pendingYear||geo.ambiguous||!reading.interpretation.operation;
  return{id:c.id,checks,passed:Object.values(checks).every(Boolean),actual:{goal:intent,canonical,geo:geo.patch,date,question:reading.interpretation.error}};
 });
}
if(process.argv[1]?.endsWith('localAiIntelligenceBenchmark.js')){
 for(const [cohort,rows] of [['development',development],['holdout',holdout]] as const){
  const results=evaluate(rows),scored=results.reduce((n,r)=>n+Object.keys(r.checks).length,0),passed=results.reduce((n,r)=>n+Object.values(r.checks).filter(Boolean).length,0);
  process.stdout.write(JSON.stringify({cohort,scenarios:rows.length,scored,passed,failed:results.filter(r=>!r.passed).map(r=>({id:r.id,checks:r.checks,actual:r.actual}))})+'\n');
 }
}
