import { describe, expect, it } from 'vitest';
import {
  CURRENT_VERSION,
  FURNITURE_MATERIAL_FAMILIES,
  FURNITURE_MATERIAL_SPECS,
  addAssemblyPart,
  addObject,
  autoFitPart,
  autoTrimCollisions,
  buildScene,
  checkIntegrity,
  computeAssemblyCutList,
  computeCutList,
  computeSheetNesting,
  createEmptyAssembly,
  createPartPreset,
  cutListToCsv,
  cutListToXlsxSheets,
  defaultParams,
  detectCollisions,
  detectInteriorCells,
  duplicateAssemblyPart,
  exportProject,
  importProject,
  partBounds,
  partThicknessAxis,
  remapIds,
  resizeAssemblySmart,
  snapAssemblyPart,
  splitCell,
  templateToAssembly,
  updateAssemblyPart,
} from '@/domain';
import {
  BUILTIN_ITEMS,
  assemblyToParts,
  getBuiltinItem,
  isCustomFurnitureCategory,
  partsBounds,
} from '@/catalog';
import { buildSceneObjects } from '@/features/viewer-3d/sceneObjects';
import { studioProject } from '../reference/projects';

const CUSTOM_ITEMS = BUILTIN_ITEMS.filter((i) => isCustomFurnitureCategory(i.category));
const META = { exportedAt: '2026-10-27T12:00:00.000Z', appVersion: 'test' };

