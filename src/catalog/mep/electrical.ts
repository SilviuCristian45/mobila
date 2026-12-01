// Rețete procedurale pentru instalații electrice: tablou siguranțe, prize, întrerupătoare, spoturi LED, aplice, senzori, trasee cablu.
import { builder } from '../parts';
import { bool, int, perimeterFrame, str, type ArchRecipe } from '../exterior/helpers';

/** Tablou electric (siguranțe automate pe șină DIN, ușă vitrată/plină și tuburi cablaj). */
const elecPanel: ArchRecipe = {
  id: 'elec-panel',
  version: 1,
  build: ([w, h, d], p) => {
    const b = builder(w, h, d);
    const rows = int(p, 'rows', 2, 1, 4);
    const doorType = str(p, 'doorType', 'glass');
    const conduit = bool(p, 'conduit', true);

    const stubH = conduit ? Math.min(0.06, h * 0.14) : 0;
    const bodyY0 = stubH;
    const bodyY1 = h - stubH;
    const bodyH = bodyY1 - bodyY0;
    const wallT = Math.min(0.022, w * 0.08, bodyH * 0.08);
    const doorT = Math.min(0.018, d * 0.22);

    // Tuburi de intrare/ieșire cabluri sus și jos (ating y=0 și y=h când conduit=true)
    if (conduit && stubH > 0.005) {
      const nStubs = Math.min(4, Math.max(2, Math.floor(w / 0.1)));
      const sr = Math.min(0.016, w / (nStubs * 4), d * 0.25);
      for (let i = 0; i < nStubs; i++) {
        const cx = (w * (i + 1)) / (nStubs + 1);
        b.box(cx - sr, 0, d * 0.25, cx + sr, bodyY0, d * 0.55, 'dark');
        b.box(cx - sr, bodyY1, d * 0.25, cx + sr, h, d * 0.55, 'dark');
      }
    }

    // Carcasă principală (atinge x=0..w, z=0..d-doorT)
    b.box(0, bodyY0, 0, w, bodyY1, d - doorT, 'body');

    // Interior: șine DIN + module siguranțe (MCB)
    const ix0 = wallT;
    const ix1 = w - wallT;
    const iy0 = bodyY0 + wallT;
    const iy1 = bodyY1 - wallT;
    const rowH = (iy1 - iy0) / rows;
    const brkZ0 = Math.max(0, d - doorT - Math.min(0.028, d * 0.3));
    const brkZ1 = d - doorT;
    if (ix1 - ix0 > 0.06 && rowH > 0.03) {
      for (let r = 0; r < rows; r++) {
        const ry = iy0 + (r + 0.5) * rowH;
        const bh = Math.min(0.055, rowH * 0.65);
        // Șină DIN metalică
        b.box(ix0, ry - 0.008, brkZ0, ix1, ry + 0.008, brkZ0 + 0.006, 'metal');
        // Siguranțe modulare + comutatoare închise
        const count = Math.max(2, Math.min(8, Math.floor((ix1 - ix0) / 0.035)));
        const mw = (ix1 - ix0) / count;
        for (let k = 0; k < count; k++) {
          const mx0 = ix0 + k * mw + 0.002;
          const mx1 = ix0 + (k + 1) * mw - 0.002;
          if (mx1 <= mx0) continue;
          b.box(
            mx0,
            ry - bh / 2,
            brkZ0,
            mx1,
            ry + bh / 2,
            brkZ1,
            k === 0 && r === 0 ? 'accent' : 'light',
          );
          b.box(
            mx0 + (mx1 - mx0) * 0.25,
            ry - bh * 0.14,
            brkZ1,
            mx1 - (mx1 - mx0) * 0.25,
            ry + bh * 0.14,
            Math.min(d, brkZ1 + 0.008),
            'dark',
          );
        }
      }
    }

    // Ușa tabloului (atinge z = d)
    if (doorType === 'glass') {
      perimeterFrame(b, 0, w, bodyY0, bodyY1, d - doorT, d, wallT * 1.1, 'light', true);
      b.box(ix0, iy0, d - doorT * 0.55, ix1, iy1, d - doorT * 0.25, 'glass');
      // Încuietoare metalică pe dreapta
      b.box(
        w - wallT * 1.1,
        bodyY0 + bodyH * 0.44,
        d - doorT,
        w - wallT * 0.2,
        bodyY0 + bodyH * 0.56,
        d,
        'metal',
      );
    } else if (doorType === 'solid') {
      b.box(0, bodyY0, d - doorT, w, bodyY1, d, 'light');
      b.box(
        w - wallT * 1.4,
        bodyY0 + bodyH * 0.42,
        d - doorT * 0.3,
        w - wallT * 0.5,
        bodyY0 + bodyH * 0.58,
        d,
        'metal',
      );
    } else {
      // Deschis: ramă frontală subțire pe margine (atinge z = d)
      perimeterFrame(b, 0, w, bodyY0, bodyY1, d - doorT, d, wallT * 0.9, 'light', true);
    }

    return b.parts;
  },
};

