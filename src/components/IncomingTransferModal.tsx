import { useEffect, useState } from 'react';
import { FolderOpen, ShieldCheck, X } from 'lucide-react';
import type { IncomingTransferOffer, PlatformType } from '../types/quickshare';
import { formatBytes, isDirectoryPickerSupported } from '../utils/fileHelpers';
import { FileCategoryIcon, PlatformIcon } from './DeviceIcon';

interface IncomingTransferModalProps {
  offer: IncomingTransferOffer | null;
  saveDirectoryName: string;
  onChooseSaveDirectory: () => Promise<string | null>;
  onAccept: (offer: IncomingTransferOffer) => void;
  onDecline: (offer: IncomingTransferOffer) => void;
  incomingPairPrompt: { id: string; name: string; platform: PlatformType } | null;
  onRespondPair: (accept: boolean, rememberTrusted?: boolean) => void;
}

export function IncomingTransferModal({
  offer,
  saveDirectoryName,
  onChooseSaveDirectory,
  onAccept,
  onDecline,
  incomingPairPrompt,
  onRespondPair,
}: IncomingTransferModalProps) {
  const [rememberTrusted, setRememberTrusted] = useState(false);

  useEffect(() => {
    setRememberTrusted(false);
  }, [incomingPairPrompt?.id]);

  if (!offer && !incomingPairPrompt) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/50 backdrop-blur-[2px] p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="incoming-dialog-title"
    >
      {offer ? (
        <div className="w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl bg-white dark:bg-[#131820] border border-slate-200 dark:border-[#212936] shadow-xl overflow-hidden">
          <div className="sm:hidden w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-700 mx-auto mt-3" />

          <div className="p-5 sm:p-6">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-11 h-11 rounded-xl bg-[#0D6E6E]/10 dark:bg-[#14B8A6]/15 text-[#0D6E6E] dark:text-[#2DD4BF] flex items-center justify-center shrink-0">
                  <PlatformIcon platform={offer.senderPlatform} className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h2
                    id="incoming-dialog-title"
                    className="text-base font-semibold text-slate-900 dark:text-slate-100 truncate"
                  >
                    Incoming files from {offer.senderName}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {offer.senderPlatform} · {offer.senderPaired ? 'Connected device' : 'Nearby device'} ·{' '}
                    <span className="font-mono tabular-nums">{formatBytes(offer.totalBytes)}</span>
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => onDecline(offer)}
                aria-label="Decline transfer"
                className="min-h-[40px] min-w-[40px] rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1A212C] flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="mt-4 max-h-56 overflow-y-auto divide-y divide-slate-100 dark:divide-[#1E2633] border border-slate-200 dark:border-[#212936] rounded-xl">
              {offer.files.map((file) => (
                <div key={file.id} className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <FileCategoryIcon
                      category={file.category}
                      className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                        {file.name}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {file.extension ? `.${file.extension}` : 'File'}
                      </p>
                    </div>
                  </div>
                  <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                    {formatBytes(file.size)}
                  </span>
                </div>
              ))}
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
              <div className="min-w-0">
                <span>Save to: </span>
                <span className="font-medium text-slate-700 dark:text-slate-200">{saveDirectoryName}</span>
                <span className="block text-[11px] mt-0.5">
                  Duplicate filenames are automatically renamed safely without overwriting.
                </span>
              </div>
              {isDirectoryPickerSupported() ? (
                <button
                  type="button"
                  onClick={() => void onChooseSaveDirectory()}
                  className="min-h-[36px] px-3 rounded-lg border border-slate-200 dark:border-[#2A3444] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1A212C] flex items-center gap-1.5 shrink-0"
                >
                  <FolderOpen className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Choose folder</span>
                </button>
              ) : null}
            </div>

            <div className="mt-5 grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => onDecline(offer)}
                className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-[#2A3444] text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1A212C] transition-colors"
              >
                Decline
              </button>
              <button
                type="button"
                onClick={() => onAccept(offer)}
                className="min-h-[44px] px-4 rounded-xl bg-[#0D6E6E] hover:bg-[#0A5858] dark:bg-[#14B8A6] dark:hover:bg-[#2DD4BF] text-white dark:text-[#0B0E13] text-sm font-semibold transition-colors"
              >
                Accept {offer.files.length === 1 ? 'File' : `${offer.files.length} Files`}
              </button>
            </div>
          </div>
        </div>
      ) : incomingPairPrompt ? (
        <div className="w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl bg-white dark:bg-[#131820] border border-slate-200 dark:border-[#212936] shadow-xl p-5 sm:p-6">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-[#0D6E6E]/10 dark:bg-[#14B8A6]/15 text-[#0D6E6E] dark:text-[#2DD4BF] flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2
                id="incoming-dialog-title"
                className="text-base font-semibold text-slate-900 dark:text-slate-100"
              >
                Connection request
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {incomingPairPrompt.name} · {incomingPairPrompt.platform}
              </p>
            </div>
          </div>

          <p className="mt-4 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            Allow <span className="font-medium text-slate-900 dark:text-slate-100">{incomingPairPrompt.name}</span> to
            connect with this device for direct file sharing?
          </p>

          <label className="mt-4 flex items-center gap-2.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={rememberTrusted}
              onChange={(e) => setRememberTrusted(e.target.checked)}
              className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 accent-[#0D6E6E] dark:accent-[#14B8A6]"
            />
            <span>Remember as a trusted device for faster reconnection</span>
          </label>

          <div className="mt-5 grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => onRespondPair(false, false)}
              className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-[#2A3444] text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1A212C] transition-colors"
            >
              Reject
            </button>
            <button
              type="button"
              onClick={() => onRespondPair(true, rememberTrusted)}
              className="min-h-[44px] px-4 rounded-xl bg-[#0D6E6E] hover:bg-[#0A5858] dark:bg-[#14B8A6] dark:hover:bg-[#2DD4BF] text-white dark:text-[#0B0E13] text-sm font-semibold transition-colors"
            >
              Accept & Connect
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
