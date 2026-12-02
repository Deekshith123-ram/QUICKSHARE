import { useCallback, useEffect, useMemo, useState } from 'react';
import { getNativeRuntimeDetails, initNativeBridge, type NativeRuntimeDetails } from '../utils/nativeBridge';
import {
  checkAndroidApkAvailable,
  getNativeDownloadUrls,
  isGenuineNativeApp,
  isPwaStandalone,
  LOCAL_ANDROID_APK_ENDPOINT,
  type NativeDownloadUrls,
} from '../utils/nativeRuntime';

export type InstallPlatform = 'android' | 'ios' | 'windows' | 'macos' | 'other';

interface BeforeInstallPromptEvent extends Event {
  readonly platforms?: string[];
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

interface StoredInstallState {
  dismissedAt?: number;
  dismissCount?: number;
  installedAt?: number;
}

const STORAGE_KEY = 'quickshare.pwaInstall';
const INITIAL_SUGGESTION_DELAY_MS = 12_000;
const FIRST_DISMISS_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const REPEAT_DISMISS_COOLDOWN_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

function loadInstallState(): StoredInstallState {
  if (typeof localStorage === 'undefined') return {};
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as StoredInstallState;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveInstallState(next: StoredInstallState): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
}

function detectInstallEnvironment(): {
  installPlatform: InstallPlatform;
  isIOSSafari: boolean;
  isMacSafari: boolean;
  isAndroidChrome: boolean;
} {
  if (typeof navigator === 'undefined') {
    return {
      installPlatform: 'other',
      isIOSSafari: false,
      isMacSafari: false,
      isAndroidChrome: false,
    };
  }

  const ua = navigator.userAgent || '';
  const navPlatform =
    (navigator as unknown as { userAgentData?: { platform?: string } }).userAgentData?.platform ||
    navigator.platform ||
    '';

  const isIOS =
    /iphone|ipad|ipod/i.test(ua) ||
    (/mac/i.test(navPlatform) && typeof navigator.maxTouchPoints === 'number' && navigator.maxTouchPoints > 1);
  const isAndroid = /android/i.test(ua);
  const isWindows = /win/i.test(navPlatform) || /windows/i.test(ua);
  const isMac = !isIOS && (/mac/i.test(navPlatform) || /macintosh/i.test(ua));

  const isSafariEngine =
    /safari/i.test(ua) && !/chrome|chromium|crios|fxios|edgios|edg|opr|brave/i.test(ua);

  const installPlatform: InstallPlatform = isAndroid
    ? 'android'
    : isIOS
    ? 'ios'
    : isWindows
    ? 'windows'
    : isMac
    ? 'macos'
    : 'other';

  return {
    installPlatform,
    isIOSSafari: isIOS && isSafariEngine,
    isMacSafari: isMac && isSafariEngine,
    isAndroidChrome: isAndroid && /chrome|chromium/i.test(ua) && !/edg|opr/i.test(ua),
  };
}

export function usePWAInstall() {
  const env = useMemo(() => detectInstallEnvironment(), []);
  const nativeDownloadUrls: NativeDownloadUrls = useMemo(() => getNativeDownloadUrls(), []);
  const [nativeDetails, setNativeDetails] = useState<NativeRuntimeDetails>(() =>
    getNativeRuntimeDetails()
  );
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isPwaInstalled, setIsPwaInstalled] = useState<boolean>(() => isPwaStandalone());
  const [isSuggestionVisible, setIsSuggestionVisible] = useState(false);
  const [isGuideOpen, setIsGuideOpen] = useState(false);
  const [isInstalling, setIsInstalling] = useState(false);
  const [localAndroidApkAvailable, setLocalAndroidApkAvailable] = useState(false);

  const isNativeApp = nativeDetails.isNativeApp || isGenuineNativeApp();
  const isInstalled = isNativeApp || isPwaInstalled;

