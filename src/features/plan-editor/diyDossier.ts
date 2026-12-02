// Generator Dosar DIY Complet (HTML gata de Print / Save as PDF) — 100% offline.
// Include: copertă, tabel suprafețe pe niveluri, planșe 2D cotate, raport Audit DIY,
// debitare mobilă la comandă multi-corp (dacă există) și deviz grupat pe 5 etape de șantier.
import {
  auditProject,
  computeBudget,
  computeProjectCutList,
  groupBudgetByStages,
  sortedLevels,
  type GeometryModel,
  type ProjectDocument,
} from '@/domain';
import { formatAreaM2, formatMoney } from '@/lib/format';
import { buildArchitecturalSheetSvg } from './exportSheet';

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function buildDiyDossierHtml(doc: ProjectDocument, geometry: GeometryModel): string {
  const levels = sortedLevels(doc);
  const currency = doc.settings.currency;
  const budget = computeBudget(doc, geometry);
  const stages = groupBudgetByStages(doc, budget.lines);
  const audit = auditProject(doc, geometry);
  const cutSummary = computeProjectCutList(doc);

  const totalAreaMm2 = [...geometry.rooms.values()].reduce((s, r) => s + r.areaMm2, 0);
  const dateStr = new Date().toLocaleDateString('ro-RO');

  const roomsRows = levels
    .flatMap((lvl) =>
      [...geometry.rooms.values()]
        .filter((r) => doc.rooms[r.roomId]?.levelId === lvl.id)
        .map((r) => {
          const room = doc.rooms[r.roomId]!;
          return `<tr><td>${esc(lvl.name)}</td><td><strong>${esc(room.name)}</strong></td><td class="num">${esc(formatAreaM2(r.areaMm2))}</td><td class="num">${room.ceilingHeightMm ?? doc.settings.defaultWallHeightMm} mm</td></tr>`;
        }),
    )
    .join('');

  const plansSections = levels
    .map((lvl) => {
      const archSvg = buildArchitecturalSheetSvg(doc, geometry, {
        levelId: lvl.id,
        discipline: 'architecture',
        scale: 50,
      });
      const furnSvg = buildArchitecturalSheetSvg(doc, geometry, {
        levelId: lvl.id,
        discipline: 'furniture',
        scale: 50,
      });
      return `
        <section class="page-break">
          <h2>Plan 2D Arhitectură — ${esc(lvl.name)}</h2>
          <div class="svg-box">${archSvg}</div>
        </section>
        <section class="page-break">
          <h2>Plan 2D Mobilare & Amenajare — ${esc(lvl.name)}</h2>
          <div class="svg-box">${furnSvg}</div>
        </section>
      `;
    })
    .join('');

  const auditRows =
    audit.findings.length === 0
      ? '<p class="ok">Nicio problemă critică detectată de Auditul DIY (Scor: 100/100).</p>'
      : `<table><thead><tr><th>Severitate</th><th>Problemă</th><th>Recomandare DIY</th></tr></thead><tbody>${audit.findings
          .map(
            (f) =>
              `<tr><td><span class="sev sev-${f.severity}">${f.severity === 'error' ? 'Critic' : f.severity === 'warning' ? 'Atenție' : 'Sfat'}</span></td><td><strong>${esc(f.title)}</strong><br/><span class="muted">${esc(f.detail)}</span></td><td>${esc(f.tip)}</td></tr>`,
          )
          .join('')}</tbody></table>`;

  const cutSection =
    cutSummary.cabinets.length > 0
      ? `
        <section class="page-break">
          <h2>Mobilă la comandă — Debitare agregată (${cutSummary.cabinets.length} corpuri)</h2>
          <p class="muted">Coli necesare (optimizat comun): <strong>${cutSummary.sheetsNeeded}</strong> · Coli economisite: <strong>${cutSummary.sheetsSaved}</strong> · Cant ABS total: <strong>${cutSummary.edgeBandMl} ml</strong> · Cost estimativ mobilă: <strong>${esc(formatMoney(cutSummary.cost.totalMinor, currency))}</strong></p>
          <table>
            <thead><tr><th>Cod</th><th>Corp</th><th>Piesă</th><th>Material</th><th class="num">L × l × g (mm)</th><th class="num">Buc</th><th>Canturi</th></tr></thead>
            <tbody>
              ${cutSummary.panels
                .map(
                  (p) =>
                    `<tr><td><code>${esc(p.labelCode)}</code></td><td>${esc(p.cabinetName)}</td><td>${esc(p.part)}</td><td>${esc(p.material)}</td><td class="num">${p.lengthMm}×${p.widthMm}×${p.thicknessMm}</td><td class="num">${p.qty}</td><td>${esc(p.edgeSummary)}</td></tr>`,
                )
                .join('')}
            </tbody>
          </table>
        </section>
      `
      : '';

  const stageBlocks = stages
    .filter((s) => s.lines.length > 0)
    .map(
      (st) => `
        <h3>${esc(st.label)} — ${esc(formatMoney(st.grossMinor, currency))}</h3>
        <table>
          <thead><tr><th style="width:28px">☐</th><th>Descriere</th><th class="num">Cant.</th><th>UM</th><th class="num">Preț unit.</th><th class="num">Total (${esc(currency)})</th></tr></thead>
          <tbody>
            ${st.lines
              .map(
                (l) =>
                  `<tr><td>☐</td><td>${esc(l.description)}${l.priceSource === 'demo' ? ' <span class="badge">demo</span>' : ''}</td><td class="num">${l.effective.quantity}</td><td>${esc(l.unit)}</td><td class="num">${esc(formatMoney(l.effective.unitPriceMinor, currency))}</td><td class="num"><strong>${esc(formatMoney(l.totals.grossMinor, currency))}</strong></td></tr>`,
              )
              .join('')}
          </tbody>
        </table>
      `,
    )
    .join('');

  return `<!doctype html>
<html lang="ro">
<head>
  <meta charset="utf-8" />
  <title>Dosar DIY — ${esc(doc.name)}</title>
  <style>
    @page { size: A4 portrait; margin: 12mm; }
    * { box-sizing: border-box; }
    body { font-family: system-ui, -apple-system, Segoe UI, sans-serif; color: #1c1917; margin: 0; padding: 16px; line-height: 1.45; }
    h1 { font-size: 24px; margin: 0 0 6px; color: #0f766e; }
    h2 { font-size: 16px; border-bottom: 2px solid #0f766e; padding-bottom: 4px; margin: 18px 0 10px; }
    h3 { font-size: 13px; margin: 14px 0 6px; color: #292524; }
    .muted { color: #57534e; font-size: 12px; }
    .kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin: 14px 0 18px; }
    .kpi { border: 1px solid #d6d3d1; border-radius: 8px; padding: 10px; background: #fafaf9; }
    .kpi .lbl { font-size: 10px; text-transform: uppercase; color: #78716c; }
    .kpi .val { font-size: 16px; font-weight: 700; margin-top: 2px; }
    table { width: 100%; border-collapse: collapse; font-size: 11px; margin-bottom: 12px; }
    th, td { border: 1px solid #e7e5e4; padding: 5px 7px; text-align: left; vertical-align: top; }
    th { background: #f5f5f4; font-weight: 600; }
    .num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
    .svg-box svg { width: 100%; height: auto; border: 1px solid #e7e5e4; }
    .badge { display: inline-block; padding: 1px 4px; font-size: 9px; border-radius: 4px; background: #fef3c7; color: #92400e; }
    .sev { display: inline-block; padding: 2px 6px; border-radius: 4px; font-size: 10px; font-weight: 600; }
    .sev-error { background: #fee2e2; color: #991b1b; }
    .sev-warning { background: #fef3c7; color: #92400e; }
    .sev-info { background: #e0f2fe; color: #075985; }
    .ok { padding: 10px; border-radius: 8px; background: #ecfdf5; color: #065f46; font-size: 12px; }
    .page-break { page-break-before: always; }
    @media print { body { padding: 0; } }
  </style>
</head>
<body>
  <header>
    <p class="muted">RoomCraft — Dosar de Șantier & Renovare DIY · Generat la ${esc(dateStr)}</p>
    <h1>${esc(doc.name)}</h1>
    <div class="kpis">
      <div class="kpi"><div class="lbl">Suprafață utilă</div><div class="val">${esc(formatAreaM2(totalAreaMm2))}</div></div>
      <div class="kpi"><div class="lbl">Niveluri / Camere</div><div class="val">${levels.length} / ${geometry.rooms.size}</div></div>
      <div class="kpi"><div class="lbl">Scor Audit DIY</div><div class="val">${audit.score}/100</div></div>
      <div class="kpi"><div class="lbl">Buget estimat (cu TVA)</div><div class="val">${esc(formatMoney(budget.total.grossMinor, currency))}</div></div>
    </div>
  </header>

  <section>
    <h2>1. Centralizator suprafețe</h2>
    ${roomsRows ? `<table><thead><tr><th>Nivel</th><th>Încăpere</th><th class="num">Suprafață</th><th class="num">Înălțime tavan</th></tr></thead><tbody>${roomsRows}</tbody></table>` : '<p class="muted">Nu există camere definite.</p>'}
  </section>

  <section>
    <h2>2. Verificare automată DIY (Ergonomie, Lumină, Coliziuni, Scări)</h2>
    ${auditRows}
  </section>

  ${plansSections}
  ${cutSection}

  <section class="page-break">
    <h2>Listă de cumpărături & Deviz pe etape de șantier</h2>
    <p class="muted">Estimare orientativă (valorile marcate „demo” sunt demonstrative; ajustează-le după ofertele reale). Total general cu rezervă și TVA: <strong>${esc(formatMoney(budget.total.grossMinor, currency))}</strong></p>
    ${stageBlocks || '<p class="muted">Nu există linii în buget.</p>'}
  </section>

  <script>window.onload = function () { window.print(); };</script>
</body>
</html>`;
}
