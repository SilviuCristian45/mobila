// Rețete procedurale pentru uși exterioare: modernă simplă, dublă cu inserții de sticlă, glisantă cu ramă subțire, rustică cu panouri în relief.
import { builder } from '../parts';
import {
  bool,
  int,
  perimeterFrame,
  pullBarHandle,
  raisedPanel,
  str,
  type ArchRecipe,
} from './helpers';

/**
 * Ușă exterioară modernă simplă:
 * - panou plin neted, toc perimetral minimalist, prag metalic, plintă inferioară (kickplate),
 * - inserții orizontale discrete din inox (opțional) și mâner bară vertical lung metalic pe fața exterioară + interioară.
 */
const doorModern: ArchRecipe = {
  id: 'door-modern',
  version: 1,
  build: ([w, h, d], p) => {
    const b = builder(w, h, d);
    const hingeLeft = str(p, 'doorSide', 'left') === 'left';
    const longHandle = str(p, 'handleLength', 'long') === 'long';
    const inlays = bool(p, 'inlays', true);
    const kickplate = bool(p, 'kickplate', true);

    const fw = Math.min(0.065, w * 0.08, h * 0.045);
    const threshH = Math.min(0.025, h * 0.02);

    // Toc arhitectural perimetral pe toată adâncimea (0..d) — asigură limite exacte [0..w] × [0..h] × [0..d]
    perimeterFrame(b, 0, w, 0, h, 0, d, fw, 'dark', false);
    // Prag metalic la bază
    b.box(fw, 0, 0, w - fw, threshH, d, 'metal');

    // Canat plin modern (retras ușor din fața tocului pentru relief arhitectural)
    const gap = 0.004;
    const lx0 = fw + gap;
    const lx1 = w - fw - gap;
    const ly0 = threshH + 0.002;
    const ly1 = h - fw - gap;
    const leafZ0 = d * 0.28;
    const leafZ1 = d * 0.72;
    b.box(lx0, ly0, leafZ0, lx1, ly1, leafZ1, 'body');

    // Bandă subțire de protecție metalică la bază (kickplate)
    const lw = lx1 - lx0;
    const lh = ly1 - ly0;
    if (kickplate && lh > 0.6) {
      const kh = Math.min(0.14, lh * 0.08);
      b.box(lx0 + 0.004, ly0, leafZ1, lx1 - 0.004, ly0 + kh, Math.min(d, leafZ1 + 0.005), 'metal');
      b.box(lx0 + 0.004, ly0, Math.max(0, leafZ0 - 0.005), lx1 - 0.004, ly0 + kh, leafZ0, 'metal');
    }

    // Inserții orizontale moderne din inox (4 benzi subțiri în relief fin)
    if (inlays && lw > 0.35 && lh > 1.0) {
      const barH = 0.012;
      const padX = Math.min(0.06, lw * 0.08);
      for (const frac of [0.25, 0.45, 0.65, 0.82]) {
        const y = ly0 + lh * frac;
        b.box(lx0 + padX, y, leafZ1, lx1 - padX, y + barH, Math.min(d, leafZ1 + 0.004), 'metal');
      }
    }

    // Mâner lung vertical metalic (bară cilindrică cu console de prindere)
    const hPad = Math.min(0.11, lw * 0.18);
    const hx = hingeLeft ? lx1 - hPad : lx0 + hPad;
    const barLen = longHandle ? Math.min(1.35, lh * 0.62) : Math.min(0.75, lh * 0.36);
    const hyMid = ly0 + lh * 0.5;
    pullBarHandle(b, hx, hyMid - barLen / 2, hyMid + barLen / 2, leafZ0, leafZ1, d, {
      radius: 0.015,
      bothSides: true,
    });

    // Rozetă butuc yală (sub mâner / în dreptul broaștei)
    const lockX = hingeLeft ? lx1 - Math.min(0.055, lw * 0.1) : lx0 + Math.min(0.055, lw * 0.1);
    const lockY = ly0 + Math.min(0.95, lh * 0.45);
    b.box(
      lockX - 0.018,
      lockY - 0.025,
      leafZ1,
      lockX + 0.018,
      lockY + 0.025,
      Math.min(d, leafZ1 + 0.008),
      'metal',
    );

    return b.parts;
  },
};

/**
 * Ușă dublă de intrare cu inserții verticale de sticlă semi-transparentă:
 * - două canate simetrice cu 1–2 benzi vitrate verticale încadrate cu baghete fine,
 * - toc solid, prag metalic, supralumină opțională (transom) și pereche de mânere metalice verticale.
 */
