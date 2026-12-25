import { describe, expect, it } from 'vitest';
import {
  analyzeGeometry,
  classifyBudgetLineAisle,
  computeSiteConsumables,
  formatAisleShoppingWhatsApp,
  groupBudgetByStoreAisles,
  type BudgetLine,
} from '@/domain';
import { studioProject } from '../reference/projects';

function sampleDocWithRooms() {
  const doc = studioProject();
  if (doc.rooms.rB) {
    doc.rooms.rB.name = 'Baie';
    doc.rooms.rB.type = 'bathroom';
  }
  return doc;
}

describe('computeSiteConsumables (consumabile șantier)', () => {
  it('calculează ambalaje reale pentru pereți, parchet, gresie, adeziv și plintă', () => {
    const doc = sampleDocWithRooms();
    const geom = analyzeGeometry(doc);
    const report10 = computeSiteConsumables(doc, geom, { wastePercent: 10, paintCoats: 2 });
    const report20 = computeSiteConsumables(doc, geom, { wastePercent: 20, paintCoats: 3 });

    expect(report10.dryFloorAreaM2).toBeGreaterThan(10);
    expect(report10.wetFloorAreaM2).toBeGreaterThan(7);
    expect(report10.lines.length).toBeGreaterThanOrEqual(7);
    expect(report10.totalMinor).toBeGreaterThan(0);
    expect(report20.totalMinor).toBeGreaterThanOrEqual(report10.totalMinor);
  });
});

describe('groupBudgetByStoreAisles & WhatsApp (Dedeman / Leroy)', () => {
  it('clasifică corect liniile pe raioane și generează text WhatsApp fără cele cumpărate', () => {
    const makeLine = (key: string, description: string, qty: number): BudgetLine => ({
      key,
      origin: 'manual',
      category: 'other',
      description,
      unit: 'buc',
      computed: { quantity: qty, unitPriceMinor: 2500, vatBp: 1900 },
      effective: { quantity: qty, unitPriceMinor: 2500, vatBp: 1900 },
      overridden: { quantity: false, unitPriceMinor: false, vatBp: false },
      priceSource: 'user',
      excluded: false,
      totals: { netMinor: qty * 2500, vatMinor: 0, grossMinor: qty * 2500 },
      byRoom: {},
      trace: [],
    });

    const lines = [
      makeLine('l1', 'Priză dublă Schuko', 4),
      makeLine('l2', 'Glet de finisaj sac 20 kg', 6),
    ];

    expect(classifyBudgetLineAisle(lines[0]!)).toBe('electrice');
    expect(classifyBudgetLineAisle(lines[1]!)).toBe('finisaje');

    const grouped = groupBudgetByStoreAisles(lines);
    expect(grouped.map((g) => g.id)).toEqual(['finisaje', 'electrice']);

    const wa = formatAisleShoppingWhatsApp('Proiect Demo', grouped, new Set(['l1']));
    expect(wa).toContain('Glet de finisaj sac 20 kg');
    expect(wa).not.toContain('Priză dublă Schuko');
  });
});
