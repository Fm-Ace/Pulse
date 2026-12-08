import { describe, expect, it } from 'vitest';
import { chartSegments } from './chart';
import { pushHistory, type Snapshot } from './metrics';

function sample(timestamp: number, cpu: number | null): Snapshot {
  return {
    timestamp,
    system: { os: null, arch: '', uptime: 0, physicalCores: null, logicalCores: 1, cpuName: null },
    cpu: { percent: cpu, cores: [] },
    memory: { total: 100, available: 25, swapTotal: 0, swapUsed: 0 },
    gpus: [], volumes: [], processes: [],
    networks: [
      { name: 'A', received: 0, transmitted: 0, receiveRate: 80, transmitRate: 0 },
      { name: 'B', received: 0, transmitted: 0, receiveRate: null, transmitRate: 10 },
    ],
  };
}

describe('monitor history', () => {
  it('keeps unavailable values distinct from measured zero and never adds a partial traffic total', () => {
    const [point] = pushHistory([], sample(1_000, 0));
    expect(point.cpu).toBe(0);
    expect(point.memory).toBe(75);
    expect(point.traffic).toEqual({ down: null, up: 10 });
  });

  it('ignores duplicate snapshots, expires old history and resets after a clock rollback', () => {
    const history = pushHistory([], sample(1_000, 42));
    expect(pushHistory(history, sample(1_000, 12))).toBe(history);
    const later = pushHistory(history, sample(303_000, 0));
    expect(later.map(({ time }) => time)).toEqual([303_000]);
    expect(pushHistory(later, sample(302_000, 1)).map(({ time }) => time)).toEqual([302_000]);
  });

  it('shows gaps after a missing reading or a pause', () => {
    const history = [
      sample(1_000, 0), sample(2_000, 15), sample(3_000, null), sample(4_000, 20), sample(9_000, 5),
    ].reduce((points, next) => pushHistory(points, next), [] as ReturnType<typeof pushHistory>);
    const groups = chartSegments(history, (point) => point.cpu, 9_000, 10_000, 100);
    expect(groups.map((group) => group.map(({ value }) => value))).toEqual([[0, 15], [20], [5]]);
  });
});
