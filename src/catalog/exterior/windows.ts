// Rețete procedurale pentru geamuri exterioare: standard cu canate & pervaz, panoramic floor-to-ceiling,
// cu arcadă clasică, bay window ieșit în relief și fereastră mică de baie/mansardă.
import { builder } from '../parts';
import { bool, int, perimeterFrame, str, windowHandle, type ArchRecipe } from './helpers';

/**
 * Fereastră standard dreptunghiulară:
 * - pervaz / glaf exterior + interior cu picurător metalic,
 * - toc exterior, montanți între canate, cercevele (rame interioare) distincte, sticlă semi-transparentă și mânere metalice,
 * - opțional sprosuri (grilaj) și obloane exterioare.
 */
const windowStandard: ArchRecipe = {
  id: 'window',
  version: 1,
  build: ([w, h, d], p) => {
    const b = builder(w, h, d);
    const panes = int(p, 'panes', 1, 1, 8);
    const grille = bool(p, 'grille', false);
    const sill = bool(p, 'sill', true);
    const shutters = bool(p, 'shutters', false);

    let x0 = 0;
    let x1 = w;
    if (shutters && w > 0.6) {
      const sw = Math.min(0.3, w * 0.2);
      b.box(0, 0, d * 0.72, sw, h, d, 'wood');
      b.box(w - sw, 0, d * 0.72, w, h, d, 'wood');
      for (let k = 1; k < 6; k++) {
        const ly = (h * k) / 6;
        b.box(0, ly - 0.012, d * 0.66, sw, ly + 0.012, d * 0.72, 'dark');
        b.box(w - sw, ly - 0.012, d * 0.66, w, ly + 0.012, d * 0.72, 'dark');
      }
      x0 = sw;
      x1 = w - sw;
    }

    const spanW = x1 - x0;
    const fw = Math.max(0.02, Math.min(0.055, spanW * 0.08, h * 0.08));
    const sillH = sill ? Math.min(0.045, h * 0.065) : 0;

    // Pervaz (glaf interior + picurător exterior metalic) pe toată adâncimea 0..d
    if (sill) {
      b.box(x0, 0, 0, x1, sillH, d * 0.84, 'light');
      b.box(x0, 0, d * 0.84, x1, sillH * 0.88, d, 'metal');
    }

    // Toc exterior (ușor retras față de glaf când există pervaz, altfel 0..d)
    const fz0 = sill ? d * 0.12 : 0;
    const fz1 = sill ? d * 0.84 : d;
    perimeterFrame(b, x0, x1, sillH, h, fz0, fz1, fw, 'light', true);

    const gx0 = x0 + fw;
    const gx1 = x1 - fw;
    const gy0 = sillH + fw;
    const gy1 = h - fw;
    const mw = Math.min(0.04, Math.max(0.016, (gx1 - gx0) * 0.05));
    const pw = (gx1 - gx0 - (panes - 1) * mw) / panes;

    const sashZ0 = fz0 + (fz1 - fz0) * 0.16;
    const sashZ1 = fz0 + (fz1 - fz0) * 0.84;
    const glassZ0 = fz0 + (fz1 - fz0) * 0.44;
    const glassZ1 = fz0 + (fz1 - fz0) * 0.56;

    for (let i = 0; i < panes; i++) {
      const px0 = gx0 + i * (pw + mw);
      const px1 = px0 + pw;
      const sashT = Math.min(0.032, pw * 0.14, (gy1 - gy0) * 0.12);

      // Cercevea (ramă de canat) distinctă + sticlă semi-transparentă
      if (sashT > 0.008 && pw > sashT * 2.6 && gy1 - gy0 > sashT * 2.6) {
        perimeterFrame(b, px0, px1, gy0, gy1, sashZ0, sashZ1, sashT, 'body', true);
        b.box(px0 + sashT, gy0 + sashT, glassZ0, px1 - sashT, gy1 - sashT, glassZ1, 'glass');
        // Mâner metalic pe canat (pe marginea dinspre mijloc sau dreapta)
        if (pw > 0.3 && gy1 - gy0 > 0.45) {
          const hx = i === panes - 1 && panes > 1 ? px0 + sashT * 0.5 : px1 - sashT * 0.5;
          windowHandle(b, hx, (gy0 + gy1) / 2, sashZ1, d);
        }
      } else {
        b.box(px0, gy0, glassZ0, px1, gy1, glassZ1, 'glass');
      }

      // Montant vertical între canate
      if (i < panes - 1) b.box(px1, gy0, fz0 + 0.004, px1 + mw, gy1, fz1 - 0.004, 'light');

      // Sprosuri decorative (grilaj)
      if (grille) {
        const ym = (gy0 + gy1) / 2;
        const bar = 0.01;
        b.box(
          px0 + sashT,
          ym - bar,
          glassZ0 - 0.004,
          px1 - sashT,
          ym + bar,
          glassZ1 + 0.004,
          'light',
        );
        b.box(
          px0 + pw / 2 - bar,
          gy0 + sashT,
          glassZ0 - 0.004,
          px0 + pw / 2 + bar,
          gy1 - sashT,
          glassZ1 + 0.004,
          'light',
        );
      }
    }
    return b.parts;
  },
};

