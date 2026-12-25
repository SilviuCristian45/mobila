'use client';

import { setSiteMode, useSiteMode } from '@/lib/site-mode';

/** Comutator rapid „Mod Șantier” — contrast ridicat, margini ferme și butoane mai mari pentru lucru în teren/lumină puternică. */
export function SiteModeToggle({ compact = false }: { compact?: boolean }) {
  const enabled = useSiteMode();
  return (
    <button
      type="button"
      aria-pressed={enabled}
      onClick={() => setSiteMode(!enabled)}
      data-testid="site-mode-toggle"
      title={
        enabled
          ? 'Dezactivează Modul Șantier (revine la densitatea standard)'
          : 'Activează Modul Șantier (contrast ridicat și butoane mari pentru lumină puternică / touchscreen)'
      }
      className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-teal-700 ${
        enabled
          ? 'border-amber-600 bg-amber-400 text-stone-950 shadow-xs hover:bg-amber-300'
          : 'border-stone-200 bg-surface-subtle text-stone-700 hover:bg-stone-100'
      }`}
    >
      <span aria-hidden="true">🦺</span>
      <span className={compact ? 'hidden xl:inline' : ''}>Mod Șantier</span>
    </button>
  );
}
