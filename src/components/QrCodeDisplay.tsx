import { useEffect, useState } from 'react';
import QRCode from 'qrcode';

interface QrCodeDisplayProps {
  value: string;
  size?: number;
  alt?: string;
}

export function QrCodeDisplay({ value, size = 184, alt = 'QuickShare pairing QR code' }: QrCodeDisplayProps) {
  const [dataUrl, setDataUrl] = useState<string>('');

  useEffect(() => {
    let active = true;
    if (!value) {
      setDataUrl('');
      return;
    }
    QRCode.toDataURL(value, {
      width: size * 2,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#0F172A',
        light: '#FFFFFF',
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
  }, [size, value]);

  if (!dataUrl) {
    return (
      <div
        style={{ width: size, height: size }}
        className="rounded-xl bg-slate-100 dark:bg-[#1A212C] border border-slate-200 dark:border-[#212936] flex items-center justify-center text-xs text-slate-400"
      >
        Generating code
      </div>
    );
  }

  return (
    <div className="inline-flex p-2.5 rounded-xl bg-white border border-slate-200 dark:border-slate-700">
      <img
        src={dataUrl}
        width={size}
        height={size}
        alt={alt}
        className="block rounded-md"
        style={{ width: size, height: size }}
      />
    </div>
  );
}
