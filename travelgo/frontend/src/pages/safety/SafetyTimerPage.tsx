import { Link } from 'react-router-dom';
import { ArrowRight, HeartPulse, Phone, ShieldCheck } from 'lucide-react';
import { SafetyTimerPanel } from '../../components/hugo-local-ai/SafetyTimerPanel';

/** T025: trang "Hẹn giờ an toàn" (bật khi khách tự chọn). Mở từ thanh công cụ bên trái hoặc /hen-gio-an-toan. */
export default function SafetyTimerPage() {
  return (
    <div className="min-h-[calc(100vh-64px)] bg-[#F6F8FB] pb-14">
      {/* Header Navy chuẩn thương hiệu HuGo Travel */}
      <header className="bg-gradient-to-r from-[#083B63] via-[#0C4D7D] to-[#083B63] text-white">
        <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
          <div className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3.5 py-1 text-xs font-bold tracking-wide text-orange-200 backdrop-blur-xs">
            <ShieldCheck size={15} aria-hidden="true" />
            <span>An toàn du lịch HuGo</span>
          </div>
          <h1 className="mt-3 text-2xl font-extrabold tracking-tight sm:text-3xl">Hẹn giờ an toàn</h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-200 sm:text-base">
            Đặt giờ bạn dự kiến trở về trước mỗi chuyến đi khám phá. Nếu quá giờ hẹn mà bạn không phản hồi, HuGo sẽ nhắc bạn và gửi thông báo kèm vị trí cuối cho người thân bạn đã chọn.
          </p>
        </div>
      </header>

      <div className="mx-auto -mt-5 max-w-4xl space-y-5 px-4 sm:px-6">
        {/* Khối gọi nhanh số khẩn cấp 115 / 112 */}
        <section className="grid grid-cols-1 gap-3 sm:grid-cols-2" aria-label="Gọi khẩn cấp">
          <a
            href="tel:115"
            className="flex items-center gap-4 rounded-2xl border border-rose-200 bg-white p-4 shadow-sm transition hover:-translate-y-0.5 hover:border-rose-400 hover:shadow-md"
          >
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-rose-600 text-white shadow-xs">
              <Phone size={22} aria-hidden="true" />
            </span>
            <div>
              <div className="text-xl font-black leading-none text-rose-700">115</div>
              <div className="mt-1 text-sm font-semibold text-slate-700">Cấp cứu y tế khẩn cấp</div>
            </div>
          </a>

          <a
            href="tel:112"
            className="flex items-center gap-4 rounded-2xl border border-orange-200 bg-white p-4 shadow-sm transition hover:-translate-y-0.5 hover:border-[#F25C05] hover:shadow-md"
          >
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#F25C05] text-white shadow-xs">
              <Phone size={22} aria-hidden="true" />
            </span>
            <div>
              <div className="text-xl font-black leading-none text-[#083B63]">112</div>
              <div className="mt-1 text-sm font-semibold text-slate-700">Cứu nạn, cứu hộ toàn quốc</div>
            </div>
          </a>
        </section>

        {/* Biểu mẫu thiết lập / theo dõi chuyến hẹn giờ */}
        <section aria-label="Biểu mẫu hẹn giờ an toàn">
          <SafetyTimerPanel speak={false} defaultOpen />
        </section>

        {/* Thẻ liên kết sơ cứu ngoại tuyến */}
        <Link
          to="/an-toan-offline"
          className="flex items-center justify-between gap-4 rounded-2xl border border-[#083B63]/15 bg-white p-4 shadow-sm transition hover:border-[#083B63]/40 hover:shadow-md sm:p-5"
        >
          <div className="flex items-center gap-3.5">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#083B63] text-white" aria-hidden="true">
              <HeartPulse size={22} />
            </span>
            <div>
              <div className="text-base font-extrabold text-[#083B63]">Lưu sơ cứu vào máy trước khi đi</div>
              <div className="mt-0.5 text-sm text-slate-600">
                Mở một lần khi còn mạng: 21 thẻ sơ cứu và số khẩn cấp dùng được cả khi mất sóng.
              </div>
            </div>
          </div>
          <ArrowRight size={20} className="shrink-0 text-[#F25C05]" aria-hidden="true" />
        </Link>
      </div>
    </div>
  );
}
