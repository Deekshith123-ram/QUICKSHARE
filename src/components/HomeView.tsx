import { useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Bluetooth,
  Check,
  ChevronRight,
  Clock,
  Copy,
  Download,
  FolderPlus,
  Info,
  Plus,
  QrCode,
  RefreshCw,
  RotateCcw,
  Send,
  Smartphone,
  Trash2,
  Unplug,
  Upload,
  X,
} from 'lucide-react';
import type {
  ActiveTab,
  ActiveTransfer,
  BluetoothStatus,
  DiscoverabilityState,
  IncomingTransferOffer,
  PeerDevice,
  PendingDelivery,
  PlatformType,
  QuickShareError,
  ReceivingMode,
  SelectedFileItem,
  TransferHistoryEntry,
  TrustedDeviceRecord,
} from '../types/quickshare';
import {
  formatBytes,
  formatPairingCode,
  formatTimestamp,
  isDirectoryPickerSupported,
  toSelectedFileItem,
} from '../utils/fileHelpers';
import { FileCategoryIcon, PlatformIcon } from './DeviceIcon';
import { QrCodeDisplay } from './QrCodeDisplay';
import { TransferProgressCard } from './TransferProgressCard';

interface HomeViewProps {
  deviceName: string;
  platform: PlatformType;
  discoverabilityState: DiscoverabilityState;
  bluetoothStatus: BluetoothStatus;
  bluetoothDetail: string;
  isScanning: boolean;
  pairingCode: string;
  discoverable: boolean;
  receivingMode: ReceivingMode;
  backgroundReceivingEnabled: boolean;
  peers: PeerDevice[];
  connectedPeers: PeerDevice[];
  trustedDevices: TrustedDeviceRecord[];
  selectedFiles: SelectedFileItem[];
  selectedRecipientId: string | null;
  activeTransfers: ActiveTransfer[];
  pendingDeliveries: PendingDelivery[];
  incomingOffers: IncomingTransferOffer[];
  history: TransferHistoryEntry[];
  saveDirectoryName: string;
  connectionError: QuickShareError | null;
  onDismissConnectionError: () => void;
  onScanNearby: () => void;
  onScanBluetooth: () => Promise<void>;
  onToggleDiscoverable: (next: boolean) => void;
  onConnectPeer: (peerId: string) => void;
  onDisconnectPeer: (peerId: string) => void;
  onAddFiles: (items: SelectedFileItem[]) => void;
  onRemoveFile: (fileId: string) => void;
  onClearFiles: () => void;
  onSelectRecipient: (peerId: string | null) => void;
  onSendFiles: (peer: PeerDevice) => void;
  onQueuePendingDelivery: (target: { id: string; name: string; platform: PlatformType }) => void;
  onRetryPendingDelivery: (id: string) => void;
  onCancelPendingDelivery: (id: string) => void;
  onCancelTransfer: (transferId: string) => void;
  onPauseTransfer: (transferId: string) => void;
  onResumeTransfer: (transferId: string) => void;
  onRetryTransfer: (transferId: string) => void;
  onDismissTransfer: (transferId: string) => void;
  onOpenOffer: (offer: IncomingTransferOffer) => void;
  onChooseSaveDirectory: () => Promise<string | null>;
  onNavigateTab: (tab: ActiveTab) => void;
  androidApkUrl?: string;
  isNativeApp?: boolean;
  isAndroidBrowser?: boolean;
}

function getDiscoverabilityLabel(state: DiscoverabilityState): { label: string; tone: string } {
  switch (state) {
    case 'discoverable':
      return { label: 'Discoverable', tone: 'text-[#0D6E6E] dark:text-[#2DD4BF]' };
    case 'searching':
      return { label: 'Searching for devices', tone: 'text-amber-700 dark:text-amber-400' };
    case 'available':
      return { label: 'Available for connection', tone: 'text-[#0D6E6E] dark:text-[#2DD4BF]' };
    case 'connected':
      return { label: 'Connected', tone: 'text-emerald-700 dark:text-emerald-400' };
    case 'unavailable':
      return { label: 'Temporarily unavailable', tone: 'text-red-600 dark:text-red-400' };
    case 'disabled':
      return { label: 'Discovery disabled', tone: 'text-slate-500 dark:text-slate-400' };
  }
}

function getBluetoothLabel(status: BluetoothStatus): string {
  switch (status) {
    case 'available':
      return 'Bluetooth LE Ready';
    case 'scanning':
      return 'Scanning BLE';
    case 'disabled':
      return 'Bluetooth Off';
    case 'permission-denied':
      return 'Bluetooth Permission Denied';
    case 'unsupported':
      return 'Browser BLE Unavailable';
  }
}

