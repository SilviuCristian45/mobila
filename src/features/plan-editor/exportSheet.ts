// Export planșă 2D cotată la scară (SVG / Print PDF) pe specialități: Arhitectură, Plan electric, Plan termic/sanitar, Mobilare.
import {
  analyzeMepNetworks,
  buildCarpentrySchedule,
  classifyInteriorWalls,
  classifyObjectLayer,
  sortedLevels,
  type GeometryModel,
  type ObjectLayer,
  type ProjectDocument,
  type Pt,
} from '@/domain';
import { formatAreaM2, formatLength } from '@/lib/format';

export type SheetDiscipline = 'architecture' | 'electrical' | 'thermal_plumbing' | 'furniture';

export type WallHatchPattern = 'none' | 'diagonal' | 'cross' | 'masonry';

export interface WallRenderOptions {
  hatchPattern: WallHatchPattern;
  hollowInteriorWalls: boolean;
}

export const WALL_HATCH_LABELS: Readonly<Record<WallHatchPattern, string>> = {
  none: 'Plin (standard)',
  diagonal: 'Hașură diagonală 45°',
  cross: 'Hașură încrucișată (beton)',
  masonry: 'Hașură zidărie',
};

export const DISCIPLINE_LABELS: Record<SheetDiscipline, string> = {
  architecture: 'Plan Arhitectură',
  electrical: 'Plan Instalații Electrice',
  thermal_plumbing: 'Plan Instalații Termice & Sanitare',
  furniture: 'Plan Mobilare & Amenajare',
};

const DISCIPLINE_LAYERS: Record<SheetDiscipline, ReadonlySet<ObjectLayer>> = {
  architecture: new Set(['architecture']),
  electrical: new Set(['architecture', 'electrical']),
  thermal_plumbing: new Set(['architecture', 'thermal', 'hvac', 'plumbing']),
  furniture: new Set(['architecture', 'furniture']),
};

