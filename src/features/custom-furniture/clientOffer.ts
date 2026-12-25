// Generatoare HTML/Print PDF pentru Atelier Pro:
// 1) Ofertă Comercială PDF pentru Client (fără costurile interne de achiziție ale meșterului)
// 2) Ghid de Asamblare Pas-cu-Pas (IKEA-style) pe faze cu codurile pieselor
// 3) Fișă Tehnică de Găurire Sistem 32 per placă (diagramă SVG + tabel coordonate X/Y)
import type {
  AssemblyDrillingMap,
  CustomAssembly,
  CutListSummary,
  WorkshopDfmReport,
} from '@/domain';
import { readCraftsmanProfile, type CraftsmanProfile } from '@/lib/craftsman-profile';
import { formatMoney } from '@/lib/format';

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** 1) Ofertă Comercială curată pentru Client (ascunde costul intern și arată datele firmei + prețul final). */
export function buildClientOfferHtml(
  pieceName: string,
  assembly: CustomAssembly,
  cutList: CutListSummary,
  dfm: WorkshopDfmReport,
  currency = 'RON',
  profileOverride?: CraftsmanProfile,
): string {
  const profile = profileOverride ?? readCraftsmanProfile();
  const today = new Date().toISOString().slice(0, 10);
  const { widthMm, depthMm, heightMm } = assembly.size;
  const contactParts = [
    profile.craftsmanName,
    profile.cui ? `CUI: ${profile.cui}` : '',
    profile.phone ? `Tel: ${profile.phone}` : '',
    profile.email,
    profile.city,
  ].filter(Boolean);
  const vatLabel = profile.vatPayer
    ? `Include TVA ${profile.vatPercent}%`
    : 'Neplătitor de TVA (preț final)';
  const logoHtml = profile.logoDataUrl
    ? `<img src="${esc(profile.logoDataUrl)}" alt="" style="max-height:48px;max-width:120px;object-fit:contain;margin-right:12px;" />`
    : '';
  const matRows = cutList.byMaterial
    .map(
      (m) =>
        `<tr><td>${esc(m.materialName)}</td><td>${esc(m.familyLabel)}</td><td>${m.thicknessMm} mm</td><td>${m.panelCount} piese</td></tr>`,
    )
    .join('');
  const hwRows = cutList.hardware
    .map((h) => `<tr><td>${esc(h.name)}</td><td>${h.qty} ${esc(h.unit)}</td></tr>`)
    .join('');

  return `<!doctype html>
<html lang="ro">
<head>
  <meta charset="utf-8" />
  <title>Ofertă Comercială — ${esc(pieceName)}</title>
  <style>
    @page { size: A4 portrait; margin: 14mm; }
    * { box-sizing: border-box; }
    body { font-family: system-ui, -apple-system, Segoe UI, sans-serif; color: #1c1917; margin: 0; font-size: 12px; line-height: 1.5; }
    .header { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 2px solid #0f766e; padding-bottom: 10px; margin-bottom: 18px; }
    .brand { font-size: 18px; font-weight: 800; color: #0f766e; }
    .meta { text-align: right; font-size: 11px; color: #57534e; }
    h1 { font-size: 20px; margin: 0 0 6px; }
    h2 { font-size: 13px; text-transform: uppercase; letter-spacing: .04em; color: #0f766e; border-bottom: 1px solid #e7e5e4; padding-bottom: 4px; margin: 18px 0 8px; }
    .kpi { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; margin: 12px 0; }
    .card { border: 1px solid #e7e5e4; border-radius: 8px; padding: 10px; background: #fafaf9; }
    .card .lbl { font-size: 10px; text-transform: uppercase; color: #78716c; }
    .card .val { font-size: 15px; font-weight: 700; margin-top: 2px; }
    table { width: 100%; border-collapse: collapse; margin-top: 6px; }
    th, td { border-bottom: 1px solid #e7e5e4; padding: 6px 8px; text-align: left; }
    th { background: #f5f5f4; font-size: 11px; color: #44403c; }
    .price-box { margin-top: 20px; border: 2px solid #0f766e; border-radius: 10px; padding: 14px 16px; background: #f0fdfa; display: flex; justify-content: space-between; align-items: center; }
    .price-box .total { font-size: 22px; font-weight: 800; color: #0f766e; }
    .note { margin-top: 16px; font-size: 10.5px; color: #57534e; }
  </style>
</head>
<body>
  <div class="header">
    <div style="display:flex;align-items:center;">
      ${logoHtml}
      <div>
        <div class="brand">${esc(profile.companyName)}</div>
        <div>Ofertă comercială personalizată${contactParts.length > 0 ? ` · ${esc(contactParts.join(' · '))}` : ''}</div>
      </div>
    </div>
    <div class="meta">
      <div>Data ofertei: <strong>${esc(today)}</strong></div>
      <div>Valabilitate: ${profile.offerValidityDays} zile calendaristice</div>
    </div>
  </div>

  <h1>${esc(pieceName)}</h1>
  <div class="kpi">
    <div class="card"><div class="lbl">Dimensiuni gabarit (L × A × H)</div><div class="val">${widthMm} × ${depthMm} × ${heightMm} mm</div></div>
    <div class="card"><div class="lbl">Greutate estimată ansamblu</div><div class="val">${dfm.totalWeightKg} kg</div></div>
    <div class="card"><div class="lbl">Cant ABS perimetral</div><div class="val">${cutList.edgeBandMl} ml</div></div>
  </div>

  <h2>Materiale și Finisaje</h2>
  <table>
    <thead><tr><th>Material &amp; Decor</th><th>Familie</th><th>Grosime</th><th>Elemente</th></tr></thead>
    <tbody>${matRows}</tbody>
  </table>

  <h2>Feronerie și Accesorii Incluse</h2>
  <table>
    <thead><tr><th>Componentă</th><th>Cantitate</th></tr></thead>
    <tbody>${hwRows}</tbody>
  </table>

  ${
    dfm.led.channelCount > 0
      ? `<h2>Iluminare LED Integrată</h2><p>Bandă LED + profil aluminiu încastrat: <strong>${dfm.led.totalStripMl} ml</strong> · Sursă alimentare recomandată: <strong>${dfm.led.recommendedPsuWatts} W</strong> (cu rezervă 20%).</p>`
      : ''
  }

  <div class="price-box">
    <div>
      <div style="font-weight:700;font-size:14px;">Preț total execuție, materiale, feronerie &amp; montaj</div>
      <div style="font-size:11px;color:#44403c;">Include debitare CNC, căntuire ABS, prelucrare și asamblare · ${esc(vatLabel)}</div>
    </div>
    <div class="total">${esc(formatMoney(cutList.clientQuote.clientTotalMinor, currency))}</div>
  </div>

  <p class="note">
    Notă: ${esc(profile.footerNote)} Termen estimat de execuție: ${esc(profile.executionTerms)}.
  </p>
  <script>window.onload = function () { window.print(); };</script>
</body>
</html>`;
}

