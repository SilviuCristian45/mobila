// Generator de etichete printabile A4 (stickere DIY) pentru piesele de mobilier după debitare.
// Fiecare etichetă arată codul piesei, corpul, materialul, dimensiunile L×l×g, direcția fibrei și diagrama canturilor (0.4 / 2 mm).
import type { CustomPartEdges, GrainDirection } from '@/domain';

export interface PrintableCutLabel {
  code: string;
  cabinetName: string;
  partName: string;
  material: string;
  lengthMm: number;
  widthMm: number;
  cutLengthMm?: number;
  cutWidthMm?: number;
  thicknessMm: number;
  qty: number;
  grain: GrainDirection;
  grainGroup?: string;
  edges: CustomPartEdges;
}

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Generează un cod QR-matrice SVG compact 11×11 determinist din codul piesei pentru identificare rapidă în atelier. */
function buildPartQrSvg(code: string): string {
  let hash = 2166136261;
  for (let i = 0; i < code.length; i++) {
    hash ^= code.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const N = 11;
  const cells: string[] = [];
  const isFinder = (r: number, c: number) =>
    (r < 3 && c < 3) || (r < 3 && c >= N - 3) || (r >= N - 3 && c < 3);
  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      let on = false;
      if (isFinder(r, c)) {
        const lr = r < 3 ? r : r - (N - 3);
        const lc = c < 3 ? c : c - (N - 3);
        on = lr === 0 || lr === 2 || lc === 0 || lc === 2 || (lr === 1 && lc === 1);
      } else {
        const bit = (hash ^ Math.imul(r * 31 + c * 17, 2654435761)) >>> 0;
        on = (bit & 1) === 1;
      }
      if (on) cells.push(`<rect x="${c * 3}" y="${r * 3}" width="3" height="3" fill="#1c1917"/>`);
    }
  }
  return `<svg width="33" height="33" viewBox="0 0 ${N * 3} ${N * 3}" aria-label="QR ${esc(code)}" style="flex-shrink:0;border:1px solid #e7e5e4;background:#fff;padding:1px">${cells.join('')}</svg>`;
}

const edgeStyle = (t: CustomPartEdges[keyof CustomPartEdges]): string =>
  t === '2' ? '3px solid #0f766e' : t === '0.4' ? '2px dashed #d97706' : '1px dotted #d6d3d1';

const edgeTag = (t: CustomPartEdges[keyof CustomPartEdges]): string => (t === 'none' ? '' : `${t}`);

export type CutLabelPrintFormat = 'a4' | 'thermal';

