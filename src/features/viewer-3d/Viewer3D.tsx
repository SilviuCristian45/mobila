'use client';

import {
  Suspense,
  lazy,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import {
  InvalidDocumentError,
  resizeAssemblySmart,
  sortedLevels,
  updateObject,
  type FinishTarget,
  type ObjectPatch,
  type ProjectDocument,
  type SceneDescription,
} from '@/domain';
import { resolveRecipe } from '@/catalog';
import { downloadBlob, export3dFileName } from '@/lib/download';
import { formatLength } from '@/lib/format';
import { selectScene } from '@/state/selectors';
import type { ProjectSession } from '@/state/session';
import { Button } from '@/ui/Button';
import { ErrorBoundary } from '@/ui/ErrorBoundary';
import { Alert, Spinner } from '@/ui/feedback';
import {
  IconCamera,
  IconCatalog,
  IconCutaway,
  IconDownload,
  IconEye,
  IconFit,
  IconFocus,
  IconMaterials,
  IconPanelRight,
  IconRotateCcw,
  IconRotateCw,
  IconSunMoon,
  IconTrash,
} from '@/ui/icons';
import { Export3DLoadingOverlay, Export3DMenu, type ExportMenuOptions } from './Export3DMenu';
import type { Export3DFormat, Export3DStage } from './export3d';
import type { GizmoHandle, GizmoMode, SizeMm } from './gizmoMath';
import type {
  CameraBookmarkPose,
  CameraControllerHandle,
  CameraPreset3D,
  SceneStats,
} from './ViewerCanvas';
import { webglAvailable } from './webgl';

const ViewerCanvas = lazy(() => import('./ViewerCanvas'));

const subscribeNever = () => () => {};
const webglStatus = (): 'ok' | 'unsupported' => (webglAvailable() ? 'ok' : 'unsupported');

type SceneResult = { ok: true; scene: SceneDescription } | { ok: false; error: Error };

function computeScene(doc: ProjectDocument): SceneResult {
  try {
    return { ok: true, scene: selectScene(doc) };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e : new Error(String(e)) };
  }
}

function RenderBoundary({ children, onRetry }: { children: ReactNode; onRetry: () => void }) {
  return (
    <ErrorBoundary
      label="vizualizarea 3D"
      onReset={onRetry}
      fallback={({ reset }) => (
        <div className="flex h-full items-center justify-center p-4">
          <Alert
            tone="error"
            title="Vizualizarea 3D a întâmpinat o eroare"
            testId="viewer3d-render-error"
            actions={<Button onClick={reset}>Încearcă din nou</Button>}
          >
            Imaginea 3D nu a putut fi afișată (de exemplu din cauza plăcii video sau a browserului).
            Planul 2D și proiectul nu sunt afectate; ce era salvat a rămas salvat.
          </Alert>
        </div>
      )}
    >
      {children}
    </ErrorBoundary>
  );
}

const railBtn = (active: boolean) =>
  `flex h-9 w-9 items-center justify-center rounded-lg transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-teal-700 ${
    active
      ? 'bg-teal-50 text-teal-800 shadow-2xs ring-1 ring-teal-700/25'
      : 'text-stone-600 hover:bg-stone-100 hover:text-stone-950'
  }`;

/**
 * Vizualizarea 3D în arhitectura „Full-Viewport Studio”:
 * - Left Tool Rail (Catalog, Materiale) + Left Drawer retractabil
 * - Viewport 3D full-bleed cu Floating Top Controls Pill și Bottom-Left Micro-Badge
 * - Right Contextual Inspector pentru obiectul selectat
 */
