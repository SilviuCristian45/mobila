// Rețete procedurale pentru răcire, aer condiționat și ventilație (HVAC):
// unitate internă AC split, casetă AC tavan, recuperator HRV, tubulatură ventilație, grilă/anemostat.
import { builder } from '../parts';
import { int, perimeterFrame, str, type ArchRecipe } from '../exterior/helpers';

/** Unitate internă aer condiționat (split de perete) cu fante evacuare, deflector și indicator LED. */
const hvacAcIndoor: ArchRecipe = {
  id: 'hvac-ac-indoor',
  version: 1,
  build: ([w, h, d]) => {
    const b = builder(w, h, d);
    const lipH = Math.min(0.055, h * 0.22);

    // Suport spate și carcasă principală (0..w × 0..h × 0..d)
    b.box(0, 0, 0, w, h, d * 0.2, 'light');
    b.box(0, lipH, d * 0.2, w, h * 0.9, d * 0.96, 'ceramic');
    // Capac superior teșit cu grilă admisie aer (atinge y = h)
    b.loft(0, h * 0.9, d * 0.2, w, h, d * 0.96, 'light', { tx: 1, tz: 0.72, oz: -1 });
    // Panou frontal curat (atinge z = d)
    b.box(w * 0.015, lipH + 0.01, d * 0.96, w * 0.985, h * 0.88, d, 'body');
    // Fantă evacuare aer rece jos + deflector mobil
    b.box(w * 0.06, 0, d * 0.2, w * 0.94, lipH, d * 0.88, 'dark');
    b.box(w * 0.06, 0, d * 0.72, w * 0.94, lipH * 0.35, d * 0.98, 'light');
    // Bandă laterală stânga/dreapta sub fantă (atinge x=0..w, y=0)
    b.box(0, 0, d * 0.2, w * 0.06, lipH, d * 0.94, 'ceramic');
    b.box(w * 0.94, 0, d * 0.2, w, lipH, d * 0.94, 'ceramic');
    // Afișaj discret temperatură (LED) pe partea dreaptă
    b.box(w * 0.78, h * 0.48, d * 0.96, w * 0.9, h * 0.62, d, 'glow');

    return b.parts;
  },
};

/** Unitate AC de tavan tip casetă (4 direcții de refulare + grilă centrală de aspirație). */
const hvacAcCassette: ArchRecipe = {
  id: 'hvac-ac-cassette',
  version: 1,
  build: ([w, h, d]) => {
    const b = builder(w, h, d);
    const panelH = Math.min(0.045, h * 0.28);
    // Corp metalic încastrat în plafon (atinge y = h)
    b.box(w * 0.1, panelH, d * 0.1, w * 0.9, h, d * 0.9, 'metal');
    // Panou decorativ vizibil la nivelul tavanului (atinge x=0..w, z=0..d, y=0)
    b.box(0, 0, 0, w, panelH, d, 'ceramic');

    // 4 fante perimetrale de refulare (întunecate, la fața inferioară)
    const slotW = Math.min(0.055, w * 0.08, d * 0.08);
    const off = Math.min(0.08, w * 0.12, d * 0.12);
    const sH = Math.min(0.012, panelH * 0.4);
    b.box(off + slotW, 0, off, w - off - slotW, sH, off + slotW, 'dark');
    b.box(off + slotW, 0, d - off - slotW, w - off - slotW, sH, d - off, 'dark');
    b.box(off, 0, off + slotW, off + slotW, sH, d - off - slotW, 'dark');
    b.box(w - off - slotW, 0, off + slotW, w - off, sH, d - off - slotW, 'dark');

    // Grilă centrală de aspirație cu lamele
    const gx0 = off + slotW * 1.5;
    const gx1 = w - gx0;
    const gz0 = off + slotW * 1.5;
    const gz1 = d - gz0;
    if (gx1 > gx0 + 0.1 && gz1 > gz0 + 0.1) {
      b.box(gx0, 0, gz0, gx1, sH, gz1, 'light');
      const slats = 6;
      const step = (gz1 - gz0) / slats;
      for (let i = 1; i < slats; i++) {
        const sz = gz0 + i * step;
        b.box(gx0 + 0.01, 0, sz - 0.004, gx1 - 0.01, sH * 0.9, sz + 0.004, 'dark');
      }
    }
    return b.parts;
  },
};

