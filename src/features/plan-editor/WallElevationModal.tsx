'use client';

import { useMemo, useState } from 'react';
import {
  buildWallElevation,
  wallElevationToSvg,
  type GeometryModel,
  type ProjectDocument,
  type WallSide,
} from '@/domain';
import { downloadTextFile, safeFileStem } from '@/lib/download';
import { Button } from '@/ui/Button';
import { IconDownload } from '@/ui/icons';
import { Modal } from '@/ui/Modal';

export function WallElevationModal({
  doc,
  geometry,
  wallId,
  onClose,
}: {
  doc: ProjectDocument;
  geometry: GeometryModel;
  wallId: string;
  onClose: () => void;
}) {
  const [side, setSide] = useState<WallSide>('left');
  const [showTiles, setShowTiles] = useState(true);
  const [showDimensions, setShowDimensions] = useState(true);

  const elevation = useMemo(
    () => buildWallElevation(doc, geometry, wallId, side),
    [doc, geometry, wallId, side],
  );

  const svg = useMemo(
    () => (elevation ? wallElevationToSvg(elevation, { showTiles, showDimensions }) : ''),
    [elevation, showTiles, showDimensions],
  );

  if (!elevation) return null;

  const handleDownloadSvg = () => {
    const stem = safeFileStem(doc.name, 'proiect');
    downloadTextFile(`${stem}-elevatie-${wallId}-${side}.svg`, svg, 'image/svg+xml');
  };

  const handlePrint = () => {
    const win =
      typeof window !== 'undefined' ? window.open('', '_blank', 'noopener,noreferrer') : null;
    if (!win) {
      handleDownloadSvg();
      return;
    }
    win.document.write(
      `<!doctype html><html lang="ro"><head><meta charset="utf-8"/><title>Elevație perete — ${doc.name}</title>` +
        `<style>@page{size:A4 landscape;margin:8mm}body{margin:0;font-family:system-ui,sans-serif;background:#fff;padding:12px}svg{max-width:100%;height:auto}</style>` +
        `</head><body>${svg}<script>window.onload=function(){window.print();}</script></body></html>`,
    );
    win.document.close();
  };

  return (
    <Modal
      title={`Elevație perete 2D${elevation.roomName ? ` — ${elevation.roomName}` : ''}`}
      onClose={onClose}
      maxWidthClass="max-w-5xl"
      testId="wall-elevation-modal"
    >
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-stone-200 bg-surface-subtle p-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-medium text-stone-600">Față perete:</span>
            {(['left', 'right'] as const).map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={side === s}
                onClick={() => setSide(s)}
                data-testid={`elevation-side-${s}`}
                className={`rounded-lg border px-2.5 py-1 font-medium transition-colors ${
                  side === s
                    ? 'border-teal-600 bg-teal-50 text-teal-900'
                    : 'border-stone-200 bg-surface text-stone-600 hover:bg-stone-100'
                }`}
              >
                {s === 'left' ? 'Fața stângă' : 'Fața dreaptă'}
              </button>
            ))}
            <label className="ml-2 inline-flex cursor-pointer items-center gap-1.5 text-stone-700">
              <input
                type="checkbox"
                checked={showTiles}
                onChange={(e) => setShowTiles(e.target.checked)}
                className="accent-teal-700"
              />
              Stereotomie plăci
            </label>
            <label className="ml-2 inline-flex cursor-pointer items-center gap-1.5 text-stone-700">
              <input
                type="checkbox"
                checked={showDimensions}
                onChange={(e) => setShowDimensions(e.target.checked)}
                className="accent-teal-700"
              />
              Cote mm
            </label>
          </div>
          <div className="flex items-center gap-1.5">
            <Button
              size="xs"
              variant="secondary"
              onClick={handleDownloadSvg}
              data-testid="elevation-download-svg"
            >
              <IconDownload size={12} />
              SVG
            </Button>
            <Button size="xs" variant="primary" onClick={handlePrint} data-testid="elevation-print">
              Print / PDF
            </Button>
            <Button size="xs" variant="ghost" onClick={onClose}>
              Închide
            </Button>
          </div>
        </div>

        {/* Previzualizare SVG elevație */}
        <div
          className="overflow-auto rounded-xl border border-stone-200 bg-white p-2"
          data-testid="elevation-svg-host"
          dangerouslySetInnerHTML={{ __html: svg }}
        />

        {/* Tabel DIY cu cotele exacte de montaj (prize, mobilier, obiecte) */}
        <div className="space-y-1.5">
          <p className="text-[11px] font-semibold tracking-wide text-stone-500 uppercase">
            Cote de montaj DIY pe această față ({elevation.objects.length} elemente)
          </p>
          {elevation.objects.length === 0 ? (
            <p className="rounded-lg border border-stone-200 bg-surface-subtle p-2.5 text-xs text-stone-500">
              Niciun obiect (mobilier, priză, calorifer) în apropierea acestei fețe. Încearcă și
              cealaltă față a peretelui.
            </p>
          ) : (
            <div className="max-h-40 overflow-y-auto rounded-lg border border-stone-200">
              <table className="w-full text-left text-xs">
                <thead className="bg-stone-100 text-[10px] text-stone-600 uppercase">
                  <tr>
                    <th className="px-2.5 py-1.5">Element</th>
                    <th className="px-2 py-1.5 text-right">Centru X (stânga)</th>
                    <th className="px-2 py-1.5 text-right">Înălțime bază H</th>
                    <th className="px-2 py-1.5 text-right">Dimensiuni (L×H)</th>
                  </tr>
                </thead>
                <tbody>
                  {elevation.objects.map((o) => (
                    <tr key={o.id} className="border-t border-stone-200/70">
                      <td className="px-2.5 py-1.5 font-medium text-stone-800">{o.name}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums text-teal-800">
                        {o.xCenterMm} mm
                      </td>
                      <td className="px-2 py-1.5 text-right tabular-nums text-stone-800">
                        {o.yBottomMm} mm
                      </td>
                      <td className="px-2 py-1.5 text-right tabular-nums text-stone-600">
                        {o.widthMm} × {o.heightMm} mm
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}