/**
 * Fereastră panoramică / floor-to-ceiling:
 * - ramă minimalistă extrem de subțire din aluminiu închis, profile metalice jos/sus,
 * - suprafețe vitrate mari din sticlă semi-transparentă și bară de protecție opțională (tip balcon francez).
 */
const windowPanoramic: ArchRecipe = {
  id: 'window-panoramic',
  version: 1,
  build: ([w, h, d], p) => {
    const b = builder(w, h, d);
    const panes = int(p, 'panes', 2, 1, 4);
    const transom = bool(p, 'transom', false);
    const safetyRail = bool(p, 'safetyRail', false);

    const fw = Math.min(0.034, w * 0.03, h * 0.025);
    const trackH = Math.min(0.022, fw);

    // Cadru perimetral minimalist + profile metalice încastrate jos/sus (0..w × 0..h × 0..d)
    b.box(0, 0, 0, w, trackH, d, 'metal');
    b.box(0, h - trackH, 0, w, h, d, 'metal');
    b.box(0, trackH, 0, fw, h - trackH, d, 'dark');
    b.box(w - fw, trackH, 0, w, h - trackH, d, 'dark');

    const gx0 = fw;
    const gx1 = w - fw;
    const gy0 = trackH;
    const gy1 = h - trackH;
    const mw = Math.min(0.026, (gx1 - gx0) * 0.03);
    const pw = (gx1 - gx0 - (panes - 1) * mw) / panes;

    const gz0 = d * 0.44;
    const gz1 = d * 0.56;
    const transomY = transom && h > 1.8 ? gy0 + (gy1 - gy0) * 0.8 : null;

    for (let i = 0; i < panes; i++) {
      const px0 = gx0 + i * (pw + mw);
      const px1 = px0 + pw;
      if (transomY !== null) {
        b.box(px0, gy0, gz0, px1, transomY - 0.014, gz1, 'glass');
        b.box(px0, transomY - 0.014, d * 0.15, px1, transomY + 0.014, d * 0.85, 'dark');
        b.box(px0, transomY + 0.014, gz0, px1, gy1, gz1, 'glass');
      } else {
        b.box(px0, gy0, gz0, px1, gy1, gz1, 'glass');
      }
      if (i < panes - 1) {
        b.box(px1, gy0, d * 0.12, px1 + mw, gy1, d * 0.88, 'dark');
      }
    }

    // Bară de protecție minimalistă exterioară (pentru etaje superioare)
    if (safetyRail && h > 1.4) {
      const ry = Math.min(1.05, h * 0.42);
      const railZ0 = Math.max(gz1 + 0.008, d - 0.032);
      b.box(fw, ry - 0.016, railZ0, w - fw, ry + 0.016, d, 'metal');
      b.box(fw, ry - 0.016, gz1, fw + 0.024, ry + 0.016, railZ0, 'metal');
      b.box(w - fw - 0.024, ry - 0.016, gz1, w - fw, ry + 0.016, railZ0, 'metal');
    }

    return b.parts;
  },
};

