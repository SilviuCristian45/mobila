// Rețete procedurale pentru instalații termice & încălzire: calorifere/portprosop, centrală murală,
// încălzire în pardoseală (serpentine PEX), casetă distribuitor și termostat smart.
import { builder } from '../parts';
import { int, perimeterFrame, str, type ArchRecipe } from '../exterior/helpers';

/** Calorifer / radiator (panou oțel, elemenți aluminiu/fontă sau portprosop baie) cu robineți termostatați. */
const heatRadiator: ArchRecipe = {
  id: 'heat-radiator',
  version: 1,
  build: ([w, h, d], p) => {
    const b = builder(w, h, d);
    const style = str(p, 'style', 'panel');

    const valveW = Math.min(0.07, w * 0.12);
    const bodyX1 = w - valveW;
    const bodyZ0 = d * 0.22;

    // Console de prindere pe perete (ating z = 0)
    const brkW = Math.min(0.03, bodyX1 * 0.08);
    for (const fx of [0.16, 0.84]) {
      const bx = bodyX1 * fx - brkW / 2;
      b.box(bx, h * 0.15, 0, bx + brkW, h * 0.85, bodyZ0, 'metal');
    }

    if (style === 'towel') {
      // Radiator tip scară (portprosop baie)
      const colW = Math.min(0.04, bodyX1 * 0.1);
      const colZ0 = bodyZ0;
      const colZ1 = d * 0.88;
      // Colectori verticali stânga/dreapta (ating x=0, y=0..h)
      b.box(0, 0, colZ0, colW, h, colZ1, 'metal');
      b.box(bodyX1 - colW, 0, colZ0, bodyX1, h, colZ1, 'metal');
      // Bare orizontale încălzite (ating z = d)
      const bars = Math.max(5, Math.min(16, Math.round(h / 0.1)));
      const bh = Math.min(0.022, (h / bars) * 0.45);
      for (let i = 0; i < bars; i++) {
        const by = 0.04 + ((h - 0.08 - bh) * i) / (bars - 1);
        b.box(colW, by, colZ0 + (d - colZ0) * 0.25, bodyX1 - colW, by + bh, d, 'body');
      }
    } else if (style === 'column') {
      // Calorifer cu elemenți verticali (aluminiu / fontă)
      const elems = Math.max(4, Math.min(20, Math.round(bodyX1 / 0.08)));
      const step = bodyX1 / elems;
      const gap = Math.min(0.012, step * 0.2);
      // Colectori orizontali jos/sus
      b.box(
        0,
        h * 0.06,
        bodyZ0 + (d - bodyZ0) * 0.25,
        bodyX1,
        h * 0.14,
        bodyZ0 + (d - bodyZ0) * 0.75,
        'metal',
      );
      b.box(
        0,
        h * 0.86,
        bodyZ0 + (d - bodyZ0) * 0.25,
        bodyX1,
        h * 0.94,
        bodyZ0 + (d - bodyZ0) * 0.75,
        'metal',
      );
      for (let i = 0; i < elems; i++) {
        const ex0 = i * step + (i === 0 ? 0 : gap / 2);
        const ex1 = (i + 1) * step - (i === elems - 1 ? 0 : gap / 2);
        b.box(ex0, 0, bodyZ0, ex1, h, d, 'body');
      }
    } else {
      // Calorifer tip panou oțel cu grilă convector sus și nervuri frontale
      const topGrilleH = Math.min(0.028, h * 0.06);
      b.box(0, 0, bodyZ0, bodyX1, h - topGrilleH, d * 0.94, 'body');
      b.box(0, h - topGrilleH, bodyZ0, bodyX1, h, d * 0.94, 'dark');
      // Nervuri verticale decorative pe panoul frontal (ating z = d)
      const ribs = Math.max(4, Math.min(18, Math.round(bodyX1 / 0.075)));
      const rw = Math.min(0.018, (bodyX1 / ribs) * 0.35);
      for (let i = 0; i < ribs; i++) {
        const rx = (bodyX1 * (i + 0.5)) / ribs;
        b.box(rx - rw / 2, 0.015, d * 0.94, rx + rw / 2, h - topGrilleH - 0.015, d, 'light');
      }
    }

    // Robinet tur + cap termostatat sus dreapta și robinet retur jos dreapta (atinge x = w)
    const vz0 = bodyZ0 + (d - bodyZ0) * 0.3;
    const vz1 = bodyZ0 + (d - bodyZ0) * 0.7;
    b.box(bodyX1, h * 0.84, vz0, bodyX1 + valveW * 0.45, h * 0.9, vz1, 'metal');
    b.box(
      bodyX1 + valveW * 0.45,
      h * 0.82,
      vz0 - 0.005,
      w,
      h * 0.92,
      Math.min(d, vz1 + 0.005),
      'ceramic',
    );
    b.box(bodyX1, h * 0.08, vz0, bodyX1 + valveW * 0.65, h * 0.14, vz1, 'metal');

    return b.parts;
  },
};

