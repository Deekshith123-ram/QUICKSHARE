import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  ExternalLink,
  Laptop,
  RefreshCw,
  ShieldAlert,
  Smartphone,
} from 'lucide-react';
import { formatBytes } from '../utils/fileHelpers';
import {
  detectVisitorDownloadPlatform,
  fetchLatestGitHubRelease,
  formatReleaseDate,
  getConfiguredGitHubRepo,
  type DownloadPlatformId,
  type GitHubReleasesResult,
} from '../utils/githubReleases';

function AndroidLogoIcon({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M16.61 15.15a.84.84 0 1 1 0-1.68.84.84 0 0 1 0 1.68m-9.22 0a.84.84 0 1 1 0-1.68.84.84 0 0 1 0 1.68m9.54-5.21 1.68-2.9a.35.35 0 1 0-.6-.35l-1.7 2.94a10.22 10.22 0 0 0-8.62 0L5.99 6.69a.35.35 0 1 0-.6.35l1.68 2.9C4.18 11.49 2.27 14.37 2 17.74h20c-.27-3.37-2.18-6.25-5.07-7.8Z" />
    </svg>
  );
}

function WindowsLogoIcon({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M3 4.5 11.2 3.35v8.05H3V4.5Zm9.3-1.3L21 2v9.4h-8.7V3.2ZM3 12.5h8.2v8.15L3 19.5V12.5Zm9.3 0H21V22l-8.7-1.22V12.5Z" />
    </svg>
  );
}

interface PlatformCardDefinition {
  id: DownloadPlatformId;
  shortName: string;
  title: string;
  description: string;
  buttonLabel: string;
  supportedPlatform: string;
  packageFormat: string;
  installSteps: string[];
  warningNote?: string;
}

const PRIMARY_PLATFORMS: PlatformCardDefinition[] = [
  {
    id: 'android',
    shortName: 'Android',
    title: 'Install QuickShare for Android',
    description: 'Download and install the QuickShare APK on your Android phone or tablet.',
    buttonLabel: 'Download for Android',
    supportedPlatform: 'Android 7.0+ (API 24+)',
    packageFormat: 'Android Package (.apk)',
    installSteps: [
      'Tap Download for Android.',
      'Open the downloaded APK.',
      "Follow Android's installation prompts.",
      'Open QuickShare.',
    ],
  },
  {
    id: 'windows',
    shortName: 'Windows',
    title: 'Install QuickShare for Windows',
    description: 'Download the Windows installer and install QuickShare as a desktop application.',
    buttonLabel: 'Download for Windows',
    supportedPlatform: 'Windows 10 / Windows 11 (x64)',
    packageFormat: 'Windows Installer (.exe)',
    installSteps: [
      'Click Download for Windows.',
      'Open the downloaded .exe installer.',
      'Follow the installation wizard.',
      'Launch QuickShare from the Start Menu or desktop shortcut.',
    ],
  },
];

const SECONDARY_PLATFORMS: PlatformCardDefinition[] = [
  {
    id: 'macos',
    shortName: 'macOS',
    title: 'QuickShare for macOS',
    description: 'Universal desktop disk image built for both Apple Silicon and Intel Macs.',
    buttonLabel: 'Download for macOS',
    supportedPlatform: 'macOS 12 Monterey+ (arm64 & x86_64)',
    packageFormat: 'Universal Disk Image (.dmg)',
    warningNote:
      'Gatekeeper notice: Unnotarized macOS builds may be blocked on first launch. Distribution without Gatekeeper warnings requires an Apple Developer ID signed and notarized build.',
    installSteps: [
      'Download the QuickShare Universal .dmg from GitHub Releases and double-click to mount it.',
      'Drag QuickShare.app into your Applications folder.',
      'If macOS warns that the app is from an unidentified developer, right-click QuickShare in Applications and choose Open, or allow it in System Settings → Privacy & Security.',
      'Allow Bluetooth and Local Network permissions when prompted on first launch.',
    ],
  },
  {
    id: 'ios',
    shortName: 'iOS & iPadOS',
    title: 'QuickShare for iOS',
    description: 'Signed iOS distribution requires an Apple Developer certificate and provisioning profile.',
    buttonLabel: 'Download for iOS',
    supportedPlatform: 'iPhone & iPad (iOS 15+)',
    packageFormat: 'Signed App Store / TestFlight / IPA',
    warningNote:
      'Unsigned iOS CI builds are compiled only to validate the Xcode project and cannot be installed directly on an iPhone or iPad without Apple code signing.',
    installSteps: [
      'Signed iOS distribution via TestFlight or App Store is coming soon.',
      'Open quickshare-iota-wheat.vercel.app in Safari on iPhone or iPad.',
      'Tap Share in Safari and choose "Add to Home Screen" for instant browser access.',
    ],
  },
];

