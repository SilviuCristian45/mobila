// Rețete pentru construcția de case și blocuri: uși, ferestre, scări, acoperișuri, fațade, clădiri, parcelă, drumuri, piscine.
// Aceleași reguli ca în `recipes.ts`: fiecare rețetă acoperă EXACT cutia w × h × d (în metri, cadrul local din `parts.ts`),
// pentru orice dimensiune din limite și orice combinație de parametri (verificat în tests/catalog).
import { builder, type Builder, type Params, type Part, type Size3 } from './parts';
import { EXTERIOR_ARCH_RECIPES } from './exterior';

export interface BuildRecipe {
  id: string;
  version: number;
  build: (size: Size3, params: Params) => Part[];
}

const num = (p: Params, k: string, d: number): number => {
  const v = p[k];
  return typeof v === 'number' && Number.isFinite(v) ? v : d;
};
const int = (p: Params, k: string, d: number, lo: number, hi: number): number =>
  Math.max(lo, Math.min(hi, Math.round(num(p, k, d))));
const str = (p: Params, k: string, d: string): string => {
  const v = p[k];
  return typeof v === 'string' ? v : d;
};
const bool = (p: Params, k: string, d: boolean): boolean => {
  const v = p[k];
  return typeof v === 'boolean' ? v : d;
};
const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

// ───────────── piese comune ─────────────

/** Un canat de ușă între x0..x1 și y0..y1, în banda de adâncime zA..zB. */
function leaf(
  b: Builder,
  d: number,
  x0: number,
  x1: number,
  y0: number,
  y1: number,
  zA: number,
  zB: number,
  style: string,
  handleAt: 'left' | 'right' | null,
): void {
  const wl = x1 - x0;
  const hl = y1 - y0;
  if (wl <= 0.05 || hl <= 0.2) return;
  const g = 0.004;
  const lx0 = x0 + g;
  const lx1 = x1 - g;
  const ly1 = y1 - g;
  if (style === 'glass') {
    const st = Math.min(0.09, wl * 0.2);
    const rb = Math.min(0.2, hl * 0.12);
    const rt = Math.min(0.1, hl * 0.06);
    b.box(lx0, y0, zA, lx0 + st, ly1, zB, 'body');
    b.box(lx1 - st, y0, zA, lx1, ly1, zB, 'body');
    b.box(lx0 + st, y0, zA, lx1 - st, y0 + rb, zB, 'body');
    b.box(lx0 + st, ly1 - rt, zA, lx1 - st, ly1, zB, 'body');
    b.box(
      lx0 + st,
      y0 + rb,
      zA + (zB - zA) * 0.3,
      lx1 - st,
      ly1 - rt,
      zA + (zB - zA) * 0.7,
      'glass',
    );
  } else if (style === 'panel') {
    const t = 0.008;
    b.box(lx0, y0, zA, lx1, ly1, zB - t, 'body');
    if (wl > 0.4) {
      const m = Math.min(0.12, wl * 0.2);
      b.box(lx0 + m, y0 + hl * 0.55, zB - t, lx1 - m, ly1 - m, zB, 'light');
      b.box(lx0 + m, y0 + m, zB - t, lx1 - m, y0 + hl * 0.45, zB, 'light');
    }
  } else {
    b.box(lx0, y0, zA, lx1, ly1, zB, 'body');
  }
  if (handleAt && lx1 - lx0 > 0.08) {
    const hw = Math.min(0.12, (lx1 - lx0) * 0.35);
    const pad = Math.min(0.08, (lx1 - lx0) * 0.15);
    const hx = handleAt === 'right' ? lx1 - pad - hw : lx0 + pad;
    const hy = y0 + Math.min(1.0, hl * 0.48);
    b.box(hx, hy, zB, hx + hw, hy + 0.025, Math.min(d, zB + 0.05), 'metal');
  }
}

/** Ramă dreaptă (stâlpi + buiandrug) pe toată adâncimea. */
function doorFrame(b: Builder, w: number, h: number, d: number, fw: number): void {
  b.box(0, 0, 0, fw, h, d, 'light');
  b.box(w - fw, 0, 0, w, h, d, 'light');
  b.box(fw, h - fw, 0, w - fw, h, d, 'light');
}

/** Un geam încadrat pe un perete: `axis` = planul peretelui ('z' = față/spate, 'x' = laterale). */
function windowOnWall(
  b: Builder,
  axis: 'x' | 'z',
  c: number,
  yc: number,
  ww: number,
  wh: number,
  face: number,
  dir: 1 | -1,
  prot: number,
): void {
  const a0 = dir > 0 ? face : face - prot;
  const a1 = dir > 0 ? face + prot : face;
  const fw = Math.min(0.06, ww * 0.12, wh * 0.12);
  const lo = c - ww / 2;
  const hi = c + ww / 2;
  const yl = yc - wh / 2;
  const yh = yc + wh / 2;
  const gl0 = dir > 0 ? face : face - prot * 0.6;
  const gl1 = dir > 0 ? face + prot * 0.6 : face;
  if (axis === 'z') {
    b.box(lo, yl, a0, lo + fw, yh, a1, 'light');
    b.box(hi - fw, yl, a0, hi, yh, a1, 'light');
    b.box(lo + fw, yl, a0, hi - fw, yl + fw, a1, 'light');
    b.box(lo + fw, yh - fw, a0, hi - fw, yh, a1, 'light');
    b.box(lo + fw, yl + fw, gl0, hi - fw, yh - fw, gl1, 'glass');
  } else {
    b.box(a0, yl, lo, a1, yh, lo + fw, 'light');
    b.box(a0, yl, hi - fw, a1, yh, hi, 'light');
    b.box(a0, yl, lo + fw, a1, yl + fw, hi - fw, 'light');
    b.box(a0, yh - fw, lo + fw, a1, yh, hi - fw, 'light');
    b.box(gl0, yl + fw, lo + fw, gl1, yh - fw, hi - fw, 'glass');
  }
}

/** Inel de cutii în jurul unei elipse (copinguri, borduri circulare). Raze exterioare rx/rz, grosime t. */
function ellipseRing(
  b: Builder,
  cx: number,
  cz: number,
  rx: number,
  rz: number,
  y0: number,
  y1: number,
  t: number,
  color: 'body' | 'accent' | 'light' | 'dark' | 'metal' | 'wood' | 'soil' | 'foliage',
): void {
  const n = 16;
  for (let k = 0; k < n; k++) {
    const a = (2 * Math.PI * k) / n;
    const px = cx + (rx - t / 2) * Math.cos(a);
    const pz = cz + (rz - t / 2) * Math.sin(a);
    b.box(px - t / 2, y0, pz - t / 2, px + t / 2, y1, pz + t / 2, color);
  }
}

