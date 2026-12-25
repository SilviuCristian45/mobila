// Export CAD DXF 2D (ASCII R12 standard, unități = mm, Y inversat spre Nord) pe straturi separate:
// PERETI, CAMERE, GOLURI, MOBILIER, INSTALATII, COTE.
// 100% pur în `domain/` (fără biblioteci externe, fără React/DOM/Node).
import {
  analyzeGeometry,
  classifyInteriorWalls,
  wallFrame,
  type GeometryModel,
  type Pt,
} from '../geometry';
import { analyzeMepNetworks, classifyObjectLayer } from '../mep';
import { footprintOfObject } from '../placement';
import type { ProjectDocument } from '../schema';

const DXF_LAYERS = [
  { name: 'PERETI', color: 7 }, // Pereți exteriori (Alb/Negru)
  { name: 'PERETI_INTERIORI', color: 9 }, // Pereți interiori goi (Gri deschis)
  { name: 'CAMERE', color: 8 }, // Gri
  { name: 'GOLURI', color: 4 }, // Cyan
  { name: 'MOBILIER', color: 3 }, // Verde
  { name: 'INSTALATII', color: 2 }, // Galben/Portocaliu
  { name: 'COTE', color: 1 }, // Roșu
] as const;

const fmt = (n: number): string => (Math.round(n * 100) / 100).toString();
/** Convertește coordonatele 2D RoomCraft (Y în jos) în coordonate CAD (Y în sus). */
const cadY = (y: number): number => -y;

/** Elimină diacriticele / caracterele non-ASCII pentru compatibilitate maximă cu R12 DXF. */
function asciiText(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\x20-\x7E]/g, ' ')
    .trim();
}

function pushLine(out: string[], layer: string, a: Pt, b: Pt): void {
  out.push(
    '0',
    'LINE',
    '8',
    layer,
    '10',
    fmt(a.x),
    '20',
    fmt(cadY(a.y)),
    '30',
    '0',
    '11',
    fmt(b.x),
    '21',
    fmt(cadY(b.y)),
    '31',
    '0',
  );
}

function pushClosedPoly(out: string[], layer: string, pts: readonly Pt[]): void {
  if (pts.length < 2) return;
  for (let i = 0; i < pts.length; i++) {
    pushLine(out, layer, pts[i]!, pts[(i + 1) % pts.length]!);
  }
}

function pushText(out: string[], layer: string, p: Pt, heightMm: number, text: string): void {
  const clean = asciiText(text);
  if (!clean) return;
  out.push(
    '0',
    'TEXT',
    '8',
    layer,
    '10',
    fmt(p.x),
    '20',
    fmt(cadY(p.y)),
    '30',
    '0',
    '40',
    fmt(heightMm),
    '1',
    clean,
  );
}

/** Generează conținutul unui fișier `.dxf` (R12 ASCII, mm) pentru un nivel al proiectului. */
export function buildPlanDxf(
  doc: ProjectDocument,
  geometry: GeometryModel = analyzeGeometry(doc),
  levelId?: string,
): string {
  const targetLevel = levelId ?? Object.keys(doc.levels)[0] ?? '';
  const out: string[] = [];

  // HEADER (unități mm)
  out.push('0', 'SECTION', '2', 'HEADER', '9', '$INSUNITS', '70', '4', '0', 'ENDSEC');

  // TABLES -> LAYER
  out.push(
    '0',
    'SECTION',
    '2',
    'TABLES',
    '0',
    'TABLE',
    '2',
    'LAYER',
    '70',
    String(DXF_LAYERS.length),
  );
  for (const l of DXF_LAYERS) {
    out.push('0', 'LAYER', '2', l.name, '70', '0', '62', String(l.color), '6', 'CONTINUOUS');
  }
  out.push('0', 'ENDTAB', '0', 'ENDSEC');

  // ENTITIES
  out.push('0', 'SECTION', '2', 'ENTITIES');

  // 1) Pereți (separați pe straturi PERETI exteriori și PERETI_INTERIORI)
  const interiorWallIds = classifyInteriorWalls(doc, geometry);
  for (const w of Object.values(doc.walls)) {
    if (w.levelId !== targetLevel) continue;
    const fp = geometry.footprints.get(w.id);
    if (!fp) continue;
    pushClosedPoly(out, interiorWallIds.has(w.id) ? 'PERETI_INTERIORI' : 'PERETI', fp.polygon);
  }

  // 2) Goluri (uși / ferestre)
  for (const op of Object.values(doc.openings)) {
    const w = doc.walls[op.wallId];
    if (!w || w.levelId !== targetLevel) continue;
    const f = wallFrame(doc, w);
    const halfT = w.thicknessMm / 2;
    const s0 = op.offsetMm - op.widthMm / 2;
    const s1 = op.offsetMm + op.widthMm / 2;
    const pt = (s: number, n: number): Pt => ({
      x: f.start.x + f.d.x * s + f.nL.x * n,
      y: f.start.y + f.d.y * s + f.nL.y * n,
    });
    pushClosedPoly(out, 'GOLURI', [pt(s0, halfT), pt(s1, halfT), pt(s1, -halfT), pt(s0, -halfT)]);
  }

  // 3) Camere & cote laturi
  for (const r of geometry.rooms.values()) {
    const room = doc.rooms[r.roomId];
    if (!room || room.levelId !== targetLevel) continue;
    pushClosedPoly(out, 'CAMERE', r.polygon);
    const cx = r.polygon.reduce((a, p) => a + p.x, 0) / r.polygon.length;
    const cy = r.polygon.reduce((a, p) => a + p.y, 0) / r.polygon.length;
    const areaM2 = (r.areaMm2 / 1_000_000).toFixed(2);
    pushText(out, 'COTE', { x: cx - 250, y: cy }, 140, `${room.name} (${areaM2} m2)`);
    for (const e of r.edges) {
      pushText(
        out,
        'COTE',
        { x: (e.start.x + e.end.x) / 2, y: (e.start.y + e.end.y) / 2 },
        100,
        `${Math.round(e.lengthMm)}`,
      );
    }
  }

  // 4) Obiecte (Mobilier vs. Instalații)
  for (const o of Object.values(doc.objects)) {
    if (o.levelId !== targetLevel) continue;
    const item = doc.catalogSnapshot.items[o.catalogItemId];
    const layer = classifyObjectLayer(item);
    const dxfLayer =
      layer === 'electrical' || layer === 'thermal' || layer === 'hvac' || layer === 'plumbing'
        ? 'INSTALATII'
        : 'MOBILIER';
    pushClosedPoly(out, dxfLayer, footprintOfObject(o));
    const label = o.name?.trim() || item?.name.ro || o.catalogItemId;
    pushText(out, dxfLayer, o.position, 90, label);
  }

  // 5) Trasee MEP pe nivel
  const mep = analyzeMepNetworks(doc, geometry);
  for (const route of mep.routes) {
    if (route.levelId !== targetLevel) continue;
    for (let i = 0; i + 1 < route.points.length; i++) {
      pushLine(out, 'INSTALATII', route.points[i]!, route.points[i + 1]!);
    }
  }

  out.push('0', 'ENDSEC', '0', 'EOF');
  return `${out.join('\r\n')}\r\n`;
}
