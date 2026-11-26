const baseUrl = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/$/, '')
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
async function request(path: string, options: RequestInit = {}) {
  let response: Response
  try {
    response = await fetch(`${baseUrl}/auth/admin/${path}`, {
      ...options,
      signal: AbortSignal.timeout(15000),
    })
  } catch {
    throw new Error('Không thể kết nối máy chủ. Vui lòng thử lại.')
  }
  if (response.status === 204) return null
  const data = await response.json().catch(() => null)
  if (response.status === 502 || response.status === 504)
    throw new Error(
      'Không thể kết nối backend. Vui lòng khởi động BE và kiểm tra cổng API.'
    )
  if (!response.ok)
    throw new Error(data?.message || 'Không thể xử lý yêu cầu đăng nhập.')
  if (!data) throw new Error('Phản hồi máy chủ không hợp lệ.')
  return data
}
export function clearSession() {
  localStorage.removeItem(storageKey)
  sessionStorage.removeItem(storageKey)
}
export async function adminFetch(input: RequestInfo | URL, init: RequestInit = {}) {
  const session = JSON.parse(localStorage.getItem(storageKey) || sessionStorage.getItem(storageKey) || 'null') as AdminSession | null
  const options = () => ({ ...init, signal: init.signal || AbortSignal.timeout(15000), headers: { ...init.headers, ...(session?.token && { Authorization: `Bearer ${session.token}` }) } })
  let response: Response
  try {
    response = await fetch(input, options())
  } catch (error) {
    if ((init.method || 'GET').toUpperCase() !== 'GET' || init.signal?.aborted) throw error
    response = await fetch(input, options())
  }
  if (response.status === 401) {
    clearSession()
    window.dispatchEvent(new Event('qa-admin-session-expired'))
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
  try {
    const saved = JSON.parse(
      localStorage.getItem(storageKey) ||
        sessionStorage.getItem(storageKey) ||
        'null'
    )
    if (!saved?.token || saved.expiresAt <= Date.now()) {
      clearSession()
      return null
    }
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
  } catch {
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
