import { useEffect, useState } from 'react'
import { apiRequest } from './api'

export type Member = {
  HoiVienID: number
  TaiKhoanID: number | null
  HoTen: string
  AnhDaiDien?: string | null
  SoDienThoai: string | null
  Email: string | null
  NgaySinh: string | null
  GioiTinh: string | null
  DiaChi: string | null
  NgayDangKy: string | null
  TrangThai: string
  ChieuCao?: number | null
  CanNang?: number | null
  MucTieuTheHinh?: string | null
}
export type Registration = {
  DangKyID: number
  HoiVienID: number
  GoiTapID: number
  NgayDangKy: string
  NgayBatDau: string
  NgayKetThuc: string
  GiaThanhToan: number
  TrangThai: string
}
type Checkin = {
  CheckInID: number
  HoiVienID: number
  ThoiGianCheckIn: string
  ThoiGianCheckOut: string | null
  TrangThai: string
}
type Order = {
  DonHangID: number
  HoiVienID: number
  NgayDat: string
  TongTien: number
  TrangThai: string
}
type Booking = {
  ThuePTID: number
  HoiVienID: number
  PTID: number
  NgayDat: string
  TrangThai: string
}
export const statusLabel = (value: string) =>
  ({
    ACTIVE: 'Hoạt động',
    INACTIVE: 'Ngừng hoạt động',
    BLOCKED: 'Đã khóa',
    PENDING: 'Chờ xử lý',
    CONFIRMED: 'Đã xác nhận',
    PROCESSING: 'Đang xử lý',
    CANCELLED: 'Đã hủy',
    EXPIRED: 'Hết hạn',
    SUCCESS: 'Thành công',
    FAILED: 'Thất bại',
    COMPLETED: 'Hoàn thành',
    CHECKED_IN: 'Đang tập',
    CHECKED_OUT: 'Đã ra về',
  })[value] ||
  value ||
  'Chưa cập nhật'
export const paymentMethodLabel = (value?: string | null) =>
  (value && ({ TIEN_MAT: 'Tiền mặt', CHUYEN_KHOAN: 'Chuyển khoản', THE: 'Thẻ' } as Record<string, string>)[value]) ||
  value ||
  'Chưa cập nhật'
export function formatDate(value: string | null | undefined, time = false) {
  if (!value) return '—'
  const normalized = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(value) ? value.replace(' ', 'T') : value
  const date = new Date(normalized)
  if (Number.isNaN(date.getTime())) return '—'
  const d = date.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' })
  if (!time) return d
  const t = date.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', hour12: false })
  return `${t} ${d}`
}
export const money = (value: number) =>
  new Intl.NumberFormat('vi-VN').format(Number(value) || 0) + ' đ'
export const memberCode = (id: number) => `HV${String(id).padStart(5, '0')}`
export async function getApi<T>(path: string, signal: AbortSignal): Promise<T> {
  return apiRequest<T>(path, { signal })
}
export function useMemberData<T>(loader: (signal: AbortSignal) => Promise<T>) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [version, setVersion] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    // Reset the request state when its member ID or refresh version changes.
    // oxlint-disable-next-line react/set-state-in-effect
    setLoading(true)
    setError('')
    setData(null)
    loader(controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) setData(value)
      })
      .catch((error) => {
        if (!controller.signal.aborted)
          setError(
            error instanceof Error
              ? error.message
              : 'Không thể kết nối máy chủ.'
          )
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [loader, version])
  return {
    data,
    error,
    loading,
    reload: () => setVersion((value) => value + 1),
  }
}
export const loadMembers = (signal: AbortSignal) =>
  getApi<Member[]>('hoivien', signal)
export async function loadRelated(id: number, signal: AbortSignal) {
  const related = await getApi<{
    registrations: Registration[]
    checkins: Checkin[]
    orders: Order[]
    bookings: Booking[]
    packages: { GoiTapID: number; TenGoi: string }[]
  }>(`hoivien/${id}/related`, signal)
  return {
    registrations: Array.isArray(related?.registrations) ? related.registrations : [],
    checkins: Array.isArray(related?.checkins) ? related.checkins : [],
    orders: Array.isArray(related?.orders) ? related.orders : [],
    bookings: Array.isArray(related?.bookings) ? related.bookings : [],
    packages: Array.isArray(related?.packages) ? related.packages : [],
    warnings: [] as string[],
  }
}
export function exportCsv(filename: string, rows: (string | number)[][]) {
  const csv = rows
    .map((row) =>
      row
        .map((value) => {
          const text = String(value)
          return `"${(/^[=+@\-\t\r]/.test(text) ? "'" + text : text).replace(/"/g, '""')}"`
        })
        .join(',')
    )
    .join('\r\n')
  const url = URL.createObjectURL(
    new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' })
  )
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
