import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Download,
  ExternalLink,
  Laptop,
  Monitor,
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

interface PlatformCardDefinition {
  id: DownloadPlatformId;
  title: string;
  subtitle: string;
  supportedPlatform: string;
  packageFormat: string;
  icon: typeof Smartphone;
  installSteps: string[];
  warningNote?: string;
}

const PLATFORM_DEFINITIONS: PlatformCardDefinition[] = [
  {
    id: 'android',
    title: 'Android',
    subtitle: 'Native Android application with Bluetooth LE discovery and background transfer service.',
    supportedPlatform: 'Android 7.0+ (API 24+)',
    packageFormat: 'APK Package (.apk)',
    icon: Smartphone,
    installSteps: [
      'Download the QuickShare .apk file from GitHub Releases to your Android phone.',
      'Open the downloaded .apk file from Chrome Downloads or your Files app.',
      'If prompted, enable "Install unknown apps" for your browser or file manager, then tap Install.',
      'Open QuickShare and grant Nearby devices / Bluetooth permissions for local discovery.',
    ],
  },
  {
    id: 'windows',
    title: 'Windows',
    subtitle: 'Native Windows desktop application with system tray persistence and fast local file saving.',
    supportedPlatform: 'Windows 10 / Windows 11 (x64)',
    packageFormat: 'NSIS Installer (.exe)',
    icon: Monitor,
    installSteps: [
      'Download the QuickShare Windows setup installer (.exe) from GitHub Releases.',
      'Double-click the .exe installer to launch the setup wizard.',
      'If Microsoft Defender SmartScreen shows an unrecognized publisher prompt, click "More info" and choose "Run anyway".',
      'Launch QuickShare from the Start Menu or Desktop shortcut.',
    ],
  },
  {
    id: 'macos',
    title: 'macOS',
    subtitle: 'Universal desktop disk image built for both Apple Silicon and Intel Macs.',
    supportedPlatform: 'macOS 12 Monterey+ (Apple Silicon arm64 & Intel x86_64)',
    packageFormat: 'Universal Disk Image (.dmg)',
    icon: Laptop,
    warningNote:
      'Gatekeeper notice: Unnotarized macOS builds may be blocked on first launch. Full distribution without Gatekeeper warnings requires an Apple Developer ID signed and notarized build.',
    installSteps: [
      'Download the QuickShare Universal .dmg from GitHub Releases and double-click to mount it.',
      'Drag QuickShare.app into your Applications folder.',
      'If macOS warns that the app is from an unidentified developer, Control-click (right-click) QuickShare in Applications and choose Open, or allow it in System Settings → Privacy & Security.',
      'Allow Bluetooth and Local Network permissions when prompted on first launch.',
    ],
  },
  {
    id: 'ios',
    title: 'iOS & iPadOS',
    subtitle: 'Signed iOS distribution requires an Apple Developer certificate and provisioning profile.',
    supportedPlatform: 'iPhone & iPad (iOS 15+)',
    packageFormat: 'Signed App Store / TestFlight / IPA',
    icon: Smartphone,
    warningNote:
      'Unsigned iOS CI builds are compiled only to validate the Xcode project and cannot be installed directly on an iPhone or iPad without Apple code signing.',
    installSteps: [
      'Signed iOS distribution via TestFlight or App Store is coming soon.',
      'While signed native iOS distribution is pending, open quickshare-iota-wheat.vercel.app in Safari on iPhone or iPad.',
      'Tap the Share button in Safari and select "Add to Home Screen" for instant browser access.',
    ],
  },
];

function getPlatformShortName(id: DownloadPlatformId | 'other'): string {
  switch (id) {
    case 'android':
      return 'Android';
    case 'windows':
      return 'Windows';
    case 'macos':
      return 'macOS';
    case 'ios':
      return 'iOS';
    default:
      return 'your browser';
  }
}

