import { apiRequest } from './api'
import type { Product } from './catalog'
import type { Member } from './members'

export type Order = {
  DonHangID: number
  HoiVienID: number
  NgayDat: string
  TongTien: number | string
  TrangThai: string
  DiaChiGiaoHang: string | null
  GhiChu: string | null
}
export type OrderItem = {
  ChiTietDonHangID: number
  DonHangID: number
  SanPhamID: number
  SoLuong: number
  DonGia: number | string
  ThanhTien: number | string
}
export type CheckoutInfo = {
  TenNguoiNhan: string
  SoDienThoai: string
  CachNhan: string
  PhiVanChuyen: number | string
  TrangThaiThanhToan: string
  PhuongThucThanhToan: string
  HoaDonID: number | null
}
export const orderStatuses = [
  'PENDING',
  'CONFIRMED',
  'PROCESSING',
  'COMPLETED',
  'CANCELLED',
] as const
export const orderLabel = (status: string) =>
  ({
    PENDING: 'Chờ xử lý',
    CONFIRMED: 'Đã xác nhận',
    PROCESSING: 'Đang xử lý',
    COMPLETED: 'Hoàn tất',
    CANCELLED: 'Đã hủy',
  })[status] || status
export const nextStatuses = (status: string) =>
  ({
    PENDING: ['CONFIRMED', 'CANCELLED'],
    CONFIRMED: ['PROCESSING', 'CANCELLED'],
    PROCESSING: ['COMPLETED'],
    COMPLETED: [],
    CANCELLED: [],
  })[status] || []
export async function loadOrders(signal: AbortSignal) {
  const data = await apiRequest<{
    orders: Order[]
    members: Member[]
    products: Product[]
  }>('donhang/admin/overview', { signal })
  if (
    !data ||
    !Array.isArray(data.orders) ||
    !Array.isArray(data.members) ||
    !Array.isArray(data.products)
  )
    throw new Error('Danh sách trả về không hợp lệ.')
  return data
}
export async function loadOrderDetail(id: number, signal: AbortSignal) {
  const detail = await apiRequest<{
    order: Order
    items: (OrderItem & { TenSanPham?: string; DonViTinh?: string; HinhAnh?: string | null })[]
    checkout: CheckoutInfo | null
  }>(`donhang/${id}/detail`, { signal })
  if (!detail?.order || !Array.isArray(detail.items))
    throw new Error('Chi tiết đơn hàng trả về không hợp lệ.')
  return {
    order: detail.order,
    items: detail.items,
    checkout: detail.checkout,
    checkoutState: (detail.checkout ? 'linked' : 'unlinked') as
      | 'linked'
      | 'unlinked'
      | 'unavailable',
  }
}
export function deliveryPayload(form: FormData, deliveryMethod?: string) {
  const address = String(form.get('address') || '').trim()
  const note = String(form.get('note') || '').trim()
  if (address.length > 255 || note.length > 500)
    throw new Error('Địa chỉ tối đa 255 ký tự, ghi chú tối đa 500 ký tự.')
  if (deliveryMethod !== 'PICKUP' && !address)
    throw new Error('Đơn giao hàng cần nhập địa chỉ giao hàng.')
  return { DiaChiGiaoHang: address || null, GhiChu: note || null }
}
export function validateTransition(
  order: Order,
  target: string,
  checkoutState: string,
  checkout: CheckoutInfo | null
) {
  if (!nextStatuses(order.TrangThai).includes(target))
    throw new Error(
      'Trạng thái đơn đã thay đổi hoặc thao tác không hợp lệ. Vui lòng làm mới.'
    )
  if (checkoutState === 'unavailable')
    throw new Error(
      'Chưa kiểm tra được thanh toán. Vui lòng thử lại trước khi cập nhật trạng thái.'
    )
  if (
    checkout &&
    target === 'CANCELLED' &&
    checkout.TrangThaiThanhToan === 'SUCCESS'
  )
    throw new Error(
      'Đơn đã thanh toán cần xử lý hoàn tiền riêng trước khi hủy.'
    )
  if (
    checkout &&
    target !== 'CANCELLED' &&
    checkout.TrangThaiThanhToan !== 'SUCCESS'
  )
    throw new Error(
      'Đơn checkout chưa thanh toán thành công. Cần xác nhận thu tiền qua luồng thanh toán trước khi xử lý.'
    )
}