/** Balustradă pe direcția X (între x0..x1), grosime z0..z1, de la y0 la y1. */
function railingX(
  b: Builder,
  x0: number,
  x1: number,
  z0: number,
  z1: number,
  y0: number,
  y1: number,
  style: string,
): void {
  const len = x1 - x0;
  const zm = (z0 + z1) / 2;
  const pt = Math.min(0.04, (z1 - z0) * 0.9, len * 0.2);
  b.box(x0, y1 - 0.05, z0, x1, y1, z1, 'metal');
  const posts = Math.max(2, Math.round(len / 1.2) + 1);
  for (let i = 0; i < posts; i++) {
    const px = x0 + ((len - pt) * i) / (posts - 1);
    b.box(px, y0, zm - pt / 2, px + pt, y1 - 0.05, zm + pt / 2, 'metal');
  }
  if (style === 'glass') {
    b.box(x0, y0 + 0.06, zm - 0.01, x1, y1 - 0.05, zm + 0.01, 'glass');
    b.box(x0, y0, z0, x1, y0 + 0.05, z1, 'metal');
  } else if (style === 'solid') {
    b.box(x0, y0, z0, x1, y1 - 0.05, z1, 'body');
  } else {
    const nb = clamp(Math.round(len / 0.12), 2, 60);
    const bw = Math.min(0.016, len / (nb * 3));
    for (let i = 1; i < nb; i++) {
      const bx = x0 + (len * i) / nb - bw / 2;
      b.box(bx, y0 + 0.05, zm - bw / 2, bx + bw, y1 - 0.05, zm + bw / 2, 'metal');
    }
    b.box(x0, y0, z0, x1, y0 + 0.05, z1, 'metal');
  }
}

/** Balustradă pe direcția Z (între z0..z1), grosime x0..x1. */
function railingZ(
  b: Builder,
  x0: number,
  x1: number,
  z0: number,
  z1: number,
  y0: number,
  y1: number,
  style: string,
): void {
  const len = z1 - z0;
  const xm = (x0 + x1) / 2;
  const pt = Math.min(0.04, (x1 - x0) * 0.9, len * 0.2);
  b.box(x0, y1 - 0.05, z0, x1, y1, z1, 'metal');
  const posts = Math.max(2, Math.round(len / 1.2) + 1);
  for (let i = 0; i < posts; i++) {
    const pz = z0 + ((len - pt) * i) / (posts - 1);
    b.box(xm - pt / 2, y0, pz, xm + pt / 2, y1 - 0.05, pz + pt, 'metal');
  }
  if (style === 'glass') {
    b.box(xm - 0.01, y0 + 0.06, z0, xm + 0.01, y1 - 0.05, z1, 'glass');
    b.box(x0, y0, z0, x1, y0 + 0.05, z1, 'metal');
  } else if (style === 'solid') {
    b.box(x0, y0, z0, x1, y1 - 0.05, z1, 'body');
  } else {
    const nb = clamp(Math.round(len / 0.12), 2, 60);
    const bw = Math.min(0.016, len / (nb * 3));
    for (let i = 1; i < nb; i++) {
      const bz = z0 + (len * i) / nb - bw / 2;
      b.box(xm - bw / 2, y0 + 0.05, bz, xm + bw / 2, y1 - 0.05, bz + bw, 'metal');
    }
    b.box(x0, y0, z0, x1, y0 + 0.05, z1, 'metal');
  }
}

// ───────────── uși ─────────────

const door: BuildRecipe = {
  id: 'door',
  version: 1,
  build: ([w, h, d], p) => {
    const b = builder(w, h, d);
    const style = str(p, 'leafStyle', 'panel');
    const leaves = int(p, 'leaves', 1, 1, 2);
    const handles = bool(p, 'handles', true);
    const hingeLeft = str(p, 'doorSide', 'left') === 'left';
    const transom = bool(p, 'transom', false);
    const sidelights = bool(p, 'sidelights', false);
    const fw = Math.min(0.06, w * 0.1, h * 0.05);
    doorFrame(b, w, h, d, fw);
    let ix0 = fw;
    let ix1 = w - fw;
    const iy0 = Math.min(0.02, h * 0.02);
    let iy1 = h - fw;
    b.box(ix0, 0, 0, ix1, iy0, d, 'metal');
    if (transom && h > 1.5) {
      const th = Math.min(0.45, h * 0.2);
      b.box(ix0, iy1 - th - 0.04, 0, ix1, iy1 - th, d, 'light');
      b.box(ix0, iy1 - th, d * 0.4, ix1, iy1, d * 0.6, 'glass');
      iy1 -= th + 0.04;
    }
    if (sidelights && ix1 - ix0 > 1.3) {
      const sl = Math.min(0.4, (ix1 - ix0) * 0.2);
      b.box(ix0, iy0, d * 0.4, ix0 + sl, iy1, d * 0.6, 'glass');
      b.box(ix0 + sl, iy0, 0, ix0 + sl + 0.04, iy1, d, 'light');
      b.box(ix1 - sl, iy0, d * 0.4, ix1, iy1, d * 0.6, 'glass');
      b.box(ix1 - sl - 0.04, iy0, 0, ix1 - sl, iy1, d, 'light');
      ix0 += sl + 0.04;
      ix1 -= sl + 0.04;
    }
    const lw = (ix1 - ix0) / leaves;
    for (let i = 0; i < leaves; i++) {
      const hand = !handles
        ? null
        : leaves === 1
          ? hingeLeft
            ? 'right'
            : 'left'
          : i === 0
            ? 'right'
            : 'left';
      leaf(b, d, ix0 + i * lw, ix0 + (i + 1) * lw, iy0, iy1, d * 0.3, d * 0.7, style, hand);
    }
    return b.parts;
  },
};

