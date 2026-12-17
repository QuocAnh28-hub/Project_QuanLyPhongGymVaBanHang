import { baseUrl } from './account-api';

const defaultMediaBaseUrl = (
  typeof process !== 'undefined' && process.env
    ? process.env.EXPO_PUBLIC_MEDIA_BASE_URL || ''
    : ''
)
  .trim()
  .replace(/\/+$/, '');

export function resolveMediaUrl(
  value: string | null | undefined,
  customMediaBaseUrl = defaultMediaBaseUrl
): string | null {
  const image = value?.trim();
  if (!image) return null;
  if (/^https?:\/\//i.test(image)) return image;
  if (
    image.startsWith('/uploads/') &&
    !image.includes('..') &&
    !image.includes('\\') &&
    /^\/uploads\/[^?#]+\.(?:jpe?g|png|webp|gif)$/i.test(image)
  ) {
    if (customMediaBaseUrl && /^https?:\/\//i.test(customMediaBaseUrl)) {
      return `${customMediaBaseUrl.replace(/\/+$/, '')}/${image.replace(/^\/uploads\//, '')}`;
    }
    return `${baseUrl}${image}`;
  }
  return null;
}
