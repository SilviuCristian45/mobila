// Vedere de perete 2D cotată (Elevație / Desfășurare de perete) pentru DIY & șantier.
// Proiectează pe un perete și o față (`left` / `right`) golurile (uși/ferestre), finisajele (benzi + stereotomie plăci)
// și obiectele atașate/apropiate cu cote exacte de la marginea stângă și de la pardoseală.
// 100% pur: fără React, DOM, Three sau Node.
import { analyzeGeometry, dot, sub, wallFrame, type GeometryModel } from '../geometry';
import type { ProjectDocument, WallSide } from '../schema';

export interface ElevationOpening {
  id: string;
  type: 'door' | 'window';
  xStartMm: number;
  xEndMm: number;
  widthMm: number;
  sillHeightMm: number;
  heightMm: number;
}

export interface ElevationBand {
  id: string;
  finishName: string;
  colorHex: string;
  fromHeightMm: number;
  toHeightMm: number;
  tileWidthMm?: number;
  tileHeightMm?: number;
  groutMm?: number;
}

export interface ElevationObject {
  id: string;
  name: string;
  catalogItemId: string;
  /** Distanța de la marginea stângă a elevației până la marginea stângă a obiectului (mm). */
  xStartMm: number;
  /** Centrul pe axa peretelui (mm). */
  xCenterMm: number;
  widthMm: number;
  /** Cota de jos față de podea (mm). */
  yBottomMm: number;
  heightMm: number;
  /** Distanța perpendiculară de la fața peretelui (mm). */
  distanceFromFaceMm: number;
  colorHex: string;
  isElectrical: boolean;
}

export interface WallElevation {
  wallId: string;
  levelId: string;
  levelName: string;
  side: WallSide;
  roomName: string | null;
  lengthMm: number;
  heightMm: number;
  thicknessMm: number;
  openings: ElevationOpening[];
  bands: ElevationBand[];
  objects: ElevationObject[];
}

/**
 * Construiește modelul de elevație 2D (vedere frontală) pentru o față a unui perete.
 * Privitorul stă în fața feței `side` și privește perpendicular spre perete:
 * - pentru `side === 'left'`: stânga elevației este nodul `start`, dreapta este `end` (`s` de la 0 la L).
 * - pentru `side === 'right'`: stânga elevației este nodul `end`, dreapta este `start` (`L - s`).
 */
