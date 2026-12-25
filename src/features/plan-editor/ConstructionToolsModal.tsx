'use client';

import { useMemo, useState } from 'react';
import {
  WALL_SYSTEM_LABELS,
  classifyInteriorWalls,
  computeConstructionTakeoff,
  computeParametricStair,
  computeSiteConsumables,
  type GeometryModel,
  type ProjectDocument,
  type StairShape,
  type WallConstructionSystem,
} from '@/domain';
import { downloadTextFile, safeFileStem } from '@/lib/download';
import { formatMoney } from '@/lib/format';
import { Button } from '@/ui/Button';
import { IconDownload } from '@/ui/icons';
import { Modal } from '@/ui/Modal';
import { buildVerticalSectionSvg } from './exportSheet';

type Tab = 'takeoff' | 'consumables' | 'carpentry' | 'stairs' | 'section';

export function ConstructionToolsModal({
  doc,
  geometry,
  editable,
  onSyncConstructionToBudget,
  onClose,
}: {
  doc: ProjectDocument;
  geometry: GeometryModel;
  editable: boolean;
  onSyncConstructionToBudget?: (
    lines: ReturnType<typeof computeConstructionTakeoff>['materials'],
  ) => void;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<Tab>('takeoff');
  const [extSys, setExtSys] = useState<WallConstructionSystem>('brick_25_eps10');
  const [intSys, setIntSys] = useState<WallConstructionSystem>('drywall_125');
  const [wastePercent, setWastePercent] = useState<number>(10);
  const [paintCoats, setPaintCoats] = useState<2 | 3>(2);
  const [copiedConsumables, setCopiedConsumables] = useState(false);

  const [stairH, setStairH] = useState(2950);
  const [stairW, setStairW] = useState(1000);
  const [stairShape, setStairShape] = useState<StairShape>('l_shape');

  const interiorWallIds = useMemo(() => classifyInteriorWalls(doc, geometry), [doc, geometry]);
  const takeoff = useMemo(
    () =>
      computeConstructionTakeoff(doc, geometry, {
        exteriorSystem: extSys,
        interiorSystem: intSys,
        interiorWallIds,
      }),
    [doc, geometry, extSys, intSys, interiorWallIds],
  );
  const stair = useMemo(
    () => computeParametricStair({ floorToFloorMm: stairH, widthMm: stairW, shape: stairShape }),
    [stairH, stairW, stairShape],
  );
  const consumables = useMemo(
    () => computeSiteConsumables(doc, geometry, { wastePercent, paintCoats }),
    [doc, geometry, wastePercent, paintCoats],
  );
  const sectionSvg = useMemo(() => buildVerticalSectionSvg(doc, geometry), [doc, geometry]);
  const currency = doc.settings.currency;

  return (
    <Modal
      title="Inginerie Construcții — Deviz, Tâmplărie, Scară & Secțiune A–A'"
      description="Calculează necesarul de materiale de construcție, tabloul de tâmplărie, scara parametrică (Blondel) și secțiunea verticală 2D."
      onClose={onClose}
      maxWidthClass="max-w-4xl"
      testId="construction-tools-modal"
    >
      <div className="space-y-3 text-xs">
        <div className="grid grid-cols-5 gap-1 rounded-lg bg-stone-100 p-1">
          {(
            [
              ['takeoff', 'Necesar Materiale'],
              ['consumables', 'Consumabile Șantier'],
              ['carpentry', `Tâmplărie (${takeoff.carpentrySchedule.length})`],
              ['stairs', 'Scară Parametrică'],
              ['section', "Secțiune A–A'"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              data-testid={`construction-tab-${id}`}
              className={`rounded-md px-2 py-1.5 text-xs font-medium transition-colors ${
                tab === id
                  ? 'bg-surface text-stone-950 shadow-2xs'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === 'takeoff' ? (
          <div className="space-y-3">
            <div className="grid gap-2 sm:grid-cols-2">
              <label className="space-y-1">
                <span className="text-[11px] font-medium text-stone-700">
                  Sistem pereți exteriori ({takeoff.exteriorWallAreaM2} m²)
                </span>
                <select
                  value={extSys}
                  onChange={(e) => setExtSys(e.target.value as WallConstructionSystem)}
                  className="w-full rounded-lg border border-stone-200 bg-surface-subtle px-2 py-1.5 text-xs"
                >
                  {(['brick_25_eps10', 'bca_25_eps10', 'concrete_25'] as const).map((k) => (
                    <option key={k} value={k}>
                      {WALL_SYSTEM_LABELS[k]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-[11px] font-medium text-stone-700">
                  Sistem pereți interiori ({takeoff.interiorWallAreaM2} m²)
                </span>
                <select
                  value={intSys}
                  onChange={(e) => setIntSys(e.target.value as WallConstructionSystem)}
                  className="w-full rounded-lg border border-stone-200 bg-surface-subtle px-2 py-1.5 text-xs"
                >
                  {(['drywall_125', 'brick_25_eps10', 'bca_25_eps10'] as const).map((k) => (
                    <option key={k} value={k}>
                      {WALL_SYSTEM_LABELS[k]}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="overflow-x-auto rounded-xl border border-stone-200">
              <table className="w-full text-left text-xs">
                <thead className="bg-stone-50 text-[10px] text-stone-500 uppercase">
                  <tr>
                    <th className="px-2.5 py-1.5">Material / Lucrare</th>
                    <th className="px-2.5 py-1.5">Cantitate</th>
                    <th className="px-2.5 py-1.5">Preț unitar</th>
                    <th className="px-2.5 py-1.5 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {takeoff.materials.map((m) => (
                    <tr key={m.id}>
                      <td className="px-2.5 py-1.5 font-medium text-stone-800">{m.name}</td>
                      <td className="px-2.5 py-1.5 tabular-nums">
                        {m.qty} {m.unit}
                      </td>
                      <td className="px-2.5 py-1.5 tabular-nums text-stone-600">
                        {formatMoney(m.unitPriceMinor, currency)}
                      </td>
                      <td className="px-2.5 py-1.5 text-right font-semibold tabular-nums">
                        {formatMoney(m.totalMinor, currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-teal-200 bg-teal-50/50 p-2.5">
              <span className="font-semibold text-teal-950">
                Total estimativ materiale construcție:{' '}
                <strong className="tabular-nums">
                  {formatMoney(takeoff.totalMinor, currency)}
                </strong>
              </span>
              {editable && onSyncConstructionToBudget ? (
                <Button
                  size="xs"
                  variant="primary"
                  data-testid="construction-sync-budget"
                  onClick={() => onSyncConstructionToBudget(takeoff.materials)}
                >
                  Trimite devizul în Buget
                </Button>
              ) : null}
            </div>
          </div>
        ) : null}

        {tab === 'consumables' ? (
          <div className="space-y-3" data-testid="construction-consumables-panel">
            <div className="grid gap-2 sm:grid-cols-3">
              <label className="space-y-1">
                <span className="text-[11px] font-medium text-stone-700">
                  Pierdere tehnologică ({wastePercent}%)
                </span>
                <select
                  value={wastePercent}
                  onChange={(e) => setWastePercent(Number(e.target.value) || 10)}
                  data-testid="consumables-waste-select"
                  className="w-full rounded-lg border border-stone-200 bg-surface-subtle px-2 py-1.5 text-xs"
                >
                  {[5, 10, 15, 20].map((pct) => (
                    <option key={pct} value={pct}>
                      +{pct}% pierdere la tăieri
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-[11px] font-medium text-stone-700">Straturi lavabilă</span>
                <select
                  value={paintCoats}
                  onChange={(e) => setPaintCoats(Number(e.target.value) === 3 ? 3 : 2)}
                  data-testid="consumables-coats-select"
                  className="w-full rounded-lg border border-stone-200 bg-surface-subtle px-2 py-1.5 text-xs"
                >
                  <option value={2}>2 straturi (standard)</option>
                  <option value={3}>3 straturi (acoperire intensă)</option>
                </select>
              </label>
              <div className="rounded-lg border border-stone-200 bg-surface-subtle p-2 text-[11px] text-stone-600">
                <div>
                  Pereți+Tavan: <strong>{consumables.netWallPaintAreaM2} m²</strong>
                </div>
                <div>
                  Parchet: <strong>{consumables.dryFloorAreaM2} m²</strong> · Gresie:{' '}
                  <strong>{consumables.wetFloorAreaM2} m²</strong>
                </div>
              </div>
            </div>

            {consumables.lines.length === 0 ? (
              <p className="rounded-xl border border-dashed border-stone-200 p-4 text-center text-stone-500">
                Desenează cel puțin o cameră în plan pentru calculul automat de consumabile.
              </p>
            ) : (
              <>
                <div className="overflow-x-auto rounded-xl border border-stone-200">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-stone-50 text-[10px] text-stone-500 uppercase">
                      <tr>
                        <th className="px-2.5 py-1.5">Consumabil</th>
                        <th className="px-2.5 py-1.5">Suprafață / Lungime</th>
                        <th className="px-2.5 py-1.5">De cumpărat (ambalaje)</th>
                        <th className="px-2.5 py-1.5 text-right">Estimat</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100">
                      {consumables.lines.map((c) => (
                        <tr key={c.id}>
                          <td className="px-2.5 py-1.5 font-medium text-stone-800">{c.name}</td>
                          <td className="px-2.5 py-1.5 text-stone-600 tabular-nums">
                            {c.rawMeasureLabel}
                          </td>
                          <td className="px-2.5 py-1.5 font-semibold text-teal-900 tabular-nums">
                            {c.packLabel}
                          </td>
                          <td className="px-2.5 py-1.5 text-right font-semibold tabular-nums">
                            {formatMoney(c.totalMinor, currency)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-teal-200 bg-teal-50/50 p-2.5">
                  <span className="font-semibold text-teal-950">
                    Total estimativ consumabile finisaj:{' '}
                    <strong className="tabular-nums">
                      {formatMoney(consumables.totalMinor, currency)}
                    </strong>
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    <Button
                      size="xs"
                      onClick={() => {
                        const text = [
                          `NECESAR CONSUMABILE — ${doc.name} (+${wastePercent}% pierdere)`,
                          ...consumables.lines.map((c) => `[ ] ${c.name}: ${c.packLabel}`),
                        ].join('\n');
                        void navigator.clipboard?.writeText(text).then(() => {
                          setCopiedConsumables(true);
                          setTimeout(() => setCopiedConsumables(false), 2500);
                        });
                      }}
                    >
                      {copiedConsumables ? '✓ Copiat pt. WhatsApp' : 'Copiază pt. WhatsApp'}
                    </Button>
                    {editable && onSyncConstructionToBudget ? (
                      <Button
                        size="xs"
                        variant="primary"
                        data-testid="consumables-sync-budget"
                        onClick={() =>
                          onSyncConstructionToBudget(
                            consumables.lines.map((c) => ({
                              id: c.id,
                              stage: 'finishes',
                              name: c.name,
                              qty: c.packsCount,
                              unit: c.packUnit === 'sac' ? 'sac' : 'buc',
                              unitPriceMinor: c.unitPriceMinor,
                              totalMinor: c.totalMinor,
                            })),
                          )
                        }
                      >
                        Trimite consumabilele în Buget
                      </Button>
                    ) : null}
                  </div>
                </div>
              </>
            )}
          </div>
        ) : null}

        {tab === 'carpentry' ? (
          <div className="space-y-2">
            {takeoff.carpentrySchedule.length === 0 ? (
              <p className="rounded-xl border border-dashed border-stone-200 p-4 text-center text-stone-500">
                Nu există încă uși sau ferestre plasate în plan.
              </p>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-stone-200">
                <table className="w-full text-left text-xs">
                  <thead className="bg-stone-50 text-[10px] text-stone-500 uppercase">
                    <tr>
                      <th className="px-2.5 py-1.5">Cod</th>
                      <th className="px-2.5 py-1.5">Tip</th>
                      <th className="px-2.5 py-1.5">Nivel</th>
                      <th className="px-2.5 py-1.5">Gol (L × H)</th>
                      <th className="px-2.5 py-1.5">Parapet</th>
                      <th className="px-2.5 py-1.5">Deschidere</th>
                      <th className="px-2.5 py-1.5 text-right">Buc / Arie</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {takeoff.carpentrySchedule.map((r) => (
                      <tr key={r.code}>
                        <td className="px-2.5 py-1.5 font-mono font-bold text-teal-800">
                          {r.code}
                        </td>
                        <td className="px-2.5 py-1.5">{r.type === 'door' ? 'Ușă' : 'Fereastră'}</td>
                        <td className="px-2.5 py-1.5">{r.levelName}</td>
                        <td className="px-2.5 py-1.5 tabular-nums">
                          {r.widthMm} × {r.heightMm} mm
                        </td>
                        <td className="px-2.5 py-1.5 tabular-nums">{r.sillMm} mm</td>
                        <td className="px-2.5 py-1.5 text-stone-600">{r.swingLabel}</td>
                        <td className="px-2.5 py-1.5 text-right font-semibold tabular-nums">
                          {r.qty} buc ({r.areaM2} m²)
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : null}

        {tab === 'stairs' ? (
          <div className="space-y-3">
            <div className="grid gap-2 sm:grid-cols-3">
              <label className="space-y-1">
                <span className="text-[11px] font-medium text-stone-700">
                  Înălțime nivel-la-nivel (mm)
                </span>
                <input
                  type="number"
                  value={stairH}
                  onChange={(e) => setStairH(Math.max(1200, Number(e.target.value) || 2950))}
                  className="w-full rounded-lg border border-stone-200 bg-surface-subtle px-2 py-1.5 text-xs tabular-nums"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] font-medium text-stone-700">Lățime rampă (mm)</span>
                <input
                  type="number"
                  value={stairW}
                  onChange={(e) => setStairW(Math.max(700, Number(e.target.value) || 1000))}
                  className="w-full rounded-lg border border-stone-200 bg-surface-subtle px-2 py-1.5 text-xs tabular-nums"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] font-medium text-stone-700">Formă scară</span>
                <select
                  value={stairShape}
                  onChange={(e) => setStairShape(e.target.value as StairShape)}
                  className="w-full rounded-lg border border-stone-200 bg-surface-subtle px-2 py-1.5 text-xs"
                >
                  <option value="straight">Dreaptă (1 rampă)</option>
                  <option value="l_shape">În L (cu podest / întoarcere 90°)</option>
                  <option value="u_shape">În U (2 rampe paralele)</option>
                </select>
              </label>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <div className="rounded-xl border border-stone-200 bg-surface-subtle p-2.5">
                <p className="text-[10px] text-stone-500 uppercase">Trepte &amp; Pas</p>
                <p className="mt-0.5 text-sm font-bold tabular-nums">{stair.stepsCount} trepte</p>
                <p className="text-[10px] text-stone-600">
                  h={stair.riserMm} mm · b={stair.treadMm} mm
                </p>
              </div>
              <div
                className={`rounded-xl border p-2.5 ${
                  stair.blondelStatus === 'optimal'
                    ? 'border-emerald-300 bg-emerald-50/70'
                    : 'border-amber-300 bg-amber-50/70'
                }`}
              >
                <p className="text-[10px] text-stone-600 uppercase">Formula Blondel</p>
                <p className="mt-0.5 text-sm font-bold tabular-nums">{stair.blondelMm} mm</p>
                <p className="text-[10px]">
                  {stair.blondelStatus === 'optimal' ? 'Ergonomic optim (600–650)' : 'Acceptabil'}
                </p>
              </div>
              <div className="rounded-xl border border-stone-200 bg-surface-subtle p-2.5">
                <p className="text-[10px] text-stone-500 uppercase">Gol în placă</p>
                <p className="mt-0.5 text-sm font-bold tabular-nums">
                  {stair.slabOpeningLengthMm} × {stair.slabOpeningWidthMm}
                </p>
                <p className="text-[10px] text-stone-600">mm recomandat</p>
              </div>
              <div className="rounded-xl border border-stone-200 bg-surface-subtle p-2.5">
                <p className="text-[10px] text-stone-500 uppercase">Pantă &amp; Lungime</p>
                <p className="mt-0.5 text-sm font-bold tabular-nums">{stair.slopeDeg}°</p>
                <p className="text-[10px] text-stone-600">Desfășurare: {stair.totalRunMm} mm</p>
              </div>
            </div>
          </div>
        ) : null}

        {tab === 'section' ? (
          <div className="space-y-2">
            <div className="flex justify-end gap-1.5">
              <Button
                size="xs"
                variant="primary"
                onClick={() => {
                  const stem = safeFileStem(doc.name, 'proiect');
                  downloadTextFile(`${stem}-sectiune-AA.svg`, sectionSvg, 'image/svg+xml');
                }}
              >
                <IconDownload size={12} />
                Descarcă Secțiune A–A&apos; (SVG)
              </Button>
            </div>
            <div
              className="overflow-hidden rounded-xl border border-stone-200 bg-white p-2"
              dangerouslySetInnerHTML={{ __html: sectionSvg }}
            />
          </div>
        ) : null}
      </div>
    </Modal>
  );
}
