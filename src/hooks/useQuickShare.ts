import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  ActiveTransfer,
  BluetoothStatus,
  ConnectionMethod,
  DiscoverabilityState,
  DiscoveryState,
  IncomingTransferOffer,
  PeerDevice,
  PlatformType,
  PendingDelivery,
  QuickShareError,
  QuickShareSettings,
  SelectedFileItem,
  TransferFileMeta,
  TransferHistoryEntry,
  TransportMode,
  TrustedDeviceRecord,
} from '../types/quickshare';
import {
  checkBluetoothStatus,
  getNativeBridge,
  scanQuickShareBleDevice,
} from '../utils/bluetooth';
import {
  detectPlatform,
  DirectoryHandleLike,
  formatBytes,
  listDirectoryFilenames,
  pickSaveDirectory,
  registerQuickShareServiceWorker,
  requestOSNotificationPermission,
  resolveUniqueFilename,
  sendOSNotification,
  triggerBrowserDownload,
} from '../utils/fileHelpers';
import {
  checkNativeNotificationPermission,
  initNativeBridge,
  saveFileNatively,
  startAndroidTransferForegroundService,
  stopAndroidTransferForegroundService,
} from '../utils/nativeBridge';
import {
  apiUrl,
  getApiBaseUrl,
  getDefaultSaveDestinationLabel,
  isGenuineNativeApp,
} from '../utils/nativeRuntime';
import {
  cacheReceivedBlob,
  clearCachedBlobs,
  getCachedBlob,
  getOrCreateDeviceId,
  loadHistory,
  loadReceivedFilenames,
  loadSettings,
  loadTrustedDevices,
  saveHistory,
  saveReceivedFilenames,
  saveSettings,
  saveTrustedDevices,
} from '../utils/storage';

const CHUNK_SIZE = 64 * 1024;

interface IncomingPairPrompt {
  id: string;
  name: string;
  platform: PlatformType;
}

interface ReceiveFileBuffer {
  meta: TransferFileMeta;
  uniqueName: string;
  chunks: Uint8Array[];
  bytesReceived: number;
  writable?: {
    write(data: BufferSource | Blob): Promise<void>;
    close(): Promise<void>;
    abort(): Promise<void>;
  };
  finalized: boolean;
}

interface ReceiveSession {
  transferId: string;
  senderId: string;
  senderName: string;
  senderPlatform: PlatformType;
  files: ReceiveFileBuffer[];
  totalBytes: number;
  bytesReceived: number;
  startedAt: number;
  lastSpeedTick: number;
  bytesSinceLastTick: number;
  speedBytesPerSec: number;
  transportMode: TransportMode;
  connectionMethod: ConnectionMethod;
  pc?: RTCPeerConnection;
  dc?: RTCDataChannel;
  cancelled: boolean;
}

