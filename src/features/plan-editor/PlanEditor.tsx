'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  addCurvedBalcony,
  addLevel,
  addManualLine,
  addObject,
  addOpening,
  addRectRoom,
  addWall,
  analyzeMepNetworks,
  applyFinish,
  auditProject,
  classifyObjectLayer,
  declareRoomFromLoop,
  detectUndeclaredRooms,
  footprintOfObject,
  glazeRoomExteriorWalls,
  moveNode,
  moveObjects,
  moveRoom,
  moveRoomEdge,
  rectInteriorSize,
  removeLevel,
  resizeRectInterior,
  resizeRoomSide,
  sortedLevels,
  syncMepRoutesToBudget,
  updateObject,
  updateOpening,
  withNodePositions,
  type DetectedRoomEnclosure,
  type Finish,
  type ObjectLayer,
  type OpeningType,
  type ProjectDocument,
  type Pt,
  type Result,
  type Room,
} from '@/domain';
import { BUILTIN_ITEMS } from '@/catalog';
import { formatLength } from '@/lib/format';
import { newId } from '@/lib/ids';
import { describeCommitFailure } from '@/lib/messages';
import { selectGeometry } from '@/state/selectors';
import type { CommitResult, ProjectSession, SessionState } from '@/state/session';
import { Button } from '@/ui/Button';
import { ConfirmDialog } from '@/ui/ConfirmDialog';
import { Alert } from '@/ui/feedback';
import {
  IconCatalog,
  IconCheck,
  IconCopy,
  IconEyedropper,
  IconFit,
  IconMinus,
  IconPanelRight,
  IconPlus,
  IconRooms,
  IconRotateCw,
  IconTrash,
  IconWall,
  IconX,
} from '@/ui/icons';
import { ConstructionToolsModal } from './ConstructionToolsModal';
import { DiyAuditControl } from './DiyAuditControl';
import { ElementList } from './ElementList';
import { WALL_HATCH_LABELS, type WallHatchPattern, type WallRenderOptions } from './exportSheet';
import { ExportSheetControl } from './ExportSheetControl';
import { MepLayersControl } from './MepLayersControl';
import { PlanCanvas, type PlanUnderlay } from './PlanCanvas';
import { PlanContextMenu, type ContextMenuState } from './PlanContextMenu';
import { PlanHint } from './PlanHint';
import { PlanToolbar, type LeftDrawerTab } from './PlanToolbar';
import { PropertiesPanel, type RunEdit } from './PropertiesPanel';
import { RoomList } from './RoomList';
import { RoomPalette } from './RoomPalette';
import { UnderlayControl } from './UnderlayControl';
import { DEFAULT_SIZE, defaultGenId, exists, type Confirm, type Gesture } from './editorSupport';
import { STATUS_TONE_CLASS, selectionAnnouncement, sessionStatusLine } from './planStatus';
import { EXTERIOR_ZONE_PRESETS, ROOM_PRESETS, orient } from './roomPresets';
import type {
  Drag,
  MarqueeRect,
  MeasureDraft,
  Notice,
  RoomPreset,
  Selection,
  SelectionKind,
  SmartGuide,
  Tool,
  WallDraft,
} from './types';
import { useCanvasHandlers } from './useCanvasHandlers';
import { usePlacement } from './usePlacement';
import { usePlanKeyboard } from './usePlanKeyboard';
import { useSelectionActions } from './useSelectionActions';
import {
  ZOOM_STEP,
  fitView,
  snapToGrid,
  toScreen,
  toWorld,
  zoomAt,
  type Size,
  type View,
} from './view';

/**
 * Editorul 2D în arhitectura „Full-Viewport Studio” (3 zone):
 * - Stânga: Tool Rail vertical (52px) + Left Drawer retractabil (Camere/Zone, Catalog, Materiale, Structură).
 * - Centru: Canvas full-bleed + Floating HUD (Contextual Top Action Pill, Bottom-Left Micro-Hint, Bottom-Right Zoom Pill).
 * - Dreapta: Inspector Contextual retractabil (296px).
 */
