const baseUrl = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/$/, '')
export const apiBaseUrl = baseUrl
const storageKey = 'qa-admin-session'
export const webAllowedRoles = new Set(['ADMIN', 'STAFF'])
export const staffAllowedPages = [
  'Hội viên',
  'Check-In',
  'Đơn hàng',
  'Kho hàng',
  'Hóa đơn',
] as const
export type AdminSession = {
  token: string
  expiresAt: number
  account: { TaiKhoanID: number; Email: string; VaiTro: string }
}
export class HttpError extends Error {
  status: number
  code?: string
  constructor(message: string, status: number, code?: string) {
    super(message)
    this.name = 'HttpError'
    this.status = status
    this.code = code
  }
}
export function normalizeRole(role?: string) {
  return role?.trim().toUpperCase() || ''
}
export function canAccessPage(role: string | undefined, page: string) {
  const normalized = normalizeRole(role)
  if (normalized === 'ADMIN') return true
  if (normalized === 'STAFF')
    return (staffAllowedPages as readonly string[]).includes(page)
  return false
}
export function defaultPageForRole(role?: string) {
  return normalizeRole(role) === 'STAFF' ? 'Hội viên' : 'Dashboard'
}
export function readStoredSession(): AdminSession | null {
  try {
    const raw =
      localStorage.getItem(storageKey) || sessionStorage.getItem(storageKey)
    if (!raw) return null
    const parsed = JSON.parse(raw) as AdminSession | null
    if (!parsed || typeof parsed !== 'object' || !parsed.token) {
      clearSession()
      return null
    }
    return parsed
  } catch {
    clearSession()
    return null
  }
}
async function request(path: string, options: RequestInit = {}) {
  let response: Response
  try {
    response = await fetch(`${baseUrl}/auth/admin/${path}`, {
      ...options,
      signal:
        options.signal ||
        (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
          ? AbortSignal.timeout(15000)
          : undefined),
    })
  } catch {
    throw new Error('Không thể kết nối máy chủ. Vui lòng thử lại.')
  }
  if (response.status === 204) return null
  const data = await response.json().catch(() => null)
  if (response.status === 502 || response.status === 504)
    throw new HttpError(
      'Không thể kết nối backend. Vui lòng khởi động BE và kiểm tra cổng API.',
      response.status
    )
  if (!response.ok)
    throw new HttpError(
      data?.message || 'Không thể xử lý yêu cầu đăng nhập.',
      response.status,
      data?.code
    )
  if (!data) throw new HttpError('Phản hồi máy chủ không hợp lệ.', response.status)
  return data
}
export function clearSession() {
  localStorage.removeItem(storageKey)
  sessionStorage.removeItem(storageKey)
}
export async function adminFetch(input: RequestInfo | URL, init: RequestInit = {}) {
  const session = readStoredSession()
  const timeoutSignal =
    typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
      ? AbortSignal.timeout(15000)
      : undefined
  const options = () => ({
    ...init,
    signal: init.signal || timeoutSignal,
    headers: {
      ...init.headers,
      ...(session?.token && { Authorization: `Bearer ${session.token}` }),
    },
  })
  let response: Response
  try {
    response = await fetch(input, options())
  } catch (error) {
    if ((init.method || 'GET').toUpperCase() !== 'GET' || init.signal?.aborted) throw error
    response = await fetch(input, options())
  }
  if (response.status === 401) {
    clearSession()
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('qa-admin-session-expired'))
    }
  }
  return response
}
export async function login(
  email: string,
  password: string,
  remember: boolean
): Promise<AdminSession> {
  const data = await request('login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  })
  const role = normalizeRole(data.account?.VaiTro)
  if (!webAllowedRoles.has(role) || !data.token || data.expiresAt <= Date.now())
    throw new Error('Tài khoản không có quyền truy cập hệ thống.')
  const normalizedSession: AdminSession = {
    ...data,
    account: { ...data.account, VaiTro: role },
  }
  clearSession()
  const storage = remember ? localStorage : sessionStorage
  storage.setItem(storageKey, JSON.stringify(normalizedSession))
  return normalizedSession
}
export async function restoreSession(): Promise<AdminSession | null> {
  const saved = readStoredSession()
  if (!saved?.token || saved.expiresAt <= Date.now()) {
    clearSession()
    return null
  }
  try {
    const data = await request('session', {
      headers: { Authorization: `Bearer ${saved.token}` },
    })
    const role = normalizeRole(data.account?.VaiTro)
    if (!webAllowedRoles.has(role)) {
      clearSession()
      return null
    }
    return {
      ...data,
      account: { ...data.account, VaiTro: role },
      token: saved.token,
    }
  } catch (error) {
    if (error instanceof HttpError && (error.status === 401 || error.status === 403)) {
      clearSession()
      return null
    }
    const savedRole = normalizeRole(saved.account?.VaiTro)
    if (webAllowedRoles.has(savedRole)) {
      return {
        ...saved,
        account: { ...saved.account, VaiTro: savedRole },
      }
    }
    clearSession()
    return null
  }
}
export async function logout(token: string) {
  clearSession()
  await request('logout', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  }).catch(() => null)
}
