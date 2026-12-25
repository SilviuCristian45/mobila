// Calculator pur de consumabile de șantier (glet, amorsă, vopsea lavabilă, parchet, plintă, gresie/faianță, adeziv, chit).
// 100% determinist, fără React, DOM sau API-uri de platformă.
import type { GeometryModel } from '../geometry';
import type { ProjectDocument } from '../schema';

export interface SiteConsumablesOptions {
  /** Pierdere tehnologică la tăieri/debitări (procent, implicit 10%). */
  wastePercent?: number;
  /** Număr de straturi de vopsea lavabilă (implicit 2). */
  paintCoats?: 2 | 3;
}

export interface SiteConsumableLine {
  id: string;
  category: 'pereti' | 'pardoseli' | 'plinta';
  name: string;
  rawMeasureLabel: string;
  packLabel: string;
  packsCount: number;
  packUnit: 'sac' | 'gal' | 'bidon' | 'cutie' | 'bara' | 'rola' | 'punga';
  unitPriceMinor: number;
  totalMinor: number;
}

export interface SiteConsumablesReport {
  wastePercent: number;
  paintCoats: 2 | 3;
  netWallPaintAreaM2: number;
  ceilingAreaM2: number;
  dryFloorAreaM2: number;
  wetFloorAreaM2: number;
  wetWallTileAreaM2: number;
  skirtingLengthMl: number;
  lines: SiteConsumableLine[];
  totalMinor: number;
}

const WET_ROOM_RE = /(baie|grup sanitar|wc|bucatarie|bucătărie|hol|intrare|balcon|terasa|terasă)/i;
const round2 = (n: number): number => Math.round(n * 100) / 100;

/**
 * Calculează automat necesarul de consumabile de finisaj (rotunjit la ambalaje reale de magazin: saci, găleți, cutii, bare)
 * pornind de la camerele, pereții și golurile din plan.
 */