describe('mobilă la comandă — motor Puzzle, materiale reale, debitare & 2D Nesting', () => {
  it('include corp liber + 7 șabloane convertibile și calculează panouri, feronerie, 2D nesting și cost pozitiv', () => {
    expect(CUSTOM_ITEMS).toHaveLength(8);
    const templates = CUSTOM_ITEMS.filter((i) => i.id !== 'custom.assembly');
    expect(templates).toHaveLength(7);

    for (const item of templates) {
      const cut = computeCutList(item.recipe.id, item.defaultSize, defaultParams(item));
      expect(cut.panels.length, item.id).toBeGreaterThanOrEqual(4);
      expect(cut.hardware.length, item.id).toBeGreaterThanOrEqual(1);
      expect(cut.boardAreaNetM2, item.id).toBeGreaterThan(0);
      expect(cut.boardAreaGrossM2, item.id).toBeGreaterThan(cut.boardAreaNetM2);
      expect(cut.sheetsNeeded, item.id).toBeGreaterThanOrEqual(1);
      expect(cut.nesting.groups.length, item.id).toBeGreaterThanOrEqual(1);
      expect(cut.edgeBandMl, item.id).toBeGreaterThan(0);
      expect(cut.cost.totalMinor, item.id).toBeGreaterThan(0);
      expect(cut.cost.totalMinor, item.id).toBe(
        cut.cost.boardsMinor +
          cut.cost.backMinor +
          cut.cost.glassMinor +
          cut.cost.edgeBandMinor +
          cut.cost.hardwareMinor +
          cut.cost.cuttingMinor,
      );
    }
  });

  it('acoperă toate cele 8 familii reale de materiale cu grosimi și tarife unitare distincte', () => {
    for (const fam of FURNITURE_MATERIAL_FAMILIES) {
      expect(
        FURNITURE_MATERIAL_SPECS.some((m) => m.family === fam),
        fam,
      ).toBe(true);
    }

    // Același corp în PAL 18 mm vs MDF lucios 18 mm vs Lemn masiv Stejar 26 mm → prețuri strict crescătoare
    const makeBoardCost = (matId: string, thicknessMm: number) => {
      let a = createEmptyAssembly({ widthMm: 1200, depthMm: 500, heightMm: 800 });
      const board = createPartPreset(a, 'horizontal', 'b1');
      board.x = 0;
      board.y = 0;
      board.z = 0;
      board.widthMm = 1200;
      board.depthMm = 500;
      board.heightMm = thicknessMm;
      board.thicknessMm = thicknessMm;
      board.materialId = matId;
      a = addAssemblyPart(a, board);
      return computeAssemblyCutList(a);
    };

    const pal = makeBoardCost('mat.furn.sonoma-oak', 18);
    const mdfGloss = makeBoardCost('mat.furn.gloss-white', 18);
    const solidOak = makeBoardCost('mat.furn.wood-natural', 26);

    expect(pal.cost.boardsMinor).toBeLessThan(mdfGloss.cost.boardsMinor);
    expect(mdfGloss.cost.boardsMinor).toBeLessThan(solidOak.cost.boardsMinor);
    expect(solidOak.byMaterial[0]!.family).toBe('solid_wood');
    expect(mdfGloss.byMaterial[0]!.family).toBe('mdf');
    expect(pal.byMaterial[0]!.family).toBe('pal');
  });

  it('Auto-Fit între două plăci calculează lungimea exactă la milimetru scăzând grosimile vecine', () => {
    let a = createEmptyAssembly({ widthMm: 1000, depthMm: 500, heightMm: 800 });
    const left = createPartPreset(a, 'vertical', 'vL');
    left.x = 0;
    left.y = 0;
    left.z = 0;
    left.widthMm = 18;
    left.heightMm = 800;
    left.depthMm = 500;
    left.thicknessMm = 18;
    const right = createPartPreset(a, 'vertical', 'vR');
    right.x = 982;
    right.y = 0;
    right.z = 0;
    right.widthMm = 18;
    right.heightMm = 800;
    right.depthMm = 500;
    right.thicknessMm = 18;

    a = addAssemblyPart(addAssemblyPart(a, left), right);

    // Adăugăm o poliță în interior → Auto-Fit trebuie să dea exact x=18, widthMm=964 (1000 - 2×18)
    const rawShelf = createPartPreset(a, 'horizontal', 'pol1');
    const fitted = autoFitPart(a, { ...rawShelf, x: 400, widthMm: 200, y: 400 });
    expect(fitted.x).toBe(18);
    expect(fitted.widthMm).toBe(964);

    // Adăugăm capac (y=782) și fund (y=0) → despărțitorul vertical între ele trebuie să aibă y=18, heightMm=764
    const bot = autoFitPart(a, { ...rawShelf, id: 'fnd', y: 0 });
    const top = autoFitPart(a, { ...rawShelf, id: 'cap', y: 782 });
    a = addAssemblyPart(addAssemblyPart(a, bot), top);
    const rawDiv = createPartPreset(a, 'vertical', 'div1');
    const fittedDiv = autoFitPart(a, { ...rawDiv, x: 500, y: 300, heightMm: 200 });
    expect(fittedDiv.y).toBe(18);
    expect(fittedDiv.heightMm).toBe(764);
  });

  it('Snapping magnetic lipește fața plăcii la fața vecină (0 mm) și respectă rostul la fronturi', () => {
    let a = createEmptyAssembly({ widthMm: 1000, depthMm: 500, heightMm: 800 }, { frontGapMm: 3 });
    const left = createPartPreset(a, 'vertical', 'v1');
    left.x = 0;
    left.y = 0;
    left.z = 0;
    left.widthMm = 18;
    left.heightMm = 800;
    left.depthMm = 500;
    a = addAssemblyPart(a, left);

    // Placă orizontală la x=28 (la 10 mm de fața x=18) → face snap exact la x=18
    const shelf = createPartPreset(a, 'horizontal', 'h1');
    shelf.x = 28;
    shelf.y = 400;
    shelf.widthMm = 400;
    const snapped = snapAssemblyPart(a, shelf, 20);
    expect(snapped.part.x).toBe(18);
    expect(snapped.snappedAxes.x).toBe(true);

    // Ușă lângă altă ușă la x=0..400 → face snap cu rost de 3 mm (x=403)
    const d1 = createPartPreset(a, 'door_left', 'd1');
    d1.x = 0;
    d1.widthMm = 400;
    d1.y = 10;
    d1.heightMm = 780;
    d1.z = 482;
    a = addAssemblyPart(a, d1);

    const d2 = createPartPreset(a, 'door_right', 'd2');
    d2.x = 412;
    d2.widthMm = 400;
    d2.y = 10;
    d2.heightMm = 780;
    d2.z = 482;
    d2.frontGapMm = 3;
    const snappedDoor = snapAssemblyPart(a, d2, 20);
    expect(snappedDoor.part.x).toBe(403);
  });

  it('detectează celule interioare, împarte rapid (Split) și detectează/corectează automat coliziunile', () => {
    let a = createEmptyAssembly({ widthMm: 1000, depthMm: 500, heightMm: 1000 });
    const mkBoard = (
      id: string,
      kind: 'vertical' | 'horizontal',
      x: number,
      y: number,
      w: number,
      h: number,
    ) => {
      const p = createPartPreset(a, kind, id);
      return { ...p, x, y, z: 0, widthMm: w, heightMm: h, depthMm: 500, thicknessMm: 18 };
    };
    a = addAssemblyPart(a, mkBoard('v1', 'vertical', 0, 0, 18, 1000));
    a = addAssemblyPart(a, mkBoard('v2', 'vertical', 982, 0, 18, 1000));
    a = addAssemblyPart(a, mkBoard('h1', 'horizontal', 18, 0, 964, 18));
    a = addAssemblyPart(a, mkBoard('h2', 'horizontal', 18, 982, 964, 18));

    const cells = detectInteriorCells(a);
    expect(cells).toHaveLength(1);
    expect(cells[0]!.widthMm).toBe(964);
    expect(cells[0]!.heightMm).toBe(964);

    // Split cu 3 polițe egal distanțate
    let n = 0;
    const withShelves = splitCell(a, cells[0]!, 'horizontal_shelves', 3, () => `sp${++n}`);
    expect(withShelves.parts.length).toBe(a.parts.length + 3);
    expect(detectCollisions(withShelves)).toEqual([]);

    // Creăm o coliziune intenționată: o poliță intră în lateralul stâng (x=0 în loc de x=18)
    const bad = addAssemblyPart(a, mkBoard('bad', 'horizontal', 0, 500, 600, 18));
    const cols = detectCollisions(bad);
    expect(cols.length).toBeGreaterThanOrEqual(1);
    const trimmed = autoTrimCollisions(bad, 'bad');
    expect(detectCollisions(trimmed)).toEqual([]);
    const fixedBad = trimmed.parts.find((p) => p.id === 'bad')!;
    expect(fixedBad.heightMm).toBe(18); // grosimea reală rămâne 18 mm!
    expect(fixedBad.x).toBe(18);
  });

  it('Redimensionarea globală inteligentă (Parametric Resize) păstrează EXACT grosimea reală a fiecărei plăci', () => {
    const wardrobe = templateToAssembly(
      'custom-wardrobe',
      { widthMm: 1800, depthMm: 600, heightMm: 2400 },
      {
        columns: 3,
        doorStyle: 'hinged',
        shelves: 4,
        drawers: 2,
        hangingRod: true,
        base: 'plinth',
        boardMm: '18',
      },
    );

    const resized = resizeAssemblySmart(wardrobe, {
      widthMm: 2600,
      depthMm: 700,
      heightMm: 2650,
    });

    expect(resized.size).toEqual({ widthMm: 2600, depthMm: 700, heightMm: 2650 });
    for (const p of resized.parts) {
      const axis = partThicknessAxis(p);
      if (axis === 'x') expect(p.widthMm, p.name).toBe(p.thicknessMm);
      if (axis === 'y') expect(p.heightMm, p.name).toBe(p.thicknessMm);
      if (axis === 'z') expect(p.depthMm, p.name).toBe(p.thicknessMm);
    }
    // Lateralul dreapta s-a ancorat la noua lățime (2600 - 18 = 2582)
    const rightSide = resized.parts.find((p) => p.kind === 'vertical' && p.x > 2000)!;
    expect(rightSide.x).toBe(2600 - rightSide.thicknessMm);
    expect(rightSide.widthMm).toBe(18);
  });

  it('2D Sheet Nesting respectă dimensiunea colii, kerf-ul de 4 mm, direcția fibrei și nu produce suprapuneri', () => {
    const nesting = computeSheetNesting([
      {
        id: 'p1',
        label: 'Lateral Stejar',
        materialId: 'mat.furn.sonoma-oak',
        materialName: 'PAL Stejar Sonoma',
        family: 'pal',
        lengthMm: 2200,
        widthMm: 580,
        thicknessMm: 18,
        qty: 4,
        grain: 'length',
        edgeSummary: 'F:2',
      },
      {
        id: 'p2',
        label: 'Poliță Placaj',
        materialId: 'mat.furn.plywood-birch',
        materialName: 'Placaj Mesteacăn Natur',
        family: 'plywood',
        lengthMm: 1100,
        widthMm: 400,
        thicknessMm: 18,
        qty: 6,
        grain: 'none',
        edgeSummary: 'F:2',
      },
    ]);

    expect(nesting.groups).toHaveLength(2);
    const palGroup = nesting.groups.find((g) => g.family === 'pal')!;
    const plyGroup = nesting.groups.find((g) => g.family === 'plywood')!;
    expect(palGroup.sheetWidthMm).toBe(2800);
    expect(palGroup.sheetHeightMm).toBe(2070);
    expect(plyGroup.sheetWidthMm).toBe(2500);
    expect(plyGroup.sheetHeightMm).toBe(1250);
    expect(palGroup.utilizationPct).toBeGreaterThan(0);
    expect(palGroup.utilizationPct + palGroup.wastePct).toBeCloseTo(100, 0);

    // Piesa cu fibră blocată pe lungime nu este rotită (widthMm pe coală === 2200)
    for (const s of palGroup.sheets) {
      for (const pl of s.placements) {
        expect(pl.rotated).toBe(false);
        expect(pl.widthMm).toBe(2200);
        expect(pl.xMm + pl.widthMm).toBeLessThanOrEqual(s.sheetWidthMm);
        expect(pl.yMm + pl.heightMm).toBeLessThanOrEqual(s.sheetHeightMm);
      }
      // Nicio suprapunere între piesele de pe aceeași coală (inclusiv kerf)
      for (let i = 0; i < s.placements.length; i++) {
        const a = s.placements[i]!;
        for (let j = i + 1; j < s.placements.length; j++) {
          const b = s.placements[j]!;
          const sepX =
            a.xMm + a.widthMm + nesting.kerfMm <= b.xMm ||
            b.xMm + b.widthMm + nesting.kerfMm <= a.xMm;
          const sepY =
            a.yMm + a.heightMm + nesting.kerfMm <= b.yMm ||
            b.yMm + b.heightMm + nesting.kerfMm <= a.yMm;
          expect(sepX || sepY).toBe(true);
        }
      }
    }
  });

  it('extinde corect sertarele, ușile culisante, ușile cu sticlă și exportă CSV + foi Excel (.xlsx)', () => {
    const large = computeCutList(
      'custom-wardrobe',
      { widthMm: 2800, depthMm: 650, heightMm: 2600 },
      {
        columns: 4,
        doorStyle: 'sliding',
        shelves: 6,
        drawers: 6,
        hangingRod: true,
        base: 'plinth',
        boardMm: '36',
      },
    );
    expect(large.hardware.some((h) => h.id === 'sliding-kit')).toBe(true);
    expect(large.hardware.some((h) => h.id === 'slides')).toBe(true);

    const csv = cutListToCsv(
      '=Dressing living',
      { widthMm: 2800, depthMm: 650, heightMm: 2600 },
      large,
      ';',
    );
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain("'=Dressing living");
    expect(csv).toContain('Lateral exterior');
    expect(csv).toContain('Total cant ABS (ml)');

    const sheets = cutListToXlsxSheets(
      'Dressing',
      { widthMm: 2800, depthMm: 650, heightMm: 2600 },
      large,
      'RON',
    );
    expect(sheets).toHaveLength(3);
    expect(sheets.map((s) => s.sheet)).toEqual([
      'Sumar & Cost',
      'Panouri debitare',
      'Feronerie & Croiere',
    ]);
  });

  it('persistență v2, round-trip export/import, remapIds, vedere explodată și randare PBR în scena 3D', () => {
    const doc = studioProject();
    const assemblyItem = getBuiltinItem('custom.assembly')!;
    let assembly = templateToAssembly('custom-tv-console');
    // Adăugăm o ușă cu sticlă și o placă duplicată din lemn masiv
    const glassDoor = createPartPreset(assembly, 'door_glass', 'dg1');
    glassDoor.materialId = 'mat.furn.wood-natural';
    assembly = addAssemblyPart(assembly, glassDoor);
    const dup = duplicateAssemblyPart(assembly, glassDoor.id, 'dg2')!;
    assembly = updateAssemblyPart(dup.assembly, dup.partId, { materialId: 'mat.furn.gloss-white' });

    const added = addObject(
      doc,
      assemblyItem,
      { position: { x: 1800, y: 1200 }, size: assembly.size, customAssembly: assembly },
      () => 'objCustom1',
    );
    expect(added.ok).toBe(true);
    if (!added.ok) return;

    const nextDoc = added.value.doc;
    expect(nextDoc.schemaVersion).toBe(CURRENT_VERSION);
    expect(checkIntegrity(nextDoc).valid).toBe(true);

    // Export → Import → Remap păstrează intact customAssembly
    const exported = exportProject(nextDoc, META);
    const imp = importProject(exported);
    expect(imp.ok).toBe(true);
    if (!imp.ok) return;
    expect(imp.doc.objects.objCustom1!.customAssembly).toEqual(assembly);

    let seq = 0;
    const remapped = remapIds(imp.doc, () => `r${++seq}`);
    expect(checkIntegrity(remapped).valid).toBe(true);
    expect(
      Object.values(remapped.objects).some(
        (o) => o.customAssembly?.parts.length === assembly.parts.length,
      ),
    ).toBe(true);

    // Vedere explodată lărgește cutia de încadrare față de 0%
    const normalParts = assemblyToParts(assembly, { explodePct: 0 });
    const explodedParts = assemblyToParts(assembly, { explodePct: 100 });
    const b0 = partsBounds(normalParts)!;
    const b100 = partsBounds(explodedParts)!;
    expect(b100.max[0] - b100.min[0]).toBeGreaterThan(b0.max[0] - b0.min[0]);
    expect(partBounds(assembly.parts[0]!).maxX).toBeGreaterThan(0);

    // Scena 3D principală construiește mesh cu materiale PBR `surfaceLook`
    const scene = buildScene(nextDoc);
    const built = buildSceneObjects(scene);
    const meshObj = built.objects.find((o) => o.id === 'objCustom1')!;
    expect(meshObj.materials.some((m) => m.surfaceLook !== undefined)).toBe(true);
    built.dispose();
  });
});
