// Grupare listă de cumpărături pe raioane de magazin bricolaj (Dedeman / Leroy Merlin / Hornbach)
// + formatare rapidă text pentru WhatsApp. Pur TypeScript (fără DOM/React/Node).
import type { BudgetLine } from './index';
import { UNIT_LABELS_RO } from './labels';

export type StoreAisleId =
  'zidarie' | 'finisaje' | 'electrice' | 'sanitare' | 'tamplarie' | 'mobilier' | 'altele';

export interface StoreAisleGroup {
  id: StoreAisleId;
  label: string;
  badge: string;
  lines: Array<{
    line: BudgetLine;
    roundedQtyLabel: string;
  }>;
  grossMinor: number;
}

const AISLE_META: ReadonlyArray<{ id: StoreAisleId; label: string; badge: string }> = [
  { id: 'zidarie', label: 'Materiale construcții & Zidărie', badge: 'Raion Zidărie' },
  { id: 'finisaje', label: 'Finisaje, Gresie, Parchet & Vopsele', badge: 'Raion Finisaje' },
  { id: 'electrice', label: 'Electrice, Cabluri & Iluminat', badge: 'Raion Electrice' },
  { id: 'sanitare', label: 'Sanitare, Termice & HVAC', badge: 'Raion Sanitare' },
  { id: 'tamplarie', label: 'Tâmplărie, Uși & Ferestre', badge: 'Raion Tâmplărie' },
  { id: 'mobilier', label: 'Mobilier, PAL, MDF & Feronerie', badge: 'Raion Mobilier' },
  { id: 'altele', label: 'Alte materiale & Servicii', badge: 'Altele' },
];

export function classifyBudgetLineAisle(line: BudgetLine): StoreAisleId {
  const desc = line.description.toLowerCase();
  if (
    /(priz|întrerup|intrerup|cablu|tablou|siguran|spot|led|iluminat|lampa|lampă|panou solar|fotovolt|electr)/i.test(
      desc,
    )
  ) {
    return 'electrice';
  }
  if (
    /(sanitar|țeav|teav|ppr|pex|robinet|central|calorifer|radiator|încălzire|incalzire|hvac|aer condiționat|wc|lavoar|cadă|cada|duș|dus|pompă|pompa|boiler|canaliz)/i.test(
      desc,
    )
  ) {
    return 'sanitare';
  }
  if (/(uși|usi|ușă|usa|fereastr|geam|tâmplărie|tamplarie|glaf)/i.test(desc)) {
    return 'tamplarie';
  }
  if (
    /(pal |mdf|cant abs|balamal|glisier|mâner|maner|mobil|dulap|corp |șifonier|sifonier|pat |masă|masa |canapea|bucătărie|bucatarie|debitare)/i.test(
      desc,
    )
  ) {
    return 'mobilier';
  }
  if (
    /(glet|lavabil|vopsea|amors|parchet|gresie|faianț|faiant|plint|adeziv|chit |tapet|zugrăv|zugrav|substrat|folie parchet)/i.test(
      desc,
    )
  ) {
    return 'finisaje';
  }
  if (
    /(cărămid|caramid|bca|beton|șapă|sapa|tencuial|rigips|gips-carton|polistiren|vată|vata|structur|acoperiș|acoperis|fundaț)/i.test(
      desc,
    )
  ) {
    return 'zidarie';
  }
  if (line.category === 'furniture') return 'mobilier';
  if (
    line.category === 'flooring' ||
    line.category === 'wall_finish' ||
    line.category === 'paint'
  ) {
    return 'finisaje';
  }
  return 'altele';
}

/** Rotunjește cantitatea la un pachet practic de cumpărare din magazin. */
export function formatRetailRoundedQty(line: BudgetLine): string {
  const q = line.effective.quantity;
  const unit = UNIT_LABELS_RO[line.unit];
  if (line.unit === 'buc') return `${Math.ceil(q)} ${unit}`;
  if (line.unit === 'm2') {
    const rounded = Math.ceil(q * 10) / 10;
    return `${rounded} ${unit}`;
  }
  if (line.unit === 'ml') {
    const rounded = Math.ceil(q);
    return `${rounded} ${unit}`;
  }
  return `${q} ${unit}`;
}

/** Grupează liniile active de buget pe raioane de magazin (Dedeman / Leroy Merlin). */
export function groupBudgetByStoreAisles(lines: readonly BudgetLine[]): StoreAisleGroup[] {
  const buckets = new Map<StoreAisleId, StoreAisleGroup>();
  for (const meta of AISLE_META) {
    buckets.set(meta.id, {
      id: meta.id,
      label: meta.label,
      badge: meta.badge,
      lines: [],
      grossMinor: 0,
    });
  }
  for (const line of lines) {
    if (line.excluded) continue;
    const aisle = classifyBudgetLineAisle(line);
    const group = buckets.get(aisle)!;
    group.lines.push({ line, roundedQtyLabel: formatRetailRoundedQty(line) });
    group.grossMinor += line.totals.grossMinor;
  }
  return AISLE_META.map((m) => buckets.get(m.id)!).filter((g) => g.lines.length > 0);
}

/** Generează text gata de copiat și trimis pe WhatsApp cu lista grupată pe raioane. */
export function formatAisleShoppingWhatsApp(
  projectName: string,
  groups: readonly StoreAisleGroup[],
  purchasedKeys: ReadonlySet<string>,
): string {
  const out: string[] = [`LISTĂ CUMPĂRĂTURI — ${projectName}`, ''];
  for (const g of groups) {
    const remaining = g.lines.filter((item) => !purchasedKeys.has(item.line.key));
    if (remaining.length === 0) continue;
    out.push(`*${g.label.toUpperCase()}*`);
    for (const item of remaining) {
      out.push(`[ ] ${item.line.description} — ${item.roundedQtyLabel}`);
    }
    out.push('');
  }
  return out.join('\n').trim();
}