export function computeSiteConsumables(
  doc: ProjectDocument,
  geometry: GeometryModel,
  opts: SiteConsumablesOptions = {},
): SiteConsumablesReport {
  const wastePercent = Math.max(0, Math.min(30, Math.round(opts.wastePercent ?? 10)));
  const paintCoats: 2 | 3 = opts.paintCoats === 3 ? 3 : 2;
  const wasteFactor = 1 + wastePercent / 100;

  let dryFloorAreaM2 = 0;
  let wetFloorAreaM2 = 0;
  let wetWallTileAreaM2 = 0;
  let totalPerimeterM = 0;

  for (const room of Object.values(doc.rooms)) {
    const geom = geometry.rooms.get(room.id);
    const areaM2 = geom ? geom.areaMm2 / 1_000_000 : 0;
    let perimMm = 0;
    if (geom && geom.polygon.length >= 2) {
      for (let i = 0; i < geom.polygon.length; i++) {
        const p1 = geom.polygon[i]!;
        const p2 = geom.polygon[(i + 1) % geom.polygon.length]!;
        perimMm += Math.hypot(p2.x - p1.x, p2.y - p1.y);
      }
    }
    const perimM = perimMm / 1000;
    if (areaM2 <= 0) continue;

    totalPerimeterM += perimM;
    if (WET_ROOM_RE.test(room.name)) {
      wetFloorAreaM2 += areaM2;
      // Faianță pe pereții zonelor umede până la ~2.2 m înălțime (65% din perimetru util după goluri/mobilier)
      wetWallTileAreaM2 += perimM * 2.2 * 0.65;
    } else {
      dryFloorAreaM2 += areaM2;
    }
  }

  // Suprafață totală netă de pereți (ambele fețe ale pereților interiori + fața interioară a celor exteriori)
  let grossWallAreaM2 = 0;
  let doorWidthSumM = 0;
  let openingsAreaM2 = 0;

  for (const wall of Object.values(doc.walls)) {
    const a = doc.nodes[wall.startNodeId];
    const b = doc.nodes[wall.endNodeId];
    if (!a || !b) continue;
    const lenM = Math.hypot(b.x - a.x, b.y - a.y) / 1000;
    const hM = wall.heightMm / 1000;
    // Estimare conservatoare: 1.5 fețe vizibile în medie per perete din plan
    grossWallAreaM2 += lenM * hM * 1.5;
  }

  for (const op of Object.values(doc.openings)) {
    const wM = op.widthMm / 1000;
    const hM = op.heightMm / 1000;
    openingsAreaM2 += wM * hM;
    if (op.type === 'door') {
      doorWidthSumM += wM;
    }
  }

  const ceilingAreaM2 = dryFloorAreaM2 + wetFloorAreaM2;
  const netWallAreaM2 = Math.max(0, grossWallAreaM2 - openingsAreaM2 - wetWallTileAreaM2);
  const netWallPaintAreaM2 = netWallAreaM2 + ceilingAreaM2;
  const skirtingLengthMl = Math.max(0, totalPerimeterM - doorWidthSumM * 1.2);

  const lines: SiteConsumableLine[] = [];

  if (netWallPaintAreaM2 > 0.1) {
    // 1) Amorsă perete: 0.10 L/m² → bidon 5 L (acoperă ~50 m²)
    const primerLiters = netWallPaintAreaM2 * 0.1 * wasteFactor;
    const primerCans = Math.max(1, Math.ceil(primerLiters / 5));
    lines.push({
      id: 'cons-primer',
      category: 'pereti',
      name: 'Amorsă de perete (bidon 5 L)',
      rawMeasureLabel: `${round2(netWallPaintAreaM2)} m² (pereți + tavan)`,
      packLabel: `${primerCans} bidoane × 5 L (${Math.round(primerCans * 5)} L)`,
      packsCount: primerCans,
      packUnit: 'bidon',
      unitPriceMinor: 4200,
      totalMinor: primerCans * 4200,
    });

    // 2) Glet încărcare + finisaj: ~2.6 kg/m² total (2 mâini) → sac 20 kg
    const puttyKg = netWallPaintAreaM2 * 2.6 * wasteFactor;
    const puttyBags = Math.max(1, Math.ceil(puttyKg / 20));
    lines.push({
      id: 'cons-putty',
      category: 'pereti',
      name: 'Glet de încărcare & finisaj (sac 20 kg)',
      rawMeasureLabel: `${round2(netWallPaintAreaM2)} m² (~${Math.round(puttyKg)} kg)`,
      packLabel: `${puttyBags} saci × 20 kg`,
      packsCount: puttyBags,
      packUnit: 'sac',
      unitPriceMinor: 4800,
      totalMinor: puttyBags * 4800,
    });

    // 3) Vopsea lavabilă: 0.12 L/m²/strat × paintCoats → găleată 15 L
    const paintLiters = netWallPaintAreaM2 * 0.12 * paintCoats * wasteFactor;
    const paintBuckets = Math.max(1, Math.ceil(paintLiters / 15));
    lines.push({
      id: 'cons-paint',
      category: 'pereti',
      name: `Vopsea lavabilă interior — ${paintCoats} straturi (găleată 15 L)`,
      rawMeasureLabel: `${round2(netWallPaintAreaM2)} m² × ${paintCoats} straturi (~${round2(paintLiters)} L)`,
      packLabel: `${paintBuckets} găleți × 15 L`,
      packsCount: paintBuckets,
      packUnit: 'gal',
      unitPriceMinor: 23500,
      totalMinor: paintBuckets * 23500,
    });
  }

  if (dryFloorAreaM2 > 0.1) {
    // 4) Parchet laminat/stratificat: cutie 2.2 m²
    const parquetM2 = dryFloorAreaM2 * wasteFactor;
    const parquetBoxes = Math.max(1, Math.ceil(parquetM2 / 2.2));
    lines.push({
      id: 'cons-parquet',
      category: 'pardoseli',
      name: `Parchet laminat 8–10 mm (+${wastePercent}% pierdere, cutie 2.2 m²)`,
      rawMeasureLabel: `${round2(dryFloorAreaM2)} m² util → ${round2(parquetM2)} m²`,
      packLabel: `${parquetBoxes} cutii × 2.2 m² (${round2(parquetBoxes * 2.2)} m²)`,
      packsCount: parquetBoxes,
      packUnit: 'cutie',
      unitPriceMinor: 16500,
      totalMinor: parquetBoxes * 16500,
    });

    // 5) Folie / substrat sub parchet: rolă 15 m²
    const underlayRolls = Math.max(1, Math.ceil(parquetM2 / 15));
    lines.push({
      id: 'cons-underlay',
      category: 'pardoseli',
      name: 'Substrat / folie parchet 3 mm (rolă 15 m²)',
      rawMeasureLabel: `${round2(parquetM2)} m²`,
      packLabel: `${underlayRolls} role × 15 m²`,
      packsCount: underlayRolls,
      packUnit: 'rola',
      unitPriceMinor: 6500,
      totalMinor: underlayRolls * 6500,
    });
  }

  const totalTileAreaM2 = wetFloorAreaM2 + wetWallTileAreaM2;
  if (totalTileAreaM2 > 0.1) {
    // 6) Gresie & Faianță (băi / bucătărie / hol): cutie 1.44 m²
    const tilesWithWaste = totalTileAreaM2 * wasteFactor;
    const tileBoxes = Math.max(1, Math.ceil(tilesWithWaste / 1.44));
    lines.push({
      id: 'cons-tiles',
      category: 'pardoseli',
      name: `Gresie & Faianță zone umede (+${wastePercent}% pierdere, cutie 1.44 m²)`,
      rawMeasureLabel: `${round2(wetFloorAreaM2)} m² podea + ${round2(wetWallTileAreaM2)} m² pereți`,
      packLabel: `${tileBoxes} cutii × 1.44 m² (${round2(tileBoxes * 1.44)} m²)`,
      packsCount: tileBoxes,
      packUnit: 'cutie',
      unitPriceMinor: 13000,
      totalMinor: tileBoxes * 13000,
    });

    // 7) Adeziv flexibil CM16/CM17: 4.5 kg/m² → sac 25 kg
    const adhesiveKg = tilesWithWaste * 4.5;
    const adhesiveBags = Math.max(1, Math.ceil(adhesiveKg / 25));
    lines.push({
      id: 'cons-adhesive',
      category: 'pardoseli',
      name: 'Adeziv flexibil gresie/faianță (sac 25 kg)',
      rawMeasureLabel: `${round2(tilesWithWaste)} m² (~${Math.round(adhesiveKg)} kg)`,
      packLabel: `${adhesiveBags} saci × 25 kg`,
      packsCount: adhesiveBags,
      packUnit: 'sac',
      unitPriceMinor: 6200,
      totalMinor: adhesiveBags * 6200,
    });

    // 8) Chit de rosturi flexibil: 0.5 kg/m² → pungă 2 kg
    const groutKg = tilesWithWaste * 0.5;
    const groutPacks = Math.max(1, Math.ceil(groutKg / 2));
    lines.push({
      id: 'cons-grout',
      category: 'pardoseli',
      name: 'Chit de rosturi impermeabil (pungă 2 kg)',
      rawMeasureLabel: `${round2(tilesWithWaste)} m² (~${round2(groutKg)} kg)`,
      packLabel: `${groutPacks} pungi × 2 kg`,
      packsCount: groutPacks,
      packUnit: 'punga',
      unitPriceMinor: 2900,
      totalMinor: groutPacks * 2900,
    });
  }

  if (skirtingLengthMl > 0.5) {
    // 9) Plintă perimetrală: bară 2.5 ml
    const skirtingWithWaste = skirtingLengthMl * wasteFactor;
    const skirtingBars = Math.max(1, Math.ceil(skirtingWithWaste / 2.5));
    lines.push({
      id: 'cons-skirting',
      category: 'plinta',
      name: `Plintă perimetrală MDF/PVC (+${wastePercent}% pierdere, bară 2.5 ml)`,
      rawMeasureLabel: `${round2(skirtingLengthMl)} ml net → ${round2(skirtingWithWaste)} ml`,
      packLabel: `${skirtingBars} bare × 2.5 ml (${round2(skirtingBars * 2.5)} ml)`,
      packsCount: skirtingBars,
      packUnit: 'bara',
      unitPriceMinor: 2800,
      totalMinor: skirtingBars * 2800,
    });
  }

  const totalMinor = lines.reduce((sum, l) => sum + l.totalMinor, 0);

  return {
    wastePercent,
    paintCoats,
    netWallPaintAreaM2: round2(netWallPaintAreaM2),
    ceilingAreaM2: round2(ceilingAreaM2),
    dryFloorAreaM2: round2(dryFloorAreaM2),
    wetFloorAreaM2: round2(wetFloorAreaM2),
    wetWallTileAreaM2: round2(wetWallTileAreaM2),
    skirtingLengthMl: round2(skirtingLengthMl),
    lines,
    totalMinor,
  };
}
