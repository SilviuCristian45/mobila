'use client';

import { useMemo, useState } from 'react';
import { computeProjectCutList, projectCutListToCsv, type ProjectDocument } from '@/domain';
import { downloadBlob, downloadTextFile, safeFileStem } from '@/lib/download';
import { formatMoney } from '@/lib/format';
import { Button } from '@/ui/Button';
import { IconDownload } from '@/ui/icons';
import { Modal } from '@/ui/Modal';
import { buildCutLabelsHtml, type CutLabelPrintFormat } from './cutLabels';
import { NestingDiagram } from './NestingDiagram';

export function ProjectCutAtelierModal({
  doc,
  onClose,
}: {
  doc: ProjectDocument;
  onClose: () => void;
}) {
  const [exportingXlsx, setExportingXlsx] = useState(false);
  const currency = doc.settings.currency;
  const summary = useMemo(() => computeProjectCutList(doc), [doc]);

  const handleExportCsv = () => {
    const csv = projectCutListToCsv(doc.name, summary, currency);
    const stem = safeFileStem(doc.name, 'proiect');
    downloadTextFile(`${stem}-atelier-debitare.csv`, csv, 'text/csv;charset=utf-8');
  };

  const handleExportXlsx = async () => {
    setExportingXlsx(true);
    try {
      const { projectCutListXlsxBlob } = await import('./cutListXlsx');
      const blob = await projectCutListXlsxBlob(doc.name, summary, currency);
      const stem = safeFileStem(doc.name, 'proiect');
      downloadBlob(`${stem}-atelier-debitare.xlsx`, blob);
    } finally {
      setExportingXlsx(false);
    }
  };

  const handlePrintLabels = (format: CutLabelPrintFormat = 'a4') => {
    const html = buildCutLabelsHtml(
      doc.name,
      summary.panels.map((p) => ({
        code: p.labelCode,
        cabinetName: p.cabinetName,
        partName: p.part,
        material: p.material,
        lengthMm: p.lengthMm,
        widthMm: p.widthMm,
        cutLengthMm: p.cutLengthMm,
        cutWidthMm: p.cutWidthMm,
        thicknessMm: p.thicknessMm,
        qty: p.qty,
        grain: p.grain,
        grainGroup: p.grainGroup,
        edges: p.edges,
      })),
      format,
    );
    const win =
      typeof window !== 'undefined' ? window.open('', '_blank', 'noopener,noreferrer') : null;
    if (!win) {
      const stem = safeFileStem(doc.name, 'proiect');
      downloadTextFile(`${stem}-etichete-${format}.html`, html, 'text/html;charset=utf-8');
      return;
    }
    win.document.write(html);
    win.document.close();
  };

  return (
    <Modal
      title="Atelier Proiect — Debitare Multi-Corp DIY"
      description="Combină toate corpurile de mobilă la comandă din proiect pe aceleași coli de material pentru a reduce pierderile."
      onClose={onClose}
      maxWidthClass="max-w-5xl"
      testId="project-cut-atelier-modal"
    >
      {summary.cabinets.length === 0 ? (
        <div className="space-y-3 rounded-xl border border-stone-200 bg-surface-subtle p-4 text-sm text-stone-600">
          <p>
            Nu ai încă niciun corp de mobilă la comandă salvat în plan. Apasă{' '}
            <strong>„Plasează în plan”</strong> pe corpurile configurate, apoi revino aici pentru
            optimizarea comună pe coli.
          </p>
          <Button size="sm" onClick={onClose}>
            Închide
          </Button>
        </div>
      ) : (
        <div className="space-y-4 text-xs">
          {/* KPI Strip */}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded-xl border border-stone-200 bg-surface-subtle p-2.5">
              <p className="text-[10px] font-medium text-stone-500 uppercase">Corpuri incluse</p>
              <p className="mt-0.5 text-base font-bold tabular-nums text-stone-900">
                {summary.cabinets.length}
              </p>
              <p className="text-[10px] text-stone-500">
                {summary.panels.reduce((s, p) => s + p.qty, 0)} plăci totale
              </p>
            </div>
            <div className="rounded-xl border border-teal-200 bg-teal-50/70 p-2.5">
              <p className="text-[10px] font-medium text-teal-800 uppercase">Coli optimizate</p>
              <p
                className="mt-0.5 text-base font-bold tabular-nums text-teal-950"
                data-testid="atelier-sheets-needed"
              >
                {summary.sheetsNeeded}{' '}
                <span className="text-xs font-medium">
                  ({summary.nesting.overallUtilizationPct}%)
                </span>
              </p>
              <p className="text-[10px] font-medium text-teal-800">
                {summary.sheetsSaved > 0
                  ? `Economisești ${summary.sheetsSaved} ${summary.sheetsSaved === 1 ? 'coală' : 'coli'}!`
                  : `vs. ${summary.individualSheetsTotal} separat`}
              </p>
            </div>
            <div className="rounded-xl border border-stone-200 bg-surface-subtle p-2.5">
              <p className="text-[10px] font-medium text-stone-500 uppercase">Cant ABS cumulat</p>
              <p className="mt-0.5 text-base font-bold tabular-nums text-stone-900">
                {summary.edgeBandMl} ml
              </p>
              <p className="text-[10px] text-stone-500">
                0.4 mm: {summary.edgeBand04Ml} · 2 mm: {summary.edgeBand2Ml}
              </p>
            </div>
            <div className="rounded-xl border border-stone-200 bg-surface-subtle p-2.5">
              <p className="text-[10px] font-medium text-stone-500 uppercase">Cost total (demo)</p>
              <p className="mt-0.5 text-base font-bold tabular-nums text-stone-900">
                {formatMoney(summary.cost.totalMinor, currency)}
              </p>
              <p className="text-[10px] text-stone-500">Plăci + cant + CNC + feronerie</p>
            </div>
          </div>

          {/* Acțiuni export & etichete */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-stone-200 bg-surface-subtle p-2.5">
            <div className="flex flex-wrap gap-1.5">
              <Button
                size="xs"
                variant="primary"
                onClick={() => handlePrintLabels('a4')}
                data-testid="atelier-print-labels"
              >
                Etichete Piese (A4)
              </Button>
              <Button
                size="xs"
                variant="secondary"
                onClick={() => handlePrintLabels('thermal')}
                data-testid="atelier-print-labels-thermal"
                title="Format 100×50 mm, o etichetă pe pagină, pentru imprimante termice Zebra / Brother / Xprinter"
              >
                Etichete Termice (100×50)
              </Button>
              <Button
                size="xs"
                variant="secondary"
                onClick={handleExportCsv}
                data-testid="atelier-export-csv"
              >
                <IconDownload size={12} />
                Export CSV Multi-Corp
              </Button>
              <Button
                size="xs"
                variant="secondary"
                disabled={exportingXlsx}
                onClick={() => void handleExportXlsx()}
                data-testid="atelier-export-xlsx"
              >
                <IconDownload size={12} />
                {exportingXlsx ? 'Export…' : 'Export Excel (.xlsx)'}
              </Button>
            </div>
            <Button size="xs" variant="ghost" onClick={onClose}>
              Închide
            </Button>
          </div>

          {/* Diagrama 2D de croiere comună */}
          <div className="space-y-1.5">
            <p className="text-[11px] font-semibold tracking-wide text-stone-500 uppercase">
              Diagramă 2D comună de croiere pe coli
            </p>
            <NestingDiagram nesting={summary.nesting} />
          </div>

          {/* Listă corpuri & tabel piese */}
          <div className="grid gap-3 md:grid-cols-2">
            <div className="space-y-1.5">
              <p className="text-[11px] font-semibold tracking-wide text-stone-500 uppercase">
                Corpuri incluse ({summary.cabinets.length})
              </p>
              <ul className="max-h-48 space-y-1 overflow-y-auto">
                {summary.cabinets.map((c) => (
                  <li
                    key={c.objectId}
                    className="flex items-center justify-between gap-2 rounded-lg border border-stone-200/80 bg-surface-subtle px-2.5 py-1.5"
                  >
                    <div className="min-w-0">
                      <span className="mr-1.5 rounded bg-stone-800 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-white">
                        {c.code}
                      </span>
                      <span className="font-semibold text-stone-900">{c.name}</span>
                      <p className="text-[10px] text-stone-500">
                        {c.levelName} · {c.sizeMm.widthMm}×{c.sizeMm.depthMm}×{c.sizeMm.heightMm} mm
                        · {c.panelCount} piese
                      </p>
                    </div>
                    <span className="shrink-0 font-semibold tabular-nums text-stone-900">
                      {formatMoney(c.costMinor, currency)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="space-y-1.5">
              <p className="text-[11px] font-semibold tracking-wide text-stone-500 uppercase">
                Feronerie cumulată de comandat ({summary.hardware.length} tipuri)
              </p>
              <ul className="max-h-48 space-y-1 overflow-y-auto">
                {summary.hardware.map((h) => (
                  <li
                    key={h.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-stone-200/80 bg-surface-subtle px-2.5 py-1.5"
                  >
                    <span className="truncate text-stone-700">
                      {h.name}{' '}
                      <strong className="tabular-nums text-stone-900">
                        ({h.qty} {h.unit})
                      </strong>
                    </span>
                    <span className="shrink-0 font-medium tabular-nums text-stone-900">
                      {formatMoney(h.totalMinor, currency)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}
