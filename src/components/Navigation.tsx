import { ArrowLeftRight, Download, History, Home, Inbox, Monitor, Moon, QrCode, Settings, Sun } from 'lucide-react';
import type { ActiveTab, DiscoveryState, PlatformType, ThemePreference } from '../types/quickshare';
import { BrandMark } from './BrandMark';
import { PlatformIcon } from './DeviceIcon';

interface NavigationProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  deviceName: string;
  platform: PlatformType;
  discoveryState: DiscoveryState;
  activeTransfersCount: number;
  pendingOffersCount: number;
  receivedFilesCount: number;
  theme: ThemePreference;
  onChangeTheme: (theme: ThemePreference) => void;
  pwaInstalled?: boolean;
  pwaCanPromptNatively?: boolean;
  isIOSSafari?: boolean;
  onInstallPWA?: () => Promise<boolean>;
  onOpenIOSInstallGuide?: () => void;
}

function getStatusLabel(state: DiscoveryState): string {
  switch (state) {
    case 'searching':
      return 'Searching nearby';
    case 'available':
      return 'Devices nearby';
    case 'connecting':
      return 'Connecting';
    case 'connected':
      return 'Connected';
    case 'none':
      return 'Ready';
    default:
      return 'Offline';
  }
}

export function Navigation({
  activeTab,
  onSelectTab,
  deviceName,
  platform,
  discoveryState,
  activeTransfersCount,
  pendingOffersCount,
  receivedFilesCount,
  theme,
  onChangeTheme,
  pwaInstalled = false,
  pwaCanPromptNatively = false,
  isIOSSafari = false,
  onInstallPWA,
  onOpenIOSInstallGuide,
}: NavigationProps) {
  const navItems: Array<{
    id: ActiveTab;
    label: string;
    mobileLabel: string;
    icon: typeof Home;
    badge?: number;
  }> = [
    { id: 'home', label: 'Share', mobileLabel: 'Share', icon: Home, badge: pendingOffersCount || undefined },
    {
      id: 'received',
      label: 'Received Files',
      mobileLabel: 'Received',
      icon: Inbox,
      badge: receivedFilesCount || undefined,
    },
    { id: 'pair', label: 'Pair & Connect', mobileLabel: 'Pair', icon: QrCode },
    {
      id: 'transfers',
      label: 'Transfers',
      mobileLabel: 'History',
      icon: History,
      badge: activeTransfersCount || undefined,
    },
    { id: 'downloads', label: 'Downloads', mobileLabel: 'Downloads', icon: Download },
    { id: 'settings', label: 'Settings', mobileLabel: 'Settings', icon: Settings },
  ];

  const cycleTheme = () => {
    const order: ThemePreference[] = ['light', 'dark', 'system'];
    const next = order[(order.indexOf(theme) + 1) % order.length];
    onChangeTheme(next);
  };

  return (
    <>
      {/* Desktop / Large Tablet Sidebar Rail */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 border-r border-slate-200 dark:border-[#212936] bg-white dark:bg-[#131820] min-h-screen sticky top-0 h-screen">
        <div className="px-5 pt-6 pb-5 border-b border-slate-200/80 dark:border-[#212936]">
          <div className="flex items-center gap-3">
            <BrandMark size={30} />
            <span className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap">
              QuickShare
            </span>
          </div>
          <div className="mt-4 flex items-center gap-2.5 text-sm text-slate-700 dark:text-slate-300">
            <div className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-[#1A212C] flex items-center justify-center text-slate-600 dark:text-slate-300 shrink-0">
              <PlatformIcon platform={platform} className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="font-medium text-slate-900 dark:text-slate-100 truncate text-sm">{deviceName}</p>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {platform} · {getStatusLabel(discoveryState)}
              </p>
            </div>
          </div>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1" aria-label="Main navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D6E6E] dark:focus-visible:ring-[#14B8A6] ${
                  active
                    ? 'bg-[#0D6E6E]/10 text-[#0D6E6E] dark:bg-[#14B8A6]/15 dark:text-[#2DD4BF]'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-[#1A212C] hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <span className="flex items-center gap-3 whitespace-nowrap">
                  <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{item.label}</span>
                </span>
                {item.badge ? (
                  <span className="font-mono text-xs tabular-nums font-semibold text-[#0D6E6E] dark:text-[#2DD4BF]">
                    {item.badge}
                  </span>
                ) : null}
              </button>
            );
          })}
        </nav>

        {!pwaInstalled && (pwaCanPromptNatively || isIOSSafari) ? (
          <div className="px-3 pb-3">
            <button
              type="button"
              onClick={() => {
                if (pwaCanPromptNatively) {
                  void onInstallPWA?.();
                } else {
                  onOpenIOSInstallGuide?.();
                }
              }}
              className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg bg-[#0D6E6E] hover:bg-[#0A5858] dark:bg-[#14B8A6] dark:hover:bg-[#2DD4BF] text-white dark:text-[#0B0E13] text-xs font-semibold transition-colors"
            >
              <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{pwaCanPromptNatively ? 'Install QuickShare' : 'Install on iPhone / iPad'}</span>
            </button>
          </div>
        ) : null}

        <div className="p-4 border-t border-slate-200/80 dark:border-[#212936]">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Appearance</span>
            <span className="text-xs text-slate-500 dark:text-slate-400 capitalize">{theme}</span>
          </div>
          <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#1A212C]">
            {(
              [
                { value: 'light', icon: Sun, label: 'Light' },
                { value: 'dark', icon: Moon, label: 'Dark' },
                { value: 'system', icon: Monitor, label: 'Auto' },
              ] as const
            ).map((opt) => {
              const Icon = opt.icon;
              const selected = theme === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => onChangeTheme(opt.value)}
                  className={`flex items-center justify-center gap-1.5 py-1.5 rounded-md text-xs font-medium transition-colors ${
                    selected
                      ? 'bg-white dark:bg-[#131820] text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                  aria-label={`${opt.label} theme`}
                >
                  <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </aside>

      {/* Mobile Compact Top Header (52px) */}
      <header className="lg:hidden sticky top-0 z-30 h-[52px] px-4 flex items-center justify-between gap-4 bg-white/95 dark:bg-[#131820]/95 backdrop-blur-md border-b border-slate-200 dark:border-[#212936]">
        <div className="flex items-center gap-2.5 min-w-0">
          <BrandMark size={24} className="shrink-0" />
          <span className="text-base font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0">
            QuickShare
          </span>
        </div>

        <div className="flex items-center gap-2 min-w-0">
          <span className="text-xs text-slate-500 dark:text-slate-400 truncate max-w-[96px] sm:max-w-[130px]">
            {deviceName}
          </span>
          {!pwaInstalled && (pwaCanPromptNatively || isIOSSafari) ? (
            <button
              type="button"
              onClick={() => {
                if (pwaCanPromptNatively) {
                  void onInstallPWA?.();
                } else {
                  onOpenIOSInstallGuide?.();
                }
              }}
              className="min-h-[34px] px-2.5 rounded-lg bg-[#0D6E6E] hover:bg-[#0A5858] dark:bg-[#14B8A6] dark:hover:bg-[#2DD4BF] text-white dark:text-[#0B0E13] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Install</span>
            </button>
          ) : null}
          <button
            type="button"
            onClick={cycleTheme}
            aria-label={`Switch theme (currently ${theme})`}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1A212C] transition-colors"
          >
            {theme === 'dark' ? (
              <Moon className="w-4 h-4" />
            ) : theme === 'light' ? (
              <Sun className="w-4 h-4" />
            ) : (
              <ArrowLeftRight className="w-4 h-4" />
            )}
          </button>
        </div>
      </header>

      {/* Mobile Bottom Tab Bar (64px) */}
      <nav
        aria-label="Mobile navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-30 h-16 bg-white/95 dark:bg-[#131820]/95 backdrop-blur-md border-t border-slate-200 dark:border-[#212936] grid grid-cols-6 items-center px-1"
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              aria-current={active ? 'page' : undefined}
              className={`relative min-h-[44px] flex flex-col items-center justify-center gap-1 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D6E6E] ${
                active
                  ? 'text-[#0D6E6E] dark:text-[#2DD4BF]'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Icon className="w-5 h-5" aria-hidden="true" />
              <span className="text-[10px] sm:text-[11px] font-medium leading-none whitespace-nowrap">{item.mobileLabel}</span>
              {item.badge ? (
                <span className="absolute top-1.5 right-2.5 font-mono text-[10px] font-bold text-[#0D6E6E] dark:text-[#2DD4BF] tabular-nums">
                  {item.badge}
                </span>
              ) : null}
            </button>
          );
        })}
      </nav>
    </>
  );
}
