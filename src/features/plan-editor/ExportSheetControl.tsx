'use client';

import { useState } from 'react';
import { buildPlanDxf, type GeometryModel, type ProjectDocument } from '@/domain';
import { downloadTextFile, safeFileStem } from '@/lib/download';
import { Button } from '@/ui/Button';
import { IconDownload } from '@/ui/icons';
import { buildDiyDossierHtml } from './diyDossier';
import {
  buildArchitecturalSheetSvg,
  buildVerticalSectionSvg,
  DISCIPLINE_LABELS,
  WALL_HATCH_LABELS,
  type SheetDiscipline,
  type WallHatchPattern,
  type WallRenderOptions,
} from './exportSheet';

const DISCIPLINES: readonly SheetDiscipline[] = [
  'architecture',
  'electrical',
  'thermal_plumbing',
  'furniture',
];

/** Control pentru exportul planșelor 2D cotate (SVG / Print PDF) pe specialități (Arhitectură, Electric, Termic/Sanitar, Mobilare). */
export function ExportSheetControl({
  doc,
  geometry,
  levelId,
  wallRender,
}: {
  doc: ProjectDocument;
  geometry: GeometryModel;
  levelId: string;
  wallRender?: WallRenderOptions;
}) {
  const [open, setOpen] = useState(false);
  const [discipline, setDiscipline] = useState<SheetDiscipline>('architecture');
  const [scale, setScale] = useState<50 | 100>(50);
  const [hatchPattern, setHatchPattern] = useState<WallHatchPattern>(
    wallRender?.hatchPattern && wallRender.hatchPattern !== 'none'
      ? wallRender.hatchPattern
      : 'diagonal',
  );
  const [hollowInteriorWalls, setHollowInteriorWalls] = useState<boolean>(
    wallRender?.hollowInteriorWalls ?? true,
  );

  const generate = () =>
    buildArchitecturalSheetSvg(doc, geometry, {
      levelId,
      discipline,
      scale,
      wallRender: { hatchPattern, hollowInteriorWalls },
    });

  const handleDownloadSvg = () => {
    const svg = generate();
    const stem = safeFileStem(doc.name, 'proiect');
    const levelSlug = safeFileStem(doc.levels[levelId]?.name ?? levelId, levelId);
    downloadTextFile(`${stem}-${levelSlug}-${discipline}-1-${scale}.svg`, svg, 'image/svg+xml');
    setOpen(false);
  };

  const handlePrintPdf = () => {
    const svg = generate();
    const win =
      typeof window !== 'undefined' ? window.open('', '_blank', 'noopener,noreferrer') : null;
    if (!win) {
      handleDownloadSvg();
      return;
    }
    win.document.write(
      `<!doctype html><html lang="ro"><head><meta charset="utf-8"/><title>${doc.name} — ${DISCIPLINE_LABELS[discipline]}</title>` +
        `<style>@page{size:A3 landscape;margin:6mm}body{margin:0;display:flex;align-items:center;justify-content:center;background:#fff}svg{max-width:100%;height:auto}</style>` +
        `</head><body>${svg}<script>window.onload=function(){window.print();}</script></body></html>`,
    );
    win.document.close();
    setOpen(false);
  };

  const handleDownloadDxf = () => {
    const dxf = buildPlanDxf(doc, geometry, levelId);
    const stem = safeFileStem(doc.name, 'proiect');
    const levelSlug = safeFileStem(doc.levels[levelId]?.name ?? levelId, levelId);
    downloadTextFile(`${stem}-${levelSlug}.dxf`, dxf, 'application/dxf');
    setOpen(false);
  };

  const handleDownloadSection = () => {
    const svg = buildVerticalSectionSvg(doc, geometry);
    const stem = safeFileStem(doc.name, 'proiect');
    downloadTextFile(`${stem}-sectiune-AA.svg`, svg, 'image/svg+xml');
    setOpen(false);
  };

  const handlePrintDossier = () => {
    const html = buildDiyDossierHtml(doc, geometry);
    const win =
      typeof window !== 'undefined' ? window.open('', '_blank', 'noopener,noreferrer') : null;
    if (!win) {
      const stem = safeFileStem(doc.name, 'proiect');
      downloadTextFile(`${stem}-dosar-diy.html`, html, 'text/html;charset=utf-8');
      setOpen(false);
      return;
    }
    win.document.write(html);
    win.document.close();
    setOpen(false);
  };

  return (
    <div className="pointer-events-auto relative">
      <button
        type="button"
        aria-expanded={open}
        aria-label="Exportă planșă 2D"
        title="Exportă planșă 2D cotată (SVG, PDF, DXF, Dosar DIY)"
        onClick={() => setOpen((v) => !v)}
        data-testid="sheet-export-toggle"
        className={`inline-flex h-7 items-center gap-1 rounded-full border px-2.5 text-[11px] font-medium shadow-sm backdrop-blur-md transition-colors ${
          open
            ? 'border-teal-300 bg-teal-50/95 text-teal-900'
            : 'border-stone-200/90 bg-surface/92 text-stone-700 hover:bg-surface'
        }`}
      >
        <IconDownload size={12} />
        <span className="hidden 2xl:inline">Planșă 2D</span>
      </button>

      {open ? (
        <div
          className="absolute right-0 mt-1.5 w-64 space-y-2.5 rounded-2xl border border-stone-200 bg-surface/98 p-3 text-xs shadow-xl backdrop-blur-md"
          data-testid="sheet-export-popover"
        >
          <p className="text-[11px] font-semibold tracking-wide text-stone-500 uppercase">
            Export planșă cotată
          </p>

          <div className="space-y-1">
            <label
              htmlFor="sheet-discipline"
              className="block text-[11px] font-medium text-stone-700"
            >
              Specialitate
            </label>
            <select
              id="sheet-discipline"
              value={discipline}
              onChange={(e) => setDiscipline(e.target.value as SheetDiscipline)}
              data-testid="sheet-discipline-select"
              className="w-full rounded-lg border border-stone-200 bg-surface-subtle px-2 py-1.5 text-xs text-stone-800"
            >
              {DISCIPLINES.map((d) => (
                <option key={d} value={d}>
                  {DISCIPLINE_LABELS[d]}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <span className="block text-[11px] font-medium text-stone-700">Scară de referință</span>
            <div className="grid grid-cols-2 gap-1.5">
              {([50, 100] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  aria-pressed={scale === s}
                  onClick={() => setScale(s)}
                  data-testid={`sheet-scale-${s}`}
                  className={`rounded-lg border px-2 py-1 text-xs font-medium transition-colors ${
                    scale === s
                      ? 'border-teal-600 bg-teal-50 text-teal-900'
                      : 'border-stone-200 bg-surface-subtle text-stone-600 hover:bg-stone-100'
                  }`}
                >
                  1:{s}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5 border-t border-stone-200/80 pt-2">
            <label htmlFor="sheet-hatch" className="block text-[11px] font-medium text-stone-700">
              Hașurare pereți (Plan construcție)
            </label>
            <select
              id="sheet-hatch"
              value={hatchPattern}
              onChange={(e) => setHatchPattern(e.target.value as WallHatchPattern)}
              data-testid="sheet-hatch-select"
              className="w-full rounded-lg border border-stone-200 bg-surface-subtle px-2 py-1.5 text-xs text-stone-800"
            >
              {(['none', 'diagonal', 'cross', 'masonry'] as const).map((p) => (
                <option key={p} value={p}>
                  {WALL_HATCH_LABELS[p]}
                </option>
              ))}
            </select>
            <label className="flex cursor-pointer items-center gap-2 text-[11px] text-stone-700">
              <input
                type="checkbox"
                checked={hollowInteriorWalls}
                onChange={(e) => setHollowInteriorWalls(e.target.checked)}
                data-testid="sheet-hollow-interior-toggle"
                className="rounded border-stone-300 text-teal-700 focus:ring-teal-600"
              />
              <span>Pereți interiori goi (contur alb)</span>
            </label>
          </div>

          <div className="grid grid-cols-2 gap-1.5 pt-0.5">
            <Button
              size="xs"
              variant="primary"
              onClick={handleDownloadSvg}
              data-testid="sheet-download-svg"
            >
              <IconDownload size={12} />
              SVG
            </Button>
            <Button
              size="xs"
              variant="secondary"
              onClick={handlePrintPdf}
              data-testid="sheet-print-pdf"
            >
              Print / PDF
            </Button>
          </div>

          <div className="space-y-1.5 border-t border-stone-200/80 pt-2">
            <p className="text-[10px] font-semibold tracking-wide text-stone-500 uppercase">
              CAD & Dosar Șantier DIY
            </p>
            <Button
              size="xs"
              variant="secondary"
              className="w-full"
              onClick={handleDownloadDxf}
              data-testid="sheet-download-dxf"
            >
              <IconDownload size={12} />
              Export CAD (.dxf pe straturi)
            </Button>
            <Button
              size="xs"
              variant="secondary"
              className="w-full"
              onClick={handleDownloadSection}
              data-testid="sheet-download-section"
            >
              <IconDownload size={12} />
              Secțiune Verticală A–A&apos; (SVG)
            </Button>
            <Button
              size="xs"
              variant="primary"
              className="w-full"
              onClick={handlePrintDossier}
              data-testid="sheet-print-dossier"
            >
              Dosar DIY complet (PDF)
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
