import { useState } from 'react';
import { Bell, Bluetooth, CheckCircle2, Download, FolderOpen, Inbox, Lock, Monitor, Moon, Shield, Smartphone, Sun, Trash2 } from 'lucide-react';
import type {
  BluetoothStatus,
  PlatformType,
  QuickShareSettings,
  ReceivingMode,
  ThemePreference,
  TrustedDeviceRecord,
} from '../types/quickshare';
import { isDirectoryPickerSupported } from '../utils/fileHelpers';
import { PlatformIcon } from './DeviceIcon';

import type { NativeRuntimeType } from '../utils/nativeRuntime';

interface SettingsViewProps {
  settings: QuickShareSettings;
  platform: PlatformType;
  signalingMode: 'connecting' | 'websocket' | 'serverless' | 'unavailable';
  relaySupported: boolean;
  bluetoothStatus: BluetoothStatus;
  bluetoothDetail: string;
  trustedDevices: TrustedDeviceRecord[];
  saveDirectoryName: string;
  hasCustomSaveDirectory: boolean;
  notificationPermission: NotificationPermission | 'unsupported';
  onUpdateSettings: (patch: Partial<QuickShareSettings>) => void;
  onForgetTrustedDevice: (id: string) => void;
  onChooseSaveDirectory: () => Promise<string | null>;
  onResetSaveDirectory: () => void;
  onRequestNotifications: () => Promise<NotificationPermission | 'unsupported'>;
  pwaInstalled: boolean;
  isNativeApp: boolean;
  nativeVerified: boolean;
  nativeRuntime: NativeRuntimeType;
  nativeAppId?: string;
  nativeVersion?: string;
  isPwaStandalone: boolean;
  pwaCanPromptNatively: boolean;
  isIOSSafari?: boolean;
  androidApkUrl?: string;
  onInstallApp: () => Promise<boolean>;
  onOpenInstallGuide: () => void;
}

