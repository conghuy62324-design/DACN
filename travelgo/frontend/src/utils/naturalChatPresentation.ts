/** Name is supplied only by AuthContext after auth/me/login, never the chat payload/cache. */
export function authenticatedGreeting(name?: string) {
 const safe=typeof name==='string'&&/^[\p{L}\p{M} '\-]{1,70}$/u.test(name.trim())?name.trim().replace(/\s+/g,' '):'';
 return `Xin chào${safe?' '+safe:''}! Mình là trợ lý du lịch HuGo Travel. Mình có thể giúp bạn tìm khách sạn, nhà hàng và lên kế hoạch chuyến đi. Bạn muốn khám phá nơi nào?`;
}
export function naturalChatError(error:any){
 if(error?.code==='AGENT_PROVIDER_QUOTA')return 'Gemini đã đạt hạn mức. Yêu cầu đã dừng; bạn có thể thử lại sau. HuGo Travel chưa đặt dịch vụ hoặc thanh toán.';
 if(error?.code==='AGENT_PROVIDER_NOT_CONFIGURED')return 'AI chưa được người vận hành cấu hình. Bạn vẫn có thể dùng các chức năng tìm kiếm HuGo Travel.';
 if(error?.code==='AGENT_PROVIDER_UNAVAILABLE'||error?.code==='AGENT_PROVIDER_USAGE_INVALID'||error?.code==='AGENT_PROVIDER_REFUSAL')return 'Gemini chưa hoàn tất câu trả lời. HuGo Travel không tự gửi lại; bạn có thể thử yêu cầu mới sau.';
 if(error?.code==='AGENT_MEMORY_CHANGED')return 'Sở thích hoặc quyền ghi nhớ vừa thay đổi. Bạn gửi lại yêu cầu để mình tư vấn theo đúng thông tin hiện tại nhé; mình không tự gửi lại.';
 if(/OLLAMA|PROVIDER_NOT_CONFIGURED|PROVIDER_ERROR|PROVIDER_QUOTA/.test(error?.code||''))return 'AI hiểu ngôn ngữ đang chưa sẵn sàng. Mình chưa thay đổi chuyến đi. Bạn có thể thử lại bằng một yêu cầu mới sau hoặc tiếp tục với thông tin cụ thể.';
 if(error?.code==='AGENT_TIMEOUT')return 'AI đang phản hồi chậm nên yêu cầu này đã dừng. Mình không tự gửi lại hoặc đặt dịch vụ.';
 if(/INVALID_PROVIDER|UNVERIFIED_TOOL|UNGROUNDED/.test(error?.code||''))return 'Mình chưa hiểu chắc yêu cầu nên chưa tự thay đổi thông tin. Bạn diễn đạt lại giúp mình nhé.';
 if(/RATE_LIMITED/.test(error?.code||''))return 'Bạn đã dùng hết lượt hỗ trợ trong giờ này. Hãy quay lại sau nhé.';
 return 'Mình chưa hoàn thành được yêu cầu. Bạn kiểm tra lựa chọn hoặc bắt đầu cuộc trò chuyện mới nhé.';
}
