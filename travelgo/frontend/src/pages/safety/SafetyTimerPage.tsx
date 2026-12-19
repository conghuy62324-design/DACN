import { Link } from 'react-router-dom';
import { ArrowRight, HeartPulse, Phone } from 'lucide-react';
import { SafetyTimerPanel } from '../../components/hugo-local-ai/SafetyTimerPanel';

/** T025: trang "Hẹn giờ an toàn" (bật khi khách tự chọn). Mở từ thẻ khẩn cấp hoặc trực tiếp /hen-gio-an-toan. */
export default function SafetyTimerPage() {
  return (
    <main className="hg-p-misc hg-p-safety-timer hg-sf hg-sf--narrow">
      <div className="hg-sf__inner">
        <header className="hg-sf-head">
          <div>
            <h1>Hẹn giờ an toàn</h1>
            <p className="hg-sf-lead">Đặt giờ bạn dự kiến về. Quá giờ mà bạn không trả lời, HuGo báo người thân bạn đã chọn — không có nhân viên HuGo đi gọi hay đi tìm.</p>
          </div>
        </header>

        <section className="hg-sf-numbers hg-sf-numbers--2" aria-label="Gọi khẩn cấp">
          <a href="tel:115" className="hg-sf-call hg-sf-call--main"><span className="hg-sf-call__num"><Phone size={24} aria-hidden="true" />115</span><span className="hg-sf-call__label">Cấp cứu y tế</span></a>
          <a href="tel:112" className="hg-sf-call hg-sf-call--main"><span className="hg-sf-call__num"><Phone size={24} aria-hidden="true" />112</span><span className="hg-sf-call__label">Cứu nạn, cứu hộ</span></a>
        </section>

        <div className="hg-sf-panel">
          <SafetyTimerPanel speak={false} />
        </div>

        <Link to="/an-toan-offline" className="hg-sf-save">
          <span className="hg-sf-save__icon" aria-hidden="true"><HeartPulse size={24} /></span>
          <span className="hg-sf-save__text">
            <b>Lưu sơ cứu vào máy trước khi đi</b>
            <span>Mở một lần khi còn mạng: 21 thẻ sơ cứu và số khẩn cấp dùng được cả khi mất sóng.</span>
          </span>
          <ArrowRight size={20} aria-hidden="true" />
        </Link>
      </div>
    </main>
  );
}