/** Priză electrică (1–4 posturi Schuko încastrate, cleme metalice împământare, USB opțional). */
const elecOutlet: ArchRecipe = {
  id: 'elec-outlet',
  version: 1,
  build: ([w, h, d], p) => {
    const b = builder(w, h, d);
    const gangs = int(p, 'gangs', 2, 1, 4);
    const usb = bool(p, 'usb', false);

    // Doză spate + ramă perimetrală (0..w × 0..h × 0..d)
    const rimT = Math.min(0.012, w * 0.08, h * 0.14);
    b.box(0, 0, 0, w, h, d * 0.55, 'body');
    perimeterFrame(b, 0, w, 0, h, d * 0.55, d, rimT, 'light', true);

    const ix0 = rimT;
    const ix1 = w - rimT;
    const iy0 = rimT;
    const iy1 = h - rimT;
    const gw = (ix1 - ix0) / gangs;
    const gh = iy1 - iy0;

    for (let i = 0; i < gangs; i++) {
      const gx0 = ix0 + i * gw + 0.002;
      const gx1 = ix0 + (i + 1) * gw - 0.002;
      const cx = (gx0 + gx1) / 2;
      const cy = (iy0 + iy1) / 2;
      const cellW = gx1 - gx0;
      const wellR = Math.min(cellW * 0.34, gh * 0.34);

      // Plăcuță modul + locaș priză Schuko
      b.box(gx0, iy0 + 0.002, d * 0.55, gx1, iy1 - 0.002, d * 0.78, 'ceramic');
      if (usb && i === gangs - 1 && gangs > 1) {
        // Modul dublu USB-A / USB-C
        const uw = Math.min(0.016, cellW * 0.35);
        b.box(
          cx - uw / 2,
          cy + wellR * 0.25,
          d * 0.78,
          cx + uw / 2,
          cy + wellR * 0.5,
          d * 0.96,
          'dark',
        );
        b.box(
          cx - uw * 0.4,
          cy - wellR * 0.45,
          d * 0.78,
          cx + uw * 0.4,
          cy - wellR * 0.22,
          d * 0.96,
          'metal',
        );
      } else if (wellR > 0.008) {
        // Adâncitură circulară + borne + cleme împământare metalice
        b.box(cx - wellR, cy - wellR, d * 0.78, cx + wellR, cy + wellR, d * 0.9, 'accent');
        const pinR = Math.max(0.0025, wellR * 0.16);
        const pinOff = wellR * 0.45;
        b.box(
          cx - pinOff - pinR,
          cy - pinR,
          d * 0.88,
          cx - pinOff + pinR,
          cy + pinR,
          d * 0.98,
          'dark',
        );
        b.box(
          cx + pinOff - pinR,
          cy - pinR,
          d * 0.88,
          cx + pinOff + pinR,
          cy + pinR,
          d * 0.98,
          'dark',
        );
        // Cleme împământare sus/jos
        b.box(
          cx - pinR * 0.8,
          cy + wellR * 0.65,
          d * 0.84,
          cx + pinR * 0.8,
          cy + wellR,
          d,
          'metal',
        );
        b.box(
          cx - pinR * 0.8,
          cy - wellR,
          d * 0.84,
          cx + pinR * 0.8,
          cy - wellR * 0.65,
          d,
          'metal',
        );
      }
    }
    return b.parts;
  },
};

