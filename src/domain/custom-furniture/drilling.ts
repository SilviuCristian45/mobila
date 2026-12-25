// Hartă de găurire Sistem 32 & Export CNC DXF (R12 ASCII, mm) per placă pentru mobilă la comandă.
// Generează automat:
// - Oale balamale Ø35×13 mm (K=22 mm, la 100 mm de capete) + găuri plăcuță pe lateral
// - Găuri asamblare Minifix Ø15 / cepi Ø8 la îmbinările reale dintre plăci orizontale și verticale
// - Șir de găuri Ø5 la pas de 32 mm (37 mm de la cantul frontal) pentru polițe reglabile
// - Poziții glisiere sertar (37 mm de la față)
// - Canal PFL (4.5 × 8 mm la 16 mm de spate) + decupaje tehnologice (plită, chiuvetă, sifon U, LED, plintă)
// 100% pur: fără React, Three, DOM sau Node.
import type { CustomAssembly, CustomPartCutout } from '../schema';
import { partBounds } from './assembly';

export type DrillFace = 'face' | 'edge_left' | 'edge_right' | 'edge_front' | 'edge_back';

export type DrillKind =
  'hinge_cup' | 'hinge_plate' | 'minifix' | 'dowel' | 'shelf_pin_32' | 'slide' | 'handle';

export interface DrillHole {
  xMm: number;
  yMm: number;
  diameterMm: number;
  depthMm: number;
  face: DrillFace;
  kind: DrillKind;
  label: string;
}

export interface GrooveSlot {
  x1Mm: number;
  y1Mm: number;
  x2Mm: number;
  y2Mm: number;
  widthMm: number;
  depthMm: number;
  label: string;
}

export interface PanelDrillingPlan {
  partId: string;
  partName: string;
  lengthMm: number;
  widthMm: number;
  thicknessMm: number;
  topSlopeMm: number;
  holes: DrillHole[];
  grooves: GrooveSlot[];
  cutouts: CustomPartCutout[];
}

export interface AssemblyDrillingMap {
  panels: PanelDrillingPlan[];
  totalHoles: number;
  totalGrooves: number;
  totalCutouts: number;
}

const fmt = (n: number): string => (Math.round(n * 100) / 100).toString();

function ascii(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\x20-\x7E]/g, ' ')
    .trim();
}

function hingeYPositions(heightMm: number): number[] {
  const count = heightMm > 2000 ? 5 : heightMm > 1500 ? 4 : heightMm > 900 ? 3 : 2;
  const margin = Math.min(100, Math.round(heightMm * 0.2));
  if (count === 2) return [margin, Math.max(margin + 50, heightMm - margin)];
  const res: number[] = [];
  const span = Math.max(100, heightMm - 2 * margin);
  for (let i = 0; i < count; i++) {
    res.push(Math.round(margin + (span * i) / (count - 1)));
  }
  return res;
}