export function Viewer3D({
  doc,
  session,
  editable = false,
  selectedObjectId = null,
  onSelectObject,
  selectedSurface = null,
  onSelectSurface,
  sidePanel,
  side = null,
  onSideChange,
  leftDrawerContent,
  leftDrawerRef,
}: {
  doc: ProjectDocument;
  session?: ProjectSession;
  editable?: boolean;
  selectedObjectId?: string | null;
  onSelectObject?: (id: string | null) => void;
  selectedSurface?: FinishTarget | null;
  onSelectSurface?: (s: FinishTarget | null) => void;
  sidePanel?: ReactNode;
  side?: 'catalog' | 'materials' | null;
  onSideChange?: (s: 'catalog' | 'materials' | null) => void;
  leftDrawerContent?: ReactNode;
  leftDrawerRef?: (el: HTMLDivElement | null) => void;
}) {
  const result = useMemo(() => computeScene(doc), [doc]);
  const webgl = useSyncExternalStore(subscribeNever, webglStatus, () => 'checking' as const);
  const [resetNonce, setResetNonce] = useState(0);
  const [preset, setPreset] = useState<CameraPreset3D>('perspective');
  const cameraHandleRef = useRef<CameraControllerHandle | null>(null);
  const [hoveredObjectId, setHoveredObjectId] = useState<string | null>(null);
  const [bookmarksOpen, setBookmarksOpen] = useState(false);
  const [bookmarks, setBookmarks] = useState<
    Array<{ id: string; name: string; pose: CameraBookmarkPose }>
  >(() => {
    try {
      const raw = localStorage.getItem(`rc:cam-bookmarks:${doc.id}`);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  const saveBookmarks = (next: Array<{ id: string; name: string; pose: CameraBookmarkPose }>) => {
    setBookmarks(next);
    try {
      localStorage.setItem(`rc:cam-bookmarks:${doc.id}`, JSON.stringify(next));
    } catch {
      /* fără stocare */
    }
  };
  const jumpPreset = (next: CameraPreset3D) => {
    setPreset(next);
    setResetNonce((n) => n + 1);
  };
  const [cutaway, setCutaway] = useState(false);
  const [sectionCutM, setSectionCutM] = useState<number | null>(null);
  const [levelFilter, setLevelFilter] = useState<string | null>(null);
  const [sunHour, setSunHour] = useState(13);
  const [northDeg, setNorthDeg] = useState(0);
  const [shadows, setShadows] = useState(true);
  const [sunOpen, setSunOpen] = useState(false);
  const [walkthrough, setWalkthrough] = useState(false);
  const [thirdPerson, setThirdPerson] = useState(false);

  // Tasta Escape iese rapid din modul Third-Person
  useEffect(() => {
    if (!thirdPerson) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setThirdPerson(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [thirdPerson]);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const levels = useMemo(() => sortedLevels(doc), [doc]);
  const activeLevelFilter = levelFilter && doc.levels[levelFilter] ? levelFilter : null;
  const [focusNonce, setFocusNonce] = useState(0);
  const [contextLost, setContextLost] = useState(false);
  const [retryNonce, setRetryNonce] = useState(0);
  const [stats, setStats] = useState<SceneStats | null>(null);
  const [inspectorOpen, setInspectorOpen] = useState(true);
  const [exportStage, setExportStage] = useState<Export3DStage | null>(null);
  const [exportFormat, setExportFormat] = useState<Export3DFormat | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [gizmoMode, setGizmoMode] = useState<GizmoMode>('move');
  const [movePreview, setMovePreview] = useState<{
    dx: number;
    dy: number;
    dz: number;
    handle: GizmoHandle;
  } | null>(null);
  const [scalePreview, setScalePreview] = useState<{
    size: SizeMm;
    handle: GizmoHandle;
  } | null>(null);

  const handleRotateSelected3D = () => {
    if (!session || !editable || !selectedObjectId) return;
    session.apply('Rotește obiectul în 3D', (d) => {
      const obj = d.objects[selectedObjectId];
      if (!obj) return { ok: false, error: 'Obiectul nu mai există.' };
      return updateObject(d, selectedObjectId, {
        rotationDeg: (obj.rotationDeg + 90) % 360,
      });
    });
  };

  // Scurtături stil Unity: W = Mută, R = Scalează, E = Rotește 90° (doar când nu scrii într-un câmp și nu ești în modul Plimbare)
  useEffect(() => {
    if (!editable || walkthrough) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName))) return;
      const k = e.key.toLowerCase();
      if (k === 'w') setGizmoMode('move');
      else if (k === 'r') setGizmoMode('scale');
      else if (k === 'e' && session && selectedObjectId) {
        e.preventDefault();
        session.apply('Rotește obiectul în 3D', (d) => {
          const obj = d.objects[selectedObjectId];
          if (!obj) return { ok: false, error: 'Obiectul nu mai există.' };
          return updateObject(d, selectedObjectId, {
            rotationDeg: (obj.rotationDeg + 90) % 360,
          });
        });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editable, walkthrough, session, selectedObjectId]);

  const selectedObj = selectedObjectId ? (doc.objects[selectedObjectId] ?? null) : null;
  const selectedItem = selectedObj
    ? (doc.catalogSnapshot.items[selectedObj.catalogItemId] ?? null)
    : null;
  const canMoveIn3D = Boolean(editable && session && selectedObj);
  const selectedAllowY = selectedItem ? selectedItem.mounting !== 'floor' : false;

  const handleCommitMove3D = (objectId: string, delta: { dx: number; dy: number; dz: number }) => {
    if (!session || !editable) return;
    session.apply('Mută obiectul în 3D', (d) => {
      const obj = d.objects[objectId];
      if (!obj) return { ok: false, error: 'Obiectul nu mai există.' };
      const item = d.catalogSnapshot.items[obj.catalogItemId];
      const patch: ObjectPatch = {
        position: {
          x: obj.position.x + delta.dx,
          y: obj.position.y + delta.dz,
        },
      };
      if (delta.dy !== 0 && item && item.mounting !== 'floor') {
        patch.elevationMm = Math.max(0, obj.elevationMm + delta.dy);
      }
      return updateObject(d, objectId, patch);
    });
  };

  const handleCommitScale3D = (objectId: string, nextSize: SizeMm) => {
    if (!session || !editable) return;
    session.apply('Scalează obiectul în 3D', (d) => {
      const obj = d.objects[objectId];
      if (!obj) return { ok: false, error: 'Obiectul nu mai există.' };
      const patch: ObjectPatch = { size: nextSize };
      if (obj.customAssembly && obj.customAssembly.parts.length > 0) {
        patch.customAssembly = resizeAssemblySmart(obj.customAssembly, nextSize);
      }
      return updateObject(d, objectId, patch);
    });
  };

  const empty =
    result.ok &&
    result.scene.prisms.length === 0 &&
    result.scene.floors.length === 0 &&
    result.scene.boxes.length === 0;
  const placeholders = result.ok
    ? result.scene.boxes.filter((b) => !b.recipe || !resolveRecipe(b.recipe.id, b.recipe.version))
        .length
    : 0;
  const controlsOff = !result.ok || empty || webgl !== 'ok';

  const handleSnapshotPng = () => {
    const srcCanvas = viewportRef.current?.querySelector('canvas');
    if (!srcCanvas) return;
    const out = document.createElement('canvas');
    out.width = srcCanvas.width || 1280;
    out.height = srcCanvas.height || 720;
    const ctx = out.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(srcCanvas, 0, 0, out.width, out.height);
    // Watermark discret în colțul din dreapta-jos
    const pad = Math.round(out.width * 0.015);
    const label = `${doc.name} · RoomCraft 3D (${Math.floor(sunHour)}:00)`;
    ctx.font = `600 ${Math.max(13, Math.round(out.width * 0.014))}px system-ui, sans-serif`;
    const tw = ctx.measureText(label).width;
    ctx.fillStyle = 'rgba(24, 24, 27, 0.65)';
    ctx.fillRect(out.width - tw - pad * 2.2, out.height - 34 - pad, tw + pad * 1.4, 28);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(label, out.width - tw - pad * 1.5, out.height - 15 - pad);
    out.toBlob((blob) => {
      if (!blob) return;
      const safe = doc.name.replace(/[^A-Za-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '') || 'proiect';
      downloadBlob(`${safe}-3d.png`, blob);
    }, 'image/png');
  };

  const handleExport = async (opts: ExportMenuOptions) => {
    if (!result.ok || empty) return;
    setExportError(null);
    setExportFormat(opts.format);
    setExportStage({ label: 'Încarc modulul de export 3D…', progress: 10 });
    try {
      const { exportProject3D } = await import('./export3d');
      const out = await exportProject3D(doc, result.scene, { ...opts, cutaway }, setExportStage);
      downloadBlob(export3dFileName(doc.name, opts.format), out.blob);
    } catch {
      setExportError('Exportul 3D a eșuat. Încearcă din nou sau alege alt format.');
    } finally {
      setExportStage(null);
      setExportFormat(null);
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden lg:flex-row">
      {/* Left Rail (Catalog & Materiale) când suntem în studioul complet */}
      {onSideChange ? (
        <div
          role="toolbar"
          aria-label="Panouri 3D"
          aria-orientation="vertical"
          className="flex shrink-0 flex-row items-center gap-1 border-b border-stone-200 bg-surface p-1.5 lg:w-[52px] lg:flex-col lg:border-r lg:border-b-0 lg:py-2"
        >
          <button
            type="button"
            aria-pressed={side === 'catalog'}
            aria-label="Catalog de obiecte"
            title="Catalog de obiecte"
            onClick={() => onSideChange(side === 'catalog' ? null : 'catalog')}
            data-testid="catalog-toggle"
            className={railBtn(side === 'catalog')}
          >
            <IconCatalog size={17} />
          </button>
          <button
            type="button"
            aria-pressed={side === 'materials'}
            aria-label="Materiale și finisaje"
            title="Materiale și finisaje"
            onClick={() => onSideChange(side === 'materials' ? null : 'materials')}
            data-testid="materials-toggle"
            className={railBtn(side === 'materials')}
          >
            <IconMaterials size={17} />
          </button>
        </div>
      ) : null}

      {/* Left Drawer pentru Catalog / Materiale */}
      {side !== null ? (
        <div
          aria-label={side === 'catalog' ? 'Catalog de obiecte' : 'Materiale și finisaje'}
          className="studio-scroll max-h-72 shrink-0 overflow-y-auto border-b border-stone-200 bg-surface p-3 lg:max-h-none lg:w-[284px] lg:border-r lg:border-b-0"
        >
          <div ref={leftDrawerRef} className={side === 'catalog' ? '' : 'hidden'} />
          {side === 'materials' ? leftDrawerContent : null}
        </div>
      ) : (
        <div ref={leftDrawerRef} className="hidden" />
      )}

      {/* Viewport 3D Full-Bleed + Floating HUD */}
      <section
        aria-label="Vizualizare 3D"
        className="relative flex min-h-[24rem] min-w-0 flex-1 flex-col bg-canvas"
        data-testid="viewer-3d"
      >
        <div
          ref={viewportRef}
          className="relative h-full min-h-80 flex-1 overflow-hidden bg-stone-100"
          data-testid="viewer3d-box"
          data-walls={stats?.walls ?? ''}
          data-objects={stats?.objects ?? ''}
          data-floors={stats?.floors ?? ''}
          data-scene-hash={result.ok ? result.scene.hash : ''}
        >
          {/* Floating Top-Center 3D Controls Pill */}
          <div className="pointer-events-none absolute inset-x-3 top-3 z-10 flex justify-center">
            <div className="pointer-events-auto flex flex-wrap items-center gap-1 rounded-full border border-stone-200/90 bg-surface/92 px-2 py-1 shadow-md backdrop-blur-md">
              <Button
                variant="ghost"
                size="xs"
                className="rounded-full"
                onClick={() => {
                  setPreset('perspective');
                  setResetNonce((n) => n + 1);
                }}
                disabled={controlsOff}
                aria-label="Resetează vederea"
                title="Încadrează întregul proiect, din colț"
                data-testid="viewer3d-reset"
              >
                <IconRotateCcw size={13} />
                <span className="hidden xl:inline">Resetează</span>
              </Button>
              <Button
                variant="ghost"
                size="xs"
                className="rounded-full"
                onClick={() => {
                  setPreset('top');
                  setResetNonce((n) => n + 1);
                }}
                disabled={controlsOff}
                aria-label="Vedere de sus"
                title="Privește planul de sus"
                data-testid="viewer3d-top"
              >
                <IconFit size={13} />
                <span className="hidden xl:inline">De sus</span>
              </Button>
              {levels.length > 1 ? (
                <select
                  aria-label="Filtru nivel 3D"
                  value={activeLevelFilter ?? ''}
                  onChange={(e) => setLevelFilter(e.target.value || null)}
                  data-testid="viewer3d-level-filter"
                  className="h-6 rounded-full border border-stone-200 bg-surface-subtle px-2 text-[11px] font-medium text-stone-700"
                >
                  <option value="">Toate etajele ({levels.length})</option>
                  {levels.map((lvl) => (
                    <option key={lvl.id} value={lvl.id}>
                      {lvl.name}
                    </option>
                  ))}
                </select>
              ) : null}
              <Button
                variant={cutaway ? 'primary' : 'ghost'}
                size="xs"
                className="rounded-full"
                aria-pressed={cutaway}
                onClick={() => setCutaway((v) => !v)}
                disabled={controlsOff}
                title="Desenează pereții tăiați la o treime din înălțime, ca să vezi interiorul"
                data-testid="viewer3d-cutaway"
              >
                <IconCutaway size={13} />
                Pereți tăiați
              </Button>
              <Button
                variant="ghost"
                size="xs"
                className="rounded-full"
                onClick={() => setFocusNonce((n) => n + 1)}
                disabled={controlsOff || !selectedObjectId}
                title="Mută camera pe obiectul selectat"
                data-testid="viewer3d-focus"
              >
                <IconFocus size={13} />
                Centrează pe selecție
              </Button>
              <Button
                variant={walkthrough ? 'primary' : 'ghost'}
                size="xs"
                className="rounded-full"
                aria-pressed={walkthrough}
                onClick={() => {
                  setThirdPerson(false);
                  setWalkthrough((v) => !v);
                }}
                disabled={controlsOff}
                title="Mod plimbare la nivelul ochilor (W/A/S/D + tragere mouse)"
                data-testid="viewer3d-walkthrough"
              >
                <IconEye size={13} />
                Plimbare
              </Button>
              <Button
                variant={thirdPerson ? 'primary' : 'ghost'}
                size="xs"
                className="rounded-full"
                aria-pressed={thirdPerson}
                onClick={() => {
                  setWalkthrough(false);
                  setThirdPerson((v) => !v);
                }}
                disabled={controlsOff}
                title="Tur Third-Person cu omuleț cu șapcă roșie (WASD / Săgeți + mouse)"
                data-testid="viewer3d-third-person"
              >
                <span aria-hidden="true">🧢</span>
                Tur Meșter
              </Button>
              <div className="relative">
                <Button
                  variant={sunOpen || sunHour >= 20.5 || sunHour < 6 ? 'primary' : 'ghost'}
                  size="xs"
                  className="rounded-full"
                  aria-expanded={sunOpen}
                  onClick={() => setSunOpen((v) => !v)}
                  disabled={controlsOff}
                  title="Simulare solară, umbre și mod Zi/Noapte"
                  data-testid="viewer3d-sun-toggle"
                >
                  <IconSunMoon size={13} />
                  {sunHour >= 20.5 || sunHour < 6 ? 'Noapte' : `${Math.floor(sunHour)}:00`}
                </Button>
                {sunOpen ? (
                  <div
                    className="absolute right-0 mt-1.5 w-60 space-y-2 rounded-2xl border border-stone-200 bg-surface/98 p-3 text-xs shadow-xl backdrop-blur-md"
                    data-testid="viewer3d-sun-popover"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-stone-800">Soare & Lumină</span>
                      <span className="tabular-nums text-stone-500">
                        {String(Math.floor(sunHour)).padStart(2, '0')}:
                        {sunHour % 1 >= 0.5 ? '30' : '00'}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={6}
                      max={22}
                      step={0.5}
                      value={sunHour}
                      onChange={(e) => setSunHour(Number(e.target.value))}
                      aria-label="Ora simulării solare"
                      data-testid="viewer3d-sun-hour"
                      className="w-full accent-teal-700"
                    />
                    <div className="grid grid-cols-3 gap-1">
                      {[
                        { label: 'Zi', hour: 13 },
                        { label: 'Apus', hour: 19 },
                        { label: 'Noapte', hour: 22 },
                      ].map((p) => (
                        <button
                          key={p.label}
                          type="button"
                          onClick={() => setSunHour(p.hour)}
                          className={`rounded-lg border px-2 py-1 text-[11px] font-medium ${
                            Math.abs(sunHour - p.hour) < 0.6
                              ? 'border-teal-600 bg-teal-50 text-teal-900'
                              : 'border-stone-200 text-stone-700 hover:bg-stone-100'
                          }`}
                        >
                          {p.label}
                        </button>
                      ))}
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] text-stone-600">Orientare Nord</span>
                      <div className="flex gap-1">
                        {[
                          { label: 'N', deg: 0 },
                          { label: 'E', deg: 90 },
                          { label: 'S', deg: 180 },
                          { label: 'V', deg: 270 },
                        ].map((o) => (
                          <button
                            key={o.label}
                            type="button"
                            onClick={() => setNorthDeg(o.deg)}
                            className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                              northDeg === o.deg
                                ? 'bg-teal-700 text-white'
                                : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
                            }`}
                          >
                            {o.label}
                          </button>
                        ))}
                      </div>
                    </div>
                    <label className="flex cursor-pointer items-center justify-between text-[11px] text-stone-700">
                      <span>Umbre dinamice</span>
                      <input
                        type="checkbox"
                        checked={shadows}
                        onChange={(e) => setShadows(e.target.checked)}
                        className="h-3.5 w-3.5 accent-teal-700"
                      />
                    </label>
                  </div>
                ) : null}
              </div>
              <div className="relative flex items-center gap-1">
                <Button
                  variant={sectionCutM !== null ? 'primary' : 'ghost'}
                  size="xs"
                  className="rounded-full"
                  disabled={controlsOff}
                  onClick={() => setSectionCutM((v) => (v === null ? 1.8 : null))}
                  title="Secțiune 3D (Clipping Plane) — taie clădirea pe orizontală la o înălțime reglabilă"
                  data-testid="viewer3d-section-cut-toggle"
                >
                  <IconCutaway size={13} />
                  <span className="hidden xl:inline">
                    {sectionCutM !== null ? `Secț. ${sectionCutM.toFixed(1)}m` : 'Secțiune 3D'}
                  </span>
                </Button>
                {sectionCutM !== null ? (
                  <input
                    type="range"
                    min={0.3}
                    max={6}
                    step={0.1}
                    value={sectionCutM}
                    onChange={(e) => setSectionCutM(Number(e.target.value))}
                    aria-label="Înălțime plan de secțiune 3D (m)"
                    data-testid="viewer3d-section-cut-slider"
                    className="h-1.5 w-20 cursor-pointer accent-teal-700"
                  />
                ) : null}
              </div>
              <Button
                variant="ghost"
                size="xs"
                className="rounded-full"
                disabled={controlsOff}
                title="Studio Foto: salvează o randare PNG a cadrului 3D curent"
                data-testid="viewer3d-snapshot-png"
                onClick={() => {
                  const canvas = viewportRef.current?.querySelector('canvas');
                  if (!canvas) return;
                  const url = canvas.toDataURL('image/png');
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = `${doc.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'proiect'}-randare-3d.png`;
                  a.click();
                }}
              >
                <IconCamera size={13} />
                <span className="hidden 2xl:inline">Foto PNG</span>
              </Button>
              <div className="relative">
                <Button
                  variant={bookmarksOpen ? 'primary' : 'ghost'}
                  size="xs"
                  className="rounded-full"
                  aria-expanded={bookmarksOpen}
                  onClick={() => setBookmarksOpen((v) => !v)}
                  disabled={controlsOff}
                  title="Salvează și revino la unghiuri favorite de cameră"
                  data-testid="viewer3d-bookmarks-toggle"
                >
                  <IconCamera size={13} />
                  <span className="hidden xl:inline">
                    Cadre{bookmarks.length > 0 ? ` (${bookmarks.length})` : ''}
                  </span>
                </Button>
                {bookmarksOpen ? (
                  <div
                    className="absolute right-0 mt-1.5 w-60 space-y-2 rounded-2xl border border-stone-200 bg-surface/98 p-3 text-xs shadow-xl backdrop-blur-md"
                    data-testid="viewer3d-bookmarks-popover"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-stone-800">Unghiuri salvate</span>
                      <Button
                        size="xs"
                        variant="primary"
                        onClick={() => {
                          const pose = cameraHandleRef.current?.getPose();
                          if (!pose) return;
                          const name = `Cadru ${bookmarks.length + 1}`;
                          saveBookmarks([...bookmarks, { id: `bm-${Date.now()}`, name, pose }]);
                        }}
                        data-testid="viewer3d-bookmark-add"
                      >
                        + Salvează
                      </Button>
                    </div>
                    {bookmarks.length === 0 ? (
                      <p className="text-[11px] text-stone-500">
                        Niciun cadru salvat. Poziționează camera și apasă „+ Salvează”.
                      </p>
                    ) : (
                      <ul className="space-y-1">
                        {bookmarks.map((bm) => (
                          <li key={bm.id} className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                cameraHandleRef.current?.setPose(bm.pose);
                                setBookmarksOpen(false);
                              }}
                              className="flex-1 truncate rounded-lg border border-stone-200 bg-surface-subtle px-2 py-1 text-left text-[11px] font-medium text-stone-800 hover:border-teal-600 hover:bg-teal-50/50"
                            >
                              {bm.name}
                            </button>
                            <button
                              type="button"
                              aria-label={`Șterge ${bm.name}`}
                              onClick={() => saveBookmarks(bookmarks.filter((x) => x.id !== bm.id))}
                              className="rounded-lg p-1 text-stone-400 hover:bg-red-50 hover:text-red-700"
                            >
                              <IconTrash size={12} />
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                ) : null}
              </div>
              <Button
                variant="ghost"
                size="xs"
                className="rounded-full"
                onClick={handleSnapshotPng}
                disabled={controlsOff}
                aria-label="Poză PNG"
                title="Salvează o fotografie PNG HD a vederii curente 3D"
                data-testid="viewer3d-snapshot"
              >
                <IconDownload size={13} />
                <span className="hidden xl:inline">Poză PNG</span>
              </Button>
              <span className="mx-0.5 h-4 w-px bg-stone-200" aria-hidden="true" />
              <Export3DMenu
                disabled={!result.ok || empty}
                showScopeOptions
                busyStage={exportStage}
                error={exportError}
                onClearError={() => setExportError(null)}
                onExport={handleExport}
              />
            </div>
          </div>

          {/* Toggle Inspector dacă e ascuns și există obiect selectat */}
          {sidePanel && selectedObjectId && !inspectorOpen ? (
            <button
              type="button"
              onClick={() => setInspectorOpen(true)}
              aria-label="Arată inspectorul obiectului"
              className="absolute top-3 right-3 z-10 inline-flex h-8 items-center gap-1.5 rounded-full border border-stone-200/90 bg-surface/92 px-3 text-xs font-medium text-stone-700 shadow-sm backdrop-blur-md hover:bg-surface"
            >
              <IconPanelRight size={14} />
              Proprietăți
            </button>
          ) : null}

          {!result.ok ? (
            <div className="flex h-full items-center justify-center p-4 pt-16">
              <div className="max-w-lg">
                <Alert
                  tone="error"
                  title="Proiectul nu poate fi afișat în 3D"
                  testId="viewer3d-error"
                >
                  <p>
                    {result.error.message} Corectează planul 2D (de exemplu un perete care se
                    intersectează sau o cameră neînchisă) și revino la 3D.
                  </p>
                  {result.error instanceof InvalidDocumentError &&
                  result.error.issues.length > 0 ? (
                    <ul className="mt-2 list-disc pl-5" data-testid="viewer3d-issues">
                      {result.error.issues.slice(0, 8).map((i, k) => (
                        <li key={`${i.code}:${i.path}:${k}`}>{i.message}</li>
                      ))}
                    </ul>
                  ) : null}
                </Alert>
              </div>
            </div>
          ) : webgl === 'unsupported' ? (
            <div className="flex h-full items-center justify-center p-4 pt-16">
              <div className="max-w-lg">
                <Alert tone="warning" title="WebGL nu este disponibil" testId="viewer3d-nowebgl">
                  Browserul sau dispozitivul nu permite grafica 3D (WebGL). Planul 2D funcționează
                  normal; încearcă alt browser sau activează accelerarea hardware.
                </Alert>
              </div>
            </div>
          ) : webgl === 'checking' ? (
            <div className="flex h-full items-center justify-center p-4">
              <Spinner label="Se pregătește vizualizarea 3D…" />
            </div>
          ) : (
            <>
              <RenderBoundary key={retryNonce} onRetry={() => setRetryNonce((n) => n + 1)}>
                <Suspense
                  fallback={
                    <div className="flex h-full items-center justify-center p-4">
                      <Spinner label="Se încarcă vizualizarea 3D…" />
                    </div>
                  }
                >
                  <ViewerCanvas
                    scene={result.scene}
                    resetNonce={resetNonce}
                    preset={preset}
                    cameraHandleRef={cameraHandleRef}
                    onHoverObject={setHoveredObjectId}
                    cutaway={cutaway}
                    levelFilter={activeLevelFilter}
                    sunHour={sunHour}
                    northDeg={northDeg}
                    shadows={shadows}
                    walkthrough={walkthrough}
                    thirdPerson={thirdPerson}
                    sectionCutHeightM={sectionCutM}
                    focusNonce={focusNonce}
                    onContextLost={() => setContextLost(true)}
                    onContextRestored={() => setContextLost(false)}
                    onStats={setStats}
                    selectedObjectId={selectedObjectId}
                    onSelectObject={onSelectObject}
                    selectedSurface={selectedSurface}
                    onSelectSurface={onSelectSurface}
                    canMoveSelected={canMoveIn3D}
                    selectedAllowY={selectedAllowY}
                    selectedElevationMm={selectedObj?.elevationMm ?? 0}
                    snapStepMm={Math.min(50, Math.max(10, Math.round(doc.settings.gridMm / 2)))}
                    gizmoMode={gizmoMode}
                    selectedSizeLimits={selectedItem?.sizeLimits}
                    onMovePreview={setMovePreview}
                    onMoveCommit={handleCommitMove3D}
                    onScalePreview={setScalePreview}
                    onScaleCommit={handleCommitScale3D}
                  />
                </Suspense>
              </RenderBoundary>
              {thirdPerson ? (
                <div
                  className="pointer-events-auto absolute bottom-3 left-1/2 z-20 flex -translate-x-1/2 flex-wrap items-center gap-2 rounded-full border border-red-300/80 bg-surface/95 px-3.5 py-1.5 text-[11px] font-medium text-stone-800 shadow-lg backdrop-blur-md"
                  data-testid="viewer3d-third-person-hud"
                >
                  <span className="font-semibold text-red-700">🧢 Tur Meșter (3rd-Person)</span>
                  <span className="text-stone-400">·</span>
                  <span>
                    <strong>WASD</strong> / Săgeți: mers
                  </span>
                  <span className="text-stone-400">·</span>
                  <span>
                    <strong>Shift</strong>: alergare · <strong>Space</strong>: săritură
                  </span>
                  <span className="text-stone-400">·</span>
                  <span>
                    <strong>Mouse</strong>: cameră &amp; zoom
                  </span>
                  <button
                    type="button"
                    onClick={() => setThirdPerson(false)}
                    className="ml-1 rounded-full bg-stone-200 px-2 py-0.5 text-[10px] font-semibold text-stone-800 hover:bg-stone-300"
                  >
                    Ieșire (Esc)
                  </button>
                </div>
              ) : null}
              {contextLost ? (
                <div
                  className="absolute inset-x-4 top-16 z-20 mx-auto max-w-lg"
                  data-testid="viewer3d-context-lost"
                >
                  <Alert
                    tone="warning"
                    title="Contextul grafic 3D s-a pierdut"
                    actions={
                      <Button
                        onClick={() => {
                          setContextLost(false);
                          setRetryNonce((n) => n + 1);
                        }}
                        data-testid="viewer3d-context-reload"
                      >
                        Reîncarcă 3D
                      </Button>
                    }
                  >
                    Browserul a eliberat memoria video. Încerc să refac imaginea automat; dacă nu
                    apare, reîncarcă vizualizarea. Proiectul nu a fost afectat.
                  </Alert>
                </div>
              ) : null}
              {empty ? (
                <p
                  className="pointer-events-none absolute inset-x-4 top-16 mx-auto max-w-md rounded-2xl border border-stone-200/80 bg-surface/90 p-3 text-center text-xs text-stone-700 shadow-sm backdrop-blur-md"
                  data-testid="viewer3d-empty"
                >
                  Proiectul nu are încă pereți sau camere. Adaugă-le în planul 2D și revino aici.
                </p>
              ) : null}
            </>
          )}

          {/* Badge live la tragerea pe gizmo 3D (Mutare sau Scalare, stil Unity) */}
          {movePreview ? (
            <div
              role="status"
              data-testid="viewer3d-gizmo-hud"
              className="pointer-events-none absolute top-14 left-1/2 z-20 flex -translate-x-1/2 items-center gap-2 rounded-full border border-teal-600/40 bg-surface/95 px-3 py-1 text-xs font-medium tabular-nums text-stone-900 shadow-md backdrop-blur-md"
            >
              <span className="font-semibold text-teal-800">
                {movePreview.handle === 'x'
                  ? 'Axă X'
                  : movePreview.handle === 'y'
                    ? 'Axă Y (Elevație)'
                    : movePreview.handle === 'z'
                      ? 'Axă Z'
                      : 'Plan X+Z'}
              </span>
              <span>
                ΔX {movePreview.dx >= 0 ? `+${movePreview.dx}` : movePreview.dx} mm · ΔZ{' '}
                {movePreview.dz >= 0 ? `+${movePreview.dz}` : movePreview.dz} mm
                {selectedAllowY
                  ? ` · ΔY ${movePreview.dy >= 0 ? `+${movePreview.dy}` : movePreview.dy} mm`
                  : ''}
              </span>
              <span className="hidden text-[10px] text-stone-500 sm:inline">
                (Shift = 1 mm · Esc = anulează)
              </span>
            </div>
          ) : scalePreview ? (
            <div
              role="status"
              data-testid="viewer3d-scale-hud"
              className="pointer-events-none absolute top-14 left-1/2 z-20 flex -translate-x-1/2 items-center gap-2 rounded-full border border-amber-500/50 bg-surface/95 px-3 py-1 text-xs font-medium tabular-nums text-stone-900 shadow-md backdrop-blur-md"
            >
              <span className="font-semibold text-amber-800">
                {scalePreview.handle === 'x'
                  ? 'Scalare Lățime (X)'
                  : scalePreview.handle === 'y'
                    ? 'Scalare Înălțime (Y)'
                    : scalePreview.handle === 'z'
                      ? 'Scalare Adâncime (Z)'
                      : 'Scalare Uniformă'}
              </span>
              <span>
                L {scalePreview.size.widthMm} × A {scalePreview.size.depthMm} × H{' '}
                {scalePreview.size.heightMm} mm
              </span>
              <span className="hidden text-[10px] text-stone-500 sm:inline">
                (Shift = 1 mm · Esc = anulează)
              </span>
            </div>
          ) : null}

          {/* Hover Tooltip 3D (nume + dimensiuni obiect sub cursor) */}
          {hoveredObjectId && !movePreview && !scalePreview && doc.objects[hoveredObjectId]
            ? (() => {
                const ho = doc.objects[hoveredObjectId]!;
                const hi = doc.catalogSnapshot.items[ho.catalogItemId];
                const unit = doc.settings.displayUnit;
                return (
                  <div
                    className="pointer-events-none absolute bottom-14 left-1/2 z-20 -translate-x-1/2 rounded-full border border-stone-200/90 bg-surface/95 px-3 py-1 text-[11px] font-medium text-stone-800 shadow-md backdrop-blur-md"
                    data-testid="viewer3d-hover-tooltip"
                  >
                    <span className="font-semibold text-stone-950">
                      {ho.name ?? hi?.name.ro ?? 'Obiect'}
                    </span>{' '}
                    <span className="tabular-nums text-stone-500">
                      · {formatLength(ho.size.widthMm, unit)} ×{' '}
                      {formatLength(ho.size.depthMm, unit)} × {formatLength(ho.size.heightMm, unit)}
                    </span>
                  </div>
                );
              })()
            : null}

          {/* Interactive ViewCube / Mini-Busolă 3D (colț dreapta-jos) */}
          {!controlsOff ? (
            <div
              className="pointer-events-auto absolute right-3 bottom-3 z-10 grid grid-cols-3 gap-0.5 rounded-2xl border border-stone-200/90 bg-surface/92 p-1 text-[10px] font-semibold shadow-md backdrop-blur-md"
              role="group"
              aria-label="Orientare rapidă cameră 3D (ViewCube)"
              data-testid="viewer3d-viewcube"
            >
              <button
                type="button"
                onClick={() => jumpPreset('perspective')}
                title="Perspectivă 3D"
                className={`rounded-lg px-1.5 py-1 transition-colors ${preset === 'perspective' ? 'bg-teal-700 text-white' : 'text-stone-600 hover:bg-stone-100'}`}
              >
                3D
              </button>
              <button
                type="button"
                onClick={() => jumpPreset('back')}
                title="Vedere din spate (Nord)"
                className={`rounded-lg px-1.5 py-1 transition-colors ${preset === 'back' ? 'bg-teal-700 text-white' : 'text-stone-600 hover:bg-stone-100'}`}
              >
                Spate
              </button>
              <button
                type="button"
                onClick={() => jumpPreset('top')}
                title="Vedere de sus"
                className={`rounded-lg px-1.5 py-1 transition-colors ${preset === 'top' ? 'bg-teal-700 text-white' : 'text-stone-600 hover:bg-stone-100'}`}
              >
                Sus
              </button>
              <button
                type="button"
                onClick={() => jumpPreset('left')}
                title="Vedere din stânga (Vest)"
                className={`rounded-lg px-1.5 py-1 transition-colors ${preset === 'left' ? 'bg-teal-700 text-white' : 'text-stone-600 hover:bg-stone-100'}`}
              >
                Stg
              </button>
              <button
                type="button"
                onClick={() => jumpPreset('front')}
                title="Vedere din față (Sud)"
                className={`rounded-lg px-1.5 py-1 transition-colors ${preset === 'front' ? 'bg-teal-700 text-white' : 'text-stone-600 hover:bg-stone-100'}`}
              >
                Față
              </button>
              <button
                type="button"
                onClick={() => jumpPreset('right')}
                title="Vedere din dreapta (Est)"
                className={`rounded-lg px-1.5 py-1 transition-colors ${preset === 'right' ? 'bg-teal-700 text-white' : 'text-stone-600 hover:bg-stone-100'}`}
              >
                Dr
              </button>
            </div>
          ) : null}

          {/* Floating Bottom-Center Gizmo Dock (Mută W / Scalează R / Rotește 90° E) */}
          {editable ? (
            <div className="pointer-events-none absolute inset-x-3 bottom-3 z-10 flex justify-center">
              <div
                role="group"
                aria-label="Unealtă transformare 3D (Unity)"
                className="pointer-events-auto inline-flex items-center gap-1 rounded-full border border-stone-200/90 bg-surface/95 px-1.5 py-1 shadow-md backdrop-blur-md"
              >
                <button
                  type="button"
                  aria-pressed={gizmoMode === 'move'}
                  disabled={controlsOff}
                  onClick={() => setGizmoMode('move')}
                  title="Mută obiectul pe axe X / Y / Z (scurtătură W)"
                  data-testid="viewer3d-gizmo-move"
                  className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${
                    gizmoMode === 'move'
                      ? 'bg-teal-700 text-white shadow-2xs'
                      : 'text-stone-700 hover:bg-stone-100'
                  }`}
                >
                  Mută (W)
                </button>
                <button
                  type="button"
                  aria-pressed={gizmoMode === 'scale'}
                  disabled={controlsOff}
                  onClick={() => setGizmoMode('scale')}
                  title="Scalează obiectul cu cuburi pe axe X / Y / Z + cub uniform (scurtătură R)"
                  data-testid="viewer3d-gizmo-scale"
                  className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${
                    gizmoMode === 'scale'
                      ? 'bg-amber-600 text-white shadow-2xs'
                      : 'text-stone-700 hover:bg-stone-100'
                  }`}
                >
                  Scalează (R)
                </button>
                {canMoveIn3D ? (
                  <>
                    <span className="mx-0.5 h-4 w-px bg-stone-200" aria-hidden="true" />
                    <button
                      type="button"
                      disabled={controlsOff}
                      onClick={handleRotateSelected3D}
                      title="Rotește obiectul selectat cu 90° (scurtătură E)"
                      data-testid="viewer3d-gizmo-rotate"
                      className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium text-stone-700 transition-colors hover:bg-stone-100 hover:text-stone-950"
                    >
                      <IconRotateCw size={12} />
                      Rotește 90° (E)
                    </button>
                  </>
                ) : null}
              </div>
            </div>
          ) : null}

          {/* Floating Bottom-Left Micro-Badge */}
          <div className="pointer-events-none absolute bottom-3 left-3 z-10 flex flex-col gap-1.5">
            {placeholders > 0 ? (
              <p
                role="status"
                className="rounded-lg border border-amber-300 bg-amber-50/95 px-3 py-1.5 text-xs text-amber-900 shadow-sm backdrop-blur-md"
                data-testid="viewer3d-placeholders"
              >
                {placeholders} {placeholders === 1 ? 'obiect folosește' : 'obiecte folosesc'} o
                rețetă necunoscută și {placeholders === 1 ? 'este afișat' : 'sunt afișate'} ca o
                simplă cutie. Dimensiunile și datele se păstrează.
              </p>
            ) : null}
            <span
              className="w-fit rounded-full border border-stone-200/80 bg-surface/85 px-3 py-1 text-[11px] text-stone-600 shadow-xs backdrop-blur-md"
              data-testid="viewer3d-hint"
            >
              {editable
                ? 'Click pe obiect: W Mută / R Scalează (cuburi X/Y/Z + uniform, Shift = 1 mm) · Drag: rotește · Scroll: zoom'
                : 'Drag: rotește · Scroll: zoom · Click dreapta: pan · Click pe suprafață: materiale'}
            </span>
          </div>

          <Export3DLoadingOverlay stage={exportStage} format={exportFormat} />
        </div>
      </section>

      {/* Right Contextual Inspector pentru obiect selectat în 3D */}
      {sidePanel && selectedObjectId && inspectorOpen ? (
        <aside
          aria-label="Obiecte"
          className="studio-scroll flex shrink-0 flex-col border-t border-stone-200 bg-surface lg:w-[296px] lg:overflow-y-auto lg:border-t-0 lg:border-l"
        >
          <div className="flex items-center justify-between border-b border-stone-200/80 px-3 py-2">
            <span className="text-[11px] font-semibold tracking-wider text-stone-500 uppercase">
              Inspector obiect
            </span>
            <button
              type="button"
              onClick={() => setInspectorOpen(false)}
              aria-label="Ascunde inspectorul obiectului"
              className="rounded-md p-1 text-stone-400 hover:bg-stone-100 hover:text-stone-800"
            >
              <IconPanelRight size={14} />
            </button>
          </div>
          <div className="p-3">{sidePanel}</div>
        </aside>
      ) : sidePanel ? (
        /* Menținem CatalogPanel montat pentru portalul CatalogBrowser din stânga */
        <div className="hidden">{sidePanel}</div>
      ) : null}
    </div>
  );
}