/** Întrerupător / comutator electric modular (1–3 clapete, indicator LED discret). */
const elecSwitch: ArchRecipe = {
  id: 'elec-switch',
  version: 1,
  build: ([w, h, d], p) => {
    const b = builder(w, h, d);
    const gangs = int(p, 'gangs', 1, 1, 3);
    const led = bool(p, 'led', true);

    const rim = Math.min(0.012, w * 0.12, h * 0.14);
    b.box(0, 0, 0, w, h, d * 0.5, 'body');
    perimeterFrame(b, 0, w, 0, h, d * 0.5, d * 0.78, rim, 'light', true);

    const ix0 = rim + 0.002;
    const ix1 = w - rim - 0.002;
    const iy0 = rim + 0.002;
    const iy1 = h - rim - 0.002;
    const gw = (ix1 - ix0) / gangs;
    const gap = Math.min(0.004, gw * 0.08);

    for (let i = 0; i < gangs; i++) {
      const x0 = ix0 + i * gw + gap / 2;
      const x1 = ix0 + (i + 1) * gw - gap / 2;
      if (x1 <= x0) continue;
      // Clapetă basculantă în relief (atinge z = d)
      b.box(x0, iy0, d * 0.5, x1, iy1, d * 0.9, 'ceramic');
      b.box(x0 + 0.002, (iy0 + iy1) / 2, d * 0.9, x1 - 0.002, iy1 - 0.002, d, 'light');
      if (led) {
        const xm = (x0 + x1) / 2;
        const lw = Math.min(0.014, (x1 - x0) * 0.35);
        b.box(
          xm - lw / 2,
          iy0 + (iy1 - iy0) * 0.18,
          d * 0.88,
          xm + lw / 2,
          iy0 + (iy1 - iy0) * 0.25,
          d * 0.96,
          'glow',
        );
      }
    }
    return b.parts;
  },
};

/** Spot LED / panou iluminat tavan (rotund, pătrat sau liniar LED). */
const elecSpot: ArchRecipe = {
  id: 'elec-spot',
  version: 1,
  build: ([w, h, d], p) => {
    const b = builder(w, h, d);
    const shape = str(p, 'shape', 'round');

    const flangeH = Math.min(0.016, h * 0.35);
    if (shape === 'round') {
      // Radiator superior ascuns (atinge y = h)
      b.cyl(w * 0.14, flangeH, d * 0.14, w * 0.86, h, d * 0.86, 'dark');
      // Ramă metalică exterioară la nivelul tavanului (atinge x=0..w, z=0..d)
      b.cyl(0, flangeH * 0.25, 0, w, flangeH, d, 'metal');
      // Difuzor luminos LED (atinge y = 0)
      b.cyl(w * 0.14, 0, d * 0.14, w * 0.86, flangeH * 0.65, d * 0.86, 'glow');
    } else if (shape === 'linear') {
      // Profil liniar architectural LED
      b.box(0, flangeH * 0.4, 0, w, h, d, 'metal');
      const pad = Math.min(0.012, w * 0.05, d * 0.12);
      b.box(pad, 0, pad, w - pad, flangeH * 0.5, d - pad, 'glow');
    } else {
      // Panou / spot LED pătrat
      b.box(w * 0.1, flangeH, d * 0.1, w * 0.9, h, d * 0.9, 'dark');
      b.box(0, flangeH * 0.25, 0, w, flangeH, d, 'body');
      const pad = Math.min(0.018, w * 0.12, d * 0.12);
      b.box(pad, 0, pad, w - pad, flangeH * 0.45, d - pad, 'glow');
    }
    return b.parts;
  },
};

/** Aplică de perete / lampă LED arhitecturală (sus-jos, liniară sau glob). */
const elecSconce: ArchRecipe = {
  id: 'elec-sconce',
  version: 1,
  build: ([w, h, d], p) => {
    const b = builder(w, h, d);
    const style = str(p, 'style', 'updown');

    const plateD = Math.min(0.025, d * 0.28);
    if (style === 'globe') {
      b.box(w * 0.2, h * 0.2, 0, w * 0.8, h * 0.8, plateD, 'metal');
      b.box(w * 0.42, h * 0.42, plateD, w * 0.58, h * 0.58, d * 0.42, 'metal');
      b.sph(0, 0, d * 0.25, w, h, d, 'glow');
    } else if (style === 'linear') {
      b.box(w * 0.08, h * 0.15, 0, w * 0.92, h * 0.85, plateD, 'metal');
      b.box(0, h * 0.2, plateD, w, h * 0.8, d * 0.72, 'dark');
      b.box(0, 0, d * 0.35, w, h, d, 'glow');
    } else {
      // Arhitecturală up/down cu difuzoare sus și jos
      b.box(w * 0.08, h * 0.1, 0, w * 0.92, h * 0.9, plateD, 'metal');
      const cap = Math.min(0.02, h * 0.16);
      b.box(0, cap, plateD * 0.6, w, h - cap, d, 'body');
      b.box(w * 0.06, 0, plateD, w * 0.94, cap, d * 0.95, 'glow');
      b.box(w * 0.06, h - cap, plateD, w * 0.94, h, d * 0.95, 'glow');
    }
    return b.parts;
  },
};