export function PlanEditor({
  session,
  state,
  genId = defaultGenId,
  selectedObjectId: selectedObjectIdProp = null,
  onSelectObject,
  onSelectionChange,
  sidePanel,
  side = null,
  onSideChange,
  leftDrawerContent,
  leftDrawerRef,
  scope = 'interior',
  activeLevelId: activeLevelIdProp,
  onActiveLevelChange,
}: {
  session: ProjectSession;
  state: SessionState;
  genId?: () => string;
  /** Obiectul selectat (starea de selecție a obiectelor e comună cu vizualizarea 3D și cu panoul de proprietăți). */
  selectedObjectId?: string | null;
  onSelectObject?: (id: string | null) => void;
  /** Raportează selecția de nod/perete/cameră/gol (folosită de panoul de materiale ca țintă sugerată). */
  onSelectionChange?: (s: Selection) => void;
  /** Conținut contextual în inspectorul din dreapta (ex. ObjectPanel / ErrorBoundary din `app/`). */
  sidePanel?: ReactNode;
  /** Tab extern activ în Left Drawer (`catalog` sau `materials`), controlat de `app/`. */
  side?: 'catalog' | 'materials' | null;
  onSideChange?: (s: 'catalog' | 'materials' | null) => void;
  /** Conținutul panoului extern din Left Drawer (ex. MaterialsPanel). */
  leftDrawerContent?: ReactNode;
  /** Callback ref pe containerul Left Drawer pentru portalul CatalogBrowser. */
  leftDrawerRef?: (el: HTMLDivElement | null) => void;
  /** Modul de lucru al paletei: camere interioare sau zone exterioare. */
  scope?: 'interior' | 'exterior';
  /** Nivelul activ în editorul multi-etaj (opțional; implicit primul nivel). */
  activeLevelId?: string;
  onActiveLevelChange?: (levelId: string) => void;
}) {
  const { doc } = state;
  const levels = useMemo(() => sortedLevels(doc), [doc]);
  const [localLevelId, setLocalLevelId] = useState<string>(() => levels[0]?.id ?? 'L1');
  const requestedLevelId = activeLevelIdProp ?? localLevelId;
  const activeLevelId = doc.levels[requestedLevelId] ? requestedLevelId : (levels[0]?.id ?? 'L1');
  const selectLevel = useCallback(
    (id: string) => {
      setLocalLevelId(id);
      onActiveLevelChange?.(id);
    },
    [onActiveLevelChange],
  );
  const [showOnionSkin, setShowOnionSkin] = useState(true);
  const [hiddenLayers, setHiddenLayers] = useState<ReadonlySet<ObjectLayer>>(() => new Set());
  const [showMepRoutes, setShowMepRoutes] = useState(false);
  const [showClearances, setShowClearances] = useState(false);
  const [underlay, setUnderlay] = useState<PlanUnderlay | null>(null);
  const [measureRaw, setMeasure] = useState<MeasureDraft | null>(null);
  const toggleLayer = useCallback((layer: ObjectLayer) => {
    setHiddenLayers((prev) => {
      const next = new Set(prev);
      if (next.has(layer)) next.delete(layer);
      else next.add(layer);
      return next;
    });
  }, []);
  const ghostLevelId = useMemo(() => {
    if (!showOnionSkin || levels.length < 2) return null;
    const idx = levels.findIndex((l) => l.id === activeLevelId);
    return idx > 0 ? levels[idx - 1]!.id : null;
  }, [showOnionSkin, levels, activeLevelId]);
  const editable = !state.readOnly && !state.conflict && state.status !== 'closed';
  const fitPoints = (d: ProjectDocument): Pt[] => [
    ...Object.values(d.nodes),
    ...Object.values(d.objects).flatMap((o) => footprintOfObject(o)),
  ];

  const svgRef = useRef<SVGSVGElement | null>(null);
  const boxRef = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState<Size>(DEFAULT_SIZE);
  const [view, setView] = useState<View>(() => fitView(fitPoints(doc), DEFAULT_SIZE));
  const autoFit = useRef(true);
  const [selectionRaw, setSelection] = useState<Selection>(null);
  const [localDrawer, setLocalDrawer] = useState<'rooms' | 'structure' | null>('rooms');
  const [inspectorOpen, setInspectorOpen] = useState(true);
  /** Obiecte selectate în plus față de cel principal (`selectedObjectId`): selecție multiplă cu Shift / Ctrl + clic. */
  const [extra, setExtra] = useState<{ owner: string | null; ids: string[] }>({
    owner: null,
    ids: [],
  });
  const setExtraIds = useCallback(
    (ids: string[], owner: string | null) => setExtra({ owner, ids }),
    [],
  );
  const [toolRaw, setToolRaw] = useState<Tool>('select');
  const [wallRender, setWallRender] = useState<WallRenderOptions>({
    hatchPattern: 'none',
    hollowInteriorWalls: false,
  });
  const [constructionMenuOpen, setConstructionMenuOpen] = useState(false);
  const [constructionModalOpen, setConstructionModalOpen] = useState(false);
  const [ortho, setOrtho] = useState(true);
  const [smartGuides, setSmartGuides] = useState<SmartGuide[]>([]);
  const [marquee, setMarquee] = useState<MarqueeRect | null>(null);
  const [copiedFinish, setCopiedFinish] = useState<Finish | null>(null);
  const [wallTypedLen, setWallTypedLen] = useState('');
  const [onboardingDismissed, setOnboardingDismissed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('rc:onboarding-done') === '1';
    } catch {
      return false;
    }
  });
  const [drag, setDragState] = useState<Drag | null>(null);
  const dragRef = useRef<Drag | null>(null);
  const setDrag = useCallback((d: Drag | null) => {
    dragRef.current = d;
    setDragState(d);
  }, []);
  const [draftRaw, setDraft] = useState<WallDraft | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const gesture = useRef<Gesture | null>(null);
  const [placing, setPlacing] = useState<RoomPreset | null>(null);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [catalogDropOver, setCatalogDropOver] = useState<{ x: number; y: number } | null>(null);
  const [inlineDim, setInlineDim] = useState<{
    wallId: string;
    roomId?: string;
    lengthMm: number;
    atWorld: Pt;
    value: string;
  } | null>(null);
  const [pointerWorld, setPointerWorld] = useState<Pt | null>(null);
  const [turns, setTurns] = useState(0);
  const oriented = useCallback((p: RoomPreset): RoomPreset => orient(p, turns), [turns]);
  const press = useRef<{ x: number; y: number; moved: boolean } | null>(null);

  const activeDrawer: LeftDrawerTab = side ?? localDrawer;
  const handleSelectDrawer = useCallback(
    (tab: LeftDrawerTab) => {
      if (tab === 'catalog' || tab === 'materials') {
        onSideChange?.(tab);
      } else {
        onSideChange?.(null);
        setLocalDrawer(tab);
      }
    },
    [onSideChange],
  );

  // fără drept de editare nu există unealtă de desenare și nici fir în curs (rigla rămâne disponibilă)
  const tool: Tool = !editable && toolRaw === 'wall' ? 'select' : toolRaw;
  const draft = tool === 'wall' ? draftRaw : null;
  const measure = tool === 'measure' ? measureRaw : null;
  const setTool = useCallback((t: Tool) => {
    setToolRaw(t);
    setDraft(null);
    if (t !== 'measure') setMeasure(null);
  }, []);

  /** Scurtături cu o singură tastă (W, V, R, +, −, 0): comutator (WCAG 2.1.4), memorat în browser. */
  const [shortcuts, setShortcutsState] = useState<boolean>(() => {
    try {
      return localStorage.getItem('rc:shortcuts') !== 'off';
    } catch {
      return true;
    }
  });
  const setShortcuts = useCallback((on: boolean) => {
    setShortcutsState(on);
    try {
      localStorage.setItem('rc:shortcuts', on ? 'on' : 'off');
    } catch {
      /* fără stocare */
    }
  }, []);

  const selection = exists(doc, selectionRaw) ? selectionRaw : null;
  const selectedObjectId =
    selectedObjectIdProp && selectedObjectIdProp in doc.objects ? selectedObjectIdProp : null;
  const grid = doc.settings.gridMm;

  const groupIds = useMemo(
    () =>
      selectedObjectId
        ? [
            selectedObjectId,
            ...(extra.owner === selectedObjectId ? extra.ids : []).filter(
              (id) => id !== selectedObjectId && id in doc.objects,
            ),
          ]
        : [],
    [selectedObjectId, extra, doc.objects],
  );
  const groupSet = useMemo(() => new Set(groupIds), [groupIds]);

  useEffect(() => {
    if (selection) onSelectObject?.(null);
  }, [selection, onSelectObject]);
  useEffect(() => {
    onSelectionChange?.(selection);
  }, [selection, onSelectionChange]);

  // ───────────── document temporar în timpul gestului ─────────────
  const draftDoc = useMemo(() => {
    if (!drag) return doc;
    const r =
      drag.kind === 'node'
        ? moveNode(doc, drag.nodeId, drag.to)
        : drag.kind === 'roomEdge'
          ? moveRoomEdge(doc, drag.roomId, drag.index, drag.deltaMm)
          : drag.kind === 'roomSide'
            ? resizeRoomSide(doc, drag.roomId, drag.side, drag.lengthMm)
            : drag.kind === 'room'
              ? moveRoom(doc, drag.roomId, drag.delta)
              : drag.kind === 'object'
                ? drag.groupIds
                  ? moveObjects(doc, drag.groupIds, {
                      x: drag.to.x - (doc.objects[drag.objectId]?.position.x ?? drag.to.x),
                      y: drag.to.y - (doc.objects[drag.objectId]?.position.y ?? drag.to.y),
                    })
                  : updateObject(doc, drag.objectId, { position: drag.to })
                : updateOpening(doc, drag.openingId, { offsetMm: drag.offsetMm });
    return r.ok ? r.value : doc;
  }, [doc, drag]);
  const geometry = useMemo(() => selectGeometry(draftDoc), [draftDoc]);
  const issues = geometry.issues;
  const mepAnalysis = useMemo(() => analyzeMepNetworks(draftDoc, geometry), [draftDoc, geometry]);
  const visibleObjectIds = useMemo(() => {
    if (hiddenLayers.size === 0) return null;
    const out = new Set<string>();
    for (const o of Object.values(draftDoc.objects)) {
      const layer = classifyObjectLayer(draftDoc.catalogSnapshot.items[o.catalogItemId]);
      if (!hiddenLayers.has(layer)) out.add(o.id);
    }
    return out;
  }, [draftDoc, hiddenLayers]);
  const visibleMepRoutes = useMemo(
    () =>
      showMepRoutes
        ? mepAnalysis.routes.filter((r) => r.levelId === activeLevelId && !hiddenLayers.has(r.kind))
        : [],
    [showMepRoutes, mepAnalysis.routes, activeLevelId, hiddenLayers],
  );
  const diyAudit = useMemo(() => auditProject(draftDoc, geometry), [draftDoc, geometry]);
  const visibleClearanceZones = useMemo(
    () =>
      showClearances ? diyAudit.clearanceZones.filter((z) => z.levelId === activeLevelId) : [],
    [showClearances, diyAudit.clearanceZones, activeLevelId],
  );

  // ───────────── vizualizare ─────────────
  const fit = useCallback(() => {
    autoFit.current = true;
    setView(fitView(fitPoints(doc), size));
  }, [doc, size]);

  useEffect(() => {
    const el = boxRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      if (el.clientWidth > 0 && el.clientHeight > 0)
        setSize({ w: el.clientWidth, h: el.clientHeight });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (autoFit.current) setView(fitView(fitPoints(doc), size));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [size]);

  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      autoFit.current = false;
      const rect = el.getBoundingClientRect();
      const factor = e.deltaY < 0 ? ZOOM_STEP : 1 / ZOOM_STEP;
      setView((v) => zoomAt(v, factor, e.clientX - rect.left, e.clientY - rect.top));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const zoomBy = useCallback(
    (factor: number) => {
      autoFit.current = false;
      setView((v) => zoomAt(v, factor, size.w / 2, size.h / 2));
    },
    [size],
  );

  // ───────────── modificări ─────────────
  const failure = (r: Extract<CommitResult, { ok: false }>): string =>
    r.reason === 'invalid' ? describeCommitFailure(r) : r.message;

  const run: RunEdit = useCallback(
    (label, operation) => {
      const r = session.apply(label, operation);
      return r.ok ? null : failure(r);
    },
    [session],
  );

  const runNotice = useCallback(
    (label: string, operation: (d: ProjectDocument) => Result<ProjectDocument>): boolean => {
      const err = run(label, operation);
      setNotice(err ? { tone: 'error', text: err } : null);
      return err === null;
    },
    [run],
  );

  const addAndSelect = useCallback(
    <T extends { id: string }>(
      label: string,
      kind: SelectionKind,
      build: (d: ProjectDocument) => Result<{ doc: ProjectDocument } & T>,
    ): string | null => {
      let created: string | null = null;
      const err = run(label, (d) => {
        const r = build(d);
        if (!r.ok) return r;
        created = r.value.id;
        return { ok: true, value: r.value.doc };
      });
      if (err) return err;
      if (created) setSelection({ kind, id: created });
      setNotice(null);
      return null;
    },
    [run],
  );

  const onAddOpening = useCallback(
    (wallId: string, type: OpeningType) => {
      const err = addAndSelect(
        type === 'door' ? 'Adaugă ușă' : 'Adaugă fereastră',
        'opening',
        (d) => {
          const r = addOpening(d, wallId, type, genId);
          return r.ok ? { ok: true, value: { doc: r.value.doc, id: r.value.openingId } } : r;
        },
      );
      if (err) setNotice({ tone: 'error', text: err });
    },
    [addAndSelect, genId],
  );

  const onAddWall = useCallback(
    (v: { x1: number; y1: number; x2: number; y2: number }): string | null =>
      addAndSelect('Adaugă perete', 'wall', (d) => {
        const r = addWall(d, { x: v.x1, y: v.y1 }, { x: v.x2, y: v.y2 }, genId, {
          levelId: activeLevelId,
        });
        return r.ok ? { ok: true, value: { doc: r.value.doc, id: r.value.wallId } } : r;
      }),
    [addAndSelect, genId, activeLevelId],
  );

  const [quickDeclareType, setQuickDeclareType] = useState<Room['type']>('kitchen');
  const undeclaredRooms = useMemo(
    () => detectUndeclaredRooms(doc, activeLevelId),
    [doc, activeLevelId],
  );

  const onDeclareRoom = useCallback(
    (enclosure: DetectedRoomEnclosure, name: string, type: Room['type']): string | null =>
      addAndSelect(`Declară încăperea „${name}”`, 'room', (d) => {
        const r = declareRoomFromLoop(
          d,
          { levelId: enclosure.levelId, nodeLoop: enclosure.nodeLoop, name, type },
          genId,
        );
        return r.ok ? { ok: true, value: { doc: r.value.doc, id: r.value.roomId } } : r;
      }),
    [addAndSelect, genId],
  );

  const onGlazeRoom = useCallback(
    (roomId: string): string | null => {
      let count = 0;
      const err = run('Închide balcon cu geamuri', (d) => {
        const r = glazeRoomExteriorWalls(d, roomId, genId);
        if (!r.ok) return r;
        count = r.value.addedCount;
        return { ok: true, value: r.value.doc };
      });
      if (!err && count > 0) {
        setNotice({
          tone: 'info',
          text: `Am montat automat ${count} ${count === 1 ? 'fereastră' : 'ferestre'} potrivite pe pereții exteriori.`,
        });
      }
      return err;
    },
    [run, genId],
  );

  const onAddCurvedBalcony = useCallback(() => {
    const cx = Math.round(((size.w / 2 - view.panX) / view.zoom - 1600) / grid) * grid;
    const cy = Math.round(((size.h / 2 - view.panY) / view.zoom - 750) / grid) * grid;
    const err = addAndSelect('Adaugă balcon rotund cu geamuri', 'room', (d) => {
      const r = addCurvedBalcony(
        d,
        {
          x: cx,
          y: cy,
          widthMm: 3200,
          depthMm: 1500,
          arcSegments: 5,
          withWindows: true,
          levelId: activeLevelId,
        },
        genId,
      );
      return r.ok ? { ok: true, value: { doc: r.value.doc, id: r.value.roomId } } : r;
    });
    if (err) setNotice({ tone: 'error', text: err });
  }, [addAndSelect, genId, activeLevelId, size.w, size.h, view.panX, view.panY, view.zoom, grid]);

  const onAddRoom = useCallback(
    (v: { widthMm: number; depthMm: number; x: number; y: number }): string | null =>
      addAndSelect('Adaugă cameră', 'room', (d) => {
        const r = addRectRoom(
          d,
          {
            widthMm: v.widthMm,
            depthMm: v.depthMm,
            anchor: { x: v.x, y: v.y },
            levelId: activeLevelId,
          },
          genId,
        );
        return r.ok ? { ok: true, value: { doc: r.value.doc, id: r.value.roomId } } : r;
      }),
    [addAndSelect, genId, activeLevelId],
  );

  const handleAddFloor = (kind: 'upper' | 'basement') => {
    let createdLevelId: string | null = null;
    const ok = runNotice(kind === 'basement' ? 'Adaugă subsol' : 'Adaugă etaj', (d) => {
      const ordered = sortedLevels(d);
      const lowest = ordered[0];
      const upperCount = ordered.filter((l) => l.elevationMm > 0).length;
      const spec =
        kind === 'basement'
          ? {
              name: 'Subsol',
              elevationMm: (lowest ? lowest.elevationMm : 0) - 2700,
              ceilingHeightMm: 2500,
            }
          : {
              name: upperCount === 0 ? 'Etaj 1' : `Etaj ${upperCount + 1}`,
              ceilingHeightMm: d.settings.defaultWallHeightMm,
            };
      const r = addLevel(d, spec, genId);
      if (!r.ok) return r;
      createdLevelId = r.value.levelId;
      return { ok: true, value: r.value.doc };
    });
    if (ok && createdLevelId) {
      selectLevel(createdLevelId);
      setSelection(null);
      onSelectObject?.(null);
    }
  };

  const handleDeleteActiveLevel = () => {
    if (levels.length <= 1) return;
    const fallback = levels.find((l) => l.id !== activeLevelId)?.id;
    const ok = runNotice('Șterge nivelul', (d) => removeLevel(d, activeLevelId));
    if (ok && fallback) {
      selectLevel(fallback);
      setSelection(null);
      onSelectObject?.(null);
    }
  };

  const focusRoom = useCallback(
    (roomId: string) => {
      setSelection({ kind: 'room', id: roomId });
      onSelectObject?.(null);
      setNotice(null);
      const poly = geometry.rooms.get(roomId)?.polygon;
      if (!poly || poly.length === 0) return;
      const cx = poly.reduce((s, p) => s + p.x, 0) / poly.length;
      const cy = poly.reduce((s, p) => s + p.y, 0) / poly.length;
      const sx = cx * view.zoom + view.panX;
      const sy = cy * view.zoom + view.panY;
      if (sx < 0 || sy < 0 || sx > size.w || sy > size.h) {
        autoFit.current = false;
        setView({ ...view, panX: size.w / 2 - cx * view.zoom, panY: size.h / 2 - cy * view.zoom });
      }
    },
    [geometry.rooms, view, size, onSelectObject],
  );

  // ───────────── plasarea unei camere din paletă ─────────────
  const { ghost, dropGhost, startPlacing, placeCentered } = usePlacement({
    doc,
    activeLevelId,
    view,
    size,
    editable,
    placing,
    setPlacing,
    pointerWorld,
    setPointerWorld,
    oriented,
    setTurns,
    press,
    svgRef,
    geometry,
    session,
    genId,
    addAndSelect,
    setNotice,
    setToolRaw,
    setDraft,
    setSelection,
    onSelectObject,
    autoFit,
    setView,
  });

  const { deleteSelected, duplicateSelected } = useSelectionActions({
    doc,
    editable,
    selection,
    setSelection,
    selectedObjectId,
    groupIds,
    onSelectObject,
    setExtraIds,
    genId,
    run,
    runNotice,
    setConfirm,
    setNotice,
  });

  const onEyedropperPick = useCallback(
    (kind: 'room' | 'wall' | 'object', id: string) => {
      if (!editable) return;
      if (!copiedFinish) {
        const assignment = Object.values(doc.finishAssignments).find((a) => {
          if (kind === 'room') return a.target.kind === 'roomFloor' && a.target.roomId === id;
          if (kind === 'wall') return a.target.kind === 'wallSide' && a.target.wallId === id;
          return a.target.kind === 'objectSlot' && a.target.objectId === id;
        });
        const mat = assignment ? doc.catalogSnapshot.finishes[assignment.finishId] : undefined;
        if (!mat) {
          setNotice({
            tone: 'info',
            text: 'Elementul ales nu are încă un finisaj aplicat. Aplică întâi un material din panoul Materiale.',
          });
          return;
        }
        setCopiedFinish(mat);
        setNotice({
          tone: 'info',
          text: `Pipetă: am copiat „${mat.name.ro}”. Dă click pe altă cameră, perete sau obiect ca să-l aplici.`,
        });
        return;
      }
      const target =
        kind === 'room'
          ? ({ kind: 'roomFloor', roomId: id } as const)
          : kind === 'wall'
            ? ({ kind: 'wallSide', wallId: id, side: 'left' } as const)
            : ({ kind: 'objectSlot', objectId: id, slot: 'body' } as const);
      const ok = runNotice(`Aplică „${copiedFinish.name.ro}”`, (d) => {
        const r = applyFinish(d, copiedFinish, target, genId);
        return r.ok ? { ok: true, value: r.value.doc } : r;
      });
      if (ok) {
        setNotice({ tone: 'success', text: `Am aplicat „${copiedFinish.name.ro}”.` });
      }
    },
    [editable, copiedFinish, doc, runNotice, genId],
  );

  // Tastare directă a lungimii în timp ce tragi un perete (W) + scurtătura I pentru Pipetă
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName))) return;
      if (shortcuts && editable && e.key.toLowerCase() === 'i' && tool !== 'wall') {
        e.preventDefault();
        setTool(tool === 'eyedropper' ? 'select' : 'eyedropper');
        return;
      }
      if (tool !== 'wall' || !draft || !editable) return;
      if (/^[0-9.,]$/.test(e.key)) {
        e.preventDefault();
        setWallTypedLen((prev) => (prev.length < 8 ? prev + e.key : prev));
      } else if (e.key === 'Backspace' && wallTypedLen.length > 0) {
        e.preventDefault();
        setWallTypedLen((prev) => prev.slice(0, -1));
      } else if (e.key === 'Enter' && wallTypedLen.length > 0) {
        e.preventDefault();
        const raw = Number(wallTypedLen.replace(',', '.'));
        setWallTypedLen('');
        if (!Number.isFinite(raw) || raw <= 0) return;
        const u = doc.settings.displayUnit;
        const targetMm = Math.round(u === 'm' ? raw * 1000 : u === 'cm' ? raw * 10 : raw);
        if (targetMm < 100) return;
        const dx = draft.to.x - draft.from.x;
        const dy = draft.to.y - draft.from.y;
        const len = Math.hypot(dx, dy);
        const ux = len > 1 ? dx / len : 1;
        const uy = len > 1 ? dy / len : 0;
        const endPt = {
          x: Math.round(draft.from.x + ux * targetMm),
          y: Math.round(draft.from.y + uy * targetMm),
        };
        let wallId: string | null = null;
        const ok = runNotice('Adaugă perete', (d) => {
          const r = addWall(d, draft.start, endPt, genId, { levelId: activeLevelId });
          if (!r.ok) return r;
          wallId = r.value.wallId;
          return { ok: true, value: r.value.doc };
        });
        if (!ok || !wallId) return;
        const created = session.getState().doc.walls[wallId];
        setSelection({ kind: 'wall', id: wallId });
        if (created) {
          const n = session.getState().doc.nodes[created.endNodeId];
          if (n) {
            setDraft({
              start: { nodeId: n.id },
              from: { x: n.x, y: n.y },
              to: { x: n.x, y: n.y },
              snapNodeId: n.id,
            });
          }
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    shortcuts,
    editable,
    tool,
    draft,
    wallTypedLen,
    doc.settings.displayUnit,
    runNotice,
    genId,
    activeLevelId,
    session,
    setTool,
  ]);

  // ───────────── gesturi cu pointerul ─────────────
  const handlers = useCanvasHandlers({
    svgRef,
    view,
    setView,
    autoFit,
    grid,
    doc,
    activeLevelId,
    session,
    genId,
    editable,
    tool,
    ortho,
    draft,
    setDraft,
    measure,
    setMeasure,
    setNotice,
    runNotice,
    selection,
    setSelection,
    groupIds,
    groupSet,
    onSelectObject,
    setExtraIds,
    placing,
    dropGhost,
    gesture,
    dragRef,
    setDrag,
    setSmartGuides,
    setMarquee,
    onEyedropperPick,
  });

  // ───────────── tastatură ─────────────
  usePlanKeyboard({
    confirm,
    tool,
    setTool,
    doc,
    grid,
    selection,
    setSelection,
    selectedObjectId,
    groupIds,
    onSelectObject,
    setExtraIds,
    duplicateSelected,
    deleteSelected,
    runNotice,
    editable,
    shortcuts,
    placing,
    setPlacing,
    setTurns,
    setPointerWorld,
    press,
    gesture,
    drag,
    setDrag,
    draft,
    setDraft,
    autoFit,
    setView,
    zoomBy,
    fit,
  });

  // ───────────── afișare ─────────────
  const unit = doc.settings.displayUnit;
  const invalidLive = drag && issues.length > 0;
  const announcement = selectionAnnouncement({
    doc,
    geometry,
    selection,
    selectedObjectId,
    groupIds,
  });
  const statusLine = sessionStatusLine(state);
  const scaleLabel = formatLength(100 / view.zoom, unit);

  return (
    <section
      aria-label="Editor plan 2D"
      className="flex min-h-0 flex-1 flex-col overflow-hidden"
      data-testid="plan-editor"
      data-editable={editable}
    >
      <div
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className="sr-only"
        data-testid="selection-announcer"
      >
        {announcement}
      </div>

      {/* Benzi de avertisment/stare critică (doar-citire, conflict, eroare geometrică) */}
      {statusLine || (issues.length > 0 && !drag) ? (
        <div className="shrink-0 space-y-1.5 border-b border-stone-200 bg-surface px-3 py-1.5">
          {statusLine ? (
            <p
              role="status"
              data-testid="plan-status"
              className={`rounded-lg border px-3 py-1.5 text-xs ${STATUS_TONE_CLASS[statusLine.tone]}`}
            >
              {statusLine.text}
            </p>
          ) : null}
          {issues.length > 0 && !drag ? (
            <Alert tone="error" title="Planul conține probleme geometrice" testId="plan-invalid">
              <ul className="list-disc pl-5">
                {issues.slice(0, 5).map((i) => (
                  <li key={`${i.code}-${i.path}`}>{i.message}</li>
                ))}
              </ul>
              {issues.length > 5 ? <p>… și încă {issues.length - 5}.</p> : null}
            </Alert>
          ) : null}
        </div>
      ) : null}

      {/* 3-Zone Studio Shell */}
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden lg:flex-row">
        {/* ZONA 1A: Left Tool Rail (52px) */}
        <PlanToolbar
          tool={tool}
          setTool={setTool}
          editable={editable}
          canDelete={
            editable && ((!!selection && selection.kind !== 'node') || groupIds.length > 0)
          }
          onDelete={deleteSelected}
          activeDrawer={activeDrawer}
          onSelectDrawer={handleSelectDrawer}
          scope={scope}
        />

        {/* ZONA 1B: Left Retractable Drawer (284px) */}
        {activeDrawer !== null ? (
          <div
            aria-label={
              activeDrawer === 'catalog'
                ? 'Catalog de obiecte'
                : activeDrawer === 'materials'
                  ? 'Materiale și finisaje'
                  : activeDrawer === 'structure'
                    ? 'Structură proiect'
                    : scope === 'exterior'
                      ? 'Zone exterioare'
                      : 'Camere și structură'
            }
            className="studio-scroll max-h-72 shrink-0 overflow-y-auto border-b border-stone-200 bg-surface p-3 lg:max-h-none lg:w-[284px] lg:border-r lg:border-b-0"
            data-testid="studio-left-drawer"
          >
            {/* Portal host pentru CatalogBrowser (montat de CatalogPanel în ErrorBoundary) */}
            <div ref={leftDrawerRef} className={activeDrawer === 'catalog' ? '' : 'hidden'} />

            {activeDrawer === 'materials' ? leftDrawerContent : null}

            {activeDrawer === 'rooms' ? (
              <div className="space-y-3">
                <RoomPalette
                  unit={unit}
                  editable={editable}
                  activeId={placing?.id ?? null}
                  scope={scope}
                  onPress={startPlacing}
                  onPlaceCentered={placeCentered}
                  onAddCurvedBalcony={onAddCurvedBalcony}
                />
                <RoomList
                  doc={doc}
                  geometry={geometry}
                  selectedId={selection?.kind === 'room' ? selection.id : null}
                  onSelect={focusRoom}
                />
                <ElementList
                  doc={doc}
                  unit={unit}
                  onSelect={(kind, id) => setSelection({ kind, id })}
                />
              </div>
            ) : null}

            {activeDrawer === 'structure' ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-[13px] font-semibold tracking-tight text-stone-900">
                    Structură proiect
                  </h2>
                  <button
                    type="button"
                    onClick={() => handleSelectDrawer(null)}
                    aria-label="Închide panoul de structură"
                    className="rounded-md p-1 text-stone-500 hover:bg-stone-100 hover:text-stone-900"
                  >
                    <IconX size={14} />
                  </button>
                </div>
                <RoomList
                  doc={doc}
                  geometry={geometry}
                  selectedId={selection?.kind === 'room' ? selection.id : null}
                  onSelect={focusRoom}
                />
                <ElementList
                  doc={doc}
                  unit={unit}
                  onSelect={(kind, id) => setSelection({ kind, id })}
                />
                {Object.keys(doc.objects).length > 0 ? (
                  <div className="border-t border-stone-200/80 pt-3">
                    <h3 className="mb-1.5 text-[11px] font-semibold tracking-wider text-stone-500 uppercase">
                      Obiecte ({Object.keys(doc.objects).length})
                    </h3>
                    <ul className="space-y-0.5 text-xs">
                      {Object.values(doc.objects).map((o) => {
                        const label =
                          o.name ?? doc.catalogSnapshot.items[o.catalogItemId]?.name.ro ?? o.id;
                        const active = o.id === selectedObjectId;
                        return (
                          <li key={o.id}>
                            <button
                              type="button"
                              onClick={() => {
                                setSelection(null);
                                onSelectObject?.(o.id);
                              }}
                              className={`flex w-full items-center justify-between rounded-lg px-2 py-1 text-left ${
                                active
                                  ? 'bg-teal-50 font-medium text-teal-900'
                                  : 'text-stone-700 hover:bg-stone-100'
                              }`}
                            >
                              <span className="truncate">{label}</span>
                              <span className="ml-2 shrink-0 text-[10px] tabular-nums text-stone-400">
                                {o.size.widthMm}×{o.size.depthMm}
                              </span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : (
          /* Păstrăm host-ul portalului în DOM chiar dacă drawer-ul e ascuns */
          <div ref={leftDrawerRef} className="hidden" />
        )}

        {/* ZONA 2: Canvas Full-Bleed + Floating HUD */}
        <div className="relative flex min-h-[24rem] min-w-0 flex-1 flex-col bg-canvas">
          <div
            ref={boxRef}
            tabIndex={0}
            role="group"
            aria-label="Zona planului"
            aria-describedby="plan-hint"
            className="relative h-full min-h-80 flex-1 overflow-hidden bg-canvas focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-teal-700"
            data-testid="plan-box"
            onContextMenu={(e) => {
              e.preventDefault();
              const maxX = typeof window !== 'undefined' ? window.innerWidth - 220 : e.clientX;
              const maxY = typeof window !== 'undefined' ? window.innerHeight - 240 : e.clientY;
              setContextMenu({
                x: Math.max(8, Math.min(e.clientX, maxX)),
                y: Math.max(8, Math.min(e.clientY, maxY)),
              });
            }}
            onDragOver={(e) => {
              if (!editable) return;
              if (
                !Array.from(e.dataTransfer.types).includes('application/x-roomcraft-catalog-item')
              )
                return;
              e.preventDefault();
              e.dataTransfer.dropEffect = 'copy';
              const rect = boxRef.current?.getBoundingClientRect();
              if (rect) {
                setCatalogDropOver({ x: e.clientX - rect.left, y: e.clientY - rect.top });
              }
            }}
            onDragLeave={(e) => {
              if (e.currentTarget === e.target) setCatalogDropOver(null);
            }}
            onDrop={(e) => {
              const itemId = e.dataTransfer.getData('application/x-roomcraft-catalog-item');
              setCatalogDropOver(null);
              if (!editable || !itemId) return;
              e.preventDefault();
              const item = BUILTIN_ITEMS.find((i) => i.id === itemId);
              const rect = boxRef.current?.getBoundingClientRect();
              if (!item || !rect) return;
              const world = snapToGrid(
                toWorld(view, e.clientX - rect.left, e.clientY - rect.top),
                grid,
              );
              let created: string | null = null;
              const ok = runNotice(`Adaugă „${item.name.ro}”`, (d) => {
                const r = addObject(
                  d,
                  item,
                  { position: world, rotationDeg: 0, levelId: activeLevelId },
                  newId,
                );
                if (!r.ok) return r;
                created = r.value.objectId;
                return { ok: true, value: r.value.doc };
              });
              if (ok && created) {
                setSelection(null);
                onSelectObject?.(created);
                setInspectorOpen(true);
              }
            }}
          >
            <PlanCanvas
              svgRef={svgRef}
              doc={draftDoc}
              geometry={geometry}
              view={view}
              size={size}
              selection={selection}
              selectedObjectIds={groupSet}
              tool={tool}
              editable={editable}
              drag={drag}
              draft={draft}
              ghost={ghost}
              activeLevelId={activeLevelId}
              ghostLevelId={ghostLevelId}
              visibleObjectIds={visibleObjectIds}
              mepRoutes={visibleMepRoutes}
              clearanceZones={visibleClearanceZones}
              underlay={underlay}
              measureLine={measure ? { a: measure.a, b: measure.b } : null}
              smartGuides={smartGuides}
              marquee={marquee}
              wallRender={wallRender}
              onEditDimension={(target) => {
                if (!editable) return;
                const u = doc.settings.displayUnit;
                const formatted =
                  u === 'm'
                    ? String(Number((target.lengthMm / 1000).toFixed(2)))
                    : u === 'cm'
                      ? String(Number((target.lengthMm / 10).toFixed(1)))
                      : String(Math.round(target.lengthMm));
                setInlineDim({ ...target, value: formatted });
              }}
              handlers={handlers}
            />

            {/* Indicator vizual la Drag & Drop din Catalog pe Plan 2D */}
            {catalogDropOver ? (
              <div
                style={{ left: catalogDropOver.x, top: catalogDropOver.y }}
                className="pointer-events-none absolute z-30 -translate-x-1/2 -translate-y-full -mt-2 rounded-full border border-teal-500 bg-teal-700 px-2.5 py-1 text-[11px] font-semibold text-white shadow-lg"
                data-testid="catalog-drop-indicator"
              >
                + Plasează aici
              </div>
            ) : null}

            {/* Editor inline direct pe cota peretelui/camerei (click pe dimensiune pe canvas) */}
            {inlineDim && editable
              ? (() => {
                  const pos = toScreen(view, inlineDim.atWorld);
                  const u = doc.settings.displayUnit;
                  const commitInlineDim = () => {
                    const raw = Number(inlineDim.value.replace(',', '.'));
                    if (!Number.isFinite(raw) || raw <= 0) {
                      setInlineDim(null);
                      return;
                    }
                    const targetMm = Math.round(
                      u === 'm' ? raw * 1000 : u === 'cm' ? raw * 10 : raw,
                    );
                    if (targetMm < 100 || targetMm === inlineDim.lengthMm) {
                      setInlineDim(null);
                      return;
                    }
                    runNotice('Redimensionează din cotă', (d) => {
                      const wall = d.walls[inlineDim.wallId];
                      if (!wall) return { ok: false, error: 'Peretele nu mai există.' };
                      const a = d.nodes[wall.startNodeId];
                      const b = d.nodes[wall.endNodeId];
                      if (!a || !b) return { ok: false, error: 'Nodurile peretelui lipsesc.' };
                      if (inlineDim.roomId) {
                        const rectSize = rectInteriorSize(d, inlineDim.roomId);
                        if (rectSize.ok) {
                          const isHorizontal = Math.abs(b.x - a.x) >= Math.abs(b.y - a.y);
                          const r = resizeRectInterior(
                            d,
                            inlineDim.roomId,
                            isHorizontal ? 'e' : 's',
                            targetMm,
                          );
                          return r.ok ? { ok: true, value: withNodePositions(d, r.value) } : r;
                        }
                      }
                      const curLen = Math.hypot(b.x - a.x, b.y - a.y);
                      if (curLen < 1) return { ok: false, error: 'Perete de lungime nulă.' };
                      const ux = (b.x - a.x) / curLen;
                      const uy = (b.y - a.y) / curLen;
                      return moveNode(d, wall.endNodeId, {
                        x: Math.round(a.x + ux * targetMm),
                        y: Math.round(a.y + uy * targetMm),
                      });
                    });
                    setInlineDim(null);
                  };
                  return (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        commitInlineDim();
                      }}
                      style={{ left: pos.x, top: pos.y }}
                      data-testid="inline-dim-editor"
                      className="pointer-events-auto absolute z-30 flex -translate-x-1/2 -translate-y-1/2 items-center gap-1 rounded-xl border border-teal-600 bg-surface p-1 shadow-xl"
                    >
                      <input
                        type="number"
                        step="any"
                        autoFocus
                        value={inlineDim.value}
                        onFocus={(e) => e.currentTarget.select()}
                        onChange={(e) =>
                          setInlineDim((prev) => (prev ? { ...prev, value: e.target.value } : null))
                        }
                        onKeyDown={(e) => {
                          if (e.key === 'Escape') {
                            e.preventDefault();
                            setInlineDim(null);
                          }
                        }}
                        aria-label={`Lungime nouă (${u})`}
                        data-testid="inline-dim-input"
                        className="h-7 w-20 rounded-lg border border-stone-200 bg-surface-subtle px-2 text-xs font-medium tabular-nums text-stone-900 focus:border-teal-600 focus:outline-none"
                      />
                      <span className="pr-1 text-[11px] font-medium text-stone-500">{u}</span>
                      <button
                        type="submit"
                        aria-label="Aplică dimensiunea"
                        data-testid="inline-dim-apply"
                        className="rounded-lg bg-teal-700 px-2 py-1 text-[11px] font-semibold text-white hover:bg-teal-800"
                      >
                        OK
                      </button>
                      <button
                        type="button"
                        onClick={() => setInlineDim(null)}
                        aria-label="Anulează editarea"
                        className="rounded-lg p-1 text-stone-400 hover:bg-stone-100 hover:text-stone-800"
                      >
                        <IconX size={12} />
                      </button>
                    </form>
                  );
                })()
              : null}

            {/* Floating Top-Right Controls: Audit DIY + Schiță fundal + Export Planșă 2D + Straturi/Instalații + Inspector toggle */}
            <div className="pointer-events-none absolute top-3 right-3 z-20 flex flex-wrap items-center justify-end gap-1.5">
              <DiyAuditControl
                report={diyAudit}
                showClearances={showClearances}
                onToggleClearances={() => setShowClearances((v) => !v)}
                onSelectFinding={(f) => {
                  if (f.levelId && doc.levels[f.levelId]) selectLevel(f.levelId);
                  if (f.objectId && doc.objects[f.objectId]) {
                    setSelection(null);
                    onSelectObject?.(f.objectId);
                    setInspectorOpen(true);
                  } else if (f.openingId && doc.openings[f.openingId]) {
                    onSelectObject?.(null);
                    setSelection({ kind: 'opening', id: f.openingId });
                    setInspectorOpen(true);
                  } else if (f.roomId && doc.rooms[f.roomId]) {
                    onSelectObject?.(null);
                    setSelection({ kind: 'room', id: f.roomId });
                    setInspectorOpen(true);
                  }
                }}
              />
              <UnderlayControl underlay={underlay} onChange={setUnderlay} />
              <div className="pointer-events-auto relative">
                <button
                  type="button"
                  aria-expanded={constructionMenuOpen}
                  aria-label="Stil plan de construcție (hașurare și pereți interiori goi)"
                  title="Stil plan de construcție: hașurare pereți & pereți interiori goi"
                  onClick={() => setConstructionMenuOpen((v) => !v)}
                  data-testid="construction-style-toggle"
                  className={`inline-flex h-7 items-center gap-1 rounded-full border px-2.5 text-[11px] font-medium shadow-sm backdrop-blur-md transition-colors ${
                    wallRender.hatchPattern !== 'none' || wallRender.hollowInteriorWalls
                      ? 'border-teal-300 bg-teal-50/95 text-teal-900'
                      : 'border-stone-200/90 bg-surface/92 text-stone-700 hover:bg-surface'
                  }`}
                >
                  <IconWall size={12} />
                  <span className="hidden 2xl:inline">Construcție</span>
                </button>
                {constructionMenuOpen ? (
                  <div
                    className="absolute right-0 mt-1.5 w-60 space-y-2 rounded-2xl border border-stone-200 bg-surface/98 p-3 text-xs shadow-xl backdrop-blur-md"
                    data-testid="construction-style-popover"
                  >
                    <p className="text-[11px] font-semibold tracking-wide text-stone-500 uppercase">
                      Plan de construcție
                    </p>
                    <div className="space-y-1">
                      <span className="block text-[11px] font-medium text-stone-700">
                        Hașurare pereți
                      </span>
                      <div className="grid grid-cols-2 gap-1">
                        {(['none', 'diagonal', 'cross', 'masonry'] as const).map(
                          (p: WallHatchPattern) => (
                            <button
                              key={p}
                              type="button"
                              aria-pressed={wallRender.hatchPattern === p}
                              onClick={() =>
                                setWallRender((prev) => ({ ...prev, hatchPattern: p }))
                              }
                              data-testid={`plan-hatch-${p}`}
                              className={`rounded-lg border px-2 py-1 text-[11px] font-medium transition-colors ${
                                wallRender.hatchPattern === p
                                  ? 'border-teal-600 bg-teal-50 text-teal-900'
                                  : 'border-stone-200 bg-surface-subtle text-stone-600 hover:bg-stone-100'
                              }`}
                            >
                              {p === 'none'
                                ? 'Plin'
                                : p === 'diagonal'
                                  ? 'Diagonală 45°'
                                  : p === 'cross'
                                    ? 'Beton (×)'
                                    : 'Zidărie'}
                            </button>
                          ),
                        )}
                      </div>
                    </div>
                    <label className="flex cursor-pointer items-center gap-2 pt-0.5 text-[11px] text-stone-700">
                      <input
                        type="checkbox"
                        checked={wallRender.hollowInteriorWalls}
                        onChange={(e) =>
                          setWallRender((prev) => ({
                            ...prev,
                            hollowInteriorWalls: e.target.checked,
                          }))
                        }
                        data-testid="plan-hollow-interior-toggle"
                        className="rounded border-stone-300 text-teal-700 focus:ring-teal-600"
                      />
                      <span>Pereți interiori goi</span>
                    </label>
                    <div className="flex justify-between gap-1 border-t border-stone-200/80 pt-2">
                      <Button
                        size="xs"
                        variant="secondary"
                        onClick={() =>
                          setWallRender({ hatchPattern: 'diagonal', hollowInteriorWalls: true })
                        }
                        data-testid="plan-preset-construction"
                      >
                        Preset Construcție
                      </Button>
                      <Button
                        size="xs"
                        variant="ghost"
                        onClick={() => setConstructionMenuOpen(false)}
                      >
                        OK
                      </Button>
                    </div>
                    <Button
                      size="xs"
                      variant="primary"
                      className="w-full"
                      data-testid="open-construction-tools"
                      onClick={() => {
                        setConstructionMenuOpen(false);
                        setConstructionModalOpen(true);
                      }}
                    >
                      Deviz, Tâmplărie, Scară &amp; Secțiune
                    </Button>
                    <p className="text-[10px] text-stone-500">
                      Activ: {WALL_HATCH_LABELS[wallRender.hatchPattern]}
                      {wallRender.hollowInteriorWalls ? ' · Interiori goi' : ''}
                    </p>
                  </div>
                ) : null}
              </div>
              <ExportSheetControl
                doc={draftDoc}
                geometry={geometry}
                levelId={activeLevelId}
                wallRender={wallRender}
              />
              <MepLayersControl
                hiddenLayers={hiddenLayers}
                onToggleLayer={toggleLayer}
                showRoutes={showMepRoutes}
                onToggleRoutes={() => setShowMepRoutes((v) => !v)}
                analysis={mepAnalysis}
                editable={editable}
                onSyncBudget={() => {
                  const ok = runNotice('Sincronizează trasee instalații în Buget', (d) => ({
                    ok: true,
                    value: syncMepRoutesToBudget(d, selectGeometry(d)).doc,
                  }));
                  if (ok) {
                    setNotice({
                      tone: 'info',
                      text: 'Traseele de instalații (ml) au fost sincronizate în Buget.',
                    });
                  }
                }}
              />
              {!inspectorOpen ? (
                <button
                  type="button"
                  onClick={() => setInspectorOpen(true)}
                  aria-label="Arată inspectorul de proprietăți"
                  title="Arată inspectorul de proprietăți"
                  className="pointer-events-auto inline-flex h-7 items-center gap-1.5 rounded-full border border-stone-200/90 bg-surface/92 px-2.5 text-[11px] font-medium text-stone-700 shadow-sm backdrop-blur-md hover:bg-surface hover:text-stone-950"
                >
                  <IconPanelRight size={13} />
                  Inspector
                </button>
              ) : null}
            </div>

            {/* Floating Top-Left Multi-Level Selector Pill (Parter / Etaj / Subsol + Onion-Skin) */}
            <div
              className="pointer-events-auto absolute top-3 left-3 z-10 flex flex-wrap items-center gap-1 rounded-full border border-stone-200/90 bg-surface/92 px-2 py-1 text-[11px] shadow-sm backdrop-blur-md"
              role="group"
              aria-label="Niveluri clădire"
              data-testid="level-bar"
            >
              {levels.map((lvl) => {
                const active = lvl.id === activeLevelId;
                return (
                  <button
                    key={lvl.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      selectLevel(lvl.id);
                      setSelection(null);
                      onSelectObject?.(null);
                    }}
                    data-testid={`level-btn-${lvl.id}`}
                    className={`rounded-full px-2.5 py-0.5 font-medium transition-colors ${
                      active
                        ? 'bg-teal-700 text-white shadow-2xs'
                        : 'text-stone-700 hover:bg-stone-100'
                    }`}
                  >
                    {lvl.name}
                  </button>
                );
              })}
              {editable ? (
                <>
                  <button
                    type="button"
                    onClick={() => handleAddFloor('upper')}
                    title="Adaugă etaj nou deasupra"
                    data-testid="level-add-upper"
                    className="inline-flex items-center gap-0.5 rounded-full border border-stone-200 bg-surface-subtle px-2 py-0.5 font-medium text-stone-700 hover:bg-stone-100"
                  >
                    <IconPlus size={11} />
                    Etaj
                  </button>
                  {!levels.some((l) => l.elevationMm < 0) ? (
                    <button
                      type="button"
                      onClick={() => handleAddFloor('basement')}
                      title="Adaugă subsol"
                      data-testid="level-add-basement"
                      className="inline-flex items-center gap-0.5 rounded-full border border-stone-200 bg-surface-subtle px-2 py-0.5 font-medium text-stone-700 hover:bg-stone-100"
                    >
                      <IconPlus size={11} />
                      Subsol
                    </button>
                  ) : null}
                  {levels.length > 1 ? (
                    <button
                      type="button"
                      onClick={handleDeleteActiveLevel}
                      aria-label="Șterge nivelul activ"
                      title="Șterge nivelul activ"
                      data-testid="level-delete"
                      className="rounded-full p-1 text-stone-500 hover:bg-red-50 hover:text-red-700"
                    >
                      <IconTrash size={11} />
                    </button>
                  ) : null}
                </>
              ) : null}
              {levels.length > 1 && levels.findIndex((l) => l.id === activeLevelId) > 0 ? (
                <button
                  type="button"
                  aria-pressed={showOnionSkin}
                  onClick={() => setShowOnionSkin((v) => !v)}
                  title="Afișează conturul semi-transparent al nivelului inferior"
                  data-testid="level-onion-toggle"
                  className={`rounded-full px-2 py-0.5 font-medium ${
                    showOnionSkin
                      ? 'bg-amber-100 text-amber-900'
                      : 'text-stone-500 hover:bg-stone-100'
                  }`}
                >
                  Fantomă jos
                </button>
              ) : null}
            </div>

            {/* Floating Top-Center Contextual Action Bar (plasare cameră / selecție multiplă / plan gol) */}
            <div className="pointer-events-none absolute inset-x-3 top-3 z-10 flex flex-col items-center gap-2">
              {tool === 'wall' && editable && !placing ? (
                <div
                  className="pointer-events-auto flex flex-wrap items-center gap-2 rounded-full border border-teal-200 bg-surface/95 px-3 py-1.5 text-xs font-medium text-stone-800 shadow-md backdrop-blur-md"
                  data-testid="wall-tool-pill"
                >
                  <span className="inline-flex items-center gap-1 text-teal-900">
                    <IconWall size={13} />
                    Desenare pereți
                  </span>
                  <button
                    type="button"
                    aria-pressed={ortho}
                    onClick={() => setOrtho((v) => !v)}
                    title="Blochează pereții perfect drepți pe 0° / 90° (ține Alt pentru unghi liber)"
                    data-testid="wall-ortho-pill-toggle"
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold transition-colors ${
                      ortho
                        ? 'bg-teal-700 text-white shadow-2xs'
                        : 'border border-stone-200 bg-surface-subtle text-stone-700 hover:bg-stone-100'
                    }`}
                  >
                    {ortho ? 'Orto 90°: ON' : 'Orto 90°: OFF'}
                  </button>
                  <span className="hidden text-[11px] text-stone-500 sm:inline">
                    {wallTypedLen ? (
                      <strong
                        className="rounded bg-teal-50 px-1.5 py-0.5 font-mono text-teal-900"
                        data-testid="wall-typed-length"
                      >
                        Lungime: {wallTypedLen} {doc.settings.displayUnit} (Enter)
                      </strong>
                    ) : ortho ? (
                      '· Tastează lungimea + Enter · Alt = liber'
                    ) : (
                      '· Tastează lungimea + Enter · Shift = drept'
                    )}
                  </span>
                  <Button
                    size="xs"
                    variant="ghost"
                    onClick={() => {
                      setWallTypedLen('');
                      setTool('select');
                    }}
                    className="rounded-full text-stone-500"
                  >
                    Încheie (Esc)
                  </Button>
                </div>
              ) : null}

              {tool === 'eyedropper' && editable ? (
                <div
                  className="pointer-events-auto flex flex-wrap items-center gap-2 rounded-full border border-amber-300 bg-surface/95 px-3 py-1.5 text-xs font-medium text-stone-800 shadow-md backdrop-blur-md"
                  data-testid="eyedropper-pill"
                >
                  <span className="inline-flex items-center gap-1 text-amber-900">
                    <IconEyedropper size={13} />
                    {copiedFinish
                      ? `Pipetă: „${copiedFinish.name.ro}”`
                      : 'Pipetă: click pe o cameră/perete/obiect pentru a copia finisajul'}
                  </span>
                  {copiedFinish ? (
                    <Button
                      size="xs"
                      variant="secondary"
                      onClick={() => setCopiedFinish(null)}
                      className="rounded-full"
                    >
                      Alege altul
                    </Button>
                  ) : null}
                  <Button
                    size="xs"
                    variant="ghost"
                    onClick={() => {
                      setCopiedFinish(null);
                      setTool('select');
                    }}
                    className="rounded-full text-stone-500"
                  >
                    Încheie (Esc)
                  </Button>
                </div>
              ) : null}

              {placing ? (
                <div className="pointer-events-auto flex flex-wrap items-center gap-2 rounded-full border border-teal-200 bg-surface/95 px-3 py-1.5 text-xs font-medium text-stone-800 shadow-md backdrop-blur-md">
                  <span>
                    Plasează <strong className="text-teal-900">„{placing.label}”</strong>
                  </span>
                  <Button
                    size="xs"
                    variant="secondary"
                    onClick={() => setTurns((t) => (t + 1) % 4)}
                    title="Rotește camera din paletă cu 90° (R)"
                    data-testid="placing-rotate"
                    className="rounded-full"
                  >
                    <IconRotateCw size={12} />
                    Rotește camera (R)
                  </Button>
                  <Button
                    size="xs"
                    variant="ghost"
                    onClick={() => {
                      setPlacing(null);
                      setPointerWorld(null);
                      setTurns(0);
                    }}
                    className="rounded-full text-stone-500"
                  >
                    Anulează (Esc)
                  </Button>
                </div>
              ) : null}

              {groupIds.length > 1 ? (
                <div
                  className="pointer-events-auto flex flex-wrap items-center gap-1.5 rounded-full border border-teal-200 bg-teal-50/95 px-3.5 py-1.5 text-xs text-teal-950 shadow-md backdrop-blur-md"
                  data-testid="multi-selection"
                >
                  <span className="font-semibold">{groupIds.length} obiecte</span>
                  {(
                    [
                      ['left', 'Alin. St'],
                      ['centerX', 'Centru'],
                      ['right', 'Alin. Dr'],
                      ['top', 'Alin. Sus'],
                      ['distributeX', 'Distribuie'],
                    ] as const
                  ).map(([mode, lbl]) => (
                    <Button
                      key={mode}
                      size="xs"
                      variant="ghost"
                      disabled={!editable || (mode === 'distributeX' && groupIds.length < 3)}
                      data-testid={`multi-align-${mode}`}
                      onClick={() => {
                        runNotice(`Aliniere (${lbl})`, (d) => {
                          const objs = groupIds
                            .map((id) => d.objects[id])
                            .filter((o): o is NonNullable<typeof o> => Boolean(o));
                          if (objs.length < 2) return { ok: true, value: d };
                          let cur = d;
                          if (mode === 'left') {
                            const minX = Math.min(
                              ...objs.map((o) => o.position.x - o.size.widthMm / 2),
                            );
                            for (const o of objs) {
                              const r = updateObject(cur, o.id, {
                                position: {
                                  x: Math.round(minX + o.size.widthMm / 2),
                                  y: o.position.y,
                                },
                              });
                              if (r.ok) cur = r.value;
                            }
                          } else if (mode === 'right') {
                            const maxX = Math.max(
                              ...objs.map((o) => o.position.x + o.size.widthMm / 2),
                            );
                            for (const o of objs) {
                              const r = updateObject(cur, o.id, {
                                position: {
                                  x: Math.round(maxX - o.size.widthMm / 2),
                                  y: o.position.y,
                                },
                              });
                              if (r.ok) cur = r.value;
                            }
                          } else if (mode === 'centerX') {
                            const avgX = Math.round(
                              objs.reduce((s, o) => s + o.position.x, 0) / objs.length,
                            );
                            for (const o of objs) {
                              const r = updateObject(cur, o.id, {
                                position: { x: avgX, y: o.position.y },
                              });
                              if (r.ok) cur = r.value;
                            }
                          } else if (mode === 'top') {
                            const minY = Math.min(
                              ...objs.map((o) => o.position.y - o.size.depthMm / 2),
                            );
                            for (const o of objs) {
                              const r = updateObject(cur, o.id, {
                                position: {
                                  x: o.position.x,
                                  y: Math.round(minY + o.size.depthMm / 2),
                                },
                              });
                              if (r.ok) cur = r.value;
                            }
                          } else if (mode === 'distributeX' && objs.length >= 3) {
                            const sorted = [...objs].sort((a, b) => a.position.x - b.position.x);
                            const x0 = sorted[0]!.position.x;
                            const x1 = sorted[sorted.length - 1]!.position.x;
                            const step = (x1 - x0) / (sorted.length - 1);
                            sorted.forEach((o, i) => {
                              const r = updateObject(cur, o.id, {
                                position: { x: Math.round(x0 + i * step), y: o.position.y },
                              });
                              if (r.ok) cur = r.value;
                            });
                          }
                          return { ok: true, value: cur };
                        });
                      }}
                      className="rounded-full px-2 text-[10px]"
                    >
                      {lbl}
                    </Button>
                  ))}
                  <Button
                    size="xs"
                    variant="secondary"
                    disabled={!editable}
                    onClick={duplicateSelected}
                    className="rounded-full"
                  >
                    <IconCopy size={12} />
                    Duplică
                  </Button>
                  <Button
                    size="xs"
                    variant="danger"
                    disabled={!editable}
                    onClick={deleteSelected}
                    className="rounded-full"
                  >
                    <IconTrash size={12} />
                    Șterge
                  </Button>
                </div>
              ) : null}

              {editable && undeclaredRooms.length > 0 && !placing && !draft ? (
                <div
                  className="pointer-events-auto flex flex-wrap items-center gap-2 rounded-full border border-teal-500/50 bg-surface/95 px-3 py-1.5 text-xs shadow-md backdrop-blur-md"
                  data-testid="undeclared-room-banner"
                >
                  <span className="font-semibold text-teal-900">
                    Contur închis din pereți (~{undeclaredRooms[0]!.areaM2} m²)
                    {undeclaredRooms.length > 1 ? ` (+${undeclaredRooms.length - 1})` : ''}
                  </span>
                  <select
                    value={quickDeclareType}
                    onChange={(e) => setQuickDeclareType(e.target.value as Room['type'])}
                    aria-label="Tip încăpere de declarat"
                    data-testid="quick-declare-room-type"
                    className="h-7 rounded-full border border-teal-300 bg-surface-subtle px-2.5 text-xs font-medium text-stone-900"
                  >
                    <option value="kitchen">Bucătărie</option>
                    <option value="living">Living</option>
                    <option value="bedroom">Dormitor</option>
                    <option value="bathroom">Baie</option>
                    <option value="hall">Hol</option>
                    <option value="office">Birou</option>
                    <option value="storage">Debara</option>
                    <option value="other">Altă încăpere</option>
                  </select>
                  <Button
                    size="xs"
                    variant="primary"
                    className="rounded-full"
                    data-testid="quick-declare-room-btn"
                    onClick={() => {
                      const enc = undeclaredRooms[0]!;
                      const labels: Record<Room['type'], string> = {
                        living: 'Living',
                        bedroom: 'Dormitor',
                        kitchen: 'Bucătărie',
                        bathroom: 'Baie',
                        hall: 'Hol',
                        office: 'Birou',
                        storage: 'Debara',
                        other: 'Încăpere',
                      };
                      const err = onDeclareRoom(enc, labels[quickDeclareType], quickDeclareType);
                      if (err) setNotice({ tone: 'error', text: err });
                    }}
                  >
                    Declară cameră
                  </Button>
                </div>
              ) : null}

              {Object.keys(doc.nodes).length === 0 && Object.keys(doc.objects).length === 0 ? (
                <div
                  className="pointer-events-auto mt-10 max-w-md rounded-2xl border border-stone-200/90 bg-surface/95 p-4 text-center shadow-lg backdrop-blur-md"
                  data-testid="plan-empty"
                >
                  <p className="text-sm font-semibold text-stone-900">
                    {scope === 'exterior' ? 'Planul exterior este gol' : 'Începe planul în 1 click'}
                  </p>
                  <p className="mt-1 text-xs text-stone-600">
                    {scope === 'exterior'
                      ? 'Alege o zonă exterioară sau adaugă garduri, garaje, copaci și mașini din catalog.'
                      : 'Adaugă prima cameră, desenează pereți liberi sau plasează mobilier din catalog.'}
                  </p>
                  {editable ? (
                    <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                      <Button
                        size="xs"
                        variant="primary"
                        onClick={() => {
                          handleSelectDrawer('rooms');
                          const first =
                            scope === 'exterior' ? EXTERIOR_ZONE_PRESETS[0] : ROOM_PRESETS[0];
                          if (first) {
                            setTool('select');
                            setPlacing(first);
                            setTurns(0);
                          }
                        }}
                        data-testid="empty-action-room"
                      >
                        <IconRooms size={13} />
                        {scope === 'exterior' ? 'Adaugă curte / zonă' : 'Adaugă o cameră'}
                      </Button>
                      <Button
                        size="xs"
                        variant="secondary"
                        onClick={() => setTool('wall')}
                        data-testid="empty-action-wall"
                      >
                        <IconWall size={13} />
                        Desenează pereți (W)
                      </Button>
                      <Button
                        size="xs"
                        variant="secondary"
                        onClick={() => handleSelectDrawer('catalog')}
                        data-testid="empty-action-catalog"
                      >
                        <IconCatalog size={13} />
                        Catalog
                      </Button>
                    </div>
                  ) : null}
                </div>
              ) : null}

              {invalidLive ? (
                <p
                  role="status"
                  className="rounded-full border border-red-300 bg-red-50/95 px-4 py-1.5 text-xs font-medium text-red-900 shadow-sm backdrop-blur-md"
                  data-testid="drag-invalid"
                >
                  Poziția aceasta ar produce un plan invalid. Dacă o eliberezi aici, mutarea se
                  anulează.
                </p>
              ) : null}
            </div>

            {/* Floating Bottom Bar: Onboarding Checklist + Micro-Hint (stânga) + Zoom & Scurtături Pill (dreapta/centru) */}
            <div className="pointer-events-none absolute inset-x-3 bottom-3 z-10 flex flex-wrap items-end justify-between gap-2">
              <div className="flex flex-col items-start gap-2">
                {editable &&
                !onboardingDismissed &&
                (Object.keys(doc.rooms).length === 0 ||
                  Object.keys(doc.openings).length === 0 ||
                  Object.keys(doc.objects).length === 0) ? (
                  <div
                    className="pointer-events-auto w-60 rounded-2xl border border-stone-200/90 bg-surface/95 p-2.5 text-[11px] shadow-md backdrop-blur-md"
                    data-testid="onboarding-checklist"
                  >
                    <div className="mb-1.5 flex items-center justify-between">
                      <span className="font-semibold text-stone-800">Ghid rapid proiect</span>
                      <button
                        type="button"
                        onClick={() => {
                          setOnboardingDismissed(true);
                          try {
                            localStorage.setItem('rc:onboarding-done', '1');
                          } catch {
                            /* fără stocare */
                          }
                        }}
                        aria-label="Ascunde ghidul rapid"
                        className="rounded p-0.5 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
                      >
                        <IconX size={12} />
                      </button>
                    </div>
                    <ul className="space-y-1 text-stone-600">
                      {[
                        {
                          done: Object.keys(doc.rooms).length > 0,
                          label: 'Adaugă o cameră din panoul stâng',
                        },
                        {
                          done: Object.keys(doc.openings).length > 0,
                          label: 'Pune o ușă sau fereastră pe un perete',
                        },
                        {
                          done: Object.keys(doc.objects).length > 0,
                          label: 'Adaugă mobilier din Catalog',
                        },
                      ].map((step) => (
                        <li
                          key={step.label}
                          className={`flex items-center gap-1.5 ${step.done ? 'text-stone-400 line-through' : 'text-stone-700'}`}
                        >
                          <span
                            className={`flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border ${
                              step.done
                                ? 'border-teal-600 bg-teal-600 text-white'
                                : 'border-stone-300'
                            }`}
                          >
                            {step.done ? <IconCheck size={9} /> : null}
                          </span>
                          <span>{step.label}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
                <PlanHint placing={placing !== null} tool={tool} drawing={draft !== null} />
              </div>

              <div className="pointer-events-auto ml-auto flex flex-wrap items-center gap-1 rounded-full border border-stone-200/90 bg-surface/92 px-2 py-1 text-xs shadow-md backdrop-blur-md">
                <button
                  type="button"
                  onClick={() => zoomBy(1 / ZOOM_STEP)}
                  aria-label="Micșorează"
                  title="Micșorează (−)"
                  data-testid="zoom-out"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-full text-stone-700 hover:bg-stone-100 focus-visible:outline-2 focus-visible:outline-teal-700"
                >
                  <IconMinus size={14} />
                </button>
                <span
                  className="min-w-[6.5rem] px-1 text-center text-[11px] font-medium tabular-nums text-stone-700"
                  data-testid="zoom-level"
                >
                  100 px ≈ {scaleLabel}
                </span>
                <button
                  type="button"
                  onClick={() => zoomBy(ZOOM_STEP)}
                  aria-label="Mărește"
                  title="Mărește (+)"
                  data-testid="zoom-in"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-full text-stone-700 hover:bg-stone-100 focus-visible:outline-2 focus-visible:outline-teal-700"
                >
                  <IconPlus size={14} />
                </button>
                <span className="mx-0.5 h-4 w-px bg-stone-200" aria-hidden="true" />
                <button
                  type="button"
                  onClick={fit}
                  title="Potrivește planul în fereastră (0)"
                  data-testid="zoom-fit"
                  className="inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-[11px] font-medium text-stone-700 hover:bg-stone-100 focus-visible:outline-2 focus-visible:outline-teal-700"
                >
                  <IconFit size={13} />
                  Potrivește
                </button>
                <span className="mx-0.5 h-4 w-px bg-stone-200" aria-hidden="true" />
                <button
                  type="button"
                  aria-pressed={ortho}
                  onClick={() => setOrtho((v) => !v)}
                  title="Mod Orto 90°: trage pereții perfect drepți (orizontal/vertical). Ține Alt pentru unghi liber sau Shift când e oprit."
                  data-testid="ortho-toggle"
                  className={`inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-[11px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-teal-700 ${
                    ortho
                      ? 'bg-teal-50 text-teal-900 ring-1 ring-teal-700/25'
                      : 'text-stone-600 hover:bg-stone-100'
                  }`}
                >
                  <span>Orto 90°</span>
                </button>
                <span className="mx-0.5 h-4 w-px bg-stone-200" aria-hidden="true" />
                <label
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-2 py-1 text-[11px] font-medium text-stone-600 select-none hover:bg-stone-100"
                  title="Scurtături cu o singură tastă: W perete, V selectare, R rotire, + − zoom, 0 potrivire. Oprește-le dacă te încurcă."
                >
                  <input
                    type="checkbox"
                    checked={shortcuts}
                    onChange={(e) => setShortcuts(e.target.checked)}
                    className="h-3.5 w-3.5 accent-teal-700"
                    data-testid="shortcuts-toggle"
                  />
                  <span>Scurtături</span>
                </label>
              </div>
            </div>
          </div>
        </div>

        {/* ZONA 3: Right Contextual Inspector (296px, retractabil) */}
        {inspectorOpen ? (
          <aside
            aria-label="Proprietăți"
            className="studio-scroll flex shrink-0 flex-col border-t border-stone-200 bg-surface lg:w-[296px] lg:overflow-y-auto lg:border-t-0 lg:border-l"
            data-testid="studio-right-inspector"
          >
            <div className="flex items-center justify-between border-b border-stone-200/80 px-3 py-2">
              <span className="text-[11px] font-semibold tracking-wider text-stone-500 uppercase">
                {selectedObjectId
                  ? 'Inspector obiect'
                  : selection
                    ? 'Inspector selecție'
                    : 'Inspector plan'}
              </span>
              <button
                type="button"
                onClick={() => setInspectorOpen(false)}
                aria-label="Ascunde inspectorul de proprietăți"
                title="Ascunde inspectorul"
                className="rounded-md p-1 text-stone-400 hover:bg-stone-100 hover:text-stone-800"
              >
                <IconPanelRight size={14} />
              </button>
            </div>

            <div className="space-y-3 p-3">
              {notice ? (
                <Alert
                  tone={notice.tone}
                  title={notice.tone === 'error' ? 'Nu s-a putut aplica' : 'Informație'}
                  testId="plan-notice"
                >
                  {notice.text}
                </Alert>
              ) : null}

              {/* CatalogPanel / ObjectPanel (montat o singură dată în ErrorBoundary) */}
              {sidePanel}

              {/* Când un obiect este selectat, inspectorul afișează strict ObjectPanel (fără zgomot); altfel PropertiesPanel */}
              {!selectedObjectId ? (
                <PropertiesPanel
                  doc={doc}
                  geometry={geometry}
                  selection={selection}
                  editable={editable}
                  run={run}
                  select={(s) => {
                    setSelection(s);
                    setNotice(null);
                  }}
                  onAddOpening={onAddOpening}
                  onDelete={deleteSelected}
                  onWallFromNode={(nodeId) => {
                    const n = doc.nodes[nodeId];
                    if (!n) return;
                    setTool('wall');
                    setDraft({
                      start: { nodeId },
                      from: { x: n.x, y: n.y },
                      to: { x: n.x, y: n.y },
                      snapNodeId: nodeId,
                    });
                  }}
                  onAddRoom={onAddRoom}
                  onAddWall={onAddWall}
                  undeclaredRooms={undeclaredRooms}
                  onDeclareRoom={onDeclareRoom}
                  onGlazeRoom={onGlazeRoom}
                />
              ) : null}
            </div>
          </aside>
        ) : (
          /* Păstrăm sidePanel (CatalogPanel) montat pentru portalul CatalogBrowser chiar dacă inspectorul e ascuns */
          <div className="hidden">{sidePanel}</div>
        )}
      </div>

      <PlanContextMenu
        menu={contextMenu}
        onClose={() => setContextMenu(null)}
        editable={editable}
        selectedObjectId={selectedObjectId}
        selection={selection}
        scope={scope}
        onRotateObject={(deltaDeg) => {
          if (!selectedObjectId || !editable) return;
          runNotice('Rotește obiectul', (d) => {
            const o = d.objects[selectedObjectId];
            if (!o) return { ok: false, error: 'Obiectul nu mai există.' };
            return updateObject(d, selectedObjectId, {
              rotationDeg: (((o.rotationDeg + deltaDeg) % 360) + 360) % 360,
            });
          });
        }}
        onDuplicateObject={duplicateSelected}
        onAddOpening={onAddOpening}
        onOpenMaterials={() => handleSelectDrawer('materials')}
        onOpenCatalog={() => handleSelectDrawer('catalog')}
        onStartRoom={() => {
          handleSelectDrawer('rooms');
          const first = scope === 'exterior' ? EXTERIOR_ZONE_PRESETS[0] : ROOM_PRESETS[0];
          if (first) {
            setTool('select');
            setPlacing(first);
            setTurns(0);
          }
        }}
        onStartWall={() => setTool('wall')}
        onFitView={fit}
        onDelete={deleteSelected}
      />

      {constructionModalOpen ? (
        <ConstructionToolsModal
          doc={draftDoc}
          geometry={geometry}
          editable={editable}
          onClose={() => setConstructionModalOpen(false)}
          onSyncConstructionToBudget={(lines) => {
            const ok = runNotice('Sincronizează deviz construcție în Buget', (d) => {
              let cur = d;
              for (const line of lines) {
                const unit =
                  line.unit === 'm2' || line.unit === 'ml' || line.unit === 'buc'
                    ? line.unit
                    : 'lot';
                const r = addManualLine(cur, genId, {
                  category: line.stage === 'finishes' ? 'wall_finish' : 'other',
                  description: `[Construcție] ${line.name}`,
                  unit,
                  quantity: unit === 'lot' ? 1 : line.qty,
                  unitPriceMinor: unit === 'lot' ? line.totalMinor : line.unitPriceMinor,
                  vatBp: cur.settings.defaultVatBp,
                });
                if (r.ok) cur = r.value;
              }
              return { ok: true, value: cur };
            });
            if (ok) {
              setNotice({
                tone: 'info',
                text: `Devizul de construcție (${lines.length} linii) a fost trimis în Buget.`,
              });
              setConstructionModalOpen(false);
            }
          }}
        />
      ) : null}

      {confirm ? (
        <ConfirmDialog
          title={confirm.title}
          description={confirm.description}
          confirmLabel={confirm.label}
          onConfirm={async () => confirm.action()}
          secondary={
            confirm.secondary
              ? {
                  label: confirm.secondary.label,
                  onConfirm: async () => confirm.secondary!.action(),
                }
              : undefined
          }
          onClose={() => setConfirm(null)}
        />
      ) : null}
    </section>
  );
}