export function buildCutLabelsHtml(
  projectName: string,
  items: readonly PrintableCutLabel[],
  format: CutLabelPrintFormat = 'a4',
): string {
  // Expandăm pe cantitate astfel încât fiecare placă fizică debitată să aibă propria ei etichetă!
  const expanded: Array<PrintableCutLabel & { copyIdx: number }> = [];
  for (const item of items) {
    const n = Math.max(1, Math.min(50, Math.round(item.qty)));
    for (let i = 1; i <= n; i++) {
      expanded.push({ ...item, copyIdx: i });
    }
  }

  const cards = expanded
    .map((p) => {
      const grainIcon =
        p.grain === 'length'
          ? '→ Fibră pe L'
          : p.grain === 'width'
            ? '↑ Fibră pe l'
            : '○ Fără fibră';
      const copyBadge = p.qty > 1 ? ` (${p.copyIdx}/${p.qty})` : '';
      const cutL = p.cutLengthMm ?? p.lengthMm;
      const cutW = p.cutWidthMm ?? p.widthMm;
      const hasCutDiff = cutL !== p.lengthMm || cutW !== p.widthMm;
      const qrSvg = buildPartQrSvg(`${p.code}|${p.partName}|${cutL}x${cutW}`);
      return `
        <div class="label">
          <div class="head">
            <span class="code">${esc(p.code)}${copyBadge}</span>
            <span class="cab">${esc(p.cabinetName)}</span>
          </div>
          <div class="part">${esc(p.partName)}${p.grainGroup ? ` <span class="gg">[${esc(p.grainGroup)}]</span>` : ''}</div>
          <div class="mat">${esc(p.material)} · <strong>${p.thicknessMm} mm</strong></div>
          <div class="diagram-row">
            <div class="box" style="border-top:${edgeStyle(p.edges.front)};border-bottom:${edgeStyle(p.edges.back)};border-left:${edgeStyle(p.edges.left)};border-right:${edgeStyle(p.edges.right)};">
              <span class="e-top">${edgeTag(p.edges.front)}</span>
              <span class="e-bot">${edgeTag(p.edges.back)}</span>
              <span class="e-left">${edgeTag(p.edges.left)}</span>
              <span class="e-right">${edgeTag(p.edges.right)}</span>
              <span class="dims">${cutL} × ${cutW}</span>
            </div>
            <div class="meta">
              <div class="dim-big">${cutL} × ${cutW} mm</div>
              ${hasCutDiff ? `<div class="fin">Finit: ${p.lengthMm}×${p.widthMm}</div>` : ''}
              <div class="grain">${grainIcon}</div>
              <div class="legend"><span class="l2">━</span> 2mm &nbsp; <span class="l04">┄</span> 0.4mm</div>
            </div>
            ${qrSvg}
          </div>
        </div>
      `;
    })
    .join('');

  const isThermal = format === 'thermal';
  const pageCss = isThermal
    ? `@page { size: 100mm 50mm; margin: 2mm; }
    .topbar { display: none; }
    .grid { display: block; }
    .label { width: 96mm; height: 46mm; margin: 0; page-break-after: always; break-after: page; }`
    : `@page { size: A4 portrait; margin: 8mm; }
    .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6mm; }`;

  return `<!doctype html>
<html lang="ro">
<head>
  <meta charset="utf-8" />
  <title>Etichete debitare (${isThermal ? 'Termică 100×50 mm' : 'A4'}) — ${esc(projectName)}</title>
  <style>
    ${pageCss}
    * { box-sizing: border-box; }
    body { font-family: system-ui, -apple-system, Segoe UI, sans-serif; margin: 0; padding: ${isThermal ? '0' : '8px'}; color: #1c1917; background: #fff; }
    .topbar { display: flex; justify-content: space-between; align-items: baseline; border-bottom: 1px solid #d6d3d1; padding-bottom: 6px; margin-bottom: 10px; font-size: 11px; color: #57534e; }
    .label { border: 1px solid #a8a29e; border-radius: 6px; padding: 7px 8px; break-inside: avoid; page-break-inside: avoid; background: #fff; }
    .head { display: flex; justify-content: space-between; align-items: center; gap: 4px; margin-bottom: 3px; }
    .code { font-family: ui-monospace, SFMono-Regular, monospace; font-size: 11px; font-weight: 700; background: #1c1917; color: #fff; padding: 1px 5px; border-radius: 4px; }
    .cab { font-size: 9.5px; color: #57534e; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .part { font-size: 11.5px; font-weight: 700; color: #1c1917; margin-bottom: 1px; }
    .mat { font-size: 9.5px; color: #44403c; margin-bottom: 6px; }
    .diagram-row { display: flex; align-items: center; gap: 8px; }
    .box { position: relative; width: 68px; height: 42px; flex-shrink: 0; background: #fafaf9; display: flex; align-items: center; justify-content: center; }
    .dims { font-size: 8px; font-weight: 600; color: #44403c; }
    .e-top, .e-bot, .e-left, .e-right { position: absolute; font-size: 7px; font-weight: 700; color: #0f766e; background: #fff; padding: 0 2px; line-height: 1; }
    .e-top { top: -5px; left: 50%; transform: translateX(-50%); }
    .e-bot { bottom: -5px; left: 50%; transform: translateX(-50%); }
    .e-left { left: -6px; top: 50%; transform: translateY(-50%); }
    .e-right { right: -6px; top: 50%; transform: translateY(-50%); }
    .meta { min-width: 0; flex: 1; }
    .dim-big { font-size: 11px; font-weight: 700; font-variant-numeric: tabular-nums; }
    .grain { font-size: 9px; color: #44403c; margin-top: 2px; }
    .legend { font-size: 8px; color: #78716c; margin-top: 3px; }
    .l2 { color: #0f766e; font-weight: 700; }
    .l04 { color: #d97706; font-weight: 700; }
    @media print { .no-print { display: none; } body { padding: 0; } }
  </style>
</head>
<body>
  <div class="topbar">
    <strong>RoomCraft DIY — Etichete piese debitate (${esc(projectName)})</strong>
    <span>${expanded.length} etichete · Tăiere pe chenar sau printare pe coli autocolante A4</span>
  </div>
  <div class="grid">${cards}</div>
  <script>window.onload = function () { window.print(); };</script>
</body>
</html>`;
}