/** Senzor de fum / detector gaz montat pe tavan. */
const elecSensor: ArchRecipe = {
  id: 'elec-sensor',
  version: 1,
  build: ([w, h, d]) => {
    const b = builder(w, h, d);
    // Baza de montaj pe tavan (atinge x=0..w, z=0..d, y=h)
    b.cyl(0, h * 0.65, 0, w, h, d, 'light');
    // Bandă de fante de ventilație întunecate
    b.cyl(w * 0.08, h * 0.38, d * 0.08, w * 0.92, h * 0.65, d * 0.92, 'dark');
    // Capac frontal inferior (atinge y = 0)
    b.cyl(w * 0.06, h * 0.06, d * 0.06, w * 0.94, h * 0.38, d * 0.94, 'ceramic');
    // Buton test central + LED stare
    b.cyl(w * 0.36, 0, d * 0.36, w * 0.64, h * 0.08, d * 0.64, 'light');
    b.box(w * 0.68, 0.002, d * 0.46, w * 0.78, h * 0.1, d * 0.54, 'glow');
    return b.parts;
  },
};

/** Traseu cabluri / canal cablu / tuburi protecție electrice. */
const elecConduit: ArchRecipe = {
  id: 'elec-conduit',
  version: 1,
  build: ([w, h, d], p) => {
    const b = builder(w, h, d);
    const style = str(p, 'style', 'tray');

    if (style === 'trunking') {
      // Canal cablu PVC curat cu capac și bandă separator
      b.box(0, 0, 0, w, h, d * 0.85, 'body');
      b.box(0, h * 0.06, d * 0.85, w, h * 0.94, d, 'light');
      b.box(0, h * 0.46, d * 0.86, w, h * 0.54, d, 'accent');
    } else if (style === 'pipes') {
      // 3 tuburi paralele cu cleme de prindere pe perete
      const n = 3;
      const r = Math.min(h / (n * 2.4), d * 0.42);
      const brackets = Math.max(2, Math.min(8, Math.round(w / 0.6) + 1));
      for (let k = 0; k < brackets; k++) {
        const bx = ((w - 0.024) * k) / (brackets - 1);
        b.box(bx, 0, 0, bx + 0.024, h, d * 0.45, 'metal');
      }
      for (let i = 0; i < n; i++) {
        const cy = (h * (i + 0.5)) / n;
        const y0 = i === 0 ? 0 : cy - r;
        const y1 = i === n - 1 ? h : cy + r;
        b.box(0, y0, d - r * 2, w, y1, d, i === 1 ? 'accent' : 'dark');
      }
    } else {
      // Pat de cabluri metalic perforat (tray) + cabluri interioare
      const t = Math.min(0.008, h * 0.15, d * 0.15);
      b.box(0, 0, 0, w, t, d, 'metal');
      b.box(0, t, 0, w, h, t, 'metal');
      b.box(0, t, d - t, w, h, d, 'metal');
      // Console prindere perete
      const brackets = Math.max(2, Math.min(8, Math.round(w / 0.7) + 1));
      for (let k = 0; k < brackets; k++) {
        const bx = ((w - 0.025) * k) / (brackets - 1);
        b.box(bx, 0, 0, bx + 0.025, h * 0.9, d * 0.95, 'dark');
      }
      // Manunchi cabluri în interior
      b.box(
        0.01,
        t,
        t + (d - 2 * t) * 0.15,
        w - 0.01,
        h * 0.65,
        d - t - (d - 2 * t) * 0.15,
        'dark',
      );
    }
    return b.parts;
  },
};

export const ELECTRICAL_RECIPES: readonly ArchRecipe[] = [
  elecPanel,
  elecOutlet,
  elecSwitch,
  elecSpot,
  elecSconce,
  elecSensor,
  elecConduit,
];
