// Punct de intrare modular pentru rețetele procedurale de construcție exterioară (uși, geamuri, acoperișuri).
import { EXTERIOR_DOOR_RECIPES } from './doors';
import { EXTERIOR_ROOF_RECIPES } from './roofs';
import { EXTERIOR_WINDOW_RECIPES } from './windows';
import type { ArchRecipe } from './helpers';

export { EXTERIOR_DOOR_RECIPES } from './doors';
export { EXTERIOR_WINDOW_RECIPES } from './windows';
export { EXTERIOR_ROOF_RECIPES } from './roofs';
export type { ArchRecipe } from './helpers';

export const EXTERIOR_ARCH_RECIPES: readonly ArchRecipe[] = [
  ...EXTERIOR_DOOR_RECIPES,
  ...EXTERIOR_WINDOW_RECIPES,
  ...EXTERIOR_ROOF_RECIPES,
];
