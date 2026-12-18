import { useState, type CSSProperties } from 'react';
import { resolveMediaUrl } from '@/lib/media-url';

export default function BackendImage({
  value,
  fallback,
  alt = '',
  className,
  style,
  loading = 'lazy',
  fetchPriority,
}: {
  value: string | null | undefined;
  fallback: string;
  alt?: string;
  className?: string;
  style?: CSSProperties;
  loading?: 'lazy' | 'eager';
  fetchPriority?: 'high' | 'low' | 'auto';
}) {
  const uri = resolveMediaUrl(value);
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const src = uri && uri !== failedUri ? uri : fallback;

  return (
    <img
      key={uri || 'fallback'}
      src={src}
      alt={alt}
      loading={loading}
      fetchPriority={fetchPriority}
      className={className}
      style={style}
      onError={() => {
        if (uri) setFailedUri(uri);
      }}
    />
  );
}
