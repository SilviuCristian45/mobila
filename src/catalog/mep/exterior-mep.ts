// Rețete procedurale pentru instalații exterioare & energie: unitate externă AC / pompă de căldură,
// panouri fotovoltaice / solare, stație încărcare auto EV (Wallbox) și cutie branșament electric/gaz.
import { builder } from '../parts';
import { bool, int, type ArchRecipe } from '../exterior/helpers';

/** Unitate exterioară AC (condensator) sau Pompă de căldură aer-apă (1–2 ventilatoare, console/socluri, radiator spate). */
const mepOutdoorUnit: ArchRecipe = {
  id: 'mep-outdoor-unit',
  version: 1,
  build: ([w, h, d], p) => {
    const b = builder(w, h, d);
    const fans = int(p, 'fans', 1, 1, 2);
    const stand = bool(p, 'stand', true);

    const footH = stand ? Math.min(0.08, h * 0.12) : 0;
    const bodyY0 = footH;
    const bodyH = h - bodyY0;

    // Suport antivibrații / console L metalice (atinge y = 0, z = 0..d)
    if (stand && footH > 0.005) {
      const fw = Math.min(0.08, w * 0.12);
      b.box(w * 0.08, 0, 0, w * 0.08 + fw, footH, d, 'dark');
      b.box(w * 0.92 - fw, 0, 0, w * 0.92, footH, d, 'dark');
    }

    // Carcasă principală din oțel galvanizat (atinge x=0..w, y=h, z=0..d)
    b.box(0, bodyY0, d * 0.08, w, h, d * 0.92, 'body');
    // Schimbător de căldură (baterie lamele) în spate (atinge z = 0)
    b.box(w * 0.04, bodyY0 + bodyH * 0.06, 0, w * 0.96, h - bodyH * 0.06, d * 0.1, 'metal');
    // Capac superior tablă + bandă laterală service
    b.box(0, h - Math.min(0.035, bodyH * 0.06), d * 0.06, w, h, d * 0.94, 'light');
    b.box(w * 0.72, bodyY0 + bodyH * 0.08, d * 0.92, w * 0.94, h - bodyH * 0.1, d * 0.97, 'light');

    // Ventilatoare circulare cu grilaj de protecție pe partea stângă-centru (ating z = d)
    const fanAreaW = w * 0.66;
    const fanCx = w * 0.06 + fanAreaW / 2;
    const slotH = bodyH / fans;
    const r = Math.min(fanAreaW * 0.44, slotH * 0.42);
    for (let i = 0; i < fans; i++) {
      const cy = bodyY0 + (i + 0.5) * slotH;
      // Deschidere întunecată ventilator
      b.cyl(fanCx - r, cy - r, d * 0.91, fanCx + r, cy + r, d * 0.96, 'dark', { axis: 'z' });
      // Butuc central + pale/grilaj protecție metalic (atinge z = d)
      b.cyl(
        fanCx - r * 0.24,
        cy - r * 0.24,
        d * 0.95,
        fanCx + r * 0.24,
        cy + r * 0.24,
        d,
        'metal',
        { axis: 'z' },
      );
      b.box(fanCx - r * 0.95, cy - 0.008, d * 0.96, fanCx + r * 0.95, cy + 0.008, d, 'metal');
      b.box(fanCx - 0.008, cy - r * 0.95, d * 0.96, fanCx + 0.008, cy + r * 0.95, d, 'metal');
    }

    // Capac robineți / racorduri frigorifice pe dreapta
    b.box(w * 0.88, bodyY0 + bodyH * 0.1, d * 0.25, w, bodyY0 + bodyH * 0.4, d * 0.55, 'dark');

    return b.parts;
  },
};

