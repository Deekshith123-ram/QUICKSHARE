export type DownloadPlatformId = 'android' | 'windows' | 'macos' | 'ios';

export interface GitHubReleaseAsset {
  id: number;
  name: string;
  size: number;
  browser_download_url: string;
  updated_at?: string;
  download_count?: number;
}

export interface GitHubReleasePayload {
  tag_name?: string;
  name?: string;
  html_url?: string;
  published_at?: string;
  created_at?: string;
  draft?: boolean;
  prerelease?: boolean;
  assets?: GitHubReleaseAsset[];
}

export interface ResolvedPlatformRelease {
  platform: DownloadPlatformId;
  available: boolean;
  downloadUrl?: string;
  fileName?: string;
  sizeBytes?: number;
  version?: string;
  publishedAt?: string;
  releasePageUrl: string;
  source: 'github-release' | 'configured-url' | 'unavailable';
}

export interface GitHubReleasesResult {
  repository: string;
  releasesPageUrl: string;
  latestReleaseUrl: string;
  apiUrl: string;
  releaseTag?: string;
  releaseTitle?: string;
  publishedAt?: string;
  status: 'loaded' | 'no-release' | 'error';
  statusMessage?: string;
  platforms: Record<DownloadPlatformId, ResolvedPlatformRelease>;
}

const DEFAULT_GITHUB_REPO = 'Deekshith123-ram/QUICKSHARE';

