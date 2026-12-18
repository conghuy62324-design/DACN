import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Clock, CreditCard, Printer, ShieldCheck, Smartphone, X } from 'lucide-react';
import { api } from '../../services/api';
import { printBookingInvoicePdf } from '../../utils/reportExport';

interface PaymentGatewayModalProps {
  open: boolean;
  booking: any;
  onClose: () => void;
  onPaid: (bookingId: string) => void;
}

const fmtVnd = (n: number) => `${Math.round(Number(n || 0)).toLocaleString('vi-VN')} ₫`;

/** Deterministic visual QR matrix rendered as crisp SVG from the server's signed VietQR / MoMo payload. */
const SandboxQrSvg: React.FC<{ payload: string; accent: string }> = ({ payload, accent }) => {
  const cells = useMemo(() => {
    const size = 21;
    const grid: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));
    const drawFinder = (r0: number, c0: number) => {
      for (let r = 0; r < 7; r++) {
        for (let c = 0; c < 7; c++) {
          const border = r === 0 || r === 6 || c === 0 || c === 6;
          const inner = r >= 2 && r <= 4 && c >= 2 && c <= 4;
          grid[r0 + r][c0 + c] = border || inner;
        }
      }
    };
    drawFinder(0, 0);
    drawFinder(0, size - 7);
    drawFinder(size - 7, 0);

    let hash = 2166136261;
    for (let i = 0; i < payload.length; i++) {
      hash ^= payload.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        const inFinder = (r < 8 && c < 8) || (r < 8 && c >= size - 8) || (r >= size - 8 && c < 8);
        if (inFinder) continue;
        hash ^= (r * 31 + c * 17 + payload.charCodeAt((r * size + c) % Math.max(1, payload.length)));
        hash = Math.imul(hash, 16777619);
        grid[r][c] = (hash & 1) === 1;
      }
    }
    return grid;
  }, [payload]);

  return (
    <svg viewBox="0 0 21 21" className="h-44 w-44 rounded-xl bg-white p-2.5 shadow-inner border border-slate-200" aria-label="Mã QR thanh toán">
      {cells.map((row, r) =>
        row.map((on, c) => (on ? <rect key={`${r}-${c}`} x={c} y={r} width={1} height={1} fill={accent} rx={0.12} /> : null))
      )}
    </svg>
  );
};