const doorGarage: BuildRecipe = {
  id: 'door-garage',
  version: 1,
  build: ([w, h, d], p) => {
    const b = builder(w, h, d);
    const n = int(p, 'sections', 4, 3, 8);
    const strip = bool(p, 'windowStrip', false);
    const fw = Math.min(0.12, w * 0.04);
    const head = Math.min(0.25, h * 0.1);
    b.box(0, 0, 0, fw, h, d, 'light');
    b.box(w - fw, 0, 0, w, h, d, 'light');
    b.box(fw, h - head, 0, w - fw, h, d, 'light');
    const ih = h - head;
    b.box(fw, 0, d * 0.35, w - fw, ih, d * 0.55, 'dark');
    const sh = ih / n;
    const gap = Math.min(0.012, sh * 0.1);
    for (let k = 0; k < n; k++) {
      const y0 = k * sh + gap / 2;
      const y1 = (k + 1) * sh - gap / 2;
      if (strip && k === n - 1) {
        b.box(fw, y0, d * 0.5, w - fw, y1, d * 0.62, 'body');
        const win = 4;
        const iw = w - 2 * fw;
        const ww = iw / win;
        for (let i = 0; i < win; i++) {
          b.box(
            fw + i * ww + 0.08,
            y0 + sh * 0.2,
            d * 0.62,
            fw + (i + 1) * ww - 0.08,
            y1 - sh * 0.2,
            d * 0.7,
            'glass',
          );
        }
      } else {
        b.box(fw, y0, d * 0.5, w - fw, y1, d * 0.7, 'body');
      }
    }
    return b.parts;
  },
};

const doorRow: BuildRecipe = {
  id: 'door-row',
  version: 1,
  build: ([w, h, d], p) => {
    const b = builder(w, h, d);
    const n = int(p, 'doorCount', 4, 2, 8);
    const style = str(p, 'leafStyle', 'panel');
    const handles = bool(p, 'handles', true);
    const fw = Math.min(0.06, w * 0.02, h * 0.05);
    const pw = Math.min(0.06, w * 0.02);
    doorFrame(b, w, h, d, fw);
    const iy0 = Math.min(0.02, h * 0.02);
    const iy1 = h - fw;
    const lw = (w - 2 * fw - (n - 1) * pw) / n;
    b.box(fw, 0, 0, w - fw, iy0, d, 'metal');
    for (let i = 0; i < n; i++) {
      const x0 = fw + i * (lw + pw);
      if (i < n - 1) b.box(x0 + lw, 0, 0, x0 + lw + pw, h - fw, d, 'light');
      leaf(
        b,
        d,
        x0,
        x0 + lw,
        iy0,
        iy1,
        d * 0.3,
        d * 0.7,
        style,
        handles ? (i % 2 === 0 ? 'right' : 'left') : null,
      );
    }
    return b.parts;
  },
};

// ───────────── ferestre (restul sunt în ./exterior/windows.ts) ─────────────

const windowRound: BuildRecipe = {
  id: 'window-round',
  version: 1,
  build: ([w, h, d], p) => {
    const b = builder(w, h, d);
    const grille = bool(p, 'grille', true);
    const t = Math.min(0.06, w * 0.1, h * 0.1);
    b.cyl(0, 0, 0, w, h, d * 0.4, 'light', { axis: 'z' });
    b.cyl(t, t, d * 0.4, w - t, h - t, d * 0.6, 'glass', { axis: 'z' });
    const rx = w / 2 - t / 2;
    const ry = h / 2 - t / 2;
    for (let k = 0; k < 16; k++) {
      const a = (2 * Math.PI * k) / 16;
      const cx = w / 2 + rx * Math.cos(a);
      const cy = h / 2 + ry * Math.sin(a);
      b.box(cx - t / 2, cy - t / 2, d * 0.4, cx + t / 2, cy + t / 2, d, 'light');
    }
    if (grille) {
      b.box(t, h / 2 - 0.015, d * 0.4, w - t, h / 2 + 0.015, d * 0.6, 'light');
      b.box(w / 2 - 0.015, t, d * 0.4, w / 2 + 0.015, h - t, d * 0.6, 'light');
    }
    return b.parts;
  },
};

const skylight: BuildRecipe = {
  id: 'skylight',
  version: 1,
  build: ([w, h, d]) => {
    const b = builder(w, h, d);
    const fw = Math.min(0.06, w * 0.1, d * 0.1);
    b.box(0, 0, 0, fw, h, d, 'dark');
    b.box(w - fw, 0, 0, w, h, d, 'dark');
    b.box(fw, 0, 0, w - fw, h, fw, 'dark');
    b.box(fw, 0, d - fw, w - fw, h, d, 'dark');
    b.box(fw, h * 0.3, fw, w - fw, h * 0.8, d - fw, 'glass');
    b.box(w / 2 - 0.015, h * 0.3, fw, w / 2 + 0.015, h * 0.85, d - fw, 'dark');
    return b.parts;
  },
};

// ───────────── scări și rampe ─────────────