/** Calculează harta completă de găurire Sistem 32, canale PFL și decupaje pentru toate plăcile ansamblului. */
export function computeAssemblyDrillingMap(assembly: CustomAssembly): AssemblyDrillingMap {
  const panels: PanelDrillingPlan[] = [];
  const hasGroovedBack = assembly.parts.some((p) => p.kind === 'back' && p.backMount === 'grooved');
  const verticals = assembly.parts.filter((p) => p.kind === 'vertical');
  const horizontals = assembly.parts.filter((p) => p.kind === 'horizontal');
  const drawers = assembly.parts.filter((p) => p.kind === 'drawer');

  for (const p of assembly.parts) {
    if (p.kind === 'rod' || p.kind === 'leg' || p.kind === 'handle') continue;
    const effW = p.rotationDeg === 90 ? p.depthMm : p.widthMm;
    const effD = p.rotationDeg === 90 ? p.widthMm : p.depthMm;
    const lengthMm =
      p.kind === 'vertical'
        ? p.heightMm
        : p.kind === 'back' || p.kind === 'filler' || p.kind.startsWith('door_')
          ? p.heightMm
          : effW;
    const widthMm = p.kind === 'vertical' || p.kind === 'horizontal' ? effD : effW;

    const holes: DrillHole[] = [];
    const grooves: GrooveSlot[] = [];
    const cutouts: CustomPartCutout[] = [...(p.cutouts ?? [])];
    const pb = partBounds(p);

    // 1) Plăci verticale: găuri Minifix/cepi la îmbinările cu orizontale, Sistem 32 polițe, glisiere, canal PFL
    if (p.kind === 'vertical') {
      // Îmbinări cu plăci orizontale care ating lateralul
      for (const h of horizontals) {
        const hb = partBounds(h);
        const touchesLeft = Math.abs(hb.maxX - pb.minX) <= 3;
        const touchesRight = Math.abs(hb.minX - pb.maxX) <= 3;
        if (!touchesLeft && !touchesRight) continue;
        const yLocal = Math.round((hb.minY + hb.maxY) / 2 - pb.minY);
        if (yLocal < 8 || yLocal > lengthMm - 8) continue;

        const isFixedCap = h.y <= 140 || h.y + h.heightMm >= assembly.size.heightMm - 60;
        if (isFixedCap) {
          // Minifix Ø5 tija + cep Ø8 la 37 mm și D-37 mm
          const d1 = Math.min(37, Math.round(widthMm * 0.2));
          const d2 = Math.max(d1 + 64, widthMm - 37);
          holes.push(
            {
              xMm: yLocal,
              yMm: d1,
              diameterMm: 5,
              depthMm: 11,
              face: 'face',
              kind: 'minifix',
              label: 'Tijă Minifix față',
            },
            {
              xMm: yLocal,
              yMm: d1 + 32,
              diameterMm: 8,
              depthMm: 12,
              face: 'face',
              kind: 'dowel',
              label: 'Cep lemn Ø8 față',
            },
            {
              xMm: yLocal,
              yMm: d2,
              diameterMm: 5,
              depthMm: 11,
              face: 'face',
              kind: 'minifix',
              label: 'Tijă Minifix spate',
            },
            {
              xMm: yLocal,
              yMm: d2 - 32,
              diameterMm: 8,
              depthMm: 12,
              face: 'face',
              kind: 'dowel',
              label: 'Cep lemn Ø8 spate',
            },
          );
        } else {
          // Șir de 3 găuri Sistem 32 (±32 mm) pentru suport poliță reglabilă
          const xFront = Math.min(37, Math.round(widthMm * 0.2));
          const xBack = Math.max(xFront + 64, widthMm - 37);
          for (const dy of [-32, 0, 32]) {
            const yy = yLocal + dy;
            if (yy > 40 && yy < lengthMm - 40) {
              holes.push(
                {
                  xMm: yy,
                  yMm: xFront,
                  diameterMm: 5,
                  depthMm: 10,
                  face: 'face',
                  kind: 'shelf_pin_32',
                  label: 'Suport poliță S32',
                },
                {
                  xMm: yy,
                  yMm: xBack,
                  diameterMm: 5,
                  depthMm: 10,
                  face: 'face',
                  kind: 'shelf_pin_32',
                  label: 'Suport poliță S32',
                },
              );
            }
          }
        }
      }

      // Găuri glisiere sertare (37 mm de la cantul frontal, pas 32 mm)
      for (const dr of drawers) {
        const rb = partBounds(dr);
        const nearX = Math.abs(rb.minX - pb.maxX) <= 20 || Math.abs(rb.maxX - pb.minX) <= 20;
        if (!nearX) continue;
        const slideY = Math.round(rb.minY - pb.minY + 37);
        if (slideY > 20 && slideY < lengthMm - 20) {
          holes.push(
            {
              xMm: slideY,
              yMm: 37,
              diameterMm: 5,
              depthMm: 11,
              face: 'face',
              kind: 'slide',
              label: `Glisieră ${dr.name} (37 mm)`,
            },
            {
              xMm: slideY,
              yMm: Math.min(widthMm - 37, 37 + 128),
              diameterMm: 5,
              depthMm: 11,
              face: 'face',
              kind: 'slide',
              label: `Glisieră ${dr.name} (+128)`,
            },
          );
        }
      }

      // Canal PFL (4.5 mm lățime, 8 mm adâncime, la 16 mm de spate)
      if (hasGroovedBack && widthMm > 60) {
        grooves.push({
          x1Mm: 0,
          y1Mm: 16,
          x2Mm: lengthMm,
          y2Mm: 16,
          widthMm: 4.5,
          depthMm: 8,
          label: 'Canal PFL 4.5×8 mm (la 16 mm de spate)',
        });
      }
    }

    // 2) Plăci orizontale: găuri excentric Minifix Ø15 pe față + găuri pe cant la capete
    if (p.kind === 'horizontal') {
      const touchesVerticals = verticals.some((v) => {
        const vb = partBounds(v);
        return Math.abs(vb.maxX - pb.minX) <= 3 || Math.abs(vb.minX - pb.maxX) <= 3;
      });
      if (touchesVerticals && widthMm >= 120) {
        const d1 = Math.min(37, Math.round(widthMm * 0.2));
        const d2 = Math.max(d1 + 64, widthMm - 37);
        // Stânga & Dreapta: excentric Ø15 la 34 mm de capăt + cep Ø8 pe cant
        holes.push(
          {
            xMm: 34,
            yMm: d1,
            diameterMm: 15,
            depthMm: 13,
            face: 'face',
            kind: 'minifix',
            label: 'Excentric Ø15 St-F',
          },
          {
            xMm: 34,
            yMm: d2,
            diameterMm: 15,
            depthMm: 13,
            face: 'face',
            kind: 'minifix',
            label: 'Excentric Ø15 St-S',
          },
          {
            xMm: 0,
            yMm: d1 + 32,
            diameterMm: 8,
            depthMm: 22,
            face: 'edge_left',
            kind: 'dowel',
            label: 'Cep cant St-F',
          },
          {
            xMm: lengthMm - 34,
            yMm: d1,
            diameterMm: 15,
            depthMm: 13,
            face: 'face',
            kind: 'minifix',
            label: 'Excentric Ø15 Dr-F',
          },
          {
            xMm: lengthMm - 34,
            yMm: d2,
            diameterMm: 15,
            depthMm: 13,
            face: 'face',
            kind: 'minifix',
            label: 'Excentric Ø15 Dr-S',
          },
          {
            xMm: lengthMm,
            yMm: d1 + 32,
            diameterMm: 8,
            depthMm: 22,
            face: 'edge_right',
            kind: 'dowel',
            label: 'Cep cant Dr-F',
          },
        );
      }
      if (hasGroovedBack && widthMm > 60 && p.role !== 'top') {
        grooves.push({
          x1Mm: 0,
          y1Mm: 16,
          x2Mm: lengthMm,
          y2Mm: 16,
          widthMm: 4.5,
          depthMm: 8,
          label: 'Canal PFL 4.5×8 mm',
        });
      }
    }

    // 3) Uși batante: oale balamale Ø35×13 mm (K=22 mm de la cant) + găuri mâner
    if (
      p.kind === 'door_left' ||
      p.kind === 'door_right' ||
      p.kind === 'door_double' ||
      p.kind === 'door_glass'
    ) {
      const ys = hingeYPositions(lengthMm);
      const isRight = p.kind === 'door_right';
      const cupY = isRight ? Math.max(22, widthMm - 22) : 22;
      for (let i = 0; i < ys.length; i++) {
        holes.push({
          xMm: ys[i]!,
          yMm: cupY,
          diameterMm: 35,
          depthMm: 13,
          face: 'face',
          kind: 'hinge_cup',
          label: `Oală balama Ø35 #${i + 1}`,
        });
      }
      if (p.handleStyle !== 'push' && p.handleStyle !== 'gola') {
        const hY = isRight ? 35 : Math.max(35, widthMm - 35);
        const hX = Math.min(lengthMm - 100, Math.max(100, Math.round(lengthMm * 0.45)));
        holes.push(
          {
            xMm: hX - 64,
            yMm: hY,
            diameterMm: 5,
            depthMm: p.thicknessMm,
            face: 'face',
            kind: 'handle',
            label: 'Mâner 128mm (1)',
          },
          {
            xMm: hX + 64,
            yMm: hY,
            diameterMm: 5,
            depthMm: p.thicknessMm,
            face: 'face',
            kind: 'handle',
            label: 'Mâner 128mm (2)',
          },
        );
      }
    }

    // 4) Canale LED din decupaje → adăugate și ca frezări (grooves) pentru CNC
    for (const c of cutouts) {
      if (c.kind === 'led_channel') {
        grooves.push({
          x1Mm: c.xMm,
          y1Mm: c.yMm,
          x2Mm: c.xMm + c.widthMm,
          y2Mm: c.yMm,
          widthMm: c.heightMm,
          depthMm: c.depthMm ?? 8,
          label: `Canal LED ${c.widthMm}×${c.heightMm}×${c.depthMm ?? 8} mm`,
        });
      }
    }

    panels.push({
      partId: p.id,
      partName: p.name,
      lengthMm,
      widthMm,
      thicknessMm: p.thicknessMm,
      topSlopeMm: p.topSlopeMm ?? 0,
      holes,
      grooves,
      cutouts,
    });
  }

  return {
    panels,
    totalHoles: panels.reduce((s, p) => s + p.holes.length, 0),
    totalGrooves: panels.reduce((s, p) => s + p.grooves.length, 0),
    totalCutouts: panels.reduce((s, p) => s + p.cutouts.length, 0),
  };
}

