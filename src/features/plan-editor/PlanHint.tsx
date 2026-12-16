import type { Tool } from './types';

/** Micro-indicație contextuală discretă (1 linie, colțul stânga-jos al canvas-ului); păstrează `id="plan-hint"` pentru `aria-describedby`. */
export function PlanHint({
  placing,
  tool,
  drawing,
}: {
  placing: boolean;
  tool: Tool;
  /** Un fir de perete e început (unealta „Perete nou”)? */
  drawing: boolean;
}) {
  const text = placing
    ? 'Click pe plan pentru a plasa · R rotește · Esc anulează'
    : tool === 'eyedropper'
      ? 'Pipetă materiale: click pe cameră/perete/obiect pentru a copia sau aplica finisajul · Esc închide'
      : tool === 'measure'
        ? 'Riglă liberă: click pentru punctul A, apoi click pentru punctul B · Esc închide'
        : tool === 'wall'
          ? drawing
            ? 'Click pentru capăt sau tastează lungimea + Enter · Alt = unghi liber · Esc oprește'
            : 'Click pe un nod sau punct din grilă pentru începutul peretelui'
          : 'Trage camere din panoul stâng · Shift+Drag: selecție chenar · Click-dreapta: meniu · Săgeți: mutare';

  return (
    <p
      id="plan-hint"
      className="pointer-events-none max-w-[32rem] truncate rounded-full border border-stone-200/80 bg-surface/85 px-3 py-1 text-[11px] text-stone-600 shadow-xs backdrop-blur-md"
      data-testid="plan-hint"
      title={text}
    >
      {text}
    </p>
  );
}