const stairs: BuildRecipe = {
  id: 'stairs',
  version: 1,
  build: ([w, h, d], p) => {
    const b = builder(w, h, d);
    const flight = str(p, 'flight', 'straight');
    const n = int(p, 'treads', 14, 3, 30);
    const stringers = str(p, 'stepStyle', 'solid') === 'stringer';
    const rails = bool(p, 'railings', true);
    const r = h / n;
    const tt = Math.min(0.05, r * 0.8);
    const rh = 0.9;

    /** Un pas: [x0,x1] × [z0,z1], suprafața la `top`; `lat` = axa laterală (pentru lonjeroane și balustradă). */
    const block = (x0: number, x1: number, z0: number, z1: number, top: number, lat: 'x' | 'z') => {
      if (stringers) {
        b.box(x0, top - tt, z0, x1, top, z1, 'wood');
        const sw = Math.min(0.05, (lat === 'x' ? x1 - x0 : z1 - z0) / 3);
        if (lat === 'x') {
          b.box(x0, 0, z0, x0 + sw, top - tt, z1, 'dark');
          b.box(x1 - sw, 0, z0, x1, top - tt, z1, 'dark');
        } else {
          b.box(x0, 0, z0, x1, top - tt, z0 + sw, 'dark');
          b.box(x0, 0, z1 - sw, x1, top - tt, z1, 'dark');
        }
      } else {
        b.box(x0, 0, z0, x1, top - tt, z1, 'body');
        b.box(x0, top - tt, z0, x1, top, z1, 'wood');
      }
      if (rails) {
        const yt = Math.min(top + rh, h);
        if (yt > top + 0.05) {
          if (lat === 'x') {
            const px = Math.min(0.04, (x1 - x0) * 0.3);
            const pz = Math.min(0.02, (z1 - z0) * 0.4);
            const zm = (z0 + z1) / 2;
            for (const sx of [x0, Math.max(x0, x1 - px)]) {
              b.box(sx, yt - 0.04, z0, sx + px, yt, z1, 'metal');
              b.box(sx, top, zm - pz, sx + px, yt - 0.04, zm + pz, 'metal');
            }
          } else {
            const pz = Math.min(0.04, (z1 - z0) * 0.3);
            const px = Math.min(0.02, (x1 - x0) * 0.4);
            const xm = (x0 + x1) / 2;
            for (const sz of [z0, Math.max(z0, z1 - pz)]) {
              b.box(x0, yt - 0.04, sz, x1, yt, sz + pz, 'metal');
              b.box(xm - px, top, sz, xm + px, yt - 0.04, sz + pz, 'metal');
            }
          }
        }
      }
    };

    if (flight === 'spiral') {
      b.cyl(0, 0, 0, w, 0.04, d, 'dark');
      b.cyl(w / 2 - 0.05, 0, d / 2 - 0.05, w / 2 + 0.05, h, d / 2 + 0.05, 'metal');
      const dx = w / 2 - 0.05;
      const dz = d / 2 - 0.05;
      for (let k = 1; k <= n; k++) {
        const a = (k * Math.PI) / 6;
        const cx = w / 2 + (0.05 + dx / 2) * Math.cos(a);
        const cz = d / 2 + (0.05 + dz / 2) * Math.sin(a);
        const top = k * r;
        b.cyl(cx - dx / 2, top - tt, cz - dz / 2, cx + dx / 2, top, cz + dz / 2, 'wood');
      }
    } else if (flight === 'l') {
      const sw = Math.min(1.1, w * 0.5, d * 0.5);
      const m1 = Math.ceil(n / 2);
      const m2 = n - m1;
      const len1 = d - sw;
      block(0, sw, 0, sw, m1 * r, 'x');
      for (let k = 0; k < m1; k++)
        block(0, sw, d - ((k + 1) * len1) / m1, d - (k * len1) / m1, (k + 1) * r, 'x');
      for (let j = 0; j < m2; j++)
        block(
          sw + (j * (w - sw)) / m2,
          sw + ((j + 1) * (w - sw)) / m2,
          0,
          sw,
          (m1 + j + 1) * r,
          'z',
        );
    } else if (flight === 'u') {
      const sw = Math.min(1.1, w * 0.45);
      const lz = Math.min(sw, d * 0.4);
      const m1 = Math.floor(n / 2);
      const m2 = n - m1;
      const len = d - lz;
      block(0, w, 0, lz, m1 * r, 'x');
      for (let k = 0; k < m1; k++)
        block(0, sw, d - ((k + 1) * len) / m1, d - (k * len) / m1, (k + 1) * r, 'x');
      for (let j = 0; j < m2; j++)
        block(w - sw, w, lz + (j * len) / m2, lz + ((j + 1) * len) / m2, (m1 + j + 1) * r, 'x');
    } else {
      for (let k = 0; k < n; k++)
        block(0, w, d - ((k + 1) * d) / n, d - (k * d) / n, (k + 1) * r, 'x');
    }
    return b.parts;
  },
};

const ramp: BuildRecipe = {
  id: 'ramp',
  version: 1,
  build: ([w, h, d], p) => {
    const b = builder(w, h, d);
    const edges = bool(p, 'edges', true);
    const slope = { tx: 1, tz: 0, oz: -1 };
    if (edges) {
      const k = Math.min(0.08, w * 0.1);
      b.loft(0, 0, 0, k, h, d, 'dark', slope);
      b.loft(w - k, 0, 0, w, h, d, 'dark', slope);
      b.loft(k, 0, 0, w - k, h, d, 'body', slope);
    } else {
      b.loft(0, 0, 0, w, h, d, 'body', slope);
    }
    return b.parts;
  },
};

// ───────────── acoperișuri (acoperișul principal este în ./exterior/roofs.ts) ─────────────

const roofMulti: BuildRecipe = {
  id: 'roof-multi',
  version: 1,
  build: ([w, h, d], p) => {
    const b = builder(w, h, d);
    const n = int(p, 'sections', 3, 2, 6);
    const form = str(p, 'form', 'gable');
    const sw = w / n;
    for (let i = 0; i < n; i++) {
      const x0 = i * sw;
      const x1 = (i + 1) * sw;
      if (form === 'sawtooth') {
        b.loft(x0, 0, 0, x1, h, d, 'body', { tx: 0, tz: 1, ox: -1 });
        b.box(x0, 0, 0, Math.min(x1, x0 + 0.05), h, d, 'glass');
      } else {
        b.loft(x0, 0, 0, x1, h, d, 'body', { tx: 0, tz: 1 });
        const c = Math.min(0.07, sw * 0.1);
        b.box((x0 + x1) / 2 - c, h - c, 0, (x0 + x1) / 2 + c, h, d, 'dark');
      }
    }
    return b.parts;
  },
};

const roofCross: BuildRecipe = {
  id: 'roof-cross',
  version: 1,
  build: ([w, h, d]) => {
    const b = builder(w, h, d);
    const cw = Math.min(d, w * 0.45);
    b.loft(0, 0, 0, w, h, d, 'body', { tx: 1, tz: 0 });
    b.loft((w - cw) / 2, 0, 0, (w + cw) / 2, h, d, 'accent', { tx: 0, tz: 1 });
    const c = 0.07;
    b.box(0, h - c, d / 2 - c, w, h, d / 2 + c, 'dark');
    return b.parts;
  },
};

const roofCone: BuildRecipe = {
  id: 'roof-cone',
  version: 1,
  build: ([w, h, d]) => {
    const b = builder(w, h, d);
    b.cyl(0, 0, 0, w, 0.1, d, 'dark');
    b.cyl(0, 0.1, 0, w, h * 0.92, d, 'body', { taper: 0.02 });
    const f = Math.min(0.04, w * 0.05, d * 0.05);
    b.cyl(w / 2 - f, h * 0.9, d / 2 - f, w / 2 + f, h, d / 2 + f, 'metal');
    return b.parts;
  },
};

const dormer: BuildRecipe = {
  id: 'dormer',
  version: 1,
  build: ([w, h, d]) => {
    const b = builder(w, h, d);
    const bodyH = h * 0.62;
    b.box(0, 0, 0, w, bodyH, d, 'light');
    b.loft(0, bodyH, 0, w, h, d, 'dark', { tx: 0, tz: 1 });
    const fw = Math.min(0.06, w * 0.08);
    b.box(w * 0.15, bodyH * 0.12, d - 0.03, w * 0.85, bodyH * 0.92, d, 'light');
    b.box(
      w * 0.15 + fw,
      bodyH * 0.12 + fw,
      d - 0.015,
      w * 0.85 - fw,
      bodyH * 0.92 - fw,
      d,
      'glass',
    );
    return b.parts;
  },
};

// ───────────── fațadă ─────────────

