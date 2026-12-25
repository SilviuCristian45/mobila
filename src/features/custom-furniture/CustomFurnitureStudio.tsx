'use client';

import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  DOOR_OVERLAYS,
  DRAWER_SYSTEMS,
  EDGE_BAND_THICKNESSES,
  FURNITURE_FAMILY_LABELS,
  FURNITURE_MATERIAL_SPECS,
  OBJECT_FINISH_SLOTS,
  PART_CUTOUT_KINDS,
  PART_KIND_LABELS,
  ROLE_LABELS,
  addAssemblyPart,
  addObject,
  analyzeWorkshopDfm,
  applyFinish,
  autoFitPart,
  autoTrimCollisions,
  buildWallToWallKitchen,
  clearFinish,
  computeAssemblyCutList,
  computeAssemblyDrillingMap,
  createEmptyAssembly,
  createPartPreset,
  cutListToCsv,
  defaultParams,
  detectCollisions,
  detectInteriorCells,
  duplicateAssemblyPart,
  edgePreset,
  getFurnitureMaterialSpec,
  removeAssemblyPart,
  resizeAssemblySmart,
  resolveLook,
  resolvePartMaterialId,
  rotateAssemblyPart,
  setLineOverride,
  snapAssemblyPart,
  splitCell,
  suggestPlacement,
  templateToAssembly,
  updateAssemblyPart,
  updateObject,
  type CatalogItem,
  type CellSplitAction,
  type CustomAssembly,
  type CustomAssemblyPart,
  type CustomPartCutout,
  type CustomPartEdges,
  type CustomPartKind,
  type CustomPartRole,
  type DoorOverlay,
  type DrawerSystem,
  type EdgeBandThickness,
  type GrainDirection,
  type ObjectFinishSlot,
  type ObjectParams,
  type ObjectSize,
  type PartCutoutKind,
  type PlacedObject,
} from '@/domain';
import { BUILTIN_ITEMS, isCustomFurnitureCategory, type SlotLooks } from '@/catalog';
import { BUILTIN_MATERIALS } from '@/materials';
import {
  cutListFileName,
  cutListXlsxFileName,
  downloadBlob,
  downloadTextFile,
} from '@/lib/download';
import { formatMoney } from '@/lib/format';
import { newId } from '@/lib/ids';
import { describeCommitFailure } from '@/lib/messages';
import { selectGeometry } from '@/state/selectors';
import type { CommitResult, ProjectSession, SessionState } from '@/state/session';
import { Button } from '@/ui/Button';
import { Alert } from '@/ui/feedback';
import { InspectorSection, SelectField, TextField } from '@/ui/fields';
import {
  IconCopy,
  IconCustomFurniture,
  IconDownload,
  IconEye,
  IconEyeOff,
  IconLayers,
  IconPlan2D,
  IconPlus,
  IconRedo,
  IconRotateCcw,
  IconRotateCw,
  IconRuler,
  IconTrash,
  IconUndo,
} from '@/ui/icons';
import { AtelierProPanel } from './AtelierProPanel';
import { buildCutLabelsHtml } from './cutLabels';
import { LiveMmInput } from './LiveMmInput';
import { MaterialPicker } from './MaterialPicker';
import { NestingDiagram } from './NestingDiagram';
import { ProjectCutAtelierModal } from './ProjectCutAtelierModal';

export type CustomPreviewPreset = 'perspective' | 'front' | 'back' | 'left' | 'right' | 'top';
export type CustomDisplayMode = 'solid' | 'wireframe' | 'xray';

export interface CustomPreviewProps {
  pieceName?: string;
  recipe: { id: string; version: number };
  sizeMm: ObjectSize;
  params: ObjectParams;
  colorHex: string;
  slotLooks: SlotLooks;
  hideFronts: boolean;
  viewPreset: CustomPreviewPreset;
  viewNonce: number;
  showDimensions: boolean;
  assembly?: CustomAssembly;
  selectedPartId?: string | null;
  onSelectPart?: (partId: string | null) => void;
  hoveredPartId?: string | null;
  onHoverPart?: (partId: string | null) => void;
  explodePct?: number;
  openFrontsPct?: number;
  displayMode?: CustomDisplayMode;
  collidingPartIds?: readonly string[];
  onMovePart?: (partId: string, delta: { dx: number; dy: number; dz: number }) => void;
}

type ConfigTab = 'structure' | 'materials' | 'cutlist' | 'atelier';
type MaterialSlotKey = 'body' | 'front' | 'top' | 'back' | 'hardware';

const ALL_CUSTOM_ITEMS = BUILTIN_ITEMS.filter((i) => isCustomFurnitureCategory(i.category));
const FREE_ASSEMBLY_ITEM =
  ALL_CUSTOM_ITEMS.find((i) => i.id === 'custom.assembly') ?? ALL_CUSTOM_ITEMS[0]!;
const CONVERTIBLE_TEMPLATES = ALL_CUSTOM_ITEMS.filter((i) => i.id !== 'custom.assembly');
const FURNITURE_MATERIALS = BUILTIN_MATERIALS.filter((m) => m.kind === 'furniture');
const GLASS_SPECS = FURNITURE_MATERIAL_SPECS.filter((m) => m.family === 'glass');

const PALETTE_GROUPS: ReadonlyArray<{
  title: string;
  items: ReadonlyArray<{ kind: CustomPartKind; short: string; role?: CustomPartRole }>;
}> = [
  {
    title: 'Plăci structurale',
    items: [
      { kind: 'horizontal', short: 'Poliță / Capac', role: 'body' },
      { kind: 'horizontal', short: 'Blat superior', role: 'top' },
      { kind: 'vertical', short: 'Lateral / Montant', role: 'body' },
      { kind: 'back', short: 'Panou spate PFL', role: 'back' },
    ],
  },
  {
    title: 'Închideri & sertare',
    items: [
      { kind: 'door_left', short: 'Ușă stânga' },
      { kind: 'door_right', short: 'Ușă dreapta' },
      { kind: 'door_double', short: 'Ușă dublă' },
      { kind: 'door_sliding', short: 'Ușă culisantă' },
      { kind: 'door_glass', short: 'Ușă sticlă / oglindă' },
      { kind: 'drawer', short: 'Sertar complet' },
    ],
  },
  {
    title: 'Accesorii & suport',
    items: [
      { kind: 'rod', short: 'Bară haine' },
      { kind: 'leg', short: 'Picioare / Cadru' },
      { kind: 'handle', short: 'Mâner / Gola' },
      { kind: 'filler', short: 'Blindă / Filler', role: 'front' },
    ],
  },
];

const SLOT_META: ReadonlyArray<{
  key: MaterialSlotKey;
  testSlot: string;
  label: string;
  defaultFamily: 'pal' | 'mdf' | 'worktop' | 'hdf' | 'metal';
}> = [
  { key: 'body', testSlot: 'body', label: 'Carcasă (PAL / Lemn)', defaultFamily: 'pal' },
  { key: 'front', testSlot: 'front', label: 'Fronturi (MDF / PAL)', defaultFamily: 'mdf' },
  { key: 'top', testSlot: 'top', label: 'Blat superior', defaultFamily: 'worktop' },
  { key: 'back', testSlot: 'back', label: 'Spate (PFL / HDF)', defaultFamily: 'hdf' },
  { key: 'hardware', testSlot: 'metal', label: 'Feronerie / Cadru', defaultFamily: 'metal' },
];

const failure = (r: Extract<CommitResult, { ok: false }>): string =>
  r.reason === 'invalid' ? describeCommitFailure(r) : r.message;

interface DraftMeta {
  editingObjectId: string | null;
  item: CatalogItem;
  name: string;
  params: ObjectParams;
  colorHex: string;
}

interface AssemblyHistory {
  past: CustomAssembly[];
  present: CustomAssembly;
  future: CustomAssembly[];
}

function initFromTemplate(item: CatalogItem): { meta: DraftMeta; assembly: CustomAssembly } {
  const params = defaultParams(item);
  const assembly =
    item.id === 'custom.assembly'
      ? createEmptyAssembly(item.defaultSize)
      : templateToAssembly(item.recipe.id, item.defaultSize, params);
  return {
    meta: {
      editingObjectId: null,
      item,
      name: item.name.ro,
      params,
      colorHex: item.defaultColorHex ?? '#c8a87e',
    },
    assembly,
  };
}

function initFromExisting(
  obj: PlacedObject,
  item: CatalogItem,
  doc: SessionState['doc'],
): { meta: DraftMeta; assembly: CustomAssembly } {
  const params = { ...defaultParams(item), ...obj.params };
  let assembly: CustomAssembly;
  if (obj.customAssembly) {
    assembly = JSON.parse(JSON.stringify(obj.customAssembly)) as CustomAssembly;
  } else {
    const slotDefaults: Partial<CustomAssembly['defaults']> = {};
    for (const a of Object.values(doc.finishAssignments)) {
      if (a.target.kind === 'objectSlot' && a.target.objectId === obj.id) {
        if (a.target.slot === 'body') slotDefaults.bodyMaterialId = a.finishId;
        else if (a.target.slot === 'front') slotDefaults.frontMaterialId = a.finishId;
        else if (a.target.slot === 'top') slotDefaults.topMaterialId = a.finishId;
        else if (a.target.slot === 'metal') slotDefaults.hardwareMaterialId = a.finishId;
      }
    }
    assembly = templateToAssembly(item.recipe.id, obj.size, params, slotDefaults);
  }
  return {
    meta: {
      editingObjectId: obj.id,
      item,
      name: obj.name ?? item.name.ro,
      params,
      colorHex: obj.colorHex ?? item.defaultColorHex ?? '#c8a87e',
    },
    assembly,
  };
}

function getDefaultMaterialForSlot(
  defaults: CustomAssembly['defaults'],
  slot: MaterialSlotKey,
): string {
  switch (slot) {
    case 'body':
      return defaults.bodyMaterialId;
    case 'front':
      return defaults.frontMaterialId;
    case 'top':
      return defaults.topMaterialId;
    case 'back':
      return defaults.backMaterialId;
    case 'hardware':
      return defaults.hardwareMaterialId;
  }
}

function setDefaultMaterialForSlot(
  defaults: CustomAssembly['defaults'],
  slot: MaterialSlotKey,
  materialId: string,
): CustomAssembly['defaults'] {
  switch (slot) {
    case 'body':
      return { ...defaults, bodyMaterialId: materialId };
    case 'front':
      return { ...defaults, frontMaterialId: materialId };
    case 'top':
      return { ...defaults, topMaterialId: materialId };
    case 'back':
      return { ...defaults, backMaterialId: materialId };
    case 'hardware':
      return { ...defaults, hardwareMaterialId: materialId };
  }
}

