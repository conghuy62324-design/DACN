import React, { useCallback, useEffect, useState } from 'react';
import {
  Building2,
  CalendarCheck,
  Compass,
  FileCheck2,
  FileSpreadsheet,
  Hotel,
  Mail,
  MapPinned,
  MessageSquareWarning,
  Newspaper,
  Printer,
  RefreshCw,
  Route,
  Store,
  UserRound,
  Users,
  UtensilsCrossed,
  Wallet,
} from 'lucide-react';
import { AdminDashboardData, PlatformService } from '../../services/platformService';
import { AdminBackofficeService } from '../../services/adminBackofficeService';
import { api } from '../../services/api';
import { exportBookingsToExcelCsv, printRevenueReportPdf } from '../../utils/reportExport';
import {
  AuditList,
  BoButton,
  EmptyState,
  ErrorState,
  KpiTile,
  PageHeader,
  Skeleton,
  StatusTone,
  entityLabel,
  errorCode,
  errorMessage,
  fmtNumber,
  fmtPercent,
  fmtTime,
  fmtVnd,
  statusMeta,
} from '../../components/backoffice';

type ReviewCount = { value: number | null; hint?: string };

const BOOKING_SEGMENTS: { key: keyof AdminDashboardData; status: string }[] = [
  { key: 'pendingBookings', status: 'PENDING' },
  { key: 'confirmedBookings', status: 'CONFIRMED' },
  { key: 'completedBookings', status: 'COMPLETED' },
  { key: 'cancelledBookings', status: 'CANCELLED' },
  { key: 'rejectedBookings', status: 'REJECTED' },
];

const toneBg = (tone: StatusTone) => `hgbo-tone-bg--${tone === 'archived' ? 'neutral' : tone}`;

const num = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) ? value : null);

