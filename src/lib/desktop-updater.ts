// Verificator ușor de actualizări pentru aplicația desktop RoomCraft (via GitHub Releases).
// 100% sigur offline (eșuează tăcut fără internet) și fără bloat în binarul Rust.

export const GITHUB_RELEASES_API =
  'https://api.github.com/repos/SilviuCristian45/mobila/releases/latest';
export const GITHUB_RELEASES_PAGE = 'https://github.com/SilviuCristian45/mobila/releases/latest';

export interface DesktopUpdateInfo {
  latestVersion: string;
  downloadUrl: string;
  releaseUrl: string;
  notes: string;
}

interface GitHubReleaseResponse {
  tag_name?: string;
  html_url?: string;
  body?: string;
  assets?: Array<{
    name?: string;
    browser_download_url?: string;
  }>;
}

const CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;
const LAST_CHECK_KEY = 'rc:desktop-update-last-check';
const DISMISSED_VERSION_KEY = 'rc:desktop-update-dismissed';

function parseSemver(raw: string): [number, number, number] | null {
  const m = /^v?(\d+)\.(\d+)\.(\d+)/.exec(raw.trim());
  if (!m) return null;
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

/** Returnează > 0 dacă `a` > `b`, 0 dacă sunt egale, < 0 dacă `a` < `b`. */
export function compareSemver(a: string, b: string): number {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  if (!pa || !pb) return 0;
  for (let i = 0; i < 3; i++) {
    const diff = pa[i]! - pb[i]!;
    if (diff !== 0) return diff;
  }
  return 0;
}

function pickBestAssetUrl(assets: GitHubReleaseResponse['assets'], fallbackUrl: string): string {
  if (!Array.isArray(assets) || assets.length === 0) return fallbackUrl;
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent.toLowerCase() : '';
  const preferredExts = ua.includes('win')
    ? ['-setup.exe', '.msi', '.exe']
    : ua.includes('mac')
      ? ['.dmg', '.app.tar.gz']
      : ['.appimage', '.deb'];

  for (const ext of preferredExts) {
    const found = assets.find(
      (a) =>
        typeof a.name === 'string' &&
        a.name.toLowerCase().endsWith(ext) &&
        typeof a.browser_download_url === 'string',
    );
    if (found?.browser_download_url) return found.browser_download_url;
  }
  return fallbackUrl;
}

export function dismissDesktopUpdate(version: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(DISMISSED_VERSION_KEY, version);
  } catch {
    // ignoră
  }
}

export async function checkDesktopUpdate(
  currentVersion: string,
  opts?: { force?: boolean; fetchImpl?: typeof fetch },
): Promise<DesktopUpdateInfo | null> {
  const fetchFn = opts?.fetchImpl ?? (typeof fetch === 'function' ? fetch : null);
  if (!fetchFn) return null;

  if (!opts?.force && typeof window !== 'undefined') {
    try {
      const last = Number(window.localStorage.getItem(LAST_CHECK_KEY) ?? '0');
      if (Number.isFinite(last) && Date.now() - last < CHECK_INTERVAL_MS) {
        return null;
      }
      window.localStorage.setItem(LAST_CHECK_KEY, String(Date.now()));
    } catch {
      // ignoră
    }
  }

  try {
    const res = await fetchFn(GITHUB_RELEASES_API, {
      headers: { Accept: 'application/vnd.github+json' },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as GitHubReleaseResponse;
    const rawTag = data.tag_name ?? '';
    const latestVersion = rawTag.replace(/^v/i, '').trim();
    if (!latestVersion || compareSemver(latestVersion, currentVersion) <= 0) {
      return null;
    }

    if (!opts?.force && typeof window !== 'undefined') {
      try {
        if (window.localStorage.getItem(DISMISSED_VERSION_KEY) === latestVersion) {
          return null;
        }
      } catch {
        // ignoră
      }
    }

    const releaseUrl =
      typeof data.html_url === 'string' &&
      data.html_url.startsWith('https://github.com/SilviuCristian45/mobila/')
        ? data.html_url
        : GITHUB_RELEASES_PAGE;
    const downloadUrl = pickBestAssetUrl(data.assets, releaseUrl);
    return {
      latestVersion,
      downloadUrl,
      releaseUrl,
      notes: typeof data.body === 'string' ? data.body.slice(0, 240) : '',
    };
  } catch {
    return null;
  }
}
