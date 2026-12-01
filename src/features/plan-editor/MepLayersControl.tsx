'use client';

import { useState } from 'react';
import {
  LAYER_LABELS,
  type MepAnalysis,
  type ObjectLayer,
} from '@/domain';
import { Button } from '@/ui/Button';
import { IconLayers } from '@/ui/icons';

const ALL_LAYERS: readonly ObjectLayer[] = [
  'architecture',
  'furniture',
  'electrical',
  'thermal',
  'hvac',
  'plumbing',
];

export function MepLayersControl({
  hiddenLayers,
  onToggleLayer,
  showRoutes,
  onToggleRoutes,
  analysis,
  editable,
  onSyncBudget,
}: {
  hiddenLayers: ReadonlySet<ObjectLayer>;
  onToggleLayer: (layer: ObjectLayer) => void;
  showRoutes: boolean;
  onToggleRoutes: () => void;
  analysis: MepAnalysis;
  editable: boolean;
  onSyncBudget: () => void;
}) {
  const [open, setOpen] = useState(false);
  const warnings = analysis.diagnostics.filter((d) => d.severity === 'warning').length;
  const totalRouteM =
    analysis.totalsM.electrical +
    analysis.totalsM.thermal +
    analysis.totalsM.hvac +
    analysis.totalsM.plumbing;

  return (
    <div className="pointer-events-auto relative">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        data-testid="layers-toggle"
        className={`inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-[11px] font-medium shadow-sm backdrop-blur-md transition-colors ${
          open || showRoutes || hiddenLayers.size > 0
            ? 'border-teal-300 bg-teal-50/95 text-teal-900'
            : 'border-stone-200/90 bg-surface/92 text-stone-700 hover:bg-surface'
        }`}
      >
        <IconLayers size={12} />
        Straturi & Instalații
        {warnings > 0 ? (
          <span
            className="rounded-full bg-amber-600 px-1.5 py-0.2 text-[10px] font-semibold text-white"
            data-testid="mep-warning-badge"
          >
            {warnings}
          </span>
        ) : null}
      </button>

      {open ? (
        <div
          className="absolute right-0 mt-1.5 w-72 space-y-2.5 rounded-2xl border border-stone-200 bg-surface/98 p-3 text-xs shadow-xl backdrop-blur-md"
          data-testid="layers-popover"
        >
          <div className="space-y-1.5">
            <p className="text-[11px] font-semibold tracking-wide text-stone-500 uppercase">
              Vizibilitate straturi
            </p>
            <div className="flex flex-wrap gap-1">
              {ALL_LAYERS.map((layer) => {
                const visible = !hiddenLayers.has(layer);
                return (
                  <button
                    key={layer}
                    type="button"
                    aria-pressed={visible}
                    onClick={() => onToggleLayer(layer)}
                    data-testid={`layer-chip-${layer}`}
                    className={`rounded-full border px-2 py-0.5 text-[11px] font-medium transition-colors ${
                      visible
                        ? 'border-teal-600 bg-teal-50 text-teal-900'
                        : 'border-stone-200 bg-stone-100 text-stone-400 line-through'
                    }`}
                  >
                    {LAYER_LABELS[layer]}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1.5 border-t border-stone-200/80 pt-2">
            <label className="flex cursor-pointer items-center justify-between gap-2 text-[11px] font-medium text-stone-800">
              <span>Arată trasee instalații (2D)</span>
              <input
                type="checkbox"
                checked={showRoutes}
                onChange={onToggleRoutes}
                data-testid="mep-routes-toggle"
                className="h-3.5 w-3.5 accent-teal-700"
              />
            </label>
            <div className="grid grid-cols-2 gap-1 text-[11px] text-stone-600">
              <span className="rounded bg-amber-50 px-1.5 py-0.5 text-amber-900">
                Electric: <strong>{analysis.totalsM.electrical} ml</strong>
              </span>
              <span className="rounded bg-red-50 px-1.5 py-0.5 text-red-900">
                Termic: <strong>{analysis.totalsM.thermal} ml</strong>
              </span>
              <span className="rounded bg-sky-50 px-1.5 py-0.5 text-sky-900">
                HVAC: <strong>{analysis.totalsM.hvac} ml</strong>
              </span>
              <span className="rounded bg-blue-50 px-1.5 py-0.5 text-blue-900">
                Sanitar: <strong>{analysis.totalsM.plumbing} ml</strong>
              </span>
            </div>
            <p className="text-[10px] text-stone-500">
              Sarcină elec.: <strong>{analysis.estimatedElectricalKw} kW</strong> · Necesar termic:{' '}
              <strong>{analysis.estimatedThermalDemandW} W</strong> (instalat:{' '}
              <strong>{analysis.installedThermalW} W</strong>)
            </p>
            {editable && totalRouteM > 0 ? (
              <Button
                size="xs"
                variant="secondary"
                className="w-full"
                onClick={onSyncBudget}
                data-testid="mep-sync-budget"
              >
                Sincronizează trasee ({Math.round(totalRouteM * 10) / 10} ml) în Buget
              </Button>
            ) : null}
          </div>

          {analysis.diagnostics.length > 0 ? (
            <div className="space-y-1 border-t border-stone-200/80 pt-2">
              <p className="text-[11px] font-semibold tracking-wide text-stone-500 uppercase">
                Verificări instalații
              </p>
              <ul className="max-h-32 space-y-1 overflow-y-auto text-[11px]">
                {analysis.diagnostics.map((d, i) => (
                  <li
                    key={`${d.code}-${i}`}
                    className={`rounded-lg px-2 py-1 ${
                      d.severity === 'warning'
                        ? 'bg-amber-50 text-amber-950'
                        : 'bg-stone-100 text-stone-700'
                    }`}
                  >
                    {d.message}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