export const PaymentGatewayModal: React.FC<PaymentGatewayModalProps> = ({ open, booking, onClose, onPaid }) => {
  const [provider, setProvider] = useState<'VNPAY' | 'MOMO'>('VNPAY');
  const [session, setSession] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [paidResult, setPaidResult] = useState<any>(null);
  const [error, setError] = useState('');
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    if (!open) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [open]);

  const startSession = async (nextProvider: 'VNPAY' | 'MOMO') => {
    if (!booking?.id) return;
    setProvider(nextProvider);
    setLoading(true);
    setError('');
    setPaidResult(null);
    try {
      const res: any = await api.post('/payments/create', { bookingId: booking.id, provider: nextProvider });
      setSession(res.data);
    } catch (e: any) {
      setError(e?.message || 'Không thể khởi tạo phiên thanh toán.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open && booking?.id) {
      void startSession('VNPAY');
    } else {
      setSession(null);
      setPaidResult(null);
      setError('');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, booking?.id]);

  if (!open || !booking) return null;

  const remainSec = session?.expiresAt ? Math.max(0, Math.floor((Date.parse(session.expiresAt) - now) / 1000)) : 900;
  const mins = String(Math.floor(remainSec / 60)).padStart(2, '0');
  const secs = String(remainSec % 60).padStart(2, '0');
  const expired = Boolean(session && remainSec === 0);

  const confirmPaid = async () => {
    if (!session?.id || confirming || expired) return;
    setConfirming(true);
    setError('');
    try {
      const res: any = await api.post(`/payments/${session.id}/confirm`, { signature: session.signature });
      setPaidResult(res.data);
      onPaid(booking.id);
    } catch (e: any) {
      setError(e?.message || 'Không thể xác nhận thanh toán.');
    } finally {
      setConfirming(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
      <div className="w-full max-w-lg overflow-hidden rounded-2xl bg-white shadow-2xl border border-slate-200">
        <div className={`flex items-center justify-between px-5 py-4 text-white ${provider === 'VNPAY' ? 'bg-gradient-to-r from-blue-700 to-sky-600' : 'bg-gradient-to-r from-pink-700 to-rose-600'}`}>
          <div className="flex items-center gap-2.5">
            <CreditCard className="h-5 w-5" />
            <div>
              <h2 className="text-base font-extrabold leading-tight">Cổng thanh toán {provider === 'VNPAY' ? 'VNPay QR' : 'Ví MoMo'} (Sandbox)</h2>
              <p className="text-xs text-white/85">Mã đơn: {booking.bookingCode}</p>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="Đóng" className="rounded-lg p-1.5 text-white/80 hover:bg-white/15 hover:text-white">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          {paidResult ? (
            <div className="space-y-4 py-3 text-center">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
                <CheckCircle2 className="h-8 w-8" />
              </div>
              <div>
                <h3 className="text-lg font-extrabold text-slate-900">Thanh toán thành công!</h3>
                <p className="mt-1 text-sm text-slate-600">
                  Giao dịch <span className="font-mono font-bold text-slate-900">{paidResult.transactionRef}</span> qua {paidResult.provider} đã được xác thực HMAC-SHA256 và gửi biên lai về email.
                </p>
              </div>
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-sm text-emerald-900">
                Số tiền đã thanh toán: <strong className="text-base">{fmtVnd(paidResult.amountVnd)}</strong>
              </div>
              <div className="flex flex-wrap justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => printBookingInvoicePdf({ ...booking, paymentStatus: 'paid' })}
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-bold text-slate-800 hover:bg-slate-50"
                >
                  <Printer className="h-4 w-4" /> In hóa đơn PDF
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl bg-orange-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-orange-700"
                >
                  Hoàn tất
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={loading || confirming}
                  onClick={() => void startSession('VNPAY')}
                  className={`flex items-center justify-center gap-2 rounded-xl border-2 px-3 py-2.5 text-sm font-bold transition-all ${
                    provider === 'VNPAY' ? 'border-blue-600 bg-blue-50 text-blue-800' : 'border-slate-200 text-slate-600 hover:border-slate-300'
                  }`}
                >
                  <CreditCard className="h-4 w-4" /> VNPay QR
                </button>
                <button
                  type="button"
                  disabled={loading || confirming}
                  onClick={() => void startSession('MOMO')}
                  className={`flex items-center justify-center gap-2 rounded-xl border-2 px-3 py-2.5 text-sm font-bold transition-all ${
                    provider === 'MOMO' ? 'border-pink-600 bg-pink-50 text-pink-800' : 'border-slate-200 text-slate-600 hover:border-slate-300'
                  }`}
                >
                  <Smartphone className="h-4 w-4" /> Ví MoMo
                </button>
              </div>

              <div className="flex items-center justify-between rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
                <span className="inline-flex items-center gap-1.5 font-semibold">
                  <Clock className="h-4 w-4 text-amber-600" />
                  Giữ phòng tự động hủy sau:
                </span>
                <span className={`font-mono text-sm font-extrabold ${remainSec < 120 ? 'text-rose-600' : 'text-amber-800'}`}>
                  {mins}:{secs}
                </span>
              </div>

              {error && <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800">{error}</div>}

              {loading || !session ? (
                <div className="py-10 text-center text-sm text-slate-500">Đang khởi tạo mã QR và chữ ký bảo mật…</div>
              ) : (
                <div className="flex flex-col items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4 sm:flex-row sm:items-start">
                  <SandboxQrSvg payload={session.qrPayload} accent={provider === 'VNPAY' ? '#1d4ed8' : '#be185d'} />
                  <div className="flex-1 space-y-2 text-xs text-slate-700">
                    <div>
                      <p className="text-slate-500">Dịch vụ</p>
                      <p className="font-bold text-slate-900">{booking.serviceName}</p>
                    </div>
                    <div>
                      <p className="text-slate-500">Số tiền thanh toán</p>
                      <p className="text-lg font-extrabold text-orange-600">{fmtVnd(session.amountVnd)}</p>
                    </div>
                    <div>
                      <p className="text-slate-500">Mã giao dịch</p>
                      <p className="font-mono font-semibold text-slate-900">{session.transactionRef}</p>
                    </div>
                    <p className="inline-flex items-center gap-1 text-[11px] text-emerald-700 font-medium">
                      <ShieldCheck className="h-3.5 w-3.5" /> Đã ký HMAC-SHA256 · Chế độ Sandbox
                    </p>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Thanh toán sau
                </button>
                <button
                  type="button"
                  disabled={!session || loading || confirming || expired}
                  onClick={() => void confirmPaid()}
                  className={`rounded-xl px-5 py-2.5 text-sm font-bold text-white shadow-sm disabled:opacity-50 ${
                    provider === 'VNPAY' ? 'bg-blue-700 hover:bg-blue-800' : 'bg-pink-700 hover:bg-pink-800'
                  }`}
                >
                  {confirming ? 'Đang xác thực IPN…' : 'Xác nhận đã thanh toán (Sandbox)'}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
