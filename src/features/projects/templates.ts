// Șabloane gata făcute de proiecte (Garsonieră, Apartament 3 camere, Casă P+1 modernă, Casă pe parter cu curte).
// Construite prin operațiile pure din domeniu + itemii reali din catalog, deci valide 100% la import.
import {
  addLevel,
  addObject,
  addRectRoomShared,
  analyzeGeometry,
  createEmptyProject,
  exportProject,
  suggestPlacement,
  updateRoom,
  type ProjectDocument,
  type Room,
} from '@/domain';
import { getBuiltinItem } from '@/catalog';
import { APP_VERSION } from '@/lib/app-info';

export interface ProjectTemplate {
  id: string;
  name: string;
  subtitle: string;
  badge: string;
  build: (now: string) => ProjectDocument;
}

function makeBuilder(id: string, name: string, now: string) {
  let seq = 0;
  const genId = () => `t${++seq}`;
  let doc = createEmptyProject(id, name, now);

  const room = (
    label: string,
    type: Room['type'],
    x: number,
    y: number,
    widthMm: number,
    depthMm: number,
    levelId?: string,
  ) => {
    const r = addRectRoomShared(
      doc,
      { name: label, anchor: { x, y }, widthMm, depthMm, levelId },
      genId,
    );
    if (!r.ok) return;
    const u = updateRoom(r.value.doc, r.value.roomId, { type });
    if (u.ok) doc = u.value;
  };

  const level = (label: string, ceilingHeightMm = 2600): string | undefined => {
    const r = addLevel(doc, { name: label, ceilingHeightMm }, genId);
    if (!r.ok) return undefined;
    doc = r.value.doc;
    return r.value.levelId;
  };

  const place = (
    catalogItemId: string,
    opts?: { x: number; y: number; rotationDeg?: number; levelId?: string },
  ) => {
    const item = getBuiltinItem(catalogItemId);
    if (!item) return;
    if (opts) {
      const r = addObject(
        doc,
        item,
        {
          position: { x: opts.x, y: opts.y },
          rotationDeg: opts.rotationDeg ?? 0,
          levelId: opts.levelId,
        },
        genId,
      );
      if (r.ok) doc = r.value.doc;
      return;
    }
    const p = suggestPlacement(doc, item, item.defaultSize, analyzeGeometry(doc));
    const r = addObject(doc, item, p, genId);
    if (r.ok) doc = r.value.doc;
  };

  return { room, level, place, get: () => doc };
}

