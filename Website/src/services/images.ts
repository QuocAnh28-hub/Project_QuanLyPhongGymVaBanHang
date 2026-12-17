import { API_BASE_URL } from './api'
import { catalogRequest } from './catalog'

const mediaBaseUrl = (import.meta.env.VITE_MEDIA_BASE_URL || '').trim().replace(/\/+$/, '')

export function isImagePath(value: string) {
  return (
    /^https?:\/\//i.test(value) ||
    /^\/uploads\/(?:pt|members|products|equipment)\/[a-zA-Z0-9_.-]+\.(?:jpe?g|png|webp)$/i.test(value)
  )
}

export function resolveBackendImageUrl(
  value: string | null | undefined,
  customMediaBase = mediaBaseUrl
) {
  const clean = value?.trim()
  if (!clean || !isImagePath(clean)) return undefined
  if (/^https?:\/\//i.test(clean)) return clean
  if (customMediaBase && /^https?:\/\//i.test(customMediaBase)) {
    return `${customMediaBase.replace(/\/+$/, '')}/${clean.replace(/^\/uploads\//, '')}`
  }
  return new URL(clean, new URL(API_BASE_URL, window.location.origin)).href
}

export async function uploadImage(endpoint: string, file: File) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024)
    throw new Error('Chỉ chọn ảnh JPG, PNG hoặc WEBP tối đa 5 MB.')
  const body = new FormData()
  body.append('image', file)
  const result = await catalogRequest<{ path?: string; url?: string }>(endpoint, { method: 'POST', body })
  const resolved = (result.path || result.url || '').trim()
  if (!resolved || !isImagePath(resolved) || (!resolved.startsWith('/uploads/') && !/^https?:\/\//i.test(resolved)))
    throw new Error('Đường dẫn ảnh trả về không hợp lệ.')
  return resolved
}
