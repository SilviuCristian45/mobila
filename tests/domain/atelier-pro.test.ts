import { describe, expect, it } from 'vitest';
import {
  CustomAssemblySchema,
  analyzeGeometry,
  analyzeWorkshopDfm,
  buildCarpentrySchedule,
  buildWallToWallKitchen,
  classifyInteriorWalls,
  computeAssemblyCutList,
  computeAssemblyDrillingMap,
  computeConstructionTakeoff,
  computeParametricStair,
  computeShelfSagMm,
  computeSiteMeasurement,
  drillingMapToCncDxf,
  templateToAssembly,
} from '@/domain';
import { assemblyToParts } from '@/catalog';
import {
  buildArchitecturalSheetSvg,
  buildVerticalSectionSvg,
} from '@/features/plan-editor/exportSheet';
import { buildCutLabelsHtml } from '@/features/custom-furniture/cutLabels';
import {
  buildAssemblyGuideHtml,
  buildClientOfferHtml,
  buildClientReadOnlyHtml,
  buildDrillingSheetHtml,
} from '@/features/custom-furniture/clientOffer';
import { studioProject } from '../reference/projects';

describe('Plan de construcție: hașurare și pereți interiori goi', () => {
  it('clasifică pereții interiori față de cei exteriori și generează planșa SVG cu hașură și interiori goi', () => {
    const doc = studioProject();
    const levelId = Object.keys(doc.levels)[0]!;
    const geom = analyzeGeometry(doc);
    const interior = classifyInteriorWalls(doc, geom);
    // Proiectul studio are camere adiacente -> cel puțin un perete despărțitor interior și pereți exteriori
    expect(interior.size).toBeGreaterThanOrEqual(1);
    expect(interior.size).toBeLessThan(Object.keys(doc.walls).length);

    const svg = buildArchitecturalSheetSvg(doc, geom, {
      levelId,
      discipline: 'architecture',
      scale: 50,
      wallRender: { hatchPattern: 'diagonal', hollowInteriorWalls: true },
    });
    expect(svg).toContain('id="sheet-hatch-diagonal"');
    expect(svg).toContain('fill="url(#sheet-hatch-diagonal)"');
    expect(svg).toContain('fill="#ffffff"');
  });
});

