import { apiRequest } from './api'
import { formatDate, memberCode } from './members'

export type ContractStatus = string
export type Contract = {
  id: number
  code: string
  time: string
  createdAt: string
  member: string
  memberId: string
  memberNumericId: number
  phone: string
  packageName: string
  durationLabel: string
  value: number
  listPrice: number
  discount: number
  paymentId?: number
  paymentMethod?: string
  paymentStatus: string
  paymentAmount: number
  status: ContractStatus
  term: string
  transaction: string
  daysLeft?: number
}

type ApiRegistration = {
  DangKyID: number
  HoiVienID: number
  HoTen: string
  SoDienThoai?: string
  TenGoi: string
  SoThang: number
  ThangTang: number
  NgayDangKy: string
  NgayBatDau: string
  NgayKetThuc: string
  GiaThanhToan: number
  TrangThaiDangKy: string
  TrangThaiThanhToan: string
  PhuongThucThanhToan?: string
  ThanhToanID?: number
  SoTien?: number
  SoNgayConLai: number
}
async function request<T>(path: string, options?: RequestInit): Promise<T> {
  return apiRequest<T>(path, options)
}

export const getRegistrations = async (): Promise<Contract[]> =>
  (await request<ApiRegistration[]>('dangkygoitap/admin')).map((r) => ({
    id: r.DangKyID,
    code: `#QA-CTR-${r.DangKyID}`,
    time: formatDate(r.NgayDangKy, true),
    createdAt: r.NgayDangKy,
    member: r.HoTen,
    memberId: memberCode(r.HoiVienID),
    memberNumericId: Number(r.HoiVienID),
    phone: r.SoDienThoai || '',
    packageName: r.TenGoi,
    durationLabel: `${r.SoThang}${r.ThangTang ? `+${r.ThangTang}` : ''} tháng · còn ${r.SoNgayConLai} ngày`,
    value: Number(r.GiaThanhToan),
    listPrice: Number(r.GiaThanhToan),
    discount: 0,
    paymentId: r.ThanhToanID,
    paymentMethod: r.PhuongThucThanhToan,
    paymentStatus: r.TrangThaiThanhToan,
    paymentAmount: Number(r.SoTien ?? r.GiaThanhToan),
    status: r.TrangThaiDangKy as ContractStatus,
    term: `${formatDate(r.NgayBatDau)} → ${formatDate(r.NgayKetThuc)}`,
    transaction: r.ThanhToanID ? `PAY-${r.ThanhToanID}` : 'Chưa thanh toán',
    daysLeft: Number(r.SoNgayConLai),
  }))
export const renewRegistration = (id: number) =>
  request<{ message: string }>(`dangkygoitap/${id}/renew`, {
    method: 'POST',
  })
export const confirmPayment = (id: number) =>
  request<{ message: string }>(`thanhtoan/${id}/confirm`, {
    method: 'POST',
  })
export const cancelPayment = (paymentId: number) =>
  request<{ message: string }>(`thanhtoan/${paymentId}/cancel`, {
    method: 'POST',
  })
