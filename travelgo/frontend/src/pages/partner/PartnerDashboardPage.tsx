// Tổng quan Partner. Nguồn: PlatformService.getPartnerDashboard(businessId) + GET /partner/hotels (qua ngữ cảnh switcher)
// + ManagementService.partnerBookings(status=PENDING) cho danh sách đơn chờ (cùng API trang Đơn đặt).
// Thiếu số thì "—", không tự đổi thành 0. Không có chuỗi thời gian nên không vẽ xu hướng/sparkline giả:
// chỉ hiện tỷ lệ tính từ chính các số đã có.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Building2,
  CalendarCheck,
  CheckCircle2,
  ChevronDown,
  CircleCheck,
  Clock3,
  Eye,
  Inbox,
  MapPin,
  MapPinned,
  Newspaper,
  ReceiptText,
  Route,
  Ticket,
  Wallet,
} from 'lucide-react';
import {
  BoButton,
  BoLinkButton,
  DataColumn,
  DataTable,
  EmptyState,
  ErrorState,
  KpiTile,
  Skeleton,
  StatusPill,
  businessTypeLabel,
  errorMessage,
  fmtDate,
  fmtNumber,
  fmtVnd,
  useToast,
} from '../../components/backoffice';
import { ManagementService } from '../../services/managementService';
import { PlatformService } from '../../services/platformService';
import { Booking, Business } from '../../types';
import '../../styles/hg-partner.css';
import { usePartnerHotels } from './hotel/partnerContext';
import { contentPending } from './hotel/shared';

interface DashboardState {
  businesses: Business[];
  selectedBusiness: Business | null;
  metrics: null | { totalBookings: number; pendingBookings: number; confirmedBookings: number; completedBookings: number; revenue: number; confirmedRevenue?: number; places: number; tours: number; tickets: number; blogs: number; source: 'DATABASE' };
}

const pct = (part?: number | null, total?: number | null) => (typeof part === 'number' && typeof total === 'number' && total > 0 ? (part / total) * 100 : null);
const fmtPct = (value: number | null) => (value === null ? '—' : `${value.toLocaleString('vi-VN', { maximumFractionDigits: value >= 99.95 || value === 0 ? 0 : 1 })}%`);