/** 2) Ghid de Asamblare Pas-cu-Pas (IKEA-style) pe faze logice de montaj. */
export function buildAssemblyGuideHtml(
  pieceName: string,
  assembly: CustomAssembly,
  cutList: CutListSummary,
): string {
  const bodyParts = assembly.parts.filter(
    (p) => p.kind === 'horizontal' || p.kind === 'vertical' || p.kind === 'leg',
  );
  const backParts = assembly.parts.filter((p) => p.kind === 'back');
  const hwParts = assembly.parts.filter(
    (p) => p.kind === 'drawer' || p.kind === 'rod' || p.kind === 'filler',
  );
  const frontParts = assembly.parts.filter((p) => p.kind.startsWith('door_'));

  const listHtml = (list: typeof assembly.parts) =>
    list.length === 0
      ? '<li><em>Nicio piesă în această etapă.</em></li>'
      : list
          .map(
            (p) =>
              `<li><strong>${esc(p.name)}</strong> — ${p.widthMm} × ${p.heightMm} × ${p.depthMm} mm (${p.thicknessMm} mm)</li>`,
          )
          .join('');

  return `<!doctype html>
<html lang="ro">
<head>
  <meta charset="utf-8" />
  <title>Ghid de Asamblare — ${esc(pieceName)}</title>
  <style>
    @page { size: A4 portrait; margin: 12mm; }
    body { font-family: system-ui, -apple-system, Segoe UI, sans-serif; color: #1c1917; font-size: 12px; line-height: 1.5; margin: 0; }
    h1 { font-size: 19px; margin: 0 0 4px; color: #0f766e; }
    .sub { font-size: 11px; color: #57534e; margin-bottom: 14px; }
    .step { border: 1px solid #d6d3d1; border-radius: 10px; padding: 12px 14px; margin-bottom: 12px; break-inside: avoid; }
    .step-head { display: flex; align-items: center; gap: 10px; margin-bottom: 6px; }
    .badge { width: 26px; height: 26px; border-radius: 50%; background: #0f766e; color: #fff; font-weight: 800; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; }
    .title { font-weight: 700; font-size: 14px; }
    ul { margin: 6px 0 0 18px; padding: 0; }
    .tip { margin-top: 8px; padding: 6px 10px; background: #fef3c7; border-radius: 6px; font-size: 11px; color: #78350f; }
  </style>
</head>
<body>
  <h1>Ghid de Asamblare Pas-cu-Pas — ${esc(pieceName)}</h1>
  <div class="sub">Gabarit: ${assembly.size.widthMm} × ${assembly.size.depthMm} × ${assembly.size.heightMm} mm · Total piese: ${cutList.panels.reduce((s, p) => s + p.qty, 0)} buc</div>

  <div class="step">
    <div class="step-head"><span class="badge">1</span><span class="title">Pregătire feronerie &amp; asamblare carcasă</span></div>
    <p>Montează tijele Minifix, diblurile din lemn Ø8 și plăcuțele de balamale/glisiere pe laterale înainte de strângerea carcasei. Asamblează fundul, capacul, montanții și lateralele pe o suprafață plană protejată.</p>
    <ul>${listHtml(bodyParts)}</ul>
    <div class="tip">Sfat de meșter: Verifică orientarea cantului ABS de 2 mm — întotdeauna spre față!</div>
  </div>

  <div class="step">
    <div class="step-head"><span class="badge">2</span><span class="title">Montaj spate PFL/HDF &amp; verificare diagonală în echer</span></div>
    <p>Așază corpul cu fața în jos, măsoară ambele diagonale ale carcasei (trebuie să fie egale la ±1 mm!) și fixează spatele PFL în canal sau cu șuruburi la pas de 150 mm.</p>
    <ul>${listHtml(backParts)}</ul>
  </div>

  <div class="step">
    <div class="step-head"><span class="badge">3</span><span class="title">Montaj sertare, bare haine &amp; blinde compensare</span></div>
    <p>Așază corpul pe poziția finală, reglează picioarele la boloboc (nivelă), prinde corpul în perete cu dibluri dacă H &gt; 1200 mm, apoi montează cutiile de sertare, bara de haine și fâșiile de compensare.</p>
    <ul>${listHtml(hwParts)}</ul>
  </div>

  <div class="step">
    <div class="step-head"><span class="badge">4</span><span class="title">Montaj uși, mânere &amp; reglaj final rosturi (${assembly.defaults.frontGapMm} mm)</span></div>
    <p>Prinde ușile în balamale, aliniază rosturile verticale și orizontale din cele 3 șuruburi de reglaj ale balamalelor (înălțime, lateral, adâncime) și montează mânerele sau sistemele push-to-open.</p>
    <ul>${listHtml(frontParts)}</ul>
  </div>
  <script>window.onload = function () { window.print(); };</script>
</body>
</html>`;
}

