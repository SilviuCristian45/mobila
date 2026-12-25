import { describe, expect, it } from 'vitest';
import {
  clampDistance,
  clampPitch,
  shortestAngleDelta,
} from '@/features/viewer-3d/ThirdPersonExplorer';

describe('ThirdPersonExplorer — matematică mișcare & cameră', () => {
  it('calculează cea mai scurtă diferență de unghi fără salturi peste ±π', () => {
    expect(shortestAngleDelta(0, Math.PI / 2)).toBeCloseTo(Math.PI / 2, 5);
    expect(shortestAngleDelta(Math.PI - 0.1, -Math.PI + 0.1)).toBeCloseTo(0.2, 5);
    expect(shortestAngleDelta(-Math.PI + 0.1, Math.PI - 0.1)).toBeCloseTo(-0.2, 5);
  });

  it('limitează pitch-ul și distanța camerei în intervale sigure', () => {
    expect(clampPitch(-1)).toBe(0.08);
    expect(clampPitch(2.5)).toBe(1.25);
    expect(clampPitch(0.5)).toBe(0.5);

    expect(clampDistance(0.2)).toBe(1.5);
    expect(clampDistance(12)).toBe(6.0);
    expect(clampDistance(3.1)).toBe(3.1);
  });
});
