'use client';

import { useState } from 'react';
import {
  FURNITURE_MATERIAL_SPECS,
  drillingMapToCncDxf,
  type AssemblyDrillingMap,
  type CustomAssembly,
  type CutListSummary,
  type SiteMeasurement,
  type WorkshopDfmReport,
  type WorkshopOffcut,
  type WorkshopSettings,
} from '@/domain';
import { downloadTextFile, safeFileStem } from '@/lib/download';
import { formatMoney } from '@/lib/format';
import { Button } from '@/ui/Button';
import { IconDownload, IconPlus, IconTrash } from '@/ui/icons';
import {
  buildAssemblyGuideHtml,
  buildClientOfferHtml,
  buildClientReadOnlyHtml,
  buildDrillingSheetHtml,
} from './clientOffer';

interface SavedCustomModule {
  id: string;
  name: string;
  savedAt: string;
  assembly: CustomAssembly;
}

const MY_MODULES_KEY = 'rc:my-custom-modules';
const SITE_STAGES = [
  ['cut', '1. Debitat pe circular'],
  ['edge', '2. Căntuit ABS'],
  ['drill', '3. Găurit Sistem 32 / CNC'],
  ['deliver', '4. Livrat pe șantier'],
  ['mount', '5. Montat & Reglat'],
] as const;

function openPrintHtml(html: string, fallbackFile: string) {
  const win =
    typeof window !== 'undefined' ? window.open('', '_blank', 'noopener,noreferrer') : null;
  if (!win) {
    downloadTextFile(fallbackFile, html, 'text/html;charset=utf-8');
    return;
  }
  win.document.write(html);
  win.document.close();
}