/**
 * Fereastră cu arcadă (stil clasic):
 * - corp inferior dreptunghiular cu pervaz profilat și 1–2 canate,
 * - arcadă semicirculară/eliptică superioară construită procedural din benzi radiale fără depășirea conturului,
 * - cheie de boltă (keystone) opțională și sprosuri clasice în evantai (sunburst).
 */
const windowArched: ArchRecipe = {
  id: 'window-arched',
  version: 1,
  build: ([w, h, d], p) => {
    const b = builder(w, h, d);
    const panes = int(p, 'panes', 2, 1, 2);
    const grille = bool(p, 'grille', true);
    const keystone = bool(p, 'keystone', true);
    const sill = bool(p, 'sill', true);

    const fw = Math.max(0.028, Math.min(0.065, w * 0.075, h * 0.055));
    const sillH = sill ? Math.min(0.055, h * 0.05) : 0;
    const rx = w / 2;
    const ry = Math.min(w / 2, (h - sillH) * 0.44);
    const ys = h - ry; // linia de naștere a arcadei (impost)
    const cx = w / 2;

    const fz0 = sill ? d * 0.1 : 0;
    const fz1 = sill ? d * 0.86 : d;
    const gz0 = fz0 + (fz1 - fz0) * 0.44;
    const gz1 = fz0 + (fz1 - fz0) * 0.56;

    // Pervaz clasic profilat (0..w × 0..sillH × 0..d)
    if (sill) {
      b.box(0, 0, 0, w, sillH * 0.6, d, 'light');
      b.box(0, sillH * 0.6, d * 0.04, w, sillH, d * 0.96, 'accent');
    }

    // Toc inferior dreptunghiular (de la sillH la linia arcadei ys)
    const lowH = ys - sillH;
    if (lowH > fw * 2) {
      b.box(0, sillH, fz0, fw, ys, fz1, 'body');
      b.box(w - fw, sillH, fz0, w, ys, fz1, 'body');
      b.box(fw, sillH, fz0, w - fw, sillH + fw, fz1, 'body');
      // Traversă impost la nașterea arcadei (profil clasic accentuat)
      const impH = Math.min(0.05, lowH * 0.08);
      b.box(0, ys - impH, fz0, w, ys + impH * 0.35, Math.min(d, fz1 + 0.015), 'light');

      // Canate inferioare cu sticlă semi-transparentă
      const ix0 = fw;
      const ix1 = w - fw;
      const iy0 = sillH + fw;
      const iy1 = ys - impH;
      const mw = panes === 2 ? Math.min(0.04, (ix1 - ix0) * 0.06) : 0;
      const pw = (ix1 - ix0 - mw * (panes - 1)) / panes;
      for (let i = 0; i < panes; i++) {
        const px0 = ix0 + i * (pw + mw);
        const px1 = px0 + pw;
        const st = Math.min(0.028, pw * 0.14, (iy1 - iy0) * 0.12);
        perimeterFrame(b, px0, px1, iy0, iy1, fz0 + 0.01, fz1 - 0.01, st, 'light', true);
        b.box(px0 + st, iy0 + st, gz0, px1 - st, iy1 - st, gz1, 'glass');
        if (i < panes - 1) b.box(px1, iy0, fz0 + 0.005, px1 + mw, iy1, fz1 - 0.005, 'body');
        if (grille && pw > 0.2 && iy1 - iy0 > 0.3) {
          const ym = (iy0 + iy1) / 2;
          b.box(px0 + st, ym - 0.009, gz0 - 0.004, px1 - st, ym + 0.009, gz1 + 0.004, 'light');
        }
        if (pw > 0.25 && iy1 - iy0 > 0.4) {
          const hx = i === 1 ? px0 + st * 0.5 : px1 - st * 0.5;
          windowHandle(b, hx, (iy0 + iy1) / 2, fz1 - 0.01, d);
        }
      }
    }

    // Arcada superioară (benzi orizontale exacte înscrise în semielipsa [0..w] × [ys..h])
    const steps = 10;
    const innerRx = Math.max(0.01, rx - fw);
    const innerRy = Math.max(0.01, ry - fw);
    for (let k = 0; k < steps; k++) {
      const a0 = ((k / steps) * Math.PI) / 2;
      const a1 = (((k + 1) / steps) * Math.PI) / 2;
      const y0 = ys + ry * Math.sin(a0);
      const y1 = ys + ry * Math.sin(a1);
      const hxOut = rx * Math.cos(a0);
      const yMid = (y0 + y1) / 2;
      const relY = (yMid - ys) / innerRy;
      const hxIn = relY < 1 ? innerRx * Math.sqrt(Math.max(0, 1 - relY * relY)) : 0;

      if (hxIn > 0.012) {
        // Rama stângă și dreaptă a arcadei
        b.box(Math.max(0, cx - hxOut), y0, fz0, cx - hxIn, y1, fz1, 'body');
        b.box(cx + hxIn, y0, fz0, Math.min(w, cx + hxOut), y1, fz1, 'body');
        // Sticlă semi-transparentă în interiorul arcadei
        b.box(cx - hxIn, y0, gz0, cx + hxIn, y1, gz1, 'glass');
      } else {
        // Coroana arcadei (atinge exact y = h)
        b.box(Math.max(0, cx - hxOut), y0, fz0, Math.min(w, cx + hxOut), y1, fz1, 'body');
      }
    }

    // Sprosuri în evantai (sunburst clasic) în interiorul arcadei
    if (grille && innerRx > 0.12 && innerRy > 0.12) {
      const hubR = Math.min(0.075, innerRx * 0.25, innerRy * 0.25);
      // Semicerc interior central (hub)
      b.box(cx - hubR, ys, gz0 - 0.005, cx + hubR, ys + hubR * 0.7, gz1 + 0.005, 'light');
      // Montant vertical central în arcadă
      b.box(cx - 0.01, ys, gz0 - 0.005, cx + 0.01, ys + innerRy, gz1 + 0.005, 'light');
      // Două bare diagonale în trepte scurte spre stânga și dreapta
      for (const sign of [-1, 1] as const) {
        for (let s = 0; s < 4; s++) {
          const t0 = 0.22 + s * 0.18;
          const t1 = t0 + 0.19;
          const px0 = cx + sign * innerRx * 0.72 * t0;
          const px1 = cx + sign * innerRx * 0.72 * t1;
          const py0 = ys + innerRy * 0.72 * t0;
          const py1 = ys + innerRy * 0.72 * t1;
          b.box(
            Math.min(px0, px1) - 0.008,
            py0,
            gz0 - 0.004,
            Math.max(px0, px1) + 0.008,
            py1,
            gz1 + 0.004,
            'light',
          );
        }
      }
    }

    // Cheie de boltă decorativă (keystone) la vârful arcadei (atinge y=h și z=d)
    if (keystone) {
      const kw = Math.min(0.11, w * 0.14);
      const kh = Math.min(fw * 1.45, ry * 0.35);
      b.box(cx - kw / 2, h - kh, fz0, cx + kw / 2, h, d, 'light');
    }

    return b.parts;
  },
};