/** Unitate centrală de ventilație cu recuperare de căldură (HRV) cu 4 ștuțuri superioare de tubulatură. */
const hvacHrv: ArchRecipe = {
  id: 'hvac-hrv',
  version: 1,
  build: ([w, h, d]) => {
    const b = builder(w, h, d);
    const spigotH = Math.min(0.14, h * 0.18);
    const bodyH = h - spigotH;

    // Carcasă izolată acustic și termic (0..w × 0..bodyH × 0..d)
    b.box(0, 0, 0, w, bodyH, d * 0.94, 'body');
    // Panou frontal de mentenanță (filtre) + balamale + display
    perimeterFrame(b, 0, w, 0, bodyH, d * 0.94, d, Math.min(0.035, w * 0.06), 'light', true);
    b.box(w * 0.06, bodyH * 0.06, d * 0.94, w * 0.94, bodyH * 0.94, d * 0.98, 'light');
    // Display digital central + 2 capace acces filtre
    b.box(w * 0.34, bodyH * 0.62, d * 0.96, w * 0.66, bodyH * 0.8, d, 'dark');
    b.box(w * 0.4, bodyH * 0.67, d * 0.97, w * 0.6, bodyH * 0.75, d, 'glow');
    b.box(w * 0.12, bodyH * 0.16, d * 0.96, w * 0.45, bodyH * 0.48, d, 'accent');
    b.box(w * 0.55, bodyH * 0.16, d * 0.96, w * 0.88, bodyH * 0.48, d, 'accent');

    // 4 ștuțuri cilindrice metalice de conectare tubulatură sus (ating y = h)
    const r = Math.min(0.075, w * 0.095, d * 0.22);
    for (let i = 0; i < 4; i++) {
      const cx = (w * (i + 0.5)) / 4;
      b.cyl(cx - r, bodyH, d * 0.5 - r, cx + r, h, d * 0.5 + r, 'metal');
    }

    return b.parts;
  },
};

/** Tubulatură de ventilație (conductă rectangulară sau circulară spiro din tablă zincată cu flanșe și bride). */
const hvacDuct: ArchRecipe = {
  id: 'hvac-duct',
  version: 1,
  build: ([w, h, d], p) => {
    const b = builder(w, h, d);
    const shape = str(p, 'shape', 'rectangular');
    const sections = int(p, 'sections', 2, 1, 5);

    const flangeW = Math.min(0.025, w * 0.04);
    const rim = Math.min(0.018, h * 0.12, d * 0.12);

    if (shape === 'round') {
      // Conductă circulară spiro de-a lungul axei X (atinge x=0..w, y=0..h, z=0..d)
      b.cyl(0, rim, rim, w, h - rim, d - rim, 'metal', { axis: 'x' });
      // Coliere de îmbinare și suspensie pe tavan (ating y=0..h, z=0..d)
      for (let i = 0; i <= sections; i++) {
        const fx = ((w - flangeW) * i) / sections;
        b.cyl(fx, 0, 0, fx + flangeW, h, d, 'dark', { axis: 'x' });
      }
    } else {
      // Conductă rectangulară zincată cu flanșe la capete și la îmbinări
      b.box(0, rim, rim, w, h - rim, d - rim, 'metal');
      for (let i = 0; i <= sections; i++) {
        const fx = ((w - flangeW) * i) / sections;
        b.box(fx, 0, 0, fx + flangeW, h, d, 'dark');
      }
    }
    return b.parts;
  },
};

/** Grilă de ventilație / anemostat de tavan (pătrat cu lamele sau rotund cu difuzor conic). */
const hvacDiffuser: ArchRecipe = {
  id: 'hvac-diffuser',
  version: 1,
  build: ([w, h, d], p) => {
    const b = builder(w, h, d);
    const shape = str(p, 'shape', 'square');
    const flangeH = Math.min(0.022, h * 0.35);

    if (shape === 'round') {
      // Racord metalic superior (atinge y = h)
      b.cyl(w * 0.2, flangeH, d * 0.2, w * 0.8, h, d * 0.8, 'metal');
      // Ramă circulară vizibilă (atinge x=0..w, z=0..d)
      b.cyl(0, flangeH * 0.35, 0, w, flangeH, d, 'body');
      // Fantă inelară aer + disc central reglabil (atinge y = 0)
      b.cyl(w * 0.15, flangeH * 0.15, d * 0.15, w * 0.85, flangeH * 0.45, d * 0.85, 'dark');
      b.cyl(w * 0.28, 0, d * 0.28, w * 0.72, flangeH * 0.35, d * 0.72, 'ceramic');
    } else {
      // Plenum metalic sus (atinge y = h)
      b.box(w * 0.15, flangeH, d * 0.15, w * 0.85, h, d * 0.85, 'metal');
      // Ramă pătrată (0..w × 0..d) + conuri concentrice de difuzie (atinge y = 0)
      b.box(0, flangeH * 0.3, 0, w, flangeH, d, 'body');
      b.box(w * 0.12, flangeH * 0.1, d * 0.12, w * 0.88, flangeH * 0.4, d * 0.88, 'dark');
      b.box(w * 0.24, 0.004, d * 0.24, w * 0.76, flangeH * 0.3, d * 0.76, 'light');
      b.box(w * 0.34, 0, d * 0.34, w * 0.66, flangeH * 0.25, d * 0.66, 'dark');
      b.box(w * 0.4, 0, d * 0.4, w * 0.6, flangeH * 0.2, d * 0.6, 'body');
    }
    return b.parts;
  },
};

export const HVAC_RECIPES: readonly ArchRecipe[] = [
  hvacAcIndoor,
  hvacAcCassette,
  hvacHrv,
  hvacDuct,
  hvacDiffuser,
];