const ALL_PLATFORMS = [...PRIMARY_PLATFORMS, ...SECONDARY_PLATFORMS];

function renderPlatformIcon(id: DownloadPlatformId, className = 'w-5 h-5') {
  switch (id) {
    case 'android':
      return <AndroidLogoIcon className={className} />;
    case 'windows':
      return <WindowsLogoIcon className={className} />;
    case 'macos':
      return <Laptop className={className} aria-hidden="true" />;
    case 'ios':
      return <Smartphone className={className} aria-hidden="true" />;
  }
}

export function DownloadsView() {
  const detectedPlatform = useMemo(() => detectVisitorDownloadPlatform(), []);
  const repository = useMemo(() => getConfiguredGitHubRepo(), []);
  const [releaseData, setReleaseData] = useState<GitHubReleasesResult | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [downloadedId, setDownloadedId] = useState<DownloadPlatformId | null>(null);
  const [expandedSecondary, setExpandedSecondary] = useState<Record<'macos' | 'ios', boolean>>(() => ({
    macos: detectedPlatform === 'macos',
    ios: detectedPlatform === 'ios',
  }));

  const loadRelease = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    try {
      const result = await fetchLatestGitHubRelease(signal);
      if (!signal?.aborted) {
        setReleaseData(result);
      }
    } catch {
      // Ignore abort errors
    } finally {
      if (!signal?.aborted) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void loadRelease(controller.signal);
    return () => controller.abort();
  }, [loadRelease]);

  const orderedPrimary = useMemo(() => {
    if (detectedPlatform === 'windows') {
      return [PRIMARY_PLATFORMS[1], PRIMARY_PLATFORMS[0]];
    }
    return PRIMARY_PLATFORMS;
  }, [detectedPlatform]);

  const releasesPageUrl = releaseData?.releasesPageUrl || `https://github.com/${repository}/releases`;
  const latestReleaseUrl = releaseData?.latestReleaseUrl || `https://github.com/${repository}/releases/latest`;
  const recommendedCard =
    detectedPlatform !== 'other'
      ? ALL_PLATFORMS.find((p) => p.id === detectedPlatform)
      : undefined;
  const recommendedAsset =
    recommendedCard && releaseData ? releaseData.platforms[recommendedCard.id] : undefined;

  const androidAsset = releaseData?.platforms.android;
  const windowsAsset = releaseData?.platforms.windows;
  const primaryAssetsMissing =
    !loading &&
    releaseData?.status === 'loaded' &&
    !androidAsset?.available &&
    !windowsAsset?.available;

  return (
    <div className="space-y-7">
      {/* Page Header */}
      <section className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-slate-200 dark:border-[#212936]">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Install QuickShare
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Download native QuickShare installers directly from the latest public GitHub Release.
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
            <span>GitHub: {repository}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {loading
                ? 'Checking latest release...'
                : releaseData?.releaseTag
                ? `Latest release ${releaseData.releaseTag}`
                : 'No release published yet'}
            </span>
            {releaseData?.publishedAt ? (
              <>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">Published {formatReleaseDate(releaseData.publishedAt)}</span>
              </>
            ) : null}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => void loadRelease()}
            disabled={loading}
            className="min-h-[40px] px-3.5 rounded-xl border border-slate-200 dark:border-[#2A3444] bg-white dark:bg-[#131820] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1A212C] inline-flex items-center gap-2 transition-colors whitespace-nowrap disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>{loading ? 'Refreshing...' : 'Refresh release'}</span>
          </button>

          <a
            href={latestReleaseUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[40px] px-4 rounded-xl border border-slate-200 dark:border-[#2A3444] bg-white dark:bg-[#131820] text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-[#1A212C] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <span>Latest Release</span>
            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
          </a>
        </div>
      </section>

      {/* Smart OS Recommendation Banner */}
      {recommendedCard ? (
        <section
          aria-label="Recommended installer for your device"
          className={`rounded-2xl border bg-white dark:bg-[#131820] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
            recommendedCard.id === 'windows'
              ? 'border-blue-600/35 dark:border-blue-500/40'
              : 'border-[#0D6E6E]/35 dark:border-[#14B8A6]/40'
          }`}
        >
          <div className="flex items-start gap-3.5 min-w-0">
            <div
              className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                recommendedCard.id === 'windows'
                  ? 'bg-blue-600/10 dark:bg-blue-500/15 text-blue-600 dark:text-blue-400'
                  : 'bg-[#0D6E6E]/10 dark:bg-[#14B8A6]/15 text-[#0D6E6E] dark:text-[#2DD4BF]'
              }`}
            >
              {renderPlatformIcon(recommendedCard.id, 'w-5 h-5')}
            </div>
            <div className="min-w-0">
              <p
                className={`text-xs font-semibold ${
                  recommendedCard.id === 'windows'
                    ? 'text-blue-600 dark:text-blue-400'
                    : 'text-[#0D6E6E] dark:text-[#2DD4BF]'
                }`}
              >
                Recommended for your device · {recommendedCard.shortName}
              </p>
              <h2 className="mt-0.5 text-base font-semibold text-slate-900 dark:text-slate-100">
                {recommendedCard.title}
              </h2>
              <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                {recommendedCard.id === 'ios'
                  ? 'Signed iOS distribution is coming soon. You can still use QuickShare in Safari or download Android and Windows installers below.'
                  : recommendedAsset?.available
                  ? `${recommendedAsset.fileName || recommendedCard.packageFormat}${
                      typeof recommendedAsset.sizeBytes === 'number'
                        ? ` · ${formatBytes(recommendedAsset.sizeBytes)}`
                        : ''
                    }${recommendedAsset.version ? ` · ${recommendedAsset.version}` : ''}`
                  : 'The installer asset for this platform has not been uploaded to the latest GitHub Release yet.'}
              </p>
            </div>
          </div>

          <div className="shrink-0">
            {recommendedAsset?.available && recommendedAsset.downloadUrl ? (
              <a
                href={recommendedAsset.downloadUrl}
                onClick={() => setDownloadedId(recommendedCard.id)}
                className={`min-h-[42px] px-5 rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap ${
                  recommendedCard.id === 'windows'
                    ? 'bg-blue-600 hover:bg-blue-700 dark:bg-blue-500 dark:hover:bg-blue-400 text-white'
                    : 'bg-[#0D6E6E] hover:bg-[#0A5858] dark:bg-[#14B8A6] dark:hover:bg-[#2DD4BF] text-white dark:text-[#0B0E13]'
                }`}
              >
                <Download className="w-4 h-4" aria-hidden="true" />
                <span>{recommendedCard.buttonLabel}</span>
              </a>
            ) : (
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                {recommendedCard.id === 'ios' ? 'Signed distribution coming soon' : 'Coming Soon'}
              </span>
            )}
          </div>
        </section>
      ) : null}

      {/* API / Asset Availability Notice */}
      {!loading && releaseData && (releaseData.status !== 'loaded' || primaryAssetsMissing) ? (
        <section
          role="status"
          className="rounded-2xl border border-amber-200 dark:border-amber-900/50 bg-amber-50/70 dark:bg-amber-950/20 p-4 sm:p-5 flex items-start gap-3 text-amber-950 dark:text-amber-200"
        >
          <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
          <div className="text-xs space-y-1 leading-relaxed">
            <p className="font-semibold text-sm">
              {releaseData.status !== 'loaded'
                ? 'Release information currently unavailable'
                : `Release ${releaseData.releaseTag || ''} is published without attached installer files yet`}
            </p>
            <p>
              {releaseData.status !== 'loaded'
                ? `${releaseData.statusMessage} `
                : 'Once the Android .apk and Windows .exe installer binaries are uploaded as assets on '}
              <a
                href={latestReleaseUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold underline hover:opacity-80"
              >
                {repository}/releases/latest
              </a>
              {releaseData.status === 'loaded' ? ', the Download buttons below activate automatically.' : ''}
            </p>
          </div>
        </section>
      ) : null}

      {/* Primary Section: Install QuickShare (Android & Windows) */}
      <section aria-label="Install QuickShare for Android and Windows" className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Install on Android &amp; Windows
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Both mobile APK and Windows desktop installers are available from GitHub Releases.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {orderedPrimary.map((def) => {
            const isAndroid = def.id === 'android';
            const isRecommended = def.id === detectedPlatform;
            const asset = releaseData?.platforms[def.id];
            const isAvailable = Boolean(asset?.available && asset.downloadUrl);
            const wasClicked = downloadedId === def.id;

            return (
              <article
                key={def.id}
                className={`rounded-2xl border bg-white dark:bg-[#131820] p-5 sm:p-6 flex flex-col justify-between gap-5 ${
                  isRecommended
                    ? isAndroid
                      ? 'border-[#0D6E6E] dark:border-[#14B8A6]'
                      : 'border-blue-600 dark:border-blue-500'
                    : 'border-slate-200 dark:border-[#212936]'
                }`}
              >
                <div className="space-y-4">
                  {/* Card Header */}
                  <div className="flex items-start gap-3.5">
                    <div
                      className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 ${
                        isAndroid
                          ? 'bg-[#0D6E6E]/10 dark:bg-[#14B8A6]/15 text-[#0D6E6E] dark:text-[#2DD4BF]'
                          : 'bg-blue-600/10 dark:bg-blue-500/15 text-blue-600 dark:text-blue-400'
                      }`}
                    >
                      {renderPlatformIcon(def.id, 'w-6 h-6')}
                    </div>

                    <div className="min-w-0 flex-1">
                      <p
                        className={`text-xs font-semibold ${
                          isRecommended
                            ? isAndroid
                              ? 'text-[#0D6E6E] dark:text-[#2DD4BF]'
                              : 'text-blue-600 dark:text-blue-400'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {isRecommended ? `Recommended for your ${def.shortName} device` : def.packageFormat}
                      </p>
                      <h3 className="mt-0.5 text-lg font-semibold text-slate-900 dark:text-slate-100">
                        {def.title}
                      </h3>
                    </div>
                  </div>

                  <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                    {def.description}
                  </p>

                  {/* Release Metadata */}
                  <dl className="pt-3 border-t border-slate-100 dark:border-[#1E2633] grid grid-cols-2 gap-x-4 gap-y-2.5 text-xs">
                    <div>
                      <dt className="text-slate-500 dark:text-slate-400">Version</dt>
                      <dd className="mt-0.5 font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                        {loading ? 'Checking...' : asset?.version || releaseData?.releaseTag || 'Not published'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500 dark:text-slate-400">File size</dt>
                      <dd className="mt-0.5 font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                        {loading
                          ? 'Checking...'
                          : typeof asset?.sizeBytes === 'number'
                          ? formatBytes(asset.sizeBytes)
                          : '—'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500 dark:text-slate-400">Release date</dt>
                      <dd className="mt-0.5 tabular-nums font-medium text-slate-900 dark:text-slate-100">
                        {loading ? 'Checking...' : formatReleaseDate(asset?.publishedAt || releaseData?.publishedAt)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500 dark:text-slate-400">Supported OS</dt>
                      <dd className="mt-0.5 font-medium text-slate-900 dark:text-slate-100">
                        {def.supportedPlatform}
                      </dd>
                    </div>
                  </dl>

                  {/* Download Button or Honest Coming Soon */}
                  <div className="pt-1 flex flex-wrap items-center justify-between gap-3">
                    {isAvailable && asset?.downloadUrl ? (
                      <a
                        href={asset.downloadUrl}
                        onClick={() => setDownloadedId(def.id)}
                        className={`min-h-[44px] px-5 rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap ${
                          isAndroid
                            ? 'bg-[#0D6E6E] hover:bg-[#0A5858] dark:bg-[#14B8A6] dark:hover:bg-[#2DD4BF] text-white dark:text-[#0B0E13]'
                            : 'bg-blue-600 hover:bg-blue-700 dark:bg-blue-500 dark:hover:bg-blue-400 text-white'
                        }`}
                      >
                        <Download className="w-4 h-4" aria-hidden="true" />
                        <span>{def.buttonLabel}</span>
                      </a>
                    ) : (
                      <div className="flex items-center justify-between gap-3 w-full">
                        <span className="min-h-[40px] px-4 rounded-xl border border-slate-200 dark:border-[#2A3444] bg-slate-50 dark:bg-[#0B0E13]/60 text-xs font-semibold text-slate-500 dark:text-slate-400 inline-flex items-center">
                          {loading ? 'Checking release...' : 'Coming Soon'}
                        </span>
                        <a
                          href={asset?.releasePageUrl || latestReleaseUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-xs font-medium text-[#0D6E6E] dark:text-[#2DD4BF] hover:underline inline-flex items-center gap-1 whitespace-nowrap"
                        >
                          <span>Check release</span>
                          <ExternalLink className="w-3 h-3" aria-hidden="true" />
                        </a>
                      </div>
                    )}

                    {isAvailable && asset?.fileName ? (
                      <span className="text-xs font-mono text-slate-500 dark:text-slate-400 truncate max-w-[220px]">
                        {asset.fileName}
                      </span>
                    ) : null}
                  </div>
                </div>

                {/* Installation Instructions */}
                <div className="pt-4 border-t border-slate-100 dark:border-[#1E2633] space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {wasClicked ? 'Download started — follow these steps:' : `${def.shortName} installation steps`}
                    </h4>
                    {wasClicked ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
                    ) : null}
                  </div>
                  <ol className="space-y-1.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed list-decimal list-inside">
                    {def.installSteps.map((step, idx) => (
                      <li key={idx}>{step}</li>
                    ))}
                  </ol>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* Secondary Section: macOS & iOS */}
      <section aria-label="Additional platforms" className="space-y-4">
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
          Apple Platforms
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {SECONDARY_PLATFORMS.map((def) => {
            const isRecommended = def.id === detectedPlatform;
            const asset = releaseData?.platforms[def.id];
            const isAvailable = Boolean(asset?.available && asset.downloadUrl);
            const isGuideExpanded = expandedSecondary[def.id as 'macos' | 'ios'];

            return (
              <article
                key={def.id}
                className={`rounded-2xl border bg-white dark:bg-[#131820] p-5 sm:p-6 flex flex-col justify-between gap-5 ${
                  isRecommended
                    ? 'border-[#0D6E6E] dark:border-[#14B8A6]'
                    : 'border-slate-200 dark:border-[#212936]'
                }`}
              >
                <div className="space-y-4">
                  <div className="flex items-start gap-3.5">
                    <div className="w-11 h-11 rounded-xl bg-slate-100 dark:bg-[#1A212C] text-slate-700 dark:text-slate-200 flex items-center justify-center shrink-0">
                      {renderPlatformIcon(def.id, 'w-5 h-5')}
                    </div>
                    <div className="min-w-0">
                      {isRecommended ? (
                        <p className="text-xs font-semibold text-[#0D6E6E] dark:text-[#2DD4BF]">
                          Detected OS · {def.shortName}
                        </p>
                      ) : null}
                      <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                        {def.title}
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        {def.packageFormat}
                      </p>
                    </div>
                  </div>

                  <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                    {def.description}
                  </p>

                  <dl className="pt-3 border-t border-slate-100 dark:border-[#1E2633] grid grid-cols-2 gap-x-4 gap-y-2.5 text-xs">
                    <div>
                      <dt className="text-slate-500 dark:text-slate-400">Version</dt>
                      <dd className="mt-0.5 font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                        {loading
                          ? 'Checking...'
                          : def.id === 'ios' && !isAvailable
                          ? 'Pending signing'
                          : asset?.version || releaseData?.releaseTag || 'Not published'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500 dark:text-slate-400">File size</dt>
                      <dd className="mt-0.5 font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                        {loading
                          ? 'Checking...'
                          : typeof asset?.sizeBytes === 'number'
                          ? formatBytes(asset.sizeBytes)
                          : '—'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500 dark:text-slate-400">Release date</dt>
                      <dd className="mt-0.5 tabular-nums font-medium text-slate-900 dark:text-slate-100">
                        {loading ? 'Checking...' : formatReleaseDate(asset?.publishedAt || releaseData?.publishedAt)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500 dark:text-slate-400">Supported OS</dt>
                      <dd className="mt-0.5 font-medium text-slate-900 dark:text-slate-100">
                        {def.supportedPlatform}
                      </dd>
                    </div>
                  </dl>

                  {def.warningNote ? (
                    <div className="pt-3 border-t border-slate-100 dark:border-[#1E2633] flex items-start gap-2.5 text-xs text-amber-800 dark:text-amber-300 leading-relaxed">
                      <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                      <p>{def.warningNote}</p>
                    </div>
                  ) : null}

                  <div className="pt-3 border-t border-slate-100 dark:border-[#1E2633]">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedSecondary((prev) => ({
                          ...prev,
                          [def.id]: !prev[def.id as 'macos' | 'ios'],
                        }))
                      }
                      aria-expanded={isGuideExpanded}
                      className="w-full flex items-center justify-between gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:text-[#0D6E6E] dark:hover:text-[#2DD4BF] transition-colors"
                    >
                      <span>Installation instructions</span>
                      {isGuideExpanded ? (
                        <ChevronUp className="w-4 h-4 shrink-0" aria-hidden="true" />
                      ) : (
                        <ChevronDown className="w-4 h-4 shrink-0" aria-hidden="true" />
                      )}
                    </button>

                    {isGuideExpanded ? (
                      <ol className="mt-2.5 space-y-1.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed list-decimal list-inside">
                        {def.installSteps.map((step, idx) => (
                          <li key={idx}>{step}</li>
                        ))}
                      </ol>
                    ) : null}
                  </div>
                </div>

                <div className="pt-4 border-t border-slate-100 dark:border-[#1E2633] flex flex-wrap items-center justify-between gap-3">
                  {isAvailable && asset?.downloadUrl ? (
                    <>
                      <a
                        href={asset.downloadUrl}
                        onClick={() => setDownloadedId(def.id)}
                        className="min-h-[42px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                      >
                        <Download className="w-4 h-4" aria-hidden="true" />
                        <span>{def.buttonLabel}</span>
                      </a>
                      {asset.fileName ? (
                        <span className="text-xs font-mono text-slate-500 dark:text-slate-400 truncate max-w-[200px]">
                          {asset.fileName}
                        </span>
                      ) : null}
                    </>
                  ) : (
                    <>
                      <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                        {def.id === 'ios' ? 'Signed distribution coming soon' : 'Coming Soon'}
                      </span>
                      <a
                        href={asset?.releasePageUrl || releasesPageUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs font-medium text-[#0D6E6E] dark:text-[#2DD4BF] hover:underline inline-flex items-center gap-1 whitespace-nowrap"
                      >
                        <span>View releases</span>
                        <ExternalLink className="w-3 h-3" aria-hidden="true" />
                      </a>
                    </>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
}
