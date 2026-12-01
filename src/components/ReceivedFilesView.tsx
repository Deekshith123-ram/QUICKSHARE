import { useMemo, useState } from 'react';
import {
  Download,
  Eye,
  FolderOpen,
  Inbox,
  Search,
  Share2,
  Trash2,
} from 'lucide-react';
import type { IncomingTransferOffer, TransferHistoryEntry } from '../types/quickshare';
import {
  formatBytes,
  formatTimestamp,
  isWebShareFilesSupported,
  shareFileNatively,
  triggerBrowserDownload,
} from '../utils/fileHelpers';
import { FileCategoryIcon, PlatformIcon } from './DeviceIcon';

interface ReceivedFilesViewProps {
  history: TransferHistoryEntry[];
  incomingOffers: IncomingTransferOffer[];
  saveDirectoryName: string;
  getFileBlob: (fileId: string) => Promise<Blob | null>;
  onSelectReceivedEntry: (entry: TransferHistoryEntry, fileId?: string) => void;
  onOpenOffer: (offer: IncomingTransferOffer) => void;
  onRemoveEntry: (id: string) => void;
}

export function ReceivedFilesView({
  history,
  incomingOffers,
  saveDirectoryName,
  getFileBlob,
  onSelectReceivedEntry,
  onOpenOffer,
  onRemoveEntry,
}: ReceivedFilesViewProps) {
  const [query, setQuery] = useState('');
  const [statusFeedback, setStatusFeedback] = useState<string | null>(null);

  const receivedEntries = useMemo(() => {
    const q = query.trim().toLowerCase();
    return history.filter((entry) => {
      if (entry.direction !== 'receive') return false;
      if (!q) return true;
      const matchesPeer = entry.peerName.toLowerCase().includes(q);
      const matchesFile = entry.files.some((f) => (f.savedName || f.name).toLowerCase().includes(q));
      return matchesPeer || matchesFile;
    });
  }, [history, query]);

  const handleQuickExport = async (fileId: string, filename: string) => {
    const blob = await getFileBlob(fileId);
    if (!blob) {
      setStatusFeedback(`"${filename}" was saved directly to ${saveDirectoryName} and is not in browser cache.`);
      return;
    }
    triggerBrowserDownload(blob, filename);
  };

  const handleQuickShare = async (fileId: string, filename: string, mimeType: string) => {
    const blob = await getFileBlob(fileId);
    if (!blob) {
      setStatusFeedback(`"${filename}" is saved on disk in ${saveDirectoryName}.`);
      return;
    }
    const res = await shareFileNatively(blob, filename, mimeType);
    if (res === 'unsupported') {
      setStatusFeedback('OS Share Sheet for files is not supported in this browser. Use Save / Export instead.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Received Files
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Preview, open, save, or share files received from other devices. Removing an item only clears QuickShare
            history.
          </p>
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search received files"
            className="w-full min-h-[40px] pl-9 pr-3 rounded-xl border border-slate-200 dark:border-[#212936] bg-white dark:bg-[#131820] text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0D6E6E] dark:focus:ring-[#14B8A6]"
          />
        </div>
      </div>

      {statusFeedback ? (
        <div className="rounded-xl border border-slate-200 dark:border-[#2A3444] bg-white dark:bg-[#131820] px-4 py-3 flex items-center justify-between gap-3 text-xs text-slate-700 dark:text-slate-200">
          <span>{statusFeedback}</span>
          <button
            type="button"
            onClick={() => setStatusFeedback(null)}
            className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 font-medium"
          >
            Dismiss
          </button>
        </div>
      ) : null}

      {/* Pending Incoming Requests */}
      {incomingOffers.length > 0 ? (
        <section className="rounded-2xl border border-[#0D6E6E]/30 dark:border-[#14B8A6]/40 bg-[#0D6E6E]/5 dark:bg-[#14B8A6]/10 overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#0D6E6E]/15 dark:border-[#14B8A6]/20 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Incoming Transfer Requests ({incomingOffers.length})
            </h2>
          </div>
          <div className="divide-y divide-[#0D6E6E]/15 dark:divide-[#14B8A6]/20">
            {incomingOffers.map((offer) => (
              <div key={offer.transferId} className="px-5 py-3.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-lg bg-white dark:bg-[#131820] flex items-center justify-center text-slate-700 dark:text-slate-200 shrink-0">
                    <PlatformIcon platform={offer.senderPlatform} className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                      From {offer.senderName} ({offer.senderPlatform})
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-300">
                      {offer.files.length} {offer.files.length === 1 ? 'file' : 'files'} ·{' '}
                      <span className="font-mono tabular-nums">{formatBytes(offer.totalBytes)}</span>
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenOffer(offer)}
                  className="min-h-[38px] px-4 rounded-lg bg-[#0D6E6E] hover:bg-[#0A5858] dark:bg-[#14B8A6] dark:hover:bg-[#2DD4BF] text-white dark:text-[#0B0E13] text-xs font-semibold shrink-0"
                >
                  Review
                </button>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {/* Received Files List */}
      <section className="rounded-2xl border border-slate-200 dark:border-[#212936] bg-white dark:bg-[#131820] overflow-hidden">
        {receivedEntries.length === 0 ? (
          <div className="p-12 text-center">
            <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-[#1A212C] flex items-center justify-center text-slate-500 dark:text-slate-400 mx-auto mb-3">
              <Inbox className="w-6 h-6" aria-hidden="true" />
            </div>
            <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
              {query.trim() ? 'No matching received files' : 'No received files yet'}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              Files received while QuickShare is open or running in the background appear here with sender details,
              previews, and export options.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-[#1E2633]">
            {receivedEntries.map((entry) =>
              entry.files.map((file) => {
                const displayName = file.savedName || file.name;
                const location = entry.saveLocation || saveDirectoryName;
                const canPreviewInApp = Boolean(file.hasStoredBlob);
                const statusColor =
                  entry.status === 'completed'
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-red-600 dark:text-red-400';

                return (
                  <div
                    key={`${entry.id}-${file.id}`}
                    className="px-5 py-4 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-slate-50/80 dark:hover:bg-[#1A212C]/50 transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => onSelectReceivedEntry(entry, file.id)}
                      className="flex items-start gap-3.5 min-w-0 text-left flex-1"
                    >
                      <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-[#1A212C] flex items-center justify-center text-slate-700 dark:text-slate-200 shrink-0 mt-0.5">
                        <FileCategoryIcon category={file.category} className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {displayName}
                        </p>
                        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
                          <span>{file.extension ? `.${file.extension.toUpperCase()}` : 'File'}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">{formatBytes(file.size)}</span>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1">
                            <PlatformIcon platform={entry.peerPlatform} className="w-3.5 h-3.5" />
                            <span>From {entry.peerName}</span>
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">{formatTimestamp(entry.timestamp)}</span>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
                          <span className={`font-medium capitalize ${statusColor}`}>{entry.status}</span>
                          <span aria-hidden="true">·</span>
                          <span>{canPreviewInApp ? 'Preview available' : 'Saved directly to disk'}</span>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1 truncate max-w-[220px]">
                            <FolderOpen className="w-3 h-3 shrink-0" aria-hidden="true" />
                            <span className="truncate">{location}</span>
                          </span>
                        </div>
                      </div>
                    </button>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0 self-end md:self-center">
                      <button
                        type="button"
                        onClick={() => onSelectReceivedEntry(entry, file.id)}
                        className="min-h-[36px] px-3 rounded-lg bg-[#0D6E6E] hover:bg-[#0A5858] dark:bg-[#14B8A6] dark:hover:bg-[#2DD4BF] text-white dark:text-[#0B0E13] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                      >
                        <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{canPreviewInApp ? 'Preview' : 'Details'}</span>
                      </button>

                      {file.hasStoredBlob ? (
                        <button
                          type="button"
                          onClick={() => void handleQuickExport(file.id, displayName)}
                          className="min-h-[36px] px-3 rounded-lg border border-slate-200 dark:border-[#2A3444] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1A212C] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                        >
                          <Download className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Save</span>
                        </button>
                      ) : null}

                      {file.hasStoredBlob && isWebShareFilesSupported() ? (
                        <button
                          type="button"
                          onClick={() => void handleQuickShare(file.id, displayName, file.mimeType)}
                          className="min-h-[36px] px-3 rounded-lg border border-slate-200 dark:border-[#2A3444] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1A212C] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                        >
                          <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Share</span>
                        </button>
                      ) : null}

                      <button
                        type="button"
                        onClick={() => onRemoveEntry(entry.id)}
                        aria-label={`Remove ${displayName} from QuickShare history`}
                        className="min-h-[36px] min-w-[36px] rounded-lg text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-slate-100 dark:hover:bg-[#1A212C] flex items-center justify-center transition-colors"
                      >
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}
      </section>
    </div>
  );
}
