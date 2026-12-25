#!/usr/bin/env node
/**
 * Script de versionare SemVer pentru RoomCraft.
 * Utilizare:
 *   node scripts/bump-version.mjs patch|minor|major|X.Y.Z [--dry-run]
 *
 * Actualizează sincronizat:
 *   1. package.json ("version")
 *   2. src/lib/app-info.ts (fallback-ul APP_VERSION)
 *   3. src-tauri/tauri.conf.json & src-tauri/Cargo.toml (dacă există)
 *   4. CHANGELOG.md (inserează secțiunea nouă sub ## [Unreleased])
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const PKG_PATH = resolve(ROOT, 'package.json');
const APP_INFO_PATH = resolve(ROOT, 'src/lib/app-info.ts');
const TAURI_CONF_PATH = resolve(ROOT, 'src-tauri/tauri.conf.json');
const CARGO_TOML_PATH = resolve(ROOT, 'src-tauri/Cargo.toml');
const CHANGELOG_PATH = resolve(ROOT, 'CHANGELOG.md');

const SEMVER_RE = /^(\d+)\.(\d+)\.(\d+)$/;

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const bump = args.find((a) => !a.startsWith('--'));

if (!bump) {
  console.error('Utilizare: node scripts/bump-version.mjs <patch|minor|major|X.Y.Z> [--dry-run]');
  process.exit(1);
}

const pkgRaw = readFileSync(PKG_PATH, 'utf8');
const pkg = JSON.parse(pkgRaw);
const match = SEMVER_RE.exec(String(pkg.version ?? ''));
if (!match) {
  console.error(`Versiune invalidă în package.json: "${pkg.version}"`);
  process.exit(1);
}

let [, maj, min, pat] = match.map(Number);
let nextVersion;

if (bump === 'major') {
  nextVersion = `${maj + 1}.0.0`;
} else if (bump === 'minor') {
  nextVersion = `${maj}.${min + 1}.0`;
} else if (bump === 'patch') {
  nextVersion = `${maj}.${min}.${pat + 1}`;
} else if (SEMVER_RE.test(bump)) {
  nextVersion = bump;
} else {
  console.error(`Argument invalid "${bump}". Folosește: patch, minor, major sau X.Y.Z.`);
  process.exit(1);
}

if (nextVersion === pkg.version) {
  console.error(`Versiunea este deja ${nextVersion}.`);
  process.exit(1);
}

const today = new Date().toISOString().slice(0, 10);
const nextPkgRaw = pkgRaw.replace(/("version"\s*:\s*")\d+\.\d+\.\d+(")/, `$1${nextVersion}$2`);

const appInfoRaw = readFileSync(APP_INFO_PATH, 'utf8');
const nextAppInfoRaw = appInfoRaw.replace(
  /(process\.env\.NEXT_PUBLIC_APP_VERSION\s*\?\?\s*')\d+\.\d+\.\d+(')/,
  `$1${nextVersion}$2`,
);
if (nextAppInfoRaw === appInfoRaw) {
  console.error('Nu s-a găsit fallback-ul APP_VERSION în src/lib/app-info.ts.');
  process.exit(1);
}

const changelogRaw = readFileSync(CHANGELOG_PATH, 'utf8');
const sectionHeader = `## [${nextVersion}] — ${today}`;
let nextChangelogRaw = changelogRaw;
if (!changelogRaw.includes(`## [${nextVersion}]`)) {
  const unreleasedMarker = '## [Unreleased]';
  const entry = `${unreleasedMarker}\n\n${sectionHeader}\n\n### Schimbări\n- _Completează modificările acestei versiuni._`;
  if (changelogRaw.includes(unreleasedMarker)) {
    nextChangelogRaw = changelogRaw.replace(unreleasedMarker, entry);
  } else {
    nextChangelogRaw = `# Changelog\n\n${entry}\n\n${changelogRaw}`;
  }
}

console.log(`RoomCraft: v${pkg.version} → v${nextVersion} (${today})${dryRun ? ' [DRY RUN]' : ''}`);

if (!dryRun) {
  writeFileSync(PKG_PATH, nextPkgRaw, 'utf8');
  writeFileSync(APP_INFO_PATH, nextAppInfoRaw, 'utf8');
  writeFileSync(CHANGELOG_PATH, nextChangelogRaw, 'utf8');
  const updated = ['package.json', 'src/lib/app-info.ts', 'CHANGELOG.md'];
  if (existsSync(TAURI_CONF_PATH)) {
    const raw = readFileSync(TAURI_CONF_PATH, 'utf8');
    writeFileSync(
      TAURI_CONF_PATH,
      raw.replace(/("version"\s*:\s*")\d+\.\d+\.\d+(")/, `$1${nextVersion}$2`),
      'utf8',
    );
    updated.push('src-tauri/tauri.conf.json');
  }
  if (existsSync(CARGO_TOML_PATH)) {
    const raw = readFileSync(CARGO_TOML_PATH, 'utf8');
    writeFileSync(
      CARGO_TOML_PATH,
      raw.replace(/(^version\s*=\s*")\d+\.\d+\.\d+(")/m, `$1${nextVersion}$2`),
      'utf8',
    );
    updated.push('src-tauri/Cargo.toml');
  }
  console.log(`\nFișiere actualizate: ${updated.join(', ')}`);
  console.log('Pași recomandați pentru release:');
  console.log(`  1. Completează notele din CHANGELOG.md și RELEASE_NOTES (src/lib/app-info.ts)`);
  console.log(`  2. git commit -am "release: v${nextVersion}"`);
  console.log(`  3. git tag -a v${nextVersion} -m "Release v${nextVersion}"`);
  console.log(`  4. git push origin main --follow-tags`);
}