/** Exportă o placă (sau întreg ansamblul aranjat în grilă) ca fișier CAD CNC DXF R12 (unități = mm) pe straturi standard. */
export function drillingMapToCncDxf(
  pieceName: string,
  map: AssemblyDrillingMap,
  singlePartId?: string,
): string {
  const targetPanels = singlePartId
    ? map.panels.filter((p) => p.partId === singlePartId)
    : map.panels;

  const layers = [
    { name: 'CONTUR', color: 7 },
    { name: 'GAURI_VERT', color: 1 },
    { name: 'GAURI_CANT', color: 5 },
    { name: 'CANAL_PFL', color: 3 },
    { name: 'DECUPAJE', color: 2 },
    { name: 'TEXT', color: 8 },
  ];

  const out: string[] = [
    '0',
    'SECTION',
    '2',
    'HEADER',
    '9',
    '$INSUNITS',
    '70',
    '4',
    '0',
    'ENDSEC',
    '0',
    'SECTION',
    '2',
    'TABLES',
    '0',
    'TABLE',
    '2',
    'LAYER',
    '70',
    String(layers.length),
  ];
  for (const l of layers) {
    out.push('0', 'LAYER', '2', l.name, '70', '0', '62', String(l.color), '6', 'CONTINUOUS');
  }
  out.push('0', 'ENDTAB', '0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES');

  const pushLine = (layer: string, x1: number, y1: number, x2: number, y2: number) => {
    out.push(
      '0',
      'LINE',
      '8',
      layer,
      '10',
      fmt(x1),
      '20',
      fmt(y1),
      '30',
      '0',
      '11',
      fmt(x2),
      '21',
      fmt(y2),
      '31',
      '0',
    );
  };
  const pushCircle = (layer: string, cx: number, cy: number, r: number) => {
    out.push('0', 'CIRCLE', '8', layer, '10', fmt(cx), '20', fmt(cy), '30', '0', '40', fmt(r));
  };
  const pushText = (layer: string, x: number, y: number, h: number, txt: string) => {
    const clean = ascii(txt);
    if (!clean) return;
    out.push(
      '0',
      'TEXT',
      '8',
      layer,
      '10',
      fmt(x),
      '20',
      fmt(y),
      '30',
      '0',
      '40',
      fmt(h),
      '1',
      clean,
    );
  };

  let offsetY = 0;
  for (const p of targetPanels) {
    const L = p.lengthMm;
    const W = p.widthMm;
    const y0 = offsetY;

    // Contur exterior (inclusiv tăiere oblică / trapezoidală dacă topSlopeMm != 0)
    const rightTopW = Math.max(50, W + p.topSlopeMm);
    pushLine('CONTUR', 0, y0, L, y0);
    pushLine('CONTUR', L, y0, L, y0 + rightTopW);
    pushLine('CONTUR', L, y0 + rightTopW, 0, y0 + W);
    pushLine('CONTUR', 0, y0 + W, 0, y0);

    pushText(
      'TEXT',
      15,
      y0 + W + 25,
      18,
      `${pieceName} | ${p.partName} (${L}x${W}x${p.thicknessMm}mm)`,
    );

    for (const h of p.holes) {
      const layer = h.face === 'face' ? 'GAURI_VERT' : 'GAURI_CANT';
      pushCircle(layer, h.xMm, y0 + h.yMm, h.diameterMm / 2);
    }

    for (const g of p.grooves) {
      const hw = g.widthMm / 2;
      pushLine('CANAL_PFL', g.x1Mm, y0 + g.y1Mm - hw, g.x2Mm, y0 + g.y2Mm - hw);
      pushLine('CANAL_PFL', g.x1Mm, y0 + g.y1Mm + hw, g.x2Mm, y0 + g.y2Mm + hw);
    }

    for (const c of p.cutouts) {
      if (c.kind === 'led_channel') continue;
      const cx0 = c.xMm;
      const cy0 = y0 + c.yMm;
      pushLine('DECUPAJE', cx0, cy0, cx0 + c.widthMm, cy0);
      pushLine('DECUPAJE', cx0 + c.widthMm, cy0, cx0 + c.widthMm, cy0 + c.heightMm);
      pushLine('DECUPAJE', cx0 + c.widthMm, cy0 + c.heightMm, cx0, cy0 + c.heightMm);
      pushLine('DECUPAJE', cx0, cy0 + c.heightMm, cx0, cy0);
    }

    offsetY += Math.max(W, rightTopW) + 140;
  }

  out.push('0', 'ENDSEC', '0', 'EOF');
  return `${out.join('\r\n')}\r\n`;
}
