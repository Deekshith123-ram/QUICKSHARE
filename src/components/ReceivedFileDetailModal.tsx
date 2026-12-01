import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  ExternalLink,
  FileText,
  FolderOpen,
  Share2,
  Trash2,
  X,
} from 'lucide-react';
import type { TransferHistoryEntry } from '../types/quickshare';
import {
  formatBytes,
  formatTimestamp,
  isWebShareFilesSupported,
  shareFileNatively,
  triggerBrowserDownload,
} from '../utils/fileHelpers';
import { FileCategoryIcon, PlatformIcon } from './DeviceIcon';

type HistoryFileItem = TransferHistoryEntry['files'][number];

interface ReceivedFileDetailModalProps {
  entry: TransferHistoryEntry | null;
  selectedFileId?: string | null;
  getFileBlob: (fileId: string) => Promise<Blob | null>;
  onRemoveEntry: (entryId: string) => void;
  onClose: () => void;
}

const TEXT_EXTENSIONS = new Set([
  'txt',
  'md',
  'csv',
  'json',
  'xml',
  'log',
  'yaml',
  'yml',
  'ini',
  'ts',
  'tsx',
  'js',
  'jsx',
  'css',
  'html',
  'sql',
  'sh',
  'py',
  'kt',
  'swift',
  'cs',
]);