const balcony: BuildRecipe = {
  id: 'balcony',
  version: 1,
  build: ([w, h, d], p) => {
    const b = builder(w, h, d);
    const style = str(p, 'style', 'bars');
    const slab = Math.min(0.16, h * 0.2);
    const t = Math.min(0.05, d * 0.1, w * 0.05);
    b.box(0, 0, 0, w, slab, d, 'body');
    railingX(b, 0, w, d - t, d, slab, h, style);
    railingZ(b, 0, t, 0, d - t, slab, h, style);
    railingZ(b, w - t, w, 0, d - t, slab, h, style);
    return b.parts;
  },
};

const railing: BuildRecipe = {
  id: 'railing',
  version: 1,
  build: ([w, h, d], p) => {
    const b = builder(w, h, d);
    railingX(b, 0, w, 0, d, 0, h, str(p, 'style', 'bars'));
    return b.parts;
  },
};

const canopy: BuildRecipe = {
  id: 'canopy',
  version: 1,
  build: ([w, h, d], p) => {
    const b = builder(w, h, d);
    const glassRoof = bool(p, 'glassRoof', true);
    const rt = Math.min(0.14, h * 0.08);
    const pw = Math.min(0.1, w * 0.05, d * 0.1);
    if (glassRoof) {
      b.box(0, h - rt, 0, pw, h, d, 'metal');
      b.box(w - pw, h - rt, 0, w, h, d, 'metal');
      b.box(pw, h - rt, 0, w - pw, h, pw, 'metal');
      b.box(pw, h - rt, d - pw, w - pw, h, d, 'metal');
      b.box(pw, h - rt * 0.75, pw, w - pw, h - rt * 0.25, d - pw, 'glass');
    } else {
      b.box(0, h - rt, 0, w, h, d, 'dark');
    }
    b.box(0, 0, d - pw, pw, h - rt, d, 'metal');
    b.box(w - pw, 0, d - pw, w, h - rt, d, 'metal');
    return b.parts;
  },
};

const awning: BuildRecipe = {
  id: 'awning',
  version: 1,
  build: ([w, h, d]) => {
    const b = builder(w, h, d);
    b.loft(0, 0, 0, w, h, d, 'body', { tx: 1, tz: 0, oz: -1 });
    b.box(0, 0, d - 0.03, w, Math.min(0.2, h * 0.5), d, 'accent');
    return b.parts;
  },
};

const porch: BuildRecipe = {
  id: 'porch',
  version: 1,
  build: ([w, h, d], p) => {
    const b = builder(w, h, d);
    const cols = int(p, 'columns', 4, 2, 6);
    const roofForm = str(p, 'roof', 'gable');
    const steps = bool(p, 'stairs', true);
    const slab = 0.2;
    const stepD = steps ? Math.min(0.6, d * 0.2) : 0;
    const baseD = d - stepD;
    b.box(0, 0, 0, w, slab, baseD, 'body');
    if (stepD > 0) b.box(w * 0.15, 0, baseD, w * 0.85, slab * 0.5, d, 'light');
    const cw = Math.min(0.2, w * 0.05);
    const beamY = h - 0.4;
    for (let i = 0; i < cols; i++) {
      const px = (i * (w - cw)) / (cols - 1);
      b.cyl(px, slab, baseD - cw - 0.05, px + cw, beamY, baseD - 0.05, 'light');
    }
    b.box(0, beamY, baseD - cw - 0.1, w, beamY + 0.15, baseD, 'light');
    if (roofForm === 'flat') {
      b.box(0, h - 0.25, 0, w, h, baseD, 'dark');
    } else {
      b.loft(0, h - 0.25 - Math.min(0.9, (h - slab) * 0.25), 0, w, h, baseD, 'dark', {
        tx: 1,
        tz: 0,
      });
    }
    return b.parts;
  },
};

const column: BuildRecipe = {
  id: 'column',
  version: 1,
  build: ([w, h, d], p) => {
    const b = builder(w, h, d);
    const round = str(p, 'style', 'round') === 'round';
    const capital = bool(p, 'capital', true);
    const base = bool(p, 'base', true);
    const bh = base ? Math.min(0.25, h * 0.06) : 0;
    const ch = capital ? Math.min(0.25, h * 0.06) : 0;
    const ins = base || capital ? 0.12 : 0;
    if (base) b.box(0, 0, 0, w, bh, d, 'light');
    if (capital) b.box(0, h - ch, 0, w, h, d, 'light');
    if (round) b.cyl(w * ins, bh, d * ins, w * (1 - ins), h - ch, d * (1 - ins), 'body');
    else b.box(w * ins, bh, d * ins, w * (1 - ins), h - ch, d * (1 - ins), 'body');
    return b.parts;
  },
};

const chimney: BuildRecipe = {
  id: 'chimney',
  version: 1,
  build: ([w, h, d], p) => {
    const b = builder(w, h, d);
    const pots = int(p, 'pots', 1, 1, 3);
    const capT = Math.min(0.08, h * 0.08);
    const potH = Math.min(0.25, h * 0.2);
    b.box(w * 0.08, 0, d * 0.08, w * 0.92, h - potH - capT, d * 0.92, 'body');
    b.box(0, h - potH - capT, 0, w, h - potH, d, 'dark');
    const pd = Math.min(0.22, (w * 0.7) / pots, d * 0.5);
    for (let i = 0; i < pots; i++) {
      const px = w * 0.15 + (w * 0.7 - pd) * (pots === 1 ? 0.5 : i / (pots - 1));
      b.cyl(px, h - potH, d / 2 - pd / 2, px + pd, h, d / 2 + pd / 2, 'dark');
    }
    return b.parts;
  },
};

const facadeWall: BuildRecipe = {
  id: 'facade-wall',
  version: 1,
  build: ([w, h, d], p) => {
    const b = builder(w, h, d);
    const floors = int(p, 'floors', 2, 1, 6);
    const cols = int(p, 'cols', 4, 1, 10);
    const withDoor = bool(p, 'door', true);
    const prot = Math.min(0.03, d * 0.3);
    const zf = d - prot;
    b.box(0, 0, 0, w, h, zf, 'body');
    const ph = Math.min(0.5, h * 0.06);
    b.box(0, 0, 0, w, ph, d, 'dark');
    const ch = Math.min(0.2, h * 0.04);
    b.box(0, h - ch, 0, w, h, d, 'light');
    const floorH = (h - ph - ch) / floors;
    const colW = w / cols;
    const midCol = Math.floor(cols / 2);
    for (let f = 0; f < floors; f++) {
      for (let c = 0; c < cols; c++) {
        const xc = (c + 0.5) * colW;
        if (f === 0 && withDoor && c === midCol) {
          const dw = Math.min(1.1, colW * 0.7);
          const dh = Math.min(2.2, floorH * 0.85);
          b.box(xc - dw / 2, ph, zf, xc + dw / 2, ph + dh, d, 'accent');
          continue;
        }
        const ww = Math.min(1.3, colW * 0.6);
        const wh = Math.min(1.5, floorH * 0.5);
        windowOnWall(b, 'z', xc, ph + f * floorH + floorH * 0.58, ww, wh, zf, 1, prot);
      }
    }
    return b.parts;
  },
};

