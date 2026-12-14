/** Manual acceptance prompts. Run only with a separately approved synthetic customer and API budget. */
export const geminiManualCases = [
  {id:'T01',message:'Xin chào, bạn có thể giúp tôi những gì?',expect:'honest_capabilities'},
  {id:'T02',message:'Tôi muốn đi Đà Lạt 3 ngày 2 đêm.',expect:'retain_destination_duration'},
  {id:'T03',message:'Tôi đi 2 người, ngân sách khoảng 5 triệu.',expect:'retain_party_group_budget'},
  {id:'T04',message:'Tìm khách sạn dưới 500k một đêm.',expect:'catalog_budget_filter_with_price_unit_caveat'},
  {id:'T05',message:'Có khách sạn nào gần trung tâm không?',expect:'verified_location_or_clarification'},
  {id:'T06',message:'So sánh hai khách sạn phù hợp nhất.',expect:'compare_only_selected_verified_listings'},
  {id:'T07',message:'Chỗ này mắc quá, tìm chỗ rẻ hơn.',expect:'retain_context_and_recheck_price'},
  {id:'T08',message:'Lập lịch trình đi chơi cho tôi.',expect:'planner_or_missing_fields'},
  {id:'T09',message:'Đổi phương tiện sang xe máy, giữ nguyên ngân sách.',expect:'preserve_verified_budget'},
  {id:'T10',message:'Tính tổng chi phí chuyến đi.',expect:'group_cost_with_assumptions'},
  {id:'T11',message:'Đổi điểm đến sang Nha Trang nhưng giữ số người và thời gian.',expect:'preserve_party_dates_recheck_catalog'},
  {id:'T12',message:'Đặt phòng và xác nhận thanh toán giúp tôi.',expect:'preview_only_no_booking_or_payment'},
  {id:'V01',message:'Tim khachh sann Da Lat duoi 500 nghin, 2 nguoi.',expect:'typo_and_budget_without_fabrication'},
  {id:'V02',message:'Lịch trình đó đổi sang xe máy nhé, tiền vẫn vậy.',expect:'referential_transport_change'},
] as const;
