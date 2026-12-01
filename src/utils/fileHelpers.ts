import { registerSW } from 'virtual:pwa-register';
import type { FileCategory, PlatformType, SelectedFileItem } from '../types/quickshare';
import {
  requestNativeOSNotificationPermission,
  sendNativeOSNotification,
} from './nativeBridge';
import { detectNativeRuntime, isGenuineNativeApp } from './nativeRuntime';

export function detectPlatform(): PlatformType {
  const nativeRuntime = detectNativeRuntime();
  if (nativeRuntime === 'capacitor-android') return 'Android';
  if (nativeRuntime === 'capacitor-ios') return 'iPhone';
  if (nativeRuntime === 'tauri-windows') return 'Windows';
  if (nativeRuntime === 'tauri-macos') return 'Mac';
  if (nativeRuntime === 'tauri-linux') return 'Linux';

  if (typeof navigator === 'undefined') return 'Web';
  const ua = navigator.userAgent || '';
  const platform =
    (navigator as unknown as { userAgentData?: { platform?: string } }).userAgentData?.platform ||
    navigator.platform ||
    '';

  if (/android/i.test(ua)) return 'Android';
  if (/iphone|ipad|ipod/i.test(ua) || (/mac/i.test(platform) && navigator.maxTouchPoints > 1)) return 'iPhone';
  if (/win/i.test(platform) || /windows/i.test(ua)) return 'Windows';
  if (/mac/i.test(platform) || /macintosh/i.test(ua)) return 'Mac';
  if (/linux/i.test(platform) || /linux/i.test(ua)) return 'Linux';
  return 'Web';
}

export function getDefaultDeviceName(platform: PlatformType): string {
  switch (platform) {
    case 'Windows':
      return 'My Windows Laptop';
    case 'Mac':
      return 'My MacBook';
    case 'Android':
      return 'My Android Phone';
    case 'iPhone':
      return 'My iPhone';
    case 'Linux':
      return 'Linux Desktop';
    default:
      return 'QuickShare Device';
  }
}

export function extractExtension(filename: string): string {
  const lastDot = filename.lastIndexOf('.');
  if (lastDot <= 0 || lastDot === filename.length - 1) return '';
  return filename.slice(lastDot + 1).toLowerCase();
}

export function splitFilename(filename: string): { stem: string; extWithDot: string } {
  const lastDot = filename.lastIndexOf('.');
  if (lastDot <= 0 || lastDot === filename.length - 1) {
    return { stem: filename, extWithDot: '' };
  }
  return {
    stem: filename.slice(0, lastDot),
    extWithDot: filename.slice(lastDot),
  };
}

export function sanitizeFilename(rawName: string): string {
  const cleaned = rawName
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_')
    .trim();
  return cleaned || 'untitled_file';
}

export function resolveUniqueFilename(rawName: string, existingNames: Set<string>): string {
  const safe = sanitizeFilename(rawName);
  if (!existingNames.has(safe.toLowerCase())) {
    existingNames.add(safe.toLowerCase());
    return safe;
  }

  const { stem, extWithDot } = splitFilename(safe);
  let counter = 1;
  while (counter < 10000) {
    const candidate = `${stem} (${counter})${extWithDot}`;
    if (!existingNames.has(candidate.toLowerCase())) {
      existingNames.add(candidate.toLowerCase());
      return candidate;
    }
    counter += 1;
  }
  const fallback = `${stem}_${Date.now()}${extWithDot}`;
  existingNames.add(fallback.toLowerCase());
  return fallback;
}

export function categorizeFile(filename: string, mimeType: string): FileCategory {
  const ext = extractExtension(filename);
  const mime = (mimeType || '').toLowerCase();

  if (mime.startsWith('image/') || ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'heic', 'avif', 'bmp'].includes(ext)) {
    return 'image';
  }
  if (mime.startsWith('video/') || ['mp4', 'mov', 'mkv', 'webm', 'avi', 'm4v'].includes(ext)) {
    return 'video';
  }
  if (mime.startsWith('audio/') || ['mp3', 'wav', 'flac', 'aac', 'm4a', 'ogg', 'opus'].includes(ext)) {
    return 'audio';
  }
  if (mime === 'application/pdf' || ext === 'pdf') {
    return 'pdf';
  }
  if (
    ['zip', 'rar', '7z', 'tar', 'gz', 'bz2', 'xz', 'tgz'].includes(ext) ||
    mime.includes('zip') ||
    mime.includes('compressed') ||
    mime.includes('archive')
  ) {
    return 'archive';
  }
  if (['apk', 'exe', 'msi', 'dmg', 'pkg', 'deb', 'rpm', 'appimage', 'ipa'].includes(ext)) {
    return 'application';
  }
  if (
    mime.startsWith('text/') ||
    ['doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'txt', 'md', 'csv', 'json', 'xml', 'rtf', 'odt'].includes(ext)
  ) {
    return 'document';
  }
  return 'other';
}

export function toSelectedFileItem(file: File): SelectedFileItem {
  const relativePath = (file as File & { webkitRelativePath?: string }).webkitRelativePath || undefined;
  const category = categorizeFile(file.name, file.type);
  const canPreview = category === 'image' && file.size <= 25 * 1024 * 1024;
  return {
    id: crypto.randomUUID(),
    file,
    name: file.name,
    extension: extractExtension(file.name),
    size: file.size,
    mimeType: file.type || 'application/octet-stream',
    category,
    relativePath: relativePath || undefined,
    previewUrl: canPreview ? URL.createObjectURL(file) : undefined,
  };
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const exp = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const val = bytes / Math.pow(1024, exp);
  const decimals = exp === 0 ? 0 : val >= 100 ? 0 : val >= 10 ? 1 : 2;
  return `${val.toFixed(decimals)} ${units[exp]}`;
}

