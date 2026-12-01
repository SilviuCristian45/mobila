// Calcule pure pentru poziția soarelui (oră + orientare N/E/S/V), atmosferă Zi/Apus/Noapte și lumini.

export interface SunEnvironment {
  direction: [number, number, number];
  sunIntensity: number;
  hemiIntensity: number;
  sunColor: string;
  skyColor: string;
  groundColor: string;
  backgroundLight: string;
  backgroundDark: string;
  isNight: boolean;
}

const LIGHT_FIXTURE_RECIPES = new Set([
  'elec-spot',
  'elec-sconce',
  'floor-lamp',
  'ceiling-light',
  'street-lamp',
]);

export const isLightFixtureRecipe = (recipeId: string | null | undefined): boolean =>
  !!recipeId && LIGHT_FIXTURE_RECIPES.has(recipeId);

/**
 * Calculează direcția soarelui și culorile luminii pentru ora zilei (`hour` ∈ [0, 24])
 * și orientarea busolei (`northDeg`: 0 = Nord sus/-Z, 90 = Est, 180 = Sud, 270 = Vest).
 */
export function computeSunEnvironment(
  hour: number,
  northDeg = 0,
  hasExterior = false,
): SunEnvironment {
  const h = ((hour % 24) + 24) % 24;
  const isNight = h < 6 || h >= 20.5;
  if (isNight) {
    return {
      direction: [-0.35, 0.72, -0.55],
      sunIntensity: 0.35,
      hemiIntensity: 0.32,
      sunColor: '#9ab4e8',
      skyColor: '#283856',
      groundColor: '#1a2029',
      backgroundLight: '#141d2b',
      backgroundDark: '#0d131d',
      isNight: true,
    };
  }

  // Traiectorie solară simplificată: răsărit la 6:00 (Est), zenit la 13:00 (Sud), apus la 20:30 (Vest)
  const dayT = Math.max(0, Math.min(1, (h - 6) / 14.5));
  const elevRad = Math.sin(dayT * Math.PI) * ((62 * Math.PI) / 180) + (6 * Math.PI) / 180;
  const azimRad = ((dayT - 0.5) * 160 * Math.PI) / 180 + (northDeg * Math.PI) / 180;

  const cosE = Math.cos(elevRad);
  const dx = Math.sin(azimRad) * cosE;
  const dy = Math.sin(elevRad);
  const dz = Math.cos(azimRad) * cosE;

  const golden = dayT < 0.18 || dayT > 0.82;
  return {
    direction: [dx, dy, dz],
    sunIntensity: golden ? 1.25 : 1.75,
    hemiIntensity: golden ? 0.78 : 1.05,
    sunColor: golden ? '#ffba7a' : '#fff8eb',
    skyColor: golden ? '#ffd6b0' : hasExterior ? '#e8f3ff' : '#ffffff',
    groundColor: hasExterior ? '#5d7a4f' : '#a8a29e',
    backgroundLight: golden ? '#f2d3b8' : hasExterior ? '#dcebf7' : '#f5f5f4',
    backgroundDark: golden ? '#2a1f1c' : hasExterior ? '#17202a' : '#1c1917',
    isNight: false,
  };
}