const doorDoubleEntrance: ArchRecipe = {
  id: 'door-double-entrance',
  version: 1,
  build: ([w, h, d], p) => {
    const b = builder(w, h, d);
    const strips = int(p, 'glassStrips', 1, 1, 2);
    const transom = bool(p, 'transom', false);
    const handles = bool(p, 'handles', true);

    const fw = Math.min(0.075, w * 0.06, h * 0.045);
    const threshH = Math.min(0.026, h * 0.02);

    // Toc exterior complet + prag metalic
    perimeterFrame(b, 0, w, 0, h, 0, d, fw, 'accent', false);
    b.box(fw, 0, 0, w - fw, threshH, d, 'metal');

    const ix0 = fw;
    const ix1 = w - fw;
    const iy0 = threshH + 0.002;
    let iy1 = h - fw;

    // Supralumină (luminator deasupra) cu sticlă semi-transparentă
    if (transom && h > 1.7) {
      const th = Math.min(0.42, h * 0.19);
      const bar = Math.min(0.05, h * 0.03);
      const ty0 = iy1 - th;
      b.box(ix0, ty0 - bar, 0, ix1, ty0, d, 'accent');
      // montant central supralumină
      const midX = (ix0 + ix1) / 2;
      const mw = 0.036;
      b.box(midX - mw / 2, ty0, d * 0.2, midX + mw / 2, iy1, d * 0.8, 'accent');
      b.box(ix0, ty0, d * 0.44, midX - mw / 2, iy1, d * 0.56, 'glass');
      b.box(midX + mw / 2, ty0, d * 0.44, ix1, iy1, d * 0.56, 'glass');
      iy1 = ty0 - bar;
    }

    const leafZ0 = d * 0.28;
    const leafZ1 = d * 0.72;
    const totalW = ix1 - ix0;
    const midX = (ix0 + ix1) / 2;
    const astragalW = Math.min(0.028, totalW * 0.025);
    // Șipcă centrală de etanșare (astragal)
    b.box(
      midX - astragalW / 2,
      iy0,
      leafZ0,
      midX + astragalW / 2,
      iy1,
      Math.min(d, leafZ1 + 0.01),
      'dark',
    );

    const leafSpan = (totalW - astragalW) / 2;
    const leafH = iy1 - iy0;
    const gap = 0.003;

    for (let i = 0; i < 2; i++) {
      const lx0 = i === 0 ? ix0 + gap : midX + astragalW / 2 + gap;
      const lx1 = i === 0 ? midX - astragalW / 2 - gap : ix1 - gap;
      const lw = lx1 - lx0;
      if (lw <= 0.14 || leafH <= 0.4) continue;

      // Zonele vitrate verticale din canat
      const bottomRail = Math.min(0.26, leafH * 0.14);
      const topRail = Math.min(0.18, leafH * 0.1);
      const gy0 = iy0 + bottomRail;
      const gy1 = iy1 - topRail;

      // Traversă jos + traversă sus (pe toată lățimea canatului)
      b.box(lx0, iy0, leafZ0, lx1, gy0, leafZ1, 'body');
      b.box(lx0, gy1, leafZ0, lx1, iy1, leafZ1, 'body');

      // Distribuția inserțiilor verticale de sticlă (1 bandă elegantă sau 2 benzi paralele)
      const outerMargin = Math.max(0.11, lw * (strips === 1 ? 0.3 : 0.2));
      const innerMargin = Math.max(0.13, lw * (strips === 1 ? 0.3 : 0.22));
      const gStart = i === 0 ? lx0 + outerMargin : lx0 + innerMargin;
      const gEnd = i === 0 ? lx1 - innerMargin : lx1 - outerMargin;

      if (gEnd - gStart > 0.07) {
        // Montanți solizi stânga/dreapta ai canatului
        b.box(lx0, gy0, leafZ0, gStart, gy1, leafZ1, 'body');
        b.box(gEnd, gy0, leafZ0, lx1, gy1, leafZ1, 'body');

        const dividerW = strips === 2 ? Math.min(0.055, (gEnd - gStart) * 0.22) : 0;
        const stripW = (gEnd - gStart - dividerW * (strips - 1)) / strips;
        for (let s = 0; s < strips; s++) {
          const sx0 = gStart + s * (stripW + dividerW);
          const sx1 = sx0 + stripW;
          if (s > 0) b.box(sx0 - dividerW, gy0, leafZ0, sx0, gy1, leafZ1, 'body');
          // Baghetă fină de etanșare în jurul geamului
          perimeterFrame(
            b,
            sx0,
            sx1,
            gy0,
            gy1,
            leafZ0 + 0.003,
            leafZ1 - 0.003,
            0.016,
            'dark',
            true,
          );
          // Sticlă verticală semi-transparentă
          b.box(sx0 + 0.014, gy0 + 0.014, d * 0.45, sx1 - 0.014, gy1 - 0.014, d * 0.55, 'glass');
          // 2 traverse decorative subțiri metalice pe sticlă
          for (const f of [0.33, 0.67]) {
            const by = gy0 + (gy1 - gy0) * f;
            b.box(sx0 + 0.014, by - 0.006, d * 0.42, sx1 - 0.014, by + 0.006, d * 0.58, 'metal');
          }
        }
      } else {
        b.box(lx0, gy0, leafZ0, lx1, gy1, leafZ1, 'body');
      }

      // Mânere verticale simetrice lângă mijloc
      if (handles && leafSpan > 0.2) {
        const hx = i === 0 ? lx1 - Math.min(0.08, lw * 0.14) : lx0 + Math.min(0.08, lw * 0.14);
        const hLen = Math.min(0.85, leafH * 0.42);
        const hyMid = iy0 + leafH * 0.49;
        pullBarHandle(b, hx, hyMid - hLen / 2, hyMid + hLen / 2, leafZ0, leafZ1, d, {
          radius: 0.013,
          bothSides: true,
        });
      }
    }

    return b.parts;
  },
};

