// Rețete procedurale pentru acoperișuri: 2 ape (gable), 4 ape (hip), plat modern (cu atic/parapet + glaf metalic),
// într-o singură apă (shed/mono-pitch), mansardat și piramidal — cu materiale realiste (țiglă/tablă, lemn, metal, sticlă).
import { builder, type ColorRole } from '../parts';
import { bool, int, str, type ArchRecipe } from './helpers';

const roof: ArchRecipe = {
  id: 'roof',
  version: 1,
  build: ([w, h, d], p) => {
    const b = builder(w, h, d);
    const form = str(p, 'form', 'gable');
    const covering = str(p, 'covering', 'tile');
    const gutters = bool(p, 'gutters', true);
    const chimney = bool(p, 'chimney', false);
    const dormers = int(p, 'dormers', 0, 0, 4);

    const coverRole: ColorRole = covering === 'sheet' ? 'sheet' : 'tile';
    const ridgeRole: ColorRole = covering === 'sheet' ? 'metal' : 'dark';
    const alongX = w >= d;

    // ─── Acoperiș plat modern cu atic / parapet și glaf metalic ───
    if (form === 'flat') {
      const paraTop = chimney ? h * 0.58 : h;
      const slabH = Math.min(0.24, paraTop * 0.42);
      const pw = Math.min(0.24, w * 0.055, d * 0.055);
      const copingH = Math.min(0.055, (paraTop - slabH) * 0.25);

      // Placă structurală cu streașină subtilă (atinge y=0, x=0..w, z=0..d)
      b.box(0, 0, 0, w, slabH, d, 'body');
      // Membrană hidroizolantă / pietriș închis la culoare în interiorul aticului
      b.box(pw, slabH, pw, w - pw, slabH + Math.min(0.03, (paraTop - slabH) * 0.2), d - pw, 'dark');

      // Pereții aticului / parapetului pe toate cele 4 laturi
      const wallTop = paraTop - copingH;
      if (wallTop > slabH) {
        b.box(0, slabH, 0, w, wallTop, pw, 'light');
        b.box(0, slabH, d - pw, w, wallTop, d, 'light');
        b.box(0, slabH, pw, pw, wallTop, d - pw, 'light');
        b.box(w - pw, slabH, pw, w, wallTop, d - pw, 'light');
      }

      // Glaf / șorț metalic perimetral pe coama aticului (atinge paraTop)
      b.box(0, wallTop, 0, w, paraTop, pw, 'metal');
      b.box(0, wallTop, d - pw, w, paraTop, d, 'metal');
      b.box(0, wallTop, pw, pw, paraTop, d - pw, 'metal');
      b.box(w - pw, wallTop, pw, w, paraTop, d - pw, 'metal');

      // Luminatoare moderne (când utilizatorul setează dormers > 0 pe acoperiș plat)
      if (dormers > 0 && w > 2 * pw + 1.0 && d > 2 * pw + 1.0) {
        const iw = w - 2 * pw;
        const id = d - 2 * pw;
        const sw = Math.min(1.3, (iw / (dormers + 0.6)) * 0.72);
        const sd = Math.min(1.1, id * 0.36);
        const sh = Math.min(0.18, (paraTop - slabH) * 0.6);
        const skyY0 = slabH + Math.min(0.03, (paraTop - slabH) * 0.2);
        const skyY1 = Math.min(paraTop, skyY0 + sh);
        if (skyY1 > skyY0 + 0.02) {
          for (let i = 0; i < dormers; i++) {
            const cx = pw + (iw * (i + 1)) / (dormers + 1);
            const cz = d / 2;
            b.box(cx - sw / 2, skyY0, cz - sd / 2, cx + sw / 2, skyY1 - 0.02, cz + sd / 2, 'dark');
            b.box(
              cx - sw * 0.44,
              skyY1 - 0.02,
              cz - sd * 0.44,
              cx + sw * 0.44,
              skyY1,
              cz + sd * 0.44,
              'glass',
            );
          }
        }
      }

      // Coș de fum / ventilație pe terasă (atinge exact h)
      if (chimney) {
        const cw = Math.min(0.55, w * 0.1, d * 0.1);
        const cx = Math.min(w - pw - cw / 2 - 0.1, Math.max(pw + cw / 2 + 0.1, w * 0.76));
        const cz = Math.min(d - pw - cw / 2 - 0.1, Math.max(pw + cw / 2 + 0.1, d * 0.3));
        const capH = Math.min(0.06, (h - slabH) * 0.1);
        b.box(cx - cw / 2, slabH, cz - cw / 2, cx + cw / 2, h - capH, cz + cw / 2, 'dark');
        b.box(
          Math.max(0, cx - cw / 2 - 0.04),
          h - capH,
          Math.max(0, cz - cw / 2 - 0.04),
          Math.min(w, cx + cw / 2 + 0.04),
          h,
          Math.min(d, cz + cw / 2 + 0.04),
          'metal',
        );
      }

      return b.parts;
    }

    // ─── Acoperișuri înclinate: 2 ape (gable), 4 ape (hip), 1 apă (shed), mansardat, piramidal ───
    const rh = chimney ? h * 0.86 : h;
    const soffitH = Math.min(0.08, rh * 0.12);
    const fasH = Math.min(0.14, rh * 0.2);
    const gutW = gutters ? Math.min(0.07, w * 0.02, d * 0.02) : 0;
    const gutH = Math.min(0.065, fasH * 0.65);

    if (form === 'gable') {
      // Streașina din lemn (soffit) și jgheaburi metalice pe cele două laturi joase
      const gx0 = alongX ? 0 : gutW;
      const gx1 = alongX ? w : w - gutW;
      const gz0 = alongX ? gutW : 0;
      const gz1 = alongX ? d - gutW : d;

      // Baza din lemn (streașină + căpriori aparenți — atinge y = 0)
      b.box(gx0, 0, gz0, gx1, soffitH, gz1, 'wood');
      // Prisma principală în 2 ape (țiglă sau tablă)
      b.loft(
        gx0,
        soffitH * 0.5,
        gz0,
        gx1,
        rh,
        gz1,
        coverRole,
        alongX ? { tx: 1, tz: 0 } : { tx: 0, tz: 1 },
      );

      // Coamă superioară (atinge exact rh)
      const cap = Math.min(0.08, rh * 0.08, (gx1 - gx0) * 0.08, (gz1 - gz0) * 0.08);
      if (alongX) {
        b.box(gx0, rh - cap, d / 2 - cap, gx1, rh, d / 2 + cap, ridgeRole);
        // Pazie (fascia) față/spate
        b.box(gx0, 0, gz0, gx1, fasH, gz0 + 0.05, 'dark');
        b.box(gx0, 0, gz1 - 0.05, gx1, fasH, gz1, 'dark');
        // Borduri lemn / tablă pe frontoane (stânga/dreapta)
        b.box(0, 0, gz0, 0.06, fasH, gz1, covering === 'sheet' ? 'metal' : 'wood');
        b.box(w - 0.06, 0, gz0, w, fasH, gz1, covering === 'sheet' ? 'metal' : 'wood');
        if (gutters && gutW > 0.005) {
          b.box(0, 0, 0, w, gutH, gutW, 'metal');
          b.box(0, 0, d - gutW, w, gutH, d, 'metal');
        }
      } else {
        b.box(w / 2 - cap, rh - cap, gz0, w / 2 + cap, rh, gz1, ridgeRole);
        b.box(gx0, 0, gz0, gx0 + 0.05, fasH, gz1, 'dark');
        b.box(gx1 - 0.05, 0, gz0, gx1, fasH, gz1, 'dark');
        b.box(gx0, 0, 0, gx1, fasH, 0.06, covering === 'sheet' ? 'metal' : 'wood');
        b.box(gx0, 0, d - 0.06, gx1, fasH, d, covering === 'sheet' ? 'metal' : 'wood');
        if (gutters && gutW > 0.005) {
          b.box(0, 0, 0, gutW, gutH, d, 'metal');
          b.box(w - gutW, 0, 0, w, gutH, d, 'metal');
        }
      }
    } else if (form === 'hip') {
      const gx0 = gutW;
      const gx1 = w - gutW;
      const gz0 = gutW;
      const gz1 = d - gutW;
      const rw = gx1 - gx0;
      const rd = gz1 - gz0;
      const m = Math.min(rw, rd);

      // Streașină din lemn pe tot perimetrul (atinge y = 0)
      b.box(gx0, 0, gz0, gx1, soffitH, gz1, 'wood');
      // Acoperiș în 4 ape (țiglă sau tablă)
      b.loft(gx0, soffitH * 0.5, gz0, gx1, rh, gz1, coverRole, {
        tx: (rw - m) / rw,
        tz: (rd - m) / rd,
      });

      // Coamă centrală pe tronsonul de vârf
      const cap = Math.min(0.075, rh * 0.08, m * 0.08);
      if (rw >= rd) {
        const halfRidge = (rw - rd) / 2;
        b.box(
          w / 2 - halfRidge - cap,
          rh - cap,
          d / 2 - cap,
          w / 2 + halfRidge + cap,
          rh,
          d / 2 + cap,
          ridgeRole,
        );
      } else {
        const halfRidge = (rd - rw) / 2;
        b.box(
          w / 2 - cap,
          rh - cap,
          d / 2 - halfRidge - cap,
          w / 2 + cap,
          rh,
          d / 2 + halfRidge + cap,
          ridgeRole,
        );
      }

      // Pazie + jgheaburi metalice pe toate cele 4 laturi
      const ft = 0.05;
      b.box(gx0, 0, gz0, gx1, fasH, gz0 + ft, 'dark');
      b.box(gx0, 0, gz1 - ft, gx1, fasH, gz1, 'dark');
      b.box(gx0, 0, gz0 + ft, gx0 + ft, fasH, gz1 - ft, 'dark');
      b.box(gx1 - ft, 0, gz0 + ft, gx1, fasH, gz1 - ft, 'dark');
      if (gutters && gutW > 0.005) {
        b.box(0, 0, 0, w, gutH, gutW, 'metal');
        b.box(0, 0, d - gutW, w, gutH, d, 'metal');
        b.box(0, 0, gutW, gutW, gutH, d - gutW, 'metal');
        b.box(w - gutW, 0, gutW, w, gutH, d - gutW, 'metal');
      }
    } else if (form === 'shed') {
      // Acoperiș într-o singură apă (înalt în spate z=0, scurgere în față z=d)
      const gz1 = d - gutW;
      b.box(0, 0, 0, w, soffitH, gz1, 'wood');
      b.loft(0, soffitH * 0.5, 0, w, rh, gz1, coverRole, { tx: 1, tz: 0, oz: -1 });

      // Sort/coamă metalică pe marginea superioară (z = 0, atinge rh)
      const cap = Math.min(0.075, rh * 0.09, gz1 * 0.08);
      b.box(0, rh - cap, 0, w, rh, Math.min(gz1, cap * 1.4), 'metal');
      // Pazie perimetrală
      const ft = 0.055;
      b.box(0, 0, 0, w, fasH, ft, 'dark');
      b.box(0, 0, gz1 - ft, w, fasH, gz1, 'dark');
      b.box(0, 0, ft, ft, fasH, gz1 - ft, 'dark');
      b.box(w - ft, 0, ft, w, fasH, gz1 - ft, 'dark');

      // Jgheab metalic pe marginea joasă de scurgere (z = d)
      if (gutters && gutW > 0.005) {
        b.box(0, 0, d - gutW, w, gutH, d, 'metal');
      }
    } else if (form === 'mansard') {
      const gx0 = gutW;
      const gx1 = w - gutW;
      const gz0 = gutW;
      const gz1 = d - gutW;
      const yb = rh * 0.62;
      b.box(gx0, 0, gz0, gx1, soffitH, gz1, 'wood');
      b.loft(gx0, soffitH * 0.5, gz0, gx1, yb, gz1, coverRole, { tx: 0.72, tz: 0.72 });
      b.loft(
        gx0 + (gx1 - gx0) * 0.14,
        yb,
        gz0 + (gz1 - gz0) * 0.14,
        gx1 - (gx1 - gx0) * 0.14,
        rh,
        gz1 - (gz1 - gz0) * 0.14,
        'accent',
        { tx: 0.8, tz: 0.8 },
      );
      if (gutters && gutW > 0.005) {
        b.box(0, 0, 0, w, gutH, gutW, 'metal');
        b.box(0, 0, d - gutW, w, gutH, d, 'metal');
        b.box(0, 0, gutW, gutW, gutH, d - gutW, 'metal');
        b.box(w - gutW, 0, gutW, w, gutH, d - gutW, 'metal');
      }
    } else {
      // Piramidal
      const gx0 = gutW;
      const gx1 = w - gutW;
      const gz0 = gutW;
      const gz1 = d - gutW;
      b.box(gx0, 0, gz0, gx1, soffitH, gz1, 'wood');
      b.loft(gx0, soffitH * 0.5, gz0, gx1, rh, gz1, coverRole, { tx: 0, tz: 0 });
      const fin = Math.min(0.06, w * 0.04, d * 0.04, rh * 0.08);
      b.box(w / 2 - fin, rh - fin, d / 2 - fin, w / 2 + fin, rh, d / 2 + fin, 'metal');
      if (gutters && gutW > 0.005) {
        b.box(0, 0, 0, w, gutH, gutW, 'metal');
        b.box(0, 0, d - gutW, w, gutH, d, 'metal');
        b.box(0, 0, gutW, gutW, gutH, d - gutW, 'metal');
        b.box(w - gutW, 0, gutW, w, gutH, d - gutW, 'metal');
      }
    }

    // Coș de fum (atinge exact h)
    if (chimney) {
      const cw = Math.min(0.5, w * 0.1, d * 0.1);
      const cx = alongX ? w * 0.72 : w / 2;
      const cz = form === 'shed' ? d * 0.25 : alongX ? d / 2 : d * 0.28;
      const capH = Math.min(0.06, (h - rh) * 0.45);
      b.box(cx - cw / 2, rh * 0.25, cz - cw / 2, cx + cw / 2, h - capH, cz + cw / 2, 'dark');
      b.box(
        Math.max(0, cx - cw / 2 - 0.04),
        h - capH,
        Math.max(0, cz - cw / 2 - 0.04),
        Math.min(w, cx + cw / 2 + 0.04),
        h,
        Math.min(d, cz + cw / 2 + 0.04),
        'metal',
      );
    }

    // Lucarne vitrate (pe acoperiș în 2 ape sau 4 ape)
    if (dormers > 0 && (form === 'gable' || form === 'hip') && alongX) {
      const zf = Math.min(d - gutW - 0.1, d * 0.8);
      const slopeFrac = Math.max(0.15, 2 - (2 * zf) / d);
      const ys = Math.max(soffitH, rh * slopeFrac);
      const dw = Math.min(1.1, (w / (dormers + 1.4)) * 0.65);
      const availH = Math.max(0.1, rh - ys);
      const dh = Math.min(0.9, availH * 0.52);
      const cap = Math.min(0.32, Math.max(0.05, (availH - dh) * 0.75));
      const depthBack = Math.min(0.9, Math.max(0.2, zf - d * 0.5));
      if (dh > 0.15 && dw > 0.2) {
        for (let i = 0; i < dormers; i++) {
          const xc = (w * (i + 1)) / (dormers + 1);
          const x0 = Math.max(0.15, xc - dw / 2);
          const x1 = Math.min(w - 0.15, xc + dw / 2);
          if (x1 - x0 < 0.2) continue;
          b.box(x0, Math.max(soffitH, ys - 0.1), zf - depthBack, x1, ys + dh, zf, 'light');
          b.box(
            x0 + (x1 - x0) * 0.16,
            ys + dh * 0.12,
            zf,
            x1 - (x1 - x0) * 0.16,
            ys + dh * 0.86,
            Math.min(d - gutW, zf + 0.025),
            'glass',
          );
          b.loft(
            Math.max(0, x0 - 0.04),
            ys + dh,
            Math.max(0, zf - depthBack - 0.04),
            Math.min(w, x1 + 0.04),
            Math.min(rh, ys + dh + cap),
            Math.min(d - gutW, zf + 0.04),
            ridgeRole,
            { tx: 0, tz: 1 },
          );
        }
      }
    }

    return b.parts;
  },
};

export const EXTERIOR_ROOF_RECIPES: readonly ArchRecipe[] = [roof];
