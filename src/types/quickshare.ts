export type PlatformType = 'Android' | 'iPhone' | 'Windows' | 'Mac' | 'Linux' | 'Web';

export type ThemePreference = 'light' | 'dark' | 'system';

export type DiscoveryState =
  | 'searching'
  | 'available'
  | 'connecting'
  | 'connected'
  | 'none'
  | 'offline';

export type DiscoverabilityState =
  | 'discoverable'
  | 'searching'
  | 'available'
  | 'connected'
  | 'unavailable'
  | 'disabled';

export type BluetoothStatus =
  | 'available'
  | 'scanning'
  | 'disabled'
  | 'permission-denied'
  | 'unsupported';

export type ConnectionMethod =
  | 'wifi-direct'
  | 'local-network'
  | 'webrtc-p2p'
  | 'local-relay';

export type ReceivingMode = 'ask' | 'trusted-auto' | 'trusted-only';

export type FileCategory =
  | 'image'
  | 'video'
  | 'audio'
  | 'pdf'
  | 'document'
  | 'archive'
  | 'application'
  | 'other';

export interface TrustedDeviceRecord {
  id: string;
  name: string;
  platform: PlatformType;
  trustedAt: number;
  lastConnectedAt: number;
}

export interface PeerDevice {
  id: string;
  name: string;
  platform: PlatformType;
  discoverable: boolean;
  connectedAt: number;
  pairingCode?: string;
  paired?: boolean;
  trusted?: boolean;
  backgroundCapable?: boolean;
  connectionStatus: 'available' | 'connecting' | 'connected' | 'disconnected';
  connectionMethod?: ConnectionMethod;
  signalStrength?: number;
  discoverySource?: 'local-network' | 'bluetooth' | 'pairing-code';
}

export interface QuickShareError {
  code:
    | 'bluetooth-disabled'
    | 'permission-denied'
    | 'no-nearby-devices'
    | 'discovery-unavailable'
    | 'device-disconnected'
    | 'pairing-rejected'
    | 'connection-timeout'
    | 'wifi-unavailable'
    | 'webrtc-failed'
    | 'relay-fallback'
    | 'transfer-interrupted';
  title: string;
  message: string;
  recoverySteps: string[];
  severity: 'info' | 'warning' | 'error';
}

export interface SelectedFileItem {
  id: string;
  file: File;
  name: string;
  extension: string;
  size: number;
  mimeType: string;
  category: FileCategory;
  relativePath?: string;
  previewUrl?: string;
}

export interface TransferFileMeta {
  id: string;
  name: string;
  extension: string;
  size: number;
  mimeType: string;
  category: FileCategory;
  relativePath?: string;
}

export type TransferDirection = 'send' | 'receive';

export type TransferStatus =
  | 'pending-approval'
  | 'waiting-for-device'
  | 'connecting'
  | 'transferring'
  | 'paused'
  | 'completed'
  | 'failed'
  | 'cancelled'
  | 'declined';

export type TransportMode = 'webrtc' | 'relay' | 'wifi-direct' | 'local-network';

export interface ActiveTransfer {
  transferId: string;
  direction: TransferDirection;
  peerId: string;
  peerName: string;
  peerPlatform: PlatformType;
  files: TransferFileMeta[];
  currentFileIndex: number;
  currentFileProgress: number;
  bytesTransferred: number;
  totalBytes: number;
  speedBytesPerSec: number;
  etaSeconds: number | null;
  status: TransferStatus;
  transportMode: TransportMode;
  connectionMethod?: ConnectionMethod;
  startedAt: number;
  completedAt?: number;
  errorMessage?: string;
  completedFilesCount: number;
  savedFileNames?: string[];
}

export interface PendingDelivery {
  id: string;
  targetPeerId: string;
  targetPeerName: string;
  targetPeerPlatform: PlatformType;
  items: SelectedFileItem[];
  files: TransferFileMeta[];
  totalBytes: number;
  status: 'waiting-for-device' | 'retrying';
  reason: string;
  createdAt: number;
  lastAttemptAt: number;
}

export interface IncomingTransferOffer {
  transferId: string;
  senderId: string;
  senderName: string;
  senderPlatform: PlatformType;
  senderPaired: boolean;
  senderTrusted: boolean;
  files: TransferFileMeta[];
  totalBytes: number;
  receivedAt: number;
}

export interface TransferHistoryEntry {
  id: string;
  direction: TransferDirection;
  peerName: string;
  peerPlatform: PlatformType;
  files: Array<{
    id: string;
    name: string;
    extension: string;
    size: number;
    mimeType: string;
    category: FileCategory;
    savedName?: string;
    hasStoredBlob?: boolean;
  }>;
  totalBytes: number;
  status: 'completed' | 'failed' | 'cancelled' | 'declined';
  timestamp: number;
  durationMs: number;
  transportMode: TransportMode;
  saveLocation?: string;
  errorMessage?: string;
}

export interface QuickShareSettings {
  deviceName: string;
  theme: ThemePreference;
  discoverable: boolean;
  autoAcceptFromPaired: boolean;
  receivingMode: ReceivingMode;
  backgroundReceivingEnabled: boolean;
  notificationsEnabled: boolean;
  preferDirectP2P: boolean;
  bluetoothDiscoveryEnabled: boolean;
}

export type ActiveTab = 'home' | 'received' | 'pair' | 'transfers' | 'downloads' | 'settings';
