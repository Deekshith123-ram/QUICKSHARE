import { useEffect, useState } from 'react';
import {
  Check,
  Download,
  ExternalLink,
  Laptop,
  MonitorDown,
  MoreVertical,
  Package,
  PlusSquare,
  Share,
  Smartphone,
  X,
} from 'lucide-react';
import type { InstallPlatform } from '../hooks/usePWAInstall';
import type { NativeDownloadUrls } from '../utils/nativeRuntime';
import { BrandMark } from './BrandMark';

interface InstallPromptCardProps {
  isInstalled: boolean;
  isNativeApp: boolean;
  isPwaStandalone: boolean;
  canPromptNatively: boolean;
  installPlatform: InstallPlatform;
  isIOSSafari: boolean;
  isMacSafari: boolean;
  nativeDownloadUrls: NativeDownloadUrls;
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

const NATIVE_PACKAGE_META: Record<
  GuideTab,
  {
    packageLabel: string;
    stack: string;
    sourcePath: string;
    buildNote: string;
  }
> = {
  android: {
    packageLabel: 'Android App (.apk / .aab)',
    stack: 'Capacitor Android Project',
    sourcePath: 'android/',
    buildNote: 'Includes native Bluetooth LE scanning/advertising, Foreground Transfer Service, and launcher icon.',
  },
  ios: {
    packageLabel: 'iOS & iPadOS App (.ipa)',
    stack: 'Capacitor Xcode Project',
    sourcePath: 'ios/App/',
    buildNote: 'Includes CoreBluetooth discovery, Files app integration, and native local notifications.',
  },
  windows: {
    packageLabel: 'Windows Desktop Installer (.exe / .msi)',
    stack: 'Tauri v2 Native Desktop',
    sourcePath: 'src-tauri/',
    buildNote: 'Installs with Start Menu & Desktop shortcuts, Downloads integration, and system tray persistence.',
  },
  macos: {
    packageLabel: 'macOS Disk Image (.dmg / .app)',
    stack: 'Tauri v2 Universal macOS App',
    sourcePath: 'src-tauri/',
    buildNote: 'Installs to /Applications with Dock integration, CoreBluetooth scanning, and native notifications.',
  },
};

export function InstallPromptCard({
  isNativeApp,
  isPwaStandalone,
  canPromptNatively,
  installPlatform,
  isIOSSafari,
  isMacSafari,
  nativeDownloadUrls,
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

  // Never render web install prompts inside genuine Capacitor or Tauri native applications
  if (isNativeApp) {
    return null;
  }

  const tabs: Array<{ id: GuideTab; label: string }> = [
    { id: 'ios', label: 'iPhone & iPad' },
    { id: 'android', label: 'Android' },
    { id: 'windows', label: 'Windows' },
    { id: 'macos', label: 'macOS' },
  ];

  const activeNativeMeta = NATIVE_PACKAGE_META[guideTab];
  const activeDownloadUrl = nativeDownloadUrls[guideTab];

  return (
    <>
      {isSuggestionVisible && !isGuideOpen && !isPwaStandalone ? (
        <aside
          role="region"
          aria-label="QuickShare app installation options"
          className="fixed z-40 bottom-[76px] left-3 right-3 sm:left-auto sm:right-6 sm:bottom-6 sm:w-[390px] rounded-2xl border border-slate-200 dark:border-[#212936] bg-white/95 dark:bg-[#131820]/95 backdrop-blur-md shadow-lg shadow-slate-900/10 dark:shadow-black/45 p-4 sm:p-5 transition-all duration-200"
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
                  aria-label="Dismiss installation suggestion"
                  className="-mt-1 -mr-1 min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1A212C] transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                Get faster access to nearby file sharing with a native OS build or a browser web app
                shortcut.
              </p>

              <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">
                Native Capacitor &amp; Tauri targets · Optional browser shortcut
              </p>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onMaybeLater}
              className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-[#2A3444] text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#1A212C] transition-colors whitespace-nowrap"
            >
              Maybe Later
            </button>
            {installPlatform === 'android' && nativeDownloadUrls.android ? (
              <a
                href={nativeDownloadUrls.android}
                download="QuickShare-debug.apk"
                target={nativeDownloadUrls.android.startsWith('http') ? '_blank' : undefined}
                rel={nativeDownloadUrls.android.startsWith('http') ? 'noopener noreferrer' : undefined}
                className="min-h-[44px] px-4 rounded-xl bg-[#0D6E6E] hover:bg-[#0A5858] dark:bg-[#14B8A6] dark:hover:bg-[#2DD4BF] text-white dark:text-[#0B0E13] text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Download Android App</span>
              </a>
            ) : canPromptNatively ? (
              <button
                type="button"
                disabled={isInstalling}
                onClick={() => void onInstallNow()}
                className="min-h-[44px] px-4 rounded-xl bg-[#0D6E6E] hover:bg-[#0A5858] dark:bg-[#14B8A6] dark:hover:bg-[#2DD4BF] text-white dark:text-[#0B0E13] text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap disabled:opacity-60"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{isInstalling ? 'Installing...' : 'Add Browser Shortcut'}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onOpenGuide}
                className="min-h-[44px] px-4 rounded-xl bg-[#0D6E6E] hover:bg-[#0A5858] dark:bg-[#14B8A6] dark:hover:bg-[#2DD4BF] text-white dark:text-[#0B0E13] text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
              >
                <Package className="w-3.5 h-3.5" aria-hidden="true" />
                <span>App Packages &amp; Setup</span>
              </button>
            )}
          </div>

          {installPlatform === 'android' && nativeDownloadUrls.android ? (
            <div className="mt-2.5 pt-2.5 border-t border-slate-100 dark:border-[#1E2633] flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
              <span>Downloads QuickShare-debug.apk</span>
              <button
                type="button"
                onClick={onOpenGuide}
                className="font-medium text-[#0D6E6E] dark:text-[#2DD4BF] hover:underline whitespace-nowrap"
              >
                Install guide
              </button>
            </div>
          ) : canPromptNatively ? (
            <div className="mt-2.5 pt-2.5 border-t border-slate-100 dark:border-[#1E2633] flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
              <span>Looking for an .exe, .dmg, .apk, or .ipa?</span>
              <button
                type="button"
                onClick={onOpenGuide}
                className="font-medium text-[#0D6E6E] dark:text-[#2DD4BF] hover:underline whitespace-nowrap"
              >
                Native packages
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
                    QuickShare Native Apps &amp; Web Shortcut
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Native OS application packages vs optional browser shortcut
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onCloseGuide}
                aria-label="Close installation options"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-[#1A212C] transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="px-5 pt-4">
              <div
                role="tablist"
                aria-label="Device platform options"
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
              {/* Native OS Package section */}
              <div className="rounded-xl border border-slate-200 dark:border-[#2A3444] bg-slate-50/70 dark:bg-[#0B0E13]/60 p-4 space-y-2.5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-[#0D6E6E] dark:text-[#2DD4BF]">
                      Native OS Application
                    </p>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                      {activeNativeMeta.packageLabel}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {activeNativeMeta.stack} · Source target:{' '}
                      <code className="font-mono text-[11px]">{activeNativeMeta.sourcePath}</code>
                    </p>
                  </div>
                  <Package className="w-5 h-5 text-[#0D6E6E] dark:text-[#2DD4BF] shrink-0" aria-hidden="true" />
                </div>

                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  {activeNativeMeta.buildNote}
                </p>

                {activeDownloadUrl ? (
                  <div className="space-y-3">
                    <a
                      href={activeDownloadUrl}
                      download={guideTab === 'android' ? 'QuickShare-debug.apk' : undefined}
                      target={activeDownloadUrl.startsWith('http') ? '_blank' : undefined}
                      rel={activeDownloadUrl.startsWith('http') ? 'noopener noreferrer' : undefined}
                      className="min-h-[42px] px-4 rounded-xl bg-[#0D6E6E] hover:bg-[#0A5858] dark:bg-[#14B8A6] dark:hover:bg-[#2DD4BF] text-white dark:text-[#0B0E13] text-xs font-semibold inline-flex items-center gap-2 transition-colors"
                    >
                      <Download className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>
                        {guideTab === 'android'
                          ? 'Download Android App (QuickShare-debug.apk)'
                          : 'Download Native Installer'}
                      </span>
                      {activeDownloadUrl.startsWith('http') ? (
                        <ExternalLink className="w-3 h-3" aria-hidden="true" />
                      ) : null}
                    </a>

                    {guideTab === 'android' ? (
                      <ol className="rounded-lg border border-slate-200 dark:border-[#212936] bg-white dark:bg-[#131820] p-3 space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
                        <li className="font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                          <Smartphone className="w-3.5 h-3.5 text-[#0D6E6E] dark:text-[#2DD4BF]" aria-hidden="true" />
                          <span>Android installation guide</span>
                        </li>
                        <li>1. Tap Download Android App to save <code className="font-mono">QuickShare-debug.apk</code>.</li>
                        <li>2. Open the downloaded APK from Chrome Downloads or your notification bar.</li>
                        <li>3. Allow &ldquo;Install unknown apps&rdquo; for Chrome or Files if prompted, then tap Install.</li>
                      </ol>
                    ) : null}
                  </div>
                ) : (
                  <p className="text-[11px] text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50 rounded-lg px-3 py-2 leading-relaxed">
                    No pre-built binary URL is published on this web server yet. Compile the native
                    package from <code className="font-mono">{activeNativeMeta.sourcePath}</code> on a
                    matching Android SDK / Xcode / Windows / macOS toolchain.
                  </p>
                )}
              </div>

              {/* Separate Browser Web Shortcut section */}
              {!isPwaStandalone ? (
                <div className="pt-2 border-t border-slate-100 dark:border-[#1E2633] space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        Browser Web Shortcut (PWA)
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        Adds a standalone browser window shortcut — distinct from a native OS installer.
                      </p>
                    </div>
                  </div>

                  {canPromptNatively && guideTab !== 'ios' ? (
                    <button
                      type="button"
                      disabled={isInstalling}
                      onClick={() => void onInstallNow()}
                      className="min-h-[42px] px-4 rounded-xl border border-slate-200 dark:border-[#2A3444] hover:bg-slate-50 dark:hover:bg-[#1A212C] text-slate-800 dark:text-slate-100 text-xs font-semibold inline-flex items-center gap-2 transition-colors"
                    >
                      <Download className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{isInstalling ? 'Adding shortcut...' : 'Add Browser Shortcut'}</span>
                    </button>
                  ) : null}

                  {guideTab === 'ios' ? (
                    <ol className="space-y-2.5 text-xs">
                      {installPlatform === 'ios' && !isIOSSafari ? (
                        <li className="rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50/80 dark:bg-amber-950/30 p-3 text-amber-900 dark:text-amber-200">
                          For a web shortcut on iPhone or iPad, open{' '}
                          <span className="font-mono">quickshare-iota-wheat.vercel.app</span> in Safari.
                        </li>
                      ) : null}
                      <li className="flex items-start gap-2.5 text-slate-600 dark:text-slate-400">
                        <Share className="w-4 h-4 text-[#0D6E6E] dark:text-[#2DD4BF] shrink-0 mt-0.5" />
                        <span>1. Tap Share in Safari, then choose Add to Home Screen → Add.</span>
                      </li>
                    </ol>
                  ) : guideTab === 'android' ? (
                    <div className="flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-400">
                      <MoreVertical className="w-4 h-4 text-[#0D6E6E] dark:text-[#2DD4BF] shrink-0 mt-0.5" />
                      <span>
                        In Chrome/Edge, open the browser menu (⋮) and choose Add to Home screen / Install app.
                      </span>
                    </div>
                  ) : guideTab === 'windows' ? (
                    <div className="flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-400">
                      <MonitorDown className="w-4 h-4 text-[#0D6E6E] dark:text-[#2DD4BF] shrink-0 mt-0.5" />
                      <span>
                        In Edge or Chrome on Windows, click the install icon in the address bar to create a web
                        app shortcut.
                      </span>
                    </div>
                  ) : (
                    <div className="flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-400">
                      {isMacSafari ? (
                        <PlusSquare className="w-4 h-4 text-[#0D6E6E] dark:text-[#2DD4BF] shrink-0 mt-0.5" />
                      ) : (
                        <Laptop className="w-4 h-4 text-[#0D6E6E] dark:text-[#2DD4BF] shrink-0 mt-0.5" />
                      )}
                      <span>
                        In Safari on macOS choose File → Add to Dock; in Chrome/Edge click the address-bar
                        shortcut icon.
                      </span>
                    </div>
                  )}
                </div>
              ) : (
                <div className="rounded-xl border border-slate-200 dark:border-[#212936] p-3 flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
                  <Check className="w-4 h-4 text-[#0D6E6E] dark:text-[#2DD4BF] shrink-0" />
                  <span>Currently running as a Browser Web Shortcut (PWA).</span>
                </div>
              )}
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
