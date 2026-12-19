import React, { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { AlertCircle, ArrowRight, ChevronDown, LoaderCircle, ShieldCheck } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useTelemetry } from '../../context/TelemetryContext';
import s from './TelemetryConsent.module.css';

const choices = [
  { id: 'telemetry-accept-personalization', label: 'Cá nhân hóa', analytics: true, personalization: true },
  { id: 'telemetry-analytics-only', label: 'Chỉ phân tích', analytics: true, personalization: false },
  { id: 'telemetry-decline', label: 'Từ chối và xóa sự kiện cũ', analytics: false, personalization: false },
] as const;

export const TelemetryConsent: React.FC = () => {
  const location = useLocation();
  const { user } = useAuth();
  if (!user) return null;
  return <ConsentBanner key={user.id} hidden={location.pathname === '/assistant'} />;
};

function ConsentBanner({ hidden }: { hidden: boolean }) {
  const { consent, loading, error, reload, updateConsent } = useTelemetry();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState<string>();
  const [saveError, setSaveError] = useState(false);
  const [closing, setClosing] = useState(false);
  const inFlight = useRef(false);
  const focusAfterSave = useRef(false);
  const settings = useRef<HTMLButtonElement>(null);
  const banner = useRef<HTMLElement>(null);
  const alert = useRef<HTMLParagraphElement>(null);
  const visible = open || !consent.hasDecision;

  useEffect(() => {
    if (closing) {
      const timer = window.setTimeout(() => setClosing(false), 180);
      return () => window.clearTimeout(timer);
    }
    if (!visible && focusAfterSave.current) {
      settings.current?.focus({ preventScroll: true });
      focusAfterSave.current = false;
    }
  }, [closing, visible]);

  useEffect(() => {
    if (open) banner.current?.focus({ preventScroll: true });
  }, [open]);

  useEffect(() => {
    if (saveError) alert.current?.scrollIntoView({ block: 'nearest' });
  }, [saveError]);

  const save = async (choice: typeof choices[number]) => {
    if (inFlight.current || closing) return;
    inFlight.current = true;
    setSaving(choice.id);
    setSaveError(false);
    try {
      await updateConsent(choice.analytics, choice.personalization, !choice.analytics && consent.hasDecision);
      setClosing(true);
      setOpen(false);
    } catch {
      setSaveError(true);
    } finally {
      inFlight.current = false;
      setSaving(undefined);
    }
  };

  if (loading || hidden) return null;

  if (error) return (
    <section role="alert" className={s.retry}>
      <AlertCircle size={22} aria-hidden="true" />
      <p>{error}</p>
      <button type="button" onClick={() => void reload()}>Thử tải lại</button>
    </section>
  );

  if (!visible && !closing) return (
    <button ref={settings} type="button" data-testid="telemetry-settings" className={s.settings} onClick={() => setOpen(true)}>
      <ShieldCheck size={18} aria-hidden="true" />Quyền riêng tư AI
    </button>
  );

  return (
    <section ref={banner} tabIndex={-1} className={s.banner} data-closing={closing}
      data-testid="telemetry-consent" aria-label="Quyền riêng tư HuGo Intelligence">
      <div className={s.intro}>
        <svg className={s.contours} viewBox="0 0 280 135" fill="none" stroke="currentColor" aria-hidden="true">
          {Array.from({ length: 7 }, (_, i) => (
            <path key={i} transform={`translate(${i * -5} ${i * 10})`}
              d="M-20 4 C28 4 29 58 79 59 S133 36 174 63 S196 121 284 128" />
          ))}
        </svg>
        <div className={s.brand}><ShieldCheck size={30} strokeWidth={1.7} aria-hidden="true" />HUGO</div>
        <h2>Bạn quyết định</h2>
        <p>Chọn cách HuGo sử dụng dữ liệu tương tác của bạn.</p>
        <details className={s.details}>
          <summary>Tìm hiểu thêm <ChevronDown size={16} aria-hidden="true" /></summary>
          <p>HuGo chỉ ghi tương tác với nội dung sau khi bạn đồng ý. Không gửi email, JWT hay GPS thô. Event được giữ tối đa {consent.retentionDays} ngày.</p>
        </details>
      </div>
      <div className={s.actions} aria-busy={!!saving}>
        {choices.map(choice => (
          <button key={choice.id} type="button" data-testid={choice.id} disabled={!!saving || closing}
            onClick={event => {
              focusAfterSave.current = event.detail === 0;
              void save(choice);
            }}>
            {choice.label}
            {saving === choice.id
              ? <LoaderCircle className={s.spinner} size={20} aria-label="Đang lưu" />
              : <ArrowRight className={s.arrow} size={20} aria-hidden="true" />}
          </button>
        ))}
      </div>
      {saveError && (
        <p ref={alert} role="alert" className={s.failure}>
          <AlertCircle size={20} aria-hidden="true" />
          <span>Chưa lưu được lựa chọn. Vui lòng thử lại. Quyền hiện tại của bạn vẫn được giữ nguyên.</span>
        </p>
      )}
    </section>
  );
}