/** Sistem panouri fotovoltaice / solare (1–6 module pe șine de aluminiu, plane sau înclinate). */
const mepSolar: ArchRecipe = {
  id: 'mep-solar',
  version: 1,
  build: ([w, h, d], p) => {
    const b = builder(w, h, d);
    const panels = int(p, 'panels', 3, 1, 6);
    const tilted = bool(p, 'tilted', true);

    const railH = Math.min(0.04, h * 0.25);
    const frameT = Math.min(0.032, w * 0.025, d * 0.04);

    // Șine de montaj din aluminiu pe toată lățimea (ating y=0, x=0..w)
    b.box(0, 0, d * 0.18, w, railH, d * 0.26, 'metal');
    b.box(0, 0, d * 0.74, w, railH, d * 0.82, 'metal');

    const gap = Math.min(0.024, w * 0.015);
    const pw = (w - gap * (panels - 1)) / panels;

    if (tilted && h > 0.14) {
      // Picioare spate de înclinare (ating z = 0)
      const legW = Math.min(0.04, pw * 0.1);
      for (let i = 0; i <= panels; i++) {
        const lx = Math.min(w - legW, Math.max(0, i * (pw + gap) - legW / 2));
        b.box(lx, railH, 0, lx + legW, h * 0.85, 0.05, 'metal');
      }
      // Module fotovoltaice înclinate (loft spre spate-sus z=0, y=h și față-jos z=d)
      for (let i = 0; i < panels; i++) {
        const x0 = i * (pw + gap);
        const x1 = x0 + pw;
        b.loft(x0, railH * 0.8, 0, x1, h, d, 'dark', { tx: 1, tz: 0.06, oz: -1 });
        // Cadru aluminiu lateral pe fiecare modul
        b.loft(x0, railH * 0.8, 0, x0 + frameT, h, d, 'metal', { tx: 1, tz: 0.06, oz: -1 });
        b.loft(x1 - frameT, railH * 0.8, 0, x1, h, d, 'metal', { tx: 1, tz: 0.06, oz: -1 });
        // Suprafață vitrată discretă deasupra
        b.loft(x0 + frameT, railH, 0.02, x1 - frameT, h * 0.99, d - 0.02, 'glass', {
          tx: 1,
          tz: 0.06,
          oz: -1,
        });
      }
    } else {
      // Montaj plan pe acoperiș înclinat (0..w × railH..h × 0..d)
      for (let i = 0; i < panels; i++) {
        const x0 = i * (pw + gap);
        const x1 = x0 + pw;
        // Ramă argintie aluminiu pe conturul X-Z (atinge y = h, z = 0..d)
        b.box(x0, railH, 0, x1, h * 0.85, d, 'dark');
        b.box(x0, railH, 0, x1, h, frameT, 'metal');
        b.box(x0, railH, d - frameT, x1, h, d, 'metal');
        b.box(x0, railH, frameT, x0 + frameT, h, d - frameT, 'metal');
        b.box(x1 - frameT, railH, frameT, x1, h, d - frameT, 'metal');
        // Grilaj fin celule monocristaline + sticlă protectoare
        b.box(x0 + frameT, h * 0.85, frameT, x1 - frameT, h, d - frameT, 'glass');
        b.box(
          (x0 + x1) / 2 - 0.006,
          h * 0.82,
          frameT,
          (x0 + x1) / 2 + 0.006,
          h * 0.92,
          d - frameT,
          'metal',
        );
      }
    }

    return b.parts;
  },
};

