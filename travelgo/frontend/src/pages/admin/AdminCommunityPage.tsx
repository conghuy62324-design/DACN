import React, { useCallback, useEffect, useState } from 'react';
import { ExternalLink, MessageSquare, RefreshCw, Search, Trash2 } from 'lucide-react';
import { CommunityPost, CommunityService } from '../../services/communityService';
import { api } from '../../services/api';
import {
  BoButton,
  ConfirmDialog,
  DataColumn,
  DataTable,
  DescList,
  DetailDrawer,
  DrawerSection,
  PageHeader,
  StatusPill,
  TextField,
  errorMessage,
  fmtDateTime,
  fmtNumber,
  useBackofficeBreadcrumbs,
  useToast,
} from '../../components/backoffice';

const TYPE_LABEL: Record<string, string> = {
  EXPERIENCE: 'Trải nghiệm',
  ALBUM: 'Album ảnh',
  REVIEW: 'Review',
  QA: 'Hỏi đáp',
};

export const AdminCommunityPage: React.FC = () => {
  const { toast } = useToast();
  const [items, setItems] = useState<CommunityPost[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<CommunityPost | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<CommunityPost | null>(null);

  useBackofficeBreadcrumbs([{ label: 'Kiểm duyệt' }, { label: 'Cộng đồng du lịch' }]);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await CommunityService.getPostsPage({ page, limit: 15, search: search.trim() || undefined });
      setItems(res.items);
      setTotal(res.meta.total);
    } catch (err) {
      setError(errorMessage(err, 'Không thể tải danh sách bài chia sẻ cộng đồng.'));
    } finally {
      setLoading(false);
    }
  }, [page, search]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleDelete = async () => {
    if (!deleteTarget) return;
    await api.delete(`/community/posts/${deleteTarget.id}`);
    toast({ tone: 'success', message: `Đã xóa bài viết "${deleteTarget.title}".` });
    if (selected?.id === deleteTarget.id) setSelected(null);
    setDeleteTarget(null);
    await load();
  };

  const columns: DataColumn<CommunityPost>[] = [
    {
      key: 'title',
      header: 'Tiêu đề bài chia sẻ',
      primary: true,
      render: (row) => (
        <>
          {row.title}
          <span className="hgbo-dt__cell-sub">
            {row.destinationName || 'Việt Nam'} · {TYPE_LABEL[row.postType] || row.postType}
          </span>
        </>
      ),
    },
    {
      key: 'author',
      header: 'Tác giả',
      render: (row) => (
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
          <img
            src={row.authorAvatar || '/images/avatars/av-01.jpg'}
            alt=""
            style={{ width: 26, height: 26, borderRadius: '50%', objectFit: 'cover' }}
          />
          {row.authorName}
        </span>
      ),
    },
    {
      key: 'type',
      header: 'Loại',
      render: (row) => <StatusPill status="APPROVED" tone="info" label={TYPE_LABEL[row.postType] || row.postType} size="sm" />,
    },
    {
      key: 'stats',
      header: 'Tương tác',
      align: 'right',
      render: (row) => (
        <span className="hgbo-num">
          {fmtNumber(row.likesCount)} thích · {fmtNumber(row.commentsCount)} bình luận
        </span>
      ),
    },
    {
      key: 'createdAt',
      header: 'Ngày đăng',
      hideBelow: 1024,
      render: (row) => <span className="hgbo-num">{fmtDateTime(row.createdAt)}</span>,
    },
  ];

  return (
    <div>
      <PageHeader
        title="Quản lý bài Cộng đồng du lịch"
        subtitle="Xem, kiểm duyệt và gỡ bỏ các bài chia sẻ, album ảnh hoặc bài thử nghiệm không phù hợp."
        actions={<BoButton icon={RefreshCw} loading={loading} onClick={() => void load()}>Làm mới</BoButton>}
      />

      <form
        className="hgbo-codebox"
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          setPage(1);
          void load();
        }}
      >
        <TextField
          label="Tìm kiếm bài cộng đồng"
          value={search}
          onChange={setSearch}
          placeholder="Nhập tiêu đề, điểm đến hoặc nội dung..."
        />
        <BoButton type="submit" variant="primary" icon={Search}>Tìm</BoButton>
      </form>

      <DataTable
        caption="Danh sách bài chia sẻ cộng đồng"
        columns={columns}
        rows={items}
        rowKey={(row) => row.id}
        loading={loading}
        error={error}
        onRetry={() => void load()}
        empty={{ icon: MessageSquare, title: 'Chưa có bài chia sẻ cộng đồng' }}
        onRowClick={(row) => setSelected(row)}
        selectedKey={selected?.id}
        pagination={{
          page,
          limit: 15,
          total,
          onChange: (nextPage) => setPage(nextPage),
        }}
      />

      <DetailDrawer
        open={!!selected}
        onClose={() => setSelected(null)}
        width="lg"
        title={selected?.title || 'Chi tiết bài chia sẻ'}
        footer={
          selected ? (
            <div style={{ display: 'flex', gap: 8, justifyContent: 'space-between', width: '100%' }}>
              <a
                href={`/community/${selected.id}`}
                target="_blank"
                rel="noopener noreferrer"
                className="hgbo-btn hgbo-btn--secondary"
                style={{ display: 'inline-flex', alignItems: 'center', gap: 6, textDecoration: 'none' }}
              >
                <ExternalLink size={15} /> Xem bài công khai
              </a>
              <BoButton variant="danger" icon={Trash2} onClick={() => setDeleteTarget(selected)}>
                Xóa bài viết
              </BoButton>
            </div>
          ) : undefined
        }
      >
        {selected && (
          <>
            <DrawerSection title="Thông tin chung">
              <DescList
                items={[
                  { label: 'Tác giả', value: selected.authorName },
                  { label: 'Loại bài', value: TYPE_LABEL[selected.postType] || selected.postType },
                  { label: 'Điểm đến', value: selected.destinationName || 'Việt Nam' },
                  { label: 'Tương tác', value: `${selected.likesCount} lượt thích · ${selected.commentsCount} bình luận` },
                  { label: 'Thời gian đăng', value: fmtDateTime(selected.createdAt) },
                ]}
              />
            </DrawerSection>
            <DrawerSection title="Nội dung bài chia sẻ">
              <p style={{ whiteSpace: 'pre-line', lineHeight: 1.6 }}>{selected.content}</p>
            </DrawerSection>
            {selected.images.length > 0 && (
              <DrawerSection title={`Ảnh đính kèm (${selected.images.length})`}>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(120px, 1fr))', gap: 8 }}>
                  {selected.images.map((img, i) => (
                    <img
                      key={i}
                      src={img}
                      alt=""
                      style={{ width: '100%', height: 90, objectFit: 'cover', borderRadius: 8, border: '1px solid #e2e8f0' }}
                    />
                  ))}
                </div>
              </DrawerSection>
            )}
          </>
        )}
      </DetailDrawer>

      <ConfirmDialog
        open={!!deleteTarget}
        tone="danger"
        title={`Xóa bài viết "${deleteTarget?.title || ''}"?`}
        description="Bài chia sẻ và toàn bộ bình luận liên quan sẽ bị xóa vĩnh viễn khỏi Cộng đồng du lịch."
        confirmLabel="Xóa vĩnh viễn"
        cancelLabel="Giữ lại"
        onConfirm={handleDelete}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  );
};
