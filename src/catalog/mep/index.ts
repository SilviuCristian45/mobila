// Punct de intrare modular pentru toate rețetele procedurale de instalații (electrice, termice, HVAC, sanitare, exterior/energie).
import type { ArchRecipe } from '../exterior/helpers';
import { ELECTRICAL_RECIPES } from './electrical';
import { EXTERIOR_MEP_RECIPES } from './exterior-mep';
import { HVAC_RECIPES } from './hvac';
import { PLUMBING_RECIPES } from './plumbing';
import { THERMAL_RECIPES } from './thermal';

export { ELECTRICAL_RECIPES } from './electrical';
export { THERMAL_RECIPES } from './thermal';
export { HVAC_RECIPES } from './hvac';
export { PLUMBING_RECIPES } from './plumbing';
export { EXTERIOR_MEP_RECIPES } from './exterior-mep';

export const MEP_RECIPES: readonly ArchRecipe[] = [
  ...ELECTRICAL_RECIPES,
  ...THERMAL_RECIPES,
  ...HVAC_RECIPES,
  ...PLUMBING_RECIPES,
  ...EXTERIOR_MEP_RECIPES,
];