/**
 * Ușă tradițională / rustică din lemn masiv:
 * - toc accentuat cu pilaștri laterali și cornișă decorativă în relief,
 * - panouri profilate în relief (4 sau 6 casete), balamale forjate din fier și feronerie tradițională.
 */
const doorRustic: ArchRecipe = {
  id: 'door-rustic',
  version: 1,
  build: ([w, h, d], p) => {
    const b = builder(w, h, d);
    const panelRows = int(p, 'panelRows', 2, 2, 3);
    const hingeLeft = str(p, 'doorSide', 'left') === 'left';
    const ironwork = bool(p, 'ironwork', true);
    const topWindow = bool(p, 'topWindow', false);

    // Toc accentuat: cornișă sus + pilaștri laterali proeminenți
    const corniceH = Math.min(0.11, h * 0.06);
    const jambW = Math.min(0.1, w * 0.12);
    const threshH = Math.min(0.032, h * 0.025);

    // Cornișă superioară accentuată pe toată lățimea și adâncimea (atinge x=0, x=w, y=h, z=0, z=d)
    b.box(0, h - corniceH * 0.55, 0, w, h, d, 'wood');
    b.box(
      jambW * 0.25,
      h - corniceH,
      d * 0.05,
      w - jambW * 0.25,
      h - corniceH * 0.55,
      d * 0.94,
      'dark',
    );

    // Pilaștri laterali accentuați (toc gros + profil exterior ieșit în relief)
    const pilTrim = Math.min(0.025, jambW * 0.3);
    b.box(0, 0, 0, jambW, h - corniceH, d * 0.85, 'wood');
    b.box(w - jambW, 0, 0, w, h - corniceH, d * 0.85, 'wood');
    // Profil reliefat pe fața pilaștrilor (plinte + capiteluri)
    b.box(0, 0, d * 0.85, jambW - pilTrim * 0.3, h - corniceH, d * 0.96, 'accent');
    b.box(w - jambW + pilTrim * 0.3, 0, d * 0.85, w, h - corniceH, d * 0.96, 'accent');
    // Plinte de bază ale tocului (ating z=d și y=0)
    b.box(0, 0, d * 0.85, jambW, Math.min(0.18, h * 0.1), d, 'dark');
    b.box(w - jambW, 0, d * 0.85, w, Math.min(0.18, h * 0.1), d, 'dark');

    // Prag rustic din piatră / lemn închis
    b.box(jambW, 0, 0, w - jambW, threshH, d, 'dark');

    // Canat masiv din lemn
    const gap = 0.004;
    const lx0 = jambW + gap;
    const lx1 = w - jambW - gap;
    const ly0 = threshH + 0.002;
    const ly1 = h - corniceH - gap;
    const lw = lx1 - lx0;
    const lh = ly1 - ly0;
    const leafZ0 = d * 0.24;
    const leafZ1 = d * 0.68;
    const reliefZ = Math.min(d * 0.86, leafZ1 + 0.028);

    // Miezul ușii (lemn)
    b.box(lx0, ly0, leafZ0, lx1, ly1, leafZ1, 'body');

    // Structura de montanți și traverse a canatului + panouri profilate în relief
    const stileW = Math.min(0.11, lw * 0.16);
    const railH = Math.min(0.12, lh * 0.08);
    const midStileW = Math.min(0.08, lw * 0.12);
    const innerX0 = lx0 + stileW;
    const innerX1 = lx1 - stileW;
    const innerY0 = ly0 + railH * 1.25;
    const innerY1 = ly1 - railH;
    const cols = lw > 0.62 ? 2 : 1;
    const rowSpan = (innerY1 - innerY0 - railH * (panelRows - 1)) / panelRows;

    for (let r = 0; r < panelRows; r++) {
      const py0 = innerY0 + r * (rowSpan + railH);
      const py1 = py0 + rowSpan;
      const isTopRow = r === panelRows - 1;
      if (topWindow && isTopRow && innerX1 - innerX0 > 0.2 && rowSpan > 0.2) {
        // Fereastră mică rustică în partea de sus cu zăbrele din fier forjat
        perimeterFrame(b, innerX0, innerX1, py0, py1, leafZ0, reliefZ, 0.022, 'dark', true);
        b.box(
          innerX0 + 0.02,
          py0 + 0.02,
          leafZ0 + (leafZ1 - leafZ0) * 0.35,
          innerX1 - 0.02,
          py1 - 0.02,
          leafZ0 + (leafZ1 - leafZ0) * 0.65,
          'glass',
        );
        const xm = (innerX0 + innerX1) / 2;
        const ym = (py0 + py1) / 2;
        b.box(xm - 0.008, py0 + 0.02, leafZ0 + 0.01, xm + 0.008, py1 - 0.02, reliefZ, 'dark');
        b.box(
          innerX0 + 0.02,
          ym - 0.008,
          leafZ0 + 0.01,
          innerX1 - 0.02,
          ym + 0.008,
          reliefZ,
          'dark',
        );
      } else if (cols === 2) {
        const colW = (innerX1 - innerX0 - midStileW) / 2;
        raisedPanel(b, innerX0, innerX0 + colW, py0, py1, leafZ1, reliefZ, 'wood', 'dark');
        raisedPanel(
          b,
          innerX0 + colW + midStileW,
          innerX1,
          py0,
          py1,
          leafZ1,
          reliefZ,
          'wood',
          'dark',
        );
      } else {
        raisedPanel(b, innerX0, innerX1, py0, py1, leafZ1, reliefZ, 'wood', 'dark');
      }
    }

    // Feronerie rustică forjată: balamale lungi tip bandă + mâner tradițional pe șild
    if (ironwork && lw > 0.35) {
      const strapLen = Math.min(0.32, lw * 0.42);
      const strapH = 0.032;
      const strapZ1 = Math.min(d, reliefZ + 0.014);
      const barrelZ1 = Math.min(d, strapZ1 + 0.005);
      for (const f of [0.18, 0.82]) {
        const hy = ly0 + lh * f;
        if (hingeLeft) {
          b.box(
            Math.max(0, lx0 - 0.01),
            hy - strapH * 0.8,
            leafZ1,
            Math.min(w, lx0 + 0.015),
            hy + strapH * 0.8,
            barrelZ1,
            'dark',
          );
          b.box(lx0, hy - strapH / 2, leafZ1, lx0 + strapLen, hy + strapH / 2, strapZ1, 'dark');
        } else {
          b.box(
            Math.max(0, lx1 - 0.015),
            hy - strapH * 0.8,
            leafZ1,
            Math.min(w, lx1 + 0.01),
            hy + strapH * 0.8,
            barrelZ1,
            'dark',
          );
          b.box(lx1 - strapLen, hy - strapH / 2, leafZ1, lx1, hy + strapH / 2, strapZ1, 'dark');
        }
      }
    }

    // Mâner tradițional (șild vertical + clanță metalică)
    const latchX = hingeLeft ? lx1 - Math.min(0.065, lw * 0.1) : lx0 + Math.min(0.065, lw * 0.1);
    const latchY = ly0 + Math.min(1.0, lh * 0.47);
    const plateZ1 = Math.min(d, leafZ1 + 0.012);
    b.box(latchX - 0.02, latchY - 0.11, leafZ1, latchX + 0.02, latchY + 0.09, plateZ1, 'dark');
    const leverLen = Math.min(0.12, lw * 0.22);
    const leverX0 = hingeLeft ? Math.max(lx0, latchX - leverLen) : latchX;
    const leverX1 = hingeLeft ? latchX : Math.min(lx1, latchX + leverLen);
    const leverZ1 = Math.min(d, plateZ1 + 0.045);
    b.box(latchX - 0.01, latchY - 0.01, plateZ1, latchX + 0.01, latchY + 0.01, leverZ1, 'metal');
    b.box(
      leverX0,
      latchY - 0.012,
      Math.max(plateZ1, leverZ1 - 0.016),
      leverX1,
      latchY + 0.012,
      leverZ1,
      'metal',
    );

    return b.parts;
  },
};