export function getConfiguredGitHubRepo(): string {
  const env = (import.meta.env as Record<string, string | undefined>) || {};
  const raw = (env.VITE_GITHUB_REPO || DEFAULT_GITHUB_REPO).trim();
  const cleaned = raw
    .replace(/^https?:\/\/github\.com\//i, '')
    .replace(/\/+$/, '')
    .replace(/\.git$/i, '');
  return /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(cleaned) ? cleaned : DEFAULT_GITHUB_REPO;
}

function getConfiguredReleaseOverrides(): Partial<Record<DownloadPlatformId, string>> {
  const env = (import.meta.env as Record<string, string | undefined>) || {};
  const cleanUrl = (val?: string) => {
    const trimmed = (val || '').trim();
    if (!trimmed || !/^https?:\/\//i.test(trimmed)) return undefined;
    // Never treat temporary GitHub Actions workflow artifact links as permanent downloads
    if (/github\.com\/.+\/actions\/runs\/.+\/artifacts/i.test(trimmed)) return undefined;
    return trimmed;
  };

  return {
    android: cleanUrl(env.VITE_ANDROID_APK_URL),
    windows: cleanUrl(env.VITE_WINDOWS_INSTALLER_URL),
    macos: cleanUrl(env.VITE_MACOS_DMG_URL),
    ios: cleanUrl(env.VITE_IOS_APP_URL),
  };
}

export function detectVisitorDownloadPlatform(): DownloadPlatformId | 'other' {
  if (typeof navigator === 'undefined') return 'other';
  const ua = navigator.userAgent || '';
  const navPlatform =
    (navigator as unknown as { userAgentData?: { platform?: string } }).userAgentData?.platform ||
    navigator.platform ||
    '';

  const isIOS =
    /iphone|ipad|ipod/i.test(ua) ||
    (/mac/i.test(navPlatform) && typeof navigator.maxTouchPoints === 'number' && navigator.maxTouchPoints > 1);
  if (isIOS) return 'ios';
  if (/android/i.test(ua)) return 'android';
  if (/win/i.test(navPlatform) || /windows/i.test(ua)) return 'windows';
  if (/mac/i.test(navPlatform) || /macintosh/i.test(ua)) return 'macos';
  return 'other';
}

function isExcludedReleaseAsset(name: string, url: string): boolean {
  const lowerName = name.toLowerCase();
  if (/^source code/i.test(lowerName)) return true;
  if (/\.(zip|tar\.gz|tgz|sha256|sig|asc|blockmap|aab)$/i.test(lowerName)) return true;
  if (/\/(zipball|tarball)\//i.test(url)) return true;
  if (/github\.com\/.+\/actions\/runs\/.+\/artifacts/i.test(url)) return true;
  return false;
}

export function matchAssetForPlatform(
  assets: GitHubReleaseAsset[],
  platform: DownloadPlatformId
): GitHubReleaseAsset | undefined {
  const validAssets = assets.filter(
    (a) =>
      Boolean(a?.name) &&
      Boolean(a?.browser_download_url) &&
      /^https?:\/\//i.test(a.browser_download_url) &&
      !isExcludedReleaseAsset(a.name, a.browser_download_url) &&
      typeof a.size === 'number' &&
      a.size > 0
  );

  switch (platform) {
    case 'android': {
      const apks = validAssets.filter((a) => /\.apk$/i.test(a.name));
      return (
        apks.find((a) => /release/i.test(a.name)) ||
        apks.find((a) => /quickshare/i.test(a.name)) ||
        apks[0]
      );
    }
    case 'windows': {
      const exes = validAssets.filter((a) => /\.exe$/i.test(a.name));
      return (
        exes.find((a) => /setup|installer|nsis/i.test(a.name)) ||
        exes.find((a) => /quickshare/i.test(a.name)) ||
        exes[0]
      );
    }
    case 'macos': {
      const dmgs = validAssets.filter((a) => /\.dmg$/i.test(a.name));
      return (
        dmgs.find((a) => /universal/i.test(a.name)) ||
        dmgs.find((a) => /quickshare/i.test(a.name)) ||
        dmgs[0]
      );
    }
    case 'ios': {
      // Only match properly packaged signed .ipa releases — never unsigned .app validation archives
      const ipas = validAssets.filter((a) => /\.ipa$/i.test(a.name));
      return ipas.find((a) => /quickshare/i.test(a.name)) || ipas[0];
    }
  }
}

export function formatReleaseDate(iso?: string): string {
  if (!iso) return 'Not published';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Not published';
  return date.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function buildEmptyPlatforms(
  releasesPageUrl: string,
  overrides: Partial<Record<DownloadPlatformId, string>>
): Record<DownloadPlatformId, ResolvedPlatformRelease> {
  const buildEntry = (platform: DownloadPlatformId): ResolvedPlatformRelease => {
    const overrideUrl = overrides[platform];
    if (overrideUrl) {
      return {
        platform,
        available: true,
        downloadUrl: overrideUrl,
        releasePageUrl: releasesPageUrl,
        source: 'configured-url',
      };
    }
    return {
      platform,
      available: false,
      releasePageUrl: releasesPageUrl,
      source: 'unavailable',
    };
  };

  return {
    android: buildEntry('android'),
    windows: buildEntry('windows'),
    macos: buildEntry('macos'),
    ios: buildEntry('ios'),
  };
}

export async function fetchLatestGitHubRelease(
  signal?: AbortSignal
): Promise<GitHubReleasesResult> {
  const repository = getConfiguredGitHubRepo();
  const releasesPageUrl = `https://github.com/${repository}/releases`;
  const latestReleaseUrl = `https://github.com/${repository}/releases/latest`;
  const apiUrl = `https://api.github.com/repos/${repository}/releases/latest`;
  const listApiUrl = `https://api.github.com/repos/${repository}/releases?per_page=5`;
  const overrides = getConfiguredReleaseOverrides();

  const headers: HeadersInit = {
    Accept: 'application/vnd.github+json',
  };

  try {
    let release: GitHubReleasePayload | null = null;
    const res = await fetch(apiUrl, { headers, signal, cache: 'no-store' });

    if (res.ok) {
      const candidate = (await res.json()) as GitHubReleasePayload;
      if (candidate && !candidate.draft) {
        release = candidate;
      }
    } else if (res.status === 404) {
      // Check if a non-draft pre-release exists when /releases/latest returns 404
      const listRes = await fetch(listApiUrl, { headers, signal, cache: 'no-store' });
      if (listRes.ok) {
        const list = (await listRes.json()) as GitHubReleasePayload[];
        if (Array.isArray(list)) {
          release = list.find((r) => r && !r.draft) || null;
        }
      }
    } else {
      return {
        repository,
        releasesPageUrl,
        latestReleaseUrl,
        apiUrl,
        status: 'error',
        statusMessage: `GitHub Releases API returned HTTP ${res.status}.`,
        platforms: buildEmptyPlatforms(releasesPageUrl, overrides),
      };
    }

    if (!release) {
      return {
        repository,
        releasesPageUrl,
        latestReleaseUrl,
        apiUrl,
        status: 'no-release',
        statusMessage: 'No GitHub Release has been published yet for this repository.',
        platforms: buildEmptyPlatforms(releasesPageUrl, overrides),
      };
    }

    const assets = Array.isArray(release.assets) ? release.assets : [];
    const version = release.tag_name || release.name;
    const publishedAt = release.published_at || release.created_at;
    const releaseHtmlUrl = release.html_url || releasesPageUrl;

    const resolvePlatform = (platform: DownloadPlatformId): ResolvedPlatformRelease => {
      const matched = matchAssetForPlatform(assets, platform);
      if (matched) {
        return {
          platform,
          available: true,
          downloadUrl: matched.browser_download_url,
          fileName: matched.name,
          sizeBytes: matched.size,
          version,
          publishedAt: matched.updated_at || publishedAt,
          releasePageUrl: releaseHtmlUrl,
          source: 'github-release',
        };
      }

      const overrideUrl = overrides[platform];
      if (overrideUrl) {
        return {
          platform,
          available: true,
          downloadUrl: overrideUrl,
          version,
          publishedAt,
          releasePageUrl: releaseHtmlUrl,
          source: 'configured-url',
        };
      }

      return {
        platform,
        available: false,
        version,
        publishedAt,
        releasePageUrl: releaseHtmlUrl,
        source: 'unavailable',
      };
    };

    return {
      repository,
      releasesPageUrl,
      latestReleaseUrl,
      apiUrl,
      releaseTag: release.tag_name,
      releaseTitle: release.name || release.tag_name,
      publishedAt,
      status: 'loaded',
      platforms: {
        android: resolvePlatform('android'),
        windows: resolvePlatform('windows'),
        macos: resolvePlatform('macos'),
        ios: resolvePlatform('ios'),
      },
    };
  } catch (err) {
    if ((err as { name?: string })?.name === 'AbortError') {
      throw err;
    }
    return {
      repository,
      releasesPageUrl,
      latestReleaseUrl,
      apiUrl,
      status: 'error',
      statusMessage: 'Unable to reach GitHub Releases API from this browser right now.',
      platforms: buildEmptyPlatforms(releasesPageUrl, overrides),
    };
  }
}