export function buildWallElevation(
  doc: ProjectDocument,
  geometry: GeometryModel,
  wallId: string,
  side: WallSide,
  maxProximityMm = 900,
): WallElevation | null {
  const wall = doc.walls[wallId];
  if (!wall) return null;
  const f = wallFrame(doc, wall);
  const L = Math.round(f.length);
  const H = wall.heightMm;
  const halfT = wall.thicknessMm / 2;

  // Normala spre privitor (în afara feței selectate)
  const nOut = side === 'left' ? f.nL : { x: -f.nL.x, y: -f.nL.y };
  const mapS = (s: number) => (side === 'left' ? s : L - s);

  // Camera care conține această față (dacă există)
  let roomName: string | null = null;
  for (const r of geometry.rooms.values()) {
    if (r.edges.some((e) => e.wallId === wallId && e.side === side)) {
      roomName = doc.rooms[r.roomId]?.name ?? null;
      break;
    }
  }

  // Goluri pe perete
  const openings: ElevationOpening[] = Object.values(doc.openings)
    .filter((o) => o.wallId === wallId)
    .map((o) => {
      const a = mapS(o.offsetMm - o.widthMm / 2);
      const b = mapS(o.offsetMm + o.widthMm / 2);
      const xStartMm = Math.max(0, Math.round(Math.min(a, b)));
      const xEndMm = Math.min(L, Math.round(Math.max(a, b)));
      return {
        id: o.id,
        type: o.type,
        xStartMm,
        xEndMm,
        widthMm: o.widthMm,
        sillHeightMm: o.sillHeightMm,
        heightMm: o.heightMm,
      };
    })
    .sort((a, b) => a.xStartMm - b.xStartMm);

  // Benzi de finisaj pe fața selectată
  const bands: ElevationBand[] = Object.values(doc.finishAssignments)
    .filter(
      (a) => a.target.kind === 'wallSide' && a.target.wallId === wallId && a.target.side === side,
    )
    .map((a) => {
      const finish = doc.catalogSnapshot.finishes[a.finishId];
      const from = a.fromHeightMm ?? 0;
      const to = Math.min(H, from + (a.coveredHeightMm ?? H - from));
      return {
        id: a.id,
        finishName: finish?.name.ro ?? a.finishId,
        colorHex: a.look?.colorHex ?? finish?.appearance.baseColorHex ?? '#f5f5f4',
        fromHeightMm: from,
        toHeightMm: to,
        ...(finish?.tile
          ? {
              tileWidthMm: finish.tile.pieceWidthMm,
              tileHeightMm: finish.tile.pieceHeightMm,
              groutMm: finish.tile.groutMm,
            }
          : {}),
      };
    })
    .filter((b) => b.toHeightMm > b.fromHeightMm)
    .sort((a, b) => a.fromHeightMm - b.fromHeightMm);

  // Obiecte de pe același nivel aflate pe partea `side` a peretelui, în raza `maxProximityMm`
  const objects: ElevationObject[] = [];
  for (const o of Object.values(doc.objects)) {
    if (o.levelId !== wall.levelId) continue;
    const item = doc.catalogSnapshot.items[o.catalogItemId];
    if (item?.category.startsWith('exterior-') || item?.recipe.id === 'roof') continue;
    const rel = sub(o.position, f.start);
    const sAxis = dot(rel, f.d);
    const nDist = dot(rel, nOut);
    if (nDist < 0) continue; // pe partea opusă a peretelui
    const distToFace = nDist - halfT - Math.min(o.size.widthMm, o.size.depthMm) / 2;
    if (distToFace > maxProximityMm) continue;
    if (
      sAxis + Math.max(o.size.widthMm, o.size.depthMm) / 2 < 0 ||
      sAxis - Math.max(o.size.widthMm, o.size.depthMm) / 2 > L
    ) {
      continue;
    }

    // Lățimea proiectată de-a lungul peretelui (aproximată din orientare)
    const wallAngleRad = Math.atan2(f.d.y, f.d.x);
    const objAngleRad = (o.rotationDeg * Math.PI) / 180;
    const diff = objAngleRad - wallAngleRad;
    const projWidth = Math.round(
      Math.abs(o.size.widthMm * Math.cos(diff)) + Math.abs(o.size.depthMm * Math.sin(diff)),
    );
    const xCenterMm = Math.round(mapS(sAxis));
    const xStartMm = Math.round(xCenterMm - projWidth / 2);

    objects.push({
      id: o.id,
      name: o.name?.trim() || item?.name.ro || o.catalogItemId,
      catalogItemId: o.catalogItemId,
      xStartMm,
      xCenterMm,
      widthMm: Math.max(40, projWidth),
      yBottomMm: o.elevationMm,
      heightMm: o.size.heightMm,
      distanceFromFaceMm: Math.max(0, Math.round(distToFace)),
      colorHex: o.colorHex ?? item?.defaultColorHex ?? '#cbd5e1',
      isElectrical: o.catalogItemId.startsWith('elec.'),
    });
  }
  objects.sort((a, b) => a.xCenterMm - b.xCenterMm || a.yBottomMm - b.yBottomMm);

  return {
    wallId,
    levelId: wall.levelId,
    levelName: doc.levels[wall.levelId]?.name ?? wall.levelId,
    side,
    roomName,
    lengthMm: L,
    heightMm: H,
    thicknessMm: wall.thicknessMm,
    openings,
    bands,
    objects,
  };
}

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Generează SVG cotat gata de vizualizare/printare pentru elevația unui perete. */
export function wallElevationToSvg(
  el: WallElevation,
  opts: { showTiles?: boolean; showDimensions?: boolean } = {},
): string {
  const showTiles = opts.showTiles ?? true;
  const showDims = opts.showDimensions ?? true;

  const W = 960;
  const H = 560;
  const padL = 78;
  const padR = 54;
  const padT = 62;
  const padB = 90;
  const drawW = W - padL - padR;
  const drawH = H - padT - padB;

  const scale = Math.min(drawW / Math.max(500, el.lengthMm), drawH / Math.max(500, el.heightMm));
  const wallPxW = el.lengthMm * scale;
  const wallPxH = el.heightMm * scale;
  const ox = padL + (drawW - wallPxW) / 2;
  const oy = padT + (drawH - wallPxH) / 2;

  const sx = (mm: number) => (ox + mm * scale).toFixed(1);
  const sy = (mmFromFloor: number) => (oy + wallPxH - mmFromFloor * scale).toFixed(1);
  const sw = (mm: number) => Math.max(1, mm * scale).toFixed(1);

  const out: string[] = [];
  out.push(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" style="background:#ffffff;font-family:system-ui,-apple-system,sans-serif">`,
  );

  // Titlu
  const sideLabel = el.side === 'left' ? 'Fața stângă' : 'Fața dreaptă';
  const title = `Elevație perete${el.roomName ? ` — ${el.roomName}` : ''} (${el.levelName} · ${sideLabel})`;
  out.push(
    `<text x="${padL}" y="26" font-size="14" font-weight="700" fill="#1c1917">${esc(title)}</text>`,
  );
  out.push(
    `<text x="${padL}" y="43" font-size="10.5" fill="#57534e">Dimensiuni perete: ${el.lengthMm} × ${el.heightMm} mm (grosime ${el.thicknessMm} mm) · Cote în mm față de marginea stângă și pardoseală (0)</text>`,
  );

  // Fundal perete
  out.push(
    `<rect x="${ox.toFixed(1)}" y="${oy.toFixed(1)}" width="${wallPxW.toFixed(1)}" height="${wallPxH.toFixed(1)}" fill="#fafaf9" stroke="#292524" stroke-width="2"/>`,
  );

  // Benzi de finisaj + stereotomie plăci
  for (const b of el.bands) {
    const bx = ox;
    const by = oy + wallPxH - b.toHeightMm * scale;
    const bh = (b.toHeightMm - b.fromHeightMm) * scale;
    out.push(
      `<rect x="${bx.toFixed(1)}" y="${by.toFixed(1)}" width="${wallPxW.toFixed(1)}" height="${bh.toFixed(1)}" fill="${esc(b.colorHex)}" fill-opacity="0.38" stroke="#a8a29e" stroke-width="0.6"/>`,
    );
    if (showTiles && b.tileWidthMm && b.tileHeightMm) {
      const stepX = b.tileWidthMm + (b.groutMm ?? 2);
      const stepY = b.tileHeightMm + (b.groutMm ?? 2);
      for (let x = stepX; x < el.lengthMm; x += stepX) {
        out.push(
          `<line x1="${sx(x)}" y1="${sy(b.fromHeightMm)}" x2="${sx(x)}" y2="${sy(b.toHeightMm)}" stroke="#78716c" stroke-opacity="0.35" stroke-width="0.6"/>`,
        );
      }
      for (let y = b.fromHeightMm + stepY; y < b.toHeightMm; y += stepY) {
        out.push(
          `<line x1="${sx(0)}" y1="${sy(y)}" x2="${sx(el.lengthMm)}" y2="${sy(y)}" stroke="#78716c" stroke-opacity="0.35" stroke-width="0.6"/>`,
        );
      }
    }
  }

  // Goluri (uși / ferestre)
  for (const op of el.openings) {
    const x = sx(op.xStartMm);
    const y = sy(op.sillHeightMm + op.heightMm);
    const w = sw(op.widthMm);
    const h = sw(op.heightMm);
    const fill = op.type === 'window' ? '#e0f2fe' : '#fef3c7';
    const stroke = op.type === 'window' ? '#0284c7' : '#b45309';
    out.push(
      `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" stroke="${stroke}" stroke-width="1.6"/>`,
    );
    out.push(
      `<text x="${sx(op.xStartMm + op.widthMm / 2)}" y="${sy(op.sillHeightMm + op.heightMm / 2)}" text-anchor="middle" font-size="10" font-weight="600" fill="${stroke}">${op.type === 'window' ? 'Fereastră' : 'Ușă'} ${op.widthMm}×${op.heightMm}</text>`,
    );
    if (showDims && op.sillHeightMm > 0) {
      out.push(
        `<text x="${sx(op.xStartMm + op.widthMm / 2)}" y="${sy(op.sillHeightMm / 2)}" text-anchor="middle" font-size="9" fill="#0369a1">Parapet ${op.sillHeightMm} mm</text>`,
      );
    }
  }

  // Obiecte proiectate pe perete
  for (const o of el.objects) {
    const rx = Math.max(0, o.xStartMm);
    const rw = Math.min(el.lengthMm - rx, o.widthMm);
    if (rw <= 0) continue;
    const x = sx(rx);
    const y = sy(o.yBottomMm + o.heightMm);
    const w = sw(rw);
    const h = sw(o.heightMm);
    const stroke = o.isElectrical ? '#d97706' : '#0f766e';
    const fill = o.isElectrical ? '#fef3c7' : o.colorHex;
    out.push(
      `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${esc(fill)}" fill-opacity="${o.isElectrical ? '0.95' : '0.45'}" stroke="${stroke}" stroke-width="${o.isElectrical ? '1.8' : '1.2'}" rx="2"/>`,
    );
    const cx = sx(o.xCenterMm);
    const cy = sy(o.yBottomMm + o.heightMm / 2);
    out.push(
      `<text x="${cx}" y="${cy}" text-anchor="middle" dominant-baseline="middle" font-size="9" font-weight="600" fill="#1c1917" stroke="#ffffff" stroke-width="2.5" paint-order="stroke">${esc(o.name)}</text>`,
    );
    if (showDims) {
      // Cota X (de la stânga) și H (față de podea)
      const hNote = `X:${o.xCenterMm} · H:${o.yBottomMm}`;
      out.push(
        `<text x="${cx}" y="${(Number(cy) + 12).toFixed(1)}" text-anchor="middle" font-size="8" fill="#0f766e" stroke="#ffffff" stroke-width="2" paint-order="stroke">${hNote}</text>`,
      );
    }
  }

  // Linia pardoselii (cota 0)
  out.push(
    `<line x1="${(ox - 18).toFixed(1)}" y1="${(oy + wallPxH).toFixed(1)}" x2="${(ox + wallPxW + 18).toFixed(1)}" y2="${(oy + wallPxH).toFixed(1)}" stroke="#1c1917" stroke-width="2"/>`,
  );
  out.push(
    `<text x="${(ox - 22).toFixed(1)}" y="${(oy + wallPxH + 3).toFixed(1)}" text-anchor="end" font-size="9" font-weight="600" fill="#44403c">0 mm</text>`,
  );

  // Cotă orizontală totală jos + cotă verticală stânga
  if (showDims) {
    const dimY = oy + wallPxH + 28;
    out.push(
      `<line x1="${ox.toFixed(1)}" y1="${dimY.toFixed(1)}" x2="${(ox + wallPxW).toFixed(1)}" y2="${dimY.toFixed(1)}" stroke="#44403c" stroke-width="1"/>`,
    );
    out.push(
      `<line x1="${ox.toFixed(1)}" y1="${(dimY - 6).toFixed(1)}" x2="${ox.toFixed(1)}" y2="${(dimY + 6).toFixed(1)}" stroke="#44403c" stroke-width="1"/>`,
    );
    out.push(
      `<line x1="${(ox + wallPxW).toFixed(1)}" y1="${(dimY - 6).toFixed(1)}" x2="${(ox + wallPxW).toFixed(1)}" y2="${(dimY + 6).toFixed(1)}" stroke="#44403c" stroke-width="1"/>`,
    );
    out.push(
      `<text x="${(ox + wallPxW / 2).toFixed(1)}" y="${(dimY - 6).toFixed(1)}" text-anchor="middle" font-size="11" font-weight="600" fill="#1c1917">${el.lengthMm} mm</text>`,
    );

    const dimX = ox - 28;
    out.push(
      `<line x1="${dimX.toFixed(1)}" y1="${oy.toFixed(1)}" x2="${dimX.toFixed(1)}" y2="${(oy + wallPxH).toFixed(1)}" stroke="#44403c" stroke-width="1"/>`,
    );
    out.push(
      `<text x="${(dimX - 8).toFixed(1)}" y="${(oy + wallPxH / 2).toFixed(1)}" text-anchor="middle" font-size="11" font-weight="600" fill="#1c1917" transform="rotate(-90 ${(dimX - 8).toFixed(1)} ${(oy + wallPxH / 2).toFixed(1)})">${el.heightMm} mm</text>`,
    );

    // Cote de poziționare pe axa X pentru goluri
    if (el.openings.length > 0) {
      const subY = oy + wallPxH + 52;
      let cursor = 0;
      const stops: number[] = [0];
      for (const op of el.openings) {
        if (op.xStartMm > cursor) stops.push(op.xStartMm);
        stops.push(op.xEndMm);
        cursor = op.xEndMm;
      }
      if (cursor < el.lengthMm) stops.push(el.lengthMm);
      out.push(
        `<line x1="${ox.toFixed(1)}" y1="${subY.toFixed(1)}" x2="${(ox + wallPxW).toFixed(1)}" y2="${subY.toFixed(1)}" stroke="#0f766e" stroke-width="0.9"/>`,
      );
      for (let i = 0; i + 1 < stops.length; i++) {
        const a = stops[i]!;
        const b = stops[i + 1]!;
        if (b - a < 30) continue;
        out.push(
          `<line x1="${sx(a)}" y1="${(subY - 4).toFixed(1)}" x2="${sx(a)}" y2="${(subY + 4).toFixed(1)}" stroke="#0f766e" stroke-width="0.9"/>`,
        );
        out.push(
          `<text x="${sx((a + b) / 2)}" y="${(subY - 5).toFixed(1)}" text-anchor="middle" font-size="9" fill="#0f766e">${b - a}</text>`,
        );
      }
      out.push(
        `<line x1="${sx(el.lengthMm)}" y1="${(subY - 4).toFixed(1)}" x2="${sx(el.lengthMm)}" y2="${(subY + 4).toFixed(1)}" stroke="#0f766e" stroke-width="0.9"/>`,
      );
    }
  }

  out.push('</svg>');
  return out.join('\n');
}

/** Construiește rapid elevația calculând geometria intern (helper convenabil). */
export function computeWallElevation(
  doc: ProjectDocument,
  wallId: string,
  side: WallSide,
): WallElevation | null {
  return buildWallElevation(doc, analyzeGeometry(doc), wallId, side);
}
