import { useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Download,
  Search,
  Trash2,
} from 'lucide-react';
import type { TransferHistoryEntry } from '../types/quickshare';
import { formatBytes, formatDuration, formatTimestamp } from '../utils/fileHelpers';
import { FileCategoryIcon } from './DeviceIcon';

interface TransfersViewProps {
  history: TransferHistoryEntry[];
  onOpenFile: (fileId: string, savedName: string) => Promise<boolean>;
  onRemoveEntry: (id: string) => void;
  onClearHistory: () => Promise<void>;
}

type HistoryFilter = 'all' | 'send' | 'receive' | 'completed' | 'failed';

export function TransfersView({
  history,
  onOpenFile,
  onRemoveEntry,
  onClearHistory,
}: TransfersViewProps) {
  const [filter, setFilter] = useState<HistoryFilter>('all');
  const [query, setQuery] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return history.filter((entry) => {
      if (filter === 'send' && entry.direction !== 'send') return false;
      if (filter === 'receive' && entry.direction !== 'receive') return false;
      if (filter === 'completed' && entry.status !== 'completed') return false;
      if (filter === 'failed' && entry.status !== 'failed' && entry.status !== 'cancelled' && entry.status !== 'declined') {
        return false;
      }
      if (!q) return true;
      const matchesPeer = entry.peerName.toLowerCase().includes(q);
      const matchesFile = entry.files.some((f) => (f.savedName || f.name).toLowerCase().includes(q));
      return matchesPeer || matchesFile;
    });
  }, [filter, history, query]);

  const filterOptions: Array<{ id: HistoryFilter; label: string }> = [
    { id: 'all', label: 'All' },
    { id: 'send', label: 'Sent' },
    { id: 'receive', label: 'Received' },
    { id: 'completed', label: 'Completed' },
    { id: 'failed', label: 'Failed' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Transfer History
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Track sent and received files across devices. Clearing history never deletes files saved to your disk.
          </p>
        </div>

        {history.length > 0 ? (
          confirmClear ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="min-h-[38px] px-3 rounded-lg border border-slate-200 dark:border-[#2A3444] text-xs font-medium text-slate-700 dark:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  await onClearHistory();
                  setConfirmClear(false);
                }}
                className="min-h-[38px] px-3 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold"
              >
                Confirm clear
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              className="min-h-[38px] px-3.5 rounded-lg border border-slate-200 dark:border-[#2A3444] text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-red-600 dark:hover:text-red-400 hover:bg-slate-50 dark:hover:bg-[#1A212C] transition-colors whitespace-nowrap"
            >
              Clear history
            </button>
          )
        ) : null}
      </div>

      {/* Filters & Search */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-[#1A212C] self-start">
          {filterOptions.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setFilter(opt.id)}
              className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                filter === opt.id
                  ? 'bg-white dark:bg-[#131820] text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search files or devices"
            className="w-full min-h-[40px] pl-9 pr-3 rounded-xl border border-slate-200 dark:border-[#212936] bg-white dark:bg-[#131820] text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0D6E6E] dark:focus:ring-[#14B8A6]"
          />
        </div>
      </div>

      {/* History List */}
      <section className="rounded-2xl border border-slate-200 dark:border-[#212936] bg-white dark:bg-[#131820] overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
              {history.length === 0 ? 'No transfers recorded yet' : 'No matching transfers found'}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {history.length === 0
                ? 'Sent and received files will appear here with timestamps, sizes, and device details.'
                : 'Try clearing your search query or selecting a different filter.'}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-[#1E2633]">
            {filtered.map((entry) => {
              const firstFile = entry.files[0];
              const displayTitle =
                entry.files.length === 1
                  ? firstFile?.savedName || firstFile?.name || 'File'
                  : `${entry.files.length} files (${firstFile?.savedName || firstFile?.name || 'Bundle'})`;

              const statusColor =
                entry.status === 'completed'
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : entry.status === 'failed' || entry.status === 'declined'
                  ? 'text-red-600 dark:text-red-400'
                  : 'text-slate-500 dark:text-slate-400';

              return (
                <div key={entry.id} className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-3.5 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-[#1A212C] flex items-center justify-center text-slate-600 dark:text-slate-300 shrink-0 mt-0.5">
                      {firstFile ? (
                        <FileCategoryIcon category={firstFile.category} className="w-5 h-5" />
                      ) : entry.direction === 'send' ? (
                        <ArrowUpRight className="w-5 h-5" />
                      ) : (
                        <ArrowDownLeft className="w-5 h-5" />
                      )}
                    </div>

                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        {entry.direction === 'send' ? (
                          <ArrowUpRight className="w-3.5 h-3.5 text-[#0D6E6E] dark:text-[#2DD4BF] shrink-0" aria-hidden="true" />
                        ) : (
                          <ArrowDownLeft className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" aria-hidden="true" />
                        )}
                        <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {displayTitle}
                        </p>
                      </div>

                      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
                        <span>
                          {entry.direction === 'send' ? 'Sent to' : 'Received from'} {entry.peerName} ({entry.peerPlatform})
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className={`font-medium capitalize ${statusColor}`}>{entry.status}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">{formatBytes(entry.totalBytes)}</span>
                        {entry.durationMs > 0 ? (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">{formatDuration(entry.durationMs)}</span>
                          </>
                        ) : null}
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">{formatTimestamp(entry.timestamp)}</span>
                      </div>

                      {entry.errorMessage ? (
                        <p className="mt-1 text-xs text-red-600 dark:text-red-400">{entry.errorMessage}</p>
                      ) : null}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                    {entry.direction === 'receive' &&
                      entry.status === 'completed' &&
                      entry.files.map((f) =>
                        f.hasStoredBlob ? (
                          <button
                            key={f.id}
                            type="button"
                            onClick={() => void onOpenFile(f.id, f.savedName || f.name)}
                            className="min-h-[36px] px-3 rounded-lg border border-slate-200 dark:border-[#2A3444] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1A212C] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                          >
                            <Download className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>{entry.files.length === 1 ? 'Save copy' : f.savedName || f.name}</span>
                          </button>
                        ) : null
                      )}

                    <button
                      type="button"
                      onClick={() => onRemoveEntry(entry.id)}
                      aria-label="Remove history entry"
                      className="min-h-[36px] min-w-[36px] rounded-lg text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-slate-100 dark:hover:bg-[#1A212C] flex items-center justify-center transition-colors"
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