/**
 * Ușă glisantă / de terasă:
 * - când `glazed: true` și `slimFrame: true`, construiește o ușă glisantă de terasă cu ramă subțire din aluminiu,
 *   șine duble metalice jos/sus, suprafață vitrată maximă din sticlă semi-transparentă și mânere verticale metalice.
 */
const doorSliding: ArchRecipe = {
  id: 'door-sliding',
  version: 1,
  build: ([w, h, d], p) => {
    const b = builder(w, h, d);
    const n = int(p, 'panels', 2, 2, 4);
    const glazed = bool(p, 'glazed', false);
    const slim = bool(p, 'slimFrame', glazed);

    const fw = slim ? Math.min(0.036, w * 0.035, h * 0.03) : Math.min(0.06, w * 0.05, h * 0.05);
    const frameRole = glazed && slim ? 'dark' : 'light';
    perimeterFrame(b, 0, w, 0, h, 0, d, fw, frameRole, false);

    // Șină inferioară metalică multi-canal + șină superioară de ghidaj
    const trackH = slim ? Math.min(0.026, h * 0.02) : 0.03;
    const headRail = slim ? Math.min(0.035, h * 0.025) : 0.05;
    const py0 = trackH;
    const py1 = h - fw - headRail;
    b.box(fw, 0, 0, w - fw, trackH, d, 'metal');
    // Două șine fine vizibile de culisare
    b.box(fw, trackH, d * 0.24, w - fw, trackH + 0.006, d * 0.3, 'dark');
    b.box(fw, trackH, d * 0.64, w - fw, trackH + 0.006, d * 0.7, 'dark');
    b.box(fw, py1, d * 0.12, w - fw, h - fw, d * 0.88, 'metal');

    const iw = w - 2 * fw;
    const overlap = slim ? Math.min(0.035, iw * 0.04) : 0.05;
    const pw = (iw + overlap * (n - 1)) / n;
    for (let i = 0; i < n; i++) {
      const x0 = fw + (i * (iw - pw)) / (n - 1);
      const x1 = x0 + pw;
      const z0 = i % 2 === 0 ? d * 0.18 : d * 0.56;
      const z1 = Math.min(d * 0.9, z0 + d * 0.24);
      if (glazed) {
        const t = slim ? Math.min(0.028, pw * 0.06) : Math.min(0.05, pw * 0.1);
        perimeterFrame(b, x0, x1, py0, py1, z0, z1, t, 'dark', true);
        // Suprafață vitrată mare semi-transparentă
        b.box(
          x0 + t,
          py0 + t,
          z0 + (z1 - z0) * 0.35,
          x1 - t,
          py1 - t,
          z0 + (z1 - z0) * 0.65,
          'glass',
        );
        // Mâner vertical subțire metalic pe marginea panourilor mobile
        const ph = py1 - py0;
        const hLen = Math.min(0.32, ph * 0.22);
        const hy = py0 + ph * 0.48;
        const hx = i % 2 === 0 ? x1 - t * 0.65 : x0 + t * 0.65;
        b.box(
          Math.max(x0, hx - 0.008),
          hy - hLen / 2,
          z1,
          Math.min(x1, hx + 0.008),
          hy + hLen / 2,
          Math.min(d, z1 + 0.022),
          'metal',
        );
      } else {
        b.box(x0, py0, z0, x1, py1, z1, 'body');
        const hy = py0 + Math.min(1.0, (py1 - py0) * 0.48);
        b.box(
          Math.max(x0, x1 - 0.1),
          hy,
          z1,
          Math.max(x0 + 0.02, x1 - 0.06),
          Math.min(py1, hy + 0.2),
          Math.min(d, z1 + 0.03),
          'metal',
        );
      }
    }
    return b.parts;
  },
};

export const EXTERIOR_DOOR_RECIPES: readonly ArchRecipe[] = [
  doorModern,
  doorDoubleEntrance,
  doorRustic,
  doorSliding,
];
