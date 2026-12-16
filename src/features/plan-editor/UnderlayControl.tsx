'use client';

import { useRef, useState } from 'react';
import { Button } from '@/ui/Button';
import { IconTrash, IconUpload } from '@/ui/icons';
import type { PlanUnderlay } from './PlanCanvas';

/** Control pentru importul unei schițe / releveu de fundal (PNG/JPG/SVG) cu opacitate și calibrare pe scară (mm). */
export function UnderlayControl({
  underlay,
  onChange,
}: {
  underlay: PlanUnderlay | null;
  onChange: (next: PlanUnderlay | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [aspect, setAspect] = useState(1.4);

  const handleFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const url = typeof reader.result === 'string' ? reader.result : null;
      if (!url) return;
      const img = new Image();
      img.onload = () => {
        const ratio =
          img.naturalWidth > 0 && img.naturalHeight > 0
            ? img.naturalWidth / img.naturalHeight
            : 1.4;
        setAspect(ratio);
        const defaultWidthMm = 10000;
        onChange({
          url,
          xMm: 0,
          yMm: 0,
          widthMm: defaultWidthMm,
          heightMm: Math.round(defaultWidthMm / ratio),
          opacity: 0.45,
        });
      };
      img.onerror = () => {
        onChange({
          url,
          xMm: 0,
          yMm: 0,
          widthMm: 10000,
          heightMm: 7000,
          opacity: 0.45,
        });
      };
      img.src = url;
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="pointer-events-auto relative">
      <input
        ref={inputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/svg+xml"
        className="sr-only"
        aria-hidden="true"
        tabIndex={-1}
        data-testid="underlay-input"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) handleFile(f);
        }}
      />
      <button
        type="button"
        aria-expanded={open}
        aria-label="Schiță fundal"
        title="Încarcă și calibrează o schiță / releveu de fundal"
        onClick={() => setOpen((v) => !v)}
        data-testid="underlay-toggle"
        className={`inline-flex h-7 items-center gap-1 rounded-full border px-2.5 text-[11px] font-medium shadow-sm backdrop-blur-md transition-colors ${
          underlay
            ? 'border-teal-300 bg-teal-50/95 text-teal-900'
            : 'border-stone-200/90 bg-surface/92 text-stone-700 hover:bg-surface'
        }`}
      >
        <IconUpload size={12} />
        <span className="hidden 2xl:inline">Schiță fundal</span>
      </button>

      {open ? (
        <div
          className="absolute right-0 mt-1.5 w-64 space-y-2.5 rounded-2xl border border-stone-200 bg-surface/98 p-3 text-xs shadow-xl backdrop-blur-md"
          data-testid="underlay-popover"
        >
          <p className="text-[11px] font-semibold tracking-wide text-stone-500 uppercase">
            Import plan / schiță fundal
          </p>
          <Button
            size="xs"
            variant="secondary"
            className="w-full"
            onClick={() => inputRef.current?.click()}
            data-testid="underlay-upload-btn"
          >
            <IconUpload size={12} />
            {underlay ? 'Schimbă imaginea' : 'Încarcă PNG / JPG / SVG'}
          </Button>
          {underlay ? (
            <>
              <label className="block space-y-1 text-[11px] text-stone-700">
                <span>Opacitate ({Math.round(underlay.opacity * 100)}%)</span>
                <input
                  type="range"
                  min={0.1}
                  max={0.9}
                  step={0.05}
                  value={underlay.opacity}
                  onChange={(e) => onChange({ ...underlay, opacity: Number(e.target.value) })}
                  className="w-full accent-teal-700"
                />
              </label>
              <label className="block space-y-1 text-[11px] text-stone-700">
                <span>Calibrare lățime totală (mm)</span>
                <input
                  type="number"
                  min={1000}
                  max={100000}
                  step={100}
                  value={underlay.widthMm}
                  data-testid="underlay-scale-width"
                  onChange={(e) => {
                    const w = Math.max(500, Number(e.target.value) || 10000);
                    onChange({ ...underlay, widthMm: w, heightMm: Math.round(w / aspect) });
                  }}
                  className="w-full rounded-lg border border-stone-200 bg-surface-subtle px-2 py-1 text-xs tabular-nums"
                />
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                <label className="block space-y-0.5 text-[10px] text-stone-600">
                  <span>Decalaj X (mm)</span>
                  <input
                    type="number"
                    step={100}
                    value={underlay.xMm}
                    onChange={(e) => onChange({ ...underlay, xMm: Number(e.target.value) || 0 })}
                    className="w-full rounded-lg border border-stone-200 bg-surface-subtle px-2 py-1 text-xs tabular-nums"
                  />
                </label>
                <label className="block space-y-0.5 text-[10px] text-stone-600">
                  <span>Decalaj Y (mm)</span>
                  <input
                    type="number"
                    step={100}
                    value={underlay.yMm}
                    onChange={(e) => onChange({ ...underlay, yMm: Number(e.target.value) || 0 })}
                    className="w-full rounded-lg border border-stone-200 bg-surface-subtle px-2 py-1 text-xs tabular-nums"
                  />
                </label>
              </div>
              <Button
                size="xs"
                variant="danger"
                className="w-full"
                onClick={() => onChange(null)}
                data-testid="underlay-clear"
              >
                <IconTrash size={12} />
                Elimină schița
              </Button>
            </>
          ) : (
            <p className="text-[11px] text-stone-500">
              Încarcă o poză de releveu sau schiță cadastrală, calibrează lățimea reală și trasează
              pereții direct peste ea.
            </p>
          )}
        </div>
      ) : null}
    </div>
  );
}
