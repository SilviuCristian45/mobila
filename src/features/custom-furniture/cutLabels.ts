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
  thicknessMm: number;
  qty: number;
  grain: GrainDirection;
  edges: CustomPartEdges;
}

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const edgeStyle = (t: CustomPartEdges[keyof CustomPartEdges]): string =>
  t === '2'
    ? '3px solid #0f766e'
    : t === '0.4'
      ? '2px dashed #d97706'
      : '1px dotted #d6d3d1';

const edgeTag = (t: CustomPartEdges[keyof CustomPartEdges]): string =>
  t === 'none' ? '' : `${t}`;

export function buildCutLabelsHtml(
  projectName: string,
  items: readonly PrintableCutLabel[],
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
      return `
        <div class="label">
          <div class="head">
            <span class="code">${esc(p.code)}${copyBadge}</span>
            <span class="cab">${esc(p.cabinetName)}</span>
          </div>
          <div class="part">${esc(p.partName)}</div>
          <div class="mat">${esc(p.material)} · <strong>${p.thicknessMm} mm</strong></div>
          <div class="diagram-row">
            <div class="box" style="border-top:${edgeStyle(p.edges.front)};border-bottom:${edgeStyle(p.edges.back)};border-left:${edgeStyle(p.edges.left)};border-right:${edgeStyle(p.edges.right)};">
              <span class="e-top">${edgeTag(p.edges.front)}</span>
              <span class="e-bot">${edgeTag(p.edges.back)}</span>
              <span class="e-left">${edgeTag(p.edges.left)}</span>
              <span class="e-right">${edgeTag(p.edges.right)}</span>
              <span class="dims">${p.lengthMm} × ${p.widthMm}</span>
            </div>
            <div class="meta">
              <div class="dim-big">${p.lengthMm} × ${p.widthMm} mm</div>
              <div class="grain">${grainIcon}</div>
              <div class="legend"><span class="l2">━</span> 2mm &nbsp; <span class="l04">┄</span> 0.4mm</div>
            </div>
          </div>
        </div>
      `;
    })
    .join('');

  return `<!doctype html>
<html lang="ro">
<head>
  <meta charset="utf-8" />
  <title>Etichete debitare A4 — ${esc(projectName)}</title>
  <style>
    @page { size: A4 portrait; margin: 8mm; }
    * { box-sizing: border-box; }
    body { font-family: system-ui, -apple-system, Segoe UI, sans-serif; margin: 0; padding: 8px; color: #1c1917; background: #fff; }
    .topbar { display: flex; justify-content: space-between; align-items: baseline; border-bottom: 1px solid #d6d3d1; padding-bottom: 6px; margin-bottom: 10px; font-size: 11px; color: #57534e; }
    .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6mm; }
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