// ───────────── clădiri ─────────────

const house: BuildRecipe = {
  id: 'house',
  version: 1,
  build: ([w, h, d], p) => {
    const b = builder(w, h, d);
    const floors = int(p, 'floors', 2, 1, 3);
    const cols = int(p, 'cols', 3, 1, 6);
    const form = str(p, 'roof', 'gable');
    const hasChimney = bool(p, 'chimney', true);
    const porchOn = bool(p, 'porch', true);
    const ee = Math.min(0.4, w * 0.04, d * 0.04);
    const ef = porchOn ? Math.min(1.6, d * 0.18) : ee;
    const flat = form === 'flat';
    const peak = hasChimney && !flat ? h * 0.93 : h;
    const wallH = flat ? h - Math.min(0.4, h * 0.05) : h * 0.68;
    const zf = d - ef;
    const zb = ee;
    // pereți, soclu, benzi de nivel
    b.box(ee, 0, zb, w - ee, wallH, zf, 'body');
    b.box(ee - 0.02, 0, zb - 0.02, w - ee + 0.02, 0.35, zf + 0.02, 'dark');
    const floorH = wallH / floors;
    for (let f = 1; f < floors; f++)
      b.box(
        ee - 0.02,
        f * floorH - 0.04,
        zb - 0.02,
        w - ee + 0.02,
        f * floorH + 0.04,
        zf + 0.02,
        'light',
      );
    // acoperiș
    const alongX = w >= d;
    if (flat) {
      b.box(0, wallH, 0, w, h, d, 'light');
    } else if (form === 'hip') {
      const m = Math.min(w, d);
      b.loft(0, wallH, 0, w, peak, d, 'accent', { tx: (w - m) / w, tz: (d - m) / d });
    } else if (form === 'shed') {
      b.loft(0, wallH, 0, w, peak, d, 'accent', { tx: 1, tz: 0, oz: -1 });
    } else {
      b.loft(0, wallH, 0, w, peak, d, 'accent', alongX ? { tx: 1, tz: 0 } : { tx: 0, tz: 1 });
    }
    // ferestre față / spate
    const prot = Math.min(0.05, ee);
    const colW = (w - 2 * ee) / cols;
    for (let f = 0; f < floors; f++) {
      for (let c = 0; c < cols; c++) {
        const xc = ee + (c + 0.5) * colW;
        const ww = Math.min(1.2, colW * 0.6);
        const wh = Math.min(1.4, floorH * 0.42);
        const yc = f * floorH + floorH * 0.6;
        const nearDoor = f === 0 && Math.abs(xc - w / 2) < ww / 2 + 0.7;
        if (!nearDoor) windowOnWall(b, 'z', xc, yc, ww, wh, zf, 1, prot);
        windowOnWall(b, 'z', xc, yc, ww, wh, zb, -1, prot);
      }
      const sww = Math.min(1.0, (zf - zb) * 0.3);
      const swh = Math.min(1.3, floorH * 0.4);
      windowOnWall(b, 'x', (zb + zf) / 2, f * floorH + floorH * 0.6, sww, swh, ee, -1, prot);
      windowOnWall(b, 'x', (zb + zf) / 2, f * floorH + floorH * 0.6, sww, swh, w - ee, 1, prot);
    }
    // ușa de intrare
    const dh = Math.min(2.2, wallH * 0.9);
    b.box(w / 2 - 0.55, 0, zf, w / 2 + 0.55, dh, Math.min(d, zf + 0.05), 'accent');
    b.box(
      w / 2 + 0.3,
      Math.min(1.0, dh * 0.5),
      Math.min(d, zf + 0.05),
      w / 2 + 0.45,
      Math.min(1.0, dh * 0.5) + 0.03,
      Math.min(d, zf + 0.09),
      'metal',
    );
    if (porchOn) {
      b.box(ee, 0, zf, w - ee, 0.2, d - 0.1, 'light');
      const n = 4;
      for (let i = 0; i < n; i++) {
        const px = ee + 0.1 + (i * (w - 2 * ee - 0.4)) / (n - 1);
        b.cyl(px, 0.2, d - 0.35, px + 0.2, wallH, d - 0.15, 'light');
      }
      b.box(ee, wallH - 0.25, zf, w - ee, wallH, d - 0.1, 'light');
    }
    if (hasChimney && !flat) {
      const cw = Math.min(0.55, w * 0.06, d * 0.06);
      const cx = alongX ? w * 0.75 : w / 2;
      const cz = alongX ? d / 2 : d * 0.25;
      b.box(cx - cw / 2, wallH, cz - cw / 2, cx + cw / 2, h - 0.06, cz + cw / 2, 'dark');
      b.box(
        cx - cw / 2 - 0.04,
        h - 0.06,
        cz - cw / 2 - 0.04,
        cx + cw / 2 + 0.04,
        h,
        cz + cw / 2 + 0.04,
        'metal',
      );
    }
    return b.parts;
  },
};

