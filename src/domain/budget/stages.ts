// Grupare a devizului de buget pe etape reale de șantier (Fundație & Structură → Acoperiș & Tâmplărie → Instalații → Finisaje → Mobilier).
import type { ProjectDocument } from '../schema';
import type { BudgetLine } from './index';

export type ConstructionStage = 'structure' | 'envelope' | 'mep' | 'finishes' | 'furniture';

export interface StageSummary {
  stage: ConstructionStage;
  label: string;
  lines: BudgetLine[];
  netMinor: number;
  grossMinor: number;
}

export const CONSTRUCTION_STAGES: ReadonlyArray<{ id: ConstructionStage; label: string }> = [
  { id: 'structure', label: '1. Fundație, Structură & Curte' },
  { id: 'envelope', label: '2. Acoperiș & Tâmplărie (Uși / Geamuri)' },
  { id: 'mep', label: '3. Instalații (Electric, Termic, HVAC, Sanitar)' },
  { id: 'finishes', label: '4. Finisaje (Pardoseli, Pereți, Vopsea)' },
  { id: 'furniture', label: '5. Mobilier, Iluminat & Altele' },
];

export function stageOfBudgetLine(doc: ProjectDocument, line: BudgetLine): ConstructionStage {
  if (
    line.category === 'flooring' ||
    line.category === 'wall_finish' ||
    line.category === 'paint'
  ) {
    return 'finishes';
  }
  if (line.category === 'sanitary') return 'mep';
  if (line.key.startsWith('manual:mep-route-')) return 'mep';

  if (line.key.startsWith('object:')) {
    const rawId = line.key.slice('object:'.length);
    const itemId = doc.objects[rawId]?.catalogItemId ?? rawId;
    const cat = doc.catalogSnapshot.items[itemId]?.category ?? '';
    if (
      cat.startsWith('instalatii-') ||
      cat === 'exterior-instalatii' ||
      itemId.startsWith('elec.') ||
      itemId.startsWith('heat.') ||
      itemId.startsWith('hvac.') ||
      itemId.startsWith('plumb.') ||
      itemId.startsWith('extmep.')
    ) {
      return 'mep';
    }
    if (cat === 'exterior-acoperisuri' || cat === 'exterior-usi' || cat === 'exterior-ferestre') {
      return 'envelope';
    }
    if (
      cat === 'exterior-structuri' ||
      cat === 'exterior-fatada' ||
      cat === 'exterior-scari' ||
      cat === 'exterior-parcela' ||
      cat === 'exterior-curte'
    ) {
      return 'structure';
    }
  }
  return 'furniture';
}

/** Grupează liniile active (neexcluse) pe cele 5 etape de șantier. */
export function groupBudgetByStages(
  doc: ProjectDocument,
  lines: readonly BudgetLine[],
): StageSummary[] {
  const buckets = new Map<ConstructionStage, BudgetLine[]>();
  for (const s of CONSTRUCTION_STAGES) buckets.set(s.id, []);
  for (const l of lines) {
    if (l.excluded) continue;
    buckets.get(stageOfBudgetLine(doc, l))!.push(l);
  }
  return CONSTRUCTION_STAGES.map((s) => {
    const list = buckets.get(s.id)!;
    return {
      stage: s.id,
      label: s.label,
      lines: list,
      netMinor: list.reduce((a, l) => a + l.totals.netMinor, 0),
      grossMinor: list.reduce((a, l) => a + l.totals.grossMinor, 0),
    };
  });
}
