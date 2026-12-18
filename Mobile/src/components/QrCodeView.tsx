import QRCode from 'qrcode';
import { useEffect, useState } from 'react';

export function QrCodeView({
  value,
  size = 220,
  backgroundColor = '#ffffff',
  color = '#0c0e11',
  ecl = 'M',
  ariaLabel,
}: {
  value: string;
  size?: number;
  backgroundColor?: string;
  color?: string;
  ecl?: 'L' | 'M' | 'Q' | 'H';
  ariaLabel?: string;
}) {
  const [dataUrl, setDataUrl] = useState<string>('');

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(value, {
      errorCorrectionLevel: ecl,
      margin: 2,
      width: Math.max(size * 2, 320),
      color: {
        dark: color,
        light: backgroundColor,
      },
    })
      .then((url) => {
        if (active) setDataUrl(url);
      })
      .catch(() => {
        if (active) setDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [value, size, backgroundColor, color, ecl]);

  return (
    <div
      style={{
        width: size,
        maxWidth: '100%',
        aspectRatio: '1 / 1',
        borderRadius: 14,
        padding: 10,
        backgroundColor,
        display: 'grid',
        placeItems: 'center',
        margin: '0 auto',
      }}
    >
      {dataUrl ? (
        <img
          src={dataUrl}
          alt={ariaLabel || 'Mã QR'}
          width={size - 20}
          height={size - 20}
          style={{ width: '100%', height: '100%', objectFit: 'contain' }}
        />
      ) : (
        <span style={{ color, fontSize: 12, fontWeight: 700 }}>Đang tạo mã QR…</span>
      )}
    </div>
  );
}