const ROUTE_COLORS: Record<'electrical' | 'thermal' | 'hvac' | 'plumbing', string> = {
  electrical: '#d97706',
  thermal: '#dc2626',
  hvac: '#0284c7',
  plumbing: '#2563eb',
};

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function buildArchitecturalSheetSvg(
  doc: ProjectDocument,
  geometry: GeometryModel,
  opts: {
    levelId: string;
    discipline: SheetDiscipline;
    scale: 50 | 100;
    wallRender?: WallRenderOptions;
  },
): string {
  const { levelId, discipline, scale } = opts;
  const wallRender: WallRenderOptions = opts.wallRender ?? {
    hatchPattern: discipline === 'architecture' ? 'diagonal' : 'none',
    hollowInteriorWalls: discipline === 'architecture',
  };
  const interiorWallIds = classifyInteriorWalls(doc, geometry);
  const W = 1188; // A3 landscape proportions (420×297 mm)
  const H = 840;
  const pad = 42;
  const cartusH = 74;
  const drawW = W - pad * 2;
  const drawH = H - pad * 2 - cartusH - 12;

  const level = doc.levels[levelId];
  const rooms = [...geometry.rooms.values()].filter(
    (r) => doc.rooms[r.roomId]?.levelId === levelId,
  );
  const walls = Object.values(doc.walls).filter((w) => w.levelId === levelId);
  const layers = DISCIPLINE_LAYERS[discipline];
  const objects = Object.values(doc.objects).filter(
    (o) =>
      o.levelId === levelId &&
      layers.has(classifyObjectLayer(doc.catalogSnapshot.items[o.catalogItemId])),
  );

  const pts: Pt[] = [];
  for (const w of walls) {
    const fp = geometry.footprints.get(w.id);
    if (fp) pts.push(...fp.polygon);
  }
  for (const o of objects) {
    pts.push(
      { x: o.position.x - o.size.widthMm / 2, y: o.position.y - o.size.depthMm / 2 },
      { x: o.position.x + o.size.widthMm / 2, y: o.position.y + o.size.depthMm / 2 },
    );
  }

  let minX = 0,
    minY = 0,
    maxX = 6000,
    maxY = 4000;
  if (pts.length > 0) {
    minX = Math.min(...pts.map((p) => p.x)) - 400;
    maxX = Math.max(...pts.map((p) => p.x)) + 400;
    minY = Math.min(...pts.map((p) => p.y)) - 400;
    maxY = Math.max(...pts.map((p) => p.y)) + 400;
  }
  const spanX = Math.max(1000, maxX - minX);
  const spanY = Math.max(1000, maxY - minY);
  const fitK = Math.min(drawW / spanX, drawH / spanY);
  const ox = pad + (drawW - spanX * fitK) / 2 - minX * fitK;
  const oy = pad + (drawH - spanY * fitK) / 2 - minY * fitK;
  const tx = (x: number) => (x * fitK + ox).toFixed(1);
  const ty = (y: number) => (y * fitK + oy).toFixed(1);
  const polyPts = (arr: readonly Pt[]) => arr.map((p) => `${tx(p.x)},${ty(p.y)}`).join(' ');

  const unit = doc.settings.displayUnit;
  const totalAreaMm2 = rooms.reduce((a, r) => a + r.areaMm2, 0);

  const parts: string[] = [];
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" style="background:#ffffff;font-family:system-ui,-apple-system,sans-serif">`,
  );
  // Definiții hașuri arhitecturale pentru planul de construcție
  parts.push(
    `<defs>` +
      `<pattern id="sheet-hatch-diagonal" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">` +
      `<rect width="8" height="8" fill="#f5f5f4"/>` +
      `<line x1="0" y1="0" x2="0" y2="8" stroke="#292524" stroke-width="1.2"/>` +
      `</pattern>` +
      `<pattern id="sheet-hatch-cross" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">` +
      `<rect width="8" height="8" fill="#f5f5f4"/>` +
      `<line x1="0" y1="0" x2="0" y2="8" stroke="#292524" stroke-width="1"/>` +
      `<line x1="0" y1="0" x2="8" y2="0" stroke="#44403c" stroke-width="0.9"/>` +
      `</pattern>` +
      `<pattern id="sheet-hatch-masonry" width="14" height="8" patternUnits="userSpaceOnUse">` +
      `<rect width="14" height="8" fill="#f5f5f4"/>` +
      `<path d="M 0 0 L 14 0 M 0 4 L 14 4 M 7 0 L 7 4 M 0 4 L 0 8 M 14 4 L 14 8" fill="none" stroke="#292524" stroke-width="0.9"/>` +
      `</pattern>` +
      `</defs>`,
  );
  // Chenar exterior planșă
  parts.push(
    `<rect x="14" y="14" width="${W - 28}" height="${H - 28}" fill="#ffffff" stroke="#1c1917" stroke-width="2"/>`,
  );
  parts.push(
    `<rect x="20" y="20" width="${W - 40}" height="${H - 40}" fill="none" stroke="#78716c" stroke-width="0.8"/>`,
  );

  // Săgeată Nord sus dreapta
  parts.push(
    `<g transform="translate(${W - 64}, 58)"><circle cx="0" cy="0" r="18" fill="#ffffff" stroke="#44403c" stroke-width="1"/><polygon points="0,-13 5,6 0,2 -5,6" fill="#0f766e"/><text x="0" y="-21" text-anchor="middle" font-size="11" font-weight="700" fill="#1c1917">N</text></g>`,
  );

  // Camere + etichete + cote laturi
  for (const r of rooms) {
    const room = doc.rooms[r.roomId]!;
    parts.push(
      `<polygon points="${polyPts(r.polygon)}" fill="#f5f5f4" stroke="#d6d3d1" stroke-width="0.7"/>`,
    );
    const cx = r.polygon.reduce((a, p) => a + p.x, 0) / r.polygon.length;
    const cy = r.polygon.reduce((a, p) => a + p.y, 0) / r.polygon.length;
    parts.push(
      `<text x="${tx(cx)}" y="${(cy * fitK + oy - 4).toFixed(1)}" text-anchor="middle" font-size="11" font-weight="600" fill="#1c1917">${esc(room.name)}</text>`,
    );
    parts.push(
      `<text x="${tx(cx)}" y="${(cy * fitK + oy + 10).toFixed(1)}" text-anchor="middle" font-size="9.5" fill="#57534e">${esc(formatAreaM2(r.areaMm2))}</text>`,
    );
    for (const e of r.edges) {
      const mx = (e.start.x + e.end.x) / 2;
      const my = (e.start.y + e.end.y) / 2;
      parts.push(
        `<text x="${tx(mx)}" y="${ty(my)}" text-anchor="middle" font-size="8.5" fill="#44403c" stroke="#ffffff" stroke-width="2.5" paint-order="stroke">${esc(formatLength(e.lengthMm, unit))}</text>`,
      );
    }
  }

  // Pereți (exteriori cu hașură opțională, interiori goi dacă este activat)
  const extFill =
    wallRender.hatchPattern === 'none' ? '#44403c' : `url(#sheet-hatch-${wallRender.hatchPattern})`;
  for (const w of walls) {
    const fp = geometry.footprints.get(w.id);
    if (!fp) continue;
    const isInterior = interiorWallIds.has(w.id);
    const fill = isInterior && wallRender.hollowInteriorWalls ? '#ffffff' : extFill;
    const strokeW = isInterior && wallRender.hollowInteriorWalls ? '1.4' : '1.2';
    parts.push(
      `<polygon points="${polyPts(fp.polygon)}" fill="${fill}" stroke="#1c1917" stroke-width="${strokeW}" stroke-linejoin="round"/>`,
    );
  }

  // Lanțuri de cote exterioare arhitecturale + Axe structurale (A, B, C / 1, 2, 3) pe planșa de Arhitectură
  if (discipline === 'architecture' && walls.length > 0) {
    const xsSet = new Set<number>();
    const ysSet = new Set<number>();
    for (const w of walls) {
      const a = doc.nodes[w.startNodeId];
      const b = doc.nodes[w.endNodeId];
      if (!a || !b) continue;
      xsSet.add(Math.round(a.x / 50) * 50);
      xsSet.add(Math.round(b.x / 50) * 50);
      ysSet.add(Math.round(a.y / 50) * 50);
      ysSet.add(Math.round(b.y / 50) * 50);
    }
    const xs = [...xsSet].sort((a, b) => a - b);
    const ys = [...ysSet].sort((a, b) => a - b);
    if (xs.length >= 2 && ys.length >= 2) {
      const x0 = xs[0]!;
      const x1 = xs[xs.length - 1]!;
      const y0 = ys[0]!;
      const y1 = ys[ys.length - 1]!;
      const topY1 = y0 - 220;
      const topY2 = y0 - 420;
      const leftX1 = x0 - 220;
      const leftX2 = x0 - 420;

      // Linie cote parțiale sus (axe) + bule A, B, C
      for (let i = 0; i < xs.length; i++) {
        const ax = xs[i]!;
        const letter = String.fromCharCode(65 + (i % 26));
        parts.push(
          `<line x1="${tx(ax)}" y1="${ty(y0)}" x2="${tx(ax)}" y2="${ty(topY2 - 80)}" stroke="#a8a29e" stroke-width="0.6" stroke-dasharray="4 3"/>`,
          `<circle cx="${tx(ax)}" cy="${ty(topY2 - 140)}" r="9" fill="#ffffff" stroke="#1c1917" stroke-width="1"/>`,
          `<text x="${tx(ax)}" y="${(Number(ty(topY2 - 140)) + 3).toFixed(1)}" text-anchor="middle" font-size="8.5" font-weight="700" fill="#1c1917">${letter}</text>`,
        );
        if (i + 1 < xs.length) {
          const nextX = xs[i + 1]!;
          const segLen = nextX - ax;
          if (segLen >= 200) {
            parts.push(
              `<line x1="${tx(ax)}" y1="${ty(topY1)}" x2="${tx(nextX)}" y2="${ty(topY1)}" stroke="#44403c" stroke-width="0.8"/>`,
              `<text x="${tx((ax + nextX) / 2)}" y="${(Number(ty(topY1)) - 4).toFixed(1)}" text-anchor="middle" font-size="8" fill="#1c1917">${esc(formatLength(segLen, unit))}</text>`,
            );
          }
        }
      }
      // Cotă totală orizontală sus
      parts.push(
        `<line x1="${tx(x0)}" y1="${ty(topY2)}" x2="${tx(x1)}" y2="${ty(topY2)}" stroke="#1c1917" stroke-width="1"/>`,
        `<text x="${tx((x0 + x1) / 2)}" y="${(Number(ty(topY2)) - 4).toFixed(1)}" text-anchor="middle" font-size="9" font-weight="700" fill="#1c1917">${esc(formatLength(x1 - x0, unit))}</text>`,
      );

      // Axe numerice stânga (1, 2, 3) + cotă totală verticală
      for (let i = 0; i < ys.length; i++) {
        const ay = ys[i]!;
        parts.push(
          `<line x1="${tx(x0)}" y1="${ty(ay)}" x2="${tx(leftX2 - 80)}" y2="${ty(ay)}" stroke="#a8a29e" stroke-width="0.6" stroke-dasharray="4 3"/>`,
          `<circle cx="${tx(leftX2 - 140)}" cy="${ty(ay)}" r="9" fill="#ffffff" stroke="#1c1917" stroke-width="1"/>`,
          `<text x="${tx(leftX2 - 140)}" y="${(Number(ty(ay)) + 3).toFixed(1)}" text-anchor="middle" font-size="8.5" font-weight="700" fill="#1c1917">${i + 1}</text>`,
        );
        if (i + 1 < ys.length) {
          const nextY = ys[i + 1]!;
          const segLen = nextY - ay;
          if (segLen >= 200) {
            parts.push(
              `<line x1="${tx(leftX1)}" y1="${ty(ay)}" x2="${tx(leftX1)}" y2="${ty(nextY)}" stroke="#44403c" stroke-width="0.8"/>`,
              `<text x="${(Number(tx(leftX1)) - 6).toFixed(1)}" y="${ty((ay + nextY) / 2)}" text-anchor="end" font-size="8" fill="#1c1917">${esc(formatLength(segLen, unit))}</text>`,
            );
          }
        }
      }
      parts.push(
        `<line x1="${tx(leftX2)}" y1="${ty(y0)}" x2="${tx(leftX2)}" y2="${ty(y1)}" stroke="#1c1917" stroke-width="1"/>`,
        `<text x="${(Number(tx(leftX2)) - 6).toFixed(1)}" y="${ty((y0 + y1) / 2)}" text-anchor="end" font-size="9" font-weight="700" fill="#1c1917">${esc(formatLength(y1 - y0, unit))}</text>`,
      );
    }

    // Mini Tablou de Tâmplărie în colțul din dreapta-jos deasupra cartușului
    const schedule = buildCarpentrySchedule(doc, levelId);
    if (schedule.length > 0) {
      const tblW = 240;
      const rowH = 15;
      const tblH = 22 + Math.min(8, schedule.length) * rowH;
      const tblX = W - 28 - tblW;
      const tblY = H - 28 - cartusH - tblH - 8;
      parts.push(
        `<rect x="${tblX}" y="${tblY}" width="${tblW}" height="${tblH}" fill="#ffffff" fill-opacity="0.95" stroke="#1c1917" stroke-width="1"/>`,
        `<text x="${tblX + 8}" y="${tblY + 14}" font-size="9" font-weight="700" fill="#1c1917">TABLOU TÂMPLĂRIE (L×H / Parapet)</text>`,
      );
      schedule.slice(0, 8).forEach((row, idx) => {
        const ry = tblY + 28 + idx * rowH;
        parts.push(
          `<text x="${tblX + 8}" y="${ry}" font-size="8.5" font-weight="700" fill="#0f766e">${esc(row.code)}</text>`,
          `<text x="${tblX + 36}" y="${ry}" font-size="8.5" fill="#1c1917">${row.widthMm}×${row.heightMm} mm (h=${row.sillMm})</text>`,
          `<text x="${tblX + tblW - 8}" y="${ry}" text-anchor="end" font-size="8.5" font-weight="600" fill="#44403c">${row.qty} buc</text>`,
        );
      });
    }
  }

  // Obiecte filtrate pe specialitate
  for (const o of objects) {
    const item = doc.catalogSnapshot.items[o.catalogItemId];
    const label = o.name ?? item?.name.ro ?? o.catalogItemId;
    const ow = (o.size.widthMm * fitK).toFixed(1);
    const od = (o.size.depthMm * fitK).toFixed(1);
    const hw = ((o.size.widthMm * fitK) / 2).toFixed(1);
    const hd = ((o.size.depthMm * fitK) / 2).toFixed(1);
    parts.push(
      `<g transform="translate(${tx(o.position.x)},${ty(o.position.y)}) rotate(${o.rotationDeg})">` +
        `<rect x="-${hw}" y="-${hd}" width="${ow}" height="${od}" fill="#fef3c7" fill-opacity="0.7" stroke="#57534e" stroke-width="1"/>` +
        `<text x="0" y="3" text-anchor="middle" font-size="8" fill="#1c1917" transform="rotate(${-o.rotationDeg})">${esc(label.slice(0, 22))}</text>` +
        `</g>`,
    );
  }

  // Trasee MEP pentru planșele de instalații
  if (discipline === 'electrical' || discipline === 'thermal_plumbing') {
    const mep = analyzeMepNetworks(doc, geometry);
    const allowedKinds =
      discipline === 'electrical' ? ['electrical'] : ['thermal', 'hvac', 'plumbing'];
    for (const rt of mep.routes) {
      if (rt.levelId !== levelId || !allowedKinds.includes(rt.kind)) continue;
      parts.push(
        `<polyline points="${polyPts(rt.points)}" fill="none" stroke="${ROUTE_COLORS[rt.kind]}" stroke-width="2" ${rt.kind === 'electrical' ? 'stroke-dasharray="6 4"' : ''}/>`,
      );
    }
  }

  // Cartuș arhitectural jos
  const cy0 = H - 20 - cartusH;
  parts.push(
    `<rect x="20" y="${cy0}" width="${W - 40}" height="${cartusH}" fill="#fafaf9" stroke="#1c1917" stroke-width="1.2"/>`,
  );
  parts.push(
    `<text x="36" y="${cy0 + 26}" font-size="15" font-weight="700" fill="#1c1917">${esc(doc.name)} — ${esc(DISCIPLINE_LABELS[discipline])}</text>`,
  );
  parts.push(
    `<text x="36" y="${cy0 + 48}" font-size="11" fill="#57534e">Nivel: ${esc(level?.name ?? levelId)} · Suprafață utilă: ${esc(formatAreaM2(totalAreaMm2))} · Scara de referință 1:${scale} · Generat cu RoomCraft</text>`,
  );
  parts.push(
    `<text x="${W - 36}" y="${cy0 + 48}" text-anchor="end" font-size="11" fill="#57534e">${esc(new Date().toISOString().slice(0, 10))}</text>`,
  );
  parts.push('</svg>');
  return parts.join('\n');
}

