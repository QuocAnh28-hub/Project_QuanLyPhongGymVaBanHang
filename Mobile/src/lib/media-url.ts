import { baseUrl } from './account-api';

export function resolveMediaUrl(value: string | null | undefined): string | null {
  const image = value?.trim();
  if (!image) return null;
  if (/^https?:\/\//i.test(image)) return image;
  if (
    image.startsWith('/uploads/') &&
    !image.includes('..') &&
    !image.includes('\\') &&
    /^\/uploads\/[^?#]+\.(?:jpe?g|png|webp|gif)$/i.test(image)
  ) {
    return `${baseUrl}${image}`;
  }
  return null;
}
