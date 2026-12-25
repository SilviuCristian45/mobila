'use client';

import { useEffect, useRef, useState } from 'react';
import { AUTOSAVE_INTERVALS, writeAutosavePrefs } from '@/lib/autosave-prefs';
import { formatDateTime } from '@/lib/format';
import type { ProjectSession, SessionState } from '@/state/session';
import { Button } from '@/ui/Button';

/**
 * Control compact în bara de sus pentru opțiunile de salvare automată (Autosave ON/OFF, interval)
 * și salvare manuală imediată (`Ctrl+S`).
 */
export function AutosaveControl({
  session,
  state,
}: {
  session: ProjectSession;
  state: SessionState;
}) {
  const [open, setOpen] = useState(false);
  const hostRef = useRef<HTMLDivElement>(null);
  const editable = !state.readOnly && !state.conflict && state.status !== 'closed';

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (hostRef.current && !hostRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const applyPrefs = (next: { enabled: boolean; intervalMs: number }) => {
    session.setAutosave(next);
    writeAutosavePrefs(state.projectId, next);
  };

  const activeInterval = AUTOSAVE_INTERVALS.find((i) => i.ms === state.autosaveIntervalMs);

  return (
    <div ref={hostRef} className="relative flex items-center gap-1">
      {!state.autosaveEnabled && state.hasUnsavedChanges && editable ? (
        <Button
          size="xs"
          variant="primary"
          onClick={() => void session.flush()}
          data-testid="save-now-inline"
          title="Salvează acum modificările (Ctrl+S)"
          className="h-6 rounded-full px-2.5 text-[11px]"
        >
          Salvează
        </Button>
      ) : null}

      <button
        type="button"
        aria-expanded={open}
        aria-label="Opțiuni salvare automată (Autosave)"
        title={
          state.autosaveEnabled
            ? `Salvare automată activă (${activeInterval?.label ?? `${state.autosaveIntervalMs}ms`})`
            : 'Salvare automată oprită (salvează manual cu Ctrl+S)'
        }
        onClick={() => setOpen((v) => !v)}
        data-testid="autosave-menu-toggle"
        className={`inline-flex h-6 shrink-0 items-center gap-1 rounded-full border px-2 text-[11px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-teal-700 ${
          state.autosaveEnabled
            ? 'border-stone-200 bg-surface-subtle text-stone-700 hover:bg-stone-100'
            : 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100/70'
        }`}
      >
        <span
          aria-hidden="true"
          className={`h-1.5 w-1.5 rounded-full ${
            state.autosaveEnabled ? 'bg-teal-600' : 'bg-amber-500'
          }`}
        />
        <span className="hidden md:inline">
          {state.autosaveEnabled ? `Auto ${activeInterval?.short ?? ''}`.trim() : 'Auto oprit'}
        </span>
      </button>

      {open ? (
        <div
          className="absolute left-0 top-full z-40 mt-1.5 w-64 space-y-2.5 rounded-2xl border border-stone-200 bg-surface p-3 text-xs shadow-xl"
          data-testid="autosave-popover"
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="font-semibold text-stone-900">Salvare automată</p>
              <p className="text-[10px] text-stone-500">Setare păstrată per proiect</p>
            </div>
            <label className="inline-flex cursor-pointer items-center gap-1.5">
              <input
                type="checkbox"
                checked={state.autosaveEnabled}
                disabled={!editable}
                onChange={(e) =>
                  applyPrefs({
                    enabled: e.target.checked,
                    intervalMs: state.autosaveIntervalMs,
                  })
                }
                aria-label="Activează salvarea automată"
                data-testid="autosave-toggle"
                className="h-4 w-4 accent-teal-700"
              />
              <span className="text-[11px] font-medium text-stone-700">
                {state.autosaveEnabled ? 'Pornit' : 'Oprit'}
              </span>
            </label>
          </div>

          {state.autosaveEnabled ? (
            <div className="space-y-1 border-t border-stone-200/80 pt-2">
              <p className="text-[10px] font-semibold tracking-wide text-stone-500 uppercase">
                Frecvență salvare
              </p>
              <div className="grid grid-cols-2 gap-1">
                {AUTOSAVE_INTERVALS.map((opt) => {
                  const selected = state.autosaveIntervalMs === opt.ms;
                  return (
                    <button
                      key={opt.ms}
                      type="button"
                      disabled={!editable}
                      aria-pressed={selected}
                      onClick={() => applyPrefs({ enabled: true, intervalMs: opt.ms })}
                      data-testid={`autosave-interval-${opt.ms}`}
                      className={`rounded-lg border px-2 py-1 text-[11px] font-medium transition-colors ${
                        selected
                          ? 'border-teal-600 bg-teal-50 text-teal-900'
                          : 'border-stone-200 bg-surface-subtle text-stone-600 hover:bg-stone-100'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <p className="rounded-lg bg-amber-50 p-2 text-[11px] text-amber-900">
              Autosave este oprit. Folosește <strong>Salvează acum</strong> sau{' '}
              <kbd className="rounded border border-amber-300 bg-white px-1 font-mono text-[10px]">
                Ctrl+S
              </kbd>{' '}
              pentru a salva modificările.
            </p>
          )}

          <div className="space-y-1.5 border-t border-stone-200/80 pt-2">
            <Button
              size="xs"
              variant="primary"
              className="w-full"
              disabled={!editable || !state.hasUnsavedChanges}
              onClick={() => {
                void session.flush();
                setOpen(false);
              }}
              data-testid="save-now"
            >
              {state.hasUnsavedChanges
                ? 'Salvează acum (Ctrl+S)'
                : 'Toate modificările sunt salvate'}
            </Button>
            {state.lastSavedAt ? (
              <p className="text-center text-[10px] text-stone-500">
                Ultima salvare: {formatDateTime(state.lastSavedAt)}
              </p>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
