'use client';

import { useCallback, useMemo, useState } from 'react';
import {
  UNIT_LABELS_RO,
  formatAisleShoppingWhatsApp,
  groupBudgetByStages,
  groupBudgetByStoreAisles,
  type BudgetLine,
  type ProjectDocument,
} from '@/domain';
import { readCraftsmanProfile } from '@/lib/craftsman-profile';
import { downloadTextFile, safeFileStem } from '@/lib/download';
import { formatMoney } from '@/lib/format';
import { Button } from '@/ui/Button';

interface ShoppingEntry {
  purchased: boolean;
  /** Suma real plătită (în subdiviziuni, ex. bani), opțională. */
  actualMinor?: number;
  store?: string;
}

type ShoppingMap = Record<string, ShoppingEntry>;

const storageKey = (projectId: string) => `rc:diy-shopping:${projectId}`;

function loadShopping(projectId: string): ShoppingMap {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(storageKey(projectId));
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as ShoppingMap) : {};
  } catch {
    return {};
  }
}

function saveShopping(projectId: string, data: ShoppingMap): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(storageKey(projectId), JSON.stringify(data));
  } catch {
    // ignoră quota/private mode
  }
}

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * Listă de cumpărături DIY & Urmărire „Estimat vs. Real” (stocată local per proiect în browser).
 */
