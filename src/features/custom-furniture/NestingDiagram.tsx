'use client';

import { useState } from 'react';
import type { NestingSummary } from '@/domain';

const PIECE_PALETTE = [
  '#0f766e',
  '#0369a1',
  '#b45309',
  '#4d7c0f',
  '#6d28d9',
  '#be123c',
  '#0e7490',
  '#a16207',
];

/**
 * Diagramă 2D de croiere (Sheet Nesting SVG) generată 100% local (offline, CSP-safe).
 * Afișează fiecare coală standard cu plăcile etichetate, dimensiuni, fibră, tăietură kerf 4 mm și % utilizare/pierdere.
 */
export function NestingDiagram({
  nesting,
  onSelectPiece,
}: {
  nesting: NestingSummary;
  onSelectPiece?: (label: string) => void;
}) {
  const [groupIdx, setGroupIdx] = useState(0);
  const [sheetIdx, setSheetIdx] = useState(0);
  const [showCuts, setShowCuts] = useState(true);

  if (nesting.groups.length === 0) {
    return (
      <p className="rounded-lg border border-dashed border-stone-200 p-3 text-center text-xs text-stone-500">
        Adaugă cel puțin o placă pentru a genera diagrama 2D de croiere pe coli.
      </p>
    );
  }

  const safeGroupIdx = Math.min(groupIdx, nesting.groups.length - 1);
  const group = nesting.groups[safeGroupIdx]!;
  const safeSheetIdx = Math.min(sheetIdx, Math.max(0, group.sheets.length - 1));
  const sheet = group.sheets[safeSheetIdx];

  return (
    <div className="space-y-2" data-testid="nesting-diagram">
      {/* Selector grup material + grosime */}
      <div className="flex flex-wrap gap-1">
        {nesting.groups.map((g, i) => (
          <button
            key={g.key}
            type="button"
            onClick={() => {
              setGroupIdx(i);
              setSheetIdx(0);
            }}
            data-testid={`nesting-group-${i}`}
            className={`rounded-md border px-2 py-1 text-[10px] font-medium transition-colors ${
              i === safeGroupIdx
                ? 'border-teal-700 bg-teal-50 text-teal-950'
                : 'border-stone-200 bg-surface-subtle text-stone-600 hover:bg-surface'
            }`}
          >
            {g.materialName} ({g.thicknessMm} mm) · {g.sheets.length}{' '}
            {g.sheets.length === 1 ? 'coală' : 'coli'}
          </button>
        ))}
      </div>

      {/* Selector coală din grup */}
      {group.sheets.length > 1 ? (
        <div className="flex items-center gap-1">
          {group.sheets.map((s, i) => (
            <button
              key={s.sheetIndex}
              type="button"
              onClick={() => setSheetIdx(i)}
              className={`rounded px-2 py-0.5 text-[10px] font-semibold tabular-nums ${
                i === safeSheetIdx
                  ? 'bg-stone-900 text-white'
                  : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
              }`}
            >
              {s.isOffcut ? `Rest #${s.sheetIndex}` : `Coala ${s.sheetIndex}`} ({s.utilizationPct}%)
            </button>
          ))}
        </div>
      ) : null}

      {group.oversizedLabels.length > 0 ? (
        <p className="rounded-md border border-amber-300 bg-amber-50 px-2 py-1 text-[10px] text-amber-900">
          Atenție: piese mai mari decât coala standard ({group.sheetWidthMm}×{group.sheetHeightMm}{' '}
          mm): {group.oversizedLabels.join(', ')}.
        </p>
      ) : null}

      {sheet ? (
        <div className="rounded-xl border border-stone-200 bg-stone-50 p-2">
          <div className="mb-1.5 flex flex-wrap items-center justify-between gap-1 text-[10px] text-stone-600">
            <span className="flex items-center gap-1.5 font-semibold">
              {sheet.isOffcut ? (
                <span className="rounded bg-amber-600 px-1.5 py-0.5 text-[9px] font-bold text-white uppercase">
                  Rest Atelier
                </span>
              ) : null}
              {sheet.isOffcut ? 'Rest' : 'Coala'} {sheet.sheetIndex}/{group.sheets.length} ·{' '}
              {sheet.sheetWidthMm} × {sheet.sheetHeightMm} mm
            </span>
            <div className="flex items-center gap-2">
              <label className="flex cursor-pointer items-center gap-1 text-[10px] text-stone-600">
                <input
                  type="checkbox"
                  checked={showCuts}
                  onChange={(e) => setShowCuts(e.target.checked)}
                  className="rounded border-stone-300"
                />
                <span>Ordine tăieturi ({sheet.cutSteps.length})</span>
              </label>
              <span className="tabular-nums">
                Utilizare <strong className="text-teal-800">{sheet.utilizationPct}%</strong> ·
                Pierdere <strong className="text-amber-700">{sheet.wastePct}%</strong>
              </span>
            </div>
          </div>

          <svg
            viewBox={`0 0 ${sheet.sheetWidthMm} ${sheet.sheetHeightMm}`}
            role="img"
            aria-label={`Diagramă croiere 2D ${group.materialName} coala ${sheet.sheetIndex}`}
            className="h-auto w-full rounded border border-stone-300 bg-white"
            data-testid="nesting-svg"
          >
            {/* Fundal coală brută (zona nefolosită = pierdere) */}
            <rect
              x={0}
              y={0}
              width={sheet.sheetWidthMm}
              height={sheet.sheetHeightMm}
              fill="#f5f5f4"
              stroke="#a8a29e"
              strokeWidth={12}
            />
            {sheet.placements.map((p, idx) => {
              const color = PIECE_PALETTE[idx % PIECE_PALETTE.length]!;
              const fontSize = Math.max(42, Math.min(82, Math.min(p.widthMm, p.heightMm) * 0.22));
              const showText = p.widthMm >= 180 && p.heightMm >= 110;
              return (
                <g
                  key={`${p.panelId}-${idx}`}
                  onClick={onSelectPiece ? () => onSelectPiece(p.label) : undefined}
                  style={onSelectPiece ? { cursor: 'pointer' } : undefined}
                >
                  <rect
                    x={p.xMm}
                    y={p.yMm}
                    width={p.widthMm}
                    height={p.heightMm}
                    fill={color}
                    fillOpacity={0.22}
                    stroke={color}
                    strokeWidth={10}
                  />
                  {showText ? (
                    <>
                      <text
                        x={p.xMm + p.widthMm / 2}
                        y={p.yMm + p.heightMm / 2 - fontSize * 0.28}
                        textAnchor="middle"
                        dominantBaseline="middle"
                        fontSize={fontSize}
                        fontWeight={700}
                        fill="#1c1917"
                      >
                        {p.label.length > 18 ? `${p.label.slice(0, 17)}…` : p.label}
                      </text>
                      <text
                        x={p.xMm + p.widthMm / 2}
                        y={p.yMm + p.heightMm / 2 + fontSize * 0.65}
                        textAnchor="middle"
                        dominantBaseline="middle"
                        fontSize={fontSize * 0.78}
                        fill="#44403c"
                      >
                        {p.widthMm}×{p.heightMm}
                        {p.rotated ? ' ↻' : ''}
                        {p.grainGroup ? ` [${p.grainGroup}]` : ''}
                      </text>
                    </>
                  ) : null}
                </g>
              );
            })}
            {/* Ordinea tăieturilor ghilotină pe circular (T1, T2…) */}
            {showCuts
              ? sheet.cutSteps.slice(0, 24).map((c) => {
                  const mx = (c.x1Mm + c.x2Mm) / 2;
                  const my = (c.y1Mm + c.y2Mm) / 2;
                  return (
                    <g key={`cut-${c.step}`}>
                      <line
                        x1={c.x1Mm}
                        y1={c.y1Mm}
                        x2={c.x2Mm}
                        y2={c.y2Mm}
                        stroke="#dc2626"
                        strokeWidth={8}
                        strokeDasharray="24 14"
                        opacity={0.7}
                      />
                      <circle cx={mx} cy={my} r={34} fill="#dc2626" opacity={0.9} />
                      <text
                        x={mx}
                        y={my + 2}
                        textAnchor="middle"
                        dominantBaseline="middle"
                        fontSize={32}
                        fontWeight={800}
                        fill="#ffffff"
                      >
                        {c.step}
                      </text>
                    </g>
                  );
                })
              : null}
          </svg>

          <p className="mt-1 text-[10px] text-stone-500">
            Pânză (kerf): {nesting.kerfMm} mm · Trim: {nesting.trimMm} mm · Piese pe coală:{' '}
            {sheet.placements.length} · Total grup: {group.usedAreaM2} m² / {group.totalSheetAreaM2}{' '}
            m² ({group.utilizationPct}% utilizat)
            {group.offcutsUsed > 0 ? ` · ${group.offcutsUsed} rest(uri) folosite` : ''}
          </p>
        </div>
      ) : null}
    </div>
  );
}
