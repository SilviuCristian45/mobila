// Generator Ofertă Generală + Deviz pe Etape + Grafic Gantt SVG (A4 Print / PDF) cu Profilul Firmei.
import {
  UNIT_LABELS_RO,
  analyzeGeometry,
  computeSiteSchedule,
  groupBudgetByStages,
  type BudgetSummary,
  type ProjectDocument,
} from '@/domain';
import { readCraftsmanProfile, type CraftsmanProfile } from '@/lib/craftsman-profile';
import { formatMoney } from '@/lib/format';

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function buildProjectQuoteHtml(
  doc: ProjectDocument,
  summary: BudgetSummary,
  profileOverride?: CraftsmanProfile,
): string {
  const profile = profileOverride ?? readCraftsmanProfile();
  const currency = doc.settings.currency;
  const today = new Date().toISOString().slice(0, 10);
  const activeLines = summary.lines.filter((l) => !l.excluded);
  const stages = groupBudgetByStages(doc, activeLines).filter((s) => s.lines.length > 0);
  const geometry = analyzeGeometry(doc);
  const schedule = computeSiteSchedule(doc, geometry, activeLines);

  const contactParts = [
    profile.craftsmanName,
    profile.cui ? `CUI: ${profile.cui}` : '',
    profile.phone ? `Tel: ${profile.phone}` : '',
    profile.email,
    profile.city,
  ].filter(Boolean);

  const logoHtml = profile.logoDataUrl
    ? `<img src="${esc(profile.logoDataUrl)}" alt="" style="max-height:48px;max-width:120px;object-fit:contain;margin-right:12px;" />`
    : '';

  const stageBlocks = stages
    .map(
      (st) => `
      <h3>${esc(st.label)} <span class="stage-tot">${esc(formatMoney(st.grossMinor, currency))}</span></h3>
      <table>
        <thead>
          <tr>
            <th>Descriere lucrare / material</th>
            <th class="num">Cantitate</th>
            <th class="num">Preț unitar</th>
            <th class="num">Total</th>
          </tr>
        </thead>
        <tbody>
          ${st.lines
            .map(
              (l) => `
              <tr>
                <td>${esc(l.description)}</td>
                <td class="num">${l.effective.quantity} ${esc(UNIT_LABELS_RO[l.unit])}</td>
                <td class="num">${esc(formatMoney(l.effective.unitPriceMinor, currency))}</td>
                <td class="num"><strong>${esc(formatMoney(l.totals.grossMinor, currency))}</strong></td>
              </tr>`,
            )
            .join('')}
        </tbody>
      </table>`,
    )
    .join('');

  // Grafic Gantt SVG compact pe zile lucrătoare
  const totalDays = Math.max(1, schedule.totalWorkingDays);
  const barAreaW = 360;
  const labelW = 240;
  const rowH = 26;
  const svgH = schedule.phases.length * rowH + 28;
  const ganttRows = schedule.phases
    .map((ph, idx) => {
      const y = 20 + idx * rowH;
      const x = labelW + ((ph.startDay - 1) / totalDays) * barAreaW;
      const w = Math.max(18, (ph.durationDays / totalDays) * barAreaW);
      const colors = ['#0f766e', '#0369a1', '#b45309', '#4d7c0f', '#57534e'];
      const fill = colors[idx % colors.length]!;
      return `
        <text x="4" y="${y + 15}" font-size="10" fill="#1c1917" font-weight="600">${esc(ph.label)}</text>
        <rect x="${x.toFixed(1)}" y="${y + 4}" width="${w.toFixed(1)}" height="16" rx="4" fill="${fill}" />
        <text x="${(x + w + 5).toFixed(1)}" y="${y + 15}" font-size="9.5" fill="#44403c">Z${ph.startDay}–Z${ph.endDay} (${ph.durationDays}z)</text>
      `;
    })
    .join('');

  const vatLabel = profile.vatPayer
    ? `Regim TVA: plătitor (${profile.vatPercent}%)`
    : 'Regim TVA: neplătitor (prețuri finale)';

  return `<!doctype html>
<html lang="ro">
<head>
  <meta charset="utf-8" />
  <title>Deviz &amp; Ofertă — ${esc(doc.name)}</title>
  <style>
    @page { size: A4 portrait; margin: 12mm; }
    * { box-sizing: border-box; }
    body { font-family: system-ui, -apple-system, Segoe UI, sans-serif; color: #1c1917; font-size: 11.5px; line-height: 1.45; margin: 0; }
    .header { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 2px solid #0f766e; padding-bottom: 10px; margin-bottom: 14px; }
    .brand { font-size: 18px; font-weight: 800; color: #0f766e; }
    .meta { text-align: right; font-size: 10.5px; color: #57534e; }
    h1 { font-size: 19px; margin: 0 0 6px; }
    h2 { font-size: 13px; text-transform: uppercase; letter-spacing: .04em; color: #0f766e; margin: 16px 0 8px; border-bottom: 1px solid #e7e5e4; padding-bottom: 3px; }
    h3 { font-size: 12px; margin: 12px 0 4px; display: flex; justify-content: space-between; color: #292524; }
    .stage-tot { color: #0f766e; font-variant-numeric: tabular-nums; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 6px; font-size: 10.5px; }
    th, td { border-bottom: 1px solid #e7e5e4; padding: 4px 6px; text-align: left; }
    th { background: #f5f5f4; color: #44403c; font-size: 10px; }
    .num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
    .totals { margin-top: 14px; border: 2px solid #0f766e; border-radius: 10px; padding: 12px 14px; background: #f0fdfa; display: flex; justify-content: space-between; align-items: center; break-inside: avoid; }
    .totals .grand { font-size: 20px; font-weight: 800; color: #0f766e; font-variant-numeric: tabular-nums; }
    .gantt-box { border: 1px solid #e7e5e4; border-radius: 10px; padding: 10px; background: #fafaf9; break-inside: avoid; }
    .note { margin-top: 12px; font-size: 10px; color: #57534e; }
  </style>
</head>
<body>
  <div class="header">
    <div style="display:flex;align-items:center;">
      ${logoHtml}
      <div>
        <div class="brand">${esc(profile.companyName)}</div>
        <div>Deviz General &amp; Ofertă Lucrări${contactParts.length > 0 ? ` · ${esc(contactParts.join(' · '))}` : ''}</div>
      </div>
    </div>
    <div class="meta">
      <div>Data: <strong>${esc(today)}</strong></div>
      <div>Valabilitate: ${profile.offerValidityDays} zile</div>
      <div>${esc(vatLabel)}</div>
    </div>
  </div>

  <h1>Proiect: ${esc(doc.name)}</h1>

  <h2>Deviz estimativ pe etape de șantier</h2>
  ${stageBlocks || '<p>Nu există linii active în buget.</p>'}

  <div class="totals">
    <div>
      <div style="font-weight:700;font-size:13px;">Total general estimat (materiale + manoperă inclusă)</div>
      <div style="font-size:10.5px;color:#44403c;">
        Subtotal: ${esc(formatMoney(summary.subtotal.grossMinor, currency))}
        ${summary.contingency.grossMinor > 0 ? ` · Rezervă neprevăzute: ${esc(formatMoney(summary.contingency.grossMinor, currency))}` : ''}
      </div>
    </div>
    <div class="grand">${esc(formatMoney(summary.total.grossMinor, currency))}</div>
  </div>

  <h2>Grafic estimativ de execuție (${schedule.totalWorkingDays} zile lucrătoare · ~${schedule.totalWeeksApprox} săptămâni)</h2>
  <div class="gantt-box">
    <svg width="100%" viewBox="0 0 ${labelW + barAreaW + 90} ${svgH}" xmlns="http://www.w3.org/2000/svg">
      <line x1="${labelW}" y1="12" x2="${labelW + barAreaW}" y2="12" stroke="#d6d3d1" stroke-width="1" />
      <text x="${labelW}" y="10" font-size="9" fill="#78716c">Ziua 1</text>
      <text x="${labelW + barAreaW}" y="10" font-size="9" fill="#78716c" text-anchor="end">Ziua ${totalDays}</text>
      ${ganttRows}
    </svg>
  </div>

  <p class="note">
    Notă: ${esc(profile.footerNote)} Termen estimat: ${esc(profile.executionTerms)}.
  </p>
  <script>window.onload = function () { window.print(); };</script>
</body>
</html>`;
}
