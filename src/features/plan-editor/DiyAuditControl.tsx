'use client';

import { useState } from 'react';
import type { AuditFinding, ProjectAuditReport } from '@/domain';

const SEVERITY_BADGE: Record<AuditFinding['severity'], { label: string; cls: string }> = {
  error: { label: 'Critic', cls: 'bg-red-100 text-red-800' },
  warning: { label: 'Atenție', cls: 'bg-amber-100 text-amber-900' },
  info: { label: 'Sfat', cls: 'bg-sky-100 text-sky-900' },
};

export function DiyAuditControl({
  report,
  showClearances,
  onToggleClearances,
  onSelectFinding,
}: {
  report: ProjectAuditReport;
  showClearances: boolean;
  onToggleClearances: () => void;
  onSelectFinding: (f: AuditFinding) => void;
}) {
  const [open, setOpen] = useState(false);
  const issuesCount = report.counts.error + report.counts.warning;
  const pillBadgeCls =
    report.counts.error > 0
      ? 'bg-red-600 text-white'
      : report.counts.warning > 0
        ? 'bg-amber-600 text-white'
        : 'bg-emerald-600 text-white';

  return (
    <div className="pointer-events-auto relative">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        data-testid="diy-audit-toggle"
        className={`inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-[11px] font-medium shadow-sm backdrop-blur-md transition-colors ${
          open || showClearances
            ? 'border-teal-300 bg-teal-50/95 text-teal-900'
            : 'border-stone-200/90 bg-surface/92 text-stone-700 hover:bg-surface'
        }`}
      >
        Audit DIY
        <span
          className={`rounded-full px-1.5 py-0.2 text-[10px] font-semibold tabular-nums ${pillBadgeCls}`}
          data-testid="diy-audit-badge"
        >
          {issuesCount > 0 ? issuesCount : `${report.score}`}
        </span>
      </button>

      {open ? (
        <div
          className="absolute right-0 mt-1.5 w-80 space-y-2.5 rounded-2xl border border-stone-200 bg-surface/98 p-3 text-xs shadow-xl backdrop-blur-md"
          data-testid="diy-audit-popover"
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-[11px] font-semibold tracking-wide text-stone-500 uppercase">
                Verificare DIY (Offline)
              </p>
              <p className="text-[11px] text-stone-600">
                Coliziuni, uși, ergonomie, lumină & scări
              </p>
            </div>
            <div className="text-right">
              <span
                className="text-base font-bold tabular-nums text-stone-900"
                data-testid="diy-audit-score"
              >
                {report.score}
              </span>
              <span className="text-[10px] text-stone-500">/100</span>
            </div>
          </div>

          <label className="flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-stone-200/80 bg-surface-subtle px-2.5 py-1.5 text-[11px] font-medium text-stone-800">
            <span>Arată zone degajare (Ergonomie 2D)</span>
            <input
              type="checkbox"
              checked={showClearances}
              onChange={onToggleClearances}
              data-testid="diy-clearances-toggle"
              className="h-3.5 w-3.5 accent-teal-700"
            />
          </label>

          <div className="grid grid-cols-3 gap-1 text-center text-[10px]">
            <div className="rounded-lg bg-red-50 px-1.5 py-1 text-red-900">
              Critice: <strong>{report.counts.error}</strong>
            </div>
            <div className="rounded-lg bg-amber-50 px-1.5 py-1 text-amber-900">
              Atenție: <strong>{report.counts.warning}</strong>
            </div>
            <div className="rounded-lg bg-sky-50 px-1.5 py-1 text-sky-900">
              Sfaturi: <strong>{report.counts.info}</strong>
            </div>
          </div>

          {report.findings.length === 0 ? (
            <p className="rounded-xl bg-emerald-50 p-2.5 text-[11px] text-emerald-900">
              Excelent! Nu am detectat coliziuni, uși blocate sau probleme de ergonomie pe acest
              plan.
            </p>
          ) : (
            <ul
              className="max-h-64 space-y-1.5 overflow-y-auto pr-0.5"
              data-testid="diy-audit-list"
            >
              {report.findings.map((f) => {
                const badge = SEVERITY_BADGE[f.severity];
                return (
                  <li key={f.id}>
                    <button
                      type="button"
                      onClick={() => {
                        onSelectFinding(f);
                        setOpen(false);
                      }}
                      className="w-full rounded-xl border border-stone-200/80 bg-surface-subtle p-2 text-left transition-colors hover:border-teal-400 hover:bg-teal-50/40"
                    >
                      <div className="flex items-start justify-between gap-1.5">
                        <span className="font-semibold text-stone-900">{f.title}</span>
                        <span
                          className={`shrink-0 rounded px-1.5 py-0.5 text-[9px] font-semibold uppercase ${badge.cls}`}
                        >
                          {badge.label}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-stone-600">{f.detail}</p>
                      <p className="mt-1 text-[10px] font-medium text-teal-800">
                        Sfat DIY: {f.tip}
                      </p>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      ) : null}
    </div>
  );
}
