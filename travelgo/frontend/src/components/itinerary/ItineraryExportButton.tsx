/** Nút "Xuất lịch trình" + hộp thoại nhỏ chọn Tải PDF / Tải HTML. */
import React, { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, FileCode2, FileText, X } from 'lucide-react';
import { buildItineraryHtml, downloadItineraryHtml, printItineraryPdf, type ItineraryDoc } from '../../utils/aiItineraryExport';
import '../../styles/hg-itinerary.css';

interface Props {
  /** Dựng tài liệu lúc bấm (không tính lại mỗi lần render). */
  build: () => ItineraryDoc;
  label?: string;
  disabled?: boolean;
  /** light: nền trắng viền mảnh; solid: nền ngọc; onDark: trên nền tối/ảnh. */
  tone?: 'light' | 'solid' | 'onDark';
  className?: string;
}

export const ItineraryExportButton: React.FC<Props> = ({ build, disabled, label = 'Xuất lịch trình', tone = 'light', className }) => {
  const [preview, setPreview] = useState('');
  const open = !!preview;
  const [message, setMessage] = useState<{ kind: 'err' | 'ok'; text: string } | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const firstAction = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDivElement>(null);
  const titleId = useId();

  const close = () => { setPreview(''); setMessage(null); trigger.current?.focus(); };

  useEffect(() => {
    if (!open) return;
    firstAction.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
      if (e.key !== 'Tab') return;
      const controls = dialog.current?.querySelectorAll<HTMLElement>('button,iframe');
      if (!controls?.length) return;
      const first = controls[0], last = controls[controls.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  const run = (kind: 'pdf' | 'html') => {
    let doc: ItineraryDoc;
    try { doc = build(); } catch {
      setMessage({ kind: 'err', text: 'Chưa dựng được bản xuất cho lịch trình này. Bạn thử lại sau nhé.' });
      return;
    }
    if (kind === 'html') {
      downloadItineraryHtml(doc);
      setMessage({ kind: 'ok', text: `Đã tải ${doc.filename}.html. Mở file bằng trình duyệt để xem hoặc in.` });
      return;
    }
    if (!printItineraryPdf(doc)) {
      setMessage({ kind: 'err', text: 'Trình duyệt đã chặn cửa sổ in. Hãy cho phép cửa sổ bật lên (pop-up) cho trang này rồi bấm lại, hoặc chọn "Tải HTML".' });
      return;
    }
    setMessage({ kind: 'ok', text: 'Đã mở cửa sổ in. Chọn máy in "Lưu dưới dạng PDF" để lưu file.' });
  };

  return (
    <>
      <button ref={trigger} type="button" disabled={disabled} className={`hg-itin-xbtn hg-itin-xbtn--${tone}${className ? ` ${className}` : ''}`}
        onClick={() => setPreview(buildItineraryHtml(build(), false))} aria-haspopup="dialog" data-testid="itinerary-export">
        <Download size={17} aria-hidden="true" />
        <span>{label}</span>
      </button>
      {open && createPortal(
        <div className="hg-itin-xdlg" onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }}>
          <div ref={dialog} role="dialog" aria-modal="true" aria-labelledby={titleId} className="hg-itin-xdlg__box">
            <header className="hg-itin-xdlg__head">
              <h2 id={titleId}>Xuất lịch trình</h2>
              <button type="button" onClick={close} aria-label="Đóng" className="hg-itin-xdlg__close"><X size={20} aria-hidden="true" /></button>
            </header>
            <p className="hg-itin-xdlg__lead">Lưu lịch trình để xem khi không có mạng, in ra hoặc gửi cho bạn đồng hành.</p>
            <iframe title="Xem trước lịch trình" className="hg-itin-xdlg__preview" sandbox="" srcDoc={preview} />
            <div className="hg-itin-xdlg__actions">
              <button ref={firstAction} type="button" onClick={() => run('pdf')} data-testid="itinerary-export-pdf" className="hg-itin-xdlg__opt">
                <FileText size={22} aria-hidden="true" />
                <span><b>Tải PDF</b><small>Mở trang in khổ A4, chọn "Lưu dưới dạng PDF".</small></span>
              </button>
              <button type="button" onClick={() => run('html')} data-testid="itinerary-export-html" className="hg-itin-xdlg__opt">
                <FileCode2 size={22} aria-hidden="true" />
                <span><b>Tải HTML</b><small>Một file mở được bằng mọi trình duyệt.</small></span>
              </button>
            </div>
            {message && <p role={message.kind === 'err' ? 'alert' : 'status'} className={`hg-itin-xdlg__msg is-${message.kind}`}>{message.text}</p>}
          </div>
        </div>,
        document.body,
      )}
    </>
  );
};