const block: BuildRecipe = {
  id: 'block',
  version: 1,
  build: ([w, h, d], p) => {
    const b = builder(w, h, d);
    const floors = int(p, 'floors', 6, 2, 12);
    const cols = int(p, 'cols', 8, 2, 14);
    const balconies = bool(p, 'balconies', true);
    const entrance = bool(p, 'entrance', true);
    const roofForm = str(p, 'roof', 'flat');
    const gable = roofForm === 'gable';
    const roofH = gable ? Math.min(3.5, h * 0.15) : Math.min(0.5, h * 0.04);
    const bodyH = h - roofH;
    const prot = 0.05;
    const bd = Math.min(d * 0.12, Math.max(prot, balconies ? 1.2 : 0, entrance ? 0.8 : 0));
    const zf = d - Math.max(prot, bd);
    const zb = prot;
    b.box(0, 0, zb, w, bodyH, zf, 'body');
    const ph = Math.min(0.9, bodyH * 0.06);
    b.box(0, 0, 0, w, ph, d, 'dark');
    const floorH = bodyH / floors;
    for (let f = 1; f <= floors; f++) {
      const y = f * floorH;
      b.box(
        0,
        y - Math.min(0.06, floorH * 0.05),
        0,
        w,
        Math.min(bodyH, y + Math.min(0.06, floorH * 0.05)),
        zf + prot,
        'light',
      );
    }
    const colW = w / cols;
    const midCol = Math.floor(cols / 2);
    const ww = Math.min(1.4, colW * 0.6);
    const wh = Math.min(1.5, floorH * 0.5);
    for (let f = 0; f < floors; f++) {
      for (let c = 0; c < cols; c++) {
        const xc = (c + 0.5) * colW;
        const yc = f * floorH + floorH * 0.58;
        if (!(entrance && f === 0 && c === midCol))
          windowOnWall(b, 'z', xc, yc, ww, wh, zf, 1, prot);
        windowOnWall(b, 'z', xc, yc, ww, wh, zb, -1, prot);
        if (balconies && f > 0 && c % 2 === 0) {
          const bw = Math.min(colW * 0.9, 3.0);
          const slab = Math.min(0.15, floorH * 0.1);
          const rh = Math.min(1.0, floorH * 0.4);
          const y0 = f * floorH;
          b.box(xc - bw / 2, y0, zf, xc + bw / 2, y0 + slab, d, 'body');
          b.box(xc - bw / 2, y0 + slab, d - 0.03, xc + bw / 2, y0 + slab + rh, d, 'glass');
          b.box(
            xc - bw / 2,
            y0 + slab + rh - 0.04,
            d - 0.04,
            xc + bw / 2,
            y0 + slab + rh,
            d,
            'metal',
          );
        }
      }
    }
    if (entrance) {
      const xc = (midCol + 0.5) * colW;
      const dw = Math.min(1.8, colW * 0.8);
      const dh = Math.min(2.3, floorH * 0.85);
      b.box(xc - dw / 2, ph, zf, xc + dw / 2, ph + dh, Math.min(d, zf + prot), 'accent');
      b.box(
        xc - dw / 2 + 0.1,
        ph + 0.1,
        Math.min(d, zf + prot),
        xc + dw / 2 - 0.1,
        ph + dh - 0.1,
        Math.min(d, zf + prot + 0.01),
        'glass',
      );
      const cy = Math.min(ph + dh + 0.15, bodyH - 0.3);
      b.box(
        xc - dw / 2 - 0.3,
        cy,
        zf,
        xc + dw / 2 + 0.3,
        cy + Math.min(0.15, floorH * 0.1),
        d,
        'dark',
      );
    }
    if (gable) {
      b.loft(0, bodyH, 0, w, h, d, 'accent', { tx: 1, tz: 0 });
    } else {
      const pw = Math.min(0.3, w * 0.02, d * 0.02);
      b.box(0, bodyH, 0, w, h, pw, 'light');
      b.box(0, bodyH, d - pw, w, h, d, 'light');
      b.box(0, bodyH, pw, pw, h, d - pw, 'light');
      b.box(w - pw, bodyH, pw, w, h, d - pw, 'light');
    }
    return b.parts;
  },
};

// ───────────── parcelă, drumuri, borduri, pavaje, piscine ─────────────

const plot: BuildRecipe = {
  id: 'plot',
  version: 1,
  build: ([w, h, d], p) => {
    const b = builder(w, h, d);
    const edge = str(p, 'edge', 'stripe');
    const fill = str(p, 'fill', 'free');
    const ew = Math.min(num(p, 'edgeMm', 150) / 1000, w * 0.2, d * 0.2);
    const col = edge === 'hedge' ? 'foliage' : edge === 'curb' ? 'body' : 'light';
    b.box(0, 0, 0, w, h, ew, col);
    b.box(0, 0, d - ew, w, h, d, col);
    b.box(0, 0, ew, ew, h, d - ew, col);
    b.box(w - ew, 0, ew, w, h, d - ew, col);
    if (fill !== 'free')
      b.box(ew, 0, ew, w - ew, h * 0.6, d - ew, fill === 'grass' ? 'foliage' : 'light');
    return b.parts;
  },
};

const road: BuildRecipe = {
  id: 'road',
  version: 1,
  build: ([w, h, d], p) => {
    const b = builder(w, h, d);
    const lanes = int(p, 'lanes', 2, 1, 4);
    const marks = bool(p, 'markings', true);
    const side = str(p, 'sidewalk', 'none');
    const left = side === 'left' || side === 'both';
    const right = side === 'right' || side === 'both';
    const sw = Math.min(1.8, d * 0.25);
    const z0 = left ? sw : 0;
    const z1 = right ? d - sw : d;
    const mt = Math.min(0.006, h * 0.1);
    const top = (left || right ? h * 0.7 : h) - (marks ? mt : 0);
    b.box(0, 0, z0, w, top, z1, 'dark');
    if (left) {
      b.box(0, 0, 0, w, h, sw - 0.15, 'light');
      b.box(0, 0, sw - 0.15, w, h, sw, 'accent');
    }
    if (right) {
      b.box(0, 0, d - sw, w, h, d - sw + 0.15, 'accent');
      b.box(0, 0, d - sw + 0.15, w, h, d, 'light');
    }
    if (marks) {
      const rw = z1 - z0;
      const lineW = Math.min(0.12, rw * 0.02);
      // linii de margine continue
      b.box(0, top, z0 + 0.2, w, top + mt, z0 + 0.2 + lineW, 'light');
      b.box(0, top, z1 - 0.2 - lineW, w, top + mt, z1 - 0.2, 'light');
      // separatoare de benzi întrerupte
      const dashes = clamp(Math.round(w / 4), 2, 60);
      const dl = (w / dashes) * 0.5;
      for (let k = 1; k < lanes; k++) {
        const zc = z0 + (rw * k) / lanes;
        for (let i = 0; i < dashes; i++) {
          const x0 = (i * w) / dashes + dl * 0.5;
          b.box(x0, top, zc - lineW / 2, x0 + dl, top + mt, zc + lineW / 2, 'light');
        }
      }
    }
    return b.parts;
  },
};

const curb: BuildRecipe = {
  id: 'curb',
  version: 1,
  build: ([w, h, d], p) => {
    const b = builder(w, h, d);
    const style = str(p, 'style', 'road');
    const pieces = clamp(Math.round(w / 1.0), 1, 60);
    const pl = w / pieces;
    const gap = Math.min(0.01, pl * 0.05);
    if (style === 'road') {
      b.box(0, 0, 0, w, h * 0.35, d, 'dark');
      for (let i = 0; i < pieces; i++)
        b.box(i * pl + gap / 2, 0, d * 0.15, (i + 1) * pl - gap / 2, h, d * 0.85, 'body');
    } else if (style === 'rounded') {
      const dd = Math.min(d, h * 0.6);
      b.box(0, 0, 0, w, h - dd / 2, d, 'body');
      b.cyl(0, h - dd, 0, w, h, d, 'body', { axis: 'x' });
    } else {
      b.box(0, 0, 0, w, h * 0.5, d, 'dark');
      for (let i = 0; i < pieces; i++)
        b.box(i * pl + gap / 2, 0, 0, (i + 1) * pl - gap / 2, h, d, 'body');
    }
    return b.parts;
  },
};