interface SendControl {
  transferId: string;
  targetId: string;
  targetName: string;
  targetPlatform: PlatformType;
  items: SelectedFileItem[];
  metas: TransferFileMeta[];
  totalBytes: number;
  startedAt: number;
  paused: boolean;
  cancelled: boolean;
  transportMode: TransportMode;
  connectionMethod: ConnectionMethod;
  pc?: RTCPeerConnection;
  dc?: RTCDataChannel;
  resumeFromFileIndex: number;
  resumeFromOffset: number;
  bytesSentTotal: number;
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

function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function encodeChunkPacket(fileIndex: number, offset: number, payload: ArrayBuffer): ArrayBuffer {
  const packet = new ArrayBuffer(16 + payload.byteLength);
  const view = new DataView(packet);
  view.setUint32(0, fileIndex, true);
  view.setUint32(4, payload.byteLength, true);
  view.setFloat64(8, offset, true);
  new Uint8Array(packet, 16).set(new Uint8Array(payload));
  return packet;
}

function decodeChunkPacket(packet: ArrayBuffer): { fileIndex: number; offset: number; payload: Uint8Array } {
  const view = new DataView(packet);
  const fileIndex = view.getUint32(0, true);
  const length = view.getUint32(4, true);
  const offset = view.getFloat64(8, true);
  const payload = new Uint8Array(packet, 16, length);
  return { fileIndex, offset, payload };
}

async function detectWebRtcConnectionMethod(pc: RTCPeerConnection): Promise<ConnectionMethod> {
  try {
    const stats = await pc.getStats();
    for (const report of stats.values()) {
      if (report.type === 'candidate-pair' && report.state === 'succeeded') {
        const localId = report.localCandidateId;
        const local = stats.get(localId);
        if (local && local.candidateType === 'host') {
          return 'local-network';
        }
        return 'webrtc-p2p';
      }
    }
  } catch {
    // Fallback to generic WebRTC P2P label
  }
  return 'webrtc-p2p';
}

const DEFAULT_ICE_SERVERS: RTCIceServer[] = [
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
];

const SESSION_RECOVERY_KEY = 'quickshare.sessionRecovery';

interface SessionRecoveryState {
  pairingCode: string;
  pairedPeerIds: string[];
}

function loadSessionRecovery(): SessionRecoveryState {
  if (typeof sessionStorage === 'undefined') {
    return { pairingCode: '', pairedPeerIds: [] };
  }
  try {
    const raw = sessionStorage.getItem(SESSION_RECOVERY_KEY);
    if (!raw) return { pairingCode: '', pairedPeerIds: [] };
    const parsed = JSON.parse(raw) as Partial<SessionRecoveryState>;
    return {
      pairingCode: typeof parsed.pairingCode === 'string' ? parsed.pairingCode : '',
      pairedPeerIds: Array.isArray(parsed.pairedPeerIds)
        ? parsed.pairedPeerIds.filter((id): id is string => typeof id === 'string')
        : [],
    };
  } catch {
    return { pairingCode: '', pairedPeerIds: [] };
  }
}

function saveSessionRecovery(state: SessionRecoveryState): void {
  if (typeof sessionStorage === 'undefined') return;
  try {
    sessionStorage.setItem(SESSION_RECOVERY_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

export function useQuickShare() {
  const deviceId = useMemo(() => getOrCreateDeviceId(), []);
  const platform = useMemo(() => detectPlatform(), []);

  const [settings, setSettings] = useState<QuickShareSettings>(() => loadSettings());
  const [wsConnected, setWsConnected] = useState(false);
  const [signalingMode, setSignalingMode] = useState<
    'connecting' | 'websocket' | 'serverless' | 'unavailable'
  >('connecting');
  const [relaySupported, setRelaySupported] = useState<boolean>(true);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [isScanning, setIsScanning] = useState(true);
  const [pairingCode, setPairingCode] = useState(() => loadSessionRecovery().pairingCode);
  const [rawPeers, setRawPeers] = useState<PeerDevice[]>([]);
  const [connectingPeerIds, setConnectingPeerIds] = useState<Set<string>>(new Set());
  const [trustedDevices, setTrustedDevices] = useState<TrustedDeviceRecord[]>(() => loadTrustedDevices());

  const [bluetoothStatus, setBluetoothStatus] = useState<BluetoothStatus>('unsupported');
  const [bluetoothDetail, setBluetoothDetail] = useState<string>('Checking Bluetooth capability...');

  const [pairingError, setPairingError] = useState<string | null>(null);
  const [pairingMessage, setPairingMessage] = useState<string | null>(null);
  const [connectionError, setConnectionError] = useState<QuickShareError | null>(null);
  const [incomingPairPrompt, setIncomingPairPrompt] = useState<IncomingPairPrompt | null>(null);

  const [selectedFiles, setSelectedFiles] = useState<SelectedFileItem[]>([]);
  const [selectedRecipientId, setSelectedRecipientId] = useState<string | null>(null);

  const [incomingOffers, setIncomingOffers] = useState<IncomingTransferOffer[]>([]);
  const [activeTransfers, setActiveTransfers] = useState<ActiveTransfer[]>([]);
  const [pendingDeliveries, setPendingDeliveries] = useState<PendingDelivery[]>([]);
  const [deepLinkedTransferId, setDeepLinkedTransferId] = useState<string | null>(null);
  const [history, setHistory] = useState<TransferHistoryEntry[]>(() => loadHistory());

  const [saveDirectoryHandle, setSaveDirectoryHandle] = useState<DirectoryHandleLike | null>(null);
  const [saveDirectoryName, setSaveDirectoryName] = useState<string>(() =>
    getDefaultSaveDestinationLabel()
  );
  const [notificationPermission, setNotificationPermission] = useState<NotificationPermission | 'unsupported'>(() =>
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported'
  );

  const wsRef = useRef<WebSocket | null>(null);
  const signalingModeRef = useRef(signalingMode);
  signalingModeRef.current = signalingMode;
  const relaySupportedRef = useRef(relaySupported);
  relaySupportedRef.current = relaySupported;
  const sessionTokenRef = useRef<string | null>(null);
  const iceServersRef = useRef<RTCIceServer[]>(DEFAULT_ICE_SERVERS);
  const handleSignalMessageRef = useRef<(msg: Record<string, unknown>) => Promise<void>>(async () => {});
  const reRegisterServerlessRef = useRef<(() => Promise<boolean>) | null>(null);

  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const trustedDevicesRef = useRef(trustedDevices);
  trustedDevicesRef.current = trustedDevices;

  const saveDirectoryRef = useRef(saveDirectoryHandle);
  saveDirectoryRef.current = saveDirectoryHandle;

  const pendingDeliveriesRef = useRef<PendingDelivery[]>([]);
  pendingDeliveriesRef.current = pendingDeliveries;

  const knownFilenamesRef = useRef<Set<string>>(loadReceivedFilenames());
  const sendControlsRef = useRef<Map<string, SendControl>>(new Map());
  const receiveSessionsRef = useRef<Map<string, ReceiveSession>>(new Map());
  const pendingPairCodeFromUrlRef = useRef<string | null>(null);

  // Persist pairing state for seamless WebSocket/serverless reconnect recovery
  useEffect(() => {
    const pairedPeerIds = rawPeers.filter((p) => p.paired).map((p) => p.id);
    saveSessionRecovery({ pairingCode, pairedPeerIds });
  }, [pairingCode, rawPeers]);

  useEffect(() => {
    try {
      const url = new URL(window.location.href);
      const code = url.searchParams.get('pair');
      if (code && /^\d{6}$/.test(code.trim())) {
        pendingPairCodeFromUrlRef.current = code.trim();
        url.searchParams.delete('pair');
        window.history.replaceState({}, '', url.pathname + url.search + url.hash);
      }
      const receivedId = url.searchParams.get('received');
      if (receivedId) {
        setDeepLinkedTransferId(receivedId);
        url.searchParams.delete('received');
        window.history.replaceState({}, '', url.pathname + url.search + url.hash);
      }
    } catch {
      // Ignore URL parsing errors
    }

    void initNativeBridge().then(async () => {
      const btRes = await checkBluetoothStatus(platform);
      setBluetoothStatus(btRes.status);
      setBluetoothDetail(btRes.detail);
      if (isGenuineNativeApp()) {
        const perm = await checkNativeNotificationPermission();
        setNotificationPermission(perm);
      }
    });

    void registerQuickShareServiceWorker();
    if (!isGenuineNativeApp() && typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      const onSwMessage = (event: MessageEvent) => {
        const data = event.data as { type?: string; transferId?: string } | undefined;
        if (data?.type === 'quickshare:open-received') {
          setDeepLinkedTransferId(data.transferId || 'latest');
        }
      };
      navigator.serviceWorker.addEventListener('message', onSwMessage);
      return () => {
        navigator.serviceWorker.removeEventListener('message', onSwMessage);
      };
    }
  }, [platform]);

  // Monitor browser online/offline connectivity for accurate error reporting
  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
      setConnectionError((prev) => (prev?.code === 'wifi-unavailable' ? null : prev));
    };
    const onOffline = () => {
      setIsOnline(false);
      setConnectionError({
        code: 'wifi-unavailable',
        title: 'Network connection unavailable',
        message: 'Wi-Fi or local network access appears offline on this device.',
        recoverySteps: [
          'Connect both devices to the same Wi-Fi network or local hotspot.',
          'Once reconnected, QuickShare will resume nearby discovery automatically.',
        ],
        severity: 'error',
      });
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // Query real Bluetooth LE availability (or native bridge) on mount and toggle
  const refreshBluetoothStatus = useCallback(async () => {
    const res = await checkBluetoothStatus(platform);
    setBluetoothStatus(res.status);
    setBluetoothDetail(res.detail);
    return res;
  }, [platform]);

  useEffect(() => {
    void refreshBluetoothStatus();
  }, [refreshBluetoothStatus, settings.bluetoothDiscoveryEnabled]);

  useEffect(() => {
    const active = activeTransfers.find(
      (t) =>
        t.status === 'transferring' ||
        t.status === 'connecting' ||
        t.status === 'waiting-for-device'
    );
    if (active) {
      void startAndroidTransferForegroundService(
        active.direction === 'receive' ? 'QuickShare Receiving Files' : 'QuickShare Sending Files',
        `${active.peerName} · ${active.files.length} file${active.files.length === 1 ? '' : 's'}`
      );
    } else {
      void stopAndroidTransferForegroundService();
    }
  }, [activeTransfers]);

  const sendWs = useCallback((payload: Record<string, unknown>) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
      return true;
    }

    if (signalingModeRef.current === 'serverless' && sessionTokenRef.current) {
      const msgType = typeof payload.type === 'string' ? payload.type : '';
      if (msgType === 'transfer:relay-chunk') {
        return false;
      }

      const token = sessionTokenRef.current;
      let endpoint = '/api/signal/rtc';
      if (
        msgType === 'pair:by-code' ||
        msgType === 'pair:request' ||
        msgType === 'pair:respond' ||
        msgType === 'pair:disconnect' ||
        msgType === 'code:refresh'
      ) {
        endpoint = '/api/signal/pair';
      } else if (msgType === 'device:update') {
        endpoint = '/api/signal/heartbeat';
      }

      void fetch(apiUrl(endpoint), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      })
        .then(async (res) => {
          if (res.status === 401 || res.status === 404) {
            if (res.status === 401) {
              sessionTokenRef.current = null;
            }
            await reRegisterServerlessRef.current?.();
            return;
          }
          const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
          if (!data) return;
          if (endpoint === '/api/signal/heartbeat') {
            if (Array.isArray(data.devices)) {
              setRawPeers(data.devices as PeerDevice[]);
            }
            if (Array.isArray(data.events)) {
              for (const evt of data.events) {
                if (evt && typeof evt === 'object') {
                  await handleSignalMessageRef.current(evt as Record<string, unknown>);
                }
              }
            }
            return;
          }
          if (data.offlineEvent && typeof data.offlineEvent === 'object') {
            await handleSignalMessageRef.current(data.offlineEvent as Record<string, unknown>);
            return;
          }
          if (typeof data.type === 'string') {
            await handleSignalMessageRef.current(data);
          }
        })
        .catch(() => {
          // Network error handled by heartbeat reconnect cycle
        });

      return true;
    }

    return false;
  }, []);

  const addHistoryEntry = useCallback((entry: TransferHistoryEntry) => {
    setHistory((prev) => {
      const next = [entry, ...prev].slice(0, 200);
      saveHistory(next);
      return next;
    });
  }, []);

  const updateActiveTransfer = useCallback((transferId: string, updater: (prev: ActiveTransfer) => ActiveTransfer) => {
    setActiveTransfers((prev) => prev.map((t) => (t.transferId === transferId ? updater(t) : t)));
  }, []);

  const upsertActiveTransfer = useCallback((transfer: ActiveTransfer) => {
    setActiveTransfers((prev) => {
      const idx = prev.findIndex((t) => t.transferId === transfer.transferId);
      if (idx === -1) return [transfer, ...prev];
      const next = [...prev];
      next[idx] = transfer;
      return next;
    });
  }, []);

  const rememberTrustedDevice = useCallback(
    (peer: { id: string; name: string; platform: PlatformType }) => {
      setTrustedDevices((prev) => {
        const now = Date.now();
        const existingIdx = prev.findIndex((d) => d.id === peer.id);
        let next: TrustedDeviceRecord[];
        if (existingIdx >= 0) {
          next = prev.map((d, i) =>
            i === existingIdx
              ? { ...d, name: peer.name, platform: peer.platform, lastConnectedAt: now }
              : d
          );
        } else {
          next = [
            {
              id: peer.id,
              name: peer.name,
              platform: peer.platform,
              trustedAt: now,
              lastConnectedAt: now,
            },
            ...prev,
          ];
        }
        saveTrustedDevices(next);
        sendWs({
          type: 'device:update',
          trustedIds: next.map((d) => d.id),
        });
        return next;
      });
    },
    [sendWs]
  );

  const forgetTrustedDevice = useCallback(
    (peerId: string) => {
      setTrustedDevices((prev) => {
        const next = prev.filter((d) => d.id !== peerId);
        saveTrustedDevices(next);
        sendWs({
          type: 'device:update',
          trustedIds: next.map((d) => d.id),
        });
        return next;
      });
    },
    [sendWs]
  );

  const finalizeReceiveFile = useCallback(async (session: ReceiveSession, fileIndex: number) => {
    const fileBuf = session.files[fileIndex];
    if (!fileBuf || fileBuf.finalized) return;
    fileBuf.finalized = true;

    if (fileBuf.writable) {
      await fileBuf.writable.close();
      return;
    }

    const blob = new Blob(fileBuf.chunks as BlobPart[], { type: fileBuf.meta.mimeType || 'application/octet-stream' });
    fileBuf.chunks = [];
    if (isGenuineNativeApp()) {
      const nativeResult = await saveFileNatively(blob, fileBuf.uniqueName);
      if (!nativeResult.saved) {
        triggerBrowserDownload(blob, fileBuf.uniqueName);
      }
    } else {
      triggerBrowserDownload(blob, fileBuf.uniqueName);
    }
    await cacheReceivedBlob(fileBuf.meta.id, blob);
  }, []);

  const handleIncomingChunk = useCallback(
    async (
      transferId: string,
      fileIndex: number,
      payload: Uint8Array,
      transportMode: TransportMode,
      connectionMethod?: ConnectionMethod
    ) => {
      const session = receiveSessionsRef.current.get(transferId);
      if (!session || session.cancelled) return;

      const fileBuf = session.files[fileIndex];
      if (!fileBuf || fileBuf.finalized) return;

      if (fileBuf.writable) {
        await fileBuf.writable.write(payload as unknown as BufferSource);
      } else {
        fileBuf.chunks.push(payload);
      }

      fileBuf.bytesReceived += payload.byteLength;
      session.bytesReceived += payload.byteLength;
      session.bytesSinceLastTick += payload.byteLength;
      session.transportMode = transportMode;
      if (connectionMethod) session.connectionMethod = connectionMethod;

      const now = Date.now();
      const elapsedTickMs = now - session.lastSpeedTick;
      if (elapsedTickMs >= 350 || session.bytesReceived >= session.totalBytes) {
        const instantSpeed =
          elapsedTickMs > 0 ? (session.bytesSinceLastTick / elapsedTickMs) * 1000 : session.speedBytesPerSec;
        session.speedBytesPerSec =
          session.speedBytesPerSec > 0 ? session.speedBytesPerSec * 0.65 + instantSpeed * 0.35 : instantSpeed;
        session.lastSpeedTick = now;
        session.bytesSinceLastTick = 0;

        const remainingBytes = Math.max(0, session.totalBytes - session.bytesReceived);
        const etaSeconds = session.speedBytesPerSec > 0 ? remainingBytes / session.speedBytesPerSec : null;
        const fileProgress =
          fileBuf.meta.size > 0 ? Math.min(100, (fileBuf.bytesReceived / fileBuf.meta.size) * 100) : 100;
        const completedFilesCount = session.files.filter((f) => f.finalized || f.bytesReceived >= f.meta.size).length;

        updateActiveTransfer(transferId, (prev) => ({
          ...prev,
          status: 'transferring',
          transportMode,
          connectionMethod: session.connectionMethod,
          currentFileIndex: fileIndex,
          currentFileProgress: fileProgress,
          bytesTransferred: session.bytesReceived,
          speedBytesPerSec: session.speedBytesPerSec,
          etaSeconds,
          completedFilesCount,
        }));
      }

      if (fileBuf.bytesReceived >= fileBuf.meta.size) {
        await finalizeReceiveFile(session, fileIndex);
      }
    },
    [finalizeReceiveFile, updateActiveTransfer]
  );

  const finishReceiveSession = useCallback(
    async (transferId: string) => {
      const session = receiveSessionsRef.current.get(transferId);
      if (!session) return;

      for (let i = 0; i < session.files.length; i++) {
        if (!session.files[i].finalized) {
          await finalizeReceiveFile(session, i);
        }
      }

      const durationMs = Date.now() - session.startedAt;
      const savedNames = session.files.map((f) => f.uniqueName);

      updateActiveTransfer(transferId, (prev) => ({
        ...prev,
        status: 'completed',
        currentFileProgress: 100,
        bytesTransferred: session.totalBytes,
        completedFilesCount: session.files.length,
        etaSeconds: 0,
        completedAt: Date.now(),
        savedFileNames: savedNames,
      }));

      addHistoryEntry({
        id: transferId,
        direction: 'receive',
        peerName: session.senderName,
        peerPlatform: session.senderPlatform,
        files: session.files.map((f) => ({
          id: f.meta.id,
          name: f.meta.name,
          extension: f.meta.extension,
          size: f.meta.size,
          mimeType: f.meta.mimeType,
          category: f.meta.category,
          savedName: f.uniqueName,
          hasStoredBlob: !f.writable && f.meta.size <= 25 * 1024 * 1024,
        })),
        totalBytes: session.totalBytes,
        status: 'completed',
        timestamp: Date.now(),
        durationMs,
        transportMode: session.transportMode,
        saveLocation: saveDirectoryRef.current ? saveDirectoryRef.current.name : getDefaultSaveDestinationLabel(),
      });

      // Fire genuine OS notification ONLY after the file is completely received and saved
      if (settingsRef.current.notificationsEnabled && session.bytesReceived >= session.totalBytes) {
        const primaryName =
          session.files.length === 1
            ? session.files[0].uniqueName
            : `${session.files[0].uniqueName} (+${session.files.length - 1} more)`;
        const title = session.files.length === 1 ? 'QuickShare — File received' : 'QuickShare — Files received';
        const body = `From: ${session.senderName}\nFile: ${primaryName}\nSize: ${formatBytes(session.totalBytes)}\nTap to view or save.`;
        sendOSNotification(
          title,
          body,
          `qs-done-${transferId}`,
          () => setDeepLinkedTransferId(transferId),
          transferId
        );
      }

      session.pc?.close();
      receiveSessionsRef.current.delete(transferId);
    },
    [addHistoryEntry, finalizeReceiveFile, updateActiveTransfer]
  );

  const acceptIncomingOffer = useCallback(
    async (offer: IncomingTransferOffer) => {
      setIncomingOffers((prev) => prev.filter((item) => item.transferId !== offer.transferId));

      const dirHandle = saveDirectoryRef.current;
      const existingNames = new Set<string>(knownFilenamesRef.current);
      if (dirHandle) {
        const dirFiles = await listDirectoryFilenames(dirHandle);
        for (const n of dirFiles) existingNames.add(n);
      }

      const fileBuffers: ReceiveFileBuffer[] = [];
      for (const meta of offer.files) {
        const uniqueName = resolveUniqueFilename(meta.name, existingNames);
        knownFilenamesRef.current.add(uniqueName.toLowerCase());
        let writable: ReceiveFileBuffer['writable'];
        if (dirHandle) {
          try {
            const fileHandle = await dirHandle.getFileHandle(uniqueName, { create: true });
            writable = await fileHandle.createWritable();
          } catch {
            writable = undefined;
          }
        }
        fileBuffers.push({
          meta,
          uniqueName,
          chunks: [],
          bytesReceived: 0,
          writable,
          finalized: false,
        });
      }
      saveReceivedFilenames(knownFilenamesRef.current);

      const session: ReceiveSession = {
        transferId: offer.transferId,
        senderId: offer.senderId,
        senderName: offer.senderName,
        senderPlatform: offer.senderPlatform,
        files: fileBuffers,
        totalBytes: offer.totalBytes,
        bytesReceived: 0,
        startedAt: Date.now(),
        lastSpeedTick: Date.now(),
        bytesSinceLastTick: 0,
        speedBytesPerSec: 0,
        transportMode: 'relay',
        connectionMethod: 'local-relay',
        cancelled: false,
      };
      receiveSessionsRef.current.set(offer.transferId, session);

      upsertActiveTransfer({
        transferId: offer.transferId,
        direction: 'receive',
        peerId: offer.senderId,
        peerName: offer.senderName,
        peerPlatform: offer.senderPlatform,
        files: offer.files,
        currentFileIndex: 0,
        currentFileProgress: 0,
        bytesTransferred: 0,
        totalBytes: offer.totalBytes,
        speedBytesPerSec: 0,
        etaSeconds: null,
        status: 'connecting',
        transportMode: settingsRef.current.preferDirectP2P ? 'webrtc' : 'relay',
        connectionMethod: settingsRef.current.preferDirectP2P ? 'webrtc-p2p' : 'local-relay',
        startedAt: Date.now(),
        completedFilesCount: 0,
        savedFileNames: fileBuffers.map((f) => f.uniqueName),
      });

      sendWs({
        type: 'transfer:accept',
        targetId: offer.senderId,
        transferId: offer.transferId,
      });
    },
    [sendWs, upsertActiveTransfer]
  );

  const declineIncomingOffer = useCallback(
    (offer: IncomingTransferOffer) => {
      setIncomingOffers((prev) => prev.filter((item) => item.transferId !== offer.transferId));
      sendWs({
        type: 'transfer:decline',
        targetId: offer.senderId,
        transferId: offer.transferId,
      });
      addHistoryEntry({
        id: offer.transferId,
        direction: 'receive',
        peerName: offer.senderName,
        peerPlatform: offer.senderPlatform,
        files: offer.files.map((f) => ({
          id: f.id,
          name: f.name,
          extension: f.extension,
          size: f.size,
          mimeType: f.mimeType,
          category: f.category,
        })),
        totalBytes: offer.totalBytes,
        status: 'declined',
        timestamp: Date.now(),
        durationMs: 0,
        transportMode: 'relay',
      });
    },
    [addHistoryEntry, sendWs]
  );

  const streamFilesToPeer = useCallback(
    async (control: SendControl) => {
      const { transferId, targetId, items, totalBytes } = control;

      let bytesSent = control.bytesSentTotal;
      let lastSpeedTick = Date.now();
      let bytesSinceLastTick = 0;
      let smoothedSpeed = 0;

      let activeChannel: RTCDataChannel | null = null;
      let transportMode: TransportMode = 'relay';
      let connectionMethod: ConnectionMethod = 'local-relay';

      if (settingsRef.current.preferDirectP2P && typeof RTCPeerConnection !== 'undefined') {
        try {
          const pc = new RTCPeerConnection({
            iceServers: iceServersRef.current,
          });
          control.pc = pc;
          const dc = pc.createDataChannel('quickshare-transfer', { ordered: true });
          dc.binaryType = 'arraybuffer';
          dc.bufferedAmountLowThreshold = 256 * 1024;
          control.dc = dc;

          pc.onicecandidate = (event) => {
            if (event.candidate) {
              sendWs({
                type: 'rtc:signal',
                targetId,
                transferId,
                signalType: 'candidate',
                candidate: event.candidate.toJSON(),
              });
            }
          };

          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          sendWs({
            type: 'rtc:signal',
            targetId,
            transferId,
            signalType: 'offer',
            sdp: offer,
          });

          const channelReady = await new Promise<boolean>((resolve) => {
            const timer = setTimeout(() => resolve(false), 8000);
            dc.onopen = () => {
              clearTimeout(timer);
              resolve(true);
            };
            dc.onerror = () => {
              clearTimeout(timer);
              resolve(false);
            };
            pc.onconnectionstatechange = () => {
              if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
                clearTimeout(timer);
                resolve(false);
              }
            };
          });

          if (channelReady && dc.readyState === 'open') {
            activeChannel = dc;
            transportMode = 'webrtc';
            connectionMethod = await detectWebRtcConnectionMethod(pc);
          } else {
            pc.close();
            control.pc = undefined;
            control.dc = undefined;
            if (!relaySupportedRef.current) {
              const errMsg =
                'Direct peer-to-peer WebRTC connection could not be established across this network, and file relay is disabled on Vercel Serverless Functions.';
              setConnectionError({
                code: 'webrtc-failed',
                title: 'Direct WebRTC connection blocked',
                message: errMsg,
                recoverySteps: [
                  'Connect both devices to the same Wi-Fi network for direct local P2P transfer.',
                  'To traverse strict mobile/corporate NATs, configure TURN_URL, TURN_USERNAME, and TURN_CREDENTIAL in Vercel environment variables.',
                  'Or configure VITE_SIGNALING_WS_URL to point to a standalone WebSocket relay server.',
                ],
                severity: 'error',
              });
              updateActiveTransfer(transferId, (prev) => ({
                ...prev,
                status: 'failed',
                errorMessage: errMsg,
              }));
              return;
            }
            setConnectionError({
              code: 'relay-fallback',
              title: 'Using secure relay fallback',
              message:
                'Direct peer-to-peer WebRTC negotiation was blocked by the network, so QuickShare switched automatically to the encrypted relay channel.',
              recoverySteps: [
                'Your transfer is continuing automatically with full file integrity.',
                'For faster direct LAN speeds, ensure both devices are on the same Wi-Fi without client isolation.',
              ],
              severity: 'info',
            });
          }
        } catch {
          if (!relaySupportedRef.current) {
            updateActiveTransfer(transferId, (prev) => ({
              ...prev,
              status: 'failed',
              errorMessage: 'WebRTC peer connection failed and relay is unavailable in serverless mode.',
            }));
            return;
          }
          transportMode = 'relay';
          connectionMethod = 'local-relay';
        }
      } else if (!relaySupportedRef.current) {
        updateActiveTransfer(transferId, (prev) => ({
          ...prev,
          status: 'failed',
          errorMessage: 'Direct WebRTC DataChannel is required when hosted on Vercel Serverless.',
        }));
        return;
      }

      control.transportMode = transportMode;
      control.connectionMethod = connectionMethod;
      updateActiveTransfer(transferId, (prev) => ({
        ...prev,
        status: 'transferring',
        transportMode,
        connectionMethod,
      }));

      try {
        for (let fileIdx = control.resumeFromFileIndex; fileIdx < items.length; fileIdx++) {
          const item = items[fileIdx];
          let offset = fileIdx === control.resumeFromFileIndex ? control.resumeFromOffset : 0;

          if (item.size === 0) {
            const emptyBuf = new ArrayBuffer(0);
            if (activeChannel && activeChannel.readyState === 'open') {
              activeChannel.send(encodeChunkPacket(fileIdx, 0, emptyBuf));
            } else {
              sendWs({
                type: 'transfer:relay-chunk',
                targetId,
                transferId,
                fileIndex: fileIdx,
                offset: 0,
                data: '',
              });
            }
          }

          while (offset < item.size) {
            if (control.cancelled) return;
            if (control.paused) {
              control.resumeFromFileIndex = fileIdx;
              control.resumeFromOffset = offset;
              control.bytesSentTotal = bytesSent;
              return;
            }

            const end = Math.min(offset + CHUNK_SIZE, item.size);
            const sliceBuffer = await item.file.slice(offset, end).arrayBuffer();

            if (activeChannel && activeChannel.readyState === 'open') {
              if (activeChannel.bufferedAmount > 512 * 1024) {
                await new Promise<void>((resolve) => {
                  const onLow = () => {
                    activeChannel?.removeEventListener('bufferedamountlow', onLow);
                    resolve();
                  };
                  activeChannel?.addEventListener('bufferedamountlow', onLow);
                  setTimeout(onLow, 80);
                });
              }
              activeChannel.send(encodeChunkPacket(fileIdx, offset, sliceBuffer));
            } else {
              transportMode = 'relay';
              connectionMethod = 'local-relay';
              const ws = wsRef.current;
              if (!ws || ws.readyState !== WebSocket.OPEN) {
                throw new Error('Connection lost during transfer.');
              }
              while (ws.bufferedAmount > 512 * 1024) {
                await new Promise((r) => setTimeout(r, 15));
              }
              sendWs({
                type: 'transfer:relay-chunk',
                targetId,
                transferId,
                fileIndex: fileIdx,
                offset,
                data: arrayBufferToBase64(sliceBuffer),
              });
            }

            const chunkLen = sliceBuffer.byteLength;
            offset += chunkLen;
            bytesSent += chunkLen;
            bytesSinceLastTick += chunkLen;

            const now = Date.now();
            const tickElapsed = now - lastSpeedTick;
            if (tickElapsed >= 250 || bytesSent >= totalBytes) {
              const instant = tickElapsed > 0 ? (bytesSinceLastTick / tickElapsed) * 1000 : smoothedSpeed;
              smoothedSpeed = smoothedSpeed > 0 ? smoothedSpeed * 0.65 + instant * 0.35 : instant;
              lastSpeedTick = now;
              bytesSinceLastTick = 0;

              const remaining = Math.max(0, totalBytes - bytesSent);
              const eta = smoothedSpeed > 0 ? remaining / smoothedSpeed : null;
              const fileProgress = item.size > 0 ? Math.min(100, (offset / item.size) * 100) : 100;

              updateActiveTransfer(transferId, (prev) => ({
                ...prev,
                status: 'transferring',
                transportMode,
                connectionMethod,
                currentFileIndex: fileIdx,
                currentFileProgress: fileProgress,
                bytesTransferred: bytesSent,
                speedBytesPerSec: smoothedSpeed,
                etaSeconds: eta,
                completedFilesCount: fileIdx + (offset >= item.size ? 1 : 0),
              }));
            }

            if (!activeChannel) {
              await new Promise((r) => setTimeout(r, 2));
            }
          }

          sendWs({
            type: 'transfer:file-done',
            targetId,
            transferId,
            fileIndex: fileIdx,
          });
        }

        sendWs({
          type: 'transfer:complete',
          targetId,
          transferId,
        });

        const durationMs = Date.now() - control.startedAt;
        updateActiveTransfer(transferId, (prev) => ({
          ...prev,
          status: 'completed',
          currentFileProgress: 100,
          bytesTransferred: totalBytes,
          completedFilesCount: items.length,
          etaSeconds: 0,
          completedAt: Date.now(),
        }));

        addHistoryEntry({
          id: transferId,
          direction: 'send',
          peerName: control.targetName,
          peerPlatform: control.targetPlatform,
          files: control.metas.map((m) => ({
            id: m.id,
            name: m.name,
            extension: m.extension,
            size: m.size,
            mimeType: m.mimeType,
            category: m.category,
          })),
          totalBytes,
          status: 'completed',
          timestamp: Date.now(),
          durationMs,
          transportMode,
        });

        if (settingsRef.current.notificationsEnabled) {
          const label = items.length === 1 ? items[0].name : `${items.length} files`;
          sendOSNotification(
            'QuickShare: Sent successfully',
            `${label} delivered to ${control.targetName}`,
            `qs-sent-${transferId}`
          );
        }

        control.pc?.close();
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Transfer interrupted.';
        setConnectionError({
          code: 'transfer-interrupted',
          title: 'Transfer interrupted',
          message,
          recoverySteps: [
            'Check that both devices remain connected to the network.',
            'Click Retry on the transfer card to resend.',
          ],
          severity: 'error',
        });
        updateActiveTransfer(transferId, (prev) => ({
          ...prev,
          status: 'failed',
          errorMessage: message,
        }));
        addHistoryEntry({
          id: transferId,
          direction: 'send',
          peerName: control.targetName,
          peerPlatform: control.targetPlatform,
          files: control.metas.map((m) => ({
            id: m.id,
            name: m.name,
            extension: m.extension,
            size: m.size,
            mimeType: m.mimeType,
            category: m.category,
          })),
          totalBytes,
          status: 'failed',
          timestamp: Date.now(),
          durationMs: Date.now() - control.startedAt,
          transportMode,
          errorMessage: message,
        });
        if (settingsRef.current.notificationsEnabled) {
          sendOSNotification('QuickShare: Transfer failed', message, `qs-fail-${transferId}`);
        }
        control.pc?.close();
      }
    },
    [addHistoryEntry, sendWs, updateActiveTransfer]
  );