/** Generează o Secțiune Verticală 2D cotată (Secțiunea A–A') pe toate nivelurile clădirii (fundație, plăci, cote ±0.00, acoperiș). */
export function buildVerticalSectionSvg(doc: ProjectDocument, geometry: GeometryModel): string {
  const W = 1188;
  const H = 640;
  const levels = sortedLevels(doc);
  const allNodes = Object.values(doc.nodes);
  const minX = allNodes.length > 0 ? Math.min(...allNodes.map((n) => n.x)) : 0;
  const maxX = allNodes.length > 0 ? Math.max(...allNodes.map((n) => n.x)) : 8000;
  const spanX = Math.max(2000, maxX - minX);

  const minElev = levels.length > 0 ? Math.min(...levels.map((l) => l.elevationMm)) - 400 : -400;
  const maxElev =
    levels.length > 0
      ? Math.max(...levels.map((l) => l.elevationMm + l.ceilingHeightMm)) + 1200
      : 4200;
  const spanY = Math.max(3000, maxElev - minElev);

  const pad = 70;
  const drawW = W - pad * 2;
  const drawH = H - pad * 2 - 50;
  const k = Math.min(drawW / spanX, drawH / spanY);
  const ox = pad + (drawW - spanX * k) / 2 - minX * k;
  const oy = pad + drawH + minElev * k;
  const sx = (xMm: number) => (xMm * k + ox).toFixed(1);
  const sy = (zMm: number) => (oy - zMm * k).toFixed(1);
  const slabT = 180;

  const out: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" style="background:#ffffff;font-family:system-ui,-apple-system,sans-serif">`,
    `<defs><pattern id="sec-concrete" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="8" height="8" fill="#e7e5e4"/><line x1="0" y1="0" x2="0" y2="8" stroke="#44403c" stroke-width="1"/></pattern></defs>`,
    `<rect x="14" y="14" width="${W - 28}" height="${H - 28}" fill="#ffffff" stroke="#1c1917" stroke-width="1.8"/>`,
    `<text x="34" y="42" font-size="15" font-weight="700" fill="#1c1917">SECȚIUNE VERTICALĂ A–A' — ${esc(doc.name)}</text>`,
    // Linia terenului / cota ±0.00
    `<line x1="34" y1="${sy(0)}" x2="${W - 34}" y2="${sy(0)}" stroke="#0f766e" stroke-width="1" stroke-dasharray="6 4"/>`,
    `<text x="${W - 40}" y="${(Number(sy(0)) - 5).toFixed(1)}" text-anchor="end" font-size="10" font-weight="700" fill="#0f766e">±0.00 m (CTA)</text>`,
  ];

  const interiorWalls = classifyInteriorWalls(doc, geometry);

  for (const lvl of levels) {
    const yFloor = lvl.elevationMm;
    const yCeil = lvl.elevationMm + lvl.ceilingHeightMm;
    // Placa de beton armat sub nivel
    out.push(
      `<rect x="${sx(minX - 150)}" y="${sy(yFloor)}" width="${((spanX + 300) * k).toFixed(1)}" height="${(slabT * k).toFixed(1)}" fill="url(#sec-concrete)" stroke="#1c1917" stroke-width="1.2"/>`,
    );
    // Pereți tăiați pe nivel
    const lvlWalls = Object.values(doc.walls).filter((w) => w.levelId === lvl.id);
    for (const w of lvlWalls) {
      const a = doc.nodes[w.startNodeId];
      const b = doc.nodes[w.endNodeId];
      if (!a || !b) continue;
      // Arătăm pereții preponderent perpendiculari pe planul secțiunii (verticali în 2D)
      if (Math.abs(b.x - a.x) < Math.abs(b.y - a.y)) {
        const wx = (a.x + b.x) / 2 - w.thicknessMm / 2;
        const isInt = interiorWalls.has(w.id);
        out.push(
          `<rect x="${sx(wx)}" y="${sy(yCeil)}" width="${Math.max(4, w.thicknessMm * k).toFixed(1)}" height="${(w.heightMm * k).toFixed(1)}" fill="${isInt ? '#ffffff' : 'url(#sec-concrete)'}" stroke="#1c1917" stroke-width="1.2"/>`,
        );
      }
    }
    // Etichetă nivel & cotă elevație
    const elevM = (yFloor / 1000).toFixed(2);
    out.push(
      `<text x="40" y="${(Number(sy(yFloor)) - 6).toFixed(1)}" font-size="10" font-weight="700" fill="#1c1917">${esc(lvl.name)} (${yFloor >= 0 ? '+' : ''}${elevM} m) · H=${lvl.ceilingHeightMm} mm</text>`,
    );
  }

  // Placa superioară / acoperiș simplu
  if (levels.length > 0) {
    const topLvl = levels[levels.length - 1]!;
    const yTop = topLvl.elevationMm + topLvl.ceilingHeightMm;
    out.push(
      `<rect x="${sx(minX - 250)}" y="${sy(yTop + slabT)}" width="${((spanX + 500) * k).toFixed(1)}" height="${(slabT * k).toFixed(1)}" fill="url(#sec-concrete)" stroke="#1c1917" stroke-width="1.4"/>`,
      `<polygon points="${sx(minX - 350)},${sy(yTop + slabT)} ${sx((minX + maxX) / 2)},${sy(yTop + slabT + 900)} ${sx(maxX + 350)},${sy(yTop + slabT)}" fill="#f5f5f4" stroke="#1c1917" stroke-width="1.4"/>`,
    );
  }

  out.push(
    `<text x="34" y="${H - 26}" font-size="10" fill="#57534e">Deschidere totală: ${Math.round(spanX)} mm · Niveluri: ${levels.length} · Generat cu RoomCraft</text>`,
    '</svg>',
  );
  return out.join('\n');
}