/** Centrală termică murală pe gaz (carcasă albă, afișaj digital, coș evacuare coaxial sus și racorduri jos). */
const heatBoiler: ArchRecipe = {
  id: 'heat-boiler',
  version: 1,
  build: ([w, h, d]) => {
    const b = builder(w, h, d);
    const flueH = Math.min(0.14, h * 0.18);
    const pipeH = Math.min(0.11, h * 0.15);
    const bodyY0 = pipeH;
    const bodyY1 = h - flueH;
    const bodyH = bodyY1 - bodyY0;

    // Carcasă principală centrală (0..w × pipeH..h-flueH × 0..d)
    b.box(0, bodyY0, 0, w, bodyY1, d * 0.94, 'ceramic');
    b.box(0.01, bodyY0 + 0.01, d * 0.94, w - 0.01, bodyY1 - 0.01, d, 'light');

    // Panou de comandă digital + butoane rotative jos pe față
    const panH = Math.min(0.12, bodyH * 0.22);
    const panY0 = bodyY0 + Math.min(0.04, bodyH * 0.08);
    b.box(w * 0.14, panY0, d * 0.95, w * 0.86, panY0 + panH, d, 'dark');
    b.box(w * 0.36, panY0 + panH * 0.28, d * 0.96, w * 0.64, panY0 + panH * 0.72, d, 'glow');
    // Două butoane rotative laterale
    b.box(w * 0.2, panY0 + panH * 0.3, d * 0.96, w * 0.28, panY0 + panH * 0.7, d, 'metal');
    b.box(w * 0.72, panY0 + panH * 0.3, d * 0.96, w * 0.8, panY0 + panH * 0.7, d, 'metal');

    // Coș evacuare gaze arse coaxial sus (atinge y = h)
    const fr = Math.min(0.055, w * 0.15, d * 0.18);
    b.cyl(w / 2 - fr, bodyY1, d * 0.42 - fr, w / 2 + fr, h, d * 0.42 + fr, 'metal');
    b.box(w / 2 - fr * 0.85, h - fr * 1.4, 0, w / 2 + fr * 0.85, h - fr * 0.2, d * 0.42, 'metal');

    // 5 racorduri inferioare (tur/retur încălzire, apă caldă/rece, gaz) — ating y = 0
    const pr = Math.min(0.014, w * 0.035);
    for (let i = 0; i < 5; i++) {
      const px = w * (0.18 + i * 0.16);
      b.box(
        px - pr,
        0,
        d * 0.32 - pr,
        px + pr,
        bodyY0,
        d * 0.32 + pr,
        i === 2 ? 'accent' : 'metal',
      );
      b.box(
        px - pr * 1.4,
        pipeH * 0.35,
        d * 0.32 - pr * 1.4,
        px + pr * 1.4,
        pipeH * 0.6,
        d * 0.32 + pr * 1.4,
        'dark',
      );
    }

    return b.parts;
  },
};

/** Încălzire în pardoseală (placă izolatoare cu nuturi + circuit serpentine țeavă PEX). */
const heatUnderfloor: ArchRecipe = {
  id: 'heat-underfloor',
  version: 1,
  build: ([w, h, d], p) => {
    const b = builder(w, h, d);
    const loops = int(p, 'loops', 6, 4, 12);

    // Strat termoizolant + folie reflexivă (atinge 0..w, y=0, 0..d)
    const baseH = h * 0.55;
    b.box(0, 0, 0, w, baseH, d, 'light');
    // Bandă perimetrală dilatare pe conturul X-Z (0..w × 0..d)
    const border = Math.min(0.025, w * 0.02, d * 0.02);
    b.box(0, baseH, 0, w, h, border, 'dark');
    b.box(0, baseH, d - border, w, h, d, 'dark');
    b.box(0, baseH, border, border, h, d - border, 'dark');
    b.box(w - border, baseH, border, w, h, d - border, 'dark');

    // Țeavă PEX în serpentine paralele pe direcția X, conectate alternativ la capete (atinge y = h)
    const pad = Math.min(0.14, w * 0.08, d * 0.08);
    const x0 = pad;
    const x1 = w - pad;
    const z0 = pad;
    const z1 = d - pad;
    const pipeT = Math.min(0.024, (z1 - z0) / (loops * 2.5));
    const step = (z1 - z0 - pipeT) / Math.max(1, loops - 1);

    for (let i = 0; i < loops; i++) {
      const pz = z0 + i * step;
      b.box(x0, baseH, pz, x1, h, pz + pipeT, 'accent');
      // Cot de întoarcere între două trasee vecine
      if (i < loops - 1) {
        const turnX0 = i % 2 === 0 ? x1 - pipeT : x0;
        const turnX1 = i % 2 === 0 ? x1 : x0 + pipeT;
        b.box(turnX0, baseH, pz + pipeT, turnX1, h, pz + step, 'accent');
      }
    }

    return b.parts;
  },
};