const paving: BuildRecipe = {
  id: 'paving',
  version: 1,
  build: ([w, h, d], p) => {
    const b = builder(w, h, d);
    const pattern = str(p, 'pattern', 'pavers');
    if (pattern === 'gravel') {
      b.box(0, 0, 0, w, h, d, 'body');
      return b.parts;
    }
    const t = Math.max(0.1, num(p, 'tileMm', 300) / 1000);
    const cols = clamp(Math.round(w / t), 1, 40);
    const rows = clamp(Math.round(d / t), 1, 24);
    const cw = w / cols;
    const rw = d / rows;
    const g = Math.min(0.008, cw * 0.05, rw * 0.05);
    b.box(0, 0, 0, w, h * 0.6, d, 'dark');
    for (let r = 0; r < rows; r++)
      for (let c = 0; c < cols; c++) {
        const checker = pattern === 'pavers' && (r + c) % 2 === 1;
        b.box(
          c * cw + g / 2,
          0,
          r * rw + g / 2,
          (c + 1) * cw - g / 2,
          h,
          (r + 1) * rw - g / 2,
          checker ? 'light' : 'body',
        );
      }
    return b.parts;
  },
};

const ground: BuildRecipe = {
  id: 'ground',
  version: 1,
  build: ([w, h, d], p) => {
    const b = builder(w, h, d);
    const cover = str(p, 'cover', 'grass');
    const shape = str(p, 'shape', 'rectangular');
    const flowers = bool(p, 'flowers', false);
    const border = bool(p, 'border', false);
    const round = shape !== 'rectangular';
    const color =
      cover === 'grass'
        ? 'foliage'
        : cover === 'soil'
          ? 'soil'
          : cover === 'water'
            ? 'glass'
            : cover === 'gravel'
              ? 'light'
              : cover === 'bark'
                ? 'wood'
                : 'body';
    const bw = Math.min(0.25, w * 0.1, d * 0.1);
    const coverTop = flowers ? h * 0.7 : border ? h * 0.8 : h;
    if (border) {
      if (round) ellipseRing(b, w / 2, d / 2, w / 2, d / 2, 0, h, bw, 'dark');
      else {
        b.box(0, 0, 0, w, h, bw, 'dark');
        b.box(0, 0, d - bw, w, h, d, 'dark');
        b.box(0, 0, bw, bw, h, d - bw, 'dark');
        b.box(w - bw, 0, bw, w, h, d - bw, 'dark');
      }
    }
    const i = border ? bw : 0;
    if (round) b.cyl(i, 0, i, w - i, coverTop, d - i, color);
    else b.box(i, 0, i, w - i, coverTop, d - i, color);
    if (flowers) {
      const nx = clamp(Math.round(w / 0.4), 2, 10);
      const nz = clamp(Math.round(d / 0.4), 2, 10);
      const sd = Math.min(0.18, h * 0.3);
      for (let a = 0; a < nx; a++)
        for (let c = 0; c < nz; c++) {
          const px = i + ((w - 2 * i) * (a + 0.5)) / nx;
          const pz = i + ((d - 2 * i) * (c + 0.5)) / nz;
          const r = Math.min(sd / 2, (w - 2 * i) / nx / 2.5, (d - 2 * i) / nz / 2.5);
          b.sph(
            px - r,
            coverTop,
            pz - r,
            px + r,
            Math.min(h, coverTop + 2 * r),
            pz + r,
            (a + c) % 3 === 0 ? 'glow' : 'body',
          );
        }
    }
    return b.parts;
  },
};

const pool: BuildRecipe = {
  id: 'pool',
  version: 1,
  build: ([w, h, d], p) => {
    const b = builder(w, h, d);
    const shape = str(p, 'shape', 'rectangular');
    const deck = bool(p, 'deck', true);
    const steps = bool(p, 'stairs', true);
    const dk = deck ? Math.min(1.2, w * 0.15, d * 0.15) : 0;
    const cw = Math.min(0.2, w * 0.05, d * 0.05);
    const water = h * 0.85;
    if (shape === 'rectangular') {
      if (deck) b.box(0, 0, 0, w, h * 0.9, d, 'wood');
      const ox = dk;
      const oz = dk;
      b.box(ox, 0, oz, w - ox, h, oz + cw, 'light');
      b.box(ox, 0, d - oz - cw, w - ox, h, d - oz, 'light');
      b.box(ox, 0, oz + cw, ox + cw, h, d - oz - cw, 'light');
      b.box(w - ox - cw, 0, oz + cw, w - ox, h, d - oz - cw, 'light');
      const ix0 = ox + cw;
      const ix1 = w - ox - cw;
      const iz0 = oz + cw;
      const iz1 = d - oz - cw;
      b.box(ix0, 0, iz0, ix1, water, iz1, 'glass');
      if (steps) {
        const sw = Math.min(1.5, (ix1 - ix0) * 0.4);
        for (let k = 0; k < 3; k++)
          b.box(
            ix0,
            0,
            iz0 + k * 0.3,
            ix0 + sw,
            water * (0.75 - 0.25 * k),
            Math.min(iz1, iz0 + (k + 1) * 0.3),
            'ceramic',
          );
      }
    } else {
      if (deck) b.box(0, 0, 0, w, h * 0.9, d, 'wood');
      ellipseRing(b, w / 2, d / 2, w / 2 - dk, d / 2 - dk, 0, h, cw, 'light');
      b.cyl(dk + cw, 0, dk + cw, w - dk - cw, water, d - dk - cw, 'glass');
      if (steps)
        b.box(
          w / 2 - 0.4,
          0,
          d - dk - cw - 0.7,
          w / 2 + 0.4,
          water * 0.5,
          d - dk - cw - 0.05,
          'ceramic',
        );
    }
    return b.parts;
  },
};

export const BUILD_RECIPES: readonly BuildRecipe[] = [
  ...EXTERIOR_ARCH_RECIPES,
  door,
  doorGarage,
  doorRow,
  windowRound,
  skylight,
  stairs,
  ramp,
  roofMulti,
  roofCross,
  roofCone,
  dormer,
  balcony,
  railing,
  canopy,
  awning,
  porch,
  column,
  chimney,
  facadeWall,
  house,
  block,
  plot,
  road,
  curb,
  paving,
  ground,
  pool,
];
