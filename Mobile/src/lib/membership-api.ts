import { authenticatedFetch, baseUrl } from '@/lib/account-api';
import type { PaymentMethod } from '@/lib/payment-api';

export type RegistrationResult = {
  DangKyID: number;
  HoiVienID: number;
  GoiTapID: number;
  GoiTapThoiHanID: number;
  TenGoi: string;
  SoThang: number;
  ThangTang: number;
  NgayBatDau: string;
  NgayKetThuc: string;
  GiaGoc: number;
  GiaBan: number;
  SoTienGiam: number;
  GiaThanhToan: number;
  MaKhuyenMai: string | null;
  TrangThai: 'PENDING';
  ActivationMode: ActivationMode;
  TinhTrangSuDung: 'CURRENT' | 'UPCOMING';
};

export type ActivationMode = 'QUEUE_AFTER_CURRENT' | 'REPLACE_NOW';

export type PendingRegistration = {
  DangKyID: number;
  GoiTapID: number;
  GoiTapThoiHanID: number;
  TenGoi: string;
  SoThang: number;
  ThangTang: number;
  GiaThanhToan: string | number;
};

export async function getPendingRegistration(accountId: number): Promise<PendingRegistration | null> {
  const response = await authenticatedFetch(`${baseUrl}/dangkygoitap/pending/account/${accountId}`);
  if (!response.ok) throw new Error(await readError(response));
  return response.json();
}

export type RegistrationDetail = {
  DangKyID: number;
  HoiVienID: number;
  GoiTapID: number;
  GoiTapThoiHanID: number;
  NgayDangKy: string;
  NgayBatDau: string;
  NgayKetThuc: string;
  GiaThanhToan: string | number;
  TrangThai: 'PENDING' | 'ACTIVE' | 'EXPIRED' | 'CANCELLED';
  TenGoi: string;
  SoThang: number;
  ThangTang: number;
  GiaGoc: string | number;
  GiaBan: string | number;
  SoTienGiam: string | number;
};

export type CurrentMembership = {
  DangKyID: number;
  HoiVienID: number;
  GoiTapID: number;
  GoiTapThoiHanID: number;
  TenGoi: string;
  SoThang: number;
  ThangTang: number;
  NgayDangKy: string;
  NgayBatDau: string;
  NgayKetThuc: string;
  GiaThanhToan: string | number;
  TrangThaiDangKy: 'ACTIVE';
  ThanhToanID: number;
  SoTien: string | number;
  PhuongThucThanhToan: 'TIEN_MAT' | 'CHUYEN_KHOAN' | 'THE';
  TrangThaiThanhToan: 'SUCCESS';
  TinhTrangSuDung: 'ACTIVE' | 'CURRENT' | 'UPCOMING';
};
export type OwnedMemberships = {
  current: CurrentMembership | null;
  upcoming: CurrentMembership[];
};

export class RegistrationApiError extends Error {
  readonly code?: string;
  readonly registrationId?: number;
  constructor(message: string, code?: string, registrationId?: number) {
    super(message);
    this.code = code;
    this.registrationId = registrationId;
  }
}

async function readError(response: Response): Promise<string> {
  try {
    const data = (await response.json()) as { message?: string };
    return data.message || `HTTP ${response.status}`;
  } catch {
    return `HTTP ${response.status}`;
  }
}

export async function registerPackage(input: {
  accountId: number;
  packageId: number;
  durationId: number;
  activationDate: string;
  activationMode?: ActivationMode;
  voucherCode?: string | null;
}): Promise<RegistrationResult> {
  const response = await authenticatedFetch(`${baseUrl}/dangkygoitap/register`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      TaiKhoanID: input.accountId,
      GoiTapID: input.packageId,
      GoiTapThoiHanID: input.durationId,
      NgayBatDau: input.activationDate,
      ActivationMode: input.activationMode || 'QUEUE_AFTER_CURRENT',
      MaKhuyenMai: input.voucherCode || undefined,
    }),
  });

  if (!response.ok) {
    const data = (await response.json().catch(() => null)) as {
      message?: string;
      code?: string;
      data?: { DangKyID?: number };
    } | null;
    throw new RegistrationApiError(
      data?.message || `HTTP ${response.status}`,
      data?.code,
      data?.data?.DangKyID
    );
  }

  const payload = (await response.json()) as {
    message: string;
    data: RegistrationResult;
  };

  if (!payload?.data?.DangKyID) {
    throw new Error('Backend không trả về DangKyID');
  }

  return payload.data;
}

export async function getRegistrationDetail(
  registrationId: number
): Promise<RegistrationDetail> {
  const response = await authenticatedFetch(
    `${baseUrl}/dangkygoitap/detail/${registrationId}`
  );

  if (!response.ok) {
    throw new Error(await readError(response));
  }

  return (await response.json()) as RegistrationDetail;
}

export async function getCurrentMembership(
  accountId: number
): Promise<CurrentMembership | null> {
  const response = await authenticatedFetch(
    `${baseUrl}/dangkygoitap/current/account/${accountId}`
  );

  if (!response.ok) throw new Error(await readError(response));
  return (await response.json()) as CurrentMembership | null;
}

export async function getOwnedMemberships(accountId: number): Promise<OwnedMemberships> {
  const response = await authenticatedFetch(`${baseUrl}/dangkygoitap/owned/account/${accountId}`);
  if (!response.ok) throw new Error(await readError(response));
  return (await response.json()) as OwnedMemberships;
}

export const paymentMethodNames: Record<PaymentMethod, string> = {
  vietqr: 'VietQR / Chuyển khoản 24/7',
  card: 'Thẻ tín dụng / Ghi nợ quốc tế',
  wallet: 'Ví điện tử',
  pos: 'Thanh toán trực tiếp tại quầy',
};