/**
 * Fereastră tip Bay Window (ieșită în relief / erker):
 * - console decorative de susținere sub baza ieșită,
 * - banchetă/bază de fereastră, 3 canate frontale + 2 geamuri laterale cu sticlă semi-transparentă și mânere,
 * - acoperiș propriu înclinat din tablă sau țiglă cu streașină și jgheab metalic.
 */
const bayWindow: ArchRecipe = {
  id: 'bay-window',
  version: 1,
  build: ([w, h, d], p) => {
    const b = builder(w, h, d);
    const grille = bool(p, 'grille', false);
    const covering = str(p, 'roofCovering', 'sheet');
    const roofRole = covering === 'tile' ? 'tile' : 'sheet';

    const t = Math.min(0.065, w * 0.04, d * 0.1);
    const corbelH = Math.min(0.16, h * 0.12);
    const slabH = Math.min(0.09, h * 0.07);
    const baseTop = corbelH + slabH;
    const roofH = Math.min(0.32, h * 0.22);
    const roofBase = h - roofH;
    const fasciaH = Math.min(0.06, roofH * 0.28);

    // Console de susținere sub bay window (ating y = 0)
    const corbelW = Math.min(0.12, w * 0.08);
    for (const cx of [w * 0.14, w * 0.5, w * 0.86]) {
      b.box(
        Math.max(0, cx - corbelW / 2),
        0,
        0,
        Math.min(w, cx + corbelW / 2),
        corbelH,
        d * 0.78,
        'wood',
      );
    }
    // Panou spate lipit de perete sub pervaz (atinge z = 0)
    b.box(0, 0, 0, w, baseTop, Math.min(0.08, d * 0.12), 'accent');

    // Placa bazei / pervazului bay window (0..w × corbelH..baseTop × 0..d)
    b.box(0, corbelH, 0, w, baseTop, d, 'light');

    // Acoperișul propriu înclinat al bay window-ului (pante de la perete z=0 spre față z=d, atinge y=h)
    b.box(0, roofBase, 0, w, roofBase + fasciaH, d, 'dark');
    b.box(0, roofBase, d - Math.min(0.04, d * 0.08), w, roofBase + fasciaH * 0.75, d, 'metal');
    b.loft(0, roofBase + fasciaH, 0, w, h, d, roofRole, { tx: 0.76, tz: 0.12, oz: -1 });

    // Stâlpi structurali ai cadrului vitrat
    for (const x of [0, w - t]) {
      b.box(x, baseTop, 0, x + t, roofBase, t, 'light');
      b.box(x, baseTop, d - t, x + t, roofBase, d, 'light');
    }
    // Traversă sus și jos pe fața frontală și laterale
    b.box(t, baseTop, d - t, w - t, baseTop + t * 0.7, d, 'light');
    b.box(t, roofBase - t * 0.7, d - t, w - t, roofBase, d, 'light');

    // 3 panouri vitrate frontale cu cercevele și mânere
    const frontX0 = t;
    const frontX1 = w - t;
    const wy0 = baseTop + t * 0.7;
    const wy1 = roofBase - t * 0.7;
    const pw = (frontX1 - frontX0 - 2 * t) / 3;
    for (let i = 0; i < 3; i++) {
      const px0 = frontX0 + i * (pw + t);
      const px1 = px0 + pw;
      const st = Math.min(0.025, pw * 0.12);
      perimeterFrame(b, px0, px1, wy0, wy1, d - t * 0.85, d - t * 0.15, st, 'body', true);
      b.box(px0 + st, wy0 + st, d - t * 0.56, px1 - st, wy1 - st, d - t * 0.44, 'glass');
      if (i < 2) b.box(px1, baseTop, d - t, px1 + t, roofBase, d, 'light');
      if (grille) {
        const ym = (wy0 + wy1) / 2;
        b.box(px0 + st, ym - 0.01, d - t * 0.8, px1 - st, ym + 0.01, d - t * 0.2, 'light');
      }
      if (pw > 0.28 && wy1 - wy0 > 0.4) {
        windowHandle(b, px1 - st * 0.5, (wy0 + wy1) / 2, d - t * 0.15, d);
      }
    }

    // Geamuri laterale stânga și dreapta (semi-transparente)
    b.box(t * 0.42, baseTop, t, t * 0.58, roofBase, d - t, 'glass');
    b.box(w - t * 0.58, baseTop, t, w - t * 0.42, roofBase, d - t, 'glass');
    if (grille) {
      const ym = (baseTop + roofBase) / 2;
      b.box(t * 0.2, ym - 0.01, t, t * 0.8, ym + 0.01, d - t, 'light');
      b.box(w - t * 0.8, ym - 0.01, t, w - t * 0.2, ym + 0.01, d - t, 'light');
    }

    return b.parts;
  },
};