/**
 * Studioul Puzzle „Mobilă la comandă”:
 * - Construcție liberă placă cu placă & modul cu modul (De la zero SAU din șablon convertibil în puzzle)
 * - Snapping magnetic, Auto-Fit între plăci vecine, Împărțire rapidă de celulă (Split), Detectare & auto-trim coliziuni
 * - Dimensiuni live la milimetru (50–6000 mm) + Redimensionare globală inteligentă cu păstrarea grosimii reale
 * - Materiale reale (PAL, MDF, Lemn masiv, Placaj, PFL/HDF, Blaturi, Sticlă, Metal), direcție fibră și cant ABS per muchie
 * - Previzualizare 3D interactivă (selecție plăci, hover, vedere explodată, wireframe/X-Ray, 6 vederi, cote)
 * - Cut List real, optimizare 2D pe coli (SVG), prețuri reale per material, export CSV + Excel (.xlsx), sincronizare Buget
 */
export function CustomFurnitureStudio({
  session,
  state,
  initialObjectId = null,
  selectedWallInfo = null,
  onPlacedInPlan,
  renderPreview,
  genId = newId,
}: {
  session: ProjectSession;
  state: SessionState;
  initialObjectId?: string | null;
  selectedWallInfo?: { lengthMm: number; heightMm: number } | null;
  onPlacedInPlan: (objectId: string, goToPlan: boolean) => void;
  renderPreview: (props: CustomPreviewProps) => ReactNode;
  genId?: () => string;
}) {
  const { doc } = state;
  const editable = !state.readOnly && !state.conflict && state.status !== 'closed';
  const currency = doc.settings.currency;

  const projectCustomObjects = useMemo(() => {
    return Object.values(doc.objects)
      .map((obj) => {
        const item = doc.catalogSnapshot.items[obj.catalogItemId];
        return item && (isCustomFurnitureCategory(item.category) || obj.customAssembly)
          ? { obj, item }
          : null;
      })
      .filter((x): x is { obj: PlacedObject; item: CatalogItem } => x !== null);
  }, [doc.objects, doc.catalogSnapshot.items]);

  const initialState = useMemo(() => {
    if (initialObjectId && doc.objects[initialObjectId]) {
      const o = doc.objects[initialObjectId]!;
      const it = doc.catalogSnapshot.items[o.catalogItemId];
      if (it && (isCustomFurnitureCategory(it.category) || o.customAssembly)) {
        return initFromExisting(o, it, doc);
      }
    }
    // Pornește cu Dressing convertit în puzzle (păstrează experiența bogată imediată + buton „De la zero”)
    return initFromTemplate(CONVERTIBLE_TEMPLATES[0] ?? FREE_ASSEMBLY_ITEM);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [meta, setMeta] = useState<DraftMeta>(initialState.meta);
  const [atelierOpen, setAtelierOpen] = useState(false);
  const [history, setHistory] = useState<AssemblyHistory>({
    past: [],
    present: initialState.assembly,
    future: [],
  });
  const assembly = history.present;

  const [selectedPartId, setSelectedPartId] = useState<string | null>(null);
  const [hoveredPartId, setHoveredPartId] = useState<string | null>(null);
  const [configTab, setConfigTab] = useState<ConfigTab>('structure');
  const [studioMode, setStudioMode] = useState<'atelier' | 'simple'>('atelier');
  const [hideFronts, setHideFronts] = useState(false);
  const [showDimensions, setShowDimensions] = useState(true);
  const [viewPreset, setViewPreset] = useState<CustomPreviewPreset>('perspective');
  const [viewNonce, setViewNonce] = useState(0);
  const [explodePct, setExplodePct] = useState(0);
  const [openFrontsPct, setOpenFrontsPct] = useState(0);
  const [displayMode, setDisplayMode] = useState<CustomDisplayMode>('solid');
  const [activeMaterialSlot, setActiveMaterialSlot] = useState<MaterialSlotKey>('body');
  const [materialScope, setMaterialScope] = useState<'global' | 'part'>('global');
  const [splitCount, setSplitCount] = useState(2);
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [exportingXlsx, setExportingXlsx] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; text: string } | null>(
    null,
  );

  // Actualizare cu istoric Undo/Redo local (maxim 80 pași)
  const mutateAssembly = useCallback((updater: (cur: CustomAssembly) => CustomAssembly) => {
    setHistory((h) => {
      const next = updater(h.present);
      if (next === h.present) return h;
      return {
        past: [...h.past.slice(-79), h.present],
        present: next,
        future: [],
      };
    });
  }, []);

  const resetWith = useCallback((next: { meta: DraftMeta; assembly: CustomAssembly }) => {
    setMeta(next.meta);
    setHistory({ past: [], present: next.assembly, future: [] });
    setSelectedPartId(null);
    setHoveredPartId(null);
    setMaterialScope('global');
    setFeedback(null);
  }, []);

  const undo = useCallback(() => {
    setHistory((h) => {
      if (h.past.length === 0) return h;
      const prev = h.past[h.past.length - 1]!;
      return {
        past: h.past.slice(0, -1),
        present: prev,
        future: [h.present, ...h.future.slice(0, 79)],
      };
    });
  }, []);

  const redo = useCallback(() => {
    setHistory((h) => {
      if (h.future.length === 0) return h;
      const next = h.future[0]!;
      return {
        past: [...h.past.slice(-79), h.present],
        present: next,
        future: h.future.slice(1),
      };
    });
  }, []);

  const selectedPart = useMemo(
    () => (selectedPartId ? (assembly.parts.find((p) => p.id === selectedPartId) ?? null) : null),
    [assembly.parts, selectedPartId],
  );

  const collisions = useMemo(() => detectCollisions(assembly), [assembly]);
  const collidingPartIds = useMemo(
    () => [...new Set(collisions.flatMap((c) => [c.idA, c.idB]))],
    [collisions],
  );
  const interiorCells = useMemo(() => detectInteriorCells(assembly), [assembly]);
  const cutList = useMemo(() => computeAssemblyCutList(assembly), [assembly]);
  const dfm = useMemo(() => analyzeWorkshopDfm(assembly), [assembly]);
  const drillingMap = useMemo(() => computeAssemblyDrillingMap(assembly), [assembly]);

  const slotLooks = useMemo<SlotLooks>(() => {
    const mapSlot = (fid: string) => {
      const fin =
        doc.catalogSnapshot.finishes[fid] ?? FURNITURE_MATERIALS.find((m) => m.id === fid);
      if (fin) {
        const l = resolveLook(fin);
        return { hex: l.baseColorHex, roughness: l.roughness, metalness: l.metalness };
      }
      const spec = getFurnitureMaterialSpec(fid);
      return {
        hex: spec.appearance.baseColorHex,
        roughness: spec.appearance.roughness,
        metalness: spec.appearance.metalness,
      };
    };
    return {
      body: mapSlot(assembly.defaults.bodyMaterialId),
      front: mapSlot(assembly.defaults.frontMaterialId),
      top: mapSlot(assembly.defaults.topMaterialId),
      metal: mapSlot(assembly.defaults.hardwareMaterialId),
    };
  }, [assembly.defaults, doc.catalogSnapshot.finishes]);

  const handleDuplicateSelected = useCallback(() => {
    if (!editable || !selectedPartId) return;
    const id = genId();
    const res = duplicateAssemblyPart(assembly, selectedPartId, id);
    if (!res) return;
    mutateAssembly(() => res.assembly);
    setSelectedPartId(res.partId);
  }, [editable, selectedPartId, genId, assembly, mutateAssembly]);

  const handleDeleteSelected = useCallback(() => {
    if (!editable || !selectedPartId) return;
    const idToRemove = selectedPartId;
    mutateAssembly((cur) => removeAssemblyPart(cur, idToRemove));
    setSelectedPartId(null);
  }, [editable, selectedPartId, mutateAssembly]);

  // Scurtături tastatură locale (Ctrl+Z, Ctrl+Y, Ctrl+D, Delete)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inField =
        target !== null &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        if (inField) return;
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        if (inField) return;
        e.preventDefault();
        redo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
        if (inField || !selectedPartId) return;
        e.preventDefault();
        handleDuplicateSelected();
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && !inField && selectedPartId) {
        e.preventDefault();
        handleDeleteSelected();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [undo, redo, selectedPartId, handleDuplicateSelected, handleDeleteSelected]);

  const handleAddPiece = (kind: CustomPartKind, role?: CustomPartRole) => {
    if (!editable) return;
    const id = genId();
    const created = createPartPreset(assembly, kind, id, {
      ...(role ? { role } : {}),
    });
    const finalPart = snapEnabled ? snapAssemblyPart(assembly, created).part : created;
    mutateAssembly((cur) => addAssemblyPart(cur, finalPart));
    setSelectedPartId(finalPart.id);
    setConfigTab('structure');
  };

  const handleUpdatePart = (
    partId: string,
    patch: Partial<Omit<CustomAssemblyPart, 'id'>>,
    applySnap = false,
  ) => {
    if (!editable) return;
    mutateAssembly((cur) => {
      let next = updateAssemblyPart(cur, partId, patch);
      if (applySnap && snapEnabled) {
        const updated = next.parts.find((p) => p.id === partId);
        if (updated) {
          const snapped = snapAssemblyPart(next, updated).part;
          next = updateAssemblyPart(next, partId, snapped);
        }
      }
      return next;
    });
  };

  const handleSplitCell = (cellIdx: number, action: CellSplitAction) => {
    if (!editable) return;
    const cell = interiorCells[cellIdx];
    if (!cell) return;
    mutateAssembly((cur) => splitCell(cur, cell, action, splitCount, genId));
  };

  const commitToProject = (asNew: boolean, goToPlan: boolean) => {
    setFeedback(null);
    let targetId: string | null = null;
    const isUpdate = !asNew && meta.editingObjectId !== null && meta.editingObjectId in doc.objects;

    // Dacă itemul original din catalogSnapshot are limite vechi mai mici decât noua dimensiune,
    // plasăm ca `custom.assembly` (50..6000 mm) la creare nouă.
    const effectiveItem = isUpdate
      ? meta.item
      : assembly.size.widthMm < meta.item.sizeLimits.widthMm.min ||
          assembly.size.widthMm > meta.item.sizeLimits.widthMm.max ||
          assembly.size.depthMm < meta.item.sizeLimits.depthMm.min ||
          assembly.size.depthMm > meta.item.sizeLimits.depthMm.max ||
          assembly.size.heightMm < meta.item.sizeLimits.heightMm.min ||
          assembly.size.heightMm > meta.item.sizeLimits.heightMm.max
        ? FREE_ASSEMBLY_ITEM
        : meta.item;

    const r = session.apply(
      isUpdate ? `Actualizează „${meta.name}”` : `Plasează „${meta.name}”`,
      (d) => {
        let cur = d;
        if (isUpdate && meta.editingObjectId) {
          targetId = meta.editingObjectId;
          const up = updateObject(cur, targetId, {
            name: meta.name.trim() || null,
            size: assembly.size,
            params: meta.params,
            colorHex: meta.colorHex,
            customAssembly: assembly,
          });
          if (!up.ok) return up;
          cur = up.value;
        } else {
          const place = suggestPlacement(cur, effectiveItem, assembly.size, selectGeometry(cur));
          const added = addObject(
            cur,
            effectiveItem,
            {
              position: place.position,
              rotationDeg: place.rotationDeg,
              wallId: place.wallId,
              size: assembly.size,
              params: effectiveItem.id === meta.item.id ? meta.params : {},
              colorHex: meta.colorHex,
              customAssembly: assembly,
            },
            genId,
          );
          if (!added.ok) return added;
          cur = added.value.doc;
          targetId = added.value.objectId;
          if (meta.name.trim() && meta.name.trim() !== effectiveItem.name.ro) {
            const renamed = updateObject(cur, targetId, { name: meta.name.trim() });
            if (!renamed.ok) return renamed;
            cur = renamed.value;
          }
        }

        // Sincronizează finisajele de bază pe cele 4 sloturi ale obiectului
        const slotMap: Record<ObjectFinishSlot, string> = {
          body: assembly.defaults.bodyMaterialId,
          front: assembly.defaults.frontMaterialId,
          top: assembly.defaults.topMaterialId,
          metal: assembly.defaults.hardwareMaterialId,
        };
        for (const slot of OBJECT_FINISH_SLOTS) {
          const fid = slotMap[slot];
          const target = { kind: 'objectSlot' as const, objectId: targetId!, slot };
          const mat =
            cur.catalogSnapshot.finishes[fid] ?? FURNITURE_MATERIALS.find((m) => m.id === fid);
          if (mat) {
            const applied = applyFinish(cur, mat, target, genId);
            if (!applied.ok) return applied;
            cur = applied.value.doc;
          } else {
            const cleared = clearFinish(cur, target);
            if (cleared.ok) cur = cleared.value;
          }
        }

        // Sincronizează costul real din fișa de debitare în bugetul proiectului
        const priceSync = setLineOverride(cur, `object:${targetId!}`, {
          unitPriceMinor: cutList.cost.totalMinor,
          note: `Mobilă la comandă Puzzle: ${assembly.size.widthMm}×${assembly.size.depthMm}×${assembly.size.heightMm} mm · ${assembly.parts.length} piese · ${cutList.sheetsNeeded} coli (${cutList.nesting.overallUtilizationPct}% utiliz.) · ${cutList.edgeBandMl} ml cant`,
        });
        if (priceSync.ok) cur = priceSync.value;

        return { ok: true, value: cur };
      },
    );

    if (!r.ok) {
      setFeedback({ tone: 'error', text: failure(r) });
      return;
    }

    if (targetId) {
      setMeta((prev) => ({ ...prev, editingObjectId: targetId }));
      setFeedback({
        tone: 'success',
        text: isUpdate
          ? `Piesa „${meta.name}” a fost actualizată în plan și în buget.`
          : `Piesa „${meta.name}” a fost plasată în plan și sincronizată în buget.`,
      });
      onPlacedInPlan(targetId, goToPlan);
    }
  };

  const exportCsv = () => {
    downloadTextFile(
      cutListFileName(meta.name),
      cutListToCsv(meta.name, assembly.size, cutList, ';'),
      'text/csv',
    );
  };

  const printLabels = () => {
    const html = buildCutLabelsHtml(
      meta.name,
      cutList.panels.map((p, idx) => ({
        code: `P-${String(idx + 1).padStart(2, '0')}`,
        cabinetName: meta.name,
        partName: p.part,
        material: p.material,
        lengthMm: p.lengthMm,
        widthMm: p.widthMm,
        cutLengthMm: p.cutLengthMm,
        cutWidthMm: p.cutWidthMm,
        thicknessMm: p.thicknessMm,
        qty: p.qty,
        grain: p.grain,
        grainGroup: p.grainGroup,
        edges: p.edges,
      })),
    );
    const win =
      typeof window !== 'undefined' ? window.open('', '_blank', 'noopener,noreferrer') : null;
    if (!win) {
      downloadTextFile(`${meta.name || 'mobila'}-etichete.html`, html, 'text/html;charset=utf-8');
      return;
    }
    win.document.write(html);
    win.document.close();
  };

  const exportXlsx = async () => {
    setExportingXlsx(true);
    try {
      const { cutListXlsxBlob } = await import('./cutListXlsx');
      const blob = await cutListXlsxBlob(meta.name, assembly.size, cutList, currency);
      downloadBlob(cutListXlsxFileName(meta.name), blob);
    } catch {
      setFeedback({ tone: 'error', text: 'Exportul Excel (.xlsx) a eșuat.' });
    } finally {
      setExportingXlsx(false);
    }
  };

  const selectedPartMaterialId = selectedPart
    ? resolvePartMaterialId(assembly, selectedPart)
    : getDefaultMaterialForSlot(assembly.defaults, activeMaterialSlot);
  const selectedPartSpec = getFurnitureMaterialSpec(selectedPartMaterialId);

  return (
    <section
      aria-label="Studio mobilă la comandă"
      className="flex min-h-0 flex-1 flex-col overflow-hidden lg:flex-row"
      data-testid="custom-furniture-studio"
    >
      {/* COLOANA STÂNGA: Pornire (De la zero / Șabloane) + Piese Puzzle + Arbore piese + Piese proiect */}
      <aside
        aria-label="Piese puzzle, șabloane și arbore"
        className="studio-scroll flex shrink-0 flex-col gap-3 border-b border-stone-200 bg-surface p-3 lg:w-[272px] lg:overflow-y-auto lg:border-r lg:border-b-0"
      >
        {/* Pornire rapidă: De la zero vs Șabloane convertibile + Mod Simplu / Atelier */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[11px] font-semibold tracking-wider text-stone-500 uppercase">
              {studioMode === 'simple' ? 'Mod Simplu' : 'Constructor Puzzle'}
            </h2>
            <div
              role="group"
              aria-label="Nivel de detaliu configurator"
              className="inline-flex rounded-lg border border-stone-200 bg-surface-subtle p-0.5 text-[10px] font-medium"
            >
              <button
                type="button"
                aria-pressed={studioMode === 'simple'}
                onClick={() => {
                  setStudioMode('simple');
                  setSelectedPartId(null);
                  if (configTab === 'cutlist') setConfigTab('structure');
                }}
                data-testid="custom-mode-simple"
                className={`rounded-md px-2 py-0.5 transition-colors ${
                  studioMode === 'simple'
                    ? 'bg-surface text-teal-900 shadow-2xs'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                Simplu
              </button>
              <button
                type="button"
                aria-pressed={studioMode === 'atelier'}
                onClick={() => setStudioMode('atelier')}
                data-testid="custom-mode-atelier"
                className={`rounded-md px-2 py-0.5 transition-colors ${
                  studioMode === 'atelier'
                    ? 'bg-surface text-amber-900 shadow-2xs'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                Atelier
              </button>
            </div>
          </div>
          {studioMode === 'atelier' ? (
            <Button
              variant={
                meta.editingObjectId === null && assembly.templateId === 'empty'
                  ? 'primary'
                  : 'secondary'
              }
              size="sm"
              disabled={!editable}
              className="w-full justify-start"
              onClick={() => resetWith(initFromTemplate(FREE_ASSEMBLY_ITEM))}
              data-testid="custom-start-empty"
            >
              <IconPlus size={14} />
              De la zero (Corp liber)
            </Button>
          ) : (
            <p className="rounded-lg border border-stone-200/80 bg-surface-subtle p-2 text-[11px] leading-snug text-stone-600">
              Alege un șablon mai jos, ajustează dimensiunile și culorile în dreapta, apoi apasă{' '}
              <strong>Plasează în plan</strong>. Pentru plăci individuale și debitare, treci pe{' '}
              <strong>Atelier</strong>.
            </p>
          )}
        </div>

        {/* Catalog Piese de Puzzle (+ Adaugă placă / modul) + Arbore de piese (doar în Mod Atelier) */}
        {studioMode === 'atelier' ? (
          <>
            <InspectorSection title="Adaugă piese de puzzle" defaultOpen testId="puzzle-palette">
              <div className="space-y-2">
                {PALETTE_GROUPS.map((grp) => (
                  <div key={grp.title} className="space-y-1">
                    <p className="text-[10px] font-semibold text-stone-400 uppercase">
                      {grp.title}
                    </p>
                    <div className="grid grid-cols-2 gap-1">
                      {grp.items.map((it) => (
                        <button
                          key={`${it.kind}-${it.role ?? 'def'}`}
                          type="button"
                          disabled={!editable}
                          onClick={() => handleAddPiece(it.kind, it.role)}
                          data-testid={
                            it.role === 'top' ? 'puzzle-add-top' : `puzzle-add-${it.kind}`
                          }
                          className="flex items-center gap-1 rounded-lg border border-stone-200 bg-surface-subtle px-2 py-1.5 text-left text-[11px] font-medium text-stone-800 transition-colors hover:border-teal-600/50 hover:bg-teal-50/60 hover:text-teal-950 disabled:opacity-40"
                        >
                          <IconPlus size={11} className="shrink-0 text-teal-700" />
                          <span className="truncate">{it.short}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </InspectorSection>

            {/* Arbore de piese (Outliner sincronizat bidirecțional cu 3D) */}
            <InspectorSection
              title="Arbore de piese"
              badge={`${assembly.parts.length}`}
              defaultOpen
              testId="puzzle-outliner"
            >
              {assembly.parts.length === 0 ? (
                <p className="rounded-lg border border-dashed border-stone-200 p-2.5 text-[11px] text-stone-500">
                  Pânza este goală. Adaugă plăci din catalogul de mai sus sau alege un șablon
                  convertibil.
                </p>
              ) : (
                <ul className="max-h-56 space-y-1 overflow-y-auto pr-0.5">
                  {assembly.parts.map((part) => {
                    const isSel = selectedPartId === part.id;
                    const isCol = collidingPartIds.includes(part.id);
                    const matSpec = getFurnitureMaterialSpec(resolvePartMaterialId(assembly, part));
                    return (
                      <li key={part.id} className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedPartId(part.id);
                            setConfigTab('structure');
                          }}
                          onMouseEnter={() => setHoveredPartId(part.id)}
                          onMouseLeave={() => setHoveredPartId(null)}
                          data-testid={`outliner-part-${part.id}`}
                          aria-pressed={isSel}
                          className={`flex min-w-0 flex-1 items-center gap-1.5 rounded-lg border px-2 py-1 text-left transition-colors ${
                            isSel
                              ? 'border-teal-700 bg-teal-50 text-teal-950'
                              : isCol
                                ? 'border-red-300 bg-red-50/70 text-red-950'
                                : 'border-stone-200/80 bg-surface-subtle text-stone-800 hover:bg-surface'
                          }`}
                        >
                          <span
                            className="h-3 w-3 shrink-0 rounded-sm border border-stone-300"
                            style={{ backgroundColor: matSpec.appearance.baseColorHex }}
                            aria-hidden="true"
                          />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[11px] font-medium">
                              {part.name}
                            </span>
                            <span className="block truncate text-[9px] tabular-nums text-stone-500">
                              {part.widthMm}×{part.depthMm}×{part.heightMm} · g{part.thicknessMm}
                            </span>
                          </span>
                          {isCol ? (
                            <span
                              className="h-2 w-2 shrink-0 rounded-full bg-red-600"
                              title="Coliziune detectată"
                            />
                          ) : null}
                        </button>
                        <button
                          type="button"
                          disabled={!editable}
                          aria-label={`Șterge ${part.name}`}
                          onClick={() => {
                            mutateAssembly((cur) => removeAssemblyPart(cur, part.id));
                            if (selectedPartId === part.id) setSelectedPartId(null);
                          }}
                          className="flex h-7 w-6 shrink-0 items-center justify-center rounded-md text-stone-400 hover:bg-red-50 hover:text-red-700 disabled:opacity-40"
                        >
                          <IconTrash size={12} />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </InspectorSection>
          </>
        ) : null}

        {/* Șabloane convertibile în puzzle */}
        <InspectorSection title="Șabloane convertibile" defaultOpen testId="custom-templates-list">
          <ul className="space-y-1">
            {CONVERTIBLE_TEMPLATES.map((tpl) => {
              const active = meta.editingObjectId === null && assembly.templateId === tpl.recipe.id;
              return (
                <li key={tpl.id}>
                  <button
                    type="button"
                    disabled={!editable}
                    onClick={() => resetWith(initFromTemplate(tpl))}
                    data-testid={`custom-template-${tpl.id}`}
                    className={`flex w-full items-start gap-2 rounded-xl border p-2 text-left transition-colors ${
                      active
                        ? 'border-amber-600/60 bg-amber-50/70 text-stone-950 shadow-2xs'
                        : 'border-stone-200 bg-surface-subtle text-stone-800 hover:border-stone-300 hover:bg-surface'
                    }`}
                  >
                    <IconCustomFurniture
                      size={15}
                      className={active ? 'mt-0.5 text-amber-700' : 'mt-0.5 text-stone-400'}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[11px] font-semibold">{tpl.name.ro}</p>
                      <p className="text-[10px] tabular-nums text-stone-500">
                        {tpl.defaultSize.widthMm} × {tpl.defaultSize.depthMm} ×{' '}
                        {tpl.defaultSize.heightMm} mm
                      </p>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        </InspectorSection>

        {/* Piese existente în proiect */}
        <InspectorSection
          title="Piese în proiect"
          badge={`${projectCustomObjects.length}`}
          defaultOpen
        >
          {projectCustomObjects.length === 0 ? (
            <p className="rounded-xl border border-dashed border-stone-200 p-2.5 text-[11px] text-stone-500">
              Nu ai plasat încă piese la comandă în acest proiect.
            </p>
          ) : (
            <ul className="space-y-1" data-testid="custom-project-pieces">
              {projectCustomObjects.map(({ obj, item }) => {
                const active = meta.editingObjectId === obj.id;
                return (
                  <li key={obj.id}>
                    <button
                      type="button"
                      onClick={() => resetWith(initFromExisting(obj, item, doc))}
                      data-testid={`custom-piece-${obj.id}`}
                      className={`flex w-full flex-col rounded-xl border px-2.5 py-1.5 text-left transition-colors ${
                        active
                          ? 'border-teal-700 bg-teal-50 text-teal-950'
                          : 'border-stone-200 bg-surface-subtle text-stone-800 hover:bg-surface'
                      }`}
                    >
                      <span className="truncate text-xs font-semibold">
                        {obj.name ?? item.name.ro}
                      </span>
                      <span className="text-[10px] tabular-nums text-stone-500">
                        {obj.size.widthMm} × {obj.size.depthMm} × {obj.size.heightMm} mm
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </InspectorSection>
      </aside>

      {/* COLOANA CENTRALĂ: Preview 3D Interactiv (Puzzle Viewer) + Alerte coliziuni + Floating Controls */}
      <div className="relative flex min-h-[24rem] min-w-0 flex-1 flex-col bg-canvas">
        {renderPreview({
          pieceName: meta.name,
          recipe: meta.item.recipe,
          sizeMm: assembly.size,
          params: meta.params,
          colorHex: meta.colorHex,
          slotLooks,
          hideFronts,
          viewPreset,
          viewNonce,
          showDimensions,
          assembly,
          selectedPartId,
          onSelectPart: (id) => {
            setSelectedPartId(id);
            if (id) setConfigTab((prev) => (prev === 'cutlist' ? 'structure' : prev));
          },
          hoveredPartId,
          onHoverPart: setHoveredPartId,
          explodePct,
          openFrontsPct,
          displayMode,
          collidingPartIds,
          onMovePart: editable
            ? (partId, delta) => {
                mutateAssembly((cur) => {
                  const p = cur.parts.find((x) => x.id === partId);
                  if (!p) return cur;
                  const moved = {
                    ...p,
                    x: Math.max(0, Math.min(6000, p.x + delta.dx)),
                    y: Math.max(0, Math.min(6000, p.y + delta.dy)),
                    z: Math.max(0, Math.min(6000, p.z + delta.dz)),
                  };
                  const finalPart = snapEnabled ? snapAssemblyPart(cur, moved).part : moved;
                  return updateAssemblyPart(cur, partId, finalPart);
                });
              }
            : undefined,
        })}

        {/* Avertisment coliziuni cu acțiune rapidă „Ajustează automat” */}
        {collisions.length > 0 ? (
          <div
            role="status"
            data-testid="puzzle-collision-banner"
            className="absolute top-14 left-1/2 z-20 flex -translate-x-1/2 items-center gap-2 rounded-full border border-red-300 bg-red-50/95 px-3 py-1.5 text-xs text-red-900 shadow-md backdrop-blur-md"
          >
            <span className="font-semibold">
              {collisions.length}{' '}
              {collisions.length === 1 ? 'suprapunere detectată' : 'suprapuneri detectate'}
            </span>
            <span className="hidden text-[11px] text-red-700 sm:inline">
              ({collisions[0]!.nameA} ↔ {collisions[0]!.nameB})
            </span>
            <Button
              variant="danger"
              size="xs"
              disabled={!editable}
              onClick={() => mutateAssembly((cur) => autoTrimCollisions(cur))}
              data-testid="puzzle-auto-trim"
            >
              Ajustează automat
            </Button>
          </div>
        ) : null}

        {/* Floating Bottom Controls Pill: Undo/Redo + Explode Slider + Toggles + 6 Vederi */}
        <div className="pointer-events-none absolute inset-x-3 bottom-3 z-10 flex flex-col items-center gap-1.5">
          {/* Bară Exploded View + Display + Undo/Redo */}
          <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-1.5 rounded-2xl border border-stone-200/90 bg-surface/94 px-2.5 py-1.5 shadow-md backdrop-blur-md">
            <div className="flex items-center gap-0.5">
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7 rounded-full"
                disabled={history.past.length === 0 || !editable}
                onClick={undo}
                aria-label="Anulează (Ctrl+Z)"
                title="Anulează (Ctrl+Z)"
                data-testid="custom-undo"
              >
                <IconUndo size={13} />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7 rounded-full"
                disabled={history.future.length === 0 || !editable}
                onClick={redo}
                aria-label="Refă (Ctrl+Y)"
                title="Refă (Ctrl+Y)"
                data-testid="custom-redo"
              >
                <IconRedo size={13} />
              </Button>
            </div>

            <span className="h-4 w-px bg-stone-200" aria-hidden="true" />

            {/* Slider Vedere Explodată (Puzzle) */}
            <label className="flex items-center gap-1.5 text-[11px] font-medium text-stone-700">
              <IconLayers size={13} className="text-teal-700" />
              <span>Explodat</span>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={explodePct}
                onChange={(e) => setExplodePct(Number(e.target.value))}
                aria-label="Vedere explodată puzzle"
                data-testid="custom-explode-slider"
                className="h-1.5 w-20 cursor-pointer accent-teal-700"
              />
              <span className="w-7 text-right text-[10px] tabular-nums text-stone-500">
                {explodePct}%
              </span>
            </label>

            <span className="h-4 w-px bg-stone-200" aria-hidden="true" />

            {/* Slider Deschidere uși & sertare în 3D */}
            <label className="flex items-center gap-1.5 text-[11px] font-medium text-stone-700">
              <span>Deschide</span>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={openFrontsPct}
                onChange={(e) => setOpenFrontsPct(Number(e.target.value))}
                aria-label="Deschidere uși și sertare în 3D"
                data-testid="custom-open-fronts-slider"
                className="h-1.5 w-16 cursor-pointer accent-teal-700"
              />
              <span className="w-7 text-right text-[10px] tabular-nums text-stone-500">
                {openFrontsPct}%
              </span>
            </label>

            <span className="h-4 w-px bg-stone-200" aria-hidden="true" />

            <Button
              variant={hideFronts ? 'primary' : 'ghost'}
              size="xs"
              className="rounded-full"
              aria-pressed={hideFronts}
              onClick={() => setHideFronts((v) => !v)}
              data-testid="custom-toggle-interior"
            >
              {hideFronts ? <IconEyeOff size={13} /> : <IconEye size={13} />}
              {hideFronts ? 'Cu fronturi' : 'Fără fronturi'}
            </Button>

            <Button
              variant={showDimensions ? 'secondary' : 'ghost'}
              size="xs"
              className="rounded-full"
              aria-pressed={showDimensions}
              onClick={() => setShowDimensions((v) => !v)}
              data-testid="custom-toggle-dimensions"
            >
              <IconRuler size={13} />
              Cote
            </Button>

            <Button
              variant={displayMode !== 'solid' ? 'secondary' : 'ghost'}
              size="xs"
              className="rounded-full"
              onClick={() =>
                setDisplayMode((m) =>
                  m === 'solid' ? 'xray' : m === 'xray' ? 'wireframe' : 'solid',
                )
              }
              data-testid="custom-display-mode"
            >
              {displayMode === 'solid' ? 'Solid' : displayMode === 'xray' ? 'X-Ray' : 'Wireframe'}
            </Button>
          </div>

          {/* Bară 6 vederi rapide */}
          <div className="pointer-events-auto flex flex-wrap items-center gap-0.5 rounded-full border border-stone-200/90 bg-surface/92 px-2 py-0.5 shadow-sm backdrop-blur-md">
            {(
              [
                ['perspective', '3D'],
                ['front', 'Față'],
                ['back', 'Spate'],
                ['left', 'Stânga'],
                ['right', 'Dreapta'],
                ['top', 'Sus'],
              ] as const
            ).map(([preset, label]) => (
              <Button
                key={preset}
                variant={viewPreset === preset ? 'secondary' : 'ghost'}
                size="xs"
                className="rounded-full"
                onClick={() => {
                  setViewPreset(preset);
                  setViewNonce((n) => n + 1);
                }}
                data-testid={`custom-view-${preset}`}
              >
                {label}
              </Button>
            ))}
            <Button
              variant="ghost"
              size="icon"
              className="h-6 w-6 rounded-full"
              aria-label="Resetează unghiul 3D"
              title="Resetează unghiul 3D"
              onClick={() => {
                setViewPreset('perspective');
                setExplodePct(0);
                setViewNonce((n) => n + 1);
              }}
            >
              <IconRotateCcw size={12} />
            </Button>
          </div>
        </div>
      </div>

      {/* COLOANA DREAPTA: Inspector placă & gabarit | Materiale & canturi | Debitare 2D & Cost */}
      <aside
        aria-label="Configurator piesă și debitare"
        className="flex shrink-0 flex-col border-t border-stone-200 bg-surface lg:w-[376px] lg:border-t-0 lg:border-l"
      >
        {/* Sub-taburi Configurator */}
        <div className="border-b border-stone-200 p-2.5">
          <div
            role="group"
            aria-label="Secțiuni configurator"
            className="grid grid-cols-4 gap-1 rounded-lg bg-stone-100 p-0.5"
          >
            {(
              [
                ['structure', 'Structură'],
                ['materials', 'Materiale'],
                ['cutlist', 'Debitare'],
                ['atelier', 'Unelte Atelier'],
              ] as const
            ).map(([tab, label]) => (
              <button
                key={tab}
                type="button"
                aria-pressed={configTab === tab}
                onClick={() => setConfigTab(tab)}
                data-testid={`custom-tab-${tab}`}
                className={`relative rounded-md px-1.5 py-1.5 text-[11px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-teal-700 ${
                  configTab === tab
                    ? 'bg-surface text-stone-950 shadow-2xs'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                {label}
                {tab === 'atelier' && dfm.errorCount + dfm.warningCount > 0 ? (
                  <span
                    className={`ml-1 inline-flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[9px] font-bold text-white ${
                      dfm.errorCount > 0 ? 'bg-red-600' : 'bg-amber-600'
                    }`}
                  >
                    {dfm.errorCount + dfm.warningCount}
                  </span>
                ) : null}
              </button>
            ))}
          </div>
        </div>

        {/* Conținut scrollabil configurator */}
        <div className="studio-scroll flex-1 space-y-3 overflow-y-auto p-3">
          {feedback ? (
            <Alert tone={feedback.tone} title={feedback.text} testId="custom-feedback" />
          ) : null}

          {configTab === 'structure' ? (
            <div className="space-y-3" data-testid="custom-panel-structure">
              {/* INSPECTOR PLACĂ SELECTATĂ */}
              {selectedPart ? (
                <div
                  className="space-y-3 rounded-xl border border-teal-700/35 bg-teal-50/35 p-2.5"
                  data-testid="selected-part-inspector"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[10px] font-semibold tracking-wider text-teal-800 uppercase">
                        Placă selectată · {PART_KIND_LABELS[selectedPart.kind]}
                      </p>
                      <p className="truncate text-xs font-semibold text-stone-900">
                        {selectedPart.name}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedPartId(null)}
                      className="text-[11px] font-medium text-stone-500 underline hover:text-stone-900"
                    >
                      Deselectează
                    </button>
                  </div>

                  {/* Acțiuni rapide puzzle pe placă */}
                  <div className="grid grid-cols-4 gap-1">
                    <Button
                      size="xs"
                      disabled={!editable}
                      onClick={() => {
                        mutateAssembly((cur) => {
                          const p = cur.parts.find((x) => x.id === selectedPart.id);
                          if (!p) return cur;
                          return updateAssemblyPart(cur, p.id, snapAssemblyPart(cur, p).part);
                        });
                      }}
                      data-testid="part-action-snap"
                    >
                      Snap
                    </Button>
                    <Button
                      size="xs"
                      disabled={!editable}
                      onClick={() => {
                        mutateAssembly((cur) => {
                          const p = cur.parts.find((x) => x.id === selectedPart.id);
                          if (!p) return cur;
                          return updateAssemblyPart(cur, p.id, autoFitPart(cur, p));
                        });
                      }}
                      data-testid="part-action-autofit"
                    >
                      Auto-Fit
                    </Button>
                    <Button
                      size="xs"
                      disabled={!editable}
                      onClick={handleDuplicateSelected}
                      data-testid="part-action-duplicate"
                    >
                      <IconCopy size={11} />
                      Dup.
                    </Button>
                    <Button
                      variant="danger"
                      size="xs"
                      disabled={!editable}
                      onClick={handleDeleteSelected}
                      data-testid="part-action-delete"
                    >
                      <IconTrash size={11} />
                      Șterge
                    </Button>
                  </div>

                  <TextField
                    label="Denumire placă"
                    value={selectedPart.name}
                    disabled={!editable}
                    testId="part-name-input"
                    onCommit={(v) => {
                      handleUpdatePart(selectedPart.id, { name: v || selectedPart.name });
                      return null;
                    }}
                  />

                  {/* Dimensiuni live placă */}
                  <div className="space-y-2">
                    <LiveMmInput
                      label="Lungime (X)"
                      value={selectedPart.widthMm}
                      min={10}
                      max={6000}
                      showSlider
                      disabled={!editable}
                      testId="part-width"
                      onChange={(widthMm) => handleUpdatePart(selectedPart.id, { widthMm })}
                    />
                    <LiveMmInput
                      label="Adâncime (Z)"
                      value={selectedPart.depthMm}
                      min={3}
                      max={6000}
                      showSlider
                      disabled={!editable}
                      testId="part-depth"
                      onChange={(depthMm) => handleUpdatePart(selectedPart.id, { depthMm })}
                    />
                    <LiveMmInput
                      label="Înălțime (Y)"
                      value={selectedPart.heightMm}
                      min={3}
                      max={6000}
                      showSlider
                      disabled={!editable}
                      testId="part-height"
                      onChange={(heightMm) => handleUpdatePart(selectedPart.id, { heightMm })}
                    />
                  </div>

                  {/* Grosime reală + Rotație */}
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <span className="block text-[11px] font-medium text-stone-600">
                        Grosime ({selectedPartSpec.family.toUpperCase()})
                      </span>
                      <div className="flex flex-wrap gap-1">
                        {selectedPartSpec.thicknessOptionsMm.map((t) => (
                          <button
                            key={t}
                            type="button"
                            disabled={!editable}
                            onClick={() => handleUpdatePart(selectedPart.id, { thicknessMm: t })}
                            data-testid={`part-thickness-${t}`}
                            className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold tabular-nums ${
                              selectedPart.thicknessMm === t
                                ? 'border-teal-700 bg-teal-700 text-white'
                                : 'border-stone-200 bg-surface text-stone-700 hover:bg-stone-100'
                            }`}
                          >
                            {t} mm
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="space-y-1">
                      <span className="block text-[11px] font-medium text-stone-600">
                        Rotație placă
                      </span>
                      <Button
                        size="xs"
                        disabled={!editable}
                        className="w-full"
                        onClick={() =>
                          mutateAssembly((cur) => rotateAssemblyPart(cur, selectedPart.id))
                        }
                        data-testid="part-rotate-btn"
                      >
                        <IconRotateCw size={12} />
                        {selectedPart.rotationDeg}° →{' '}
                        {selectedPart.rotationDeg === 0 ? '90°' : '0°'}
                      </Button>
                    </div>
                  </div>

                  {/* Poziție live (X, Y, Z) */}
                  <div className="space-y-1.5 border-t border-teal-700/20 pt-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-semibold tracking-wider text-stone-500 uppercase">
                        Poziție în ansamblu (mm)
                      </span>
                      <label className="flex cursor-pointer items-center gap-1 text-[10px] text-stone-600">
                        <input
                          type="checkbox"
                          checked={snapEnabled}
                          onChange={(e) => setSnapEnabled(e.target.checked)}
                          className="h-3 w-3 accent-teal-700"
                        />
                        Snap magnetic
                      </label>
                    </div>
                    <LiveMmInput
                      label="Poziție X (stânga)"
                      value={selectedPart.x}
                      min={0}
                      max={6000}
                      disabled={!editable}
                      testId="part-pos-x"
                      onChange={(x) => handleUpdatePart(selectedPart.id, { x }, true)}
                    />
                    <LiveMmInput
                      label="Poziție Y (înălțime)"
                      value={selectedPart.y}
                      min={0}
                      max={6000}
                      disabled={!editable}
                      testId="part-pos-y"
                      onChange={(y) => handleUpdatePart(selectedPart.id, { y }, true)}
                    />
                    <LiveMmInput
                      label="Poziție Z (spate → față)"
                      value={selectedPart.z}
                      min={0}
                      max={6000}
                      disabled={!editable}
                      testId="part-pos-z"
                      onChange={(z) => handleUpdatePart(selectedPart.id, { z }, true)}
                    />
                  </div>

                  {/* Opțiuni specifice (spate, mânere, sticlă) */}
                  {selectedPart.kind === 'back' ? (
                    <SelectField
                      label="Montaj panou spate"
                      value={selectedPart.backMount ?? 'applied'}
                      options={[
                        { value: 'applied', label: 'Aplicat pe spate' },
                        { value: 'grooved', label: 'Încastrat în falț / canal' },
                      ]}
                      disabled={!editable}
                      onChange={(v) => {
                        handleUpdatePart(selectedPart.id, { backMount: v });
                        return null;
                      }}
                    />
                  ) : null}

                  {selectedPart.kind === 'door_glass' ? (
                    <SelectField
                      label="Panou sticlă / oglindă"
                      value={selectedPart.glassMaterialId ?? 'mat.furn.glass-clear'}
                      options={GLASS_SPECS.map((g) => ({ value: g.id, label: g.name }))}
                      disabled={!editable}
                      onChange={(v) => {
                        handleUpdatePart(selectedPart.id, { glassMaterialId: v });
                        return null;
                      }}
                    />
                  ) : null}

                  {selectedPart.kind.startsWith('door_') ||
                  selectedPart.kind === 'drawer' ||
                  selectedPart.kind === 'handle' ? (
                    <SelectField
                      label="Tip deschidere / mâner"
                      value={selectedPart.handleStyle ?? 'bar'}
                      options={[
                        { value: 'bar', label: 'Mâner bară / buton' },
                        { value: 'gola', label: 'Profil aluminiu Gola' },
                        { value: 'push', label: 'Push-to-open (fără mâner)' },
                      ]}
                      disabled={!editable}
                      onChange={(v) => {
                        handleUpdatePart(selectedPart.id, { handleStyle: v });
                        return null;
                      }}
                    />
                  ) : null}

                  {/* Material rapid + Direcție fibră */}
                  <div className="space-y-1.5 border-t border-teal-700/20 pt-2">
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[11px] font-medium text-stone-700">
                        Material: <strong>{selectedPartSpec.name}</strong>
                      </span>
                      <Button
                        size="xs"
                        onClick={() => {
                          setMaterialScope('part');
                          setConfigTab('materials');
                        }}
                        data-testid="part-change-material-btn"
                      >
                        Schimbă material
                      </Button>
                    </div>
                    <SelectField<GrainDirection>
                      label="Direcție fibră"
                      value={selectedPart.grain}
                      options={[
                        { value: 'length', label: 'De-a lungul lungimii (L)' },
                        { value: 'width', label: 'De-a lungul lățimii (l)' },
                        { value: 'none', label: 'Fără fibră (rotire liberă la croiere)' },
                      ]}
                      disabled={!editable}
                      testId="part-grain-select"
                      onChange={(grain) => {
                        handleUpdatePart(selectedPart.id, { grain });
                        return null;
                      }}
                    />
                  </div>

                  {/* Cant ABS / PVC / Furnir per muchie */}
                  <div className="space-y-1.5 border-t border-teal-700/20 pt-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-semibold tracking-wider text-stone-500 uppercase">
                        Cant ABS per muchie
                      </span>
                      <div className="flex gap-1">
                        {(
                          [
                            ['front_only', 'Față'],
                            ['all_2', '4×2mm'],
                            ['none', 'Fără'],
                          ] as const
                        ).map(([preset, lbl]) => (
                          <button
                            key={preset}
                            type="button"
                            disabled={!editable}
                            onClick={() =>
                              handleUpdatePart(selectedPart.id, { edges: edgePreset(preset) })
                            }
                            className="rounded bg-stone-100 px-1.5 py-0.5 text-[9px] font-semibold text-stone-700 hover:bg-stone-200"
                          >
                            {lbl}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {(
                        [
                          ['front', 'Față (L1)'],
                          ['back', 'Spate (L2)'],
                          ['left', 'Stânga (l1)'],
                          ['right', 'Dreapta (l2)'],
                        ] as const
                      ).map(([edgeKey, edgeLabel]) => (
                        <SelectField<EdgeBandThickness>
                          key={edgeKey}
                          label={edgeLabel}
                          value={selectedPart.edges[edgeKey]}
                          options={EDGE_BAND_THICKNESSES.map((t) => ({
                            value: t,
                            label: t === 'none' ? 'Fără' : `${t} mm`,
                          }))}
                          disabled={!editable}
                          testId={`part-edge-${edgeKey}`}
                          onChange={(val) => {
                            const nextEdges: CustomPartEdges = {
                              ...selectedPart.edges,
                              [edgeKey]: val,
                            };
                            handleUpdatePart(selectedPart.id, { edges: nextEdges });
                            return null;
                          }}
                        />
                      ))}
                    </div>
                  </div>

                  {/* Detalii Atelier Pro per placă: Aplicare ușă, Balama, Sistem sertar, Fibră continuă, Oblic, Decupaje */}
                  <div className="space-y-2 border-t border-teal-200/70 pt-2">
                    <p className="text-[10px] font-semibold tracking-wide text-teal-900 uppercase">
                      Detalii Atelier
                    </p>
                    {selectedPart.kind.startsWith('door_') &&
                    selectedPart.kind !== 'door_sliding' ? (
                      <div className="grid grid-cols-2 gap-1.5">
                        <SelectField<DoorOverlay>
                          label="Aplicare ușă"
                          value={selectedPart.doorOverlay ?? 'full'}
                          options={DOOR_OVERLAYS.map((ov) => ({
                            value: ov,
                            label:
                              ov === 'full'
                                ? 'Aplicată'
                                : ov === 'half'
                                  ? 'Semi-aplicată'
                                  : 'Îngropată',
                          }))}
                          disabled={!editable}
                          testId="part-door-overlay"
                          onChange={(val) => {
                            handleUpdatePart(selectedPart.id, { doorOverlay: val });
                            return null;
                          }}
                        />
                        <SelectField
                          label="Unghi balama"
                          value={String(selectedPart.hingeAngleDeg ?? 110)}
                          options={[
                            { value: '110', label: '110° (standard)' },
                            { value: '155', label: '155° (sertar int.)' },
                            { value: '165', label: '165° (zero-protrusion)' },
                          ]}
                          disabled={!editable}
                          testId="part-hinge-angle"
                          onChange={(val) => {
                            handleUpdatePart(selectedPart.id, {
                              hingeAngleDeg: Number(val) as 110 | 155 | 165,
                            });
                            return null;
                          }}
                        />
                      </div>
                    ) : null}

                    {selectedPart.kind === 'drawer' ? (
                      <SelectField<DrawerSystem>
                        label="Sistem cutie sertar"
                        value={selectedPart.drawerSystem ?? 'pal_box'}
                        options={DRAWER_SYSTEMS.map((ds) => ({
                          value: ds,
                          label:
                            ds === 'metalbox_16'
                              ? 'Metalbox (Tandembox/Legrabox — 16 mm)'
                              : 'Cutie clasică PAL 18 mm + PFL',
                        }))}
                        disabled={!editable}
                        testId="part-drawer-system"
                        onChange={(val) => {
                          handleUpdatePart(selectedPart.id, { drawerSystem: val });
                          return null;
                        }}
                      />
                    ) : null}

                    <div className="grid grid-cols-2 gap-1.5">
                      <label className="space-y-0.5">
                        <span className="text-[10px] text-stone-600">Grup fibră continuă</span>
                        <input
                          type="text"
                          placeholder="ex. G1"
                          value={selectedPart.grainGroup ?? ''}
                          disabled={!editable}
                          data-testid="part-grain-group"
                          onChange={(e) =>
                            handleUpdatePart(selectedPart.id, {
                              grainGroup: e.target.value.trim() || undefined,
                            })
                          }
                          className="w-full rounded-lg border border-stone-200 bg-surface px-2 py-1 text-xs"
                        />
                      </label>
                      <label className="space-y-0.5">
                        <span className="text-[10px] text-stone-600">Tăiere oblică (ΔH mm)</span>
                        <input
                          type="number"
                          value={selectedPart.topSlopeMm ?? 0}
                          disabled={!editable}
                          data-testid="part-top-slope"
                          onChange={(e) =>
                            handleUpdatePart(selectedPart.id, {
                              topSlopeMm: Math.round(Number(e.target.value) || 0) || undefined,
                            })
                          }
                          className="w-full rounded-lg border border-stone-200 bg-surface px-2 py-1 text-xs tabular-nums"
                        />
                      </label>
                    </div>

                    {/* Decupaje tehnologice rapide */}
                    <div className="space-y-1">
                      <span className="block text-[10px] text-stone-600">
                        Decupaje CNC / Canal LED / Plintă:
                      </span>
                      <div className="flex flex-wrap gap-1">
                        {(
                          [
                            ['led_channel', '+ Canal LED', 800, 17, 8],
                            ['hob', '+ Plită', 560, 490, undefined],
                            ['sink', '+ Chiuvetă', 780, 480, undefined],
                            ['siphon_u', '+ Sifon U', 160, 220, undefined],
                            ['socket', '+ Priză', 80, 80, undefined],
                            ['plinth_notch', '+ Plintă', 25, 100, undefined],
                          ] as ReadonlyArray<
                            [PartCutoutKind, string, number, number, number | undefined]
                          >
                        ).map(([cKind, cLbl, cw, ch, cd]) => (
                          <button
                            key={cKind}
                            type="button"
                            disabled={!editable || !PART_CUTOUT_KINDS.includes(cKind)}
                            onClick={() => {
                              const nextCut: CustomPartCutout = {
                                id: genId(),
                                kind: cKind,
                                xMm: 60,
                                yMm: 60,
                                widthMm: Math.min(cw, Math.max(40, selectedPart.widthMm - 40)),
                                heightMm: Math.min(ch, Math.max(17, selectedPart.heightMm - 40)),
                                ...(cd ? { depthMm: cd } : {}),
                              };
                              handleUpdatePart(selectedPart.id, {
                                cutouts: [...(selectedPart.cutouts ?? []), nextCut],
                              });
                            }}
                            className="rounded border border-stone-200 bg-surface px-1.5 py-0.5 text-[9.5px] font-medium text-stone-700 hover:bg-teal-50"
                          >
                            {cLbl}
                          </button>
                        ))}
                      </div>
                      {(selectedPart.cutouts ?? []).length > 0 ? (
                        <ul className="space-y-0.5">
                          {(selectedPart.cutouts ?? []).map((c) => (
                            <li
                              key={c.id}
                              className="flex items-center justify-between rounded bg-surface px-1.5 py-0.5 text-[10px]"
                            >
                              <span>
                                {c.kind} ({c.widthMm}×{c.heightMm}
                                {c.depthMm ? `×${c.depthMm}` : ''} mm)
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  handleUpdatePart(selectedPart.id, {
                                    cutouts: (selectedPart.cutouts ?? []).filter(
                                      (x) => x.id !== c.id,
                                    ),
                                  })
                                }
                                className="text-red-600"
                                aria-label="Șterge decupaj"
                              >
                                ×
                              </button>
                            </li>
                          ))}
                        </ul>
                      ) : null}
                    </div>
                  </div>
                </div>
              ) : null}

              {/* DENUMIRE & REDIMENSIONARE GLOBALĂ INTELIGENTĂ */}
              <TextField
                label="Denumire piesă mobilier"
                value={meta.name}
                disabled={!editable}
                testId="custom-piece-name"
                onCommit={(v) => {
                  setMeta((prev) => ({ ...prev, name: v || prev.item.name.ro }));
                  return null;
                }}
              />

              <InspectorSection
                title="Dimensiuni globale (Parametric Resize)"
                badge="păstrează grosimea"
                defaultOpen
              >
                <p className="text-[11px] text-stone-500">
                  La redimensionare, plăcile se repoziționează proporțional păstrând exact grosimea
                  reală (ex. 18 mm rămâne 18 mm).
                </p>
                {selectedWallInfo && editable ? (
                  <Button
                    size="xs"
                    variant="secondary"
                    className="w-full"
                    data-testid="custom-fit-selected-wall"
                    onClick={() => {
                      const targetW = Math.max(
                        300,
                        Math.min(6000, Math.round(selectedWallInfo.lengthMm - 20)),
                      );
                      const targetH = Math.max(
                        300,
                        Math.min(6000, Math.round(selectedWallInfo.heightMm - 50)),
                      );
                      mutateAssembly((cur) =>
                        resizeAssemblySmart(cur, { widthMm: targetW, heightMm: targetH }),
                      );
                      setFeedback({
                        tone: 'success',
                        text: `Dimensiuni potrivite pe peretele selectat (${targetW} × ${targetH} mm, cu toleranță montaj).`,
                      });
                    }}
                  >
                    <IconRuler size={12} />
                    Potrivește pe peretele selectat (
                    {Math.max(300, Math.round(selectedWallInfo.lengthMm - 20))} mm)
                  </Button>
                ) : null}
                <LiveMmInput
                  label="Lățime totală"
                  value={assembly.size.widthMm}
                  min={50}
                  max={6000}
                  showSlider
                  disabled={!editable}
                  testId="custom-width"
                  onChange={(widthMm) =>
                    mutateAssembly((cur) => resizeAssemblySmart(cur, { widthMm }))
                  }
                />
                <LiveMmInput
                  label="Adâncime totală"
                  value={assembly.size.depthMm}
                  min={50}
                  max={6000}
                  showSlider
                  disabled={!editable}
                  testId="custom-depth"
                  onChange={(depthMm) =>
                    mutateAssembly((cur) => resizeAssemblySmart(cur, { depthMm }))
                  }
                />
                <LiveMmInput
                  label="Înălțime totală"
                  value={assembly.size.heightMm}
                  min={50}
                  max={6000}
                  showSlider
                  disabled={!editable}
                  testId="custom-height"
                  onChange={(heightMm) =>
                    mutateAssembly((cur) => resizeAssemblySmart(cur, { heightMm }))
                  }
                />

                <div className="grid grid-cols-2 gap-2 pt-1">
                  <SelectField
                    label="Grosime implicită carcasă"
                    value={String(assembly.defaults.defaultThicknessMm)}
                    options={[
                      { value: '16', label: '16 mm' },
                      { value: '18', label: '18 mm (standard)' },
                      { value: '19', label: '19 mm (MDF)' },
                      { value: '25', label: '25 mm' },
                      { value: '26', label: '26 mm (lemn)' },
                      { value: '36', label: '36 mm (dublat)' },
                    ]}
                    disabled={!editable}
                    onChange={(v) => {
                      mutateAssembly((cur) => ({
                        ...cur,
                        defaults: { ...cur.defaults, defaultThicknessMm: Number(v) },
                      }));
                      return null;
                    }}
                  />
                  <SelectField
                    label="Rost fronturi (uși/sertare)"
                    value={String(assembly.defaults.frontGapMm)}
                    options={[
                      { value: '0', label: '0 mm (lipit)' },
                      { value: '2', label: '2 mm' },
                      { value: '3', label: '3 mm (standard)' },
                      { value: '4', label: '4 mm' },
                    ]}
                    disabled={!editable}
                    onChange={(v) => {
                      mutateAssembly((cur) => ({
                        ...cur,
                        defaults: { ...cur.defaults, frontGapMm: Number(v) },
                      }));
                      return null;
                    }}
                  />
                </div>
              </InspectorSection>

              {/* ÎMPĂRȚIRE RAPIDĂ DE CELULĂ (QUICK SPLIT) */}
              <InspectorSection
                title="Împărțire rapidă celule (Split)"
                badge={`${interiorCells.length} zone`}
                defaultOpen={interiorCells.length > 0 && !selectedPart}
                testId="puzzle-cells"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-stone-600">Număr elemente (N):</span>
                  <div className="flex gap-1">
                    {[2, 3, 4, 5].map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => setSplitCount(n)}
                        data-testid={`split-count-${n}`}
                        className={`h-6 w-6 rounded text-xs font-semibold tabular-nums ${
                          splitCount === n
                            ? 'bg-teal-700 text-white'
                            : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
                        }`}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                </div>
                {interiorCells.length === 0 ? (
                  <p className="text-[11px] text-stone-500">
                    Adaugă laterale și capac/fund pentru a detecta celule interioare.
                  </p>
                ) : (
                  <ul className="max-h-44 space-y-1.5 overflow-y-auto">
                    {interiorCells.slice(0, 8).map((cell, idx) => (
                      <li
                        key={cell.id}
                        className="rounded-lg border border-stone-200 bg-surface-subtle p-2"
                      >
                        <p className="mb-1 text-[11px] font-semibold text-stone-800">
                          {cell.label}
                        </p>
                        <div className="grid grid-cols-2 gap-1">
                          <Button
                            size="xs"
                            disabled={!editable}
                            onClick={() => handleSplitCell(idx, 'vertical_zones')}
                            data-testid={`split-cell-${idx}-vertical`}
                          >
                            Împarte în {splitCount} zone
                          </Button>
                          <Button
                            size="xs"
                            disabled={!editable}
                            onClick={() => handleSplitCell(idx, 'horizontal_shelves')}
                            data-testid={`split-cell-${idx}-shelves`}
                          >
                            +{splitCount} polițe
                          </Button>
                          <Button
                            size="xs"
                            disabled={!editable}
                            onClick={() => handleSplitCell(idx, 'drawers')}
                            data-testid={`split-cell-${idx}-drawers`}
                          >
                            +{splitCount} sertare
                          </Button>
                          <Button
                            size="xs"
                            disabled={!editable}
                            onClick={() => handleSplitCell(idx, 'doors')}
                            data-testid={`split-cell-${idx}-doors`}
                          >
                            +{splitCount === 1 ? '1 ușă' : `${splitCount} uși`}
                          </Button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </InspectorSection>
            </div>
          ) : null}

          {configTab === 'materials' ? (
            <div className="space-y-3" data-testid="custom-panel-materials">
              {/* Mod aplicare: global pe categorii vs override placă individuală */}
              <div
                role="group"
                aria-label="Mod aplicare materiale"
                className="grid grid-cols-2 gap-1 rounded-lg bg-stone-100 p-0.5"
              >
                <button
                  type="button"
                  onClick={() => setMaterialScope('global')}
                  aria-pressed={materialScope === 'global'}
                  data-testid="material-scope-global"
                  className={`rounded-md px-2 py-1 text-[11px] font-medium ${
                    materialScope === 'global'
                      ? 'bg-surface text-stone-950 shadow-2xs'
                      : 'text-stone-600'
                  }`}
                >
                  Implicit pe categorii
                </button>
                <button
                  type="button"
                  disabled={!selectedPart}
                  onClick={() => setMaterialScope('part')}
                  aria-pressed={materialScope === 'part'}
                  data-testid="material-scope-part"
                  className={`rounded-md px-2 py-1 text-[11px] font-medium disabled:opacity-40 ${
                    materialScope === 'part'
                      ? 'bg-teal-700 text-white shadow-2xs'
                      : 'text-stone-600'
                  }`}
                >
                  {selectedPart ? `Placă: ${selectedPart.name.slice(0, 14)}` : 'Selectează o placă'}
                </button>
              </div>

              {materialScope === 'global' || !selectedPart ? (
                <div className="space-y-2">
                  <p className="text-[11px] font-semibold tracking-wider text-stone-500 uppercase">
                    Alege categoria implicită
                  </p>
                  <div className="grid grid-cols-2 gap-1.5">
                    {SLOT_META.map((s) => {
                      const assignedId = getDefaultMaterialForSlot(assembly.defaults, s.key);
                      const spec = getFurnitureMaterialSpec(assignedId);
                      const active = activeMaterialSlot === s.key;
                      return (
                        <button
                          key={s.key}
                          type="button"
                          onClick={() => setActiveMaterialSlot(s.key)}
                          data-testid={`custom-slot-${s.testSlot}`}
                          className={`flex items-center gap-2 rounded-xl border p-2 text-left transition-colors ${
                            active
                              ? 'border-teal-700 bg-teal-50 text-teal-950'
                              : 'border-stone-200 bg-surface-subtle text-stone-800 hover:bg-surface'
                          }`}
                        >
                          <span
                            className="h-5 w-5 shrink-0 rounded border border-stone-300"
                            style={{ backgroundColor: spec.appearance.baseColorHex }}
                            aria-hidden="true"
                          />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[11px] font-semibold">
                              {s.label}
                            </span>
                            <span className="block truncate text-[10px] text-stone-500">
                              {spec.name}
                            </span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="flex items-center justify-between rounded-xl border border-teal-700/30 bg-teal-50/50 p-2 text-xs">
                  <div className="min-w-0">
                    <p className="font-semibold text-teal-950">{selectedPart.name}</p>
                    <p className="text-[10px] text-teal-800">
                      Rol: {ROLE_LABELS[selectedPart.role]} ·{' '}
                      {selectedPart.materialId ? 'Material personalizat' : 'Moștenește implicit'}
                    </p>
                  </div>
                  {selectedPart.materialId ? (
                    <button
                      type="button"
                      onClick={() => handleUpdatePart(selectedPart.id, { materialId: undefined })}
                      className="text-[10px] font-semibold text-teal-800 underline"
                    >
                      Resetează
                    </button>
                  ) : null}
                </div>
              )}

              <MaterialPicker
                selectedMaterialId={
                  materialScope === 'part' && selectedPart
                    ? selectedPartMaterialId
                    : getDefaultMaterialForSlot(assembly.defaults, activeMaterialSlot)
                }
                selectedThicknessMm={
                  materialScope === 'part' && selectedPart
                    ? selectedPart.thicknessMm
                    : activeMaterialSlot === 'body'
                      ? assembly.defaults.defaultThicknessMm
                      : undefined
                }
                currency={currency}
                disabled={!editable}
                onSelectMaterial={(spec) => {
                  if (materialScope === 'part' && selectedPart) {
                    const nextT = spec.thicknessOptionsMm.includes(selectedPart.thicknessMm)
                      ? selectedPart.thicknessMm
                      : spec.defaultThicknessMm;
                    handleUpdatePart(selectedPart.id, {
                      materialId: spec.id,
                      thicknessMm: nextT,
                      grain: spec.hasGrain
                        ? selectedPart.grain === 'none'
                          ? 'length'
                          : selectedPart.grain
                        : 'none',
                    });
                  } else {
                    mutateAssembly((cur) => ({
                      ...cur,
                      defaults: setDefaultMaterialForSlot(
                        cur.defaults,
                        activeMaterialSlot,
                        spec.id,
                      ),
                    }));
                  }
                }}
                onSelectThickness={(thicknessMm) => {
                  if (materialScope === 'part' && selectedPart) {
                    handleUpdatePart(selectedPart.id, { thicknessMm });
                  } else if (activeMaterialSlot === 'body') {
                    mutateAssembly((cur) => ({
                      ...cur,
                      defaults: { ...cur.defaults, defaultThicknessMm: thicknessMm },
                    }));
                  }
                }}
              />
            </div>
          ) : null}

          {configTab === 'cutlist' ? (
            <div className="space-y-3" data-testid="custom-panel-cutlist">
              {/* KPI rezumat debitare & 2D Nesting */}
              <div className="grid grid-cols-2 gap-1.5">
                <div className="rounded-xl border border-stone-200 bg-surface-subtle p-2.5">
                  <p className="text-[10px] font-medium text-stone-500 uppercase">
                    Plăci & Croiere 2D
                  </p>
                  <p
                    className="mt-0.5 text-sm font-semibold tabular-nums text-stone-900"
                    data-testid="cutlist-area"
                  >
                    {cutList.boardAreaNetM2} m² net
                  </p>
                  <p className="text-[10px] tabular-nums text-stone-500">
                    <strong>{cutList.sheetsNeeded}</strong>{' '}
                    {cutList.sheetsNeeded === 1 ? 'coală' : 'coli'} ·{' '}
                    {cutList.nesting.overallUtilizationPct}% utilizat (
                    {cutList.nesting.overallWastePct}% pierdere)
                  </p>
                </div>
                <div className="rounded-xl border border-stone-200 bg-surface-subtle p-2.5">
                  <p className="text-[10px] font-medium text-stone-500 uppercase">Cant ABS</p>
                  <p
                    className="mt-0.5 text-sm font-semibold tabular-nums text-stone-900"
                    data-testid="cutlist-edge"
                  >
                    {cutList.edgeBandMl} ml
                  </p>
                  <p className="text-[10px] tabular-nums text-stone-500">
                    0.4 mm: {cutList.edgeBand04Ml} ml · 2 mm: {cutList.edgeBand2Ml} ml
                  </p>
                </div>
              </div>

              {/* Diagramă 2D de croiere pe coli */}
              <InspectorSection
                title="Diagramă 2D de croiere (Nesting)"
                badge={`${cutList.sheetsNeeded} coli`}
                defaultOpen
              >
                <NestingDiagram
                  nesting={cutList.nesting}
                  onSelectPiece={(label) => {
                    const clean = label
                      .replace(/\s+#\d+$/, '')
                      .replace(/\s+—.*$/, '')
                      .trim();
                    const found = assembly.parts.find(
                      (p) =>
                        p.name === clean || clean.startsWith(p.name) || p.name.startsWith(clean),
                    );
                    if (found) setSelectedPartId(found.id);
                  }}
                />
              </InspectorSection>

              {/* Defalcare materiale reale */}
              {cutList.byMaterial.length > 0 ? (
                <InspectorSection title="Sumar pe materiale reale" defaultOpen>
                  <ul className="space-y-1 text-[11px]" data-testid="cutlist-by-material">
                    {cutList.byMaterial.map((g) => (
                      <li
                        key={`${g.materialId}-${g.thicknessMm}`}
                        className="flex items-center justify-between gap-2 rounded-lg border border-stone-200/80 bg-surface-subtle px-2 py-1.5"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-stone-800">
                            {g.materialName} ({g.thicknessMm} mm)
                          </p>
                          <p className="text-[10px] text-stone-500">
                            {g.familyLabel} · {g.panelCount} piese · {g.netAreaM2} m² ·{' '}
                            {formatMoney(g.unitPriceM2Minor, currency)}/m²
                          </p>
                        </div>
                        <span className="shrink-0 font-semibold tabular-nums text-stone-900">
                          {formatMoney(g.costMinor, currency)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </InspectorSection>
              ) : null}

              {/* Tabel panouri de debitat */}
              <InspectorSection
                title="Fișă de debitare (Cut List)"
                badge={`${cutList.panels.reduce((s, p) => s + p.qty, 0)} buc`}
                defaultOpen
              >
                <div className="overflow-x-auto rounded-lg border border-stone-200">
                  <table className="w-full text-left text-[10px]" data-testid="cutlist-table">
                    <thead className="bg-stone-100 text-[9px] text-stone-600 uppercase">
                      <tr>
                        <th className="px-2 py-1.5 font-semibold">Piesă / Material</th>
                        <th className="px-1.5 py-1.5 text-right font-semibold">L×l×g</th>
                        <th className="px-1.5 py-1.5 text-right font-semibold">Buc</th>
                      </tr>
                    </thead>
                    <tbody>
                      {cutList.panels.map((p) => (
                        <tr key={p.id} className="border-t border-stone-200/70">
                          <td className="px-2 py-1.5">
                            <span className="block font-medium text-stone-800">{p.part}</span>
                            <span className="block text-[9px] text-stone-500">
                              {p.material} · {p.edgeSummary}
                            </span>
                          </td>
                          <td className="px-1.5 py-1.5 text-right tabular-nums whitespace-nowrap text-stone-700">
                            {p.lengthMm}×{p.widthMm}×{p.thicknessMm}
                          </td>
                          <td className="px-1.5 py-1.5 text-right font-semibold tabular-nums text-stone-900">
                            {p.qty}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </InspectorSection>

              {/* Feronerie & accesorii */}
              <InspectorSection
                title="Feronerie & accesorii"
                badge={`${cutList.hardware.length} tipuri`}
                defaultOpen={false}
              >
                <ul className="space-y-1 text-xs">
                  {cutList.hardware.map((h) => (
                    <li
                      key={h.id}
                      className="flex items-center justify-between gap-2 rounded-lg bg-surface-subtle px-2 py-1.5"
                    >
                      <span className="min-w-0 flex-1 truncate text-[11px] text-stone-700">
                        {h.name}{' '}
                        <span className="tabular-nums text-stone-500">
                          ({h.qty} {h.unit})
                        </span>
                      </span>
                      <span className="shrink-0 font-medium tabular-nums text-stone-900">
                        {formatMoney(h.totalMinor, currency)}
                      </span>
                    </li>
                  ))}
                </ul>
              </InspectorSection>

              {/* Defalcare cost total */}
              <div className="space-y-1 rounded-xl border border-stone-200 bg-surface-subtle p-2.5 text-xs">
                <div className="flex justify-between text-stone-600">
                  <span>Plăci (PAL / MDF / Lemn / Placaj / Blat)</span>
                  <span className="tabular-nums">
                    {formatMoney(cutList.cost.boardsMinor, currency)}
                  </span>
                </div>
                {cutList.cost.backMinor > 0 ? (
                  <div className="flex justify-between text-stone-600">
                    <span>Spate PFL / HDF ({cutList.backAreaM2} m²)</span>
                    <span className="tabular-nums">
                      {formatMoney(cutList.cost.backMinor, currency)}
                    </span>
                  </div>
                ) : null}
                {cutList.cost.glassMinor > 0 ? (
                  <div className="flex justify-between text-stone-600">
                    <span>Sticlă / Oglindă ({cutList.glassAreaM2} m²)</span>
                    <span className="tabular-nums">
                      {formatMoney(cutList.cost.glassMinor, currency)}
                    </span>
                  </div>
                ) : null}
                <div className="flex justify-between text-stone-600">
                  <span>Cant ABS (0.4 mm & 2 mm)</span>
                  <span className="tabular-nums">
                    {formatMoney(cutList.cost.edgeBandMinor, currency)}
                  </span>
                </div>
                <div className="flex justify-between text-stone-600">
                  <span>Debitare & găurire CNC</span>
                  <span className="tabular-nums">
                    {formatMoney(cutList.cost.cuttingMinor, currency)}
                  </span>
                </div>
                <div className="flex justify-between text-stone-600">
                  <span>Feronerie & accesorii</span>
                  <span className="tabular-nums">
                    {formatMoney(cutList.cost.hardwareMinor, currency)}
                  </span>
                </div>
                <div className="flex justify-between border-t border-stone-200 pt-1.5 font-semibold text-stone-950">
                  <span>Total estimativ (demo)</span>
                  <span className="tabular-nums" data-testid="cutlist-total">
                    {formatMoney(cutList.cost.totalMinor, currency)}
                  </span>
                </div>
              </div>

              {/* Export CSV, Excel (.xlsx), Etichete A4 & Atelier Multi-Corp */}
              <div className="grid grid-cols-2 gap-1.5">
                <Button size="sm" onClick={exportCsv} data-testid="cutlist-export-csv">
                  <IconDownload size={13} />
                  Export CSV
                </Button>
                <Button
                  size="sm"
                  disabled={exportingXlsx}
                  onClick={() => void exportXlsx()}
                  data-testid="cutlist-export-xlsx"
                >
                  <IconDownload size={13} />
                  {exportingXlsx ? 'Export…' : 'Export Excel (.xlsx)'}
                </Button>
              </div>
              <div className="grid grid-cols-1 gap-1.5">
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={cutList.panels.length === 0}
                  onClick={printLabels}
                  data-testid="cutlist-print-labels"
                >
                  Printează Etichete Piese (A4)
                </Button>
                <Button
                  size="sm"
                  variant="primary"
                  onClick={() => setAtelierOpen(true)}
                  data-testid="open-project-atelier"
                >
                  Atelier Proiect — Optimizare Multi-Corp ({projectCustomObjects.length})
                </Button>
              </div>
            </div>
          ) : null}

          {configTab === 'atelier' ? (
            <AtelierProPanel
              pieceName={meta.name}
              assembly={assembly}
              cutList={cutList}
              dfm={dfm}
              drillingMap={drillingMap}
              currency={currency}
              genId={genId}
              onUpdateWorkshop={(patch) =>
                mutateAssembly((cur) => ({
                  ...cur,
                  workshop: { ...cur.workshop, ...patch },
                }))
              }
              onUpdateOffcuts={(offcuts) =>
                mutateAssembly((cur) => ({
                  ...cur,
                  offcuts,
                }))
              }
              onUpdateSiteMeasure={(siteMeasure) =>
                mutateAssembly((cur) => ({
                  ...cur,
                  siteMeasure,
                }))
              }
              onApplySiteSize={(widthMm, heightMm) => {
                mutateAssembly((cur) => resizeAssemblySmart(cur, { widthMm, heightMm }));
                setFeedback({
                  tone: 'success',
                  text: `Cota utilă din releveu (${widthMm} × ${heightMm} mm) a fost aplicată pe corp.`,
                });
              }}
              onLoadSpecialTemplate={(templateId) => {
                const nextAsm = templateToAssembly(templateId);
                setMeta((prev) => ({
                  ...prev,
                  name:
                    templateId === 'custom-appliance-tower'
                      ? 'Coloană cuptor încorporabil'
                      : 'Dulap sub scară (oblic)',
                }));
                mutateAssembly(() => nextAsm);
                setSelectedPartId(null);
                setFeedback({
                  tone: 'success',
                  text: `Șablonul special a fost încărcat (${nextAsm.parts.length} piese).`,
                });
              }}
              defaultWallLengthMm={selectedWallInfo?.lengthMm ?? 3000}
              onLoadWallKitchen={(wallLenMm) => {
                const nextAsm = buildWallToWallKitchen(wallLenMm, 2300, assembly.defaults);
                setMeta((prev) => ({
                  ...prev,
                  name: `Linie Bucătărie (${wallLenMm} mm)`,
                }));
                mutateAssembly(() => nextAsm);
                setSelectedPartId(null);
                setFeedback({
                  tone: 'success',
                  text: `Linia completă de bucătărie (${wallLenMm} mm, ${nextAsm.parts.length} piese, blat continuu + LED) a fost generată.`,
                });
              }}
              onLoadSavedModule={(savedName, savedAsm) => {
                setMeta((prev) => ({ ...prev, name: savedName }));
                mutateAssembly(() => JSON.parse(JSON.stringify(savedAsm)) as CustomAssembly);
                setSelectedPartId(null);
                setFeedback({
                  tone: 'success',
                  text: `Modulul salvat „${savedName}” a fost încărcat.`,
                });
              }}
            />
          ) : null}
        </div>

        {/* Footer Sticky: Cost live + Plasează / Actualizează în plan */}
        <div className="space-y-2 border-t border-stone-200 bg-surface-subtle p-3">
          <div className="flex items-baseline justify-between">
            <span className="text-[11px] font-medium text-stone-500">
              Cost estimat ({assembly.parts.length} piese ·{' '}
              {
                FURNITURE_FAMILY_LABELS[
                  getFurnitureMaterialSpec(assembly.defaults.bodyMaterialId).family
                ]
              }
              )
            </span>
            <span
              className="text-base font-bold tabular-nums text-stone-950"
              data-testid="custom-live-price"
            >
              {formatMoney(cutList.cost.totalMinor, currency)}
            </span>
          </div>
          <div className="flex gap-1.5">
            <Button
              variant="primary"
              size="sm"
              className="flex-1"
              disabled={!editable || assembly.parts.length === 0}
              onClick={() => commitToProject(false, true)}
              data-testid="custom-place-in-plan"
            >
              <IconPlan2D size={14} />
              {meta.editingObjectId ? 'Actualizează în plan' : 'Plasează în plan'}
            </Button>
            {meta.editingObjectId ? (
              <Button
                variant="secondary"
                size="sm"
                disabled={!editable || assembly.parts.length === 0}
                onClick={() => commitToProject(true, false)}
                title="Salvează ca piesă nouă separată în proiect"
                data-testid="custom-save-as-new"
              >
                <IconPlus size={14} />
                Nouă
              </Button>
            ) : null}
          </div>
        </div>
      </aside>
      {atelierOpen ? (
        <ProjectCutAtelierModal doc={doc} onClose={() => setAtelierOpen(false)} />
      ) : null}
    </section>
  );
}
