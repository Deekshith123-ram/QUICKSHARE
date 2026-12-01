import type { BluetoothStatus, PlatformType } from '../types/quickshare';

// Dedicated QuickShare GATT Service & Characteristics shared across Android, iOS, Windows, macOS, and Web Bluetooth
export const QUICKSHARE_BLE_SERVICE_UUID = '9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d';
export const QUICKSHARE_BLE_INFO_CHAR_UUID = '9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6e';
export const QUICKSHARE_BLE_HANDSHAKE_CHAR_UUID = '9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6f';

export interface QuickShareNativeBridge {
  platform: PlatformType;
  supportsBleAdvertising: boolean;
  supportsBleScanning: boolean;
  supportsWifiDirect: boolean;
  setDiscoverable?: (enabled: boolean, deviceName: string, pairingCode: string) => Promise<void>;
  startBleScan?: () => Promise<void>;
  stopBleScan?: () => Promise<void>;
  getBluetoothState?: () => Promise<BluetoothStatus>;
}

declare global {
  interface Window {
    QuickShareNative?: QuickShareNativeBridge;
  }
}

export interface BleDeviceHandshakeResult {
  deviceId?: string;
  deviceName: string;
  platform?: PlatformType;
  pairingCode?: string;
}

export function getNativeBridge(): QuickShareNativeBridge | null {
  if (typeof window === 'undefined') return null;
  return window.QuickShareNative || null;
}

export function isWebBluetoothSupported(): boolean {
  if (typeof navigator === 'undefined') return false;
  const nav = navigator as Navigator & { bluetooth?: { getAvailability?: () => Promise<boolean>; requestDevice?: unknown } };
  return Boolean(nav.bluetooth && typeof nav.bluetooth.requestDevice === 'function');
}

export async function checkBluetoothStatus(platform: PlatformType): Promise<{
  status: BluetoothStatus;
  detail: string;
}> {
  const native = getNativeBridge();
  if (native?.getBluetoothState) {
    try {
      const nativeStatus = await native.getBluetoothState();
      return {
        status: nativeStatus,
        detail:
          nativeStatus === 'available'
            ? `Native ${platform} Bluetooth LE active`
            : nativeStatus === 'disabled'
            ? 'Bluetooth adapter is turned off'
            : nativeStatus === 'permission-denied'
            ? 'Bluetooth permission denied by OS'
            : 'Bluetooth unavailable',
      };
    } catch {
      return { status: 'disabled', detail: 'Unable to query native Bluetooth adapter' };
    }
  }

  if (!isWebBluetoothSupported()) {
    if (platform === 'iPhone') {
      return {
        status: 'unsupported',
        detail: 'iOS browsers do not expose Web Bluetooth; use the native iOS CoreBluetooth module or QR / Nearby Discovery.',
      };
    }
    return {
      status: 'unsupported',
      detail: 'Web Bluetooth is unavailable in this browser; Nearby Discovery uses local network & WebRTC.',
    };
  }

  try {
    const nav = navigator as Navigator & { bluetooth: { getAvailability?: () => Promise<boolean> } };
    if (typeof nav.bluetooth.getAvailability === 'function') {
      const available = await nav.bluetooth.getAvailability();
      if (!available) {
        return {
          status: 'disabled',
          detail: 'No active Bluetooth LE adapter detected or Bluetooth is switched off.',
        };
      }
    }
    return {
      status: 'available',
      detail: 'Bluetooth LE scanning ready for QuickShare devices',
    };
  } catch {
    return {
      status: 'permission-denied',
      detail: 'Bluetooth availability check was blocked by browser permissions.',
    };
  }
}

export async function scanQuickShareBleDevice(): Promise<{
  ok: boolean;
  handshake?: BleDeviceHandshakeResult;
  errorStatus?: BluetoothStatus;
  errorMessage?: string;
}> {
  if (!isWebBluetoothSupported()) {
    return {
      ok: false,
      errorStatus: 'unsupported',
      errorMessage: 'Web Bluetooth scanning is not supported in this browser.',
    };
  }

  try {
    const nav = navigator as Navigator & {
      bluetooth: {
        requestDevice: (opts: {
          filters: Array<{ services: string[] }>;
          optionalServices?: string[];
        }) => Promise<{
          id: string;
          name?: string;
          gatt?: {
            connect: () => Promise<{
              getPrimaryService: (uuid: string) => Promise<{
                getCharacteristic: (uuid: string) => Promise<{
                  readValue: () => Promise<DataView>;
                }>;
              }>;
              disconnect: () => void;
            }>;
          };
        }>;
      };
    };

    // Filter strictly for devices advertising the dedicated QuickShare BLE Service UUID
    const device = await nav.bluetooth.requestDevice({
      filters: [{ services: [QUICKSHARE_BLE_SERVICE_UUID] }],
      optionalServices: [QUICKSHARE_BLE_SERVICE_UUID],
    });

    const fallbackName = device.name || 'QuickShare BLE Device';
    if (!device.gatt) {
      return {
        ok: true,
        handshake: {
          deviceId: device.id,
          deviceName: fallbackName,
        },
      };
    }

    const server = await device.gatt.connect();
    try {
      const service = await server.getPrimaryService(QUICKSHARE_BLE_SERVICE_UUID);
      const infoChar = await service.getCharacteristic(QUICKSHARE_BLE_INFO_CHAR_UUID);
      const dataView = await infoChar.readValue();
      const jsonText = new TextDecoder().decode(dataView.buffer);
      const parsed = JSON.parse(jsonText) as Partial<BleDeviceHandshakeResult>;

      return {
        ok: true,
        handshake: {
          deviceId: parsed.deviceId || device.id,
          deviceName: parsed.deviceName || fallbackName,
          platform: parsed.platform,
          pairingCode: parsed.pairingCode,
        },
      };
    } finally {
      server.disconnect();
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Bluetooth scan cancelled or failed.';
    if (/NotFoundError|cancelled/i.test(msg)) {
      return {
        ok: false,
        errorMessage: 'Bluetooth device selection was cancelled or no QuickShare BLE device was found nearby.',
      };
    }
    if (/SecurityError|NotAllowedError|permission/i.test(msg)) {
      return {
        ok: false,
        errorStatus: 'permission-denied',
        errorMessage: 'Bluetooth permission was denied. Enable Bluetooth access for this site and retry.',
      };
    }
    return {
      ok: false,
      errorStatus: 'disabled',
      errorMessage: msg,
    };
  }
}