  // Sync native bridge discoverability when available
  useEffect(() => {
    const native = getNativeBridge();
    if (native?.setDiscoverable && pairingCode) {
      void native.setDiscoverable(settings.discoverable, settings.deviceName, pairingCode);
    }
  }, [pairingCode, settings.deviceName, settings.discoverable]);

  // Unified Signaling Message Handler (shared by WebSocket & Vercel Serverless polling)
  const handleSignalMessage = useCallback(
    async (msg: Record<string, unknown>) => {
      const type = typeof msg.type === 'string' ? msg.type : '';

      if (type === 'device:registered') {
        if (typeof msg.pairingCode === 'string') setPairingCode(msg.pairingCode);
        if (Array.isArray(msg.devices)) setRawPeers(msg.devices as PeerDevice[]);
        if (pendingPairCodeFromUrlRef.current) {
          const code = pendingPairCodeFromUrlRef.current;
          pendingPairCodeFromUrlRef.current = null;
          sendWs({ type: 'pair:by-code', code });
        }
        return;
      }

      if (type === 'devices:list') {
        if (Array.isArray(msg.devices)) setRawPeers(msg.devices as PeerDevice[]);
        return;
      }

      if (type === 'code:updated') {
        if (typeof msg.pairingCode === 'string') setPairingCode(msg.pairingCode);
        return;
      }

      if (type === 'pair:error') {
        setPairingError(typeof msg.message === 'string' ? msg.message : 'Pairing failed.');
        setConnectingPeerIds(new Set());
        return;
      }

      if (type === 'pair:timeout') {
        const peerId = String(msg.peerId || '');
        const peerName = String(msg.peerName || 'Device');
        setConnectingPeerIds((prev) => {
          const next = new Set(prev);
          next.delete(peerId);
          return next;
        });
        setConnectionError({
          code: 'connection-timeout',
          title: 'Connection request timed out',
          message: `${peerName} did not respond to your connection request within 30 seconds.`,
          recoverySteps: [
            'Make sure QuickShare is open and visible on the other device.',
            'Tap Connect again or use QR / 6-digit pairing.',
          ],
          severity: 'warning',
        });
        return;
      }

      if (type === 'pair:incoming') {
        const peer = msg.peer as { id: string; name: string; platform: PlatformType } | undefined;
        if (peer) {
          setIncomingPairPrompt(peer);
          if (settingsRef.current.notificationsEnabled) {
            sendOSNotification(
              'QuickShare: Connection request',
              `${peer.name} (${peer.platform}) wants to connect`,
              `qs-pair-${peer.id}`
            );
          }
        }
        return;
      }

      if (type === 'pair:confirmed') {
        const peer = msg.peer as PeerDevice | undefined;
        if (peer) {
          setConnectingPeerIds((prev) => {
            const next = new Set(prev);
            next.delete(peer.id);
            return next;
          });
          setPairingError(null);
          setConnectionError(null);
          setPairingMessage(`Connected to ${peer.name}`);
          setSelectedRecipientId((prev) => prev || peer.id);
          setRawPeers((prev) => {
            const exists = prev.some((p) => p.id === peer.id);
            if (exists) {
              return prev.map((p) => (p.id === peer.id ? { ...p, ...peer, paired: true } : p));
            }
            return [{ ...peer, paired: true }, ...prev];
          });
          setTimeout(() => setPairingMessage(null), 4000);
        }
        return;
      }

      if (type === 'pair:declined') {
        const peerId = String(msg.peerId || '');
        const name = typeof msg.peerName === 'string' ? msg.peerName : 'Device';
        setConnectingPeerIds((prev) => {
          const next = new Set(prev);
          next.delete(peerId);
          return next;
        });
        setPairingError(`${name} rejected the connection request.`);
        setConnectionError({
          code: 'pairing-rejected',
          title: 'Connection rejected',
          message: `${name} declined the pairing request.`,
          recoverySteps: [
            'Verify with the other device user before sending another connection request.',
            'You can also pair using the 6-digit code or QR code.',
          ],
          severity: 'warning',
        });
        return;
      }

      if (type === 'pair:disconnected' || type === 'peer:offline') {
        const peerId = typeof msg.peerId === 'string' ? msg.peerId : '';
        setConnectingPeerIds((prev) => {
          const next = new Set(prev);
          next.delete(peerId);
          return next;
        });
        setSelectedRecipientId((prev) => (prev === peerId ? null : prev));
        if (type === 'peer:offline') {
          setConnectionError({
            code: 'device-disconnected',
            title: 'Device disconnected',
            message: 'A connected device went offline or left QuickShare.',
            recoverySteps: [
              'Ensure QuickShare remains open on the other device.',
              'Refresh Nearby Devices once the other device is back online.',
            ],
            severity: 'info',
          });
        }
        return;
      }

      if (type === 'peer:online') {
        const onlinePeerId = String(msg.peerId || '');
        const onlinePeerName = String(msg.peerName || 'Nearby Device');
        const onlinePeerPlatform = (msg.peerPlatform as PlatformType) || 'Web';
        const bgCapable = typeof msg.backgroundCapable === 'boolean' ? msg.backgroundCapable : true;

        if (onlinePeerId && bgCapable) {
          const matching = pendingDeliveriesRef.current.filter((p) => p.targetPeerId === onlinePeerId);
          for (const pending of matching) {
            setPendingDeliveries((prev) => prev.filter((item) => item.id !== pending.id));
            const transferId = crypto.randomUUID();
            const totalBytes = pending.totalBytes;
            const control: SendControl = {
              transferId,
              targetId: onlinePeerId,
              targetName: onlinePeerName,
              targetPlatform: onlinePeerPlatform,
              items: [...pending.items],
              metas: [...pending.files],
              totalBytes,
              startedAt: Date.now(),
              paused: false,
              cancelled: false,
              transportMode: settingsRef.current.preferDirectP2P ? 'webrtc' : 'relay',
              connectionMethod: settingsRef.current.preferDirectP2P ? 'webrtc-p2p' : 'local-relay',
              resumeFromFileIndex: 0,
              resumeFromOffset: 0,
              bytesSentTotal: 0,
            };
            sendControlsRef.current.set(transferId, control);
            upsertActiveTransfer({
              transferId,
              direction: 'send',
              peerId: onlinePeerId,
              peerName: onlinePeerName,
              peerPlatform: onlinePeerPlatform,
              files: pending.files,
              currentFileIndex: 0,
              currentFileProgress: 0,
              bytesTransferred: 0,
              totalBytes,
              speedBytesPerSec: 0,
              etaSeconds: null,
              status: 'pending-approval',
              transportMode: control.transportMode,
              connectionMethod: control.connectionMethod,
              startedAt: Date.now(),
              completedFilesCount: 0,
            });
            sendWs({
              type: 'transfer:offer',
              targetId: onlinePeerId,
              transferId,
              files: pending.files,
              totalBytes,
            });
          }
        }
        return;
      }

      if (type === 'transfer:offer') {
        const transferId = String(msg.transferId || '');
        const senderId = String(msg.senderId || '');
        const senderName = String(msg.senderName || 'Nearby Device');
        const senderPlatform = (msg.senderPlatform as PlatformType) || 'Web';
        const senderPaired = Boolean(msg.senderPaired);
        const senderTrusted = Boolean(msg.senderTrusted);
        const files = Array.isArray(msg.files) ? (msg.files as TransferFileMeta[]) : [];
        const totalBytes = Number(msg.totalBytes) || files.reduce((acc, f) => acc + f.size, 0);

        const mode = settingsRef.current.receivingMode;
        const bgAllowed = settingsRef.current.backgroundReceivingEnabled;

        // Unknown devices must never silently deliver files
        if (mode === 'trusted-only' && !senderTrusted) {
          sendWs({
            type: 'transfer:decline',
            targetId: senderId,
            transferId,
            reason: 'Recipient only accepts files from trusted devices.',
          });
          return;
        }

        const offer: IncomingTransferOffer = {
          transferId,
          senderId,
          senderName,
          senderPlatform,
          senderPaired,
          senderTrusted,
          files,
          totalBytes,
          receivedAt: Date.now(),
        };

        if (mode === 'trusted-auto' && senderTrusted && bgAllowed) {
          await acceptIncomingOffer(offer);
        } else {
          setIncomingOffers((prev) =>
            prev.some((o) => o.transferId === transferId) ? prev : [offer, ...prev]
          );
          if (settingsRef.current.notificationsEnabled) {
            const summary = files.length === 1 ? `${files[0].name}` : `${files.length} files`;
            sendOSNotification(
              `QuickShare — Incoming from ${senderName}`,
              `${summary} (${formatBytes(totalBytes)}) waiting for approval.`,
              `qs-offer-${transferId}`,
              () => {
                // Focusing opens approval prompt immediately
              }
            );
          }
        }
        return;
      }

      if (type === 'transfer:accept') {
        const transferId = String(msg.transferId || '');
        const control = sendControlsRef.current.get(transferId);
        if (control && !control.cancelled) {
          void streamFilesToPeer(control);
        }
        return;
      }

      if (type === 'transfer:decline') {
        const transferId = String(msg.transferId || '');
        const control = sendControlsRef.current.get(transferId);
        if (control) {
          control.cancelled = true;
          updateActiveTransfer(transferId, (prev) => ({
            ...prev,
            status: 'declined',
            errorMessage: 'Recipient declined the incoming files.',
          }));
          addHistoryEntry({
            id: transferId,
            direction: 'send',
            peerName: control.targetName,
            peerPlatform: control.targetPlatform,
            files: control.metas.map((m) => ({
              id: m.id,
              name: m.name,
              extension: m.extension,
              size: m.size,
              mimeType: m.mimeType,
              category: m.category,
            })),
            totalBytes: control.totalBytes,
            status: 'declined',
            timestamp: Date.now(),
            durationMs: Date.now() - control.startedAt,
            transportMode: control.transportMode,
          });
        }
        return;
      }

      if (type === 'transfer:cancel') {
        const transferId = String(msg.transferId || '');
        const sendCtrl = sendControlsRef.current.get(transferId);
        if (sendCtrl) {
          sendCtrl.cancelled = true;
          sendCtrl.pc?.close();
        }
        const recvSess = receiveSessionsRef.current.get(transferId);
        if (recvSess) {
          recvSess.cancelled = true;
          for (const f of recvSess.files) {
            if (f.writable && !f.finalized) {
              try {
                await f.writable.abort();
              } catch {
                // Ignore abort errors
              }
            }
          }
          recvSess.pc?.close();
          receiveSessionsRef.current.delete(transferId);
        }
        setIncomingOffers((prev) => prev.filter((o) => o.transferId !== transferId));
        updateActiveTransfer(transferId, (prev) => ({
          ...prev,
          status: 'cancelled',
        }));
        return;
      }

      if (type === 'transfer:pause') {
        const transferId = String(msg.transferId || '');
        updateActiveTransfer(transferId, (prev) => ({ ...prev, status: 'paused' }));
        return;
      }

      if (type === 'rtc:signal') {
        const transferId = String(msg.transferId || '');
        const signalType = String(msg.signalType || '');
        const senderId = String(msg.senderId || '');

        if (signalType === 'offer') {
          const session = receiveSessionsRef.current.get(transferId);
          if (!session || typeof RTCPeerConnection === 'undefined') return;
          try {
            const pc = new RTCPeerConnection({
              iceServers: iceServersRef.current,
            });
            session.pc = pc;
            pc.onicecandidate = (event) => {
              if (event.candidate) {
                sendWs({
                  type: 'rtc:signal',
                  targetId: senderId,
                  transferId,
                  signalType: 'candidate',
                  candidate: event.candidate.toJSON(),
                });
              }
            };
            pc.ondatachannel = (event) => {
              const dc = event.channel;
              dc.binaryType = 'arraybuffer';
              session.dc = dc;
              dc.onopen = async () => {
                session.connectionMethod = await detectWebRtcConnectionMethod(pc);
              };
              dc.onmessage = async (msgEvent) => {
                if (msgEvent.data instanceof ArrayBuffer) {
                  const { fileIndex, payload } = decodeChunkPacket(msgEvent.data);
                  await handleIncomingChunk(
                    transferId,
                    fileIndex,
                    payload,
                    'webrtc',
                    session.connectionMethod
                  );
                }
              };
            };
            await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp as RTCSessionDescriptionInit));
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            sendWs({
              type: 'rtc:signal',
              targetId: senderId,
              transferId,
              signalType: 'answer',
              sdp: answer,
            });
          } catch {
            // Relay fallback handles transfer if WebSocket node is attached
          }
        } else if (signalType === 'answer') {
          const ctrl = sendControlsRef.current.get(transferId);
          if (ctrl?.pc) {
            try {
              await ctrl.pc.setRemoteDescription(new RTCSessionDescription(msg.sdp as RTCSessionDescriptionInit));
            } catch {
              // Ignore late answer
            }
          }
        } else if (signalType === 'candidate') {
          const ctrl = sendControlsRef.current.get(transferId);
          const sess = receiveSessionsRef.current.get(transferId);
          const pc = ctrl?.pc || sess?.pc;
          if (pc && msg.candidate) {
            try {
              await pc.addIceCandidate(new RTCIceCandidate(msg.candidate as RTCIceCandidateInit));
            } catch {
              // Ignore stale ICE candidate
            }
          }
        }
        return;
      }