export function DownloadsView() {
  const detectedPlatform = useMemo(() => detectVisitorDownloadPlatform(), []);
  const repository = useMemo(() => getConfiguredGitHubRepo(), []);
  const [releaseData, setReleaseData] = useState<GitHubReleasesResult | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [expandedGuides, setExpandedGuides] = useState<Record<DownloadPlatformId, boolean>>(() => ({
    android: detectedPlatform === 'android',
    windows: detectedPlatform === 'windows',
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

  const orderedPlatforms = useMemo(() => {
    if (detectedPlatform === 'other') return PLATFORM_DEFINITIONS;
    return [...PLATFORM_DEFINITIONS].sort((a, b) => {
      if (a.id === detectedPlatform) return -1;
      if (b.id === detectedPlatform) return 1;
      return 0;
    });
  }, [detectedPlatform]);

  const toggleGuide = (id: DownloadPlatformId) => {
    setExpandedGuides((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const releasesPageUrl = releaseData?.releasesPageUrl || `https://github.com/${repository}/releases`;
  const recommendedCard =
    detectedPlatform !== 'other'
      ? PLATFORM_DEFINITIONS.find((p) => p.id === detectedPlatform)
      : undefined;
  const recommendedAsset =
    recommendedCard && releaseData ? releaseData.platforms[recommendedCard.id] : undefined;

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <section className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-slate-200 dark:border-[#212936]">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Downloads
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Official QuickShare desktop and mobile packages hosted via GitHub Releases.
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
            <span>Repository: {repository}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {loading
                ? 'Checking latest release...'
                : releaseData?.releaseTag
                ? `Latest release ${releaseData.releaseTag}`
                : 'No GitHub Release published yet'}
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
            <span>{loading ? 'Refreshing...' : 'Refresh releases'}</span>
          </button>

          <a
            href={releasesPageUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[40px] px-4 rounded-xl border border-slate-200 dark:border-[#2A3444] bg-white dark:bg-[#131820] text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-[#1A212C] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <span>GitHub Releases</span>
            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
          </a>
        </div>
      </section>

      {/* OS Recommendation / Release Status Banner */}
      {recommendedCard ? (
        <section
          aria-label="Recommended platform for your device"
          className="rounded-2xl border border-[#0D6E6E]/30 dark:border-[#14B8A6]/35 bg-white dark:bg-[#131820] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-[#0D6E6E]/10 dark:bg-[#14B8A6]/15 text-[#0D6E6E] dark:text-[#2DD4BF] flex items-center justify-center shrink-0">
              <recommendedCard.icon className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[#0D6E6E] dark:text-[#2DD4BF]">
                Detected operating system · {getPlatformShortName(detectedPlatform)}
              </p>
              <h2 className="mt-0.5 text-base font-semibold text-slate-900 dark:text-slate-100">
                Recommended for your device: QuickShare for {recommendedCard.title}
              </h2>
              <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                {recommendedCard.id === 'ios'
                  ? 'Signed iOS distribution is coming soon. You can still use QuickShare in Safari or download desktop/Android installers below.'
                  : recommendedAsset?.available
                  ? `${recommendedAsset.fileName || recommendedCard.packageFormat}${
                      typeof recommendedAsset.sizeBytes === 'number'
                        ? ` · ${formatBytes(recommendedAsset.sizeBytes)}`
                        : ''
                    }`
                  : 'This release asset is not yet published on GitHub Releases. You can inspect all platforms below.'}
              </p>
            </div>
          </div>

          <div className="shrink-0">
            {recommendedAsset?.available && recommendedAsset.downloadUrl ? (
              <a
                href={recommendedAsset.downloadUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[42px] px-5 rounded-xl bg-[#0D6E6E] hover:bg-[#0A5858] dark:bg-[#14B8A6] dark:hover:bg-[#2DD4BF] text-white dark:text-[#0B0E13] text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
              >
                <Download className="w-4 h-4" aria-hidden="true" />
                <span>Download for {recommendedCard.title}</span>
              </a>
            ) : (
              <span className="inline-flex items-center text-xs font-semibold text-slate-500 dark:text-slate-400">
                {recommendedCard.id === 'ios' ? 'Signed distribution coming soon' : 'Coming soon'}
              </span>
            )}
          </div>
        </section>
      ) : null}

      {/* Release API Notice if no GitHub Release exists yet */}
      {!loading && releaseData && releaseData.status !== 'loaded' ? (
        <section
          role="status"
          className="rounded-2xl border border-amber-200 dark:border-amber-900/50 bg-amber-50/70 dark:bg-amber-950/20 p-4 sm:p-5 flex items-start gap-3 text-amber-950 dark:text-amber-200"
        >
          <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
          <div className="text-xs space-y-1 leading-relaxed">
            <p className="font-semibold text-sm">No published GitHub Release assets detected yet</p>
            <p>
              {releaseData.statusMessage}{' '}
              Download buttons appear automatically once <code className="font-mono">.apk</code>,{' '}
              <code className="font-mono">.exe</code>, and <code className="font-mono">.dmg</code> installers are
              uploaded to a published release on{' '}
              <a
                href={releasesPageUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold underline hover:opacity-80"
              >
                {repository}/releases
              </a>
              .
            </p>
          </div>
        </section>
      ) : null}

      {/* Platform Cards Grid */}
      <section aria-label="Platform installers" className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {orderedPlatforms.map((def) => {
          const Icon = def.icon;
          const isRecommended = def.id === detectedPlatform;
          const asset = releaseData?.platforms[def.id];
          const isAvailable = Boolean(asset?.available && asset.downloadUrl);
          const isGuideExpanded = expandedGuides[def.id];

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
                {/* Card Header */}
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3.5 min-w-0">
                    <div
                      className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                        isRecommended
                          ? 'bg-[#0D6E6E]/10 dark:bg-[#14B8A6]/15 text-[#0D6E6E] dark:text-[#2DD4BF]'
                          : 'bg-slate-100 dark:bg-[#1A212C] text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      <Icon className="w-5 h-5" aria-hidden="true" />
                    </div>
                    <div className="min-w-0">
                      {isRecommended ? (
                        <p className="text-xs font-semibold text-[#0D6E6E] dark:text-[#2DD4BF]">
                          Recommended for your OS
                        </p>
                      ) : null}
                      <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                        {def.title}
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        {def.packageFormat}
                      </p>
                    </div>
                  </div>
                </div>

                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  {def.subtitle}
                </p>

                {/* Metadata Grid (Unboxed clean rows with tabular numerals) */}
                <dl className="pt-3 border-t border-slate-100 dark:border-[#1E2633] grid grid-cols-2 gap-x-4 gap-y-2.5 text-xs">
                  <div>
                    <dt className="text-slate-500 dark:text-slate-400">Version</dt>
                    <dd className="mt-0.5 font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                      {loading
                        ? 'Checking...'
                        : def.id === 'ios' && !isAvailable
                        ? 'Pending signing'
                        : asset?.version || 'Not published'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500 dark:text-slate-400">Release date</dt>
                    <dd className="mt-0.5 tabular-nums font-medium text-slate-900 dark:text-slate-100">
                      {loading ? 'Checking...' : formatReleaseDate(asset?.publishedAt)}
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
                    <dt className="text-slate-500 dark:text-slate-400">Supported platform</dt>
                    <dd className="mt-0.5 font-medium text-slate-900 dark:text-slate-100">
                      {def.supportedPlatform}
                    </dd>
                  </div>
                </dl>

                {/* Platform Signing / Gatekeeper Warning (macOS & iOS) */}
                {def.warningNote ? (
                  <div className="pt-3 border-t border-slate-100 dark:border-[#1E2633] flex items-start gap-2.5 text-xs text-amber-800 dark:text-amber-300 leading-relaxed">
                    <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                    <p>{def.warningNote}</p>
                  </div>
                ) : null}

                {/* Expandable / Visible Installation Instructions */}
                <div className="pt-3 border-t border-slate-100 dark:border-[#1E2633]">
                  <button
                    type="button"
                    onClick={() => toggleGuide(def.id)}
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

              {/* Action Row */}
              <div className="pt-4 border-t border-slate-100 dark:border-[#1E2633] flex flex-wrap items-center justify-between gap-3">
                {isAvailable && asset?.downloadUrl ? (
                  <>
                    <a
                      href={asset.downloadUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[42px] px-4 rounded-xl bg-[#0D6E6E] hover:bg-[#0A5858] dark:bg-[#14B8A6] dark:hover:bg-[#2DD4BF] text-white dark:text-[#0B0E13] text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                    >
                      <Download className="w-4 h-4" aria-hidden="true" />
                      <span>Download {def.title}</span>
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
                      {def.id === 'ios' ? 'Signed distribution coming soon' : 'Coming soon'}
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
      </section>
    </div>
  );
}