/** Casetă distribuitor-colector încălzire (cu bare tur/retur metalice, debitmetre și circuite PEX). */
const heatManifold: ArchRecipe = {
  id: 'heat-manifold',
  version: 1,
  build: ([w, h, d], p) => {
    const b = builder(w, h, d);
    const circuits = int(p, 'circuits', 6, 3, 10);

    const frameT = Math.min(0.028, w * 0.06, h * 0.06);
    // Cutie metalică încastrată/aparentă (0..w × 0..h × 0..d)
    b.box(0, 0, 0, w, h, d * 0.25, 'dark');
    perimeterFrame(b, 0, w, 0, h, d * 0.25, d, frameT, 'body', true);

    const ix0 = frameT + 0.02;
    const ix1 = w - frameT - 0.02;
    const barZ0 = d * 0.38;
    const barZ1 = d * 0.72;
    const topBarY = h * 0.72;
    const botBarY = h * 0.46;

    // Bară colectoare tur (sus) + retur (jos) din alamă/inox
    b.box(ix0, topBarY - 0.022, barZ0, ix1, topBarY + 0.022, barZ1, 'metal');
    b.box(ix0, botBarY - 0.022, barZ0, ix1, botBarY + 0.022, barZ1, 'metal');

    // Circuite individuale (debitmetre + actuatoare + țevi coborâtoare)
    const span = ix1 - ix0 - 0.04;
    const cw = Math.min(0.016, span / (circuits * 2.5));
    for (let i = 0; i < circuits; i++) {
      const cx = ix0 + 0.02 + (span * (i + 0.5)) / circuits;
      // Debitmetru pe tur
      b.box(cx - cw, topBarY + 0.022, barZ0, cx + cw, topBarY + 0.065, barZ1, 'accent');
      // Actuator alb pe retur
      b.box(
        cx - cw * 1.1,
        botBarY + 0.022,
        barZ0,
        cx + cw * 1.1,
        botBarY + 0.075,
        barZ1,
        'ceramic',
      );
      // Țeavă coborâtoare PEX spre pardoseală
      b.box(
        cx - cw * 0.7,
        frameT,
        barZ0 + 0.004,
        cx + cw * 0.7,
        topBarY - 0.022,
        barZ1 - 0.004,
        'accent',
      );
    }

    return b.parts;
  },
};

/** Termostat ambiental smart (pătrat sau rotund, ecran luminat și inel metalic). */
const heatThermostat: ArchRecipe = {
  id: 'heat-thermostat',
  version: 1,
  build: ([w, h, d], p) => {
    const b = builder(w, h, d);
    const shape = str(p, 'shape', 'square');

    if (shape === 'round') {
      b.cyl(0, 0, 0, w, h, d * 0.72, 'metal', { axis: 'z' });
      b.cyl(w * 0.1, h * 0.1, d * 0.72, w * 0.9, h * 0.9, d * 0.94, 'dark', { axis: 'z' });
      b.cyl(w * 0.28, h * 0.28, d * 0.94, w * 0.72, h * 0.72, d, 'glow', { axis: 'z' });
    } else {
      b.box(0, 0, 0, w, h, d * 0.62, 'body');
      const m = Math.min(0.01, w * 0.1, h * 0.1);
      b.box(m, m, d * 0.62, w - m, h - m, d * 0.92, 'dark');
      b.box(w * 0.22, h * 0.28, d * 0.92, w * 0.78, h * 0.74, d, 'glow');
      b.box(w * 0.35, h * 0.12, d * 0.92, w * 0.65, h * 0.2, d, 'metal');
    }
    return b.parts;
  },
};

export const THERMAL_RECIPES: readonly ArchRecipe[] = [
  heatRadiator,
  heatBoiler,
  heatUnderfloor,
  heatManifold,
  heatThermostat,
];
