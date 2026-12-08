export interface Snapshot {
  timestamp: number;
  system: { os: string | null; arch: string; uptime: number; physicalCores: number | null; logicalCores: number; cpuName: string | null };
  cpu: { percent: number | null; cores: number[] };
  memory: { total: number; available: number; swapTotal: number; swapUsed: number };
  gpus: { id: string; name: string; percent: number | null; dedicatedUsed: number | null; dedicatedTotal: number; sharedUsed: number | null }[];
  volumes: { mount: string; name: string; filesystem: string; total: number; available: number; readRate: number | null; writeRate: number | null }[];
  networks: { name: string; received: number; transmitted: number; receiveRate: number | null; transmitRate: number | null }[];
  processes: { pid: number; startedAt: number; name: string; cpu: number | null; memory: number }[];
}

export const intervals = [1000, 2000, 5000] as const;
export const windows = [60, 120, 300] as const;
export type Preferences = { interval: typeof intervals[number]; window: typeof windows[number]; motion: boolean };
export const defaults: Preferences = { interval: 1000, window: 60, motion: true };

export function readPreferences(): Preferences {
  try {
    const saved = JSON.parse(localStorage.getItem('pulse.preferences.v1') ?? '{}');
    return {
      interval: intervals.find((n) => n === saved?.interval) ?? defaults.interval,
      window: windows.find((n) => n === saved?.window) ?? defaults.window,
      motion: typeof saved?.motion === 'boolean' ? saved.motion : defaults.motion,
    };
  } catch {
    return defaults;
  }
}

export type Traffic = { down: number | null; up: number | null };
export type HistoryPoint = {
  time: number; interval: number; cpu: number | null; memory: number | null;
  gpu: Record<string, number | null>; volumes: Record<string, Traffic>;
  networks: Record<string, Traffic>; traffic: Traffic;
};
export type History = HistoryPoint[];

export function usage(available: number, total: number): number {
  return Math.max(0, total - available);
}

export function share(used: number, total: number): number | null {
  return total > 0 ? (100 * used) / total : null;
}

export function aggregate(values: (number | null)[]): number | null {
  // A partial total would underreport system traffic.
  return values.length && values.every((n) => n !== null) ? values.reduce<number>((sum, n) => sum + (n ?? 0), 0) : null;
}

export function pushHistory(history: History, sample: Snapshot, interval = defaults.interval): History {
  const time = sample.timestamp;
  const last = history.at(-1)?.time;
  if (last === time) return history;
  const recent = last != null && time < last ? [] : history.filter((point) => point.time >= time - 300_000);
  return [...recent.slice(-300), {
    time, interval,
    cpu: sample.cpu.percent,
    memory: share(usage(sample.memory.available, sample.memory.total), sample.memory.total),
    gpu: Object.fromEntries(sample.gpus.map(({ id, percent }) => [id, percent])),
    volumes: Object.fromEntries(sample.volumes.map(({ mount, readRate, writeRate }) => [mount, { down: readRate, up: writeRate }])),
    networks: Object.fromEntries(sample.networks.map(({ name, receiveRate, transmitRate }) => [name, { down: receiveRate, up: transmitRate }])),
    traffic: {
      down: aggregate(sample.networks.map((nic) => nic.receiveRate)),
      up: aggregate(sample.networks.map((nic) => nic.transmitRate)),
    },
  }];
}

export const number = new Intl.NumberFormat('en-US');
export function bytes(value: number | null | undefined, precision = 1): string {
  if (value == null) return '—';
  const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB', 'PiB'];
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) { value /= 1024; unit++; }
  return `${value.toFixed(unit === 0 ? 0 : precision)} ${units[unit]}`;
}

export const rate = (value: number | null | undefined) => value == null ? '—' : `${bytes(value)}/s`;
export const percent = (value: number | null | undefined, precision = 1) => value == null ? '—' : `${value.toFixed(precision)}%`;
export const period = (seconds: number) => seconds < 60 ? `${seconds}s` : `${seconds / 60} min`;

export function uptime(seconds: number): string {
  const days = Math.floor(seconds / 86_400);
  const hours = Math.floor(seconds / 3600) % 24;
  const minutes = Math.floor(seconds / 60) % 60;
  return [days && `${days}d`, (hours || days) && `${hours}h`, `${minutes}m`].filter(Boolean).join(' ');
}