const BookingBreakdown: React.FC<{ data: AdminDashboardData }> = ({ data }) => {
  const total = num(data.totalBookings);
  if (total === null) return <EmptyState title="Chưa có dữ liệu booking" plain />;
  if (total === 0) return <EmptyState icon={CalendarCheck} title="Chưa có booking" plain />;
  const rows = BOOKING_SEGMENTS.map((segment) => {
    const meta = statusMeta(segment.status, 'booking');
    const value = num(data[segment.key]);
    return { ...segment, label: meta.label, tone: meta.tone, value, pct: value === null ? null : (value / total) * 100 };
  });
  const aria = rows.map((row) => `${row.label}: ${row.value === null ? 'chưa có dữ liệu' : fmtNumber(row.value)}`).join(', ');
  return (
    <>
      <div className="hgbo-stackbar" role="img" aria-label={`Booking theo trạng thái — ${aria}. Tổng ${fmtNumber(total)}.`}>
        {rows.map((row) => (row.pct ? (
          <span key={row.status} className={toneBg(row.tone)} style={{ width: `${row.pct}%` }} />
        ) : null))}
      </div>
      <table className="hgbo-legend">
        <caption className="hgbo-sr">Số booking theo trạng thái</caption>
        <tbody>
          {rows.map((row) => (
            <tr key={row.status}>
              <td>
                <span className={`hgbo-legend__sw ${toneBg(row.tone)}`} aria-hidden="true" />
                {row.label}
              </td>
              <td>{row.value === null ? '—' : fmtNumber(row.value)}</td>
              <td>{row.pct === null ? '—' : fmtPercent(Math.round(row.pct * 10) / 10)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td>Tổng</td>
            <td>{fmtNumber(total)}</td>
            <td />
          </tr>
        </tfoot>
      </table>
    </>
  );
};

export const AdminDashboardPage: React.FC = () => {
  const [data, setData] = useState<AdminDashboardData | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadedAt, setLoadedAt] = useState<Date | null>(null);
  const [reviews, setReviews] = useState<ReviewCount>({ value: null });
  const [reviewsLoading, setReviewsLoading] = useState(true);
  const [emails, setEmails] = useState<any[]>([]);
  const [smtpEnabled, setSmtpEnabled] = useState(false);
  const [exporting, setExporting] = useState(false);

  const loadEmails = useCallback(async () => {
    try {
      const r: any = await api.get('/payments/emails?limit=12');
      setEmails(r?.data?.items || []);
      setSmtpEnabled(Boolean(r?.data?.smtpEnabled));
    } catch {}
  }, []);

  const exportReport = async (kind: 'excel' | 'pdf') => {
    setExporting(true);
    try {
      const res: any = await AdminBackofficeService.bookings(1, 100);
      const rows = res?.items || [];
      if (kind === 'excel') {
        exportBookingsToExcelCsv(rows, 'hugo-admin-doanh-thu');
      } else {
        printRevenueReportPdf({
          title: 'Báo cáo Doanh thu Tổng quan Hệ thống',
          subtitle: 'Dữ liệu trực tiếp từ PostgreSQL · HuGo Travel',
          bookings: rows,
          summary: data ? { totalRevenue: data.totalRevenue, confirmedRevenue: data.confirmedRevenue, pendingRevenue: data.pendingRevenue } : undefined,
        });
      }
    } finally {
      setExporting(false);
    }
  };

  const loadReviews = useCallback(async () => {
    setReviewsLoading(true);
    try {
      const items = await AdminBackofficeService.reviewQueue();
      setReviews({ value: items.length });
    } catch (requestError) {
      setReviews({ value: null, hint: errorCode(requestError) === 'REVIEW_INSIGHTS_UNAVAILABLE' ? 'Chưa bật trên máy chủ' : 'Chưa có dữ liệu' });
    } finally {
      setReviewsLoading(false);
    }
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setData(await PlatformService.getAdminDashboard());
      setLoadedAt(new Date());
    } catch (requestError) {
      setError(errorMessage(requestError, 'Không thể tải dữ liệu quản trị.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    loadReviews();
    loadEmails();
  }, [load, loadReviews, loadEmails]);

  const refresh = () => {
    load();
    loadReviews();
    loadEmails();
  };

  const value = (key: keyof AdminDashboardData) => (data ? num(data[key]) : null);
  const warn = (v: number | null) => (v && v > 0 ? 'warning' : 'neutral');

  return (
    <div className="hgbo-stack">
      <PageHeader
        title="Bảng điều khiển"
        meta={loadedAt ? `Nguồn: cơ sở dữ liệu · cập nhật ${fmtTime(loadedAt)}` : 'Nguồn: cơ sở dữ liệu'}
        actions={(
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <BoButton variant="secondary" icon={FileSpreadsheet} loading={exporting} onClick={() => void exportReport('excel')}>Xuất Excel</BoButton>
            <BoButton variant="secondary" icon={Printer} loading={exporting} onClick={() => void exportReport('pdf')}>Xuất PDF</BoButton>
            <BoButton icon={RefreshCw} loading={loading} onClick={refresh}>Làm mới</BoButton>
          </div>
        )}
      />
      {error && !loading ? (
        <ErrorState message={error} onRetry={refresh} />
      ) : (
        <>
          <section aria-labelledby="dash-todo">
            <h2 className="hgbo-section-title" id="dash-todo">Việc cần xử lý</h2>
            <div className="hgbo-kpis hgbo-kpis--6">
              <KpiTile label="Hồ sơ đối tác chờ duyệt" icon={FileCheck2} loading={loading} value={value('pendingPartners')} tone={warn(value('pendingPartners'))} href="/admin/partner-applications?status=PENDING" />
              <KpiTile label="Địa điểm chờ duyệt" icon={MapPinned} loading={loading} value={value('pendingPlaces')} tone={warn(value('pendingPlaces'))} href="/admin/places" />
              <KpiTile label="Tour chờ duyệt" icon={Route} loading={loading} value={value('pendingTours')} tone={warn(value('pendingTours'))} href="/admin/tours" />
              <KpiTile label="Bài viết chờ duyệt" icon={Newspaper} loading={loading} value={value('pendingBlogs')} tone={warn(value('pendingBlogs'))} href="/admin/blogs" />
              <KpiTile label="Booking chờ xác nhận" icon={CalendarCheck} loading={loading} value={value('pendingBookings')} tone={warn(value('pendingBookings'))} href="/admin/bookings" />
              <KpiTile
                label="Đánh giá cần xem"
                icon={MessageSquareWarning}
                loading={reviewsLoading}
                value={reviews.value}
                hint={reviews.hint}
                tone={warn(reviews.value)}
                href="/admin/reviews"
                format={(n) => (n >= 100 ? '100+' : fmtNumber(n))}
              />
            </div>
          </section>
          <section aria-labelledby="dash-revenue">
            <h2 className="hgbo-section-title" id="dash-revenue">Tổng quan doanh thu</h2>
            <div className="hgbo-kpis">
              <KpiTile
                label="Tổng doanh thu (không tính hủy)"
                icon={Wallet}
                loading={loading}
                value={value('totalRevenue')}
                format={(n) => fmtVnd(n)}
                tone="neutral"
                href="/admin/bookings"
              />
              <KpiTile
                label="Doanh thu đã xác nhận & hoàn thành"
                icon={CalendarCheck}
                loading={loading}
                value={value('confirmedRevenue')}
                format={(n) => fmtVnd(n)}
                tone="success"
                href="/admin/bookings?status=CONFIRMED"
              />
              <KpiTile
                label="Doanh thu chờ xác nhận"
                icon={FileCheck2}
                loading={loading}
                value={value('pendingRevenue')}
                format={(n) => fmtVnd(n)}
                tone="warning"
                href="/admin/bookings?status=PENDING"
              />
              <KpiTile
                label="Doanh thu Khách sạn / Tour / Vé"
                icon={Hotel}
                loading={loading}
                value={data?.revenueByService?.hotel ?? 0}
                format={() => `${fmtVnd(data?.revenueByService?.hotel || 0)}`}
                hint={`Tour: ${fmtVnd(data?.revenueByService?.tour || 0)} · Vé: ${fmtVnd(data?.revenueByService?.ticket || 0)}`}
                href="/admin/bookings"
              />
            </div>
          </section>
          <section aria-labelledby="dash-scale">
            <h2 className="hgbo-section-title" id="dash-scale">Quy mô nền tảng</h2>
            <div className="hgbo-kpis">
              <KpiTile label="Người dùng" icon={Users} loading={loading} value={value('totalUsers')} href="/admin/users" />
              <KpiTile label="Khách sạn" icon={Hotel} loading={loading} value={value('totalHotels')} href="/admin/hotels" />
              <KpiTile label="Nhà hàng" icon={UtensilsCrossed} loading={loading} value={value('totalRestaurants')} href="/admin/places" />
              <KpiTile label="Tổng địa điểm" icon={Compass} loading={loading} value={value('totalPlaces')} href="/admin/places" />
              <KpiTile label="Tour du lịch" icon={Route} loading={loading} value={value('totalTours')} href="/admin/tours" />
              <KpiTile label="Cẩm nang / Blog" icon={Newspaper} loading={loading} value={value('totalBlogs')} href="/admin/blogs" />
              <KpiTile label="Bài cộng đồng" icon={UserRound} loading={loading} value={value('totalCommunityPosts')} href="/admin/community" />
              <KpiTile label="Doanh nghiệp" icon={Store} loading={loading} value={value('totalBusinesses')} href="/admin/businesses" />
            </div>
          </section>
          <div className="hgbo-dash-split">
            <section className="hgbo-card" aria-labelledby="dash-bookings">
              <h2 className="hgbo-section-title" id="dash-bookings">Booking theo trạng thái</h2>
              {loading || !data ? (
                <div className="hgbo-stack hgbo-stack--sm">
                  <Skeleton height={12} />
                  <Skeleton height={120} />
                </div>
              ) : (
                <BookingBreakdown data={data} />
              )}
            </section>
            <section className="hgbo-card" aria-labelledby="dash-activity">
              <h2 className="hgbo-section-title" id="dash-activity">Hoạt động quản trị gần đây</h2>
              {loading || !data ? (
                <div className="hgbo-stack hgbo-stack--sm">
                  <Skeleton height={16} width="70%" />
                  <Skeleton height={16} width="55%" />
                  <Skeleton height={16} width="65%" />
                </div>
              ) : (
                <AuditList
                  emptyText="Chưa có hoạt động quản trị."
                  items={(data.recentActivity || []).slice(0, 8).map((activity) => ({
                    action: activity.action,
                    at: activity.createdAt,
                    reason: entityLabel(activity.entityType) ? `Đối tượng: ${entityLabel(activity.entityType)}` : undefined,
                  }))}
                />
              )}
            </section>
          </div>
          <section className="hgbo-card" aria-labelledby="dash-emails">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <h2 className="hgbo-section-title" id="dash-emails" style={{ margin: 0, display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <Mail size={16} aria-hidden="true" /> Nhật ký Email SMTP ({emails.length})
              </h2>
              <span className="hgbo-small hgbo-muted">
                Chế độ: {smtpEnabled ? 'SMTP thật đang bật' : 'Outbox nội bộ (sẵn sàng cắm SMTP_HOST)'}
              </span>
            </div>
            {!emails.length ? (
              <p className="hgbo-small hgbo-muted">Chưa có email nào được gửi. Khi khách đặt đơn hoặc thanh toán VNPay/MoMo, biên lai email sẽ xuất hiện tại đây.</p>
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table className="hgbo-dt__table" style={{ width: '100%', fontSize: 13 }}>
                  <thead>
                    <tr>
                      <th scope="col">Người nhận</th>
                      <th scope="col">Tiêu đề</th>
                      <th scope="col">Loại</th>
                      <th scope="col">Trạng thái</th>
                      <th scope="col">Thời gian</th>
                    </tr>
                  </thead>
                  <tbody>
                    {emails.slice(0, 8).map((em) => (
                      <tr key={em.id}>
                        <td>{em.toEmail}</td>
                        <td>{em.subject}</td>
                        <td>{em.template}</td>
                        <td><strong>{em.status}</strong></td>
                        <td>{new Date(em.createdAt).toLocaleString('vi-VN')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
};