describe('Atelier Pro — Mobilă la comandă', () => {
  it('scade grosimea cantului ABS la debitare și respectă prefrezarea (0 / 1 / 2 mm)', () => {
    const base = templateToAssembly('custom-wardrobe', {
      widthMm: 900,
      depthMm: 600,
      heightMm: 2000,
    });
    const noDeduct = computeAssemblyCutList({
      ...base,
      workshop: { deductEdgeBand: false },
    });
    const deduct0 = computeAssemblyCutList({
      ...base,
      workshop: { deductEdgeBand: true, preMillingMm: 0 },
    });
    const deduct2 = computeAssemblyCutList({
      ...base,
      workshop: { deductEdgeBand: true, preMillingMm: 2 },
    });

    const doorNo = noDeduct.panels.find((p) => p.role === 'front')!;
    const doorD0 = deduct0.panels.find((p) => p.role === 'front')!;
    const doorD2 = deduct2.panels.find((p) => p.role === 'front')!;

    // Ușa are cant 2 mm pe toate 4 laturile -> -4 mm pe L și -4 mm pe l fără prefrezare
    expect(doorD0.cutLengthMm).toBe(doorNo.lengthMm - 4);
    expect(doorD0.cutWidthMm).toBe(doorNo.widthMm - 4);
    // Cu prefrezare de 2 mm, cantul de 2 mm se anulează complet -> cota de debitare = cota finită
    expect(doorD2.cutLengthMm).toBe(doorNo.lengthMm);
    expect(doorD2.cutWidthMm).toBe(doorNo.widthMm);
  });

  it('generează fund + spate 16 mm fără laterale PAL pentru sertare Metalbox', () => {
    const asm = templateToAssembly('custom-appliance-tower');
    expect(() => CustomAssemblySchema.parse(asm)).not.toThrow();
    const cl = computeAssemblyCutList(asm);
    expect(cl.panels.some((p) => p.part.includes('Metalbox (16 mm)'))).toBe(true);
    expect(cl.panels.some((p) => p.part === 'Lateral cutie sertar')).toBe(false);
    expect(cl.hardware.some((h) => h.id === 'metalbox-kit')).toBe(true);
  });

  it('detectează în DFM încovoierea poliței, conflictul balama 110° vs sertar interior, transportul și LED-ul', () => {
    const sag1200 = computeShelfSagMm(1200, 350, 18, 'pal', 25);
    const sag600 = computeShelfSagMm(600, 350, 18, 'pal', 25);
    expect(sag1200).toBeGreaterThan(2.5);
    expect(sag600).toBeLessThan(2.0);

    const asm = templateToAssembly(
      'custom-wardrobe',
      { widthMm: 1400, depthMm: 600, heightMm: 2450 },
      { columns: 1, doorStyle: 'hinged', shelves: 2, drawers: 2 },
    );
    // Adăugăm un canal LED pe capac + limită lift 2200 mm
    asm.parts[0]!.cutouts = [
      {
        id: 'led1',
        kind: 'led_channel',
        xMm: 20,
        yMm: 20,
        widthMm: 1200,
        heightMm: 17,
        depthMm: 8,
      },
    ];
    asm.workshop = { stairMaxLengthMm: 2200, stairMaxWidthMm: 800, ledWattsPerM: 12 };

    const dfm = analyzeWorkshopDfm(asm);
    expect(dfm.findings.some((f) => f.category === 'shelf_sag')).toBe(true);
    expect(dfm.findings.some((f) => f.category === 'hinge_drawer_clearance')).toBe(true);
    expect(dfm.findings.some((f) => f.category === 'transport')).toBe(true);
    expect(dfm.led.totalStripMl).toBe(1.2);
    expect(dfm.led.recommendedPsuWatts).toBeGreaterThanOrEqual(20);
  });

  it('calculează releveul în 3 puncte și blindele recomandate', () => {
    const site = computeSiteMeasurement({
      widthTopMm: 2410,
      widthMidMm: 2402,
      widthBotMm: 2395,
      heightLeftMm: 2540,
      heightMidMm: 2535,
      heightRightMm: 2528,
      depthLeftMm: 620,
      depthRightMm: 615,
      plinthHeightMm: 80,
      plinthDepthMm: 18,
    });
    expect(site.minWidthMm).toBe(2395);
    expect(site.widthDeviationMm).toBe(15);
    expect(site.recommendedCabinetWidthMm).toBe(
      site.minWidthMm - site.recommendedLeftFillerMm - site.recommendedRightFillerMm,
    );
    expect(site.needsPlinthNotch).toBe(true);
  });

  it('consumă Banca de Resturi (Offcuts) în nesting, grupează fibra continuă și generează ordine tăieturi', () => {
    const asm = templateToAssembly('custom-understairs');
    expect(() => CustomAssemblySchema.parse(asm)).not.toThrow();
    asm.offcuts = [
      {
        id: 'oc1',
        materialId: asm.defaults.bodyMaterialId,
        thicknessMm: 18,
        lengthMm: 2200,
        widthMm: 1000,
        qty: 2,
      },
    ];
    const cl = computeAssemblyCutList(asm);
    expect(cl.nesting.offcutsUsed).toBeGreaterThan(0);
    expect(cl.nesting.groups.some((g) => g.sheets.some((s) => s.isOffcut))).toBe(true);
    expect(cl.nesting.groups.some((g) => g.sheets.some((s) => s.cutSteps.length > 0))).toBe(true);
  });

  it('generează harta de găurire Sistem 32, DXF CNC, QR pe etichete, Ofertă Client și Ghid Montaj', () => {
    const asm = templateToAssembly('custom-wardrobe', {
      widthMm: 1200,
      depthMm: 600,
      heightMm: 2200,
    });
    const cl = computeAssemblyCutList(asm);
    const dfm = analyzeWorkshopDfm(asm);
    const drill = computeAssemblyDrillingMap(asm);

    expect(drill.totalHoles).toBeGreaterThan(10);
    const dxf = drillingMapToCncDxf('Dressing', drill);
    expect(dxf).toContain('CONTUR');
    expect(dxf).toContain('GAURI_VERT');
    expect(dxf).toContain('CIRCLE');

    const labelsHtml = buildCutLabelsHtml(
      'Dressing',
      cl.panels.map((p, i) => ({
        code: `P-${i + 1}`,
        cabinetName: 'Dressing',
        partName: p.part,
        material: p.material,
        lengthMm: p.lengthMm,
        widthMm: p.widthMm,
        cutLengthMm: p.cutLengthMm,
        cutWidthMm: p.cutWidthMm,
        thicknessMm: p.thicknessMm,
        qty: p.qty,
        grain: p.grain,
        edges: p.edges,
      })),
    );
    expect(labelsHtml).toContain('aria-label="QR ');

    const offerHtml = buildClientOfferHtml('Dressing', asm, cl, dfm, 'RON');
    expect(offerHtml).toContain('Ofertă comercială personalizată');

    const guideHtml = buildAssemblyGuideHtml('Dressing', asm, cl);
    expect(guideHtml).toContain('Ghid de Asamblare Pas-cu-Pas');

    const drillHtml = buildDrillingSheetHtml('Dressing', drill);
    expect(drillHtml).toContain('Hartă de Găurire Sistem 32');

    const roHtml = buildClientReadOnlyHtml('Dressing', asm, cl, dfm, 'RON');
    expect(roHtml).toContain('Prezentare Read-Only Client');
  });

  it('generează Linie Bucătărie Perete-Perete cu blat continuu, LED, Metalbox și deschidere animată 3D', () => {
    const kitchen = buildWallToWallKitchen(3200, 2300);
    expect(() => CustomAssemblySchema.parse(kitchen)).not.toThrow();
    expect(kitchen.parts.some((p) => p.name.includes('Blat continuu'))).toBe(true);
    expect(kitchen.parts.some((p) => p.drawerSystem === 'metalbox_16')).toBe(true);

    const closedParts = assemblyToParts(kitchen, { openFrontsPct: 0 });
    const openParts = assemblyToParts(kitchen, { openFrontsPct: 100 });
    expect(closedParts.some((p) => p.subRole === 'led')).toBe(true);
    expect(openParts.some((p) => Boolean(p.rotYRad))).toBe(true);
  });

  it("calculează devizul de construcție, tabloul de tâmplărie, scara Blondel și secțiunea verticală A–A'", () => {
    const doc = studioProject();
    const geom = analyzeGeometry(doc);
    const interior = classifyInteriorWalls(doc, geom);
    const takeoff = computeConstructionTakeoff(doc, geom, { interiorWallIds: interior });
    expect(takeoff.materials.length).toBeGreaterThan(2);
    expect(takeoff.totalMinor).toBeGreaterThan(0);

    const schedule = buildCarpentrySchedule(doc);
    expect(schedule.length).toBeGreaterThan(0);

    const stair = computeParametricStair({ floorToFloorMm: 2950, widthMm: 1000, shape: 'l_shape' });
    expect(stair.stepsCount).toBeGreaterThanOrEqual(15);
    expect(stair.blondelStatus).toBe('optimal');

    const secSvg = buildVerticalSectionSvg(doc, geom);
    expect(secSvg).toContain("SECȚIUNE VERTICALĂ A–A'");
    expect(secSvg).toContain('±0.00 m');
  });
});