      if (type === 'transfer:relay-chunk') {
        const transferId = String(msg.transferId || '');
        const fileIndex = Number(msg.fileIndex) || 0;
        const b64 = typeof msg.data === 'string' ? msg.data : '';
        const payload = b64 ? base64ToUint8Array(b64) : new Uint8Array(0);
        await handleIncomingChunk(transferId, fileIndex, payload, 'relay', 'local-relay');
        return;
      }

      if (type === 'transfer:file-done') {
        const transferId = String(msg.transferId || '');
        const fileIndex = Number(msg.fileIndex) || 0;
        const session = receiveSessionsRef.current.get(transferId);
        if (session) {
          await finalizeReceiveFile(session, fileIndex);
        }
        return;
      }

      if (type === 'transfer:complete') {
        const transferId = String(msg.transferId || '');
        await finishReceiveSession(transferId);
        return;
      }

      if (type === 'transfer:peer-offline') {
        const transferId = String(msg.transferId || '');
        const ctrl = sendControlsRef.current.get(transferId);
        if (ctrl && !ctrl.cancelled) {
          setPendingDeliveries((prev) => [
            {
              id: transferId,
              targetPeerId: ctrl.targetId,
              targetPeerName: ctrl.targetName,
              targetPeerPlatform: ctrl.targetPlatform,
              items: ctrl.items,
              files: ctrl.metas,
              totalBytes: ctrl.totalBytes,
              status: 'waiting-for-device',
              reason: 'Receiving device is currently unavailable. Will retry automatically when reachable.',
              createdAt: Date.now(),
              lastAttemptAt: Date.now(),
            },
            ...prev.filter((p) => p.id !== transferId),
          ]);
          updateActiveTransfer(transferId, (prev) => ({
            ...prev,
            status: 'waiting-for-device',
            errorMessage: 'Waiting for receiving device to become reachable.',
          }));
        } else if (transferId) {
          updateActiveTransfer(transferId, (prev) => ({
            ...prev,
            status: 'failed',
            errorMessage: 'Peer device went offline.',
          }));
        }
      }
    },
    [
      acceptIncomingOffer,
      addHistoryEntry,
      finalizeReceiveFile,
      finishReceiveSession,
      handleIncomingChunk,
      sendWs,
      streamFilesToPeer,
      updateActiveTransfer,
      upsertActiveTransfer,
    ]
  );

  handleSignalMessageRef.current = handleSignalMessage;

  // Dual-Transport Signaling Lifecycle (WebSocket with exponential backoff + Vercel Serverless coordination)
  useEffect(() => {
    let closed = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let pingTimer: ReturnType<typeof setInterval> | null = null;
    let pollTimer: ReturnType<typeof setTimeout> | null = null;
    let wsAttempt = 0;

    const externalWsUrl = ((import.meta.env as Record<string, string | undefined>).VITE_SIGNALING_WS_URL || '').trim();

    const registerServerless = async (): Promise<boolean> => {
      if (closed) return false;
      const recovery = loadSessionRecovery();
      try {
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (sessionTokenRef.current) {
          headers.Authorization = `Bearer ${sessionTokenRef.current}`;
        }
        const res = await fetch(apiUrl('/api/signal/register'), {
          method: 'POST',
          headers,
          body: JSON.stringify({
            deviceId,
            name: settingsRef.current.deviceName,
            platform,
            discoverable: settingsRef.current.discoverable,
            backgroundCapable: settingsRef.current.backgroundReceivingEnabled,
            trustedIds: trustedDevicesRef.current.map((d) => d.id),
            previousPairingCode: recovery.pairingCode,
            pairedPeerIds: recovery.pairedPeerIds,
          }),
        });
        const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;

        if (res.status === 503 && data.error === 'SHARED_STORE_NOT_CONFIGURED') {
          setSignalingMode('unavailable');
          setWsConnected(false);
          setIsScanning(false);
          setConnectionError({
            code: 'discovery-unavailable',
            title: 'Vercel shared signaling store not configured',
            message:
              typeof data.message === 'string'
                ? data.message
                : 'Shared KV/Redis state is required for multi-instance Vercel coordination.',
            recoverySteps: [
              'In Vercel Project Settings -> Storage / Environment Variables, connect Vercel KV or Upstash Redis (KV_REST_API_URL and KV_REST_API_TOKEN).',
              'Or set VITE_SIGNALING_WS_URL to point to a standalone QuickShare WebSocket server.',
            ],
            severity: 'error',
          });
          return false;
        }

        if (!res.ok) {
          setWsConnected(false);
          return false;
        }

        if (typeof data.sessionToken === 'string') {
          sessionTokenRef.current = data.sessionToken;
        }
        setSignalingMode('serverless');
        setRelaySupported(false);
        setWsConnected(true);
        setIsScanning(false);
        setConnectionError((prev) => (prev?.code === 'discovery-unavailable' ? null : prev));
        await handleSignalMessageRef.current(data);
        return true;
      } catch {
        setWsConnected(false);
        return false;
      }
    };

    reRegisterServerlessRef.current = registerServerless;

    const startServerlessLoop = () => {
      if (closed) return;
      const runPoll = async () => {
        if (closed) return;
        const intervalMs =
          typeof document !== 'undefined' && document.visibilityState === 'hidden' ? 5000 : 1500;
        if (!sessionTokenRef.current) {
          await registerServerless();
        } else {
          try {
            const res = await fetch(apiUrl('/api/signal/heartbeat'), {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${sessionTokenRef.current}`,
              },
              body: JSON.stringify({}),
            });
            if (res.status === 404 || res.status === 401) {
              if (res.status === 401) {
                sessionTokenRef.current = null;
              }
              await registerServerless();
            } else if (res.ok) {
              const data = (await res.json()) as Record<string, unknown>;
              setWsConnected(true);
              if (typeof data.pairingCode === 'string') setPairingCode(data.pairingCode);
              if (Array.isArray(data.devices)) setRawPeers(data.devices as PeerDevice[]);
              if (Array.isArray(data.events)) {
                for (const evt of data.events) {
                  if (evt && typeof evt === 'object') {
                    await handleSignalMessageRef.current(evt as Record<string, unknown>);
                  }
                }
              }
            }
          } catch {
            setWsConnected(false);
          }
        }
        if (!closed) {
          pollTimer = setTimeout(() => void runPoll(), intervalMs);
        }
      };

      void registerServerless().then(() => {
        if (!closed) {
          pollTimer = setTimeout(() => void runPoll(), 1500);
        }
      });
    };

    const connectWebSocket = (wsUrl: string, allowServerlessFallback: boolean) => {
      if (closed) return;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        wsAttempt = 0;
        setSignalingMode('websocket');
        setRelaySupported(true);
        setWsConnected(true);
        setIsScanning(true);
        setConnectionError((prev) => (prev?.code === 'discovery-unavailable' ? null : prev));

        const recovery = loadSessionRecovery();
        ws.send(
          JSON.stringify({
            type: 'device:register',
            deviceId,
            name: settingsRef.current.deviceName,
            platform,
            discoverable: settingsRef.current.discoverable,
            backgroundCapable: settingsRef.current.backgroundReceivingEnabled,
            trustedIds: trustedDevicesRef.current.map((d) => d.id),
            previousPairingCode: recovery.pairingCode,
            pairedPeerIds: recovery.pairedPeerIds,
          })
        );
        setTimeout(() => setIsScanning(false), 900);

        if (pingTimer) clearInterval(pingTimer);
        pingTimer = setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'ping' }));
          }
        }, 25_000);
      };

      ws.onmessage = (event) => {
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(String(event.data));
        } catch {
          return;
        }
        void handleSignalMessageRef.current(msg);
      };

      ws.onclose = () => {
        setWsConnected(false);
        if (pingTimer) clearInterval(pingTimer);
        if (closed) return;

        if (allowServerlessFallback && wsAttempt >= 1) {
          startServerlessLoop();
          return;
        }

        const backoffMs = Math.min(15_000, 1200 * Math.pow(2, wsAttempt)) + Math.round(Math.random() * 400);
        wsAttempt += 1;
        reconnectTimer = setTimeout(() => connectWebSocket(wsUrl, allowServerlessFallback), backoffMs);
      };

      ws.onerror = () => {
        ws.close();
      };
    };

    const bootstrap = async () => {
      // Fetch STUN/TURN configuration without blocking startup
      void fetch(apiUrl('/api/ice-servers'))
        .then((r) => (r.ok ? r.json() : null))
        .then((data: { iceServers?: RTCIceServer[] } | null) => {
          if (data && Array.isArray(data.iceServers) && data.iceServers.length > 0) {
            iceServersRef.current = data.iceServers;
          }
        })
        .catch(() => {
          // Keep default Google STUN servers
        });

      let websocketSupported = true;
      let isVercelRuntime = false;
      try {
        const healthRes = await fetch(apiUrl('/api/health'));
        if (healthRes.ok) {
          const health = (await healthRes.json()) as {
            runtime?: string;
            websocketSupported?: boolean;
          };
          isVercelRuntime = health.runtime === 'vercel-serverless';
          if (typeof health.websocketSupported === 'boolean') {
            websocketSupported = health.websocketSupported;
          }
        }
      } catch {
        // Offline or local proxy starting
      }

      if (closed) return;

      const remoteApiBase = getApiBaseUrl();
      if (externalWsUrl) {
        connectWebSocket(externalWsUrl, false);
      } else if (
        isVercelRuntime ||
        !websocketSupported ||
        (isGenuineNativeApp() && Boolean(remoteApiBase))
      ) {
        startServerlessLoop();
      } else {
        const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        connectWebSocket(`${protocol}//${window.location.host}/ws`, true);
      }
    };

    const handleVisibilityOrOnline = () => {
      if (closed) return;
      if (
        signalingModeRef.current === 'websocket' &&
        (!wsRef.current || wsRef.current.readyState === WebSocket.CLOSED)
      ) {
        wsAttempt = 0;
        if (reconnectTimer) clearTimeout(reconnectTimer);
        const wsUrl =
          externalWsUrl || `${window.location.protocol === 'https:' ? 'wss:' : 'ws:'}//${window.location.host}/ws`;
        connectWebSocket(wsUrl, !externalWsUrl);
      }
    };

    window.addEventListener('online', handleVisibilityOrOnline);
    document.addEventListener('visibilitychange', handleVisibilityOrOnline);
    void bootstrap();

    return () => {
      closed = true;
      window.removeEventListener('online', handleVisibilityOrOnline);
      document.removeEventListener('visibilitychange', handleVisibilityOrOnline);
      if (pingTimer) clearInterval(pingTimer);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (pollTimer) clearTimeout(pollTimer);
      wsRef.current?.close();
    };
  }, [deviceId, platform]);

  // Merge connecting state cleanly into peers
  const peers = useMemo<PeerDevice[]>(() => {
    return rawPeers.map((peer) => {
      const isConnecting = connectingPeerIds.has(peer.id) && !peer.paired;
      return {
        ...peer,
        connectionStatus: peer.paired ? 'connected' : isConnecting ? 'connecting' : 'available',
      };
    });
  }, [connectingPeerIds, rawPeers]);

  const connectedPeers = useMemo(() => peers.filter((p) => p.paired), [peers]);

  const updateSettings = useCallback(
    (patch: Partial<QuickShareSettings>) => {
      setSettings((prev) => {
        const next = { ...prev, ...patch };
        saveSettings(next);
        if (
          patch.deviceName !== undefined ||
          patch.discoverable !== undefined ||
          patch.backgroundReceivingEnabled !== undefined
        ) {
          sendWs({
            type: 'device:update',
            name: next.deviceName,
            discoverable: next.discoverable,
            backgroundCapable: next.backgroundReceivingEnabled,
          });
        }
        return next;
      });
    },
    [sendWs]
  );

  const scanNearbyDevices = useCallback(() => {
    setIsScanning(true);
    const native = getNativeBridge();
    if (native?.startBleScan) {
      void native.startBleScan();
    }
    sendWs({
      type: 'device:update',
      name: settingsRef.current.deviceName,
      discoverable: settingsRef.current.discoverable,
      trustedIds: trustedDevicesRef.current.map((d) => d.id),
    });
    setTimeout(() => setIsScanning(false), 900);
  }, [sendWs]);

  const scanBluetoothNearby = useCallback(async () => {
    setConnectionError(null);
    const prevStatus = bluetoothStatus;
    setBluetoothStatus('scanning');

    const native = getNativeBridge();
    if (native?.startBleScan) {
      try {
        await native.startBleScan();
        await refreshBluetoothStatus();
        return;
      } catch {
        setBluetoothStatus('disabled');
        return;
      }
    }

    const result = await scanQuickShareBleDevice();
    if (result.ok && result.handshake) {
      await refreshBluetoothStatus();
      if (result.handshake.pairingCode) {
        sendWs({ type: 'pair:by-code', code: result.handshake.pairingCode });
        setPairingMessage(`Found ${result.handshake.deviceName} via Bluetooth LE. Connecting...`);
      } else {
        setPairingMessage(`Verified QuickShare BLE device: ${result.handshake.deviceName}`);
      }
      return;
    }

    if (result.errorStatus) {
      setBluetoothStatus(result.errorStatus);
      setConnectionError({
        code: result.errorStatus === 'permission-denied' ? 'permission-denied' : 'bluetooth-disabled',
        title:
          result.errorStatus === 'permission-denied'
            ? 'Bluetooth permission denied'
            : result.errorStatus === 'unsupported'
            ? 'Web Bluetooth unavailable here'
            : 'Bluetooth is turned off',
        message: result.errorMessage || 'Unable to scan Bluetooth LE devices.',
        recoverySteps: [
          'Turn on Bluetooth in your device settings and allow site permissions.',
          'You can also connect immediately using Nearby Discovery, QR Code, or the 6-digit code.',
        ],
        severity: 'warning',
      });
    } else {
      setBluetoothStatus(prevStatus === 'scanning' ? 'available' : prevStatus);
      if (result.errorMessage) {
        setPairingError(result.errorMessage);
      }
    }
  }, [bluetoothStatus, refreshBluetoothStatus, sendWs]);

  const pairWithCode = useCallback(
    (code: string) => {
      setPairingError(null);
      setPairingMessage(null);
      const cleaned = code.replace(/\D/g, '');
      if (cleaned.length !== 6) {
        setPairingError('Enter all 6 digits of the pairing code.');
        return;
      }
      sendWs({ type: 'pair:by-code', code: cleaned });
    },
    [sendWs]
  );

  const requestPairWithPeer = useCallback(
    (peerId: string) => {
      setPairingError(null);
      setConnectionError(null);
      setConnectingPeerIds((prev) => new Set(prev).add(peerId));
      sendWs({ type: 'pair:request', targetId: peerId });
      setPairingMessage('Connection request sent. Waiting for acceptance...');
      setTimeout(() => setPairingMessage(null), 4000);
    },
    [sendWs]
  );

  const respondToPairPrompt = useCallback(
    (accept: boolean, rememberTrusted = false) => {
      if (!incomingPairPrompt) return;
      if (accept && rememberTrusted) {
        rememberTrustedDevice(incomingPairPrompt);
      }
      sendWs({
        type: 'pair:respond',
        targetId: incomingPairPrompt.id,
        accept,
        trust: rememberTrusted,
      });
      setIncomingPairPrompt(null);
    },
    [incomingPairPrompt, rememberTrustedDevice, sendWs]
  );

  const disconnectPeer = useCallback(
    (peerId: string) => {
      sendWs({ type: 'pair:disconnect', targetId: peerId });
    },
    [sendWs]
  );

  const refreshPairingCode = useCallback(() => {
    sendWs({ type: 'code:refresh' });
  }, [sendWs]);

  const addSelectedFiles = useCallback((items: SelectedFileItem[]) => {
    setSelectedFiles((prev) => {
      const seen = new Set(prev.map((f) => `${f.name}:${f.size}`));
      const uniqueNew = items.filter((item) => {
        const key = `${item.name}:${item.size}`;
        if (seen.has(key)) {
          if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
          return false;
        }
        seen.add(key);
        return true;
      });
      return [...prev, ...uniqueNew];
    });
  }, []);

  const removeSelectedFile = useCallback((fileId: string) => {
    setSelectedFiles((prev) => {
      const target = prev.find((f) => f.id === fileId);
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((f) => f.id !== fileId);
    });
  }, []);

  const clearSelectedFiles = useCallback(() => {
    setSelectedFiles((prev) => {
      for (const f of prev) {
        if (f.previewUrl) URL.revokeObjectURL(f.previewUrl);
      }
      return [];
    });
  }, []);

  const queuePendingDelivery = useCallback(
    (
      target: { id: string; name: string; platform: PlatformType },
      filesToSend?: SelectedFileItem[],
      reason = 'Device is currently offline. Waiting for device to become reachable.'
    ) => {
      const items = filesToSend || selectedFiles;
      if (items.length === 0) return null;
      const metas: TransferFileMeta[] = items.map((item) => ({
        id: item.id,
        name: item.name,
        extension: item.extension,
        size: item.size,
        mimeType: item.mimeType,
        category: item.category,
        relativePath: item.relativePath,
      }));
      const totalBytes = metas.reduce((sum, f) => sum + f.size, 0);
      const id = crypto.randomUUID();

      setPendingDeliveries((prev) => [
        {
          id,
          targetPeerId: target.id,
          targetPeerName: target.name,
          targetPeerPlatform: target.platform,
          items: [...items],
          files: metas,
          totalBytes,
          status: 'waiting-for-device',
          reason,
          createdAt: Date.now(),
          lastAttemptAt: Date.now(),
        },
        ...prev,
      ]);
      return id;
    },
    [selectedFiles]
  );

  const cancelPendingDelivery = useCallback((id: string) => {
    setPendingDeliveries((prev) => prev.filter((p) => p.id !== id));
  }, []);

  const sendFilesToPeer = useCallback(
    (peer: PeerDevice, filesToSend?: SelectedFileItem[]) => {
      const items = filesToSend || selectedFiles;
      if (items.length === 0) return null;

      if (!wsConnected || !peer.backgroundCapable && peer.connectionStatus === 'disconnected') {
        return queuePendingDelivery(
          peer,
          items,
          'Receiving device is unavailable. Delivery queued locally and will retry automatically.'
        );
      }

      const transferId = crypto.randomUUID();
      const metas: TransferFileMeta[] = items.map((item) => ({
        id: item.id,
        name: item.name,
        extension: item.extension,
        size: item.size,
        mimeType: item.mimeType,
        category: item.category,
        relativePath: item.relativePath,
      }));
      const totalBytes = metas.reduce((sum, f) => sum + f.size, 0);

      const control: SendControl = {
        transferId,
        targetId: peer.id,
        targetName: peer.name,
        targetPlatform: peer.platform,
        items: [...items],
        metas,
        totalBytes,
        startedAt: Date.now(),
        paused: false,
        cancelled: false,
        transportMode: settingsRef.current.preferDirectP2P ? 'webrtc' : 'relay',
        connectionMethod: settingsRef.current.preferDirectP2P ? 'webrtc-p2p' : 'local-relay',
        resumeFromFileIndex: 0,
        resumeFromOffset: 0,
        bytesSentTotal: 0,
      };
      sendControlsRef.current.set(transferId, control);

      upsertActiveTransfer({
        transferId,
        direction: 'send',
        peerId: peer.id,
        peerName: peer.name,
        peerPlatform: peer.platform,
        files: metas,
        currentFileIndex: 0,
        currentFileProgress: 0,
        bytesTransferred: 0,
        totalBytes,
        speedBytesPerSec: 0,
        etaSeconds: null,
        status: 'pending-approval',
        transportMode: control.transportMode,
        connectionMethod: control.connectionMethod,
        startedAt: Date.now(),
        completedFilesCount: 0,
      });

      const sent = sendWs({
        type: 'transfer:offer',
        targetId: peer.id,
        transferId,
        files: metas,
        totalBytes,
      });

      if (!sent) {
        queuePendingDelivery(peer, items, 'Local signaling is offline. Waiting to reconnect.');
      }

      return transferId;
    },
    [queuePendingDelivery, selectedFiles, sendWs, upsertActiveTransfer, wsConnected]
  );

  const retryPendingDelivery = useCallback(
    (id: string) => {
      const pending = pendingDeliveriesRef.current.find((p) => p.id === id);
      if (!pending) return;
      const onlinePeer = rawPeers.find((p) => p.id === pending.targetPeerId);
      if (!onlinePeer) {
        setPendingDeliveries((prev) =>
          prev.map((p) =>
            p.id === id
              ? {
                  ...p,
                  lastAttemptAt: Date.now(),
                  reason: `${pending.targetPeerName} is still unreachable. QuickShare will retry automatically when it connects.`,
                }
              : p
          )
        );
        return;
      }
      setPendingDeliveries((prev) => prev.filter((p) => p.id !== id));
      sendFilesToPeer(onlinePeer, pending.items);
    },
    [rawPeers, sendFilesToPeer]
  );

  const cancelTransfer = useCallback(
    async (transferId: string) => {
      const ctrl = sendControlsRef.current.get(transferId);
      if (ctrl) {
        ctrl.cancelled = true;
        ctrl.pc?.close();
        sendWs({ type: 'transfer:cancel', targetId: ctrl.targetId, transferId });
        addHistoryEntry({
          id: transferId,
          direction: 'send',
          peerName: ctrl.targetName,
          peerPlatform: ctrl.targetPlatform,
          files: ctrl.metas.map((m) => ({
            id: m.id,
            name: m.name,
            extension: m.extension,
            size: m.size,
            mimeType: m.mimeType,
            category: m.category,
          })),
          totalBytes: ctrl.totalBytes,
          status: 'cancelled',
          timestamp: Date.now(),
          durationMs: Date.now() - ctrl.startedAt,
          transportMode: ctrl.transportMode,
        });
      }

      const sess = receiveSessionsRef.current.get(transferId);
      if (sess) {
        sess.cancelled = true;
        for (const f of sess.files) {
          if (f.writable && !f.finalized) {
            try {
              await f.writable.abort();
            } catch {
              // Ignore abort errors
            }
          }
        }
        sess.pc?.close();
        sendWs({ type: 'transfer:cancel', targetId: sess.senderId, transferId });
        receiveSessionsRef.current.delete(transferId);
      }

      updateActiveTransfer(transferId, (prev) => ({
        ...prev,
        status: 'cancelled',
      }));
    },
    [addHistoryEntry, sendWs, updateActiveTransfer]
  );

  const pauseTransfer = useCallback(
    (transferId: string) => {
      const ctrl = sendControlsRef.current.get(transferId);
      if (!ctrl) return;
      ctrl.paused = true;
      sendWs({ type: 'transfer:pause', targetId: ctrl.targetId, transferId });
      updateActiveTransfer(transferId, (prev) => ({ ...prev, status: 'paused' }));
    },
    [sendWs, updateActiveTransfer]
  );

  const resumeTransfer = useCallback(
    (transferId: string) => {
      const ctrl = sendControlsRef.current.get(transferId);
      if (!ctrl || ctrl.cancelled) return;
      ctrl.paused = false;
      updateActiveTransfer(transferId, (prev) => ({ ...prev, status: 'transferring' }));
      void streamFilesToPeer(ctrl);
    },
    [streamFilesToPeer, updateActiveTransfer]
  );

  const retryTransfer = useCallback(
    (transferId: string) => {
      const ctrl = sendControlsRef.current.get(transferId);
      if (!ctrl) return;
      const targetPeer = peers.find((p) => p.id === ctrl.targetId);
      if (!targetPeer) {
        updateActiveTransfer(transferId, (prev) => ({
          ...prev,
          errorMessage: 'Target device is offline. Reconnect first to retry.',
        }));
        return;
      }
      ctrl.cancelled = false;
      ctrl.paused = false;
      ctrl.resumeFromFileIndex = 0;
      ctrl.resumeFromOffset = 0;
      ctrl.bytesSentTotal = 0;
      ctrl.startedAt = Date.now();
      updateActiveTransfer(transferId, (prev) => ({
        ...prev,
        status: 'pending-approval',
        bytesTransferred: 0,
        currentFileIndex: 0,
        currentFileProgress: 0,
        completedFilesCount: 0,
        errorMessage: undefined,
      }));
      sendWs({
        type: 'transfer:offer',
        targetId: targetPeer.id,
        transferId,
        files: ctrl.metas,
        totalBytes: ctrl.totalBytes,
      });
    },
    [peers, sendWs, updateActiveTransfer]
  );

  const dismissTransfer = useCallback((transferId: string) => {
    setActiveTransfers((prev) => prev.filter((t) => t.transferId !== transferId));
  }, []);

  const chooseSaveDirectory = useCallback(async () => {
    try {
      const handle = await pickSaveDirectory();
      if (handle) {
        setSaveDirectoryHandle(handle);
        setSaveDirectoryName(handle.name);
        return handle.name;
      }
    } catch {
      // Cancelled directory picker
    }
    return null;
  }, []);

  const resetSaveDirectory = useCallback(() => {
    setSaveDirectoryHandle(null);
    setSaveDirectoryName(getDefaultSaveDestinationLabel());
  }, []);

  const requestNotifications = useCallback(async () => {
    const result = await requestOSNotificationPermission();
    setNotificationPermission(result);
    if (result === 'granted') {
      updateSettings({ notificationsEnabled: true });
      sendOSNotification(
        'QuickShare notifications enabled',
        'You will receive alerts for incoming and completed transfers.'
      );
    }
    return result;
  }, [updateSettings]);

  const openHistoryFile = useCallback(async (fileId: string, savedName: string) => {
    const blob = await getCachedBlob(fileId);
    if (!blob) return false;
    if (isGenuineNativeApp()) {
      const nativeRes = await saveFileNatively(blob, savedName);
      if (nativeRes.saved) return true;
    }
    triggerBrowserDownload(blob, savedName);
    return true;
  }, []);

  const removeHistoryEntry = useCallback((id: string) => {
    setHistory((prev) => {
      const next = prev.filter((item) => item.id !== id);
      saveHistory(next);
      return next;
    });
  }, []);

  const clearHistory = useCallback(async () => {
    setHistory([]);
    saveHistory([]);
    await clearCachedBlobs();
  }, []);

  const discoveryState: DiscoveryState = useMemo(() => {
    if (!wsConnected) return 'offline';
    const hasConnecting =
      connectingPeerIds.size > 0 ||
      activeTransfers.some((t) => t.status === 'connecting' || t.status === 'pending-approval');
    if (hasConnecting) return 'connecting';
    if (peers.some((p) => p.paired)) return 'connected';
    if (isScanning) return 'searching';
    if (peers.length > 0) return 'available';
    return 'none';
  }, [activeTransfers, connectingPeerIds.size, isScanning, peers, wsConnected]);

  // Explicit 6-state Discoverability State Machine
  const discoverabilityState: DiscoverabilityState = useMemo(() => {
    if (!settings.discoverable) return 'disabled';
    if (!isOnline || !wsConnected) return 'unavailable';
    if (connectedPeers.length > 0) return 'connected';
    if (isScanning) return 'searching';
    if (peers.length > 0) return 'available';
    return 'discoverable';
  }, [connectedPeers.length, isOnline, isScanning, peers.length, settings.discoverable, wsConnected]);

  return {
    deviceId,
    platform,
    settings,
    updateSettings,
    wsConnected,
    signalingMode,
    relaySupported,
    isOnline,
    isScanning,
    discoveryState,
    discoverabilityState,
    bluetoothStatus,
    bluetoothDetail,
    refreshBluetoothStatus,
    scanBluetoothNearby,
    pairingCode,
    peers,
    connectedPeers,
    trustedDevices,
    forgetTrustedDevice,
    pairingError,
    pairingMessage,
    connectionError,
    dismissConnectionError: () => setConnectionError(null),
    clearPairingFeedback: () => {
      setPairingError(null);
      setPairingMessage(null);
    },
    incomingPairPrompt,
    respondToPairPrompt,
    scanNearbyDevices,
    pairWithCode,
    requestPairWithPeer,
    disconnectPeer,
    refreshPairingCode,
    selectedFiles,
    addSelectedFiles,
    removeSelectedFile,
    clearSelectedFiles,
    selectedRecipientId,
    setSelectedRecipientId,
    sendFilesToPeer,
    pendingDeliveries,
    queuePendingDelivery,
    retryPendingDelivery,
    cancelPendingDelivery,
    deepLinkedTransferId,
    clearDeepLinkedTransfer: () => setDeepLinkedTransferId(null),
    incomingOffers,
    acceptIncomingOffer,
    declineIncomingOffer,
    activeTransfers,
    cancelTransfer,
    pauseTransfer,
    resumeTransfer,
    retryTransfer,
    dismissTransfer,
    history,
    openHistoryFile,
    getFileBlob: getCachedBlob,
    removeHistoryEntry,
    clearHistory,
    saveDirectoryName,
    hasCustomSaveDirectory: Boolean(saveDirectoryHandle),
    chooseSaveDirectory,
    resetSaveDirectory,
    notificationPermission,
    requestNotifications,
  };
}
