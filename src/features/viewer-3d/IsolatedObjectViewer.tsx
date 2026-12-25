'use client';

import { Suspense, lazy, useMemo, useState, useSyncExternalStore } from 'react';
import { getFurnitureMaterialSpec, resolvePartMaterialId } from '@/domain';
import { assemblyToParts, buildParts, buildPreview, type Params } from '@/catalog';
import { downloadBlob, export3dFileName } from '@/lib/download';
import { ErrorBoundary } from '@/ui/ErrorBoundary';
import { Spinner } from '@/ui/feedback';
import { Export3DLoadingOverlay, Export3DMenu, type ExportMenuOptions } from './Export3DMenu';
import type { Export3DFormat, Export3DStage } from './export3d';
import type { GizmoHandle } from './gizmoMath';
import type {
  IsolatedCanvasProps,
  IsolatedDisplayMode,
  IsolatedViewPreset,
} from './IsolatedObjectCanvas';
import { webglAvailable } from './webgl';

const IsolatedObjectCanvas = lazy(() => import('./IsolatedObjectCanvas'));

const subscribeNever = () => () => {};
const webglStatus = (): 'ok' | 'unsupported' => (webglAvailable() ? 'ok' : 'unsupported');

export type { IsolatedDisplayMode, IsolatedViewPreset };

function FallbackPreview({
  recipe,
  sizeMm,
  params,
  colorHex,
  slotLooks,
  hideFronts,
  assembly,
  explodePct = 0,
}: Omit<IsolatedCanvasProps, 'viewPreset' | 'viewNonce'>) {
  const preview = useMemo(() => {
    if (assembly && assembly.parts.length > 0) {
      const parts = assemblyToParts(assembly, { hideFronts, explodePct });
      return buildPreview(parts, colorHex, 280, slotLooks);
    }
    const dims: [number, number, number] = [
      sizeMm.widthMm / 1000,
      sizeMm.heightMm / 1000,
      sizeMm.depthMm / 1000,
    ];
    const effective: Params = hideFronts ? { ...params, _hideFronts: true } : params;
    const { parts } = buildParts(recipe, dims, effective);
    return buildPreview(parts, colorHex, 280, slotLooks);
  }, [recipe, sizeMm, params, colorHex, slotLooks, hideFronts, assembly, explodePct]);

  return (
    <div
      className="flex h-full w-full flex-col items-center justify-center gap-3 p-6 text-center"
      data-testid="custom-preview-fallback"
    >
      <svg
        width={280}
        height={280}
        viewBox={preview.viewBox}
        role="img"
        aria-label="Previzualizare piesă mobilă la comandă"
        className="max-h-full max-w-full"
      >
        {preview.polygons.map((p, i) => (
          <polygon
            key={i}
            points={p.points}
            fill={p.fill}
            stroke={p.fill}
            strokeWidth={0.5}
            strokeLinejoin="round"
          />
        ))}
      </svg>
      <p className="text-xs text-stone-500">
        {assembly && assembly.parts.length === 0
          ? 'Pânză goală — adaugă prima placă din panoul din stânga'
          : 'Previzualizare izometrică vectorială (WebGL indisponibil)'}
      </p>
    </div>
  );
}

/**
 * Viewport 3D izolat interactiv (Puzzle Viewer) pentru studioul „Mobilă la comandă”.
 * Respectă regula depcruise `three-doar-in-viewer-3d` și se încarcă leneș doar la nevoie.
 */
