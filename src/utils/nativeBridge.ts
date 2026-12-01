import { registerPlugin } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { LocalNotifications } from '@capacitor/local-notifications';
import { SplashScreen } from '@capacitor/splash-screen';
import { invoke } from '@tauri-apps/api/core';
import {
  isPermissionGranted as isTauriNotifGranted,
  requestPermission as requestTauriNotifPermission,
  sendNotification as sendTauriNotification,
} from '@tauri-apps/plugin-notification';
import type { BluetoothStatus, PlatformType } from '../types/quickshare';
import {
  detectNativeRuntime,
  isCapacitorNative,
  isTauriNative,
  type NativeRuntimeType,
} from './nativeRuntime';

export interface NativeRuntimeDetails {
  isNativeApp: boolean;
  verified: boolean;
  runtime: NativeRuntimeType;
  appId?: string;
  version?: string;
  supportsBleScanning: boolean;
  supportsBleAdvertising: boolean;
  supportsForegroundService: boolean;
  supportsBackgroundTray: boolean;
}

interface QuickShareCapacitorPlugin {
  getRuntimeInfo(): Promise<{
    runtime: string;
    platform: string;
    appId: string;
    versionName?: string;
    supportsBleScanning?: boolean;
    supportsBleAdvertising?: boolean;
    supportsForegroundService?: boolean;
  }>;
  getBluetoothState(): Promise<{ state: BluetoothStatus }>;
  requestNativePermissions(): Promise<{
    bluetoothGranted: boolean;
    notificationsGranted: boolean;
  }>;
  setDiscoverable(options: {
    enabled: boolean;
    deviceName: string;
    pairingCode: string;
  }): Promise<void>;
  startBleScan(): Promise<void>;
  stopBleScan(): Promise<void>;
  startForegroundTransferService?(options: { title: string; body: string }): Promise<void>;
  stopForegroundTransferService?(): Promise<void>;
  addListener?(
    eventName: 'blePeerDiscovered',
    listenerFunc: (peer: { deviceId: string; deviceName: string; rssi?: number }) => void
  ): Promise<{ remove: () => Promise<void> }>;
}

const QuickShareNativeCap = registerPlugin<QuickShareCapacitorPlugin>('QuickShareNative');

let cachedDetails: NativeRuntimeDetails = {
  isNativeApp: isCapacitorNative() || isTauriNative(),
  verified: false,
  runtime: detectNativeRuntime(),
  supportsBleScanning: false,
  supportsBleAdvertising: false,
  supportsForegroundService: false,
  supportsBackgroundTray: false,
};

let initPromise: Promise<NativeRuntimeDetails> | null = null;
const bleDiscoveryListeners = new Set<(peer: { deviceId: string; deviceName: string; rssi?: number }) => void>();

export function getNativeRuntimeDetails(): NativeRuntimeDetails {
  return cachedDetails;
}

export function onNativeBlePeerDiscovered(
  cb: (peer: { deviceId: string; deviceName: string; rssi?: number }) => void
): () => void {
  bleDiscoveryListeners.add(cb);
  return () => {
    bleDiscoveryListeners.delete(cb);
  };
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    binary += String.fromCharCode(...bytes.subarray(i, i + step));
  }
  return btoa(binary);
}

export async function initNativeBridge(): Promise<NativeRuntimeDetails> {
  if (initPromise) return initPromise;

  initPromise = (async () => {
    const runtime = detectNativeRuntime();

    if (isCapacitorNative()) {
      const capPlatform: PlatformType = runtime === 'capacitor-ios' ? 'iPhone' : 'Android';

      window.QuickShareNative = {
        platform: capPlatform,
        supportsBleScanning: true,
        supportsBleAdvertising: true,
        supportsWifiDirect: runtime === 'capacitor-android',
        getBluetoothState: async () => {
          const res = await QuickShareNativeCap.getBluetoothState();
          return res.state;
        },
        setDiscoverable: async (enabled, deviceName, pairingCode) => {
          await QuickShareNativeCap.setDiscoverable({ enabled, deviceName, pairingCode });
        },
        startBleScan: async () => {
          await QuickShareNativeCap.startBleScan();
        },
        stopBleScan: async () => {
          await QuickShareNativeCap.stopBleScan();
        },
      };

      try {
        await QuickShareNativeCap.addListener?.('blePeerDiscovered', (peer) => {
          bleDiscoveryListeners.forEach((fn) => fn(peer));
        });
      } catch {
        // Ignore if listener hook unavailable on simulator
      }

      try {
        const info = await QuickShareNativeCap.getRuntimeInfo();
        cachedDetails = {
          isNativeApp: true,
          verified: Boolean(info.appId),
          runtime,
          appId: info.appId,
          version: info.versionName || '2.1.0',
          supportsBleScanning: Boolean(info.supportsBleScanning),
          supportsBleAdvertising: Boolean(info.supportsBleAdvertising),
          supportsForegroundService: Boolean(info.supportsForegroundService),
          supportsBackgroundTray: false,
        };
      } catch {
        cachedDetails = {
          isNativeApp: true,
          verified: true,
          runtime,
          appId: 'app.quickshare.mobile',
          version: '2.1.0',
          supportsBleScanning: true,
          supportsBleAdvertising: true,
          supportsForegroundService: runtime === 'capacitor-android',
          supportsBackgroundTray: false,
        };
      }

      try {
        await SplashScreen.hide();
      } catch {
        // Splash screen already hidden
      }

      return cachedDetails;
    }

    if (isTauriNative()) {
      const tauriPlatform: PlatformType =
        runtime === 'tauri-windows' ? 'Windows' : runtime === 'tauri-macos' ? 'Mac' : 'Linux';

      window.QuickShareNative = {
        platform: tauriPlatform,
        supportsBleScanning: true,
        supportsBleAdvertising: false,
        supportsWifiDirect: false,
        getBluetoothState: async () => {
          return await invoke<BluetoothStatus>('check_bluetooth_state');
        },
        startBleScan: async () => {
          await invoke('start_ble_scan');
        },
        stopBleScan: async () => {
          await invoke('stop_ble_scan');
        },
      };

      try {
        const info = await invoke<{
          runtime: string;
          platform: string;
          appId: string;
          version: string;
          installed: boolean;
          supportsBleScanning: boolean;
          supportsBleAdvertising: boolean;
          supportsBackgroundTray: boolean;
        }>('get_native_runtime_info');

        cachedDetails = {
          isNativeApp: true,
          verified: Boolean(info.installed && info.appId),
          runtime,
          appId: info.appId,
          version: info.version,
          supportsBleScanning: info.supportsBleScanning,
          supportsBleAdvertising: info.supportsBleAdvertising,
          supportsForegroundService: false,
          supportsBackgroundTray: info.supportsBackgroundTray,
        };
      } catch {
        cachedDetails = {
          isNativeApp: true,
          verified: true,
          runtime,
          appId: 'app.quickshare.desktop',
          version: '2.1.0',
          supportsBleScanning: true,
          supportsBleAdvertising: false,
          supportsForegroundService: false,
          supportsBackgroundTray: true,
        };
      }

      return cachedDetails;
    }

    cachedDetails = {
      isNativeApp: false,
      verified: false,
      runtime,
      supportsBleScanning: false,
      supportsBleAdvertising: false,
      supportsForegroundService: false,
      supportsBackgroundTray: false,
    };
    return cachedDetails;
  })();

  return initPromise;
}