/** 3) Fișă Tehnică de Găurire Sistem 32 (HTML/Print cu diagramă SVG + tabel coordonate X/Y per placă). */
export function buildDrillingSheetHtml(pieceName: string, map: AssemblyDrillingMap): string {
  const blocks = map.panels
    .filter((p) => p.holes.length > 0 || p.grooves.length > 0 || p.cutouts.length > 0)
    .map((p) => {
      const svgW = 360;
      const scale = Math.min(
        (svgW - 24) / Math.max(100, p.lengthMm),
        150 / Math.max(100, p.widthMm),
      );
      const rw = Math.round(p.lengthMm * scale);
      const rh = Math.round(p.widthMm * scale);
      const holesSvg = p.holes
        .map((h) => {
          const cx = (12 + h.xMm * scale).toFixed(1);
          const cy = (12 + h.yMm * scale).toFixed(1);
          const r = Math.max(2.5, (h.diameterMm / 2) * scale).toFixed(1);
          const col =
            h.kind === 'hinge_cup' ? '#dc2626' : h.face === 'face' ? '#0f766e' : '#2563eb';
          return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${col}" stroke-width="1.3"/>`;
        })
        .join('');
      const groovesSvg = p.grooves
        .map(
          (g) =>
            `<line x1="${(12 + g.x1Mm * scale).toFixed(1)}" y1="${(12 + g.y1Mm * scale).toFixed(1)}" x2="${(12 + g.x2Mm * scale).toFixed(1)}" y2="${(12 + g.y2Mm * scale).toFixed(1)}" stroke="#d97706" stroke-width="2" stroke-dasharray="4 2"/>`,
        )
        .join('');
      const rows = p.holes
        .map(
          (h) =>
            `<tr><td>${esc(h.label)}</td><td>${h.face === 'face' ? 'Față' : h.face}</td><td>${h.xMm}</td><td>${h.yMm}</td><td>Ø${h.diameterMm} × ${h.depthMm} mm</td></tr>`,
        )
        .join('');
      return `
        <div class="panel">
          <h3>${esc(p.partName)} — ${p.lengthMm} × ${p.widthMm} × ${p.thicknessMm} mm${p.topSlopeMm ? ` (Oblic ${p.topSlopeMm > 0 ? '+' : ''}${p.topSlopeMm} mm)` : ''}</h3>
          <div class="flex">
            <svg width="${rw + 24}" height="${rh + 24}" viewBox="0 0 ${rw + 24} ${rh + 24}">
              <rect x="12" y="12" width="${rw}" height="${rh}" fill="#fafaf9" stroke="#1c1917" stroke-width="1.4"/>
              ${groovesSvg}
              ${holesSvg}
            </svg>
            <table>
              <thead><tr><th>Operație</th><th>Față</th><th>X (mm)</th><th>Y (mm)</th><th>Dimensiune</th></tr></thead>
              <tbody>${rows || '<tr><td colspan="5">Doar canale / decupaje</td></tr>'}</tbody>
            </table>
          </div>
        </div>
      `;
    })
    .join('');

  return `<!doctype html>
<html lang="ro">
<head>
  <meta charset="utf-8" />
  <title>Hartă Găurire Sistem 32 — ${esc(pieceName)}</title>
  <style>
    @page { size: A4 portrait; margin: 10mm; }
    body { font-family: system-ui, -apple-system, Segoe UI, sans-serif; color: #1c1917; font-size: 11px; margin: 0; }
    h1 { font-size: 17px; color: #0f766e; margin: 0 0 4px; }
    .meta { color: #57534e; margin-bottom: 12px; }
    .panel { border: 1px solid #d6d3d1; border-radius: 8px; padding: 10px; margin-bottom: 10px; break-inside: avoid; }
    h3 { margin: 0 0 8px; font-size: 12.5px; }
    .flex { display: flex; gap: 12px; align-items: flex-start; }
    table { flex: 1; border-collapse: collapse; font-size: 10px; }
    th, td { border-bottom: 1px solid #e7e5e4; padding: 3px 5px; text-align: left; }
    th { background: #f5f5f4; }
  </style>
</head>
<body>
  <h1>Hartă de Găurire Sistem 32 — ${esc(pieceName)}</h1>
  <div class="meta">Total găuri: ${map.totalHoles} · Canale: ${map.totalGrooves} · Decupaje: ${map.totalCutouts} · Origine (0,0) = colț stânga-jos placă</div>
  ${blocks || '<p>Nu există operații de găurire pentru acest corp.</p>'}
  <script>window.onload = function () { window.print(); };</script>
</body>
</html>`;
}

