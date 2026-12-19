import {Link} from 'react-router-dom';
import {ArrowRight} from 'lucide-react';
import {HuGoAiIcon} from '../brand/HuGoBrand';
import {openHuGoChat} from '../hugo-local-ai/openChat';

/** Banner Trợ lý AI (mục 4.11). Nút chính mở khung chat HuGo nổi, không đụng logic chat. */
export function AiBanner({canUseAssistant}:{canUseAssistant:boolean}){
 return (
  <section className="hg-container hg-ai-banner" aria-labelledby="hg-ai-title">
   <span className="hg-ai-icon hg-ai-icon--hugo" aria-hidden="true"><HuGoAiIcon size={30}/></span>
   <div className="hg-ai-text">
    <h2 id="hg-ai-title">Bắt đầu từ điều bạn thích</h2>
    <p>Chia sẻ mong muốn, HuGo giúp bạn sắp xếp ý tưởng cho chuyến đi.</p>
   </div>
   {canUseAssistant?(
    <button type="button" className="hg-btn-cta hg-ai-action" onClick={()=>openHuGoChat()}>
     Trò chuyện với HuGo
     <ArrowRight size={18} aria-hidden="true"/>
    </button>
   ):(
    <Link className="hg-btn-outline-light hg-ai-action" to="/tour-planner">
     Lập lịch trình
     <ArrowRight size={18} aria-hidden="true"/>
    </Link>
   )}
  </section>
 );
}