export function ShoppingTracker({
  doc,
  lines,
}: {
  doc: ProjectDocument;
  lines: readonly BudgetLine[];
}) {
  const currency = doc.settings.currency;
  const activeLines = useMemo(() => lines.filter((l) => !l.excluded), [lines]);
  const [map, setMap] = useState<ShoppingMap>(() => loadShopping(doc.id));
  const [filter, setFilter] = useState<'all' | 'todo' | 'done'>('all');
  const [groupMode, setGroupMode] = useState<'stages' | 'aisles'>('stages');
  const [copiedWa, setCopiedWa] = useState(false);

  const patchEntry = useCallback(
    (lineKey: string, patch: Partial<ShoppingEntry>) => {
      setMap((prev) => {
        const cur = prev[lineKey] ?? { purchased: false };
        const next: ShoppingMap = { ...prev, [lineKey]: { ...cur, ...patch } };
        saveShopping(doc.id, next);
        return next;
      });
    },
    [doc.id],
  );

  const stages = useMemo(() => groupBudgetByStages(doc, activeLines), [doc, activeLines]);
  const aisles = useMemo(() => groupBudgetByStoreAisles(activeLines), [activeLines]);
  const purchasedKeys = useMemo(
    () =>
      new Set(
        Object.entries(map)
          .filter(([, v]) => v.purchased)
          .map(([k]) => k),
      ),
    [map],
  );

  const stats = useMemo(() => {
    let doneCount = 0;
    let estimatedTotalMinor = 0;
    let estimatedForPurchasedMinor = 0;
    let actualTotalMinor = 0;
    for (const l of activeLines) {
      estimatedTotalMinor += l.totals.grossMinor;
      const e = map[l.key];
      if (e?.purchased) {
        doneCount++;
        estimatedForPurchasedMinor += l.totals.grossMinor;
        actualTotalMinor += e.actualMinor ?? l.totals.grossMinor;
      } else if (e?.actualMinor !== undefined) {
        actualTotalMinor += e.actualMinor;
        estimatedForPurchasedMinor += l.totals.grossMinor;
      }
    }
    const deltaMinor = actualTotalMinor - estimatedForPurchasedMinor;
    const progressPct =
      activeLines.length > 0 ? Math.round((doneCount / activeLines.length) * 100) : 0;
    return {
      totalCount: activeLines.length,
      doneCount,
      progressPct,
      estimatedTotalMinor,
      estimatedForPurchasedMinor,
      actualTotalMinor,
      deltaMinor,
    };
  }, [activeLines, map]);

  const handleCopyWhatsApp = () => {
    const text = formatAisleShoppingWhatsApp(doc.name, aisles, purchasedKeys);
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(text).then(() => {
        setCopiedWa(true);
        setTimeout(() => setCopiedWa(false), 2500);
      });
    } else {
      downloadTextFile(
        `${safeFileStem(doc.name, 'proiect')}-lista-whatsapp.txt`,
        text,
        'text/plain',
      );
    }
  };

  const handlePrintList = () => {
    const profile = readCraftsmanProfile();
    const sections =
      groupMode === 'aisles'
        ? aisles.map((a) => ({
            label: a.label,
            rows: a.lines.map((item) => ({
              line: item.line,
              qtyLabel: item.roundedQtyLabel,
            })),
          }))
        : stages
            .filter((s) => s.lines.length > 0)
            .map((st) => ({
              label: st.label,
              rows: st.lines.map((l) => ({
                line: l,
                qtyLabel: `${l.effective.quantity} ${UNIT_LABELS_RO[l.unit]}`,
              })),
            }));

    const htmlStages = sections
      .map(
        (st) => `
          <h2>${esc(st.label)}</h2>
          <table>
            <thead><tr><th style="width:28px">✓</th><th>Produs / Material</th><th class="num">Cantitate</th><th>Magazin</th><th class="num">Estimat</th><th class="num">Real plătit</th></tr></thead>
            <tbody>
              ${st.rows
                .map(({ line: l, qtyLabel }) => {
                  const e = map[l.key];
                  const checked = e?.purchased ? '☑' : '☐';
                  const actualStr =
                    e?.actualMinor !== undefined ? formatMoney(e.actualMinor, currency) : '—';
                  return `<tr><td style="text-align:center">${checked}</td><td>${esc(l.description)}</td><td class="num">${esc(qtyLabel)}</td><td>${esc(e?.store ?? '')}</td><td class="num">${esc(formatMoney(l.totals.grossMinor, currency))}</td><td class="num">${esc(actualStr)}</td></tr>`;
                })
                .join('')}
            </tbody>
          </table>
        `,
      )
      .join('');

    const brandLine = [profile.companyName, profile.phone].filter(Boolean).join(' · ');
    const html =
      `<!doctype html><html lang="ro"><head><meta charset="utf-8"/><title>Listă cumpărături — ${esc(doc.name)}</title>` +
      `<style>@page{size:A4 portrait;margin:12mm}body{font-family:system-ui,sans-serif;color:#1c1917;margin:0;padding:12px}h1{font-size:20px;color:#0f766e;margin:0 0 4px}h2{font-size:13px;border-bottom:1px solid #d6d3d1;padding-bottom:3px;margin:14px 0 6px}table{width:100%;border-collapse:collapse;font-size:11px}th,td{border:1px solid #e7e5e4;padding:5px 6px;text-align:left}th{background:#f5f5f4}.num{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}</style>` +
      `</head><body><h1>Listă de cumpărături (${groupMode === 'aisles' ? 'Raioane Dedeman / Leroy' : 'Etape șantier'}) — ${esc(doc.name)}</h1>` +
      `<p style="font-size:12px;color:#57534e">${brandLine ? `${esc(brandLine)} · ` : ''}Progres: ${stats.doneCount}/${stats.totalCount} cumpărate · Estimat total: ${esc(formatMoney(stats.estimatedTotalMinor, currency))} · Cheltuit real: ${esc(formatMoney(stats.actualTotalMinor, currency))}</p>` +
      `${htmlStages}<script>window.onload=function(){window.print();}</script></body></html>`;

    const win =
      typeof window !== 'undefined' ? window.open('', '_blank', 'noopener,noreferrer') : null;
    if (!win) {
      downloadTextFile(
        `${safeFileStem(doc.name, 'proiect')}-lista-cumparaturi.html`,
        html,
        'text/html;charset=utf-8',
      );
      return;
    }
    win.document.write(html);
    win.document.close();
  };

  if (activeLines.length === 0) {
    return (
      <div className="rounded-2xl border border-stone-200 bg-surface p-6 text-center text-sm text-stone-600">
        Nu există încă linii active în buget pentru lista de cumpărături.
      </div>
    );
  }

  return (
    <div className="space-y-4" data-testid="diy-shopping-tracker">
      {/* KPI Estimat vs. Real */}
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-stone-200 bg-surface p-4 shadow-2xs">
          <p className="text-[11px] font-semibold tracking-wider text-stone-500 uppercase">
            Progres cumpărături
          </p>
          <p
            className="mt-1 text-xl font-bold tabular-nums text-stone-900"
            data-testid="shopping-progress"
          >
            {stats.doneCount} / {stats.totalCount}{' '}
            <span className="text-sm font-medium text-teal-800">({stats.progressPct}%)</span>
          </p>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-stone-200">
            <div
              className="h-full rounded-full bg-teal-600 transition-all"
              style={{ width: `${stats.progressPct}%` }}
            />
          </div>
        </div>

        <div className="rounded-2xl border border-stone-200 bg-surface p-4 shadow-2xs">
          <p className="text-[11px] font-semibold tracking-wider text-stone-500 uppercase">
            Cheltuit real (din bonuri)
          </p>
          <p
            className="mt-1 text-xl font-bold tabular-nums text-stone-900"
            data-testid="shopping-actual-total"
          >
            {formatMoney(stats.actualTotalMinor, currency)}
          </p>
          <p className="mt-0.5 text-[11px] tabular-nums text-stone-500">
            din {formatMoney(stats.estimatedTotalMinor, currency)} estimat total
          </p>
        </div>

        <div
          className={`rounded-2xl border p-4 shadow-2xs ${
            stats.deltaMinor <= 0
              ? 'border-emerald-200 bg-emerald-50/60'
              : 'border-red-200 bg-red-50/60'
          }`}
        >
          <p
            className={`text-[11px] font-semibold tracking-wider uppercase ${
              stats.deltaMinor <= 0 ? 'text-emerald-800' : 'text-red-800'
            }`}
          >
            Abatere față de estimat
          </p>
          <p
            className={`mt-1 text-xl font-bold tabular-nums ${
              stats.deltaMinor <= 0 ? 'text-emerald-950' : 'text-red-950'
            }`}
            data-testid="shopping-delta"
          >
            {stats.deltaMinor > 0 ? '+' : ''}
            {formatMoney(stats.deltaMinor, currency)}
          </p>
          <p className="mt-0.5 text-[11px] text-stone-600">
            {stats.deltaMinor < 0
              ? 'Sub bugetul estimat (economie!)'
              : stats.deltaMinor > 0
                ? 'Peste bugetul estimat la liniile achiziționate'
                : 'Exact conform estimării'}
          </p>
        </div>
      </div>

      {/* Filtre, Grupare Raioane & Print */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-stone-200 bg-surface p-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-stone-200 bg-stone-100 p-0.5 text-xs">
            {(
              [
                ['all', `Toate (${stats.totalCount})`],
                ['todo', `De cumpărat (${stats.totalCount - stats.doneCount})`],
                ['done', `Cumpărate (${stats.doneCount})`],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                aria-pressed={filter === k}
                onClick={() => setFilter(k)}
                data-testid={`shopping-filter-${k}`}
                className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                  filter === k
                    ? 'bg-surface text-stone-950 shadow-2xs'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
          <div className="inline-flex rounded-lg border border-stone-200 bg-stone-100 p-0.5 text-xs">
            {(
              [
                ['stages', 'Pe Etape'],
                ['aisles', 'Pe Raioane (Dedeman / Leroy)'],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                aria-pressed={groupMode === k}
                onClick={() => setGroupMode(k)}
                data-testid={`shopping-group-${k}`}
                className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                  groupMode === k
                    ? 'bg-surface text-teal-900 shadow-2xs'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <Button size="sm" onClick={handleCopyWhatsApp} data-testid="shopping-copy-whatsapp">
            {copiedWa ? '✓ Copiat pt. WhatsApp' : 'Copiază pt. WhatsApp'}
          </Button>
          <Button
            size="sm"
            variant="primary"
            onClick={handlePrintList}
            data-testid="shopping-print"
          >
            Printează Lista
          </Button>
        </div>
      </div>

      {/* Checklist pe etape de șantier sau pe raioane Dedeman / Leroy */}
      <div className="space-y-3">
        {(groupMode === 'aisles'
          ? aisles.map((a) => ({
              key: a.id,
              label: `${a.label} (${a.badge})`,
              grossMinor: a.grossMinor,
              items: a.lines.map((x) => ({ line: x.line, qtyHint: x.roundedQtyLabel })),
            }))
          : stages
              .filter((st) => st.lines.length > 0)
              .map((st) => ({
                key: st.stage,
                label: st.label,
                grossMinor: st.grossMinor,
                items: st.lines.map((l) => ({
                  line: l,
                  qtyHint: `${l.effective.quantity} ${UNIT_LABELS_RO[l.unit]}`,
                })),
              }))
        ).map((st) => {
          const visible = st.items.filter(({ line: l }) => {
            const done = !!map[l.key]?.purchased;
            if (filter === 'todo') return !done;
            if (filter === 'done') return done;
            return true;
          });
          if (visible.length === 0) return null;
          return (
            <div
              key={st.key}
              className="overflow-hidden rounded-2xl border border-stone-200 bg-surface shadow-2xs"
            >
              <div className="flex items-center justify-between bg-stone-100/80 px-4 py-2 text-xs font-semibold text-stone-800">
                <span>{st.label}</span>
                <span className="tabular-nums text-stone-600">
                  {formatMoney(st.grossMinor, currency)}
                </span>
              </div>
              <div className="divide-y divide-stone-200/70">
                {visible.map(({ line, qtyHint }) => {
                  const entry = map[line.key] ?? { purchased: false };
                  const actualVal =
                    entry.actualMinor !== undefined ? (entry.actualMinor / 100).toFixed(2) : '';
                  const diff =
                    entry.actualMinor !== undefined
                      ? entry.actualMinor - line.totals.grossMinor
                      : null;
                  return (
                    <div
                      key={line.key}
                      className={`flex flex-wrap items-center gap-3 px-4 py-2.5 text-xs ${
                        entry.purchased ? 'bg-emerald-50/35' : ''
                      }`}
                      data-testid={`shopping-row-${line.key}`}
                    >
                      <input
                        type="checkbox"
                        checked={entry.purchased}
                        onChange={(e) => patchEntry(line.key, { purchased: e.target.checked })}
                        aria-label={`Marchează cumpărat: ${line.description}`}
                        data-testid={`shopping-check-${line.key}`}
                        className="h-4 w-4 shrink-0 cursor-pointer accent-teal-700"
                      />
                      <div className="min-w-[12rem] flex-1">
                        <p
                          className={`font-medium ${
                            entry.purchased ? 'text-stone-500 line-through' : 'text-stone-900'
                          }`}
                        >
                          {line.description}
                        </p>
                        <p className="text-[11px] tabular-nums text-stone-500">
                          {qtyHint} · Estimat:{' '}
                          <strong>{formatMoney(line.totals.grossMinor, currency)}</strong>
                        </p>
                      </div>

                      <label className="flex items-center gap-1.5 text-[11px] text-stone-600">
                        <span>Magazin</span>
                        <input
                          type="text"
                          value={entry.store ?? ''}
                          placeholder="ex. Dedeman"
                          onChange={(e) => patchEntry(line.key, { store: e.target.value })}
                          className="h-7 w-28 rounded-lg border border-stone-200 bg-surface px-2 text-xs text-stone-800"
                        />
                      </label>

                      <label className="flex items-center gap-1.5 text-[11px] text-stone-600">
                        <span>Real ({currency})</span>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          defaultValue={actualVal}
                          key={`${line.key}-${actualVal === '' ? 'empty' : 'val'}`}
                          placeholder={(line.totals.grossMinor / 100).toFixed(2)}
                          onBlur={(e) => {
                            const raw = e.target.value.trim();
                            if (raw === '') {
                              patchEntry(line.key, { actualMinor: undefined });
                              return;
                            }
                            const num = Number(raw);
                            if (Number.isFinite(num) && num >= 0) {
                              patchEntry(line.key, {
                                actualMinor: Math.round(num * 100),
                                purchased: true,
                              });
                            }
                          }}
                          data-testid={`shopping-actual-${line.key}`}
                          className="h-7 w-24 rounded-lg border border-stone-200 bg-surface px-2 text-right text-xs tabular-nums text-stone-900"
                        />
                      </label>

                      {diff !== null ? (
                        <span
                          className={`min-w-[5rem] text-right text-[11px] font-semibold tabular-nums ${
                            diff <= 0 ? 'text-emerald-700' : 'text-red-700'
                          }`}
                        >
                          {diff > 0 ? '+' : ''}
                          {formatMoney(diff, currency)}
                        </span>
                      ) : (
                        <span className="min-w-[5rem]" />
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
