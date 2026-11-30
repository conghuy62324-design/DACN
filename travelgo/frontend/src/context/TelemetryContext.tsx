import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useAuth } from './AuthContext';
import { TelemetryApi, TelemetryConsentState, TelemetryEventInput } from '../services/telemetryService';

interface TelemetryContextValue {
  consent: TelemetryConsentState;
  loading: boolean;
  error: string | null;
  reload: () => Promise<void>;
  track: (input: TelemetryEventInput) => Promise<void>;
  updateConsent: (analyticsEnabled: boolean, personalizationEnabled: boolean, deleteExistingEvents?: boolean) => Promise<void>;
}

const defaultConsent: TelemetryConsentState = {
  hasDecision: false, analyticsEnabled: false, personalizationEnabled: false, policyVersion: '1.0', retentionDays: 90,
};
const TelemetryContext = createContext<TelemetryContextValue | undefined>(undefined);

export const TelemetryProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, loading: authLoading } = useAuth();
  const [consent, setConsent] = useState(defaultConsent);
  const [consentOwner, setConsentOwner] = useState<string | undefined>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const ownerRef = React.useRef(user?.id);
  ownerRef.current = user?.id;

  const reload = useCallback(async () => {
    const owner = ownerRef.current;
    if (!owner) return;
    setLoading(true);
    setError(null);
    try {
      const saved = await TelemetryApi.getConsent();
      if (ownerRef.current === owner) { setConsent(saved); setConsentOwner(owner); }
    } catch {
      if (ownerRef.current === owner) setError('Chưa đọc được lựa chọn quyền riêng tư. Hãy thử tải lại.');
    } finally {
      if (ownerRef.current === owner) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      setConsent(defaultConsent);
      setConsentOwner(undefined);
      setError(null);
      setLoading(false);
      return;
    }
    setConsent(defaultConsent);
    setConsentOwner(undefined);
    void reload();
  }, [user?.id, authLoading, reload]);

  const updateConsent = useCallback(async (analyticsEnabled: boolean, personalizationEnabled: boolean, deleteExistingEvents = false) => {
    const owner = ownerRef.current;
    if (!owner || error) throw new Error('Chưa xác minh được quyền riêng tư của tài khoản này.');
    const next = await TelemetryApi.updateConsent({ analyticsEnabled, personalizationEnabled, deleteExistingEvents });
    if (ownerRef.current !== owner || !next.hasDecision || next.analyticsEnabled !== analyticsEnabled || next.personalizationEnabled !== personalizationEnabled) throw new Error('Lựa chọn chưa được máy chủ xác nhận.');
    setConsent(next);
    setConsentOwner(owner);
  }, [error]);

  const track = useCallback(async (input: TelemetryEventInput) => {
    if (!user || consentOwner !== user.id || !consent.analyticsEnabled) return;
    try { await TelemetryApi.track(input); } catch (error) { console.warn('Telemetry event was not recorded', error); }
  }, [user, consentOwner, consent.analyticsEnabled]);

  const effectiveConsent = user && consentOwner === user.id ? consent : defaultConsent;
  const value = useMemo(() => ({ consent: effectiveConsent, loading: loading || !!user && consentOwner !== user.id && !error, error, reload, track, updateConsent }), [effectiveConsent, loading, user, consentOwner, error, reload, track, updateConsent]);
  return <TelemetryContext.Provider value={value}>{children}</TelemetryContext.Provider>;
};

export function useTelemetry(): TelemetryContextValue {
  const value = useContext(TelemetryContext);
  if (!value) throw new Error('useTelemetry phải nằm trong TelemetryProvider');
  return value;
}
