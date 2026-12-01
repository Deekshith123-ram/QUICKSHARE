import { AlertCircle, ArrowDownLeft, ArrowUpRight, CheckCircle2, Pause, Play, RotateCcw, X } from 'lucide-react';
import type { ActiveTransfer } from '../types/quickshare';
import { formatBytes, formatEta, formatSpeed } from '../utils/fileHelpers';
import { FileCategoryIcon, PlatformIcon } from './DeviceIcon';

interface TransferProgressCardProps {
  transfer: ActiveTransfer;
  onCancel: (transferId: string) => void;
  onPause: (transferId: string) => void;
  onResume: (transferId: string) => void;
  onRetry: (transferId: string) => void;
  onDismiss: (transferId: string) => void;
}

export function TransferProgressCard({
  transfer,
  onCancel,
  onPause,
  onResume,
  onRetry,
  onDismiss,
}: TransferProgressCardProps) {
  const currentFile = transfer.files[transfer.currentFileIndex] || transfer.files[0];
  const overallPercent =
    transfer.totalBytes > 0
      ? Math.min(100, Math.round((transfer.bytesTransferred / transfer.totalBytes) * 100))
      : transfer.status === 'completed'
      ? 100
      : 0;

  const isFinished =
    transfer.status === 'completed' ||
    transfer.status === 'failed' ||
    transfer.status === 'cancelled' ||
    transfer.status === 'declined';

  const statusText = (() => {
    switch (transfer.status) {
      case 'pending-approval':
        return 'Waiting for recipient approval';
      case 'waiting-for-device':
        return 'Waiting for receiving device';
      case 'connecting':
        return 'Establishing direct connection';
      case 'transferring':
        return transfer.direction === 'send' ? 'Sending files' : 'Receiving files';
      case 'paused':
        return 'Paused';
      case 'completed':
        return 'Transfer complete';
      case 'declined':
        return 'Declined by recipient';
      case 'cancelled':
        return 'Cancelled';
      case 'failed':
        return transfer.errorMessage || 'Transfer failed';
    }
  })();

  return (
    <div className="rounded-xl border border-slate-200 dark:border-[#212936] bg-white dark:bg-[#131820] p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-lg bg-slate-100 dark:bg-[#1A212C] flex items-center justify-center text-slate-700 dark:text-slate-200 shrink-0">
            <PlatformIcon platform={transfer.peerPlatform} className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              {transfer.direction === 'send' ? (
                <ArrowUpRight className="w-4 h-4 text-[#0D6E6E] dark:text-[#2DD4BF] shrink-0" aria-hidden="true" />
              ) : (
                <ArrowDownLeft className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" aria-hidden="true" />
              )}
              <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                {transfer.direction === 'send' ? `To ${transfer.peerName}` : `From ${transfer.peerName}`}
              </h4>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {transfer.peerPlatform} ·{' '}
              {transfer.connectionMethod === 'wifi-direct'
                ? 'Wi-Fi Direct'
                : transfer.connectionMethod === 'local-network'
                ? 'Local Network'
                : transfer.transportMode === 'webrtc'
                ? 'Direct P2P (WebRTC)'
                : 'Secure Relay'}{' '}
              ·{' '}
              <span className="font-mono tabular-nums">
                {transfer.completedFilesCount}/{transfer.files.length}
              </span>{' '}
              {transfer.files.length === 1 ? 'file' : 'files'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {transfer.direction === 'send' && transfer.status === 'transferring' ? (
            <button
              type="button"
              onClick={() => onPause(transfer.transferId)}
              className="min-h-[36px] px-2.5 rounded-lg border border-slate-200 dark:border-[#2A3444] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1A212C] flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <Pause className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Pause</span>
            </button>
          ) : null}

          {transfer.direction === 'send' && transfer.status === 'paused' ? (
            <button
              type="button"
              onClick={() => onResume(transfer.transferId)}
              className="min-h-[36px] px-2.5 rounded-lg bg-[#0D6E6E] hover:bg-[#0A5858] dark:bg-[#14B8A6] dark:hover:bg-[#2DD4BF] text-white dark:text-[#0B0E13] text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <Play className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Resume</span>
            </button>
          ) : null}

          {transfer.direction === 'send' &&
          (transfer.status === 'failed' || transfer.status === 'cancelled' || transfer.status === 'declined') ? (
            <button
              type="button"
              onClick={() => onRetry(transfer.transferId)}
              className="min-h-[36px] px-2.5 rounded-lg border border-slate-200 dark:border-[#2A3444] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1A212C] flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Retry</span>
            </button>
          ) : null}

          {!isFinished ? (
            <button
              type="button"
              onClick={() => onCancel(transfer.transferId)}
              className="min-h-[36px] px-2.5 rounded-lg border border-slate-200 dark:border-[#2A3444] text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 flex items-center gap-1 transition-colors whitespace-nowrap"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Cancel</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onDismiss(transfer.transferId)}
              aria-label="Dismiss transfer card"
              className="min-h-[36px] min-w-[36px] rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1A212C] flex items-center justify-center transition-colors"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* Current file row */}
      {currentFile ? (
        <div className="mt-3.5 pt-3.5 border-t border-slate-100 dark:border-[#1E2633] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <FileCategoryIcon
              category={currentFile.category}
              className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0"
            />
            <span className="text-sm text-slate-800 dark:text-slate-200 truncate font-medium">
              {currentFile.name}
            </span>
          </div>
          <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
            {formatBytes(currentFile.size)}
          </span>
        </div>
      ) : null}

      {/* Progress bar */}
      <div className="mt-3">
        <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-[#1A212C] overflow-hidden">
          <div
            className={`h-full rounded-full transition-[width] duration-200 ease-out ${
              transfer.status === 'failed' || transfer.status === 'declined'
                ? 'bg-red-600 dark:bg-red-500'
                : transfer.status === 'completed'
                ? 'bg-emerald-600 dark:bg-emerald-500'
                : transfer.status === 'paused'
                ? 'bg-amber-500'
                : 'bg-[#0D6E6E] dark:bg-[#14B8A6]'
            }`}
            style={{ width: `${overallPercent}%` }}
          />
        </div>

        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-1.5">
            {transfer.status === 'completed' ? (
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
            ) : transfer.status === 'failed' || transfer.status === 'declined' ? (
              <AlertCircle className="w-3.5 h-3.5 text-red-600 dark:text-red-400 shrink-0" aria-hidden="true" />
            ) : null}
            <span
              className={`font-medium ${
                transfer.status === 'completed'
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : transfer.status === 'failed' || transfer.status === 'declined'
                  ? 'text-red-600 dark:text-red-400'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              {statusText}
            </span>
          </div>

          <div className="flex items-center gap-2 font-mono tabular-nums text-slate-500 dark:text-slate-400">
            <span>
              {formatBytes(transfer.bytesTransferred)} / {formatBytes(transfer.totalBytes)}
            </span>
            <span aria-hidden="true">·</span>
            <span>{overallPercent}%</span>
            {transfer.status === 'transferring' && transfer.speedBytesPerSec > 0 ? (
              <>
                <span aria-hidden="true">·</span>
                <span>{formatSpeed(transfer.speedBytesPerSec)}</span>
                <span aria-hidden="true">·</span>
                <span>{formatEta(transfer.etaSeconds)}</span>
              </>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