  useEffect(() => {
    let active = true;
    void initNativeBridge().then((details) => {
      if (!active) return;
      setNativeDetails(details);
      if (details.isNativeApp) {
        setIsSuggestionVisible(false);
        setIsGuideOpen(false);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (isNativeApp || nativeDownloadUrls.android) return;
    let active = true;
    void checkAndroidApkAvailable().then((available) => {
      if (active && available) {
        setLocalAndroidApkAvailable(true);
      }
    });
    return () => {
      active = false;
    };
  }, [isNativeApp, nativeDownloadUrls.android]);

  // Track standalone browser display mode & browser install events (web only)
  useEffect(() => {
    if (isNativeApp) {
      setIsSuggestionVisible(false);
      setIsGuideOpen(false);
      return;
    }

    const syncStandalone = () => {
      const standalone = isPwaStandalone();
      if (standalone) {
        setIsPwaInstalled(true);
        setIsSuggestionVisible(false);
        setIsGuideOpen(false);
      }
    };

    syncStandalone();

    const mqlStandalone =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(display-mode: standalone)')
        : null;
    mqlStandalone?.addEventListener?.('change', syncStandalone);

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsPwaInstalled(true);
      setDeferredPrompt(null);
      setIsSuggestionVisible(false);
      setIsGuideOpen(false);
      const prev = loadInstallState();
      saveInstallState({ ...prev, installedAt: Date.now() });
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      mqlStandalone?.removeEventListener?.('change', syncStandalone);
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, [isNativeApp]);

  // Smart, non-intrusive timing on web browsers only (never shown in Capacitor or Tauri native apps)
  useEffect(() => {
    if (isInstalled) {
      setIsSuggestionVisible(false);
      return;
    }

    const stored = loadInstallState();
    const dismissCount = stored.dismissCount || 0;
    const cooldown =
      dismissCount >= 2 ? REPEAT_DISMISS_COOLDOWN_MS : FIRST_DISMISS_COOLDOWN_MS;
    if (stored.dismissedAt && Date.now() - stored.dismissedAt < cooldown) {
      return;
    }

    const hasPlatformInstallPath =
      Boolean(deferredPrompt) ||
      env.installPlatform === 'ios' ||
      env.installPlatform === 'android' ||
      env.installPlatform === 'windows' ||
      env.installPlatform === 'macos';

    if (!hasPlatformInstallPath) return;

    const timer = setTimeout(() => {
      if (!isGenuineNativeApp() && !isPwaStandalone()) {
        setIsSuggestionVisible(true);
      }
    }, INITIAL_SUGGESTION_DELAY_MS);

    return () => clearTimeout(timer);
  }, [deferredPrompt, env.installPlatform, isInstalled]);

  const dismissSuggestion = useCallback(() => {
    setIsSuggestionVisible(false);
    const prev = loadInstallState();
    saveInstallState({
      ...prev,
      dismissedAt: Date.now(),
      dismissCount: (prev.dismissCount || 0) + 1,
    });
  }, []);

  const triggerInstall = useCallback(async () => {
    if (isInstalled) return false;

    if (deferredPrompt) {
      setIsInstalling(true);
      try {
        await deferredPrompt.prompt();
        const { outcome } = await deferredPrompt.userChoice;
        if (outcome === 'accepted') {
          setIsPwaInstalled(true);
          setDeferredPrompt(null);
          setIsSuggestionVisible(false);
          setIsGuideOpen(false);
          const prev = loadInstallState();
          saveInstallState({ ...prev, installedAt: Date.now() });
          return true;
        }
        setDeferredPrompt(null);
        dismissSuggestion();
        return false;
      } catch {
        setIsGuideOpen(true);
        return false;
      } finally {
        setIsInstalling(false);
      }
    }

    setIsSuggestionVisible(false);
    setIsGuideOpen(true);
    return false;
  }, [deferredPrompt, dismissSuggestion, isInstalled]);

  const openInstallGuide = useCallback(() => {
    setIsSuggestionVisible(false);
    setIsGuideOpen(true);
  }, []);

  const closeInstallGuide = useCallback(() => {
    setIsGuideOpen(false);
  }, []);

  const resolvedNativeDownloadUrls: NativeDownloadUrls = useMemo(
    () => ({
      ...nativeDownloadUrls,
      android:
        nativeDownloadUrls.android ||
        (localAndroidApkAvailable && !isNativeApp ? LOCAL_ANDROID_APK_ENDPOINT : undefined),
    }),
    [isNativeApp, localAndroidApkAvailable, nativeDownloadUrls]
  );

  return {
    isInstalled,
    isNativeApp,
    nativeVerified: nativeDetails.verified,
    nativeRuntime: nativeDetails.runtime,
    nativeAppId: nativeDetails.appId,
    nativeVersion: nativeDetails.version,
    isPwaStandalone: isPwaInstalled,
    nativeDownloadUrls: resolvedNativeDownloadUrls,
    androidApkUrl: resolvedNativeDownloadUrls.android,
    canPromptNatively: Boolean(deferredPrompt) && !isNativeApp,
    installPlatform: env.installPlatform,
    isIOSSafari: env.isIOSSafari,
    isMacSafari: env.isMacSafari,
    isAndroidChrome: env.isAndroidChrome,
    isSuggestionVisible,
    isGuideOpen,
    isInstalling,
    triggerInstall,
    dismissSuggestion,
    openInstallGuide,
    closeInstallGuide,
  };
}