export const PROJECT_TEMPLATES: readonly ProjectTemplate[] = [
  {
    id: 'tpl-studio',
    name: 'Garsonieră completă (36 m²)',
    subtitle: 'Cameră + baie, mobilier de bază, electric & încălzire',
    badge: '36 m² · Parter',
    build: (now) => {
      const b = makeBuilder('tpl-studio', 'Garsonieră completă', now);
      b.room('Cameră principală', 'living', 100, 100, 6000, 4800);
      b.room('Baie', 'bathroom', 6200, 100, 2200, 3200);
      b.place('living.sofa-3', { x: 1800, y: 1200, rotationDeg: 0 });
      b.place('living.coffee-table', { x: 1800, y: 2400, rotationDeg: 0 });
      b.place('bedroom.bed-double', { x: 4600, y: 3600, rotationDeg: 180 });
      b.place('bath.shower', { x: 6750, y: 650, rotationDeg: 0 });
      b.place('bath.toilet', { x: 7800, y: 1800, rotationDeg: 270 });
      b.place('elec.panel', { x: 400, y: 160, rotationDeg: 0 });
      b.place('elec.outlet', { x: 1800, y: 120, rotationDeg: 0 });
      b.place('heat.radiator', { x: 3100, y: 4845, rotationDeg: 180 });
      b.place('heat.boiler', { x: 7900, y: 2700, rotationDeg: 270 });
      b.place('hvac.ac-indoor', { x: 3100, y: 210, rotationDeg: 0 });
      return b.get();
    },
  },
  {
    id: 'tpl-apt-3cam',
    name: 'Apartament 3 camere (72 m²)',
    subtitle: 'Living, 2 dormitoare, bucătărie, baie, hol + instalații',
    badge: '72 m² · 3 camere',
    build: (now) => {
      const b = makeBuilder('tpl-apt-3cam', 'Apartament 3 camere', now);
      b.room('Living', 'living', 100, 100, 5200, 4400);
      b.room('Bucătărie', 'kitchen', 5400, 100, 3400, 4400);
      b.room('Dormitor matrimonial', 'bedroom', 100, 4600, 4200, 3800);
      b.room('Hol', 'hall', 4400, 4600, 1800, 3800);
      b.room('Dormitor 2', 'bedroom', 6300, 4600, 3400, 3800);
      b.room('Baie', 'bathroom', 8900, 100, 2400, 3200);
      b.place('living.sofa-3', { x: 2600, y: 1000, rotationDeg: 0 });
      b.place('bedroom.bed-double', { x: 2200, y: 6500, rotationDeg: 0 });
      b.place('bedroom.bed-single', { x: 7900, y: 6500, rotationDeg: 0 });
      b.place('elec.panel', { x: 4700, y: 4660, rotationDeg: 0 });
      b.place('elec.outlet', { x: 1600, y: 120, rotationDeg: 0 });
      b.place('elec.outlet', { x: 2200, y: 4620, rotationDeg: 0 });
      b.place('heat.boiler', { x: 8600, y: 700, rotationDeg: 270 });
      b.place('heat.radiator', { x: 2600, y: 4445, rotationDeg: 180 });
      b.place('heat.radiator', { x: 2200, y: 8345, rotationDeg: 180 });
      b.place('hvac.ac-indoor', { x: 2600, y: 210, rotationDeg: 0 });
      return b.get();
    },
  },
  {
    id: 'tpl-casa-p1',
    name: 'Casă P+1 modernă (cu energie verde)',
    subtitle: 'Parter + Etaj 1, acoperiș plat, panouri fotovoltaice, pompă căldură, EV',
    badge: 'P+1 · Multi-etaj',
    build: (now) => {
      const b = makeBuilder('tpl-casa-p1', 'Casă P+1 modernă', now);
      // Parter
      b.room('Living & Dining', 'living', 100, 100, 6200, 5000, 'L1');
      b.room('Bucătărie', 'kitchen', 6400, 100, 3600, 5000, 'L1');
      b.room('Baie parter', 'bathroom', 6400, 5200, 3600, 2400, 'L1');
      b.room('Hol intrare', 'hall', 100, 5200, 6200, 2400, 'L1');
      b.place('door.modern', { x: 3200, y: 7650, rotationDeg: 0, levelId: 'L1' });
      b.place('window.panoramic', { x: 3200, y: 50, rotationDeg: 180, levelId: 'L1' });
      b.place('heat.underfloor', { x: 3200, y: 2600, rotationDeg: 0, levelId: 'L1' });
      b.place('elec.panel', { x: 600, y: 5260, rotationDeg: 0, levelId: 'L1' });
      b.place('extmep.heat-pump', { x: 11200, y: 2400, rotationDeg: 90, levelId: 'L1' });
      b.place('extmep.ev-charger', { x: 10300, y: 6400, rotationDeg: 90, levelId: 'L1' });
      // Etaj 1
      const l2 = b.level('Etaj 1', 2600);
      if (l2) {
        b.room('Dormitor matrimonial', 'bedroom', 100, 100, 5000, 4800, l2);
        b.room('Dormitor copii', 'bedroom', 5200, 100, 4800, 4800, l2);
        b.room('Baie etaj', 'bathroom', 5200, 5000, 4800, 2600, l2);
        b.room('Hol etaj', 'hall', 100, 5000, 5000, 2600, l2);
        b.place('bedroom.bed-double', { x: 2600, y: 2400, rotationDeg: 0, levelId: l2 });
        b.place('roof.flat', { x: 5050, y: 3850, rotationDeg: 0, levelId: l2 });
        b.place('extmep.solar-panel', { x: 5050, y: 3850, rotationDeg: 0, levelId: l2 });
      }
      return b.get();
    },
  },
  {
    id: 'tpl-casa-parter',
    name: 'Casă pe parter cu terasă & curte',
    subtitle: 'Living, 2 dormitoare, baie, acoperiș în 2 ape, ușă terasă și curte',
    badge: 'Parter + Curte',
    build: (now) => {
      const b = makeBuilder('tpl-casa-parter', 'Casă pe parter cu curte', now);
      b.room('Living & Bucătărie', 'living', 100, 100, 5800, 4800);
      b.room('Dormitor 1', 'bedroom', 6000, 100, 3800, 3600);
      b.room('Dormitor 2', 'bedroom', 6000, 3800, 3800, 3600);
      b.room('Baie', 'bathroom', 100, 5000, 2800, 2400);
      b.place('door.patio', { x: 3000, y: 50, rotationDeg: 180 });
      b.place('door.rustic', { x: 4500, y: 7450, rotationDeg: 0 });
      b.place('window.arched', { x: 7900, y: 50, rotationDeg: 180 });
      b.place('roof.gable', { x: 4950, y: 3750, rotationDeg: 0 });
      b.place('exterior.tree-deciduous', { x: -2400, y: 1200, rotationDeg: 0 });
      b.place('exterior.tree-conifer', { x: 12400, y: 1800, rotationDeg: 0 });
      return b.get();
    },
  },
];

export function exportTemplateJson(tpl: ProjectTemplate, now = new Date().toISOString()): string {
  const doc = tpl.build(now);
  return exportProject(doc, { exportedAt: now, appVersion: APP_VERSION });
}
