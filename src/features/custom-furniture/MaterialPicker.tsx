'use client';

import { useMemo, useState } from 'react';
import {
  FURNITURE_FAMILY_LABELS,
  FURNITURE_MATERIAL_FAMILIES,
  FURNITURE_MATERIAL_SPECS,
  getMaterialPricePerM2Minor,
  resolveLook,
  type FurnitureMaterialFamily,
  type FurnitureMaterialSpec,
} from '@/domain';
import { BUILTIN_MATERIALS, swatchDataUrl } from '@/materials';
import { formatMoney } from '@/lib/format';
import { IconSearch } from '@/ui/icons';

const BUILTIN_BY_ID = new Map(BUILTIN_MATERIALS.map((m) => [m.id, m]));

function MaterialThumb({ spec }: { spec: FurnitureMaterialSpec }) {
  const src = useMemo(() => {
    const fin = BUILTIN_BY_ID.get(spec.id);
    if (fin) return swatchDataUrl(resolveLook(fin));
    return null;
  }, [spec.id]);

  if (src) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- miniatură locală BMP în data-URL
      <img
        src={src}
        width={30}
        height={30}
        alt={spec.name}
        className="h-7 w-7 shrink-0 rounded-md border border-stone-200 object-cover"
      />
    );
  }

  return (
    <span
      className="h-7 w-7 shrink-0 rounded-md border border-stone-200"
      style={{
        backgroundColor: spec.appearance.baseColorHex,
        opacity: spec.appearance.opacity,
      }}
      aria-hidden="true"
    />
  );
}

/**
 * Selector de materiale reale de mobilier: filtrare pe familii (PAL, MDF, Lemn masiv, Placaj,
 * PFL/HDF, Blaturi, Sticlă, Metal), căutare, selecție grosime reală și preț orientativ per m².
 */
export function MaterialPicker({
  selectedMaterialId,
  selectedThicknessMm,
  currency,
  disabled = false,
  initialFamily = 'all',
  onSelectMaterial,
  onSelectThickness,
}: {
  selectedMaterialId: string;
  selectedThicknessMm?: number;
  currency: string;
  disabled?: boolean;
  initialFamily?: FurnitureMaterialFamily | 'all';
  onSelectMaterial: (spec: FurnitureMaterialSpec) => void;
  onSelectThickness?: (thicknessMm: number) => void;
}) {
  const [family, setFamily] = useState<FurnitureMaterialFamily | 'all'>(initialFamily);
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim();
    return FURNITURE_MATERIAL_SPECS.filter((m) => {
      if (family !== 'all' && m.family !== family) return false;
      if (!q) return true;
      const hay = `${m.name} ${m.subfamily} ${FURNITURE_FAMILY_LABELS[m.family]}`
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [family, query]);

  const currentSpec = useMemo(
    () => FURNITURE_MATERIAL_SPECS.find((m) => m.id === selectedMaterialId) ?? null,
    [selectedMaterialId],
  );

  return (
    <div className="space-y-2.5" data-testid="furniture-material-picker">
      {/* Căutare material */}
      <div className="relative">
        <IconSearch
          size={13}
          className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-stone-400"
        />
        <input
          type="search"
          aria-label="Caută material mobilier"
          placeholder="Caută (ex. Stejar, MDF lucios, Nuc, Sticlă)…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          data-testid="material-search-input"
          className="min-h-8 w-full rounded-lg border border-stone-200 bg-surface-subtle py-1 pr-2.5 pl-7 text-xs text-stone-900 placeholder:text-stone-400 focus-visible:border-teal-600 focus-visible:bg-surface focus-visible:outline-2 focus-visible:outline-teal-700"
        />
      </div>

      {/* Filtre pe familii reale de materiale */}
      <div role="group" aria-label="Familii materiale mobilier" className="flex flex-wrap gap-1">
        <button
          type="button"
          onClick={() => setFamily('all')}
          data-testid="mat-family-all"
          aria-pressed={family === 'all'}
          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold transition-colors ${
            family === 'all'
              ? 'bg-teal-700 text-white'
              : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
          }`}
        >
          Toate ({FURNITURE_MATERIAL_SPECS.length})
        </button>
        {FURNITURE_MATERIAL_FAMILIES.map((fam) => (
          <button
            key={fam}
            type="button"
            onClick={() => setFamily(fam)}
            data-testid={`mat-family-${fam}`}
            aria-pressed={family === fam}
            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold transition-colors ${
              family === fam
                ? 'bg-teal-700 text-white'
                : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
            }`}
          >
            {FURNITURE_FAMILY_LABELS[fam]}
          </button>
        ))}
      </div>

      {/* Selector grosime reală pentru materialul activ */}
      {currentSpec && onSelectThickness ? (
        <div className="rounded-lg border border-stone-200 bg-surface-subtle p-2">
          <p className="mb-1.5 text-[10px] font-semibold tracking-wider text-stone-500 uppercase">
            Grosime placă ({currentSpec.name})
          </p>
          <div className="flex flex-wrap gap-1">
            {currentSpec.thicknessOptionsMm.map((t) => {
              const active = (selectedThicknessMm ?? currentSpec.defaultThicknessMm) === t;
              const price = getMaterialPricePerM2Minor(currentSpec, t);
              return (
                <button
                  key={t}
                  type="button"
                  disabled={disabled}
                  onClick={() => onSelectThickness(t)}
                  data-testid={`mat-thickness-${t}`}
                  aria-pressed={active}
                  className={`rounded-md border px-2 py-1 text-[11px] font-medium tabular-nums transition-colors ${
                    active
                      ? 'border-teal-700 bg-teal-50 text-teal-950'
                      : 'border-stone-200 bg-surface text-stone-700 hover:border-stone-300'
                  }`}
                >
                  {t} mm · {formatMoney(price, currency)}/m²
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      {/* Lista de decoruri filtrate */}
      <ul className="max-h-72 space-y-1 overflow-y-auto pr-0.5">
        {filtered.length === 0 ? (
          <li className="rounded-lg border border-dashed border-stone-200 p-3 text-center text-xs text-stone-500">
            Niciun material nu corespunde filtrului.
          </li>
        ) : (
          filtered.map((spec) => {
            const active = selectedMaterialId === spec.id;
            const t = active && selectedThicknessMm ? selectedThicknessMm : spec.defaultThicknessMm;
            const price = getMaterialPricePerM2Minor(spec, t);
            return (
              <li key={spec.id}>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => onSelectMaterial(spec)}
                  data-testid={`custom-mat-${spec.id}`}
                  aria-pressed={active}
                  className={`flex w-full items-center gap-2 rounded-xl border p-1.5 text-left transition-colors ${
                    active
                      ? 'border-teal-700 bg-teal-50 text-teal-950 shadow-2xs'
                      : 'border-stone-200 bg-surface-subtle text-stone-800 hover:border-stone-300 hover:bg-surface'
                  }`}
                >
                  <MaterialThumb spec={spec} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-medium">{spec.name}</p>
                    <p className="truncate text-[10px] text-stone-500">
                      {FURNITURE_FAMILY_LABELS[spec.family]} · {spec.subfamily} ·{' '}
                      {spec.thicknessOptionsMm.join('/')} mm
                    </p>
                  </div>
                  <span className="shrink-0 text-right text-[10px] font-semibold tabular-nums text-stone-700">
                    {formatMoney(price, currency)}
                    <span className="block text-[9px] font-normal text-stone-400">/m²</span>
                  </span>
                </button>
              </li>
            );
          })
        )}
      </ul>
    </div>
  );
}