export function SettingsView({
  settings,
  platform,
  signalingMode,
  relaySupported,
  bluetoothStatus,
  bluetoothDetail,
  trustedDevices,
  saveDirectoryName,
  hasCustomSaveDirectory,
  notificationPermission,
  onUpdateSettings,
  onForgetTrustedDevice,
  onChooseSaveDirectory,
  onResetSaveDirectory,
  onRequestNotifications,
  isNativeApp,
  nativeVerified,
  nativeRuntime,
  nativeAppId,
  nativeVersion,
  isPwaStandalone,
  pwaCanPromptNatively,
  isIOSSafari = false,
  androidApkUrl,
  onInstallApp,
  onOpenInstallGuide,
}: SettingsViewProps) {
  const [nameDraft, setNameDraft] = useState(settings.deviceName);
  const [savedNotice, setSavedNotice] = useState(false);

  const handleSaveName = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = nameDraft.trim() || 'QuickShare Device';
    setNameDraft(trimmed);
    onUpdateSettings({ deviceName: trimmed });
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2000);
  };

  const themes: Array<{ value: ThemePreference; label: string; icon: typeof Sun }> = [
    { value: 'light', label: 'Light', icon: Sun },
    { value: 'dark', label: 'Dark', icon: Moon },
    { value: 'system', label: 'System default', icon: Monitor },
  ];

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
          Settings
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Configure device identity, theme, save destination, Bluetooth & connectivity, and trusted devices.
        </p>
      </div>

      <section className="rounded-2xl border border-slate-200 dark:border-[#212936] bg-white dark:bg-[#131820] p-5 sm:p-6">
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Device Name</h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          Shown to nearby Android, iPhone, Windows, and Mac devices during discovery ({platform}).
        </p>

        <form onSubmit={handleSaveName} className="mt-4 flex flex-col sm:flex-row gap-2.5">
          <input
            type="text"
            maxLength={48}
            value={nameDraft}
            onChange={(e) => setNameDraft(e.target.value)}
            aria-label="Device name"
            className="flex-1 min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-[#2A3444] bg-slate-50 dark:bg-[#0B0E13] text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0D6E6E] dark:focus:ring-[#14B8A6]"
          />
          <button
            type="submit"
            className="min-h-[44px] px-5 rounded-xl bg-[#0D6E6E] hover:bg-[#0A5858] dark:bg-[#14B8A6] dark:hover:bg-[#2DD4BF] text-white dark:text-[#0B0E13] text-sm font-semibold transition-colors whitespace-nowrap"
          >
            {savedNotice ? 'Saved' : 'Save name'}
          </button>
        </form>
      </section>

      <section className="rounded-2xl border border-slate-200 dark:border-[#212936] bg-white dark:bg-[#131820] p-5 sm:p-6">
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Appearance</h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          Choose Light mode, Dark mode, or follow your operating system theme automatically.
        </p>

        <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          {themes.map((opt) => {
            const Icon = opt.icon;
            const active = settings.theme === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => onUpdateSettings({ theme: opt.value })}
                className={`min-h-[48px] px-4 rounded-xl border text-sm font-medium flex items-center justify-center gap-2 transition-colors ${
                  active
                    ? 'border-[#0D6E6E] bg-[#0D6E6E]/10 text-[#0D6E6E] dark:border-[#14B8A6] dark:bg-[#14B8A6]/15 dark:text-[#2DD4BF]'
                    : 'border-slate-200 dark:border-[#2A3444] text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#1A212C]'
                }`}
              >
                <Icon className="w-4 h-4" aria-hidden="true" />
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 dark:border-[#212936] bg-white dark:bg-[#131820] p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Default Save Location
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Current destination: <span className="font-medium text-slate-700 dark:text-slate-200">{saveDirectoryName}</span>
            </p>
          </div>

          {isDirectoryPickerSupported() ? (
            <div className="flex items-center gap-2">
              {hasCustomSaveDirectory ? (
                <button
                  type="button"
                  onClick={onResetSaveDirectory}
                  className="min-h-[38px] px-3 rounded-lg border border-slate-200 dark:border-[#2A3444] text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#1A212C]"
                >
                  Use default
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => void onChooseSaveDirectory()}
                className="min-h-[38px] px-3.5 rounded-lg border border-slate-200 dark:border-[#2A3444] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1A212C] inline-flex items-center gap-1.5"
              >
                <FolderOpen className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Choose folder</span>
              </button>
            </div>
          ) : null}
        </div>

        <p className="mt-3 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
          {isDirectoryPickerSupported()
            ? 'Selecting a local folder streams incoming files directly to disk with automatic duplicate-name protection.'
            : 'This platform saves incoming files directly to your device Downloads or Files app with safe duplicate-name protection.'}
        </p>
      </section>

      <section className="rounded-2xl border border-slate-200 dark:border-[#212936] bg-white dark:bg-[#131820] p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="max-w-lg">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Application Runtime &amp; Installation
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
              {isNativeApp
                ? nativeVerified
                  ? `Running as an installed native OS application (${nativeRuntime}) · Package ID: ${nativeAppId || 'quickshare'} · v${nativeVersion || '2.1.0'}.`
                  : `Running inside native application container (${nativeRuntime}).`
                : isPwaStandalone
                ? 'Running as an installed QuickShare Web App (PWA) in standalone mode.'
                : 'Running in a web browser. Install QuickShare as a web app or download native Android/Windows builds from Downloads.'}
            </p>
          </div>

          {isNativeApp ? (
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#0D6E6E] dark:text-[#2DD4BF]">
              <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{nativeVerified ? 'Verified Native OS App' : 'Native OS App'}</span>
            </div>
          ) : isPwaStandalone ? (
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300">
                <CheckCircle2 className="w-4 h-4 text-[#0D6E6E] dark:text-[#2DD4BF] shrink-0" aria-hidden="true" />
                <span>Installed Web App (PWA)</span>
              </span>
              <button
                type="button"
                onClick={onOpenInstallGuide}
                className="min-h-[38px] px-3.5 rounded-xl border border-slate-200 dark:border-[#2A3444] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1A212C] transition-colors whitespace-nowrap"
              >
                Native OS Packages
              </button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              {androidApkUrl ? (
                <a
                  href={androidApkUrl}
                  download="QuickShare-debug.apk"
                  target={androidApkUrl.startsWith('http') ? '_blank' : undefined}
                  rel={androidApkUrl.startsWith('http') ? 'noopener noreferrer' : undefined}
                  className="min-h-[40px] px-4 rounded-xl bg-[#0D6E6E] hover:bg-[#0A5858] dark:bg-[#14B8A6] dark:hover:bg-[#2DD4BF] text-white dark:text-[#0B0E13] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Download Android App</span>
                </a>
              ) : null}
              {pwaCanPromptNatively ? (
                <button
                  type="button"
                  onClick={() => void onInstallApp()}
                  className="min-h-[40px] px-4 rounded-xl bg-[#0D6E6E] hover:bg-[#0A5858] dark:bg-[#14B8A6] dark:hover:bg-[#2DD4BF] text-white dark:text-[#0B0E13] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Install QuickShare</span>
                </button>
              ) : isIOSSafari ? (
                <button
                  type="button"
                  onClick={() => void onInstallApp()}
                  className="min-h-[40px] px-4 rounded-xl bg-[#0D6E6E] hover:bg-[#0A5858] dark:bg-[#14B8A6] dark:hover:bg-[#2DD4BF] text-white dark:text-[#0B0E13] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Add to Home Screen</span>
                </button>
              ) : null}
              <button
                type="button"
                onClick={onOpenInstallGuide}
                className="min-h-[40px] px-3.5 rounded-xl border border-slate-200 dark:border-[#2A3444] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1A212C] transition-colors whitespace-nowrap"
              >
                Native Apps &amp; Setup
              </button>
            </div>
          )}
        </div>

        {!isNativeApp && androidApkUrl ? (
          <div className="mt-4 pt-4 border-t border-slate-100 dark:border-[#1E2633] flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl bg-slate-50/80 dark:bg-[#0B0E13]/60 border border-slate-200/80 dark:border-[#212936] p-3.5">
            <div className="space-y-1 text-xs text-slate-600 dark:text-slate-300">
              <p className="font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                <Smartphone className="w-3.5 h-3.5 text-[#0D6E6E] dark:text-[#2DD4BF]" aria-hidden="true" />
                <span>Android APK Installation Guide (QuickShare-debug.apk)</span>
              </p>
              <p>
                1. Tap <span className="font-medium text-slate-900 dark:text-slate-100">Download Android App</span> to
                save <code className="font-mono">QuickShare-debug.apk</code>. 2. Open the APK from Chrome Downloads or
                Files. 3. Allow &ldquo;Install unknown apps&rdquo; if prompted, then tap Install.
              </p>
            </div>
            {isPwaStandalone ? (
              <a
                href={androidApkUrl}
                download="QuickShare-debug.apk"
                target={androidApkUrl.startsWith('http') ? '_blank' : undefined}
                rel={androidApkUrl.startsWith('http') ? 'noopener noreferrer' : undefined}
                className="min-h-[38px] px-3.5 rounded-xl bg-[#0D6E6E] hover:bg-[#0A5858] dark:bg-[#14B8A6] dark:hover:bg-[#2DD4BF] text-white dark:text-[#0B0E13] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Download Android App</span>
              </a>
            ) : null}
          </div>
        ) : null}
      </section>

      <section className="rounded-2xl border border-slate-200 dark:border-[#212936] bg-white dark:bg-[#131820] divide-y divide-slate-100 dark:divide-[#1E2633]">
        <div className="p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
          <div className="max-w-md">
            <div className="flex items-center gap-2">
              <Bluetooth className="w-4 h-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Bluetooth Low Energy Discovery
              </h2>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
              Status: <span className="font-medium capitalize text-slate-700 dark:text-slate-200">{bluetoothStatus}</span>.{' '}
              {bluetoothDetail}
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.bluetoothDiscoveryEnabled}
            aria-label="Toggle Bluetooth discovery"
            onClick={() => onUpdateSettings({ bluetoothDiscoveryEnabled: !settings.bluetoothDiscoveryEnabled })}
            className={`relative w-11 h-6 rounded-full transition-colors shrink-0 ${
              settings.bluetoothDiscoveryEnabled ? 'bg-[#0D6E6E] dark:bg-[#14B8A6]' : 'bg-slate-300 dark:bg-slate-700'
            }`}
          >
            <span
              className={`block w-4 h-4 rounded-full bg-white transition-transform ${
                settings.bluetoothDiscoveryEnabled ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        <div className="p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
          <div className="max-w-md">
            <div className="flex items-center gap-2">
              <Bell className="w-4 h-4 text-slate-600 dark:text-slate-300" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Operating System Notifications
              </h2>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
              Receive alerts for incoming connection requests, transfers, and completions. Permission:{' '}
              <span className="font-medium capitalize text-slate-700 dark:text-slate-200">{notificationPermission}</span>.
            </p>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {notificationPermission !== 'granted' && notificationPermission !== 'unsupported' ? (
              <button
                type="button"
                onClick={() => void onRequestNotifications()}
                className="min-h-[38px] px-3.5 rounded-lg border border-slate-200 dark:border-[#2A3444] text-xs font-semibold text-[#0D6E6E] dark:text-[#2DD4BF] hover:bg-slate-50 dark:hover:bg-[#1A212C]"
              >
                Enable OS Alerts
              </button>
            ) : null}

            <button
              type="button"
              role="switch"
              aria-checked={settings.notificationsEnabled}
              aria-label="Toggle notifications"
              onClick={() => onUpdateSettings({ notificationsEnabled: !settings.notificationsEnabled })}
              className={`relative w-11 h-6 rounded-full transition-colors ${
                settings.notificationsEnabled ? 'bg-[#0D6E6E] dark:bg-[#14B8A6]' : 'bg-slate-300 dark:bg-slate-700'
              }`}
            >
              <span
                className={`block w-4 h-4 rounded-full bg-white transition-transform ${
                  settings.notificationsEnabled ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>
        </div>

        <div className="p-5 sm:p-6 flex items-center justify-between gap-4">
          <div className="max-w-md">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Nearby Sharing — Make My Device Discoverable
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Allow nearby QuickShare devices to discover this device. Unknown connections always require approval.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.discoverable}
            aria-label="Toggle discoverability"
            onClick={() => onUpdateSettings({ discoverable: !settings.discoverable })}
            className={`relative w-11 h-6 rounded-full transition-colors shrink-0 ${
              settings.discoverable ? 'bg-[#0D6E6E] dark:bg-[#14B8A6]' : 'bg-slate-300 dark:bg-slate-700'
            }`}
          >
            <span
              className={`block w-4 h-4 rounded-full bg-white transition-transform ${
                settings.discoverable ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        <div className="p-5 sm:p-6 flex items-center justify-between gap-4">
          <div className="max-w-md">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Prefer high-speed direct peer-to-peer transfer
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Connection priority: Wi-Fi Direct / Local Network, then encrypted WebRTC DataChannel, with secure local
              relay fallback.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.preferDirectP2P}
            aria-label="Toggle direct peer-to-peer preference"
            onClick={() => onUpdateSettings({ preferDirectP2P: !settings.preferDirectP2P })}
            className={`relative w-11 h-6 rounded-full transition-colors shrink-0 ${
              settings.preferDirectP2P ? 'bg-[#0D6E6E] dark:bg-[#14B8A6]' : 'bg-slate-300 dark:bg-slate-700'
            }`}
          >
            <span
              className={`block w-4 h-4 rounded-full bg-white transition-transform ${
                settings.preferDirectP2P ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        <div className="p-5 sm:p-6 space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div className="max-w-lg">
              <div className="flex items-center gap-2">
                <Inbox className="w-4 h-4 text-[#0D6E6E] dark:text-[#2DD4BF]" aria-hidden="true" />
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Background Receiving & Privacy Rule
                </h3>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                Control who can send files and whether trusted devices can deliver automatically when QuickShare is
                running in the background. Unknown devices never receive silent approval.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.backgroundReceivingEnabled}
              aria-label="Enable background receiving where supported"
              onClick={() =>
                onUpdateSettings({ backgroundReceivingEnabled: !settings.backgroundReceivingEnabled })
              }
              className={`relative w-11 h-6 rounded-full transition-colors shrink-0 ${
                settings.backgroundReceivingEnabled
                  ? 'bg-[#0D6E6E] dark:bg-[#14B8A6]'
                  : 'bg-slate-300 dark:bg-slate-700'
              }`}
            >
              <span
                className={`block w-4 h-4 rounded-full bg-white transition-transform ${
                  settings.backgroundReceivingEnabled ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          <div className="grid grid-cols-1 gap-2 pt-1">
            {(
              [
                {
                  value: 'ask' as ReceivingMode,
                  title: 'Ask before accepting files',
                  desc: 'Show an incoming request prompt and OS notification before saving any file.',
                },
                {
                  value: 'trusted-auto' as ReceivingMode,
                  title: 'Automatically accept files from trusted devices',
                  desc: 'Trusted devices deliver automatically when background receiving is enabled; unknown senders still require approval.',
                },
                {
                  value: 'trusted-only' as ReceivingMode,
                  title: 'Receive only from trusted devices',
                  desc: 'Reject incoming file offers from untrusted devices while prompting for paired devices.',
                },
              ]
            ).map((option) => {
              const selected = settings.receivingMode === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  onClick={() =>
                    onUpdateSettings({
                      receivingMode: option.value,
                      autoAcceptFromPaired: option.value === 'trusted-auto',
                    })
                  }
                  className={`w-full text-left px-4 py-3 rounded-xl border transition-colors ${
                    selected
                      ? 'border-[#0D6E6E] bg-[#0D6E6E]/8 dark:border-[#14B8A6] dark:bg-[#14B8A6]/12'
                      : 'border-slate-200 dark:border-[#2A3444] hover:bg-slate-50 dark:hover:bg-[#1A212C]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {option.title}
                    </span>
                    <span
                      className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                        selected
                          ? 'border-[#0D6E6E] dark:border-[#14B8A6]'
                          : 'border-slate-300 dark:border-slate-600'
                      }`}
                    >
                      {selected ? (
                        <span className="w-2 h-2 rounded-full bg-[#0D6E6E] dark:bg-[#14B8A6]" />
                      ) : null}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    {option.desc}
                  </p>
                </button>
              );
            })}
          </div>

          <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            OS capability note: Windows, macOS, and Android foreground services support local background receiving while
            QuickShare runs minimized. iOS restricts persistent local sockets when fully closed unless woken via APNs
            (which requires internet connectivity). In web browsers, keep the QuickShare tab open or minimized.
          </p>
        </div>
      </section>

      {trustedDevices.length > 0 ? (
        <section className="rounded-2xl border border-slate-200 dark:border-[#212936] bg-white dark:bg-[#131820] overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-[#212936]">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Trusted Devices</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Devices remembered for faster mutual reconnection.
            </p>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-[#1E2633]">
            {trustedDevices.map((td) => (
              <div key={td.id} className="px-5 py-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-[#1A212C] flex items-center justify-center text-slate-600 dark:text-slate-300 shrink-0">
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

      <section className="rounded-2xl border border-slate-200 dark:border-[#212936] bg-white dark:bg-[#131820] p-5 sm:p-6 space-y-4">
        <div className="flex items-start gap-3">
          <Shield className="w-5 h-5 text-[#0D6E6E] dark:text-[#2DD4BF] shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Privacy, Security & Network Architecture
            </h2>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              QuickShare operates without mandatory accounts or cloud storage. Bluetooth LE is used solely for nearby
              QuickShare service discovery and handshake, while file payloads travel directly over Wi-Fi Direct, local
              network sockets, or encrypted WebRTC DataChannels. File contents are never uploaded to Vercel Functions or
              cloud storage.
            </p>
            <p className="mt-2 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Active coordination:{' '}
              <span className="font-medium text-slate-700 dark:text-slate-200">
                {signalingMode === 'websocket'
                  ? 'WebSocket Signaling + Direct WebRTC (with local relay fallback)'
                  : signalingMode === 'serverless'
                  ? 'Vercel Shared-State Serverless Signaling + Direct WebRTC P2P only'
                  : signalingMode === 'unavailable'
                  ? 'Signaling store unconfigured'
                  : 'Connecting...'}
              </span>
              {!relaySupported && signalingMode === 'serverless'
                ? ' — For strict mobile/corporate NATs, configure TURN env vars or VITE_SIGNALING_WS_URL.'
                : ''}
            </p>
          </div>
        </div>

        <div className="pt-4 border-t border-slate-100 dark:border-[#1E2633] flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <Lock className="w-3.5 h-3.5" aria-hidden="true" />
            <span>QuickShare · Universal Cross-Platform Sharing</span>
          </span>
          <span className="font-mono tabular-nums">Release 2.1</span>
        </div>
      </section>
    </div>
  );
}
