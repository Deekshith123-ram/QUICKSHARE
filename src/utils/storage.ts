import type { QuickShareSettings, TransferHistoryEntry, TrustedDeviceRecord } from '../types/quickshare';
import { detectPlatform, getDefaultDeviceName } from './fileHelpers';

const SETTINGS_KEY = 'quickshare.settings.v1';
const THEME_KEY = 'quickshare.theme';
const DEVICE_ID_KEY = 'quickshare.device_id';
const HISTORY_KEY = 'quickshare.history.v1';
const KNOWN_FILENAMES_KEY = 'quickshare.received_filenames.v1';
const TRUSTED_DEVICES_KEY = 'quickshare.trusted_devices.v1';

const DB_NAME = 'quickshare_store';
const DB_VERSION = 1;
const BLOB_STORE = 'received_files';
const MAX_CACHED_BLOB_SIZE = 25 * 1024 * 1024;

export function getOrCreateDeviceId(): string {
  try {
    const existing = localStorage.getItem(DEVICE_ID_KEY);
    if (existing && existing.length >= 8) return existing;
    const created = crypto.randomUUID();
    localStorage.setItem(DEVICE_ID_KEY, created);
    return created;
  } catch {
    return crypto.randomUUID();
  }
}

export function loadSettings(): QuickShareSettings {
  const platform = detectPlatform();
  const defaults: QuickShareSettings = {
    deviceName: getDefaultDeviceName(platform),
    theme: 'system',
    discoverable: true,
    autoAcceptFromPaired: false,
    receivingMode: 'ask',
    backgroundReceivingEnabled: true,
    notificationsEnabled: true,
    preferDirectP2P: true,
    bluetoothDiscoveryEnabled: true,
  };

  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    const savedTheme = localStorage.getItem(THEME_KEY);
    const parsed = raw ? (JSON.parse(raw) as Partial<QuickShareSettings>) : {};
    const inferredReceivingMode =
      parsed.receivingMode || (parsed.autoAcceptFromPaired ? 'trusted-auto' : defaults.receivingMode);
    return {
      ...defaults,
      ...parsed,
      receivingMode: inferredReceivingMode,
      theme:
        savedTheme === 'light' || savedTheme === 'dark' || savedTheme === 'system'
          ? savedTheme
          : parsed.theme || defaults.theme,
    };
  } catch {
    return defaults;
  }
}

export function saveSettings(settings: QuickShareSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    localStorage.setItem(THEME_KEY, settings.theme);
  } catch {
    // Ignore storage quota errors
  }
}

export function loadTrustedDevices(): TrustedDeviceRecord[] {
  try {
    const raw = localStorage.getItem(TRUSTED_DEVICES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as TrustedDeviceRecord[]) : [];
  } catch {
    return [];
  }
}

export function saveTrustedDevices(devices: TrustedDeviceRecord[]): void {
  try {
    localStorage.setItem(TRUSTED_DEVICES_KEY, JSON.stringify(devices.slice(0, 50)));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadHistory(): TransferHistoryEntry[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as TransferHistoryEntry[]) : [];
  } catch {
    return [];
  }
}

export function saveHistory(entries: TransferHistoryEntry[]): void {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(entries.slice(0, 200)));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadReceivedFilenames(): Set<string> {
  try {
    const raw = localStorage.getItem(KNOWN_FILENAMES_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.map((x) => String(x).toLowerCase()));
  } catch {
    return new Set();
  }
}

export function saveReceivedFilenames(names: Set<string>): void {
  try {
    localStorage.setItem(KNOWN_FILENAMES_KEY, JSON.stringify(Array.from(names).slice(-500)));
  } catch {
    // Ignore storage errors
  }
}

function openBlobDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(BLOB_STORE)) {
        db.createObjectStore(BLOB_STORE);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function cacheReceivedBlob(fileId: string, blob: Blob): Promise<boolean> {
  if (blob.size > MAX_CACHED_BLOB_SIZE) return false;
  try {
    const db = await openBlobDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(BLOB_STORE, 'readwrite');
      tx.objectStore(BLOB_STORE).put(blob, fileId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    return true;
  } catch {
    return false;
  }
}

export async function getCachedBlob(fileId: string): Promise<Blob | null> {
  try {
    const db = await openBlobDb();
    const result = await new Promise<Blob | null>((resolve, reject) => {
      const tx = db.transaction(BLOB_STORE, 'readonly');
      const req = tx.objectStore(BLOB_STORE).get(fileId);
      req.onsuccess = () => resolve((req.result as Blob) || null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return result;
  } catch {
    return null;
  }
}

export async function clearCachedBlobs(): Promise<void> {
  try {
    const db = await openBlobDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(BLOB_STORE, 'readwrite');
      tx.objectStore(BLOB_STORE).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore cleanup errors
  }
}
