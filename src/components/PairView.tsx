import { useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import {
  Bluetooth,
  Camera,
  Check,
  Copy,
  Link2,
  RefreshCw,
  Send,
  ShieldCheck,
  Trash2,
  Unplug,
  X,
} from 'lucide-react';
import type { BluetoothStatus, PeerDevice, PlatformType, TrustedDeviceRecord } from '../types/quickshare';
import { QUICKSHARE_BLE_SERVICE_UUID } from '../utils/bluetooth';
import { formatPairingCode } from '../utils/fileHelpers';
import { PlatformIcon } from './DeviceIcon';
import { QrCodeDisplay } from './QrCodeDisplay';

interface PairViewProps {
  deviceName: string;
  platform: PlatformType;
  pairingCode: string;
  peers: PeerDevice[];
  trustedDevices: TrustedDeviceRecord[];
  bluetoothStatus: BluetoothStatus;
  bluetoothDetail: string;
  isScanning: boolean;
  pairingError: string | null;
  pairingMessage: string | null;
  onClearFeedback: () => void;
  onRefreshCode: () => void;
  onPairByCode: (code: string) => void;
  onRequestPair: (peerId: string) => void;
  onDisconnectPeer: (peerId: string) => void;
  onForgetTrustedDevice: (peerId: string) => void;
  onScanNearby: () => void;
  onScanBluetooth: () => Promise<void>;
  onSelectPeerForSend: (peer: PeerDevice) => void;
}

export function PairView({
  deviceName,
  platform,
  pairingCode,
  peers,
  trustedDevices,
  bluetoothStatus,
  bluetoothDetail,
  isScanning,
  pairingError,
  pairingMessage,
  onClearFeedback,
  onRefreshCode,
  onPairByCode,
  onRequestPair,
  onDisconnectPeer,
  onForgetTrustedDevice,
  onScanNearby,
  onScanBluetooth,
  onSelectPeerForSend,
}: PairViewProps) {
  const [codeInput, setCodeInput] = useState('');
  const [copiedType, setCopiedType] = useState<'code' | 'link' | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const pairingUrl =
    typeof window !== 'undefined' && pairingCode
      ? `${window.location.origin}/?pair=${pairingCode}`
      : '';

  const copyValue = async (text: string, type: 'code' | 'link') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedType(type);
      setTimeout(() => setCopiedType(null), 2000);
    } catch {
      // Clipboard blocked
    }
  };

  useEffect(() => {
    if (!cameraOpen) return;
    let cancelled = false;
    let stream: MediaStream | null = null;
    let frameId = 0;

    const startCamera = async () => {
      setCameraError(null);
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraError('Camera access is not supported in this browser.');
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' },
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        await video.play();

        const scanFrame = () => {
          if (cancelled) return;
          const v = videoRef.current;
          const canvas = canvasRef.current;
          if (v && canvas && v.readyState === v.HAVE_ENOUGH_DATA) {
            canvas.width = v.videoWidth;
            canvas.height = v.videoHeight;
            const ctx = canvas.getContext('2d', { willReadFrequently: true });
            if (ctx) {
              ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
              const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
              const decoded = jsQR(imgData.data, imgData.width, imgData.height);
              if (decoded?.data) {
                const match = decoded.data.match(/(\d{6})/);
                if (match) {
                  onPairByCode(match[1]);
                  setCameraOpen(false);
                  return;
                }
              }
            }
          }
          frameId = requestAnimationFrame(scanFrame);
        };
        frameId = requestAnimationFrame(scanFrame);
      } catch {
        setCameraError('Unable to access camera. Check camera permissions or enter the 6-digit code manually.');
      }
    };

    void startCamera();

    return () => {
      cancelled = true;
      cancelAnimationFrame(frameId);
      if (stream) {
        stream.getTracks().forEach((t) => t.stop());
      }
    };
  }, [cameraOpen, onPairByCode]);

  const handleSubmitCode = (e: React.FormEvent) => {
    e.preventDefault();
    onPairByCode(codeInput);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
          Pair & Connect Devices
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Pair across Android, iPhone, Windows, and Mac via Bluetooth LE, QR code, 6-digit code, or nearby discovery.
        </p>
      </div>

      {pairingError ? (
        <div className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 px-4 py-3 flex items-center justify-between gap-3 text-sm text-red-700 dark:text-red-300">
          <span>{pairingError}</span>
          <button
            type="button"
            onClick={onClearFeedback}
            aria-label="Dismiss error"
            className="p-1 rounded-md hover:bg-red-100 dark:hover:bg-red-900/40"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      ) : null}

      {pairingMessage ? (
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/30 px-4 py-3 flex items-center justify-between gap-3 text-sm text-emerald-800 dark:text-emerald-300">
          <span>{pairingMessage}</span>
          <button
            type="button"
            onClick={onClearFeedback}
            aria-label="Dismiss message"
            className="p-1 rounded-md hover:bg-emerald-100 dark:hover:bg-emerald-900/40"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      ) : null}

      {/* Bluetooth LE Nearby Discovery Card */}
      <section className="rounded-2xl border border-slate-200 dark:border-[#212936] bg-white dark:bg-[#131820] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-blue-500/10 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
            <Bluetooth className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Bluetooth Low Energy Discovery
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
              {bluetoothDetail}
            </p>
            <p className="text-[11px] font-mono text-slate-400 mt-1 truncate">
              Service UUID: {QUICKSHARE_BLE_SERVICE_UUID}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void onScanBluetooth()}
          disabled={bluetoothStatus === 'scanning'}
          className="min-h-[42px] px-4 rounded-xl border border-slate-200 dark:border-[#2A3444] text-sm font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-[#1A212C] inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
        >
          <Bluetooth className="w-4 h-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
          <span>{bluetoothStatus === 'scanning' ? 'Scanning BLE...' : 'Scan QuickShare BLE'}</span>
        </button>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
        <section className="rounded-2xl border border-slate-200 dark:border-[#212936] bg-white dark:bg-[#131820] p-5 sm:p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Your pairing code
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {deviceName} · {platform}
                </p>
              </div>
              <button
                type="button"
                onClick={onRefreshCode}
                className="min-h-[38px] px-3 rounded-lg border border-slate-200 dark:border-[#2A3444] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1A212C] flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>New code</span>
              </button>
            </div>

            <div className="mt-5 flex flex-col sm:flex-row items-center gap-6">
              <QrCodeDisplay value={pairingUrl} size={168} />

              <div className="flex-1 w-full text-center sm:text-left">
                <p className="text-xs text-slate-500 dark:text-slate-400">Temporary 6-digit code</p>
                <p className="mt-1 text-3xl font-mono font-semibold tracking-wider tabular-nums text-slate-900 dark:text-slate-100">
                  {pairingCode ? formatPairingCode(pairingCode) : '--- ---'}
                </p>
                <p className="mt-2 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  Scan this QR code with an iPhone or Android camera, or enter the 6-digit code on Windows or Mac.
                </p>

                <div className="mt-4 flex flex-wrap justify-center sm:justify-start gap-2">
                  <button
                    type="button"
                    disabled={!pairingCode}
                    onClick={() => void copyValue(pairingCode, 'code')}
                    className="min-h-[40px] px-3.5 rounded-lg border border-slate-200 dark:border-[#2A3444] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1A212C] flex items-center gap-1.5 transition-colors disabled:opacity-50"
                  >
                    {copiedType === 'code' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    <span>{copiedType === 'code' ? 'Copied code' : 'Copy code'}</span>
                  </button>

                  <button
                    type="button"
                    disabled={!pairingUrl}
                    onClick={() => void copyValue(pairingUrl, 'link')}
                    className="min-h-[40px] px-3.5 rounded-lg border border-slate-200 dark:border-[#2A3444] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1A212C] flex items-center gap-1.5 transition-colors disabled:opacity-50"
                  >
                    {copiedType === 'link' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                    ) : (
                      <Link2 className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    <span>{copiedType === 'link' ? 'Copied link' : 'Copy link'}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 dark:border-[#212936] bg-white dark:bg-[#131820] p-5 sm:p-6 flex flex-col justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Connect to another device
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Enter a 6-digit code shown on the other device or scan its QR code.
            </p>

            <form onSubmit={handleSubmitCode} className="mt-5">
              <label htmlFor="pair-code-input" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                6-digit pairing code
              </label>
              <div className="flex items-stretch gap-2.5">
                <input
                  id="pair-code-input"
                  type="text"
                  inputMode="numeric"
                  maxLength={7}
                  value={codeInput}
                  onChange={(e) => setCodeInput(e.target.value.replace(/[^\d\s]/g, ''))}
                  placeholder="482 915"
                  className="flex-1 min-w-0 min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-[#2A3444] bg-slate-50 dark:bg-[#0B0E13] text-base font-mono tracking-wider text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0D6E6E] dark:focus:ring-[#14B8A6]"
                />
                <button
                  type="submit"
                  className="min-h-[44px] px-5 rounded-xl bg-[#0D6E6E] hover:bg-[#0A5858] dark:bg-[#14B8A6] dark:hover:bg-[#2DD4BF] text-white dark:text-[#0B0E13] text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
                >
                  Connect
                </button>
              </div>
            </form>

            <div className="mt-5 pt-5 border-t border-slate-100 dark:border-[#1E2633]">
              {!cameraOpen ? (
                <button
                  type="button"
                  onClick={() => setCameraOpen(true)}
                  className="w-full min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-[#2A3444] text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1A212C] flex items-center justify-center gap-2 transition-colors"
                >
                  <Camera className="w-4 h-4" aria-hidden="true" />
                  <span>Scan QR Code with Camera</span>
                </button>
              ) : (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      Point camera at a QuickShare QR code
                    </span>
                    <button
                      type="button"
                      onClick={() => setCameraOpen(false)}
                      className="text-xs font-medium text-slate-500 hover:text-slate-900 dark:hover:text-slate-100"
                    >
                      Close camera
                    </button>
                  </div>
                  {cameraError ? (
                    <p className="text-xs text-red-600 dark:text-red-400">{cameraError}</p>
                  ) : (
                    <div className="relative rounded-xl overflow-hidden bg-slate-950 aspect-video">
                      <video ref={videoRef} playsInline muted className="w-full h-full object-cover" />
                      <canvas ref={canvasRef} className="hidden" />
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </section>
      </div>

      {/* Nearby & Connected Devices */}
      <section className="rounded-2xl border border-slate-200 dark:border-[#212936] bg-white dark:bg-[#131820] overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-[#212936] flex items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Nearby & Connected Devices
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {peers.length === 0
                ? 'No other QuickShare devices discovered yet'
                : `${peers.length} ${peers.length === 1 ? 'device' : 'devices'} reachable`}
            </p>
          </div>
          <button
            type="button"
            onClick={onScanNearby}
            className="min-h-[38px] px-3.5 rounded-lg border border-slate-200 dark:border-[#2A3444] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1A212C] flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isScanning ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>{isScanning ? 'Scanning' : 'Refresh'}</span>
          </button>
        </div>

        {peers.length === 0 ? (
          <div className="p-8 text-center">
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">No nearby devices detected</p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto leading-relaxed">
              Open QuickShare on Android, iPhone, Windows, or Mac, or scan the QR code above to establish a direct
              session.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-[#1E2633]">
            {peers.map((peer) => (
              <div
                key={peer.id}
                className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3"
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
                      {peer.connectionStatus === 'connected'
                        ? 'Connected'
                        : peer.connectionStatus === 'connecting'
                        ? 'Connecting'
                        : 'Available nearby'}
                      {peer.trusted ? ' · Trusted' : ''}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {peer.connectionStatus === 'connected' ? (
                    <>
                      <button
                        type="button"
                        onClick={() => onSelectPeerForSend(peer)}
                        className="min-h-[40px] px-3.5 rounded-lg bg-[#0D6E6E] hover:bg-[#0A5858] dark:bg-[#14B8A6] dark:hover:bg-[#2DD4BF] text-white dark:text-[#0B0E13] text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap"
                      >
                        <Send className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Send files</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onDisconnectPeer(peer.id)}
                        className="min-h-[40px] px-3 rounded-lg border border-slate-200 dark:border-[#2A3444] text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#1A212C] flex items-center gap-1.5 transition-colors whitespace-nowrap"
                      >
                        <Unplug className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Disconnect</span>
                      </button>
                    </>
                  ) : peer.connectionStatus === 'connecting' ? (
                    <span className="text-xs font-medium text-amber-700 dark:text-amber-400 px-2">
                      Connecting...
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onRequestPair(peer.id)}
                      className="min-h-[40px] px-4 rounded-lg bg-[#0D6E6E] hover:bg-[#0A5858] dark:bg-[#14B8A6] dark:hover:bg-[#2DD4BF] text-white dark:text-[#0B0E13] text-xs font-semibold transition-colors whitespace-nowrap"
                    >
                      Connect
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Remembered Trusted Devices */}
      {trustedDevices.length > 0 ? (
        <section className="rounded-2xl border border-slate-200 dark:border-[#212936] bg-white dark:bg-[#131820] overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-[#212936] flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#0D6E6E] dark:text-[#2DD4BF]" aria-hidden="true" />
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Remembered Trusted Devices
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Devices you chose to trust for quicker mutual reconnection.
              </p>
            </div>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-[#1E2633]">
            {trustedDevices.map((td) => (
              <div key={td.id} className="px-5 py-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-lg bg-slate-100 dark:bg-[#1A212C] flex items-center justify-center text-slate-600 dark:text-slate-300 shrink-0">
                    <PlatformIcon platform={td.platform} className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">{td.name}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">{td.platform}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onForgetTrustedDevice(td.id)}
                  className="min-h-[36px] px-3 rounded-lg border border-slate-200 dark:border-[#2A3444] text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-red-600 dark:hover:text-red-400 inline-flex items-center gap-1.5"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Forget</span>
                </button>
              </div>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
