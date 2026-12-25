import { describe, expect, it } from 'vitest';
import {
  ProjectDocumentSchema,
  addLevel,
  addObject,
  addRectRoom,
  analyzeGeometry,
  analyzeMepNetworks,
  buildScene,
  checkIntegrity,
  classifyObjectLayer,
  computeBudget,
  createEmptyProject,
  cutWallOpeningForObject,
  groupBudgetByStages,
  removeLevel,
  sortedLevels,
  syncMepRoutesToBudget,
  updateLevel,
} from '@/domain';
import { BUILTIN_ITEMS } from '@/catalog';
import { buildArchitecturalSheetSvg } from '@/features/plan-editor/exportSheet';
import { PROJECT_TEMPLATES } from '@/features/projects/templates';
import { computeSunEnvironment, isLightFixtureRecipe } from '@/features/viewer-3d/sunMath';
import { buildPresetFromObjects } from '@/features/catalog/presetsLibrary';

const itemById = (id: string) => {
  const found = BUILTIN_ITEMS.find((i) => i.id === id);
  if (!found) throw new Error(`Lipsește itemul de catalog ${id}`);
  return found;
};

const mkGen = (prefix = 'id') => {
  let n = 0;
  return () => `${prefix}${++n}`;
};

describe('Roadmap Epics 1–6 (multi-etaj, MEP, soare 3D, șabloane, planșe, decupare gol)', () => {
  it('Epic 1: multi-etaj (Subsol + Parter + Etaj 1) cu suprapunere 2D izolată și elevații 3D corecte', () => {
    const gen = mkGen('ml');
    let doc = createEmptyProject('proj-ml', 'Casă P+1', '2026-01-01T00:00:00Z');
    const parterId = Object.keys(doc.levels)[0]!;

    const r1 = addRectRoom(
      doc,
      { widthMm: 5000, depthMm: 4000, anchor: { x: 0, y: 0 }, name: 'Living', levelId: parterId },
      gen,
    );
    expect(r1.ok).toBe(true);
    if (!r1.ok) return;
    doc = r1.value.doc;

    const lvUp = addLevel(doc, { name: 'Etaj 1', ceilingHeightMm: 2700 }, gen);
    expect(lvUp.ok).toBe(true);
    if (!lvUp.ok) return;
    doc = lvUp.value.doc;
    const etajId = lvUp.value.levelId;
    expect(doc.levels[etajId]!.elevationMm).toBe(2800); // 2600 (Parter) + 200 placă

    const lvSub = addLevel(doc, { name: 'Subsol', elevationMm: -2700, ceilingHeightMm: 2500 }, gen);
    expect(lvSub.ok).toBe(true);
    if (!lvSub.ok) return;
    doc = lvSub.value.doc;
    const subsolId = lvSub.value.levelId;

    // Aceleași coordonate (x,y) pe Etaj 1 nu trebuie să producă coliziuni cu Parter
    const r2 = addRectRoom(
      doc,
      { widthMm: 5000, depthMm: 4000, anchor: { x: 0, y: 0 }, name: 'Dormitor', levelId: etajId },
      gen,
    );
    expect(r2.ok).toBe(true);
    if (!r2.ok) return;
    doc = r2.value.doc;

    const objUp = addObject(
      doc,
      itemById('bedroom.bed-double'),
      { position: { x: 2500, y: 2000 }, levelId: etajId },
      gen,
    );
    expect(objUp.ok).toBe(true);
    if (!objUp.ok) return;
    doc = objUp.value.doc;

    expect(sortedLevels(doc).map((l) => l.name)).toEqual(['Subsol', 'Parter', 'Etaj 1']);
    expect(checkIntegrity(doc).valid).toBe(true);

    const scene = buildScene(doc);
    const etajFloor = scene.floors.find((f) => f.levelId === etajId);
    expect(etajFloor?.elevationMm).toBe(2800);
    const etajWall = scene.prisms.find((w) => w.levelId === etajId);
    expect(etajWall?.y0).toBe(2800);
    const etajObj = scene.boxes.find((o) => o.levelId === etajId);
    expect(etajObj?.center[1]).toBeGreaterThan(2.8); // metri: 2.8m elevație etaj + jumătate înălțime pat

    const renamed = updateLevel(doc, etajId, { name: 'Mansardă' });
    expect(renamed.ok).toBe(true);
    if (renamed.ok) expect(renamed.value.levels[etajId]!.name).toBe('Mansardă');

    const delSub = removeLevel(doc, subsolId);
    expect(delSub.ok).toBe(true);
    if (!delSub.ok) return;
    const delEtaj = removeLevel(delSub.value, etajId);
    expect(delEtaj.ok).toBe(true);
    if (!delEtaj.ok) return;
    // Nu permite ștergerea ultimului nivel
    expect(removeLevel(delEtaj.value, parterId).ok).toBe(false);
  });

  it('Epic 2: clasificare straturi MEP, rutare automată, verificare IP zonă umedă și sync în buget', () => {
    const gen = mkGen('mep');
    let doc = createEmptyProject('proj-mep', 'Instalații', '2026-01-01T00:00:00Z');
    const r = addRectRoom(
      doc,
      { widthMm: 5000, depthMm: 4000, anchor: { x: 0, y: 0 }, name: 'Baie' },
      gen,
    );
    if (!r.ok) throw new Error(r.error);
    doc = r.value.doc;

    const place = (id: string, x: number, y: number) => {
      const res = addObject(doc, itemById(id), { position: { x, y } }, gen);
      if (!res.ok) throw new Error(res.error);
      doc = res.value.doc;
    };

    place('elec.panel', 300, 300);
    place('elec.outlet', 1200, 1200);
    place('bath.shower', 1300, 1300); // < 600mm de priză -> avertisment IP!
    place('heat.boiler', 4500, 300);
    place('heat.radiator', 2500, 3800);
    place('plumb.boiler-tank', 4500, 2000);

    expect(classifyObjectLayer(itemById('elec.panel'))).toBe('electrical');
    expect(classifyObjectLayer(itemById('heat.boiler'))).toBe('thermal');
    expect(classifyObjectLayer(itemById('hvac.ac-indoor'))).toBe('hvac');
    expect(classifyObjectLayer(itemById('plumb.boiler-tank'))).toBe('plumbing');
    expect(classifyObjectLayer(itemById('door.modern'))).toBe('architecture');
    expect(classifyObjectLayer(itemById('living.sofa-3'))).toBe('furniture');

    const analysis = analyzeMepNetworks(doc);
    expect(analysis.routes.length).toBeGreaterThanOrEqual(3);
    expect(analysis.totalsM.electrical).toBeGreaterThan(0);
    expect(analysis.totalsM.thermal).toBeGreaterThan(0);
    expect(analysis.totalsM.plumbing).toBeGreaterThan(0);
    expect(analysis.diagnostics.some((d) => d.code === 'ip-wet-zone')).toBe(true);

    const synced = syncMepRoutesToBudget(doc);
    expect(synced.syncedCount).toBeGreaterThanOrEqual(3);
    expect(checkIntegrity(synced.doc).valid).toBe(true);
    const lines = Object.values(synced.doc.budget.manualLines);
    expect(lines.every((l) => l.unit === 'ml')).toBe(true);
  });

  it('Epic 3: calcul solar (zi / apus / noapte) și recunoaștere corpuri de iluminat', () => {
    const noon = computeSunEnvironment(12, 0, true);
    expect(noon.isNight).toBe(false);
    expect(noon.sunIntensity).toBeGreaterThan(1.5);
    expect(noon.sunColor).toBe('#fff8eb');

    const sunset = computeSunEnvironment(19, 90, true);
    expect(sunset.isNight).toBe(false);
    expect(sunset.sunColor).toBe('#ffba7a');

    const night = computeSunEnvironment(21.5, 0, false);
    expect(night.isNight).toBe(true);
    expect(night.sunIntensity).toBeLessThan(0.5);

    expect(isLightFixtureRecipe('elec-spot')).toBe(true);
    expect(isLightFixtureRecipe('ceiling-light')).toBe(true);
    expect(isLightFixtureRecipe('sofa')).toBe(false);
  });

  it('Epic 4: toate șabloanele de proiect produc documente valide (schema v2 + integritate)', () => {
    expect(PROJECT_TEMPLATES.length).toBeGreaterThanOrEqual(4);
    for (const tpl of PROJECT_TEMPLATES) {
      const doc = tpl.build('2026-01-01T00:00:00Z');
      const parsed = ProjectDocumentSchema.safeParse(doc);
      expect(parsed.success, `Template ${tpl.id} schema failed`).toBe(true);
      const report = checkIntegrity(doc);
      expect(
        report.valid,
        `Template ${tpl.id} integrity failed: ${report.errors.map((e) => e.message).join('; ')}`,
      ).toBe(true);
    }
    const house = PROJECT_TEMPLATES.find((t) => t.id === 'tpl-casa-p1')!.build(
      '2026-01-01T00:00:00Z',
    );
    expect(Object.keys(house.levels).length).toBe(2);
  });

  it('Epic 5: export planșe 2D SVG pe specialități + grupare buget pe cele 5 etape de șantier', () => {
    const house = PROJECT_TEMPLATES.find((t) => t.id === 'tpl-casa-p1')!.build(
      '2026-01-01T00:00:00Z',
    );
    const geom = analyzeGeometry(house);
    const levelId = sortedLevels(house)[0]!.id;

    for (const discipline of [
      'architecture',
      'electrical',
      'thermal_plumbing',
      'furniture',
    ] as const) {
      const svg = buildArchitecturalSheetSvg(house, geom, { levelId, discipline, scale: 50 });
      expect(svg).toContain('<svg ');
      expect(svg).toContain('Scara de referință 1:50');
      expect(svg).toContain('RoomCraft');
    }

    const budget = computeBudget(house, geom);
    const stages = groupBudgetByStages(house, budget.lines);
    expect(stages.length).toBe(5);
    const stageGrossSum = stages.reduce((s, st) => s + st.grossMinor, 0);
    const activeGrossSum = budget.lines
      .filter((l) => !l.excluded)
      .reduce((s, l) => s + l.totals.grossMinor, 0);
    expect(stageGrossSum).toBe(activeGrossSum);
    expect(stages.find((s) => s.stage === 'mep')!.lines.length).toBeGreaterThan(0);
  });

  it('Epic 6: decupare automată gol în perete pentru ușă/fereastră 3D și construire preset reutilizabil', () => {
    const gen = mkGen('ux');
    let doc = createEmptyProject('proj-ux', 'Test UX', '2026-01-01T00:00:00Z');
    const r = addRectRoom(doc, { widthMm: 5000, depthMm: 4000, anchor: { x: 0, y: 0 } }, gen);
    if (!r.ok) throw new Error(r.error);
    doc = r.value.doc;

    // Plasăm o ușă modernă lângă peretele de sus (y = -75 axa peretelui)
    const dRes = addObject(doc, itemById('door.modern'), { position: { x: 2000, y: 50 } }, gen);
    if (!dRes.ok) throw new Error(dRes.error);
    doc = dRes.value.doc;

    const cutDoor = cutWallOpeningForObject(doc, dRes.value.objectId, gen);
    expect(cutDoor.ok).toBe(true);
    if (!cutDoor.ok) return;
    doc = cutDoor.value.doc;
    expect(doc.openings[cutDoor.value.openingId]!.type).toBe('door');
    expect(doc.openings[cutDoor.value.openingId]!.catalogItemId).toBe('door.modern');
    expect(checkIntegrity(doc).valid).toBe(true);

    // Plasăm o fereastră cu arcadă lângă peretele de jos (y = 4075)
    const wRes = addObject(doc, itemById('window.arched'), { position: { x: 2500, y: 3950 } }, gen);
    if (!wRes.ok) throw new Error(wRes.error);
    doc = wRes.value.doc;

    const cutWin = cutWallOpeningForObject(doc, wRes.value.objectId, gen);
    expect(cutWin.ok).toBe(true);
    if (!cutWin.ok) return;
    doc = cutWin.value.doc;
    expect(doc.openings[cutWin.value.openingId]!.type).toBe('window');
    expect(checkIntegrity(doc).valid).toBe(true);

    // Mobilierul obișnuit nu poate decupa goluri
    const sRes = addObject(doc, itemById('living.sofa-3'), { position: { x: 2500, y: 2000 } }, gen);
    if (!sRes.ok) throw new Error(sRes.error);
    expect(cutWallOpeningForObject(sRes.value.doc, sRes.value.objectId, gen).ok).toBe(false);

    // Preset reutilizabil
    const preset = buildPresetFromObjects(
      'Set fațadă',
      [doc.objects[dRes.value.objectId]!, doc.objects[wRes.value.objectId]!],
      'preset-1',
    );
    expect(preset.items.length).toBe(2);
    expect(preset.items[0]!.dx + preset.items[1]!.dx).toBeLessThanOrEqual(1);
  });
});