export function IsolatedObjectViewer({
  recipe,
  sizeMm,
  params,
  colorHex,
  slotLooks,
  hideFronts,
  viewPreset,
  viewNonce,
  showDimensions = true,
  pieceName = 'Mobila la comanda',
  assembly,
  selectedPartId = null,
  onSelectPart,
  hoveredPartId = null,
  onHoverPart,
  explodePct = 0,
  openFrontsPct = 0,
  displayMode = 'solid',
  collidingPartIds = [],
  onMovePart,
}: IsolatedCanvasProps & { pieceName?: string }) {
  const webgl = useSyncExternalStore(subscribeNever, webglStatus, () => 'checking' as const);
  const [exportStage, setExportStage] = useState<Export3DStage | null>(null);
  const [exportFormat, setExportFormat] = useState<Export3DFormat | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [dragPreview, setDragPreview] = useState<{
    dx: number;
    dy: number;
    dz: number;
    handle: GizmoHandle;
  } | null>(null);

  const selectedPart = useMemo(
    () =>
      assembly && selectedPartId
        ? (assembly.parts.find((p) => p.id === selectedPartId) ?? null)
        : null,
    [assembly, selectedPartId],
  );
  const selectedMatSpec = useMemo(
    () =>
      selectedPart && assembly
        ? getFurnitureMaterialSpec(resolvePartMaterialId(assembly, selectedPart))
        : null,
    [assembly, selectedPart],
  );

  const handleExport = async (opts: ExportMenuOptions) => {
    setExportError(null);
    setExportFormat(opts.format);
    setExportStage({ label: 'Încarc modulul de export 3D…', progress: 10 });
    try {
      const { exportPiece3D } = await import('./export3d');
      const out = await exportPiece3D(
        {
          name: pieceName,
          recipe,
          sizeMm: assembly ? assembly.size : sizeMm,
          params,
          colorHex,
          slotLooks,
          hideFronts,
          ...(assembly ? { assembly } : {}),
        },
        opts.format,
        setExportStage,
      );
      downloadBlob(export3dFileName(pieceName, opts.format), out.blob);
    } catch {
      setExportError('Exportul 3D a eșuat. Încearcă din nou sau alege alt format.');
    } finally {
      setExportStage(null);
      setExportFormat(null);
    }
  };

  const dims = assembly ? assembly.size : sizeMm;

  return (
    <div
      className="relative flex h-full w-full flex-1 flex-col overflow-hidden bg-canvas"
      data-testid="custom-3d-viewport"
      data-hide-fronts={hideFronts}
      data-view-preset={viewPreset}
      data-explode-pct={explodePct}
      data-display-mode={displayMode}
      data-selected-part={selectedPartId ?? ''}
      data-part-count={assembly?.parts.length ?? 0}
    >
      {webgl === 'unsupported' ? (
        <FallbackPreview
          recipe={recipe}
          sizeMm={dims}
          params={params}
          colorHex={colorHex}
          slotLooks={slotLooks}
          hideFronts={hideFronts}
          assembly={assembly}
          explodePct={explodePct}
        />
      ) : webgl === 'checking' ? (
        <div className="flex h-full items-center justify-center">
          <Spinner label="Se pregătește previzualizarea 3D…" />
        </div>
      ) : (
        <ErrorBoundary
          label="previzualizarea 3D a piesei"
          fallback={() => (
            <FallbackPreview
              recipe={recipe}
              sizeMm={dims}
              params={params}
              colorHex={colorHex}
              slotLooks={slotLooks}
              hideFronts={hideFronts}
              assembly={assembly}
              explodePct={explodePct}
            />
          )}
        >
          <Suspense
            fallback={
              <div className="flex h-full items-center justify-center">
                <Spinner label="Se încarcă scena 3D…" />
              </div>
            }
          >
            <IsolatedObjectCanvas
              recipe={recipe}
              sizeMm={dims}
              params={params}
              colorHex={colorHex}
              slotLooks={slotLooks}
              hideFronts={hideFronts}
              viewPreset={viewPreset}
              viewNonce={viewNonce}
              assembly={assembly}
              selectedPartId={selectedPartId}
              onSelectPart={onSelectPart}
              hoveredPartId={hoveredPartId}
              onHoverPart={onHoverPart}
              explodePct={explodePct}
              openFrontsPct={openFrontsPct}
              displayMode={displayMode}
              showDimensions={showDimensions}
              collidingPartIds={collidingPartIds}
              onMovePart={onMovePart}
              onPartDragPreview={setDragPreview}
            />
          </Suspense>
        </ErrorBoundary>
      )}

      {/* Cote globale L × A × H + selecție placă activă */}
      {showDimensions ? (
        <div
          className="pointer-events-none absolute top-3 left-3 z-10 flex max-w-[70%] flex-col gap-1.5"
          data-testid="custom-dimensions-overlay"
        >
          <div className="flex flex-wrap gap-1.5">
            {[
              ['L', dims.widthMm],
              ['A', dims.depthMm],
              ['H', dims.heightMm],
            ].map(([label, val]) => (
              <span
                key={label}
                className="rounded-full border border-stone-200/90 bg-surface/90 px-2.5 py-0.5 text-[11px] font-medium tabular-nums text-stone-800 shadow-xs backdrop-blur-md"
              >
                <span className="text-stone-400">{label}</span> {val} mm
              </span>
            ))}
          </div>
          {selectedPart ? (
            <div
              className="inline-flex w-fit flex-wrap items-center gap-1.5 rounded-lg border border-teal-600/40 bg-teal-50/92 px-2.5 py-1 text-[11px] font-medium text-teal-950 shadow-xs backdrop-blur-md"
              data-testid="selected-part-overlay"
            >
              <span className="font-semibold">{selectedPart.name}</span>
              <span className="tabular-nums text-teal-800">
                {selectedPart.widthMm} × {selectedPart.depthMm} × {selectedPart.heightMm} mm (g:{' '}
                {selectedPart.thicknessMm} mm)
              </span>
              {selectedMatSpec ? (
                <span className="text-teal-700">· {selectedMatSpec.name}</span>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Badge live la tragerea unei plăci pe săgețile 3D stil Unity */}
      {dragPreview ? (
        <div
          role="status"
          data-testid="puzzle-gizmo-hud"
          className="pointer-events-none absolute top-14 left-1/2 z-20 flex -translate-x-1/2 items-center gap-2 rounded-full border border-teal-600/40 bg-surface/95 px-3 py-1 text-xs font-medium tabular-nums text-stone-900 shadow-md backdrop-blur-md"
        >
          <span className="font-semibold text-teal-800">
            {dragPreview.handle === 'x'
              ? 'Axă X'
              : dragPreview.handle === 'y'
                ? 'Axă Y'
                : dragPreview.handle === 'z'
                  ? 'Axă Z'
                  : 'Plan X+Z'}
          </span>
          <span>
            ΔX {dragPreview.dx >= 0 ? `+${dragPreview.dx}` : dragPreview.dx} · ΔY{' '}
            {dragPreview.dy >= 0 ? `+${dragPreview.dy}` : dragPreview.dy} · ΔZ{' '}
            {dragPreview.dz >= 0 ? `+${dragPreview.dz}` : dragPreview.dz} mm
          </span>
        </div>
      ) : null}

      {/* Meniu flotant de export 3D pentru piesa configurată */}
      <div className="absolute top-3 right-3 z-20 rounded-full border border-stone-200/90 bg-surface/92 px-1.5 py-1 shadow-md backdrop-blur-md">
        <Export3DMenu
          busyStage={exportStage}
          error={exportError}
          onClearError={() => setExportError(null)}
          onExport={handleExport}
        />
      </div>

      <Export3DLoadingOverlay stage={exportStage} format={exportFormat} />
    </div>
  );
}
