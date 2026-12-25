'use client';

import { useCallback, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  addObject,
  cutWallOpeningForObject,
  duplicateObject,
  removeObject,
  suggestPlacement,
  updateObject,
  type CatalogItem,
  type ProjectDocument,
  type Result,
} from '@/domain';
import { BUILTIN_ITEMS } from '@/catalog';
import { newId } from '@/lib/ids';
import { describeCommitFailure } from '@/lib/messages';
import { selectGeometry } from '@/state/selectors';
import type { CommitResult, ProjectSession, SessionState } from '@/state/session';
import { Alert } from '@/ui/feedback';
import { CatalogBrowser } from './CatalogBrowser';
import { ObjectPanel } from './ObjectPanel';
import {
  buildPresetFromObjects,
  deletePresetFromStorage,
  loadSavedPresets,
  savePresetToStorage,
  type SavedObjectPreset,
} from './presetsLibrary';

const failure = (r: Extract<CommitResult, { ok: false }>): string =>
  r.reason === 'invalid' ? describeCommitFailure(r) : r.message;

/**
 * Panoul obiectelor: `CatalogBrowser` (în Left Drawer prin portal dacă `browserHost` e prezent, altfel inline)
 * și `ObjectPanel` (în Inspectorul contextual din dreapta). Toate modificările trec prin `session.apply`.
 */