export function HomeView({
  deviceName,
  platform,
  discoverabilityState,
  bluetoothStatus,
  bluetoothDetail,
  isScanning,
  pairingCode,
  discoverable,
  receivingMode,
  backgroundReceivingEnabled,
  peers,
  connectedPeers,
  trustedDevices,
  selectedFiles,
  selectedRecipientId,
  activeTransfers,
  pendingDeliveries,
  incomingOffers,
  history,
  saveDirectoryName,
  connectionError,
  onDismissConnectionError,
  onScanNearby,
  onScanBluetooth,
  onToggleDiscoverable,
  onConnectPeer,
  onDisconnectPeer,
  onAddFiles,
  onRemoveFile,
  onClearFiles,
  onSelectRecipient,
  onSendFiles,
  onQueuePendingDelivery,
  onRetryPendingDelivery,
  onCancelPendingDelivery,
  onCancelTransfer,
  onPauseTransfer,
  onResumeTransfer,
  onRetryTransfer,
  onDismissTransfer,
  onOpenOffer,
  onChooseSaveDirectory,
  onNavigateTab,
  androidApkUrl,
  isNativeApp = false,
  isAndroidBrowser = false,
}: HomeViewProps) {
  const [mode, setMode] = useState<'send' | 'receive'>('send');
  const [isDragging, setIsDragging] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [showAndroidGuide, setShowAndroidGuide] = useState(isAndroidBrowser);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);

  const totalSelectedBytes = selectedFiles.reduce((sum, f) => sum + f.size, 0);
  const selectedRecipient =
    peers.find((p) => p.id === selectedRecipientId) ||
    connectedPeers[0] ||
    (peers.length === 1 ? peers[0] : null);

  const offlineTrustedDevices = trustedDevices.filter(
    (td) => !peers.some((p) => p.id === td.id)
  );

  const discoverabilityInfo = getDiscoverabilityLabel(discoverabilityState);
  const receivingRuleText =
    receivingMode === 'trusted-auto'
      ? 'Auto-accept from trusted devices'
      : receivingMode === 'trusted-only'
      ? 'Trusted devices only'
      : 'Ask before accepting';

  const handleFilesAdded = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const items = Array.from(fileList).map(toSelectedFileItem);
    onAddFiles(items);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (mode !== 'send') setMode('send');
    handleFilesAdded(e.dataTransfer.files);
  };

  const pairingUrl =
    typeof window !== 'undefined' && pairingCode
      ? `${window.location.origin}/?pair=${pairingCode}`
      : '';

  const copyPairingCode = async () => {
    if (!pairingCode) return;
    try {
      await navigator.clipboard.writeText(pairingCode);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Workspace Header + Send/Receive Mode Switch */}
      <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-200 dark:border-[#212936]">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Universal Nearby Sharing
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Discover nearby Android, iPhone, Windows, and Mac devices and transfer files directly.
          </p>
        </div>

        <div
          className="inline-flex p-1 rounded-xl bg-slate-200/70 dark:bg-[#1A212C] self-start sm:self-auto shrink-0"
          role="tablist"
          aria-label="Share mode"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'send'}
            onClick={() => setMode('send')}
            className={`min-h-[40px] px-4 rounded-lg text-sm font-semibold flex items-center gap-2 transition-colors whitespace-nowrap ${
              mode === 'send'
                ? 'bg-white dark:bg-[#131820] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <ArrowUpRight className="w-4 h-4 text-[#0D6E6E] dark:text-[#2DD4BF]" aria-hidden="true" />
            <span>Send Files</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={mode === 'receive'}
            onClick={() => setMode('receive')}
            className={`min-h-[40px] px-4 rounded-lg text-sm font-semibold flex items-center gap-2 transition-colors whitespace-nowrap ${
              mode === 'receive'
                ? 'bg-white dark:bg-[#131820] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <ArrowDownLeft className="w-4 h-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
            <span>Receive Files</span>
            {incomingOffers.length > 0 ? (
              <span className="font-mono text-xs tabular-nums font-bold text-blue-600 dark:text-blue-400">
                {incomingOffers.length}
              </span>
            ) : null}
          </button>
        </div>
      </section>

      {/* My Device & Discoverability Bar */}
      <section
        aria-label="My Device"
        className="rounded-2xl border border-slate-200 dark:border-[#212936] bg-white dark:bg-[#131820] p-4 sm:p-5"
      >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start sm:items-center gap-3.5 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-slate-100 dark:bg-[#1A212C] flex items-center justify-center text-slate-700 dark:text-slate-200 shrink-0">
              <PlatformIcon platform={platform} className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">My Device</p>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5">
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {deviceName}
                </h2>
                <span aria-hidden="true" className="text-slate-400">·</span>
                <span className="text-xs text-slate-600 dark:text-slate-300">{platform}</span>
                <span aria-hidden="true" className="text-slate-400">·</span>
                <span className={`text-xs font-semibold ${discoverabilityInfo.tone}`}>
                  {discoverabilityInfo.label}
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {discoverable
                  ? `Background receiving ${backgroundReceivingEnabled ? 'active' : 'off'} · ${receivingRuleText}`
                  : 'Discovery is off. Other nearby devices cannot see this device until you turn it back on.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <div
              title={bluetoothDetail}
              className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300"
            >
              <Bluetooth
                className={`w-4 h-4 ${
                  bluetoothStatus === 'available' || bluetoothStatus === 'scanning'
                    ? 'text-blue-600 dark:text-blue-400'
                    : 'text-slate-400'
                }`}
                aria-hidden="true"
              />
              <span>{getBluetoothLabel(bluetoothStatus)}</span>
            </div>

            <div className="h-4 w-px bg-slate-200 dark:bg-[#2A3444] hidden sm:block" aria-hidden="true" />

            <label className="inline-flex items-center gap-2.5 cursor-pointer select-none">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap">
                Make My Device Discoverable
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={discoverable}
                aria-label="Nearby Sharing Make My Device Discoverable"
                onClick={() => onToggleDiscoverable(!discoverable)}
                className={`relative w-11 h-6 rounded-full transition-colors ${
                  discoverable ? 'bg-[#0D6E6E] dark:bg-[#14B8A6]' : 'bg-slate-300 dark:bg-slate-700'
                }`}
              >
                <span
                  className={`block w-4 h-4 rounded-full bg-white transition-transform ${
                    discoverable ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </label>
          </div>
        </div>
      </section>

      {/* Download Android App Banner (Web browsers, especially Android Chrome) */}
      {!isNativeApp && androidApkUrl ? (
        <section
          aria-label="Download Android App"
          className="rounded-2xl border border-[#0D6E6E]/25 dark:border-[#14B8A6]/30 bg-white dark:bg-[#131820] p-4 sm:p-5"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3.5 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-[#0D6E6E]/10 dark:bg-[#14B8A6]/15 text-[#0D6E6E] dark:text-[#2DD4BF] flex items-center justify-center shrink-0 mt-0.5">
                <Smartphone className="w-5 h-5" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  QuickShare for Android
                </h2>
                <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  {isAndroidBrowser
                    ? 'Download the native Android APK (QuickShare-debug.apk) for background receiving and Bluetooth LE nearby discovery.'
                    : 'Get the native Android APK (QuickShare-debug.apk) to install directly on your Android phone.'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => setShowAndroidGuide((v) => !v)}
                className="min-h-[40px] px-3.5 rounded-xl border border-slate-200 dark:border-[#2A3444] text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#1A212C] transition-colors whitespace-nowrap"
              >
                {showAndroidGuide ? 'Hide guide' : 'Install guide'}
              </button>
              <a
                href={androidApkUrl}
                download="QuickShare-debug.apk"
                target={androidApkUrl.startsWith('http') ? '_blank' : undefined}
                rel={androidApkUrl.startsWith('http') ? 'noopener noreferrer' : undefined}
                className="min-h-[40px] px-4 rounded-xl bg-[#0D6E6E] hover:bg-[#0A5858] dark:bg-[#14B8A6] dark:hover:bg-[#2DD4BF] text-white dark:text-[#0B0E13] text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
              >
                <Download className="w-4 h-4" aria-hidden="true" />
                <span>Download Android App</span>
              </a>
            </div>
          </div>

          {showAndroidGuide || isAndroidBrowser ? (
            <ol className="mt-3.5 pt-3.5 border-t border-slate-100 dark:border-[#1E2633] grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs text-slate-600 dark:text-slate-300">
              <li className="rounded-lg bg-slate-50 dark:bg-[#0B0E13]/60 px-3 py-2">
                <span className="font-semibold text-slate-900 dark:text-slate-100">1. Download APK:</span> Tap{' '}
                <span className="font-medium">Download Android App</span> to save{' '}
                <code className="font-mono text-[11px]">QuickShare-debug.apk</code>.
              </li>
              <li className="rounded-lg bg-slate-50 dark:bg-[#0B0E13]/60 px-3 py-2">
                <span className="font-semibold text-slate-900 dark:text-slate-100">2. Open file:</span> Tap{' '}
                <code className="font-mono text-[11px]">QuickShare-debug.apk</code> in Chrome Downloads or Files.
              </li>
              <li className="rounded-lg bg-slate-50 dark:bg-[#0B0E13]/60 px-3 py-2">
                <span className="font-semibold text-slate-900 dark:text-slate-100">3. Allow &amp; install:</span>{' '}
                Enable <span className="font-medium">Install unknown apps</span> if prompted, then tap Install.
              </li>
            </ol>
          ) : null}
        </section>
      ) : null}

      {/* Connection Status & Error Recovery Banner */}
      {connectionError ? (
        <section
          role="alert"
          className={`rounded-2xl border p-4 sm:p-5 flex items-start justify-between gap-4 ${
            connectionError.severity === 'error'
              ? 'border-red-200 dark:border-red-900/60 bg-red-50/70 dark:bg-red-950/25 text-red-900 dark:text-red-200'
              : connectionError.severity === 'warning'
              ? 'border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/25 text-amber-900 dark:text-amber-200'
              : 'border-slate-200 dark:border-[#2A3444] bg-white dark:bg-[#131820] text-slate-800 dark:text-slate-200'
          }`}
        >
          <div className="flex items-start gap-3 min-w-0">
            {connectionError.severity === 'info' ? (
              <Info className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" aria-hidden="true" />
            ) : (
              <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
            )}
            <div className="min-w-0">
              <h3 className="text-sm font-semibold">{connectionError.title}</h3>
              <p className="text-xs mt-1 opacity-90">{connectionError.message}</p>
              {connectionError.recoverySteps.length > 0 ? (
                <ul className="mt-2 space-y-1 text-xs opacity-85 list-disc list-inside">
                  {connectionError.recoverySteps.map((step, i) => (
                    <li key={i}>{step}</li>
                  ))}
                </ul>
              ) : null}
            </div>
          </div>
          <button
            type="button"
            onClick={onDismissConnectionError}
            aria-label="Dismiss status message"
            className="min-h-[36px] min-w-[36px] rounded-lg flex items-center justify-center hover:bg-black/5 dark:hover:bg-white/10 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </section>
      ) : null}

      {/* Connected Devices Strip */}
      {connectedPeers.length > 0 ? (
        <section
          aria-label="Connected Devices"
          className="rounded-2xl border border-slate-200 dark:border-[#212936] bg-white dark:bg-[#131820] overflow-hidden"
        >
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-[#212936] flex items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Connected Devices
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Ready for bidirectional file transfer
              </p>
            </div>
            <span className="text-xs font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
              {connectedPeers.length} connected
            </span>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-[#1E2633]">
            {connectedPeers.map((peer) => (
              <div
                key={peer.id}
                className="px-5 py-3 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-lg bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
                    <PlatformIcon platform={peer.platform} className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {peer.name}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {peer.platform} · Connected{peer.trusted ? ' · Trusted' : ''}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      onSelectRecipient(peer.id);
                      if (selectedFiles.length > 0) {
                        onSendFiles(peer);
                      } else {
                        setMode('send');
                        fileInputRef.current?.click();
                      }
                    }}
                    className="min-h-[38px] px-3.5 rounded-lg bg-[#0D6E6E] hover:bg-[#0A5858] dark:bg-[#14B8A6] dark:hover:bg-[#2DD4BF] text-white dark:text-[#0B0E13] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                  >
                    <Send className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{selectedFiles.length > 0 ? 'Send selected' : 'Send files'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDisconnectPeer(peer.id)}
                    className="min-h-[38px] px-3 rounded-lg border border-slate-200 dark:border-[#2A3444] text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#1A212C] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                  >
                    <Unplug className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Disconnect</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {/* Active Transfers Queue */}
      {activeTransfers.length > 0 ? (
        <section className="space-y-3" aria-label="Active transfers">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Active Transfers
            </h2>
            <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {activeTransfers.length} {activeTransfers.length === 1 ? 'session' : 'sessions'}
            </span>
          </div>
          <div className="space-y-3">
            {activeTransfers.map((transfer) => (
              <TransferProgressCard
                key={transfer.transferId}
                transfer={transfer}
                onCancel={onCancelTransfer}
                onPause={onPauseTransfer}
                onResume={onResumeTransfer}
                onRetry={onRetryTransfer}
                onDismiss={onDismissTransfer}
              />
            ))}
          </div>
        </section>
      ) : null}

      {/* Pending Deliveries (Waiting for offline / unreachable device) */}
      {pendingDeliveries.length > 0 ? (
        <section
          aria-label="Pending Deliveries"
          className="rounded-2xl border border-amber-200 dark:border-amber-900/50 bg-white dark:bg-[#131820] overflow-hidden"
        >
          <div className="px-5 py-3.5 border-b border-amber-100 dark:border-amber-900/30 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Pending Deliveries
              </h2>
            </div>
            <span className="text-xs font-mono tabular-nums text-amber-700 dark:text-amber-400 font-medium">
              {pendingDeliveries.length} waiting
            </span>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-[#1E2633]">
            {pendingDeliveries.map((pending) => (
              <div
                key={pending.id}
                className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-lg bg-amber-500/10 text-amber-700 dark:text-amber-400 flex items-center justify-center shrink-0 mt-0.5">
                    <PlatformIcon platform={pending.targetPeerPlatform} className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {pending.targetPeerName} · {pending.files.length}{' '}
                      {pending.files.length === 1 ? 'file' : 'files'}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      <span className="font-medium text-amber-700 dark:text-amber-400">
                        Waiting for device
                      </span>{' '}
                      · <span className="font-mono tabular-nums">{formatBytes(pending.totalBytes)}</span> ·{' '}
                      {pending.reason}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onRetryPendingDelivery(pending.id)}
                    className="min-h-[36px] px-3 rounded-lg border border-slate-200 dark:border-[#2A3444] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1A212C] inline-flex items-center gap-1.5"
                  >
                    <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Retry now</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onCancelPendingDelivery(pending.id)}
                    className="min-h-[36px] px-3 rounded-lg border border-slate-200 dark:border-[#2A3444] text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {/* Main Split Workspace: Send/Receive + Nearby Devices & Recent Transfers */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 space-y-5">
          {mode === 'send' ? (
            <section className="rounded-2xl border border-slate-200 dark:border-[#212936] bg-white dark:bg-[#131820] p-5 sm:p-6">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    Select files to send
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Works across Android, iPhone, Windows, and Mac with original filenames preserved.
                  </p>
                </div>

                {selectedFiles.length > 0 ? (
                  <button
                    type="button"
                    onClick={onClearFiles}
                    className="min-h-[36px] px-2.5 rounded-lg text-xs font-medium text-slate-500 hover:text-red-600 dark:text-slate-400 dark:hover:text-red-400 hover:bg-slate-100 dark:hover:bg-[#1A212C] transition-colors whitespace-nowrap"
                  >
                    Clear all
                  </button>
                ) : null}
              </div>

              <input
                ref={fileInputRef}
                type="file"
                multiple
                className="hidden"
                onChange={(e) => {
                  handleFilesAdded(e.target.files);
                  e.target.value = '';
                }}
              />
              <input
                ref={folderInputRef}
                type="file"
                multiple
                webkitdirectory=""
                className="hidden"
                onChange={(e) => {
                  handleFilesAdded(e.target.files);
                  e.target.value = '';
                }}
              />

              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDrop}
                className={`mt-4 rounded-xl border border-dashed transition-colors p-6 text-center ${
                  isDragging
                    ? 'border-[#0D6E6E] bg-[#0D6E6E]/5 dark:border-[#14B8A6] dark:bg-[#14B8A6]/10'
                    : 'border-slate-300 dark:border-[#2A3444] bg-slate-50/70 dark:bg-[#0F141B]'
                }`}
              >
                <div className="w-11 h-11 rounded-xl bg-white dark:bg-[#1A212C] border border-slate-200 dark:border-[#2A3444] mx-auto flex items-center justify-center text-[#0D6E6E] dark:text-[#2DD4BF]">
                  <Upload className="w-5 h-5" aria-hidden="true" />
                </div>
                <p className="mt-3 text-sm font-medium text-slate-900 dark:text-slate-100">
                  Drag and drop files here, or choose from this device
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Images, videos, audio, PDFs, documents, ZIP archives, applications, and any file type
                </p>

                <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="min-h-[42px] px-4 rounded-xl bg-[#0D6E6E] hover:bg-[#0A5858] dark:bg-[#14B8A6] dark:hover:bg-[#2DD4BF] text-white dark:text-[#0B0E13] text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap"
                  >
                    <Plus className="w-4 h-4" aria-hidden="true" />
                    <span>Choose files</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => folderInputRef.current?.click()}
                    className="min-h-[42px] px-4 rounded-xl border border-slate-200 dark:border-[#2A3444] bg-white dark:bg-[#131820] text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1A212C] inline-flex items-center gap-2 transition-colors whitespace-nowrap"
                  >
                    <FolderPlus className="w-4 h-4" aria-hidden="true" />
                    <span>Add folder</span>
                  </button>
                </div>
              </div>

              {selectedFiles.length > 0 ? (
                <div className="mt-5">
                  <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 mb-2">
                    <span className="font-medium text-slate-700 dark:text-slate-300">
                      Selected ({selectedFiles.length} {selectedFiles.length === 1 ? 'file' : 'files'})
                    </span>
                    <span className="font-mono tabular-nums font-medium">
                      Total {formatBytes(totalSelectedBytes)}
                    </span>
                  </div>

                  <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-[#1E2633] rounded-xl border border-slate-200 dark:border-[#212936]">
                    {selectedFiles.map((item) => (
                      <div key={item.id} className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          {item.previewUrl ? (
                            <img
                              src={item.previewUrl}
                              alt={item.name}
                              className="w-9 h-9 rounded-lg object-cover border border-slate-200 dark:border-[#2A3444] shrink-0"
                            />
                          ) : (
                            <div className="w-9 h-9 rounded-lg bg-slate-100 dark:bg-[#1A212C] flex items-center justify-center text-slate-600 dark:text-slate-300 shrink-0">
                              <FileCategoryIcon category={item.category} className="w-4 h-4" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                              {item.relativePath || item.name}
                            </p>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              {item.extension ? `.${item.extension}` : 'File'} ·{' '}
                              <span className="font-mono tabular-nums">{formatBytes(item.size)}</span>
                            </p>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => onRemoveFile(item.id)}
                          aria-label={`Remove ${item.name}`}
                          className="min-h-[36px] min-w-[36px] rounded-lg text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-slate-100 dark:hover:bg-[#1A212C] flex items-center justify-center shrink-0 transition-colors"
                        >
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                        </button>
                      </div>
                    ))}
                  </div>

                  <div className="mt-4 pt-4 border-t border-slate-100 dark:border-[#1E2633] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    {selectedRecipient ? (
                      <div className="text-xs text-slate-600 dark:text-slate-300">
                        <span>Destination: </span>
                        <span className="font-semibold text-slate-900 dark:text-slate-100">
                          {selectedRecipient.name}
                        </span>
                        <span className="text-slate-500 dark:text-slate-400"> ({selectedRecipient.platform})</span>
                      </div>
                    ) : (
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Connect or select a nearby device to send.
                      </p>
                    )}

                    {selectedRecipient ? (
                      <button
                        type="button"
                        onClick={() => onSendFiles(selectedRecipient)}
                        className="min-h-[44px] px-5 rounded-xl bg-[#0D6E6E] hover:bg-[#0A5858] dark:bg-[#14B8A6] dark:hover:bg-[#2DD4BF] text-white dark:text-[#0B0E13] text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                      >
                        <Send className="w-4 h-4" aria-hidden="true" />
                        <span>Send to {selectedRecipient.name}</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onNavigateTab('pair')}
                        className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-[#2A3444] text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1A212C] inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                      >
                        <QrCode className="w-4 h-4" aria-hidden="true" />
                        <span>Pair a device</span>
                      </button>
                    )}
                  </div>
                </div>
              ) : null}
            </section>
          ) : (
            <section className="rounded-2xl border border-slate-200 dark:border-[#212936] bg-white dark:bg-[#131820] p-5 sm:p-6">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Receive files on this device
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Nearby senders can tap Connect on {deviceName}, scan this QR code, or enter the 6-digit code.
                </p>
              </div>

              <div className="mt-5 flex flex-col sm:flex-row items-center gap-6">
                <QrCodeDisplay value={pairingUrl} size={156} />

                <div className="flex-1 w-full text-center sm:text-left">
                  <p className="text-xs text-slate-500 dark:text-slate-400">Temporary pairing code</p>
                  <div className="mt-1 flex items-center justify-center sm:justify-start gap-2.5">
                    <span className="text-3xl font-mono font-semibold tracking-wider tabular-nums text-slate-900 dark:text-slate-100">
                      {pairingCode ? formatPairingCode(pairingCode) : '--- ---'}
                    </span>
                    <button
                      type="button"
                      onClick={() => void copyPairingCode()}
                      aria-label="Copy pairing code"
                      className="min-h-[36px] min-w-[36px] rounded-lg border border-slate-200 dark:border-[#2A3444] flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#1A212C]"
                    >
                      {copiedCode ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                    </button>
                  </div>

                  <div className="mt-4 pt-4 border-t border-slate-100 dark:border-[#1E2633] text-xs text-slate-600 dark:text-slate-400">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span>Save destination: </span>
                        <span className="font-medium text-slate-900 dark:text-slate-200">{saveDirectoryName}</span>
                      </div>
                      {isDirectoryPickerSupported() ? (
                        <button
                          type="button"
                          onClick={() => void onChooseSaveDirectory()}
                          className="font-medium text-[#0D6E6E] dark:text-[#2DD4BF] hover:underline"
                        >
                          Change folder
                        </button>
                      ) : null}
                    </div>
                  </div>
                </div>
              </div>

              {incomingOffers.length > 0 ? (
                <div className="mt-5 pt-5 border-t border-slate-100 dark:border-[#1E2633] space-y-2.5">
                  <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                    Pending incoming transfers
                  </p>
                  {incomingOffers.map((offer) => (
                    <div
                      key={offer.transferId}
                      className="p-3.5 rounded-xl border border-slate-200 dark:border-[#2A3444] bg-slate-50 dark:bg-[#0F141B] flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                          {offer.senderName} · {offer.files.length} {offer.files.length === 1 ? 'file' : 'files'}
                        </p>
                        <p className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          {formatBytes(offer.totalBytes)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onOpenOffer(offer)}
                        className="min-h-[38px] px-3.5 rounded-lg bg-[#0D6E6E] hover:bg-[#0A5858] dark:bg-[#14B8A6] dark:hover:bg-[#2DD4BF] text-white dark:text-[#0B0E13] text-xs font-semibold shrink-0"
                      >
                        Review
                      </button>
                    </div>
                  ))}
                </div>
              ) : null}
            </section>
          )}
        </div>

        {/* Nearby Devices & Recent Transfers Column (5 cols) */}
        <div className="lg:col-span-5 space-y-5">
          <section
            aria-label="Nearby Devices"
            className="rounded-2xl border border-slate-200 dark:border-[#212936] bg-white dark:bg-[#131820] overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 dark:border-[#212936] flex items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Nearby Devices
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {isScanning
                    ? 'Searching for nearby QuickShare devices'
                    : peers.length === 0
                    ? 'No nearby devices discovered'
                    : `${peers.length} ${peers.length === 1 ? 'device' : 'devices'} available`}
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => void onScanBluetooth()}
                  title={bluetoothDetail}
                  className="min-h-[38px] px-2.5 rounded-lg border border-slate-200 dark:border-[#2A3444] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1A212C] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  <Bluetooth className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                  <span>BLE Scan</span>
                </button>
                <button
                  type="button"
                  onClick={onScanNearby}
                  aria-label="Refresh nearby devices"
                  className="min-h-[38px] min-w-[38px] rounded-lg border border-slate-200 dark:border-[#2A3444] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#1A212C] flex items-center justify-center transition-colors shrink-0"
                >
                  <RefreshCw className={`w-4 h-4 ${isScanning ? 'animate-spin' : ''}`} aria-hidden="true" />
                </button>
              </div>
            </div>

            {peers.length === 0 ? (
              <div className="p-6 text-center">
                <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                  No nearby devices found
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  Open QuickShare on an Android, iPhone, Windows, or Mac device with Nearby Discovery enabled, or pair
                  with a QR code.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigateTab('pair')}
                  className="mt-4 min-h-[40px] px-4 rounded-xl border border-slate-200 dark:border-[#2A3444] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1A212C] inline-flex items-center gap-2 transition-colors"
                >
                  <QrCode className="w-4 h-4" aria-hidden="true" />
                  <span>Pair via QR or 6-Digit Code</span>
                </button>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-[#1E2633]">
                {peers.map((peer) => {
                  const isSelected = selectedRecipient?.id === peer.id;
                  const statusLabel =
                    peer.connectionStatus === 'connected'
                      ? 'Connected'
                      : peer.connectionStatus === 'connecting'
                      ? 'Connecting'
                      : 'Available';

                  return (
                    <div
                      key={peer.id}
                      onClick={() => onSelectRecipient(peer.id)}
                      className={`px-5 py-3.5 flex items-center justify-between gap-3 cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-[#0D6E6E]/6 dark:bg-[#14B8A6]/10'
                          : 'hover:bg-slate-50 dark:hover:bg-[#1A212C]/70'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-[#1A212C] flex items-center justify-center text-slate-700 dark:text-slate-200 shrink-0">
                          <PlatformIcon platform={peer.platform} className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {peer.name}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            {peer.platform} ·{' '}
                            <span
                              className={
                                peer.connectionStatus === 'connected'
                                  ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                                  : peer.connectionStatus === 'connecting'
                                  ? 'text-amber-700 dark:text-amber-400 font-medium'
                                  : ''
                              }
                            >
                              {statusLabel}
                            </span>
                            {typeof peer.signalStrength === 'number' ? ` · ${peer.signalStrength} dBm` : ''}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {peer.connectionStatus === 'connected' ? (
                          selectedFiles.length > 0 ? (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onSelectRecipient(peer.id);
                                onSendFiles(peer);
                              }}
                              className="min-h-[38px] px-3 rounded-lg bg-[#0D6E6E] hover:bg-[#0A5858] dark:bg-[#14B8A6] dark:hover:bg-[#2DD4BF] text-white dark:text-[#0B0E13] text-xs font-semibold inline-flex items-center gap-1.5"
                            >
                              <Send className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Send</span>
                            </button>
                          ) : (
                            <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                              Ready
                            </span>
                          )
                        ) : peer.connectionStatus === 'connecting' ? (
                          <span className="text-xs font-medium text-amber-700 dark:text-amber-400">
                            Connecting...
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onConnectPeer(peer.id);
                            }}
                            className="min-h-[38px] px-3.5 rounded-lg border border-slate-200 dark:border-[#2A3444] bg-white dark:bg-[#131820] text-xs font-semibold text-slate-800 dark:text-slate-100 hover:border-[#0D6E6E] dark:hover:border-[#14B8A6] transition-colors"
                          >
                            Connect
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {offlineTrustedDevices.length > 0 ? (
              <div className="border-t border-slate-200 dark:border-[#212936] bg-slate-50/60 dark:bg-[#0F141B]">
                <div className="px-5 py-2.5 border-b border-slate-200/70 dark:border-[#1E2633]">
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Offline Trusted Devices
                  </p>
                </div>
                <div className="divide-y divide-slate-100 dark:divide-[#1E2633]">
                  {offlineTrustedDevices.map((td) => (
                    <div key={td.id} className="px-5 py-3 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-lg bg-white dark:bg-[#131820] border border-slate-200 dark:border-[#212936] flex items-center justify-center text-slate-500 dark:text-slate-400 shrink-0">
                          <PlatformIcon platform={td.platform} className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-800 dark:text-slate-200 truncate">
                            {td.name}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            {td.platform} · Offline
                          </p>
                        </div>
                      </div>
                      {selectedFiles.length > 0 ? (
                        <button
                          type="button"
                          onClick={() => onQueuePendingDelivery({ id: td.id, name: td.name, platform: td.platform })}
                          className="min-h-[36px] px-3 rounded-lg border border-slate-200 dark:border-[#2A3444] bg-white dark:bg-[#131820] text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-[#0D6E6E] dark:hover:border-[#14B8A6] inline-flex items-center gap-1.5 whitespace-nowrap"
                        >
                          <Clock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                          <span>Queue delivery</span>
                        </button>
                      ) : (
                        <span className="text-xs text-slate-400">Unreachable</span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </section>

          {/* Recent Transfers Summary */}
          <section className="rounded-2xl border border-slate-200 dark:border-[#212936] bg-white dark:bg-[#131820] overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-[#212936] flex items-center justify-between gap-3">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Recent Transfers
              </h2>
              <button
                type="button"
                onClick={() => onNavigateTab('transfers')}
                className="text-xs font-medium text-[#0D6E6E] dark:text-[#2DD4BF] hover:underline inline-flex items-center gap-0.5 whitespace-nowrap"
              >
                <span>View all</span>
                <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>

            {history.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                Completed and failed transfers will appear here.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-[#1E2633]">
                {history.slice(0, 4).map((entry) => {
                  const first = entry.files[0];
                  const title =
                    entry.files.length === 1
                      ? first?.savedName || first?.name || 'File'
                      : `${entry.files.length} files`;
                  return (
                    <div key={entry.id} className="px-5 py-3 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-[#1A212C] flex items-center justify-center text-slate-600 dark:text-slate-300 shrink-0">
                          {entry.direction === 'send' ? (
                            <ArrowUpRight className="w-4 h-4 text-[#0D6E6E] dark:text-[#2DD4BF]" aria-hidden="true" />
                          ) : (
                            <ArrowDownLeft className="w-4 h-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                            {title}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                            {entry.direction === 'send' ? 'To' : 'From'} {entry.peerName} · {entry.status}
                          </p>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="text-xs font-mono tabular-nums text-slate-700 dark:text-slate-300">
                          {formatBytes(entry.totalBytes)}
                        </p>
                        <p className="text-[11px] text-slate-400 tabular-nums">
                          {formatTimestamp(entry.timestamp)}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
