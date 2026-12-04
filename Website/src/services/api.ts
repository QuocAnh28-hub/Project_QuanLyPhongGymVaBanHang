import { adminFetch, apiBaseUrl, HttpError } from './auth'

export const API_BASE_URL = apiBaseUrl

export function buildApiUrl(path: string) {
  if (/^https?:\/\//i.test(path)) return path
  const clean = path.replace(/^\/+/, '').replace(/^api\/+/, '')
  return `${API_BASE_URL}/${clean}`
}

type ApiRequestOptions = RequestInit & {
  timeoutMs?: number
  fallbackError?: string
}

function createAbortSignal(signal?: AbortSignal | null, timeoutMs = 15000) {
  const hasTimeout = typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
  const timeoutSignal = hasTimeout ? AbortSignal.timeout(timeoutMs) : undefined
  if (signal && timeoutSignal && typeof AbortSignal.any === 'function') {
    return AbortSignal.any([signal, timeoutSignal])
  }
  return signal || timeoutSignal
}

export async function apiRequest<T>(
  path: string,
  options: ApiRequestOptions = {}
): Promise<T> {
  const { timeoutMs = 15000, fallbackError, headers, signal, ...init } = options
  let response: Response
  try {
    response = await adminFetch(buildApiUrl(path), {
      ...init,
      headers: {
        ...(init.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
        ...headers,
      },
      signal: createAbortSignal(signal, timeoutMs),
    })
  } catch (error) {
    if (signal?.aborted) throw error
    throw new Error(
      init.method && init.method.toUpperCase() !== 'GET'
        ? 'Mất kết nối máy chủ. Hãy làm mới danh sách để kiểm tra kết quả trước khi thử lại.'
        : 'Không thể kết nối máy chủ. Vui lòng thử lại.'
    )
  }

  if (response.status === 204) return undefined as T

  const data = await response.json().catch(() => null)
  if (!response.ok) {
    if (data?.code === 'REFERENCED_RECORD' || data?.error?.code === 'ER_ROW_IS_REFERENCED_2') {
      throw new HttpError(
        'Không thể xóa vì dữ liệu đang được sử dụng. Bạn có thể chuyển sang trạng thái ngừng hoạt động.',
        response.status,
        data?.code || 'REFERENCED_RECORD'
      )
    }
    throw new HttpError(
      data?.message || fallbackError || `Yêu cầu thất bại (${response.status}). Vui lòng thử lại.`,
      response.status,
      data?.code
    )
  }
  return data as T
}

export async function fetchApiBlob(path: string, options: ApiRequestOptions = {}): Promise<Blob | null> {
  const { timeoutMs = 15000, signal, ...init } = options
  const response = await adminFetch(buildApiUrl(path), {
    ...init,
    signal: createAbortSignal(signal, timeoutMs),
  })
  if (!response.ok) return null
  const blob = await response.blob()
  return blob && blob.size > 0 ? blob : null
}
