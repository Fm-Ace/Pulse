import type { ReactNode } from 'react';
import { Clock3 } from 'lucide-react';
import type { Series } from './chart';
import { period, windows, type History, type Preferences } from './metrics';

const green = '#72e6a2';

export function Panel({ title, subtitle, icon, trace, action, children, className = '' }: {
  title: string; subtitle?: string; icon?: ReactNode; trace?: boolean; action?: ReactNode; children: ReactNode; className?: string;
}) {
  return <section className={`panel ${trace ? 'trace-panel' : ''} ${className}`}>
    <div className="panel-head">
      <div className="panel-heading">
        <span className="dots" aria-hidden="true"><i /><i /><i /></span>
        {icon && <span className="panel-icon" aria-hidden="true">{icon}</span>}
        <div><h2>{title}</h2>{subtitle && <p>{subtitle}</p>}</div>
      </div>
      {action}
    </div>
    {children}
  </section>;
}

export function WindowSelect({ value, onChange }: { value: Preferences['window']; onChange: (value: Preferences['window']) => void }) {
  return <label className="window-select"><Clock3 size={13} /><select aria-label="History range" value={value}
    onChange={(event) => { const selected = windows.find((item) => item === Number(event.target.value)); if (selected) onChange(selected); }}>
    {windows.map((n) => <option key={n} value={n}>{period(n)}</option>)}
  </select></label>;
}

export function ceiling(history: History, seconds: number, series: Series[], steps: number[]) {
  const start = (history.at(-1)?.time ?? 0) - seconds * 1000;
  let peak = 0;
  for (const point of history) if (point.time >= start) {
    for (const row of series) peak = Math.max(peak, row.read(point) ?? 0);
  }
  return steps.find((n) => n >= peak) ?? Math.ceil(peak / steps[steps.length - 1]) * steps[steps.length - 1];
}
export const rateSteps = [4 * 1024, 16 * 1024, 64 * 1024, 256 * 1024, 1024 ** 2, 4 * 1024 ** 2, 16 * 1024 ** 2, 64 * 1024 ** 2];

export function Intro({ eyebrow, title, subtitle, action }: { eyebrow: string; title: string; subtitle: string; action?: ReactNode }) {
  return <div className="intro"><div><p className="eyebrow">{eyebrow}</p><h1>{title}</h1><p className="intro-sub">{subtitle}</p></div>{action}</div>;
}

export function Bar({ value, color = green }: { value: number | null; color?: string }) {
  return <div className={`bar ${value == null ? 'bar-na' : ''}`} aria-hidden="true"><span style={{ width: `${Math.min(100, Math.max(0, value ?? 0))}%`, backgroundColor: color }} /></div>;
}