export function AtelierProPanel({
  pieceName,
  assembly,
  cutList,
  dfm,
  drillingMap,
  currency,
  onUpdateWorkshop,
  onUpdateOffcuts,
  onUpdateSiteMeasure,
  onApplySiteSize,
  onLoadSpecialTemplate,
  onLoadWallKitchen,
  onLoadSavedModule,
  defaultWallLengthMm = 3000,
  genId,
}: {
  pieceName: string;
  assembly: CustomAssembly;
  cutList: CutListSummary;
  dfm: WorkshopDfmReport;
  drillingMap: AssemblyDrillingMap;
  currency: string;
  onUpdateWorkshop: (patch: Partial<WorkshopSettings>) => void;
  onUpdateOffcuts: (next: WorkshopOffcut[]) => void;
  onUpdateSiteMeasure: (next: SiteMeasurement) => void;
  onApplySiteSize: (widthMm: number, heightMm: number) => void;
  onLoadSpecialTemplate: (templateId: 'custom-appliance-tower' | 'custom-understairs') => void;
  onLoadWallKitchen: (wallLengthMm: number) => void;
  onLoadSavedModule: (name: string, asm: CustomAssembly) => void;
  defaultWallLengthMm?: number;
  genId: () => string;
}) {
  const ws = assembly.workshop ?? {};
  const offcuts = assembly.offcuts ?? [];
  const site: SiteMeasurement = assembly.siteMeasure ?? {
    widthTopMm: assembly.size.widthMm,
    widthMidMm: assembly.size.widthMm,
    widthBotMm: assembly.size.widthMm,
    heightLeftMm: assembly.size.heightMm,
    heightMidMm: assembly.size.heightMm,
    heightRightMm: assembly.size.heightMm,
    depthLeftMm: assembly.size.depthMm,
    depthRightMm: assembly.size.depthMm,
    cornerAngleDeg: 90,
    plinthHeightMm: 0,
    plinthDepthMm: 0,
  };

  const [ocMatId, setOcMatId] = useState(assembly.defaults.bodyMaterialId);
  const [ocThick, setOcThick] = useState(18);
  const [ocLen, setOcLen] = useState(1400);
  const [ocWid, setOcWid] = useState(900);
  const [ocQty, setOcQty] = useState(1);
  const [kitchenWallMm, setKitchenWallMm] = useState(
    Math.max(1200, Math.min(6000, defaultWallLengthMm)),
  );
  const [savedModules, setSavedModules] = useState<SavedCustomModule[]>(() => {
    try {
      const raw = localStorage.getItem(MY_MODULES_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  const [siteChecklist, setSiteChecklist] = useState<Record<string, boolean>>(() => {
    try {
      const raw = localStorage.getItem(`rc:site-check:${pieceName}`);
      return raw ? (JSON.parse(raw) as Record<string, boolean>) : {};
    } catch {
      return {};
    }
  });

  const persistModules = (next: SavedCustomModule[]) => {
    setSavedModules(next);
    try {
      localStorage.setItem(MY_MODULES_KEY, JSON.stringify(next));
    } catch {
      /* fără stocare */
    }
  };

  const toggleSiteStage = (key: string) => {
    const next = { ...siteChecklist, [key]: !siteChecklist[key] };
    setSiteChecklist(next);
    try {
      localStorage.setItem(`rc:site-check:${pieceName}`, JSON.stringify(next));
    } catch {
      /* fără stocare */
    }
  };

  const stem = safeFileStem(pieceName, 'mobila');

  return (
    <div className="space-y-3 text-xs" data-testid="atelier-pro-panel">
      {/* 1. Paznicul de greșeli (DFM) */}
      <section className="space-y-1.5 rounded-xl border border-stone-200 bg-surface-subtle p-2.5">
        <div className="flex items-center justify-between">
          <p className="text-[11px] font-semibold tracking-wide text-stone-700 uppercase">
            Paznic de greșeli (DFM)
          </p>
          <span className="text-[10px] font-semibold tabular-nums text-stone-600">
            Greutate: {dfm.totalWeightKg} kg
          </span>
        </div>
        {dfm.findings.length === 0 ? (
          <p className="rounded-lg border border-emerald-200 bg-emerald-50/70 px-2 py-1.5 text-[11px] text-emerald-900">
            Nicio problemă inginerească detectată (încovoiere polițe, balamale, greutate,
            transport).
          </p>
        ) : (
          <ul className="space-y-1.5">
            {dfm.findings.map((f) => (
              <li
                key={f.id}
                data-testid={`dfm-finding-${f.category}`}
                className={`rounded-lg border px-2 py-1.5 text-[11px] ${
                  f.severity === 'error'
                    ? 'border-red-300 bg-red-50 text-red-950'
                    : f.severity === 'warning'
                      ? 'border-amber-300 bg-amber-50 text-amber-950'
                      : 'border-sky-200 bg-sky-50 text-sky-950'
                }`}
              >
                <p className="font-semibold">{f.title}</p>
                <p className="mt-0.5 text-[10px] opacity-90">{f.recommendation}</p>
              </li>
            ))}
          </ul>
        )}
        {dfm.led.channelCount > 0 ? (
          <div className="rounded-lg border border-teal-200 bg-teal-50/70 px-2 py-1.5 text-[10px] text-teal-950">
            <strong>LED Integrat:</strong> {dfm.led.totalStripMl} ml bandă + profil aluminiu · Sursă
            recomandată: <strong>{dfm.led.recommendedPsuWatts} W</strong> (+20% rezervă) ·{' '}
            {dfm.led.doorSensors} senzor(i) ușă.
          </div>
        ) : null}
      </section>

      {/* 2. Toleranțe debitare & Circular */}
      <section className="space-y-2 rounded-xl border border-stone-200 bg-surface-subtle p-2.5">
        <p className="text-[11px] font-semibold tracking-wide text-stone-700 uppercase">
          Toleranțe cant, prefrezare &amp; circular
        </p>
        <label className="flex cursor-pointer items-center gap-2 text-[11px] text-stone-800">
          <input
            type="checkbox"
            checked={Boolean(ws.deductEdgeBand)}
            onChange={(e) => onUpdateWorkshop({ deductEdgeBand: e.target.checked })}
            data-testid="ws-deduct-edge-toggle"
            className="rounded border-stone-300 text-teal-700"
          />
          <span>Scade grosimea cantului ABS din cota de debitare</span>
        </label>

        <div className="grid grid-cols-2 gap-2">
          <label className="space-y-0.5">
            <span className="text-[10px] text-stone-500">Prefrezare căntuitor</span>
            <select
              value={ws.preMillingMm ?? 0}
              onChange={(e) =>
                onUpdateWorkshop({ preMillingMm: Number(e.target.value) as 0 | 1 | 2 })
              }
              data-testid="ws-premilling-select"
              className="w-full rounded-lg border border-stone-200 bg-surface px-2 py-1 text-xs"
            >
              <option value={0}>0 mm (fără prefrezare)</option>
              <option value={1}>1 mm / muchie</option>
              <option value={2}>2 mm / muchie</option>
            </select>
          </label>
          <label className="space-y-0.5">
            <span className="text-[10px] text-stone-500">Direcție tăiere circular</span>
            <select
              value={ws.cutDirection ?? 'auto'}
              onChange={(e) =>
                onUpdateWorkshop({
                  cutDirection: e.target.value as 'auto' | 'length' | 'width',
                })
              }
              className="w-full rounded-lg border border-stone-200 bg-surface px-2 py-1 text-xs"
            >
              <option value="auto">Auto (pierdere minimă)</option>
              <option value="length">Preferă fâșii pe lungime</option>
              <option value="width">Preferă fâșii pe lățime</option>
            </select>
          </label>
          <label className="space-y-0.5">
            <span className="text-[10px] text-stone-500">Pânză kerf (mm)</span>
            <input
              type="number"
              min={1}
              max={10}
              step={0.2}
              value={ws.sawKerfMm ?? 4}
              onChange={(e) =>
                onUpdateWorkshop({ sawKerfMm: Math.max(1, Number(e.target.value) || 4) })
              }
              className="w-full rounded-lg border border-stone-200 bg-surface px-2 py-1 text-xs tabular-nums"
            />
          </label>
          <label className="space-y-0.5">
            <span className="text-[10px] text-stone-500">Trim coală (mm)</span>
            <input
              type="number"
              min={0}
              max={50}
              value={ws.sheetTrimMm ?? 10}
              onChange={(e) =>
                onUpdateWorkshop({
                  sheetTrimMm: Math.max(0, Math.round(Number(e.target.value) || 0)),
                })
              }
              className="w-full rounded-lg border border-stone-200 bg-surface px-2 py-1 text-xs tabular-nums"
            />
          </label>
          <label className="space-y-0.5">
            <span className="text-[10px] text-stone-500">Acces lift/scară L max (mm)</span>
            <input
              type="number"
              min={800}
              max={4000}
              placeholder="ex. 2400"
              value={ws.stairMaxLengthMm ?? ''}
              onChange={(e) =>
                onUpdateWorkshop({
                  stairMaxLengthMm: e.target.value
                    ? Math.max(500, Number(e.target.value))
                    : undefined,
                })
              }
              className="w-full rounded-lg border border-stone-200 bg-surface px-2 py-1 text-xs tabular-nums"
            />
          </label>
          <label className="space-y-0.5">
            <span className="text-[10px] text-stone-500">Acces lift/scară l max (mm)</span>
            <input
              type="number"
              min={400}
              max={2000}
              placeholder="ex. 850"
              value={ws.stairMaxWidthMm ?? ''}
              onChange={(e) =>
                onUpdateWorkshop({
                  stairMaxWidthMm: e.target.value
                    ? Math.max(300, Number(e.target.value))
                    : undefined,
                })
              }
              className="w-full rounded-lg border border-stone-200 bg-surface px-2 py-1 text-xs tabular-nums"
            />
          </label>
        </div>
      </section>

      {/* 3. Banca de Resturi (Offcuts Inventory) */}
      <section className="space-y-2 rounded-xl border border-stone-200 bg-surface-subtle p-2.5">
        <div className="flex items-center justify-between">
          <p className="text-[11px] font-semibold tracking-wide text-stone-700 uppercase">
            Banca de Resturi (Offcuts)
          </p>
          <span className="text-[10px] text-teal-800">Folosite: {cutList.nesting.offcutsUsed}</span>
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <select
            value={ocMatId}
            onChange={(e) => setOcMatId(e.target.value)}
            className="col-span-2 rounded-lg border border-stone-200 bg-surface px-2 py-1 text-[11px]"
          >
            {FURNITURE_MATERIAL_SPECS.filter((m) => m.family !== 'metal').map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
          <input
            type="number"
            value={ocLen}
            onChange={(e) => setOcLen(Math.max(200, Number(e.target.value) || 200))}
            placeholder="L (mm)"
            className="rounded-lg border border-stone-200 bg-surface px-2 py-1 text-xs tabular-nums"
          />
          <input
            type="number"
            value={ocWid}
            onChange={(e) => setOcWid(Math.max(200, Number(e.target.value) || 200))}
            placeholder="l (mm)"
            className="rounded-lg border border-stone-200 bg-surface px-2 py-1 text-xs tabular-nums"
          />
          <input
            type="number"
            value={ocThick}
            onChange={(e) => setOcThick(Math.max(3, Number(e.target.value) || 18))}
            placeholder="g (mm)"
            className="rounded-lg border border-stone-200 bg-surface px-2 py-1 text-xs tabular-nums"
          />
          <div className="flex gap-1">
            <input
              type="number"
              min={1}
              max={20}
              value={ocQty}
              onChange={(e) => setOcQty(Math.max(1, Number(e.target.value) || 1))}
              className="w-12 rounded-lg border border-stone-200 bg-surface px-1.5 py-1 text-xs tabular-nums"
            />
            <Button
              size="xs"
              variant="secondary"
              className="flex-1"
              data-testid="ws-add-offcut"
              onClick={() =>
                onUpdateOffcuts([
                  ...offcuts,
                  {
                    id: genId(),
                    materialId: ocMatId,
                    thicknessMm: ocThick,
                    lengthMm: ocLen,
                    widthMm: ocWid,
                    qty: ocQty,
                  },
                ])
              }
            >
              <IconPlus size={11} />
              Adaugă rest
            </Button>
          </div>
        </div>
        {offcuts.length > 0 ? (
          <ul className="space-y-1">
            {offcuts.map((oc) => (
              <li
                key={oc.id}
                className="flex items-center justify-between rounded-lg border border-stone-200 bg-surface px-2 py-1 text-[10px]"
              >
                <span>
                  {oc.lengthMm}×{oc.widthMm}×{oc.thicknessMm} mm ({oc.qty} buc)
                </span>
                <button
                  type="button"
                  onClick={() => onUpdateOffcuts(offcuts.filter((x) => x.id !== oc.id))}
                  className="text-red-600 hover:text-red-800"
                  aria-label="Șterge rest"
                >
                  <IconTrash size={11} />
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      {/* 4. Hartă Găurire Sistem 32 & Export CNC DXF */}
      <section className="space-y-2 rounded-xl border border-stone-200 bg-surface-subtle p-2.5">
        <p className="text-[11px] font-semibold tracking-wide text-stone-700 uppercase">
          Sistem 32 &amp; CNC DXF
        </p>
        <p className="text-[10px] text-stone-600">
          Găuri calculate: <strong>{drillingMap.totalHoles}</strong> · Canale PFL/LED:{' '}
          <strong>{drillingMap.totalGrooves}</strong> · Decupaje:{' '}
          <strong>{drillingMap.totalCutouts}</strong>
        </p>
        <div className="grid grid-cols-2 gap-1.5">
          <Button
            size="xs"
            variant="primary"
            data-testid="ws-export-cnc-dxf"
            onClick={() => {
              const dxf = drillingMapToCncDxf(pieceName, drillingMap);
              downloadTextFile(`${stem}-cnc-sistem32.dxf`, dxf, 'application/dxf');
            }}
          >
            <IconDownload size={12} />
            Export CNC (.dxf)
          </Button>
          <Button
            size="xs"
            variant="secondary"
            data-testid="ws-print-drilling"
            onClick={() =>
              openPrintHtml(
                buildDrillingSheetHtml(pieceName, drillingMap),
                `${stem}-fisa-gaurire.html`,
              )
            }
          >
            Fișă Găurire (Print)
          </Button>
        </div>
      </section>

      {/* 5. Prețuri proprii, Marjă, Ofertă Client & Ghid Montaj */}
      <section className="space-y-2 rounded-xl border border-teal-200 bg-teal-50/40 p-2.5">
        <p className="text-[11px] font-semibold tracking-wide text-teal-900 uppercase">
          Ofertă Comercială Client &amp; Montaj
        </p>
        <div className="grid grid-cols-3 gap-1.5">
          <label className="space-y-0.5">
            <span className="text-[10px] text-stone-600">Manoperă (RON/h)</span>
            <input
              type="number"
              min={0}
              value={Math.round((ws.laborHourRateMinor ?? 0) / 100)}
              onChange={(e) =>
                onUpdateWorkshop({
                  laborHourRateMinor: Math.max(0, Math.round((Number(e.target.value) || 0) * 100)),
                })
              }
              className="w-full rounded-lg border border-stone-200 bg-surface px-1.5 py-1 text-xs tabular-nums"
            />
          </label>
          <label className="space-y-0.5">
            <span className="text-[10px] text-stone-600">Ore estimate</span>
            <input
              type="number"
              min={0}
              step={0.5}
              value={ws.estimatedHours ?? 0}
              onChange={(e) =>
                onUpdateWorkshop({ estimatedHours: Math.max(0, Number(e.target.value) || 0) })
              }
              className="w-full rounded-lg border border-stone-200 bg-surface px-1.5 py-1 text-xs tabular-nums"
            />
          </label>
          <label className="space-y-0.5">
            <span className="text-[10px] text-stone-600">Marjă / Adaos (%)</span>
            <input
              type="number"
              min={0}
              max={300}
              value={ws.markupPct ?? 30}
              onChange={(e) =>
                onUpdateWorkshop({ markupPct: Math.max(0, Number(e.target.value) || 0) })
              }
              className="w-full rounded-lg border border-stone-200 bg-surface px-1.5 py-1 text-xs tabular-nums"
            />
          </label>
        </div>
        <div className="flex items-center justify-between rounded-lg bg-surface px-2 py-1.5 text-[11px]">
          <span className="text-stone-600">
            Intern: <strong>{formatMoney(cutList.clientQuote.internalCostMinor, currency)}</strong>
          </span>
          <span className="font-bold text-teal-900">
            Client: {formatMoney(cutList.clientQuote.clientTotalMinor, currency)}
          </span>
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <Button
            size="xs"
            variant="primary"
            data-testid="ws-print-client-offer"
            onClick={() =>
              openPrintHtml(
                buildClientOfferHtml(pieceName, assembly, cutList, dfm, currency),
                `${stem}-oferta-client.html`,
              )
            }
          >
            Ofertă Client (PDF)
          </Button>
          <Button
            size="xs"
            variant="secondary"
            data-testid="ws-print-assembly-guide"
            onClick={() =>
              openPrintHtml(
                buildAssemblyGuideHtml(pieceName, assembly, cutList),
                `${stem}-ghid-asamblare.html`,
              )
            }
          >
            Ghid Montaj (IKEA)
          </Button>
        </div>
        <Button
          size="xs"
          variant="secondary"
          className="w-full"
          data-testid="ws-export-client-readonly"
          onClick={() =>
            downloadTextFile(
              `${stem}-prezentare-client.html`,
              buildClientReadOnlyHtml(pieceName, assembly, cutList, dfm, currency),
              'text/html;charset=utf-8',
            )
          }
        >
          <IconDownload size={12} />
          Prezentare Client Read-Only (.html)
        </Button>
      </section>

      {/* 6. Releveu pe șantier (3 puncte) */}
      <section className="space-y-2 rounded-xl border border-stone-200 bg-surface-subtle p-2.5">
        <p className="text-[11px] font-semibold tracking-wide text-stone-700 uppercase">
          Releveu Șantier (Măsurătoare în 3 puncte)
        </p>
        <div className="grid grid-cols-3 gap-1">
          {(
            [
              ['widthTopMm', 'L sus'],
              ['widthMidMm', 'L mijloc'],
              ['widthBotMm', 'L jos'],
              ['heightLeftMm', 'H stânga'],
              ['heightMidMm', 'H mijloc'],
              ['heightRightMm', 'H dreapta'],
            ] as const
          ).map(([field, lbl]) => (
            <label key={field} className="space-y-0.5">
              <span className="text-[9.5px] text-stone-500">{lbl}</span>
              <input
                type="number"
                value={site[field]}
                onChange={(e) =>
                  onUpdateSiteMeasure({
                    ...site,
                    [field]: Math.max(100, Math.round(Number(e.target.value) || 100)),
                  })
                }
                className="w-full rounded border border-stone-200 bg-surface px-1.5 py-0.5 text-[11px] tabular-nums"
              />
            </label>
          ))}
        </div>
        {dfm.site ? (
          <div className="space-y-1 rounded-lg border border-stone-200 bg-surface p-2 text-[10px]">
            <p>
              Minim util:{' '}
              <strong>
                {dfm.site.minWidthMm}×{dfm.site.minHeightMm} mm
              </strong>{' '}
              (abateri: ±{dfm.site.widthDeviationMm} / ±{dfm.site.heightDeviationMm} mm)
            </p>
            <p className="text-teal-800">
              Blinde recomandate: St {dfm.site.recommendedLeftFillerMm} mm · Dr{' '}
              {dfm.site.recommendedRightFillerMm} mm · Sus {dfm.site.recommendedTopFillerMm} mm →{' '}
              <strong>
                Corp {dfm.site.recommendedCabinetWidthMm}×{dfm.site.recommendedCabinetHeightMm} mm
              </strong>
            </p>
            <Button
              size="xs"
              variant="secondary"
              onClick={() =>
                onApplySiteSize(
                  dfm.site!.recommendedCabinetWidthMm,
                  dfm.site!.recommendedCabinetHeightMm,
                )
              }
            >
              Aplică cota utilă pe corp
            </Button>
          </div>
        ) : null}
      </section>

      {/* 7. Șabloane speciale Pro & Linie Bucătărie Perete-Perete */}
      <section className="space-y-2 rounded-xl border border-stone-200 bg-surface-subtle p-2.5">
        <p className="text-[11px] font-semibold tracking-wide text-stone-700 uppercase">
          Corpuri speciale &amp; Bucătărie Perete-Perete
        </p>
        <div className="flex items-center gap-1.5">
          <input
            type="number"
            min={1200}
            max={6000}
            step={50}
            value={kitchenWallMm}
            onChange={(e) => setKitchenWallMm(Math.max(1200, Number(e.target.value) || 3000))}
            aria-label="Lungime perete bucătărie (mm)"
            className="w-20 rounded-lg border border-stone-200 bg-surface px-2 py-1 text-xs tabular-nums"
          />
          <Button
            size="xs"
            variant="primary"
            className="flex-1"
            data-testid="ws-generate-wall-kitchen"
            onClick={() => onLoadWallKitchen(kitchenWallMm)}
          >
            Linie Bucătărie ({kitchenWallMm} mm)
          </Button>
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <Button
            size="xs"
            variant="secondary"
            data-testid="ws-template-appliance"
            onClick={() => onLoadSpecialTemplate('custom-appliance-tower')}
          >
            Coloană cuptor (ventilație)
          </Button>
          <Button
            size="xs"
            variant="secondary"
            data-testid="ws-template-understairs"
            onClick={() => onLoadSpecialTemplate('custom-understairs')}
          >
            Dulap sub scară (oblic)
          </Button>
        </div>
      </section>

      {/* 8. Librăria „Modulele Mele” */}
      <section className="space-y-2 rounded-xl border border-stone-200 bg-surface-subtle p-2.5">
        <div className="flex items-center justify-between">
          <p className="text-[11px] font-semibold tracking-wide text-stone-700 uppercase">
            Librăria „Modulele Mele” ({savedModules.length})
          </p>
          <Button
            size="xs"
            variant="secondary"
            data-testid="ws-save-my-module"
            onClick={() =>
              persistModules([
                {
                  id: genId(),
                  name: pieceName,
                  savedAt: new Date().toISOString().slice(0, 10),
                  assembly: JSON.parse(JSON.stringify(assembly)) as CustomAssembly,
                },
                ...savedModules.slice(0, 24),
              ])
            }
          >
            <IconPlus size={11} />
            Salvează modulul
          </Button>
        </div>
        {savedModules.length === 0 ? (
          <p className="text-[10px] text-stone-500">
            Salvează corpurile tale preferate ca să le reutilizezi în orice proiect viitor.
          </p>
        ) : (
          <ul className="space-y-1">
            {savedModules.map((m) => (
              <li
                key={m.id}
                className="flex items-center justify-between gap-1 rounded-lg border border-stone-200 bg-surface px-2 py-1 text-[10px]"
              >
                <button
                  type="button"
                  onClick={() => onLoadSavedModule(m.name, m.assembly)}
                  className="min-w-0 flex-1 truncate text-left font-medium text-teal-900 hover:underline"
                >
                  {m.name} ({m.assembly.size.widthMm}×{m.assembly.size.heightMm})
                </button>
                <button
                  type="button"
                  onClick={() => persistModules(savedModules.filter((x) => x.id !== m.id))}
                  className="text-red-600 hover:text-red-800"
                  aria-label="Șterge modul salvat"
                >
                  <IconTrash size={11} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* 9. Mod Șantier — Checklist Producție & Montaj */}
      <section className="space-y-1.5 rounded-xl border border-stone-200 bg-surface-subtle p-2.5">
        <p className="text-[11px] font-semibold tracking-wide text-stone-700 uppercase">
          Checklist Atelier &amp; Șantier
        </p>
        <div className="space-y-1">
          {SITE_STAGES.map(([key, label]) => (
            <label
              key={key}
              className="flex cursor-pointer items-center gap-2 text-[11px] text-stone-800"
            >
              <input
                type="checkbox"
                checked={Boolean(siteChecklist[key])}
                onChange={() => toggleSiteStage(key)}
                className="rounded border-stone-300 text-teal-700"
              />
              <span className={siteChecklist[key] ? 'text-stone-400 line-through' : ''}>
                {label}
              </span>
            </label>
          ))}
        </div>
      </section>
    </div>
  );
}
