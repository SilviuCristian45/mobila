// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_CRAFTSMAN_PROFILE,
  readCraftsmanProfile,
  writeCraftsmanProfile,
} from '@/lib/craftsman-profile';
import { checkDesktopUpdate, compareSemver } from '@/lib/desktop-updater';
import { readSiteMode, setSiteMode } from '@/lib/site-mode';

describe('craftsman-profile, site-mode și desktop-updater', () => {
  beforeEach(() => {
    window.localStorage.clear();
    document.documentElement.removeAttribute('data-site-mode');
  });

  it('salvează și citește profilul firmei / meșterului din localStorage', () => {
    expect(readCraftsmanProfile().companyName).toBe(DEFAULT_CRAFTSMAN_PROFILE.companyName);
    writeCraftsmanProfile({
      ...DEFAULT_CRAFTSMAN_PROFILE,
      companyName: 'Atelier Ion SRL',
      cui: 'RO998877',
      phone: '0722 111 222',
      vatPayer: true,
      vatPercent: 19,
    });
    const saved = readCraftsmanProfile();
    expect(saved.companyName).toBe('Atelier Ion SRL');
    expect(saved.cui).toBe('RO998877');
    expect(saved.vatPayer).toBe(true);
  });

  it('activează și dezactivează Modul Șantier pe <html>', () => {
    expect(readSiteMode()).toBe(false);
    setSiteMode(true);
    expect(readSiteMode()).toBe(true);
    expect(document.documentElement.getAttribute('data-site-mode')).toBe('on');
    setSiteMode(false);
    expect(readSiteMode()).toBe(false);
    expect(document.documentElement.getAttribute('data-site-mode')).toBeNull();
  });

  it('compară SemVer și detectează actualizări noi pe GitHub Releases', async () => {
    expect(compareSemver('1.1.0', '1.0.0')).toBeGreaterThan(0);
    expect(compareSemver('1.0.0', '1.0.0')).toBe(0);
    expect(compareSemver('1.0.0', '1.0.1')).toBeLessThan(0);

    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        tag_name: 'v1.2.0',
        html_url: 'https://github.com/SilviuCristian45/mobila/releases/tag/v1.2.0',
        body: 'Noutăți pentru meșteri',
        assets: [
          {
            name: 'RoomCraft_1.2.0_x64-setup.exe',
            browser_download_url:
              'https://github.com/SilviuCristian45/mobila/releases/download/v1.2.0/RoomCraft_1.2.0_x64-setup.exe',
          },
        ],
      }),
    });

    const info = await checkDesktopUpdate('1.0.0', {
      force: true,
      fetchImpl: mockFetch as unknown as typeof fetch,
    });
    expect(info?.latestVersion).toBe('1.2.0');
    expect(info?.releaseUrl).toContain('v1.2.0');
  });
});
