import { adminFetch } from './auth'

export type FaceMode = 'OFF' | 'FACE_VERIFY' | 'FACE_AUTO'

export type FaceSettings = {
  ConfigID: number
  FaceMode: FaceMode
  QrEnabled: boolean
  SimilarityThreshold: number
  DistanceThreshold: number
  AutoCapture: boolean
  RequiredStableHits: number
  CooldownSeconds: number
  UpdatedAt: string | null
}

export type FaceRecognitionLog = {
  LogID: number
  HoiVienID: number | null
  HoTen: string | null
  KetQua: 'SUCCESS' | 'REJECTED'
  DoTuongDong: number
  KhoangCach: number
  LyDo: string
  CheDo: string
  ThoiGian: string
}

export type FaceOverview = {
  settings: FaceSettings
  stats: {
    totalActiveMembers: number
    membersWithAvatar: number
    enrolledCount: number
  }
  recentLogs: FaceRecognitionLog[]
}

export type FaceMember = {
  HoiVienID: number
  HoTen: string
  SoDienThoai: string | null
  AnhDaiDien: string | null
  TrangThai: string
  AnhNguon: string | null
  FaceUpdatedAt: string | null
  HasFace: boolean
}

export type FaceRecognizeResult = {
  matched: boolean
  eligible: boolean
  checkedIn: boolean
  requiresConfirmation: boolean
  similarity: number
  distance: number
  reason: string
  member: {
    HoiVienID: number
    HoTen: string
    SoDienThoai: string | null
    AnhDaiDien: string | null
    TenGoi: string
    NgayBatDau: string | null
    NgayKetThuc: string | null
    SoNgayConLai: number
    TrangThaiDangKy: string
    TrangThaiThanhToan: string
    TrangThaiCheckIn: string
  } | null
  checkin: {
    CheckInID: number
    HoiVienID: number
    ThoiGianCheckIn: string
    TrangThai: string
    PhuongThuc?: string
  } | null
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const base = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/$/, '')
  const response = await adminFetch(`${base}/checkin/admin/face/${path}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...options?.headers },
  })
  const body = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(body.message || 'Yêu cầu nhận diện khuôn mặt thất bại.')
  return body
}

export const getFaceOverview = () => request<FaceOverview>('settings')

export const updateFaceSettings = (payload: Partial<FaceSettings>) =>
  request<{ message: string; settings: FaceSettings }>('settings', {
    method: 'PUT',
    body: JSON.stringify(payload),
  })

export const getFaceMembers = () => request<FaceMember[]>('members')

export const enrollMemberFace = (HoiVienID: number, descriptor: number[] | null) =>
  request<{ message: string; data: { HoiVienID: number; HoTen: string; AnhNguon: string | null } }>('enroll', {
    method: 'POST',
    body: JSON.stringify({ HoiVienID, descriptor }),
  })

export async function fetchMemberAvatarBlobUrl(HoiVienID: number): Promise<string | null> {
  const base = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/$/, '')
  const response = await adminFetch(`${base}/checkin/admin/face/avatar/${HoiVienID}`)
  if (!response.ok) return null
  const blob = await response.blob()
  if (!blob || blob.size === 0) return null
  return URL.createObjectURL(blob)
}

export const removeMemberFace = (HoiVienID: number) =>
  request<{ message: string; deleted: boolean }>(`enroll/${HoiVienID}`, {
    method: 'DELETE',
  })

export const recognizeFace = (descriptor: number[], confirm?: boolean) =>
  request<FaceRecognizeResult>('recognize', {
    method: 'POST',
    body: JSON.stringify({ descriptor, confirm }),
  })

export const confirmFaceCheckIn = (HoiVienID: number, similarity: number, distance: number) =>
  request<{ message: string; data: FaceRecognizeResult['checkin']; member: FaceRecognizeResult['member'] }>('confirm', {
    method: 'POST',
    body: JSON.stringify({ HoiVienID, similarity, distance }),
  })