/**
 * Fereastră mică de baie / mansardă:
 * - format compact pătrat, toc adânc cu etanșare închisă, picurător metalic exterior,
 * - canat batant (casement) sau rabatabil (hopper), sticlă semi-transparentă și mâner metalic.
 */
const windowAttic: ArchRecipe = {
  id: 'window-attic',
  version: 1,
  build: ([w, h, d], p) => {
    const b = builder(w, h, d);
    const opening = str(p, 'openingStyle', 'hopper');
    const grille = bool(p, 'grille', false);
    const sill = bool(p, 'sill', true);

    const sillH = sill ? Math.min(0.036, h * 0.08) : 0;
    const fw = Math.max(0.025, Math.min(0.055, w * 0.1, h * 0.1));

    if (sill) {
      b.box(0, 0, 0, w, sillH, d * 0.78, 'light');
      b.box(0, 0, d * 0.78, w, sillH * 0.85, d, 'metal');
    }

    const fz0 = sill ? d * 0.08 : 0;
    const fz1 = sill ? d * 0.86 : d;
    // Toc exterior + garnitură discretă
    perimeterFrame(b, 0, w, sillH, h, fz0, fz1, fw, 'body', true);

    const ix0 = fw;
    const ix1 = w - fw;
    const iy0 = sillH + fw;
    const iy1 = h - fw;
    const st = Math.min(0.032, (ix1 - ix0) * 0.16, (iy1 - iy0) * 0.16);
    const sz0 = fz0 + (fz1 - fz0) * 0.18;
    const sz1 = fz0 + (fz1 - fz0) * 0.82;
    const gz0 = fz0 + (fz1 - fz0) * 0.44;
    const gz1 = fz0 + (fz1 - fz0) * 0.56;

    // Cercevea interioară + sticlă semi-transparentă
    perimeterFrame(b, ix0, ix1, iy0, iy1, sz0, sz1, st, 'light', true);
    b.box(ix0 + st, iy0 + st, gz0, ix1 - st, iy1 - st, gz1, 'glass');

    if (grille) {
      const xm = (ix0 + ix1) / 2;
      const ym = (iy0 + iy1) / 2;
      b.box(xm - 0.009, iy0 + st, gz0 - 0.004, xm + 0.009, iy1 - st, gz1 + 0.004, 'light');
      b.box(ix0 + st, ym - 0.009, gz0 - 0.004, ix1 - st, ym + 0.009, gz1 + 0.004, 'light');
    }

    // Mâner metalic: sus pe centru pentru rabatabil (hopper), pe laterală pentru batant (casement)
    if (opening === 'hopper') {
      const xm = (ix0 + ix1) / 2;
      const hy = iy1 - st * 0.5;
      const prot = Math.min(0.028, d - sz1);
      if (prot > 0.004) {
        b.box(xm - 0.045, hy - 0.01, sz1, xm + 0.045, hy + 0.01, sz1 + prot, 'metal');
      }
    } else {
      windowHandle(b, ix1 - st * 0.5, (iy0 + iy1) / 2, sz1, d);
    }

    return b.parts;
  },
};

export const EXTERIOR_WINDOW_RECIPES: readonly ArchRecipe[] = [
  windowStandard,
  windowPanoramic,
  windowArched,
  bayWindow,
  windowAttic,
];
