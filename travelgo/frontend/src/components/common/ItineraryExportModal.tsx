import React from 'react';
import { createPortal } from 'react-dom';
import { Download, Printer, X } from 'lucide-react';
import {
  ExportItineraryDocument,
  downloadItineraryHtml,
  downloadItineraryPdf,
} from '../../utils/itineraryExport';

interface Props {
  doc: ExportItineraryDocument;
  onClose: () => void;
}

export const ItineraryExportModal: React.FC<Props> = ({ doc, onClose }) => {
  const modal = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Xem trước và tải lịch trình"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 2000,
        background: 'rgba(15, 23, 42, 0.55)',
        backdropFilter: 'blur(3px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: 820,
          maxHeight: '90vh',
          background: '#fff',
          borderRadius: 16,
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
          boxShadow: '0 24px 60px rgba(15, 23, 42, 0.25)',
        }}
      >
        {/* Top Action Toolbar */}
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            padding: '12px 18px',
            borderBottom: '1px solid #e2e8f0',
            background: '#f8fafc',
          }}
        >
          <strong style={{ fontSize: 14, color: '#0f172a' }}>Bản xem trước lịch trình tải về</strong>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
            <button
              type="button"
              onClick={() => downloadItineraryPdf(doc)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '7px 14px',
                borderRadius: 10,
                border: 'none',
                background: '#f97316',
                color: '#fff',
                fontSize: 13,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              <Printer size={15} /> Lưu PDF / In
            </button>
            <button
              type="button"
              onClick={() => downloadItineraryHtml(doc)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '7px 14px',
                borderRadius: 10,
                border: '1px solid #cbd5e1',
                background: '#fff',
                color: '#0f172a',
                fontSize: 13,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              <Download size={15} /> Tải file về máy (.html)
            </button>
            <button
              type="button"
              aria-label="Đóng"
              onClick={onClose}
              style={{
                width: 34,
                height: 34,
                borderRadius: 999,
                border: '1px solid #e2e8f0',
                background: '#fff',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                color: '#475569',
              }}
            >
              <X size={17} />
            </button>
          </div>
        </div>

        {/* Scrollable Gody-Style Orange-Header Document Preview */}
        <div style={{ overflowY: 'auto', flex: 1, background: '#fff' }}>
          <header
            style={{
              background: 'linear-gradient(135deg, #f97316 0%, #f59e0b 100%)',
              color: '#fff',
              padding: '26px 32px 24px',
            }}
          >
            <div style={{ fontSize: 13, fontWeight: 600, opacity: 0.92, marginBottom: 6 }}>
              HuGo Travel · Lịch trình du lịch thông minh
            </div>
            <h2 style={{ margin: '0 0 6px', fontSize: 26, fontWeight: 800, lineHeight: 1.25 }}>
              {doc.title}
            </h2>
            <div style={{ fontSize: 14, opacity: 0.94 }}>{doc.author}</div>
          </header>

          <div
            style={{
              padding: '18px 32px',
              borderBottom: '1px solid #f1f5f9',
              display: 'grid',
              gridTemplateColumns: '130px 1fr',
              rowGap: 6,
              fontSize: 14,
            }}
          >
            <span style={{ color: '#64748b' }}>Số ngày</span>
            <strong style={{ color: '#0f172a' }}>{doc.durationLabel}</strong>
            <span style={{ color: '#64748b' }}>Phương tiện</span>
            <strong style={{ color: '#0f172a' }}>{doc.transportLabel}</strong>
            {doc.guestsLabel && (
              <>
                <span style={{ color: '#64748b' }}>Số khách</span>
                <strong style={{ color: '#0f172a' }}>{doc.guestsLabel}</strong>
              </>
            )}
            {doc.budgetLabel && (
              <>
                <span style={{ color: '#64748b' }}>Chi phí dự kiến</span>
                <strong style={{ color: '#0f172a' }}>{doc.budgetLabel}</strong>
              </>
            )}
          </div>

          <div style={{ padding: '8px 32px 32px' }}>
            {doc.days.map((d) => (
              <section key={d.dayNumber} style={{ marginTop: 22 }}>
                <h3 style={{ margin: '0 0 8px', fontSize: 16, fontWeight: 800, display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'baseline' }}>
                  <span style={{ color: '#ea580c' }}>{d.heading}</span>
                  {d.dateLabel && <span style={{ color: '#64748b', fontSize: 13.5, fontWeight: 500 }}>({d.dateLabel})</span>}
                </h3>
                <div style={{ borderTop: '1px solid #f1f5f9' }}>
                  {d.rows.map((r, i) => (
                    <div
                      key={i}
                      style={{
                        display: 'grid',
                        gridTemplateColumns: '122px 1fr',
                        gap: 14,
                        padding: '10px 0',
                        borderBottom: '1px solid #f1f5f9',
                        alignItems: 'start',
                      }}
                    >
                      <span style={{ fontSize: 13, color: '#64748b', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                        {r.timeRange}
                      </span>
                      <div>
                        <div style={{ fontSize: 14, fontWeight: 700, color: '#0f172a' }}>{r.title}</div>
                        {r.detail && (
                          <div style={{ fontSize: 12.5, color: '#64748b', marginTop: 2, lineHeight: 1.45 }}>
                            {r.detail}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            ))}
          </div>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modal, document.body) : modal;
};
