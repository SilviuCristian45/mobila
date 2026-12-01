// Rețete procedurale pentru instalații sanitare & apă: boiler/puffer acumulare, coloană țevi, grup hidrofor, rigolă/sifon pardoseală.
import { builder } from '../parts';
import { int, type ArchRecipe } from '../exterior/helpers';

/** Boiler apă caldă / vas tampon (puffer) vertical cilindric cu izolație, termometru și racorduri laterale. */
const plumbTank: ArchRecipe = {
  id: 'plumb-tank',
  version: 1,
  build: ([w, h, d]) => {
    const b = builder(w, h, d);
    const stubW = Math.min(0.06, w * 0.12);
    const tankW = w - stubW;
    const footH = Math.min(0.06, h * 0.06);
    const capH = Math.min(0.08, h * 0.08);

    // Bază + picioare reglabile (atinge y = 0)
    b.cyl(tankW * 0.08, 0, d * 0.08, tankW * 0.92, footH, d * 0.92, 'dark');
    // Corp cilindric termoizolat principal (atinge x=0, z=0..d)
    b.cyl(0, footH, 0, tankW, h - capH, d, 'body');
    // Capac superior bombat + aerisitor metalic (atinge y = h)
    b.cyl(tankW * 0.05, h - capH, d * 0.05, tankW * 0.95, h - capH * 0.25, d * 0.95, 'light', {
      taper: 0.78,
    });
    b.cyl(tankW * 0.42, h - capH * 0.25, d * 0.42, tankW * 0.58, h, d * 0.58, 'metal');

    // Termometru analogic pe fața frontală
    const tr = Math.min(0.045, tankW * 0.1, h * 0.05);
    b.cyl(tankW / 2 - tr, h * 0.68 - tr, d * 0.92, tankW / 2 + tr, h * 0.68 + tr, d, 'dark', {
      axis: 'z',
    });

    // 4 racorduri hidraulice laterale din inox/alamă (ating x = w)
    const pr = Math.min(0.018, h * 0.025, d * 0.05);
    for (const fy of [0.22, 0.44, 0.66, 0.82]) {
      const py = h * fy;
      b.box(tankW * 0.85, py - pr, d / 2 - pr, w, py + pr, d / 2 + pr, 'metal');
    }

    return b.parts;
  },
};

/** Coloană / traseu vertical de țevi (scurgere + alimentare apă caldă/rece) cu coliere de fixare pe perete. */
const plumbPipes: ArchRecipe = {
  id: 'plumb-pipes',
  version: 1,
  build: ([w, h, d], p) => {
    const b = builder(w, h, d);
    const n = int(p, 'pipes', 3, 2, 4);

    // Console de fixare pe perete distribuite pe înălțime (ating z = 0, x = 0..w)
    const clamps = Math.max(2, Math.min(7, Math.round(h / 0.75) + 1));
    const clampH = Math.min(0.032, h * 0.04);
    for (let k = 0; k < clamps; k++) {
      const cy = ((h - clampH) * k) / (clamps - 1);
      b.box(0, cy, 0, w, cy + clampH, d * 0.55, 'metal');
    }

    // Țevi verticale paralele (prima e coloana groasă de canalizare, restul alimentare apă/încălzire)
    const slotW = w / n;
    for (let i = 0; i < n; i++) {
      const cx = (i + 0.5) * slotW;
      const isMain = i === 0;
      const rx = isMain ? Math.min(slotW * 0.44, d * 0.45) : Math.min(slotW * 0.24, d * 0.28);
      const x0 = Math.max(0, cx - rx);
      const x1 = Math.min(w, cx + rx);
      const z0 = Math.max(0, d - rx * 2);
      const role = isMain ? 'dark' : i === 1 ? 'accent' : 'metal';
      b.cyl(x0, 0, z0, x1, h, d, role);
    }

    return b.parts;
  },
};

/** Grup pompare / hidrofor cu vas de expansiune orizontal, motor electric și manometru. */
const plumbHydrophore: ArchRecipe = {
  id: 'plumb-hydrophore',
  version: 1,
  build: ([w, h, d]) => {
    const b = builder(w, h, d);
    const tankTop = h * 0.58;
    const footH = Math.min(0.055, h * 0.14);

    // Picioare de susținere la bază (ating y = 0, z = 0..d)
    const fw = Math.min(0.06, w * 0.14);
    b.box(w * 0.14, 0, 0, w * 0.14 + fw, footH, d, 'dark');
    b.box(w * 0.86 - fw, 0, 0, w * 0.86, footH, d, 'dark');

    // Vas de expansiune cilindric orizontal (atinge x = 0..w, z = 0..d)
    b.cyl(0, footH, 0, w, tankTop, d, 'body', { axis: 'x' });

    // Motor electric + cap pompă montate pe suport deasupra vasului
    b.box(w * 0.16, tankTop - 0.01, d * 0.22, w * 0.84, tankTop + 0.03, d * 0.78, 'dark');
    b.cyl(w * 0.12, tankTop + 0.03, d * 0.18, w * 0.62, h * 0.92, d * 0.82, 'metal', { axis: 'x' });
    // Cap pompă fontă/inox + racord superior + manometru (atinge y = h)
    b.box(w * 0.62, tankTop + 0.03, d * 0.24, w * 0.86, h * 0.9, d * 0.76, 'dark');
    b.cyl(w * 0.68, h * 0.9, d * 0.42, w * 0.8, h, d * 0.58, 'metal');
    // Racord flexibil între pompă și vas
    b.box(w * 0.86, tankTop * 0.5, d * 0.42, w * 0.96, h * 0.76, d * 0.58, 'metal');

    return b.parts;
  },
};

/** Sifon pardoseală / rigolă liniară de duș din inox cu grătar cu fante și corp sifon inferior. */
const plumbDrain: ArchRecipe = {
  id: 'plumb-drain',
  version: 1,
  build: ([w, h, d]) => {
    const b = builder(w, h, d);
    const grateH = Math.min(0.018, h * 0.32);
    const rim = Math.min(0.015, w * 0.08, d * 0.14);

    // Corp sifon inferior + racord scurgere (atinge y = 0)
    const trapW = Math.min(w * 0.55, 0.18);
    b.box(w / 2 - trapW / 2, 0, d * 0.15, w / 2 + trapW / 2, h - grateH, d * 0.85, 'dark');
    // Canal superior inox pe toată lungimea (0..w × 0..d)
    b.box(0, h - grateH * 1.4, 0, w, h - grateH * 0.4, d, 'dark');
    // Ramă perimetrală inox (atinge y = h)
    b.box(0, h - grateH * 0.4, 0, w, h, rim, 'metal');
    b.box(0, h - grateH * 0.4, d - rim, w, h, d, 'metal');
    b.box(0, h - grateH * 0.4, rim, rim, h, d - rim, 'metal');
    b.box(w - rim, h - grateH * 0.4, rim, w, h, d - rim, 'metal');

    // Grătar interior cu fante de drenaj
    const innerW = w - 2 * rim;
    const bars = Math.max(2, Math.min(14, Math.round(innerW / 0.06)));
    const bw = (innerW / bars) * 0.62;
    for (let i = 0; i < bars; i++) {
      const bx0 = rim + (innerW * (i + 0.5)) / bars - bw / 2;
      b.box(bx0, h - grateH * 0.35, rim + 0.004, bx0 + bw, h, d - rim - 0.004, 'metal');
    }

    return b.parts;
  },
};

export const PLUMBING_RECIPES: readonly ArchRecipe[] = [
  plumbTank,
  plumbPipes,
  plumbHydrophore,
  plumbDrain,
];
