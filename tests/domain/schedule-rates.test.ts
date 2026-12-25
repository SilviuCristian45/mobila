// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { analyzeGeometry, computeBudget, computeSiteSchedule } from '@/domain';
import { buildProjectQuoteHtml } from '@/features/budget/projectQuote';
import { buildCutLabelsHtml } from '@/features/custom-furniture/cutLabels';
import { DEFAULT_CRAFTSMAN_PROFILE } from '@/lib/craftsman-profile';
import {
  DEFAULT_CRAFTSMAN_RATES,
  readCraftsmanRates,
  writeCraftsmanRates,
} from '@/lib/craftsman-rates';
import { studioProject } from '../reference/projects';

describe('grafic șantier, ofertă PDF, tarife meșter și etichete termice', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('calculează un grafic de șantier pe etape și zile coerente', () => {
    const doc = studioProject();
    const geom = analyzeGeometry(doc);
    const budget = computeBudget(doc);
    const plan = computeSiteSchedule(doc, geom, budget.lines);

    expect(plan.totalWorkingDays).toBeGreaterThanOrEqual(8);
    expect(plan.phases.length).toBeGreaterThanOrEqual(4);
    expect(plan.phases[0]!.startDay).toBe(1);
    expect(plan.phases.at(-1)!.endDay).toBe(plan.totalWorkingDays);
  });

  it('generează oferta PDF generală cu datele firmei și graficul Gantt SVG', () => {
    const doc = studioProject();
    const budget = computeBudget(doc);
    const html = buildProjectQuoteHtml(doc, budget, {
      ...DEFAULT_CRAFTSMAN_PROFILE,
      companyName: 'Meșterul Bun SRL',
      cui: 'RO554433',
      phone: '0744 000 111',
    });

    expect(html).toContain('Meșterul Bun SRL');
    expect(html).toContain('RO554433');
    expect(html).toContain('<svg');
    expect(html).toContain('Grafic estimativ de execuție');
  });

  it('salvează și încarcă tarifele personale ale meșterului', () => {
    expect(readCraftsmanRates().parquetInstallPerM2).toBe(
      DEFAULT_CRAFTSMAN_RATES.parquetInstallPerM2,
    );
    writeCraftsmanRates({
      ...DEFAULT_CRAFTSMAN_RATES,
      parquetInstallPerM2: 50,
      tileInstallPerM2: 110,
    });
    const saved = readCraftsmanRates();
    expect(saved.parquetInstallPerM2).toBe(50);
    expect(saved.tileInstallPerM2).toBe(110);
  });

  it('generează etichete de debitare și în format termic 100×50 mm', () => {
    const html = buildCutLabelsHtml(
      'Bucătărie Test',
      [
        {
          code: 'C1-01',
          cabinetName: 'Corp Bază 60',
          partName: 'Laterală stânga',
          material: 'PAL Alb 18 mm',
          lengthMm: 720,
          widthMm: 560,
          thicknessMm: 18,
          qty: 1,
          grain: 'length',
          edges: { front: '2', back: 'none', left: '0.4', right: '0.4' },
        },
      ],
      'thermal',
    );
    expect(html).toContain('size: 100mm 50mm');
    expect(html).toContain('C1-01');
  });
});
