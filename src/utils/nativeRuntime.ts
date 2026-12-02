import { Capacitor } from '@capacitor/core';

export type NativeRuntimeType =
  | 'capacitor-android'
  | 'capacitor-ios'
  | 'tauri-windows'
  | 'tauri-macos'
  | 'tauri-linux'
  | 'pwa-standalone'
  | 'browser';

export interface NativeDownloadUrls {
  android?: string;
  ios?: string;
  windows?: string;
  macos?: string;
}

const DEFAULT_NATIVE_API_BASE_URL = 'https://quickshare-iota-wheat.vercel.app';

export function isCapacitorNative(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export function isTauriNative(): boolean {
  if (typeof window === 'undefined') return false;
  const win = window as unknown as {
    __TAURI_INTERNALS__?: unknown;
    __TAURI__?: unknown;
  };
  return Boolean(win.__TAURI_INTERNALS__ || win.__TAURI__);
}

export function isGenuineNativeApp(): boolean {
  return isCapacitorNative() || isTauriNative();
}

export function isPwaStandalone(): boolean {
  if (typeof window === 'undefined' || isGenuineNativeApp()) return false;
  const standaloneMedia =
    typeof window.matchMedia === 'function' &&
    (window.matchMedia('(display-mode: standalone)').matches ||
      window.matchMedia('(display-mode: window-controls-overlay)').matches);
  const iosStandalone =
    (window.navigator as unknown as { standalone?: boolean }).standalone === true;
  return Boolean(standaloneMedia || iosStandalone);
}

export function detectNativeRuntime(): NativeRuntimeType {
  if (isCapacitorNative()) {
    const capPlatform = Capacitor.getPlatform();
    if (capPlatform === 'android') return 'capacitor-android';
    if (capPlatform === 'ios') return 'capacitor-ios';
  }

  if (isTauriNative()) {
    const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
    const plat = typeof navigator !== 'undefined' ? navigator.platform : '';
    if (/win/i.test(plat) || /windows/i.test(ua)) return 'tauri-windows';
    if (/mac/i.test(plat) || /macintosh/i.test(ua)) return 'tauri-macos';
    return 'tauri-linux';
  }

  if (isPwaStandalone()) return 'pwa-standalone';
  return 'browser';
}

export function getApiBaseUrl(): string {
  const configured = (
    (import.meta.env as Record<string, string | undefined>).VITE_API_BASE_URL || ''
  )
    .trim()
    .replace(/\/+$/, '');

  if (configured) {
    return configured;
  }

  if (isGenuineNativeApp()) {
    return DEFAULT_NATIVE_API_BASE_URL;
  }

  return '';
}

export function apiUrl(path: string): string {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  const base = getApiBaseUrl();
  return base ? `${base}${normalized}` : normalized;
}

export function getDefaultSaveDestinationLabel(): string {
  const runtime = detectNativeRuntime();
  switch (runtime) {
    case 'capacitor-ios':
      return 'Files app → On My iPhone → QuickShare';
    case 'capacitor-android':
      return 'Documents/QuickShare';
    case 'tauri-windows':
    case 'tauri-macos':
    case 'tauri-linux':
      return 'System Downloads folder';
    default:
      return 'Browser Downloads folder';
  }
}

export function getNativeDownloadUrls(): NativeDownloadUrls {
  const env = import.meta.env as Record<string, string | undefined>;
  const clean = (val?: string) => {
    const trimmed = (val || '').trim();
    return trimmed && (/^https?:\/\//i.test(trimmed) || trimmed.startsWith('/'))
      ? trimmed
      : undefined;
  };
  return {
    android: clean(env.VITE_ANDROID_APK_URL),
    ios: clean(env.VITE_IOS_APP_URL),
    windows: clean(env.VITE_WINDOWS_INSTALLER_URL),
    macos: clean(env.VITE_MACOS_DMG_URL),
  };
}

export const LOCAL_ANDROID_APK_ENDPOINT = '/api/download-debug-apk';

export async function checkAndroidApkAvailable(): Promise<boolean> {
  if (typeof window === 'undefined' || typeof fetch !== 'function') return false;
  try {
    const res = await fetch(LOCAL_ANDROID_APK_ENDPOINT, {
      method: 'HEAD',
      cache: 'no-store',
    });
    if (!res.ok) return false;
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    return contentType.includes('application/vnd.android.package-archive');
  } catch {
    return false;
  }
}
