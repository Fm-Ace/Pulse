import { useState, type PointerEvent } from 'react';
import { Activity } from 'lucide-react';
import { period, type History, type HistoryPoint } from './metrics';

type Point = { x: number; y: number; value: number; time: number };
export type Series = { label: string; color: string; read: (point: HistoryPoint) => number | null | undefined };
const WIDTH = 640;
const HEIGHT = 164;

export function chartSegments(history: History, read: Series['read'], end: number, span: number, ceiling: number, floor = 0): Point[][] {
  const groups: Point[][] = [];
  let group: Point[] = [];
  let previousInterval = 0;
  const flush = () => { if (group.length) groups.push(group); group = []; };
  const start = end - span;
  for (const point of history) {
    if (point.time < start) continue;
    const value = read(point);
    if (value == null || !Number.isFinite(value)) { flush(); continue; }
    if (group.length && point.time - group[group.length - 1].time > Math.max(previousInterval, point.interval) * 1.8) flush();
    previousInterval = point.interval;
    const normalized = Math.min(1, Math.max(0, (value - floor) / Math.max(0.001, ceiling - floor)));
    group.push({ time: point.time, value, x: ((point.time - start) / span) * (WIDTH - 3), y: HEIGHT - 2 - normalized * (HEIGHT - 6) });
  }
  flush();
  return groups;
}

export function chartRange(values: number[], autoScale: boolean, fixedCeiling = 100): { floor: number; ceiling: number } {
  if (!autoScale || values.length < 2) return { floor: 0, ceiling: fixedCeiling };
  const low = Math.min(...values);
  const high = Math.max(...values);
  const padding = Math.max((high - low) * 0.22, 0.75);
  let floor = Math.max(0, low - padding);
  let ceiling = Math.min(100, high + padding);
  if (ceiling - floor < 2) {
    const middle = (floor + ceiling) / 2;
    floor = Math.max(0, middle - 1);
    ceiling = Math.min(100, floor + 2);
    if (ceiling - floor < 2) floor = Math.max(0, ceiling - 2);
  }
  return { floor, ceiling };
}

export function Chart({ history, series, seconds, ceiling = 100, format, empty, autoScale = false }: {
  history: History; series: Series[]; seconds: number; ceiling?: number;
  format: (value: number) => string; empty?: string; autoScale?: boolean;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const end = history.at(-1)?.time ?? 0;
  const span = seconds * 1000;
  const visible = history.filter((point) => point.time >= end - span);
  const values = visible.flatMap((point) => series.map((item) => item.read(point)))
    .filter((value): value is number => value != null && Number.isFinite(value));
  const { floor, ceiling: top } = chartRange(values, autoScale, ceiling);
  const groups = series.map((s) => chartSegments(history, s.read, end, span, top, floor));
  const present = groups.some((set) => set.length);
  const nearest = hover == null ? undefined : history.filter((p) => p.time >= end - span)
    .reduce<HistoryPoint | undefined>((best, point) => !best || Math.abs(point.time - hover) < Math.abs(best.time - hover) ? point : best, undefined);
  const hovered = nearest && hover != null && Math.abs(nearest.time - hover) <= nearest.interval * 0.85 ? nearest : undefined;
  const hoverX = hovered ? ((hovered.time - (end - span)) / span) * (WIDTH - 3) : null;

  function onMove(event: PointerEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    setHover(end - span * (1 - (event.clientX - rect.left) / rect.width));
  }

  return <div className="chart">
    <div className="axis-y">{[1, .75, .5, .25, 0].map((level) => <span key={level}>{format(floor + (top - floor) * level)}</span>)}</div>
    <div className="plot" onPointerMove={onMove} onPointerLeave={() => setHover(null)}>
      <div className="plot-lines" aria-hidden="true">{[0, 1, 2, 3, 4].map((i) => <i key={i} />)}</div>
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none" role="img" aria-label={`${series.map((s) => s.label).join(' and ')} history over ${period(seconds)}`}>
        {groups.map((set, i) => set.map((group) => {
          const first = group[0], last = group[group.length - 1];
          const path = group.map(({ x, y }, index) => `${index === 0 ? 'M' : 'L'}${x.toFixed(2)},${y.toFixed(2)}`).join(' ');
          return <g key={`${i}-${first.time}`}>
            <path d={path} fill="none" stroke={series[i].color} strokeWidth="1.6" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
            {(group.length === 1 || last.time === end) && <circle cx={last.x} cy={last.y} r="2.7" fill={series[i].color} />}
          </g>;
        }))}
        {hoverX != null && present && <line x1={hoverX} x2={hoverX} y1="0" y2={HEIGHT} stroke="currentColor" strokeOpacity=".4" strokeDasharray="4 4" />}
      </svg>
      {!present && <div className="chart-empty"><Activity size={17} />{empty ?? 'Waiting for the first readings'}</div>}
      {hovered && present && <div className="chart-tip">
        {series.map((s) => { const value = s.read(hovered); return <span key={s.label}>{s.label}<b>{value == null ? '—' : format(value)}</b></span>; })}
      </div>}
    </div>
    <div className="axis-x">{[seconds, seconds * .75, seconds * .5, seconds * .25, 0].map((n) => <span key={n}>{n === 0 ? 'Now' : `−${n}s`}</span>)}</div>
  </div>;
}
