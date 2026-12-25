// Estimator pur de grafic de șantier pe etape și zile lucrătoare (Gantt simplu).
// 100% determinist, fără React, DOM sau API-uri de platformă.
import type { GeometryModel } from '../geometry';
import type { ProjectDocument } from '../schema';
import type { BudgetLine } from './index';

export interface SiteSchedulePhase {
  id: 'prep' | 'mep' | 'finishes' | 'furniture' | 'handover';
  label: string;
  startDay: number;
  durationDays: number;
  endDay: number;
  summary: string;
}

export interface SiteSchedulePlan {
  totalWorkingDays: number;
  totalWeeksApprox: number;
  phases: SiteSchedulePhase[];
}

/**
 * Estimează durata pe etape de șantier pornind de la suprafața camerelor, numărul de obiecte/instalații
 * și categoriile active din buget.
 */
export function computeSiteSchedule(
  doc: ProjectDocument,
  geometry: GeometryModel,
  lines: readonly BudgetLine[],
): SiteSchedulePlan {
  let totalAreaM2 = 0;
  for (const room of Object.values(doc.rooms)) {
    const geom = geometry.rooms.get(room.id);
    if (geom) totalAreaM2 += geom.areaMm2 / 1_000_000;
  }
  const area = Math.max(8, totalAreaM2);
  const objectsCount = Object.keys(doc.objects).length;
  const activeLines = lines.filter((l) => !l.excluded);

  const hasMep = activeLines.some((l) =>
    /(electr|priz|cablu|sanitar|țeav|teav|calorifer|central|hvac|încălz)/i.test(l.description),
  );
  const hasFurniture = objectsCount > 0 || activeLines.some((l) => l.category === 'furniture');

  const phases: SiteSchedulePhase[] = [];
  let cursor = 1;

  const pushPhase = (
    id: SiteSchedulePhase['id'],
    label: string,
    durationDays: number,
    summary: string,
  ) => {
    const d = Math.max(1, Math.round(durationDays));
    phases.push({
      id,
      label,
      startDay: cursor,
      durationDays: d,
      endDay: cursor + d - 1,
      summary,
    });
    cursor += d;
  };

  // 1. Pregătire / Demolări / Zidărie
  const prepDays = Math.max(2, Math.ceil(area / 25));
  pushPhase(
    'prep',
    '1. Pregătire, protecție & compartimentări',
    prepDays,
    `Trasare, protecție suprafețe și lucrări de bază (~${Math.round(area)} m²)`,
  );

  // 2. Instalații Electrice, Sanitare & Termice
  const mepDays = hasMep ? Math.max(3, Math.ceil(area / 18)) : Math.max(1, Math.ceil(area / 40));
  pushPhase(
    'mep',
    '2. Instalații electrice, sanitare & termice',
    mepDays,
    hasMep
      ? 'Trasee, doze, țevi, probe de presiune și verificare siguranță'
      : 'Verificare și ajustare poziții prize/scurgeri',
  );

  // 3. Finisaje (glet, lavabilă, gresie/faianță, parchet, plintă)
  const finishDays = Math.max(4, Math.ceil(area / 10));
  pushPhase(
    'finishes',
    '3. Finisaje (glet, lavabilă, gresie, parchet)',
    finishDays,
    'Gletuire, șlefuire, amorsare, zugrăvire, placări ceramice și pardoseli',
  );

  // 4. Tâmplărie, uși & montaj mobilier
  if (hasFurniture) {
    const furnDays = Math.max(2, Math.ceil(Math.max(2, objectsCount) / 4));
    pushPhase(
      'furniture',
      '4. Montaj uși, corpuri mobilier & electrocasnice',
      furnDays,
      `${objectsCount} obiecte/corpuri planificate, reglaje balamale și etanșări`,
    );
  }

  // 5. Curățenie finală & recepție cu clientul
  pushPhase(
    'handover',
    hasFurniture
      ? '5. Curățenie șantier & recepție finală'
      : '4. Curățenie șantier & recepție finală',
    1,
    'Verificare checklist final și predare către beneficiar',
  );

  const totalWorkingDays = cursor - 1;
  const totalWeeksApprox = Math.round((totalWorkingDays / 5) * 10) / 10;
  return { totalWorkingDays, totalWeeksApprox, phases };
}
