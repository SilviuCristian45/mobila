'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { addObject, suggestPlacement, type CatalogItem } from '@/domain';
import { BUILTIN_ITEMS, searchCatalog } from '@/catalog';
import { formatLength } from '@/lib/format';
import { newId } from '@/lib/ids';
import { selectGeometry } from '@/state/selectors';
import type { ProjectSession, SessionState } from '@/state/session';
import { IconSearch, IconX } from '@/ui/icons';
import { exportBackupFile } from './SessionBanners';

export type PaletteMode = '2d' | 'split' | 'exterior' | 'custom' | '3d' | 'budget';

export interface CommandPaletteActions {
  onSwitchMode?: (mode: PaletteMode) => void;
  onOpenSide?: (side: 'catalog' | 'materials') => void;
  onSelectObject?: (id: string) => void;
}

interface PaletteEntry {
  id: string;
  group: 'Moduri' | 'Acțiuni' | 'Catalog obiecte';
  title: string;
  subtitle?: string;
  shortcut?: string;
  run: () => void;
}

const MODE_ENTRIES: ReadonlyArray<{
  mode: PaletteMode;
  title: string;
  subtitle: string;
}> = [
  { mode: '2d', title: 'Plan 2D', subtitle: 'Editează camere, pereți, uși și mobilier' },
  {
    mode: 'split',
    title: '2D + 3D (Split View)',
    subtitle: 'Plan 2D și previzualizare 3D simultan',
  },
  {
    mode: 'exterior',
    title: 'Build Exterior',
    subtitle: 'Curte, garaj, terasă, garduri și acoperișuri',
  },
  {
    mode: 'custom',
    title: 'Mobilă la comandă',
    subtitle: 'Configurator parametric + fișă de debitare',
  },
  {
    mode: '3d',
    title: 'Vizualizare 3D',
    subtitle: 'Scenă 3D, soare, plimbare și export GLB/OBJ/STL',
  },
  {
    mode: 'budget',
    title: 'Buget & Shopping Tracker',
    subtitle: 'Deviz estimativ, Excel/CSV și listă cumpărături',
  },
];

/**
 * Command Palette rapidă (Ctrl+K / Cmd+K) pentru a naviga între moduri, rula acțiuni
 * sau insera instant orice obiect din catalog fără să cauți prin tab-uri.
 */
