'use client';

import { useId, useState } from 'react';

/**
 * Câmp numeric live la milimetru: actualizează imediat la tastare validă (fără blocaj pe blur),
 * oferă butoane rapide (-10 / -1 / +1 / +10 mm) și slider opțional.
 */
export function LiveMmInput({
  label,
  value,
  min = 0,
  max = 6000,
  sliderMin,
  sliderMax,
  showSlider = false,
  showSteppers = true,
  disabled = false,
  unit = 'mm',
  testId,
  onChange,
}: {
  label: string;
  value: number;
  min?: number;
  max?: number;
  sliderMin?: number;
  sliderMax?: number;
  showSlider?: boolean;
  showSteppers?: boolean;
  disabled?: boolean;
  unit?: string;
  testId?: string;
  onChange: (next: number) => void;
}) {
  const id = useId();
  const [draft, setDraft] = useState<string | null>(null);

  const clamp = (n: number) => Math.max(min, Math.min(max, Math.round(n)));

  const commit = (raw: string) => {
    const parsed = Number(raw);
    if (Number.isFinite(parsed)) {
      onChange(clamp(parsed));
    }
    setDraft(null);
  };

  const sMin = sliderMin ?? min;
  const sMax = sliderMax ?? Math.min(max, Math.max(value + 600, 3000));

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-1">
        <label htmlFor={id} className="text-[11px] font-medium text-stone-600">
          {label}
        </label>
        <span className="text-[10px] tabular-nums text-stone-400">
          {min}–{max} {unit}
        </span>
      </div>
      <div className="flex items-center gap-1">
        <div className="relative flex-1">
          <input
            id={id}
            type="number"
            inputMode="numeric"
            min={min}
            max={max}
            disabled={disabled}
            data-testid={testId}
            value={draft ?? String(value)}
            onChange={(e) => {
              const raw = e.target.value;
              setDraft(raw);
              const parsed = Number(raw);
              if (raw.trim() !== '' && Number.isFinite(parsed)) {
                const rounded = Math.round(parsed);
                if (rounded >= min && rounded <= max) {
                  onChange(rounded);
                }
              }
            }}
            onBlur={() => {
              if (draft !== null) commit(draft);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && draft !== null) {
                e.preventDefault();
                commit(draft);
              } else if (e.key === 'Escape' && draft !== null) {
                e.stopPropagation();
                setDraft(null);
              }
            }}
            className="min-h-8 w-full rounded-lg border border-stone-200 bg-surface-subtle px-2 py-1 pr-8 text-[13px] tabular-nums text-stone-900 transition-colors hover:border-stone-300 focus-visible:border-teal-600 focus-visible:bg-surface focus-visible:outline-2 focus-visible:outline-teal-700 disabled:cursor-not-allowed disabled:bg-stone-100 disabled:text-stone-500"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 text-[10px] font-medium text-stone-400"
          >
            {unit}
          </span>
        </div>
        {showSteppers ? (
          <div className="flex shrink-0 items-center gap-0.5">
            {([-10, -1, 1, 10] as const).map((delta) => (
              <button
                key={delta}
                type="button"
                disabled={disabled}
                aria-label={`${label} ${delta > 0 ? `+${delta}` : delta} ${unit}`}
                data-testid={testId ? `${testId}-step-${delta}` : undefined}
                onClick={() => {
                  setDraft(null);
                  onChange(clamp(value + delta));
                }}
                className="flex h-7 min-w-[26px] items-center justify-center rounded-md border border-stone-200 bg-surface px-1 text-[10px] font-semibold tabular-nums text-stone-700 transition-colors hover:border-stone-300 hover:bg-stone-100 disabled:opacity-40"
              >
                {delta > 0 ? `+${delta}` : delta}
              </button>
            ))}
          </div>
        ) : null}
      </div>
      {showSlider ? (
        <input
          type="range"
          aria-label={`Slider ${label}`}
          min={sMin}
          max={sMax}
          step={1}
          disabled={disabled}
          value={Math.max(sMin, Math.min(sMax, value))}
          onChange={(e) => {
            setDraft(null);
            onChange(clamp(Number(e.target.value)));
          }}
          className="h-1.5 w-full cursor-pointer accent-teal-700"
        />
      ) : null}
    </div>
  );
}