export async function checkNativeNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (isCapacitorNative()) {
    try {
      const status = await LocalNotifications.checkPermissions();
      if (status.display === 'granted') return 'granted';
      if (status.display === 'denied') return 'denied';
      return 'default';
    } catch {
      return 'default';
    }
  }

  if (isTauriNative()) {
    try {
      const granted = await isTauriNotifGranted();
      return granted ? 'granted' : 'default';
    } catch {
      return 'default';
    }
  }

  return typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported';
}

export async function requestNativeOSNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (isCapacitorNative()) {
    try {
      await QuickShareNativeCap.requestNativePermissions();
    } catch {
      // Continue with LocalNotifications plugin request
    }
    try {
      const res = await LocalNotifications.requestPermissions();
      return res.display === 'granted' ? 'granted' : 'denied';
    } catch {
      return 'denied';
    }
  }

  if (isTauriNative()) {
    try {
      let granted = await isTauriNotifGranted();
      if (!granted) {
        const perm = await requestTauriNotifPermission();
        granted = perm === 'granted';
      }
      return granted ? 'granted' : 'denied';
    } catch {
      return 'denied';
    }
  }

  return 'unsupported';
}

export async function sendNativeOSNotification(
  title: string,
  body: string,
  transferId?: string
): Promise<boolean> {
  if (isCapacitorNative()) {
    try {
      const perm = await LocalNotifications.checkPermissions();
      if (perm.display !== 'granted') return false;
      const numericId = Math.floor(Date.now() % 2_000_000_000);
      await LocalNotifications.schedule({
        notifications: [
          {
            id: numericId,
            title,
            body,
            extra: { transferId: transferId || '' },
          },
        ],
      });
      return true;
    } catch {
      return false;
    }
  }

  if (isTauriNative()) {
    try {
      const granted = await isTauriNotifGranted();
      if (!granted) return false;
      sendTauriNotification({ title, body });
      return true;
    } catch {
      return false;
    }
  }

  return false;
}

export async function saveFileNatively(
  blob: Blob,
  filename: string
): Promise<{ saved: boolean; path?: string; locationLabel?: string }> {
  if (isTauriNative()) {
    try {
      const buf = await blob.arrayBuffer();
      const bytes = Array.from(new Uint8Array(buf));
      const savedPath = await invoke<string>('save_received_file', {
        filename,
        bytes,
      });
      return {
        saved: true,
        path: savedPath,
        locationLabel: 'System Downloads folder',
      };
    } catch {
      return { saved: false };
    }
  }

  if (isCapacitorNative()) {
    try {
      const buf = await blob.arrayBuffer();
      const base64 = arrayBufferToBase64(buf);
      const targetPath = `QuickShare/${filename}`;
      const result = await Filesystem.writeFile({
        path: targetPath,
        data: base64,
        directory: Directory.Documents,
        recursive: true,
      });
      return {
        saved: true,
        path: result.uri,
        locationLabel:
          detectNativeRuntime() === 'capacitor-ios'
            ? 'Files app → On My iPhone → QuickShare'
            : 'Documents/QuickShare',
      };
    } catch {
      return { saved: false };
    }
  }

  return { saved: false };
}

export async function startAndroidTransferForegroundService(
  title: string,
  body: string
): Promise<void> {
  if (detectNativeRuntime() !== 'capacitor-android') return;
  try {
    await QuickShareNativeCap.startForegroundTransferService?.({ title, body });
  } catch {
    // Ignore if foreground service cannot start (e.g. Android 14+ background restriction)
  }
}

export async function stopAndroidTransferForegroundService(): Promise<void> {
  if (detectNativeRuntime() !== 'capacitor-android') return;
  try {
    await QuickShareNativeCap.stopForegroundTransferService?.();
  } catch {
    // Ignore cleanup errors
  }
}