export function CommandPalette({
  onClose,
  session,
  state,
  actions,
}: {
  onClose: () => void;
  session: ProjectSession;
  state: SessionState;
  actions?: CommandPaletteActions;
}) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const editable = !state.readOnly && !state.conflict && state.status !== 'closed';
  const unit = state.doc.settings.displayUnit;

  useEffect(() => {
    const t = window.setTimeout(() => inputRef.current?.focus(), 0);
    return () => window.clearTimeout(t);
  }, []);

  const entries = useMemo<PaletteEntry[]>(() => {
    const q = query.trim().toLowerCase();
    const out: PaletteEntry[] = [];

    if (actions?.onSwitchMode) {
      for (const m of MODE_ENTRIES) {
        if (!q || m.title.toLowerCase().includes(q) || m.subtitle.toLowerCase().includes(q)) {
          out.push({
            id: `mode:${m.mode}`,
            group: 'Moduri',
            title: m.title,
            subtitle: m.subtitle,
            run: () => actions.onSwitchMode!(m.mode),
          });
        }
      }
    }

    const quickActions: PaletteEntry[] = [
      ...(actions?.onOpenSide
        ? [
            {
              id: 'action:catalog',
              group: 'Acțiuni' as const,
              title: 'Deschide Catalogul de obiecte',
              subtitle: 'Mobilier, uși, ferestre și instalații MEP',
              run: () => actions.onOpenSide!('catalog'),
            },
            {
              id: 'action:materials',
              group: 'Acțiuni' as const,
              title: 'Deschide Materiale & Finisaje',
              subtitle: 'Parchet, gresie, vopsea, decoruri PAL/MDF',
              run: () => actions.onOpenSide!('materials'),
            },
          ]
        : []),
      ...(state.canUndo
        ? [
            {
              id: 'action:undo',
              group: 'Acțiuni' as const,
              title: state.undoLabel
                ? `Anulează: ${state.undoLabel}`
                : 'Anulează ultima modificare',
              shortcut: 'Ctrl+Z',
              run: () => session.undo(),
            },
          ]
        : []),
      ...(state.canRedo
        ? [
            {
              id: 'action:redo',
              group: 'Acțiuni' as const,
              title: state.redoLabel ? `Refă: ${state.redoLabel}` : 'Refă modificarea',
              shortcut: 'Ctrl+Shift+Z',
              run: () => session.redo(),
            },
          ]
        : []),
      {
        id: 'action:save',
        group: 'Acțiuni',
        title: 'Salvează acum proiectul',
        shortcut: 'Ctrl+S',
        run: () => {
          void session.flush();
        },
      },
      {
        id: 'action:export-backup',
        group: 'Acțiuni',
        title: 'Exportă copie de siguranță (.roomcraft.json)',
        run: () => exportBackupFile(session),
      },
    ];

    for (const a of quickActions) {
      if (
        !q ||
        a.title.toLowerCase().includes(q) ||
        (a.subtitle?.toLowerCase().includes(q) ?? false)
      ) {
        out.push(a);
      }
    }

    if (editable) {
      const matchedItems: readonly CatalogItem[] = q
        ? searchCatalog(q, null, BUILTIN_ITEMS).slice(0, 12)
        : BUILTIN_ITEMS.slice(0, 6);
      for (const item of matchedItems) {
        out.push({
          id: `item:${item.id}`,
          group: 'Catalog obiecte',
          title: `Adaugă ${item.name.ro}`,
          subtitle: `${formatLength(item.defaultSize.widthMm, unit)} × ${formatLength(item.defaultSize.depthMm, unit)} × ${formatLength(item.defaultSize.heightMm, unit)}`,
          run: () => {
            let created: string | null = null;
            const res = session.apply(`Adaugă „${item.name.ro}”`, (d) => {
              const levelId = Object.keys(d.levels)[0];
              const place = suggestPlacement(
                d,
                d.catalogSnapshot.items[item.id] ?? item,
                undefined,
                selectGeometry(d),
                levelId,
              );
              const r = addObject(d, item, { ...place, levelId }, newId);
              if (!r.ok) return r;
              created = r.value.objectId;
              return { ok: true, value: r.value.doc };
            });
            if (res.ok && created) actions?.onSelectObject?.(created);
          },
        });
      }
    }

    return out;
  }, [
    query,
    actions,
    state.canUndo,
    state.undoLabel,
    state.canRedo,
    state.redoLabel,
    session,
    editable,
    unit,
  ]);

  const clampedIndex = entries.length > 0 ? Math.min(activeIndex, entries.length - 1) : 0;

  const execute = (entry: PaletteEntry | undefined) => {
    if (!entry) return;
    onClose();
    entry.run();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-stone-950/40 px-4 pt-[12vh] backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Căutare rapidă și comenzi"
      data-testid="command-palette"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-stone-200 bg-surface shadow-2xl">
        <div className="flex items-center gap-2 border-b border-stone-200 px-3.5 py-2.5">
          <IconSearch size={16} className="shrink-0 text-stone-400" />
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                onClose();
              } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActiveIndex((i) => (entries.length > 0 ? (i + 1) % entries.length : 0));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActiveIndex((i) =>
                  entries.length > 0 ? (i - 1 + entries.length) % entries.length : 0,
                );
              } else if (e.key === 'Enter') {
                e.preventDefault();
                execute(entries[clampedIndex]);
              }
            }}
            placeholder="Caută un obiect (ex. canapea, priză), mod sau acțiune…"
            aria-label="Caută comenzi sau obiecte din catalog"
            data-testid="command-palette-input"
            className="w-full bg-transparent text-sm text-stone-900 placeholder:text-stone-400 focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Închide căutarea rapidă"
            className="rounded-md p-1 text-stone-400 hover:bg-stone-100 hover:text-stone-800"
          >
            <IconX size={15} />
          </button>
        </div>

        <div className="studio-scroll max-h-80 overflow-y-auto p-2" role="listbox">
          {entries.length === 0 ? (
            <p className="px-3 py-6 text-center text-xs text-stone-500">
              Niciun rezultat pentru „{query}”.
            </p>
          ) : (
            entries.map((entry, idx) => {
              const prevGroup = idx > 0 ? entries[idx - 1]!.group : null;
              const isSelected = idx === clampedIndex;
              return (
                <div key={entry.id}>
                  {entry.group !== prevGroup ? (
                    <p className="px-2.5 pt-2 pb-1 text-[10px] font-semibold tracking-wider text-stone-400 uppercase">
                      {entry.group}
                    </p>
                  ) : null}
                  <button
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => execute(entry)}
                    data-testid={`palette-item-${entry.id}`}
                    className={`flex w-full items-center justify-between gap-3 rounded-xl px-2.5 py-2 text-left text-xs transition-colors ${
                      isSelected ? 'bg-teal-50 text-teal-950' : 'text-stone-700 hover:bg-stone-100'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium">{entry.title}</p>
                      {entry.subtitle ? (
                        <p className="truncate text-[11px] text-stone-500">{entry.subtitle}</p>
                      ) : null}
                    </div>
                    {entry.shortcut ? (
                      <kbd className="shrink-0 rounded border border-stone-200 bg-surface-subtle px-1.5 py-0.5 font-mono text-[10px] text-stone-500">
                        {entry.shortcut}
                      </kbd>
                    ) : null}
                  </button>
                </div>
              );
            })
          )}
        </div>

        <div className="flex items-center justify-between border-t border-stone-200/80 bg-surface-subtle px-3.5 py-1.5 text-[10px] text-stone-500">
          <span>↑↓ navighează · Enter execută · Esc închide</span>
          <span>RoomCraft Quick Search</span>
        </div>
      </div>
    </div>
  );
}