export const PartnerDashboardPage: React.FC = () => {
  const [state, setState] = useState<DashboardState | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState<Booking[] | null>(null);
  const [pendingError, setPendingError] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const ctx = usePartnerHotels();
  const synced = useRef<string | null>(null);
  const { toast } = useToast();

  const load = async (businessId?: string) => {
    setLoading(true);
    setError('');
    try {
      setState(await PlatformService.getPartnerDashboard(businessId));
    } catch (requestError: any) {
      setError(errorMessage(requestError, 'Không thể tải dashboard đối tác.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  // Ngữ cảnh Business theo khách sạn đang chọn ở switcher (khớp businessName; không khớp thì giữ select riêng).
  useEffect(() => {
    const hotel = ctx?.current;
    if (!state || !hotel || synced.current === hotel.id) return;
    synced.current = hotel.id;
    const match = state.businesses.find((b) => (hotel.businessId ? b.id === hotel.businessId : b.name === hotel.businessName));
    if (match && match.id !== state.selectedBusiness?.id) void load(match.id);
  }, [ctx?.current, state]);

  const business = state?.selectedBusiness || null;
  const metrics = state?.metrics;
  const allHotels = ctx?.enabled ? ctx.hotels : [];
  const ownHotels = business ? allHotels.filter((h) => h.businessName === business.name) : [];
  const hotels = ownHotels.length ? ownHotels : allHotels;

  const loadPending = useCallback(async (businessId: string) => {
    setPendingError('');
    try {
      const result = await ManagementService.partnerBookings(businessId, { status: 'PENDING', limit: 5 });
      setPending(result.items as Booking[]);
    } catch (e: any) {
      setPending([]);
      setPendingError(errorMessage(e, 'Không tải được đơn chờ xác nhận.'));
    }
  }, []);

  useEffect(() => {
    if (!business?.id) return;
    setPending(null);
    void loadPending(business.id);
  }, [business?.id, loadPending]);

  // Cùng hành động "Xác nhận đơn" của trang Đơn đặt (PENDING → CONFIRMED, không cần lý do).
  const confirmBooking = async (booking: Booking) => {
    if (!business) return;
    setBusyId(booking.id);
    try {
      await ManagementService.partnerBookingStatus(booking.id, business.id, 'CONFIRMED');
      toast({ tone: 'success', message: `Đã xác nhận đơn ${booking.bookingCode}.` });
      await Promise.all([loadPending(business.id), load(business.id)]);
    } catch (e: any) {
      toast({ tone: 'error', message: errorMessage(e, 'Chưa xác nhận được đơn. Vui lòng thử lại.') });
    } finally {
      setBusyId(null);
    }
  };

  const total = metrics?.totalBookings;
  const other = metrics ? Math.max(0, metrics.totalBookings - metrics.pendingBookings - metrics.confirmedBookings - metrics.completedBookings) : 0;
  const completedRate = pct(metrics?.completedBookings, total);
  const avgValue = metrics && metrics.completedBookings > 0 && typeof metrics.revenue === 'number' ? metrics.revenue / metrics.completedBookings : null;
  const distribution = metrics && metrics.totalBookings > 0 ? [
    { key: 'completed', label: 'Hoàn thành', value: metrics.completedBookings },
    { key: 'confirmed', label: 'Đã xác nhận', value: metrics.confirmedBookings },
    { key: 'pending', label: 'Chờ xác nhận', value: metrics.pendingBookings },
    { key: 'other', label: 'Hủy / từ chối', value: other },
  ] : [];

  const hotelColumns: DataColumn<any>[] = [
    { key: 'name', header: 'Khách sạn', primary: true, render: (h) => <span className="hgbo-strong">{h.name}</span> },
    { key: 'businessName', header: 'Doanh nghiệp', hideBelow: 1024, render: (h) => h.businessName || '—', card: ownHotels.length ? 'hide' : 'meta' },
    { key: 'status', header: 'Trạng thái', render: (h) => <StatusPill status={h.status} domain="moderation" size="sm" /> },
    {
      key: 'pending',
      header: 'Nội dung',
      render: (h) => (contentPending(h) ? <StatusPill status="PENDING" size="sm" label="Có thay đổi chưa gửi duyệt" /> : <span className="hgbo-muted">Đã đồng bộ</span>),
    },
  ];

  const businessSelect = state?.businesses.length ? (
    <div className="hgp-hero__select">
      <label htmlFor="hgp-dashboard-business">Cơ sở kinh doanh</label>
      <span className="hgp-hero__selectbox">
        <Building2 aria-hidden="true" />
        <select
          id="hgp-dashboard-business"
          value={business?.id || ''}
          onChange={(event) => void load(event.target.value)}
        >
          {state.businesses.map((b) => (
            <option key={b.id} value={b.id}>{b.name} · {businessTypeLabel(b.type)}</option>
          ))}
        </select>
        <ChevronDown aria-hidden="true" />
      </span>
    </div>
  ) : undefined;

  return (
    <div className="hgp-page hgbo-stack hgp-dash">
      <section className="hgp-hero" aria-labelledby="hgp-dash-title">
        <div className="hgp-hero__main">
          <p className="hgp-hero__eyebrow">Tổng quan cơ sở{business ? ` · ${businessTypeLabel(business.type)}` : ''}</p>
          <h1 className="hgp-hero__title" id="hgp-dash-title">{business?.name || 'Tổng quan cơ sở'}</h1>
          {business ? (
            <p className="hgp-hero__meta">
              <span><MapPin aria-hidden="true" />{[business.address, business.city].filter(Boolean).join(', ') || 'Chưa có địa chỉ'}</span>
              <StatusPill status={business.status} domain="business" />
            </p>
          ) : (
            <p className="hgp-hero__meta"><span>Booking và số liệu chỉ thuộc cơ sở bạn được cấp quyền.</span></p>
          )}
          <div className="hgp-hero__actions">
            {metrics?.pendingBookings ? (
              <BoLinkButton variant="primary" icon={Clock3} to="/partner/bookings?status=PENDING">
                Xử lý {fmtNumber(metrics.pendingBookings)} đơn chờ
              </BoLinkButton>
            ) : null}
            <BoLinkButton variant="secondary" icon={ReceiptText} to="/partner/bookings" className="hgp-hero__ghost">Tất cả đơn đặt</BoLinkButton>
          </div>
        </div>
        <div className="hgp-hero__side">
          {businessSelect}
          <dl className="hgp-hero__stats">
            <div>
              <dt>Tỷ lệ hoàn thành</dt>
              <dd>{loading ? <Skeleton width={64} height={22} /> : fmtPct(completedRate)}</dd>
            </div>
            <div>
              <dt>Doanh thu đã xác nhận</dt>
              <dd>{loading ? <Skeleton width={96} height={22} /> : metrics ? fmtVnd(metrics.confirmedRevenue ?? metrics.revenue) : '—'}</dd>
            </div>
          </dl>
        </div>
      </section>

      {error && <ErrorState message={error} onRetry={() => void load(business?.id)} />}
      {!loading && state && !business && (
        <EmptyState
          icon={Building2}
          title="Chưa có cơ sở được cấp quyền"
          description="Liên hệ quản trị viên nếu hồ sơ của bạn đã được phê duyệt."
        />
      )}
      {(business || (loading && !state)) && (
        <>
          <div className="hgp-dash__grid">
            <section aria-labelledby="hgp-dash-bookings" className="hgbo-stack hgbo-stack--sm">
              <div className="hgbo-section-head">
                <h2 className="hgbo-section-title" id="hgp-dash-bookings">Đơn đặt</h2>
                <Link className="hgbo-link hgbo-small hgp-morelink" to="/partner/bookings">Xem tất cả <ArrowRight aria-hidden="true" /></Link>
              </div>
              <div className="hgbo-kpis hgp-dash__kpis">
                <KpiTile label="Tổng booking" value={metrics?.totalBookings} loading={loading} icon={CalendarCheck} tone="info" href="/partner/bookings" />
                <KpiTile
                  label="Chờ xác nhận"
                  value={metrics?.pendingBookings}
                  loading={loading}
                  icon={Clock3}
                  tone={metrics?.pendingBookings ? 'warning' : 'neutral'}
                  share={pct(metrics?.pendingBookings, total)}
                  href="/partner/bookings?status=PENDING"
                />
                <KpiTile label="Đã xác nhận" value={metrics?.confirmedBookings} loading={loading} icon={CircleCheck} tone="info" share={pct(metrics?.confirmedBookings, total)} href="/partner/bookings?status=CONFIRMED" />
                <KpiTile label="Hoàn thành" value={metrics?.completedBookings} loading={loading} icon={CheckCircle2} tone="success" share={completedRate} href="/partner/bookings?status=COMPLETED" />
              </div>
              {distribution.length > 0 && (
                <div className="hgbo-card hgp-dist" role="group" aria-label="Phân bổ đơn đặt theo trạng thái">
                  <div className="hgp-dist__bar" aria-hidden="true">
                    {distribution.filter((d) => d.value > 0).map((d) => (
                      <span key={d.key} className={`hgp-dist__seg hgp-dist__seg--${d.key}`} style={{ flexGrow: d.value }} title={`${d.label}: ${fmtNumber(d.value)}`} />
                    ))}
                  </div>
                  <ul className="hgp-dist__legend">
                    {distribution.map((d) => (
                      <li key={d.key}>
                        <i className={`hgp-dist__dot hgp-dist__seg--${d.key}`} aria-hidden="true" />
                        <span>{d.label}</span>
                        <b>{fmtNumber(d.value)}</b>
                        <small>{fmtPct(pct(d.value, total))}</small>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </section>

            <section aria-labelledby="hgp-dash-queue" className="hgbo-card hgp-queue">
              <div className="hgp-queue__head">
                <div>
                  <h2 className="hgbo-section-title" id="hgp-dash-queue">Đơn chờ xác nhận</h2>
                  <p className="hgbo-small hgbo-muted">5 đơn mới nhất cần bạn phản hồi.</p>
                </div>
                {metrics?.pendingBookings ? <span className="hgp-queue__count">{fmtNumber(metrics.pendingBookings)}</span> : null}
              </div>
              {pending === null ? (
                <div className="hgbo-stack hgbo-stack--sm">{[0, 1, 2].map((i) => <Skeleton key={i} height={56} />)}</div>
              ) : pendingError ? (
                <p className="hgbo-small" role="alert" style={{ color: 'var(--hg-danger)', margin: 0 }}>{pendingError}</p>
              ) : pending.length === 0 ? (
                <div className="hgp-queue__empty">
                  <Inbox aria-hidden="true" />
                  <p><b>Không có đơn nào đang chờ</b><br />Đơn mới cần xác nhận sẽ hiện ở đây.</p>
                </div>
              ) : (
                <ul className="hgp-queue__list">
                  {pending.map((b) => (
                    <li key={b.id} className="hgp-queue__item">
                      <div className="hgp-queue__info">
                        <span className="hgp-queue__code">{b.bookingCode}</span>
                        <span className="hgp-queue__service">{b.serviceName}</span>
                        <span className="hgp-queue__meta">{b.customerName || 'Khách'} · {b.returnDate ? `${fmtDate(b.bookingDate)} → ${fmtDate(b.returnDate)}` : fmtDate(b.bookingDate)} · <b>{fmtVnd(b.totalAmount)}</b></span>
                      </div>
                      <div className="hg-ui-actions hgp-queue__actions">
                        <BoLinkButton size="sm" variant="ghost" icon={Eye} to={`/partner/bookings/${b.id}`} aria-label={`Xem đơn ${b.bookingCode}`} />
                        <BoButton size="sm" variant="primary" icon={CheckCircle2} loading={busyId === b.id} disabled={!!busyId && busyId !== b.id} onClick={() => void confirmBooking(b)}>
                          Xác nhận
                        </BoButton>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              <BoLinkButton variant="secondary" size="sm" to="/partner/bookings?status=PENDING" className="hgp-queue__all">Mở hàng chờ đầy đủ</BoLinkButton>
            </section>
          </div>

          <section aria-labelledby="hgp-dash-revenue" className="hgbo-stack hgbo-stack--sm">
            <h2 className="hgbo-section-title" id="hgp-dash-revenue">Doanh thu cơ sở</h2>
            <div className="hgbo-kpis hgbo-kpis--3">
              <KpiTile
                label="Doanh thu đã xác nhận"
                value={metrics?.confirmedRevenue ?? metrics?.revenue}
                loading={loading}
                icon={Wallet}
                tone="success"
                format={(v) => fmtVnd(v)}
                href="/partner/bookings"
              />
              <KpiTile
                label="Doanh thu hoàn thành"
                value={metrics?.revenue}
                loading={loading}
                icon={CheckCircle2}
                tone="info"
                format={(v) => fmtVnd(v)}
                href="/partner/bookings?status=COMPLETED"
              />
              <KpiTile
                label="Giá trị trung bình / đơn hoàn thành"
                value={avgValue}
                loading={loading}
                icon={ReceiptText}
                format={(v) => fmtVnd(Math.round(v))}
                hint="Doanh thu hoàn thành ÷ số đơn hoàn thành"
              />
            </div>
          </section>
          {ctx?.enabled && (business?.type === 'HOTEL' || hotels.length > 0) && (
            <section aria-labelledby="hgp-dash-hotels" className="hgbo-stack hgbo-stack--sm">
              <h2 className="hgbo-section-title" id="hgp-dash-hotels">Khách sạn của bạn</h2>
              <DataTable
                caption="Khách sạn của bạn"
                columns={hotelColumns}
                rows={hotels}
                rowKey={(h) => h.id}
                loading={ctx.loading}
                error={ctx.error || null}
                onRetry={ctx.reload}
                rowActions={(h) => [
                  { label: 'Giá & tồn', to: `/partner/hotels/${h.id}/calendar` },
                  ['DRAFT', 'REJECTED'].includes(h.status)
                    ? { label: 'Tiếp tục thiết lập', to: `/partner/hotels/${h.id}/setup`, tone: 'primary' as const }
                    : { label: 'Quản lý', to: `/partner/hotels/${h.id}/overview` },
                ]}
                empty={{ icon: Building2, title: 'Chưa có khách sạn', description: 'Thêm khách sạn để bắt đầu thiết lập phòng, giá và tồn phòng.' }}
              />
            </section>
          )}
          <section aria-labelledby="hgp-dash-services" className="hgbo-stack hgbo-stack--sm">
            <h2 className="hgbo-section-title" id="hgp-dash-services">Dịch vụ khác</h2>
            <div className="hgbo-kpis">
              <KpiTile label="Địa điểm" value={metrics?.places} loading={loading} icon={MapPinned} href="/partner/places" />
              <KpiTile label="Tour" value={metrics?.tours} loading={loading} icon={Route} href="/partner/tours" />
              <KpiTile label="Vé" value={metrics?.tickets} loading={loading} icon={Ticket} href="/partner/tickets" />
              <KpiTile label="Bài viết" value={metrics?.blogs} loading={loading} icon={Newspaper} href="/partner/blogs" />
            </div>
          </section>
        </>
      )}
    </div>
  );
};