/** Stație de încărcare auto electric (Wallbox EV) — montată pe perete sau pe piedestal propriu. */
const mepEvCharger: ArchRecipe = {
  id: 'mep-ev-charger',
  version: 1,
  build: ([w, h, d], p) => {
    const b = builder(w, h, d);
    const pedestal = bool(p, 'pedestal', false);

    const boxY0 = pedestal && h > 0.7 ? h * 0.56 : 0;
    const boxH = h - boxY0;

    // Piedestal metalic opțional (atinge y = 0)
    if (pedestal && boxY0 > 0) {
      b.box(w * 0.08, 0, d * 0.05, w * 0.92, 0.03, d * 0.95, 'dark');
      b.box(w * 0.34, 0.03, d * 0.25, w * 0.66, boxY0, d * 0.65, 'metal');
    }

    // Carcasă Wallbox (0..w × boxY0..h × 0..d)
    const cableW = Math.min(0.045, w * 0.16);
    const mainX1 = w - cableW;
    b.box(0, boxY0, 0, mainX1, h, d * 0.88, 'body');
    // Fațadă frontală lucioasă întunecată (atinge z = d)
    b.box(mainX1 * 0.08, boxY0 + boxH * 0.06, d * 0.88, mainX1 * 0.92, h - boxH * 0.06, d, 'dark');
    // Bandă LED status încărcare
    b.box(mainX1 * 0.2, boxY0 + boxH * 0.74, d * 0.9, mainX1 * 0.8, boxY0 + boxH * 0.81, d, 'glow');
    // Priză Type 2
    const sr = Math.min(0.035, mainX1 * 0.22, boxH * 0.16);
    b.cyl(
      mainX1 / 2 - sr,
      boxY0 + boxH * 0.36 - sr,
      d * 0.9,
      mainX1 / 2 + sr,
      boxY0 + boxH * 0.36 + sr,
      d,
      'metal',
      { axis: 'z' },
    );

    // Suport cablu + conector lateral dreapta (atinge x = w)
    b.box(mainX1, boxY0 + boxH * 0.22, d * 0.2, w, boxY0 + boxH * 0.78, d * 0.72, 'dark');
    b.box(mainX1, boxY0 + boxH * 0.42, d * 0.35, w, boxY0 + boxH * 0.62, d * 0.82, 'metal');

    return b.parts;
  },
};

/** Cutie branșament exterior (contor electric / gaz) cu acoperiș înclinat de ploaie, vizor și țevi jos. */
const mepMeterBox: ArchRecipe = {
  id: 'mep-meter-box',
  version: 1,
  build: ([w, h, d]) => {
    const b = builder(w, h, d);
    const pipeH = Math.min(0.08, h * 0.14);
    const hoodH = Math.min(0.055, h * 0.1);
    const bodyY0 = pipeH;
    const bodyY1 = h - hoodH;
    const bodyH = bodyY1 - bodyY0;

    // Conducte alimentare intrare/ieșire jos (ating y = 0)
    const pr = Math.min(0.02, w * 0.05);
    b.box(w * 0.3 - pr, 0, d * 0.3, w * 0.3 + pr, bodyY0, d * 0.52, 'metal');
    b.box(w * 0.7 - pr, 0, d * 0.3, w * 0.7 + pr, bodyY0, d * 0.52, 'metal');

    // Carcasă rezistentă la intemperii (0..w × bodyY0..bodyY1 × 0..d*0.92)
    b.box(0, bodyY0, 0, w, bodyY1, d * 0.92, 'body');
    // Acoperiș ușor înclinat anti-ploaie sus (atinge y = h și z = d)
    b.loft(0, bodyY1, 0, w, h, d, 'light', { tx: 1, tz: 0.4, oz: -1 });
    // Ușă frontală cu vizor vitrat de citire contor și yală metalică
    const m = Math.min(0.025, w * 0.06, bodyH * 0.06);
    b.box(m, bodyY0 + m, d * 0.92, w - m, bodyY1 - m, d * 0.98, 'light');
    // Vizor sticlă semi-transparentă
    b.box(w * 0.24, bodyY0 + bodyH * 0.54, d * 0.94, w * 0.76, bodyY0 + bodyH * 0.8, d, 'glass');
    // Încuietoare metalică
    b.box(w * 0.8, bodyY0 + bodyH * 0.4, d * 0.94, w * 0.9, bodyY0 + bodyH * 0.54, d, 'metal');

    return b.parts;
  },
};

export const EXTERIOR_MEP_RECIPES: readonly ArchRecipe[] = [
  mepOutdoorUnit,
  mepSolar,
  mepEvCharger,
  mepMeterBox,
];
