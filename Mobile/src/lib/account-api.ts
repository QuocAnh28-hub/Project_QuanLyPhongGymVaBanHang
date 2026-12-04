import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { readLocal, writeLocal } from './local-store';

export type ApiAccount = {
  TaiKhoanID: number;
  Email: string;
  VaiTro: string;
};
export const API_TOKEN = 'qa-gym-api-token-v1';
export const API_TOKEN_EXPIRES_AT = 'qa-gym-api-token-exp-v1';

const unauthorizedListeners = new Set<() => void>();

export function subscribeUnauthorized(listener: () => void) {
  unauthorizedListeners.add(listener);
  return () => {
    unauthorizedListeners.delete(listener);
  };
}

export function notifyUnauthorized() {
  for (const listener of unauthorizedListeners) {
    try {
      listener();
    } catch {}
  }
}

export function normalizeExpiresAtMs(
  expiresAt: number | string | null | undefined
): number | null {
  const numeric = typeof expiresAt === 'number' ? expiresAt : Number(expiresAt);
  if (!Number.isFinite(numeric) || numeric <= 0) return null;
  return numeric < 1e12 ? numeric * 1000 : numeric;
}

export function isTokenExpired(
  expiresAt: number | string | null | undefined,
  now = Date.now()
): boolean {
  const expiresMs = normalizeExpiresAtMs(expiresAt);
  return expiresMs !== null && expiresMs <= now;
}

export function resolveBaseUrl(options?: {
  envUrl?: string;
  isDev?: boolean;
  os?: string;
  hostUri?: string;
}): string {
  const envUrl = (
    options?.envUrl ??
    process.env.EXPO_PUBLIC_API_URL ??
    ''
  ).trim();
  if (envUrl) return envUrl.replace(/\/+$/, '');

  const isDev =
    options?.isDev ?? (typeof __DEV__ === 'undefined' ? true : __DEV__);
  const os = options?.os ?? Platform.OS;
  const expoHost = (
    options?.hostUri ?? Constants.expoConfig?.hostUri
  )?.split(':')[0];

  if (!isDev && os !== 'web') {
    console.warn(
      '[QA-Gym] EXPO_PUBLIC_API_URL is missing in non-dev build; falling back to local host.'
    );
  }

  return (
    os === 'web'
      ? 'http://localhost:3000'
      : `http://${expoHost || (os === 'android' ? '10.0.2.2' : 'localhost')}:3000`
  ).replace(/\/+$/, '');
}

export const baseUrl = resolveBaseUrl();

export class LoginApiError extends Error {
  status?: number;
  constructor(message: string, status?: number) {
    super(message);
    this.name = 'LoginApiError';
    this.status = status;
  }
}

export async function authenticatedFetch(
  input: string,
  init: RequestInit = {}
) {
  const token = await readLocal(API_TOKEN);
  const response = await fetch(input, {
    ...init,
    headers: {
      ...init.headers,
      ...(token && { Authorization: `Bearer ${token}` }),
    },
  });
  if (response.status === 401 && token && !input.endsWith('/auth/login')) {
    await writeLocal(API_TOKEN, null).catch(() => {});
    await writeLocal(API_TOKEN_EXPIRES_AT, null).catch(() => {});
    notifyUnauthorized();
  }
  return response;
}

export function isActiveCustomer(account: ApiAccount): boolean {
  return account.VaiTro === 'CUSTOMER';
}

export async function loginAccount(email: string, password: string) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
      signal: controller.signal,
    });
    const data = await response.json().catch(() => null);
    if (!response.ok) {
      throw new LoginApiError(
        data?.message || 'Email hoặc mật khẩu chưa chính xác.',
        response.status
      );
    }
    return data as { token: string; expiresAt: number; account: ApiAccount };
  } catch (error) {
    if (error instanceof LoginApiError) throw error;
    if (
      error instanceof Error &&
      error.name !== 'AbortError' &&
      error.name !== 'TypeError'
    ) {
      throw error;
    }
    throw new LoginApiError(
      'Không thể kết nối máy chủ. Kiểm tra kết nối mạng và thử lại.'
    );
  } finally {
    clearTimeout(timeout);
  }
}

export async function restoreAccount() {
  const response = await authenticatedFetch(`${baseUrl}/auth/me`);
  if (!response.ok) return null;
  return (await response.json() as { account: ApiAccount }).account;
}

export const logoutAccount = () => authenticatedFetch(`${baseUrl}/auth/logout`, { method: 'POST' });

export async function registerAccount(account: {
  name: string;
  email: string;
  phone: string;
  password: string;
  fitnessGoal?: string;
}): Promise<void> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(`${baseUrl}/taikhoan/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(account),
      signal: controller.signal,
    });
    const result = await response.json().catch(() => null);
    if (!response.ok)
      throw new Error(result?.message || 'Đăng ký thất bại. Vui lòng thử lại.');
    if (!result?.data?.TaiKhoanID)
      throw new Error(
        'Phản hồi đăng ký không hợp lệ. Vui lòng thử đăng nhập để kiểm tra tài khoản.'
      );
  } catch (error) {
    if (
      error instanceof Error &&
      error.name !== 'AbortError' &&
      error.name !== 'TypeError'
    )
      throw error;
    throw new Error(
      'Không nhận được phản hồi từ máy chủ. Kiểm tra kết nối; nếu đã gửi đăng ký, hãy thử đăng nhập trước khi gửi lại.'
    );
  } finally {
    clearTimeout(timeout);
  }
}
