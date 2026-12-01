import { useEffect, useState } from 'react';
import {
  Check,
  Download,
  Laptop,
  MonitorDown,
  MoreVertical,
  PlusSquare,
  Share,
  Smartphone,
  X,
} from 'lucide-react';
import type { InstallPlatform } from '../hooks/usePWAInstall';
import { BrandMark } from './BrandMark';

interface InstallPromptCardProps {
  isInstalled: boolean;
  canPromptNatively: boolean;
  installPlatform: InstallPlatform;
  isIOSSafari: boolean;
  isMacSafari: boolean;
  isSuggestionVisible: boolean;
  isGuideOpen: boolean;
  isInstalling: boolean;
  onInstallNow: () => Promise<boolean>;
  onMaybeLater: () => void;
  onOpenGuide: () => void;
  onCloseGuide: () => void;
}

type GuideTab = 'android' | 'ios' | 'windows' | 'macos';

function toInitialTab(platform: InstallPlatform): GuideTab {
  if (platform === 'android' || platform === 'ios' || platform === 'windows' || platform === 'macos') {
    return platform;
  }
  return 'windows';
}

export function InstallPromptCard({
  isInstalled,
  canPromptNatively,
  installPlatform,
  isIOSSafari,
  isMacSafari,
  isSuggestionVisible,
  isGuideOpen,
  isInstalling,
  onInstallNow,
  onMaybeLater,
  onOpenGuide,
  onCloseGuide,
}: InstallPromptCardProps) {
  const [guideTab, setGuideTab] = useState<GuideTab>(() => toInitialTab(installPlatform));

  useEffect(() => {
    setGuideTab(toInitialTab(installPlatform));
  }, [installPlatform, isGuideOpen]);

  if (isInstalled) {
    return null;
  }

  const tabs: Array<{ id: GuideTab; label: string }> = [
    { id: 'ios', label: 'iPhone & iPad' },
    { id: 'android', label: 'Android' },
    { id: 'windows', label: 'Windows' },
    { id: 'macos', label: 'macOS' },
  ];

  return (
    <>
      {isSuggestionVisible && !isGuideOpen ? (
        <aside
          role="region"
          aria-label="Install QuickShare"
          className="fixed z-40 bottom-[76px] left-3 right-3 sm:left-auto sm:right-6 sm:bottom-6 sm:w-[380px] rounded-2xl border border-slate-200 dark:border-[#212936] bg-white/95 dark:bg-[#131820]/95 backdrop-blur-md shadow-lg shadow-slate-900/10 dark:shadow-black/45 p-4 sm:p-5 transition-all duration-200"
        >
          <div className="flex items-start gap-3.5">
            <div className="relative shrink-0 mt-0.5">
              <BrandMark size={40} />
              <span
                aria-hidden="true"
                className="absolute -bottom-1 -right-1 w-5 h-5 rounded-md bg-white dark:bg-[#131820] border border-slate-200 dark:border-[#2A3444] flex items-center justify-center text-[#0D6E6E] dark:text-[#2DD4BF]"
              >
                <Download className="w-3 h-3" />
              </span>
            </div>

            <div className="flex-1 min-w-0">
              <div className="flex items-start justify-between gap-2">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 leading-snug">
                  Install QuickShare
                </h2>
                <button
                  type="button"
                  onClick={onMaybeLater}
                  aria-label="Dismiss installation prompt"
                  className="-mt-1 -mr-1 min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1A212C] transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                Get faster access to nearby file sharing. Install QuickShare on your device for a
                convenient app-like experience.
              </p>

              <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">
                App window · Quick launch · Offline shell
              </p>
            </div>
          </div>

          <div className="mt-4 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onMaybeLater}
              className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-[#2A3444] text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#1A212C] transition-colors whitespace-nowrap"
            >
              Maybe Later
            </button>
            <button
              type="button"
              disabled={isInstalling}
              onClick={() => void onInstallNow()}
              className="min-h-[44px] px-4 rounded-xl bg-[#0D6E6E] hover:bg-[#0A5858] dark:bg-[#14B8A6] dark:hover:bg-[#2DD4BF] text-white dark:text-[#0B0E13] text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap disabled:opacity-60"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{isInstalling ? 'Installing...' : 'Install Now'}</span>
            </button>
          </div>

          {!canPromptNatively ? (
            <div className="mt-2.5 pt-2.5 border-t border-slate-100 dark:border-[#1E2633] flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
              <span>
                {installPlatform === 'ios'
                  ? 'Uses Safari Share → Add to Home Screen'
                  : installPlatform === 'macos' && isMacSafari
                  ? 'Uses Safari Add to Dock'
                  : 'Browser-guided installation'}
              </span>
              <button
                type="button"
                onClick={onOpenGuide}
                className="font-medium text-[#0D6E6E] dark:text-[#2DD4BF] hover:underline whitespace-nowrap"
              >
                How it works
              </button>
            </div>
          ) : null}
        </aside>
      ) : null}

      {isGuideOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/45 dark:bg-black/65 backdrop-blur-xs sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="install-guide-title"
        >
          <div className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-[#212936] bg-white dark:bg-[#131820] shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
            <div className="sm:hidden w-10 h-1 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mt-3" />

            <div className="px-5 pt-4 sm:pt-5 pb-4 border-b border-slate-200 dark:border-[#212936] flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <BrandMark size={36} className="shrink-0" />
                <div>
                  <h2
                    id="install-guide-title"
                    className="text-base font-semibold text-slate-900 dark:text-slate-100"
                  >
                    Install QuickShare
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Open QuickShare in its own app window from your home screen or desktop
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onCloseGuide}
                aria-label="Close install instructions"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-[#1A212C] transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="px-5 pt-4">
              <div
                role="tablist"
                aria-label="Device platform instructions"
                className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#1A212C]"
              >
                {tabs.map((tab) => {
                  const selected = guideTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      onClick={() => setGuideTab(tab.id)}
                      className={`min-h-[36px] px-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap truncate ${
                        selected
                          ? 'bg-white dark:bg-[#131820] text-slate-900 dark:text-slate-100 shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              {canPromptNatively && guideTab !== 'ios' ? (
                <div className="rounded-xl border border-[#0D6E6E]/25 dark:border-[#14B8A6]/30 bg-[#0D6E6E]/5 dark:bg-[#14B8A6]/10 p-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      One-click browser install is ready
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                      Your browser supports direct app installation.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={isInstalling}
                    onClick={() => void onInstallNow()}
                    className="min-h-[44px] px-4 rounded-xl bg-[#0D6E6E] hover:bg-[#0A5858] dark:bg-[#14B8A6] dark:hover:bg-[#2DD4BF] text-white dark:text-[#0B0E13] text-xs font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{isInstalling ? 'Installing...' : 'Install Now'}</span>
                  </button>
                </div>
              ) : null}

              {guideTab === 'ios' ? (
                <div className="space-y-3">
                  {installPlatform === 'ios' && !isIOSSafari ? (
                    <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/80 dark:bg-amber-950/30 p-3.5 text-xs text-amber-900 dark:text-amber-200 leading-relaxed">
                      On iPhone and iPad, installing to your Home Screen works best in <strong>Safari</strong>.
                      If the Add to Home Screen option is missing here, open{' '}
                      <span className="font-mono">quickshare-iota-wheat.vercel.app</span> in Safari first.
                    </div>
                  ) : null}

                  <ol className="space-y-3">
                    <li className="flex items-start gap-3">
                      <span className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-[#1A212C] flex items-center justify-center text-[#0D6E6E] dark:text-[#2DD4BF] shrink-0">
                        <Share className="w-4 h-4" aria-hidden="true" />
                      </span>
                      <div className="pt-0.5">
                        <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                          1. Tap the Share button in Safari
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          Located at the bottom toolbar on iPhone or the top-right bar on iPad.
                        </p>
                      </div>
                    </li>

                    <li className="flex items-start gap-3">
                      <span className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-[#1A212C] flex items-center justify-center text-[#0D6E6E] dark:text-[#2DD4BF] shrink-0">
                        <PlusSquare className="w-4 h-4" aria-hidden="true" />
                      </span>
                      <div className="pt-0.5">
                        <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                          2. Scroll down and tap Add to Home Screen
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          Look for the square plus icon in the Share sheet list.
                        </p>
                      </div>
                    </li>

                    <li className="flex items-start gap-3">
                      <span className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-[#1A212C] flex items-center justify-center text-[#0D6E6E] dark:text-[#2DD4BF] shrink-0">
                        <Check className="w-4 h-4" aria-hidden="true" />
                      </span>
                      <div className="pt-0.5">
                        <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                          3. Tap Add to finish
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          QuickShare will appear on your Home Screen and open in its own standalone window.
                        </p>
                      </div>
                    </li>
                  </ol>
                </div>
              ) : null}

              {guideTab === 'android' ? (
                <ol className="space-y-3">
                  <li className="flex items-start gap-3">
                    <span className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-[#1A212C] flex items-center justify-center text-[#0D6E6E] dark:text-[#2DD4BF] shrink-0">
                      <MoreVertical className="w-4 h-4" aria-hidden="true" />
                    </span>
                    <div className="pt-0.5">
                      <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                        1. Open the browser menu (⋮)
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        In Chrome, Edge, Brave, or Samsung Internet, tap the three-dot menu in the top-right corner.
                      </p>
                    </div>
                  </li>

                  <li className="flex items-start gap-3">
                    <span className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-[#1A212C] flex items-center justify-center text-[#0D6E6E] dark:text-[#2DD4BF] shrink-0">
                      <Smartphone className="w-4 h-4" aria-hidden="true" />
                    </span>
                    <div className="pt-0.5">
                      <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                        2. Tap Install app or Add to Home screen
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        Supported Android browsers install QuickShare directly into your app drawer and home screen.
                      </p>
                    </div>
                  </li>

                  <li className="flex items-start gap-3">
                    <span className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-[#1A212C] flex items-center justify-center text-[#0D6E6E] dark:text-[#2DD4BF] shrink-0">
                      <Check className="w-4 h-4" aria-hidden="true" />
                    </span>
                    <div className="pt-0.5">
                      <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                        3. Confirm Install
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        Launch QuickShare from your home screen or app launcher without the browser bar.
                      </p>
                    </div>
                  </li>
                </ol>
              ) : null}

              {guideTab === 'windows' ? (
                <ol className="space-y-3">
                  <li className="flex items-start gap-3">
                    <span className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-[#1A212C] flex items-center justify-center text-[#0D6E6E] dark:text-[#2DD4BF] shrink-0">
                      <MonitorDown className="w-4 h-4" aria-hidden="true" />
                    </span>
                    <div className="pt-0.5">
                      <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                        1. Click the Install icon in the address bar
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        In Microsoft Edge or Google Chrome, look for the install icon on the right side of the URL bar.
                      </p>
                    </div>
                  </li>

                  <li className="flex items-start gap-3">
                    <span className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-[#1A212C] flex items-center justify-center text-[#0D6E6E] dark:text-[#2DD4BF] shrink-0">
                      <Laptop className="w-4 h-4" aria-hidden="true" />
                    </span>
                    <div className="pt-0.5">
                      <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                        2. Or use Menu → Apps → Install QuickShare
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        In Chrome choose Cast, save, and share → Install page as app; in Edge choose Apps → Install this site as an app.
                      </p>
                    </div>
                  </li>

                  <li className="flex items-start gap-3">
                    <span className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-[#1A212C] flex items-center justify-center text-[#0D6E6E] dark:text-[#2DD4BF] shrink-0">
                      <Check className="w-4 h-4" aria-hidden="true" />
                    </span>
                    <div className="pt-0.5">
                      <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                        3. Pin to Taskbar or Start Menu
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        QuickShare launches in a clean desktop window ready for instant nearby sharing.
                      </p>
                    </div>
                  </li>
                </ol>
              ) : null}

              {guideTab === 'macos' ? (
                <ol className="space-y-3">
                  <li className="flex items-start gap-3">
                    <span className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-[#1A212C] flex items-center justify-center text-[#0D6E6E] dark:text-[#2DD4BF] shrink-0">
                      <Share className="w-4 h-4" aria-hidden="true" />
                    </span>
                    <div className="pt-0.5">
                      <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                        Safari (macOS Sonoma or newer): File → Add to Dock
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        Click the Share icon in Safari&apos;s toolbar (or File in the menu bar) and choose{' '}
                        <strong>Add to Dock</strong>.
                      </p>
                    </div>
                  </li>

                  <li className="flex items-start gap-3">
                    <span className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-[#1A212C] flex items-center justify-center text-[#0D6E6E] dark:text-[#2DD4BF] shrink-0">
                      <MonitorDown className="w-4 h-4" aria-hidden="true" />
                    </span>
                    <div className="pt-0.5">
                      <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                        Chrome / Edge / Brave on macOS
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        Click the Install icon in the address bar or choose Install QuickShare from the browser menu.
                      </p>
                    </div>
                  </li>

                  <li className="flex items-start gap-3">
                    <span className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-[#1A212C] flex items-center justify-center text-[#0D6E6E] dark:text-[#2DD4BF] shrink-0">
                      <Check className="w-4 h-4" aria-hidden="true" />
                    </span>
                    <div className="pt-0.5">
                      <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                        Launch from your Mac Dock or Spotlight
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        QuickShare opens as its own standalone web app window.
                      </p>
                    </div>
                  </li>
                </ol>
              ) : null}

              <p className="pt-2 border-t border-slate-100 dark:border-[#1E2633] text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                Installing adds QuickShare as a standalone web app with an offline interface shell. Hardware
                permissions such as notifications, Bluetooth LE, and background execution remain governed by your
                device&apos;s browser and operating system.
              </p>
            </div>

            <div className="px-5 py-4 border-t border-slate-200 dark:border-[#212936] flex justify-end gap-2.5 bg-slate-50/70 dark:bg-[#0B0E13]/60">
              <button
                type="button"
                onClick={onCloseGuide}
                className="min-h-[44px] px-5 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 text-xs font-semibold transition-colors"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