/** 4) Prezentare interactivă Read-Only HTML pentru Client (deschidere pe telefon/laptop fără acces la editare). */
export function buildClientReadOnlyHtml(
  pieceName: string,
  assembly: CustomAssembly,
  cutList: CutListSummary,
  dfm: WorkshopDfmReport,
  currency = 'RON',
): string {
  const matPills = cutList.byMaterial
    .map(
      (m) =>
        `<div class="pill"><strong>${esc(m.materialName)}</strong><span>${esc(m.familyLabel)} · ${m.thicknessMm} mm</span></div>`,
    )
    .join('');
  const hwItems = cutList.hardware
    .map((h) => `<li>${esc(h.name)} — <strong>${h.qty} ${esc(h.unit)}</strong></li>`)
    .join('');

  return `<!doctype html>
<html lang="ro">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Prezentare Client — ${esc(pieceName)}</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: system-ui, -apple-system, Segoe UI, sans-serif; margin: 0; background: #f5f5f4; color: #1c1917; padding: 16px; }
    .wrap { max-width: 680px; margin: 0 auto; background: #fff; border-radius: 16px; padding: 20px; box-shadow: 0 8px 30px rgba(0,0,0,.06); }
    .tag { display: inline-block; background: #ccfbf1; color: #0f766e; font-size: 11px; font-weight: 700; padding: 3px 10px; border-radius: 99px; text-transform: uppercase; }
    h1 { margin: 8px 0 4px; font-size: 22px; }
    .dims { color: #57534e; font-size: 13px; margin-bottom: 16px; }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 10px; margin: 12px 0; }
    .pill { border: 1px solid #e7e5e4; border-radius: 10px; padding: 10px; background: #fafaf9; display: flex; flex-direction: column; gap: 2px; font-size: 12px; }
    .pill span { color: #57534e; font-size: 11px; }
    h2 { font-size: 13px; text-transform: uppercase; color: #0f766e; margin: 18px 0 8px; }
    ul { margin: 0; padding-left: 18px; font-size: 13px; line-height: 1.6; }
    .price { margin-top: 18px; padding: 14px; border-radius: 12px; background: #0f766e; color: #fff; display: flex; justify-content: space-between; align-items: center; }
    .price strong { font-size: 20px; }
    .btn { margin-top: 14px; width: 100%; border: 0; border-radius: 10px; padding: 12px; font-size: 14px; font-weight: 700; cursor: pointer; background: #1c1917; color: #fff; }
    .ok { background: #059669; }
  </style>
</head>
<body>
  <div class="wrap">
    <span class="tag">Prezentare Read-Only Client</span>
    <h1>${esc(pieceName)}</h1>
    <div class="dims">Dimensiuni: <strong>${assembly.size.widthMm} × ${assembly.size.depthMm} × ${assembly.size.heightMm} mm</strong> · Greutate estimată: ${dfm.totalWeightKg} kg</div>
    <h2>Materiale &amp; Decoruri Alese</h2>
    <div class="grid">${matPills}</div>
    <h2>Feronerie &amp; Dotări</h2>
    <ul>${hwItems}</ul>
    ${dfm.led.channelCount > 0 ? `<h2>Iluminare LED</h2><p style="font-size:13px">${dfm.led.totalStripMl} ml bandă LED + profil aluminiu · Sursă ${dfm.led.recommendedPsuWatts} W</p>` : ''}
    <div class="price"><span>Valoare totală ofertată</span><strong>${esc(formatMoney(cutList.clientQuote.clientTotalMinor, currency))}</strong></div>
    <button id="approve" class="btn" onclick="this.classList.add('ok');this.textContent='✓ Specificații aprobate de client ('+new Date().toLocaleDateString('ro-RO')+')';">Aprobă culorile și specificațiile</button>
  </div>
</body>
</html>`;
}