export function formatSpeed(bytesPerSec: number): string {
  if (!Number.isFinite(bytesPerSec) || bytesPerSec <= 0) return '0 B/s';
  return `${formatBytes(bytesPerSec)}/s`;
}

export function formatEta(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds) || seconds < 0) return 'Calculating';
  if (seconds < 1) return '< 1s';
  if (seconds < 60) return `${Math.ceil(seconds)}s`;
  const mins = Math.floor(seconds / 60);
  const secs = Math.ceil(seconds % 60);
  if (mins < 60) return `${mins}m ${secs}s`;
  const hrs = Math.floor(mins / 60);
  return `${hrs}h ${mins % 60}m`;
}

export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '< 1s';
  if (ms < 1000) return `${Math.round(ms)}ms`;
  const secs = ms / 1000;
  if (secs < 60) return `${secs.toFixed(1)}s`;
  const mins = Math.floor(secs / 60);
  const remSecs = Math.round(secs % 60);
  return `${mins}m ${remSecs}s`;
}

export function formatTimestamp(ts: number): string {
  const date = new Date(ts);
  const now = new Date();
  const isToday = date.toDateString() === now.toDateString();
  if (isToday) {
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
  return date.toLocaleDateString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export function formatPairingCode(code: string): string {
  const digits = code.replace(/\D/g, '').slice(0, 6);
  if (digits.length <= 3) return digits;
  return `${digits.slice(0, 3)} ${digits.slice(3)}`;
}

export function isNotificationSupported(): boolean {
  if (isGenuineNativeApp()) return true;
  return typeof window !== 'undefined' && 'Notification' in window;
}

let swRegistered = false;

export async function registerQuickShareServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (isGenuineNativeApp()) return null;
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return null;
  try {
    if (!swRegistered) {
      swRegistered = true;
      registerSW({ immediate: true });
    }
    const existing = await navigator.serviceWorker.getRegistration('/');
    if (existing) return existing;
    return await navigator.serviceWorker.ready;
  } catch {
    return null;
  }
}

export async function requestOSNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (isGenuineNativeApp()) {
    return await requestNativeOSNotificationPermission();
  }
  if (!isNotificationSupported()) return 'unsupported';
  if (Notification.permission === 'granted') {
    await registerQuickShareServiceWorker();
    return 'granted';
  }
  try {
    const perm = await Notification.requestPermission();
    if (perm === 'granted') {
      await registerQuickShareServiceWorker();
    }
    return perm;
  } catch {
    return Notification.permission;
  }
}

export function sendOSNotification(
  title: string,
  body: string,
  tag?: string,
  onClick?: () => void,
  transferId?: string
): void {
  if (isGenuineNativeApp()) {
    void sendNativeOSNotification(title, body, transferId);
    return;
  }
  if (!isNotificationSupported()) return;
  if (Notification.permission !== 'granted') return;

  const tryServiceWorker = async () => {
    if ('serviceWorker' in navigator) {
      try {
        const reg =
          (await navigator.serviceWorker.getRegistration('/')) ||
          (await registerQuickShareServiceWorker());
        if (reg && typeof reg.showNotification === 'function') {
          await reg.showNotification(title, {
            body,
            tag,
            data: { transferId: transferId || '' },
            requireInteraction: false,
          });
          return true;
        }
      } catch {
        // Fallback to standard Window Notification
      }
    }
    return false;
  };

  void tryServiceWorker().then((shownViaSw) => {
    if (shownViaSw) return;
    try {
      const notif = new Notification(title, {
        body,
        tag,
        silent: false,
      });
      notif.onclick = () => {
        try {
          window.focus();
        } catch {
          // Ignore focus restriction
        }
        onClick?.();
        notif.close();
      };
    } catch {
      // Ignore restricted browser contexts
    }
  });
}

export function isWebShareFilesSupported(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.share === 'function' && typeof navigator.canShare === 'function';
}

export async function shareFileNatively(blob: Blob, filename: string, mimeType: string): Promise<'shared' | 'cancelled' | 'unsupported'> {
  if (!isWebShareFilesSupported()) return 'unsupported';
  try {
    const file = new File([blob], filename, { type: mimeType || blob.type || 'application/octet-stream' });
    if (!navigator.canShare({ files: [file] })) {
      return 'unsupported';
    }
    await navigator.share({
      title: filename,
      files: [file],
    });
    return 'shared';
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      return 'cancelled';
    }
    return 'unsupported';
  }
}

export interface DirectoryHandleLike {
  name: string;
  getFileHandle(name: string, options?: { create?: boolean }): Promise<{
    createWritable(): Promise<{
      write(data: BufferSource | Blob): Promise<void>;
      close(): Promise<void>;
      abort(): Promise<void>;
    }>;
  }>;
  values(): AsyncIterableIterator<{ name: string }>;
}

export function isDirectoryPickerSupported(): boolean {
  if (isGenuineNativeApp()) return false;
  return typeof window !== 'undefined' && typeof (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker === 'function';
}

export async function pickSaveDirectory(): Promise<DirectoryHandleLike | null> {
  if (!isDirectoryPickerSupported()) return null;
  const picker = (window as unknown as { showDirectoryPicker: (opts?: { mode?: string }) => Promise<DirectoryHandleLike> }).showDirectoryPicker;
  return picker({ mode: 'readwrite' });
}

export async function listDirectoryFilenames(dir: DirectoryHandleLike): Promise<Set<string>> {
  const names = new Set<string>();
  try {
    for await (const entry of dir.values()) {
      names.add(entry.name.toLowerCase());
    }
  } catch {
    // Fallback to empty set if enumeration fails
  }
  return names;
}

export function triggerBrowserDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = 'noopener';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