export function ReceivedFileDetailModal({
  entry,
  selectedFileId,
  getFileBlob,
  onRemoveEntry,
  onClose,
}: ReceivedFileDetailModalProps) {
  const [activeFileIndex, setActiveFileIndex] = useState(0);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [textPreview, setTextPreview] = useState<string | null>(null);
  const [loadingBlob, setLoadingBlob] = useState(false);
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (!entry) return;
    if (selectedFileId) {
      const idx = entry.files.findIndex((f) => f.id === selectedFileId);
      setActiveFileIndex(idx >= 0 ? idx : 0);
    } else {
      setActiveFileIndex(0);
    }
    setShareFeedback(null);
  }, [entry, selectedFileId]);

  const activeFile: HistoryFileItem | null =
    entry ? entry.files[activeFileIndex] || entry.files[0] || null : null;

  useEffect(() => {
    let revokedUrl: string | null = null;
    let cancelled = false;

    setBlob(null);
    setObjectUrl(null);
    setTextPreview(null);
    setShareFeedback(null);

    if (!entry || !activeFile || !activeFile.hasStoredBlob) {
      setLoadingBlob(false);
      return;
    }

    setLoadingBlob(true);
    void getFileBlob(activeFile.id)
      .then(async (loaded) => {
        if (cancelled) return;
        setLoadingBlob(false);
        if (!loaded) return;
        setBlob(loaded);

        const url = URL.createObjectURL(loaded);
        revokedUrl = url;
        setObjectUrl(url);

        const isTextLike =
          loaded.type.startsWith('text/') ||
          loaded.type === 'application/json' ||
          TEXT_EXTENSIONS.has(activeFile.extension.toLowerCase());

        if (isTextLike && loaded.size <= 512 * 1024) {
          try {
            const rawText = await loaded.text();
            if (!cancelled) {
              setTextPreview(rawText.slice(0, 40_000));
            }
          } catch {
            // Ignore text decoding errors
          }
        }
      })
      .catch(() => {
        if (!cancelled) setLoadingBlob(false);
      });

    return () => {
      cancelled = true;
      if (revokedUrl) URL.revokeObjectURL(revokedUrl);
    };
  }, [activeFile, entry, getFileBlob]);

  if (!entry || !activeFile) return null;

  const displayName = activeFile.savedName || activeFile.name;
  const saveLocation = entry.saveLocation || 'Browser Downloads folder';

  const handleSaveExport = () => {
    if (!blob) return;
    triggerBrowserDownload(blob, displayName);
    setShareFeedback(`Saved "${displayName}" to your downloads.`);
  };

  const handleShare = async () => {
    if (!blob) return;
    const res = await shareFileNatively(blob, displayName, activeFile.mimeType);
    if (res === 'shared') {
      setShareFeedback('Shared using OS share sheet.');
    } else if (res === 'unsupported') {
      setShareFeedback('Native OS file sharing is not supported in this browser. Use Save / Export instead.');
    }
  };

  const handleRemoveFromHistory = () => {
    onRemoveEntry(entry.id);
    onClose();
  };

  const renderPreview = () => {
    if (loadingBlob) {
      return (
        <div className="rounded-xl border border-slate-200 dark:border-[#212936] bg-slate-50 dark:bg-[#0B0E13] p-8 text-center text-xs text-slate-500 dark:text-slate-400">
          Loading file preview...
        </div>
      );
    }

    if (!blob || !objectUrl) {
      return (
        <div className="rounded-xl border border-slate-200 dark:border-[#212936] bg-slate-50 dark:bg-[#0B0E13] p-6 text-center">
          <FolderOpen className="w-8 h-8 text-slate-400 mx-auto mb-2" aria-hidden="true" />
          <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
            Saved directly to {saveLocation}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            {activeFile.hasStoredBlob
              ? 'This file preview is no longer in local browser cache. Check your configured save folder to open it.'
              : 'Large files over 25 MB are streamed directly to your save folder without storing a duplicate copy in browser cache.'}
          </p>
        </div>
      );
    }

    if (activeFile.category === 'image') {
      return (
        <div className="rounded-xl border border-slate-200 dark:border-[#212936] bg-slate-50 dark:bg-[#0B0E13] p-3 flex items-center justify-center max-h-80 overflow-hidden">
          <img
            src={objectUrl}
            alt={displayName}
            className="max-h-72 w-auto rounded-lg object-contain"
          />
        </div>
      );
    }

    if (activeFile.category === 'video') {
      return (
        <div className="rounded-xl border border-slate-200 dark:border-[#212936] bg-black overflow-hidden">
          <video src={objectUrl} controls className="w-full max-h-80" />
        </div>
      );
    }

    if (activeFile.category === 'audio') {
      return (
        <div className="rounded-xl border border-slate-200 dark:border-[#212936] bg-slate-50 dark:bg-[#0B0E13] p-5">
          <audio src={objectUrl} controls className="w-full" />
        </div>
      );
    }

    if (activeFile.category === 'pdf') {
      return (
        <div className="rounded-xl border border-slate-200 dark:border-[#212936] bg-slate-50 dark:bg-[#0B0E13] overflow-hidden">
          <iframe
            title={`Preview ${displayName}`}
            src={objectUrl}
            className="w-full h-80 border-0"
          />
        </div>
      );
    }

    if (textPreview !== null) {
      return (
        <div className="rounded-xl border border-slate-200 dark:border-[#212936] bg-slate-50 dark:bg-[#0B0E13] p-4 max-h-72 overflow-auto">
          <pre className="text-xs font-mono text-slate-800 dark:text-slate-200 whitespace-pre-wrap break-words">
            {textPreview}
          </pre>
        </div>
      );
    }

    return (
      <div className="rounded-xl border border-slate-200 dark:border-[#212936] bg-slate-50 dark:bg-[#0B0E13] p-6 text-center">
        <FileText className="w-8 h-8 text-slate-400 mx-auto mb-2" aria-hidden="true" />
        <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
          Ready to open or export ({activeFile.extension ? `.${activeFile.extension}` : 'Binary file'})
        </p>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Use Open, Save / Export, or Share below to view with an installed app.
        </p>
      </div>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/55 dark:bg-black/70 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="received-file-modal-title"
    >
      <div className="w-full sm:max-w-2xl max-h-[92vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl bg-white dark:bg-[#131820] border border-slate-200 dark:border-[#212936] shadow-2xl p-5 sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-[#0D6E6E]/10 dark:bg-[#14B8A6]/15 text-[#0D6E6E] dark:text-[#2DD4BF] flex items-center justify-center shrink-0">
              <FileCategoryIcon category={activeFile.category} className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="received-file-modal-title"
                className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 truncate"
              >
                {displayName}
              </h2>
              <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
                <span className="inline-flex items-center gap-1">
                  <PlatformIcon platform={entry.peerPlatform} className="w-3.5 h-3.5" />
                  <span>From {entry.peerName}</span>
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">{formatBytes(activeFile.size)}</span>
                <span aria-hidden="true">·</span>
                <span>{activeFile.extension ? `.${activeFile.extension.toUpperCase()}` : 'File'}</span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close received file details"
            className="min-h-[38px] min-w-[38px] rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-[#1A212C] flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {entry.files.length > 1 ? (
          <div className="mt-4 flex flex-wrap gap-1.5 pb-2 border-b border-slate-100 dark:border-[#1E2633]">
            {entry.files.map((f, idx) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setActiveFileIndex(idx)}
                className={`min-h-[32px] px-2.5 rounded-lg text-xs font-medium transition-colors truncate max-w-[180px] ${
                  idx === activeFileIndex
                    ? 'bg-[#0D6E6E] text-white dark:bg-[#14B8A6] dark:text-[#0B0E13]'
                    : 'bg-slate-100 dark:bg-[#1A212C] text-slate-700 dark:text-slate-300'
                }`}
              >
                {f.savedName || f.name}
              </button>
            ))}
          </div>
        ) : null}

        {/* Safe Preview Area */}
        <div className="mt-4">{renderPreview()}</div>

        {/* Metadata Table */}
        <dl className="mt-4 rounded-xl border border-slate-200 dark:border-[#212936] divide-y divide-slate-100 dark:divide-[#1E2633] text-xs">
          <div className="px-4 py-2.5 flex items-center justify-between gap-4">
            <dt className="text-slate-500 dark:text-slate-400">Status</dt>
            <dd className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-400 capitalize">
              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{entry.status}</span>
            </dd>
          </div>
          <div className="px-4 py-2.5 flex items-center justify-between gap-4">
            <dt className="text-slate-500 dark:text-slate-400">Sender device</dt>
            <dd className="font-medium text-slate-900 dark:text-slate-100">
              {entry.peerName} ({entry.peerPlatform})
            </dd>
          </div>
          <div className="px-4 py-2.5 flex items-center justify-between gap-4">
            <dt className="text-slate-500 dark:text-slate-400">Received</dt>
            <dd className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
              {formatTimestamp(entry.timestamp)}
            </dd>
          </div>
          <div className="px-4 py-2.5 flex items-center justify-between gap-4">
            <dt className="text-slate-500 dark:text-slate-400">Save location</dt>
            <dd className="font-medium text-slate-900 dark:text-slate-100 truncate max-w-[65%]">{saveLocation}</dd>
          </div>
        </dl>

        {shareFeedback ? (
          <p className="mt-3 text-xs text-[#0D6E6E] dark:text-[#2DD4BF] font-medium">{shareFeedback}</p>
        ) : null}

        {/* Action Bar */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-2.5">
          <button
            type="button"
            onClick={handleRemoveFromHistory}
            className="min-h-[42px] px-3.5 rounded-xl border border-slate-200 dark:border-[#2A3444] text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-red-600 dark:hover:text-red-400 hover:bg-slate-50 dark:hover:bg-[#1A212C] inline-flex items-center gap-1.5 transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Remove from history</span>
          </button>

          <div className="flex flex-wrap items-center gap-2">
            {blob ? (
              <>
                {objectUrl ? (
                  <a
                    href={objectUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[42px] px-4 rounded-xl border border-slate-200 dark:border-[#2A3444] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1A212C] inline-flex items-center gap-1.5 transition-colors"
                  >
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Open</span>
                  </a>
                ) : null}

                {isWebShareFilesSupported() ? (
                  <button
                    type="button"
                    onClick={() => void handleShare()}
                    className="min-h-[42px] px-4 rounded-xl border border-slate-200 dark:border-[#2A3444] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1A212C] inline-flex items-center gap-1.5 transition-colors"
                  >
                    <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Share</span>
                  </button>
                ) : null}

                <button
                  type="button"
                  onClick={handleSaveExport}
                  className="min-h-[42px] px-4 rounded-xl bg-[#0D6E6E] hover:bg-[#0A5858] dark:bg-[#14B8A6] dark:hover:bg-[#2DD4BF] text-white dark:text-[#0B0E13] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Save / Export</span>
                </button>
              </>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
