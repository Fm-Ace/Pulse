import { describe, expect, it } from 'vitest';
import { chartRange, chartSegments } from './chart';
import type { History } from './metrics';

describe('chartRange', () => {
  it('keeps the fixed scale for ordinary charts', () => {
    expect(chartRange([24, 26, 28], false, 100)).toEqual({ floor: 0, ceiling: 100 });
  });

  it('expands small memory changes instead of flattening them against zero', () => {
    const range = chartRange([62.1, 62.3, 62.6, 62.4], true);
    expect(range.floor).toBeGreaterThan(60);
    expect(range.ceiling).toBeLessThan(65);
    expect(range.ceiling - range.floor).toBeGreaterThanOrEqual(2);
  });

  it('keeps the adaptive range bounded at zero and one hundred', () => {
    expect(chartRange([0, 0, 0], true)).toEqual({ floor: 0, ceiling: 2 });
    expect(chartRange([100, 100], true)).toEqual({ floor: 98, ceiling: 100 });
  });

  it('uses a minimum readable range for constant values', () => {
    const range = chartRange([44, 44, 44], true);
    expect(range.ceiling - range.floor).toBeGreaterThanOrEqual(2);
  });
});

describe('chartSegments', () => {
  it('shows small changes clearly when given an adaptive range', () => {
    const history = [
      { time: 1000, interval: 1000, cpu: 0, memory: 48.9, gpu: {}, volumes: {}, networks: {}, traffic: { down: null, up: null } },
      { time: 2000, interval: 1000, cpu: 0, memory: 49.8, gpu: {}, volumes: {}, networks: {}, traffic: { down: null, up: null } },
    ] as History;
    const points = chartSegments(history, (point) => point.memory, 2000, 2000, 51, 48);
    expect(points[0]).toHaveLength(2);
    expect(points[0][0].y).not.toBe(points[0][1].y);
  });
});
