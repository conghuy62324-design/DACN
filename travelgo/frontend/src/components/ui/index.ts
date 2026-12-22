/**
 * Bộ UI dùng chung cho cả 3 khu vực: Khách hàng, Đối tác, Quản trị.
 * CSS nằm ở src/styles/hg-ui.css (nạp toàn cục từ index.css), token ở src/styles/hg-tokens.css (--hg-btn-*, --hg-pill-*, --hg-page-title).
 *
 * Quy ước nút:
 *  - variant: primary (1 hành động chính, cam) · secondary (phụ: Xuất, Làm mới, Quay lại, Hủy) · ghost (trong dòng)
 *             · danger (Xóa, Từ chối, Tạm ngưng) · ghost-danger (xóa trong dòng)
 *  - size: sm 32px (bảng/toolbar) · md 40px (mặc định) · lg 48px (form chính)
 *  - icon: truyền component lucide-react; nút chỉ có icon bắt buộc có aria-label
 *  - loading: hiện spinner, khoá nút
 *  - Thứ tự trong header trang và chân drawer/dialog: [phụ…] [nguy hiểm] [chính] — nút chính luôn ở cuối, bên phải.
 *
 * Trang khách hàng còn dùng lớp cũ .hg-acc-btn / .hg-cat-btn: hg-ui.css đã cho chúng cùng kích thước và màu,
 * nên code mới nên dùng Button / LinkButton dưới đây.
 */
export {
  BoButton as Button,
  BoLinkButton as LinkButton,
  boButtonClass as buttonClass,
} from '../backoffice/BoButton';
export type {
  BoButtonProps as ButtonProps,
  BoButtonVariant as ButtonVariant,
  BoButtonSize as ButtonSize,
} from '../backoffice/BoButton';
export { StatusPill } from '../backoffice/StatusPill';
export type { StatusPillProps } from '../backoffice/StatusPill';
