import { baseUrl } from './account-api';
import { readRuntimeEnv } from './env';

const defaultMediaBaseUrl = readRuntimeEnv().mediaBaseUrl.replace(/\/+$/, '');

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
    if (/^https?:\/\//i.test(baseUrl)) {
      return `${baseUrl}${image}`;
    }
    return image;
  }
  return null;
}
