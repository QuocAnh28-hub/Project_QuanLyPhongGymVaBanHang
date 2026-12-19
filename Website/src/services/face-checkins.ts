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

import { apiRequest, fetchApiBlob } from './api'

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  return apiRequest<T>(`checkin/admin/face/${path}`, {
    cache: 'no-store',
    ...options,
    fallbackError: 'Yêu cầu nhận diện khuôn mặt thất bại.',
  })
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
  const blob = await fetchApiBlob(`checkin/admin/face/avatar/${HoiVienID}`)
  return blob ? URL.createObjectURL(blob) : null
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