export function CatalogPanel({
  session,
  state,
  catalogOpen,
  onCloseCatalog,
  selectedObjectId,
  onSelectObject,
  genId = newId,
  items,
  scope = 'all',
  activeLevelId,
  browserHost = null,
  onOpenMaterials,
  onOpenCustomConfigurator,
}: {
  session: ProjectSession;
  state: SessionState;
  catalogOpen: boolean;
  onCloseCatalog: () => void;
  selectedObjectId: string | null;
  onSelectObject: (id: string | null) => void;
  genId?: () => string;
  items?: readonly CatalogItem[];
  scope?: 'all' | 'exterior';
  activeLevelId?: string;
  /** Containerul DOM al Left Drawer-ului pentru randarea CatalogBrowser în zona stângă. */
  browserHost?: Element | null;
  onOpenMaterials?: () => void;
  onOpenCustomConfigurator?: (objectId: string) => void;
}) {
  const { doc } = state;
  const editable = !state.readOnly && !state.conflict && state.status !== 'closed';
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [savedPresets, setSavedPresets] = useState<SavedObjectPreset[]>(() => loadSavedPresets());
  const object = selectedObjectId ? doc.objects[selectedObjectId] : undefined;

  const edit = useCallback(
    (label: string, operation: (d: ProjectDocument) => Result<ProjectDocument>): string | null => {
      const r = session.apply(label, operation);
      setError(null);
      setInfo(null);
      return r.ok ? null : failure(r);
    },
    [session],
  );
  const run = useCallback(
    (label: string, operation: (d: ProjectDocument) => Result<ProjectDocument>): string | null => {
      const err = edit(label, operation);
      setError(err);
      return err;
    },
    [edit],
  );

  const add = (item: CatalogItem) => {
    let created: string | null = null;
    const err = run(`Adaugă „${item.name.ro}”`, (d) => {
      const place = suggestPlacement(
        d,
        d.catalogSnapshot.items[item.id] ?? item,
        undefined,
        selectGeometry(d),
        activeLevelId,
      );
      const r = addObject(d, item, { ...place, levelId: activeLevelId }, genId);
      if (!r.ok) return r;
      created = r.value.objectId;
      return { ok: true, value: r.value.doc };
    });
    if (!err && created) onSelectObject(created);
  };

  const duplicate = () => {
    if (!object) return;
    let created: string | null = null;
    const err = run('Duplică obiectul', (d) => {
      const r = duplicateObject(d, object.id, genId);
      if (!r.ok) return r;
      created = r.value.objectId;
      return { ok: true, value: r.value.doc };
    });
    if (!err && created) onSelectObject(created);
  };

  const remove = () => {
    if (!object) return;
    const err = run('Șterge obiectul', (d) => removeObject(d, object.id));
    if (!err) onSelectObject(null);
  };

  const cutWallOpening = () => {
    if (!object) return;
    const err = run('Decupează gol în perete', (d) => {
      const r = cutWallOpeningForObject(d, object.id, genId);
      return r.ok ? { ok: true, value: r.value.doc } : r;
    });
    if (!err) {
      setInfo('Golul a fost decupat și aliniat în perete (vizibil și în 3D).');
    }
  };

  const handleSavePreset = () => {
    if (!object) return;
    const catName =
      doc.catalogSnapshot.items[object.catalogItemId]?.name.ro ?? object.catalogItemId;
    const label = object.name ?? catName;
    const preset = buildPresetFromObjects(label, [object], genId());
    setSavedPresets(savePresetToStorage(preset));
    setInfo(`Presetul „${preset.name}” a fost salvat în catalog.`);
  };

  const handleInsertPreset = (preset: SavedObjectPreset) => {
    if (preset.items.length === 0) return;
    const catalogPool = items ?? BUILTIN_ITEMS;
    const findItem = (id: string, d: ProjectDocument) =>
      d.catalogSnapshot.items[id] ?? catalogPool.find((c) => c.id === id);
    let lastCreated: string | null = null;
    const err = run(`Inserează preset „${preset.name}”`, (d) => {
      const firstDef = findItem(preset.items[0]!.catalogItemId, d);
      if (!firstDef) return { ok: false, error: 'Itemul din preset nu mai există în catalog.' };
      const anchor = suggestPlacement(d, firstDef, undefined, selectGeometry(d), activeLevelId);
      let cur = d;
      for (const it of preset.items) {
        const def = findItem(it.catalogItemId, cur);
        if (!def) continue;
        const r = addObject(
          cur,
          def,
          {
            position: { x: anchor.position.x + it.dx, y: anchor.position.y + it.dy },
            rotationDeg: it.rotationDeg,
            size: it.size,
            params: it.params,
            colorHex: it.colorHex,
            levelId: activeLevelId,
          },
          genId,
        );
        if (!r.ok) return r;
        cur = r.value.doc;
        lastCreated = r.value.objectId;
        if (it.elevationMm !== cur.objects[lastCreated]?.elevationMm || it.name) {
          const upd = updateObject(cur, lastCreated, {
            elevationMm: it.elevationMm,
            ...(it.name ? { name: it.name } : {}),
          });
          if (upd.ok) cur = upd.value;
        }
      }
      return { ok: true, value: cur };
    });
    if (!err && lastCreated) onSelectObject(lastCreated);
  };

  const handleDeletePreset = (presetId: string) => {
    setSavedPresets(deletePresetFromStorage(presetId));
  };

  if (!catalogOpen && !object && !error && !info) return null;

  const browser = catalogOpen ? (
    <CatalogBrowser
      items={items}
      unit={doc.settings.displayUnit}
      editable={editable}
      scope={scope}
      savedPresets={savedPresets}
      onInsertPreset={handleInsertPreset}
      onDeletePreset={handleDeletePreset}
      onAdd={add}
      onClose={onCloseCatalog}
    />
  ) : null;

  return (
    <>
      {browser && browserHost ? createPortal(browser, browserHost) : null}
      {error || info || object || (browser && !browserHost) ? (
        <div className="space-y-3" data-testid="objects-side">
          {error ? (
            <Alert tone="error" title="Nu s-a putut aplica" testId="catalog-error">
              {error}
            </Alert>
          ) : null}
          {info ? (
            <Alert tone="info" title="Aplicat" testId="catalog-info">
              {info}
            </Alert>
          ) : null}
          {browser && !browserHost ? browser : null}
          {object ? (
            <ObjectPanel
              doc={doc}
              object={object}
              editable={editable}
              run={edit}
              onDuplicate={duplicate}
              onDelete={remove}
              onCutWallOpening={cutWallOpening}
              onSavePreset={handleSavePreset}
              onOpenMaterials={onOpenMaterials}
              onOpenCustomConfigurator={onOpenCustomConfigurator}
            />
          ) : null}
        </div>
      ) : null}
    </>
  );
}
