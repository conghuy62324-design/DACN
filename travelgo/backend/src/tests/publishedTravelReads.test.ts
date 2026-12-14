import assert from 'node:assert/strict';
import {test} from 'node:test';
import {publishedTravelCards,publishedTravelFacts} from '../agent/publishedTravelReads.js';

const id=(n:number)=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
test('only currently published, geographically matching travel resources become facts and links',()=>{
  const tours=publishedTravelCards('tour',[
    {id:id(1),status:'APPROVED',title:'Tour biển A',destinationCity:'Vũng Tàu',summary:'Tham quan bờ biển',priceVND:1000000,durationDays:2,rating:4.5,reviewCount:20},
    {id:id(2),status:'PENDING',title:'Tour B',destinationCity:'Vũng Tàu',summary:'Chưa duyệt',priceVND:1},
    {id:id(3),status:'APPROVED',title:'Tour C',destinationCity:'Đà Lạt',summary:'Khác tỉnh',priceVND:1},
  ],'Vũng Tàu');
  assert.equal(tours.length,1);assert.equal(tours[0].href,`/tours/${id(1)}`);
  assert.match(publishedTravelFacts(tours,'tour')['tour.0'],/1000000 VND/);
  const blogs=publishedTravelCards('blog',[
    {id:id(4),status:'APPROVED',title:'Kinh nghiệm Vũng Tàu',destinationName:'Vũng Tàu',excerpt:'Đi chơi cuối tuần',content:'PRIVATE',authorName:'PRIVATE'},
    {id:id(5),status:'SUSPENDED',title:'Bài cũ',destinationName:'Vũng Tàu',excerpt:'Không dùng'},
  ],'Vũng Tàu');
  assert.equal(blogs.length,1);assert.equal(blogs[0].href,`/blog/${id(4)}`);
  assert.equal(JSON.stringify(blogs).includes('PRIVATE'),false);
});
test('ticket links need an active ticket and approved related service',()=>{
  const rows=[{id:id(6),status:'ACTIVE',availableSeats:3,type:'sightseeing',title:'Vé cáp treo',arrivalCity:'Vũng Tàu',operator:'Đối tác A',price:200000,placeId:id(7)},
    {id:id(8),status:'INACTIVE',availableSeats:3,type:'sightseeing',title:'Vé cũ',arrivalCity:'Vũng Tàu',operator:'Đối tác A',price:10}];
  assert.equal(publishedTravelCards('ticket',rows,'Vũng Tàu',new Set()).length,0);
  const cards=publishedTravelCards('ticket',rows,'Vũng Tàu',new Set([id(7)]));
  assert.equal(cards.length,1);assert.equal(cards[0].href,`/tickets/${id(6)}`);
});
