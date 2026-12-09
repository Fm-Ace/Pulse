import {
  ArrowDown,
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  AudioLines,
  Clock3,
  ListTree,
  MemoryStick,
} from 'lucide-react';
import { Chart, type Series } from './chart';
import {
  bytes,
  number,
  percent,
  rate,
  share,
  uptime,
  usage,
  type Preferences,
  type Snapshot,
} from './metrics';
import type { useMonitor } from './use-monitor';
import type { Page } from './app';
import { Intro, Panel, WindowSelect, ceiling, rateSteps } from './ui';
type MonitorState = ReturnType<typeof useMonitor>;
const purple = 'var(--accent)';
const aqua = 'var(--secondary)';

export function Overview({
  state,
  change,
  setWindow,
}: {
  state: MonitorState;
  change: (tab: Page) => void;
  setWindow: (window: Preferences['window']) => void;
}) {
  const { sample, history, preferences } = state;
  const { window: seconds } = preferences;
  const point = history.at(-1);
  const memory = sample?.memory;
  const usedMemory = memory ? usage(memory.available, memory.total) : null;
  const memPercent = point?.memory ?? null;
  const gpu = sample?.gpus.reduce<Snapshot['gpus'][number] | undefined>(
    (best, adapter) =>
      !best || (adapter.percent ?? -1) > (best.percent ?? -1) ? adapter : best,
    undefined,
  );
  const disk =
    sample?.volumes.find(
      ({ mount }) => mount === '/' || /^c:\\?$/i.test(mount),
    ) ?? sample?.volumes[0];
  const diskUsage = disk
    ? share(usage(disk.available, disk.total), disk.total)
    : null;
  const cards = [
    {
      id: 'cpu',
      title: 'CPU',
      value: sample?.cpu.percent ?? null,
      line: sample?.system.logicalCores
        ? `${sample.system.logicalCores} logical processors`
        : 'Processor utilization',
    },
    {
      id: 'memory',
      title: 'Memory',
      value: memPercent,
      line: memory
        ? `${bytes(usedMemory)} / ${bytes(memory.total)}`
        : 'Physical memory',
    },
    {
      id: 'gpu',
      title: 'GPU',
      value: gpu?.percent ?? null,
      line:
        gpu?.name ??
        (sample ? 'Adapter data unavailable' : 'Graphics utilization'),
    },
    {
      id: 'disk',
      title: 'Storage',
      value: diskUsage,
      line: disk
        ? `${disk.mount}  ·  ${bytes(disk.available)} available`
        : 'Mounted capacity',
    },
  ] as const;
  const cpu: Series[] = [
    { label: 'Utilization', color: purple, read: (p) => p.cpu },
  ];
  const traffic: Series[] = [
    { label: 'Download', color: aqua, read: (p) => p.traffic.down },
    { label: 'Upload', color: purple, read: (p) => p.traffic.up },
  ];
  const top = sample?.processes
    .slice()
    .sort((a, b) => (b.cpu ?? -1) - (a.cpu ?? -1) || b.memory - a.memory)
    .slice(0, 4);

  return (
    <>
      <Intro
        eyebrow="LOCAL SYSTEM"
        title="System overview"
        subtitle="Resource utilization and activity on this machine."
        action={
          <div className="uptime">
            <Clock3 size={15} />
            <div>
              <small>SYSTEM UPTIME</small>
              <b>{sample ? uptime(sample.system.uptime) || '<1m' : '—'}</b>
            </div>
          </div>
        }
      />
        <section className="index-panel" aria-labelledby="resources-title">
          <h2 className="section-id" id="resources-title">Resources</h2>
          <div className="resource-strip">{cards.map(({ id, title, value, line }) => (
            <button key={id} onClick={() => change(id)} className="index-row">
              <span>
                <b>{title}</b>
                <em title={line}>{line}</em>
              </span>
              <strong>{percent(value)}</strong>
              <ArrowUpRight size={14} />
            </button>
          ))}</div>
        </section>
      <div className="instrument-grid">
        <Panel
          className="cpu-panel"
          title="Processor activity"
          subtitle={sample?.system.cpuName ?? 'Total processor utilization'}
          trace
          action={<WindowSelect value={seconds} onChange={setWindow} />}
        >
          <div className="reading">
            <strong>{percent(sample?.cpu.percent)}</strong>
            <span>
              <i /> Utilization
            </span>
          </div>
          <Chart
            history={history}
            series={cpu}
            seconds={seconds}
            ceiling={ceiling(history, seconds, cpu, [10, 20, 40, 60, 80, 100])}
            format={(n) => `${Number(n.toFixed(1))}%`}
          />
        </Panel>

        <Panel
          className="memory-panel"
          title="Memory allocation"
          subtitle="Physical RAM"
          icon={<MemoryStick size={17} />}
        >
          <div className="donut">
            <svg viewBox="0 0 132 132" aria-hidden="true">
              <circle cx="66" cy="66" r="57" className="donut-track" />
              {memPercent != null && (
                <circle
                  cx="66"
                  cy="66"
                  r="57"
                  pathLength="100"
                  strokeDasharray={`${memPercent} 100`}
                  className="donut-value"
                />
              )}
            </svg>
            <div>
              <strong>{percent(memPercent, 0)}</strong>
              <span>IN USE</span>
            </div>
          </div>
          <div className="memory-legend">
            <div>
              <span>
                <i /> In use
              </span>
              <b>{bytes(usedMemory)}</b>
            </div>
            <div>
              <span>
                <i /> Available
              </span>
              <b>{bytes(memory?.available)}</b>
            </div>
            <div className="memory-total">
              <span>Total memory</span>
              <b>{bytes(memory?.total)}</b>
            </div>
          </div>
        </Panel>
      </div>
      <div className="lower-grid">
        <Panel
          title="Network activity"
          subtitle="Throughput across interfaces"
          trace
          action={
            <button className="text-button" onClick={() => change('network')}>
              Details <ArrowRight size={13} />
            </button>
          }
        >
          <div className="traffic-readings">
            <span>
              <ArrowDownLeft size={15} />
              {rate(point?.traffic.down)} <small>Download</small>
            </span>
            <span>
              <ArrowUpRight size={15} />
              {rate(point?.traffic.up)} <small>Upload</small>
            </span>
          </div>
          <Chart
            history={history}
            series={traffic}
            seconds={seconds}
            ceiling={ceiling(history, seconds, traffic, rateSteps)}
            format={rate}
          />
        </Panel>
        <Panel
          title="Top processes"
          subtitle={
            sample
              ? `${number.format(sample.processes.length)} running`
              : 'Running processes'
          }
          icon={<ListTree size={17} />}
          action={
            <button className="text-button" onClick={() => change('processes')}>
              View all <ArrowRight size={13} />
            </button>
          }
        >
          <div className="top-processes">
            <div className="top-column-label">
              <span>PROCESS</span>
              <span>
                CPU <ArrowDown size={10} />
              </span>
            </div>
            {top?.map((item) => (
              <div
                className="top-process"
                key={`${item.pid}:${item.startedAt}`}
              >
                <span>
                  <span className="process-icon">
                    <AudioLines size={13} />
                  </span>
                  <b title={item.name}>{item.name || `PID ${item.pid}`}</b>
                </span>
                <span>{percent(item.cpu)}</span>
              </div>
            ))}
            {!top?.length && (
              <p className="muted">No process readings available.</p>
            )}
          </div>
        </Panel>
      </div>
    </>
  );
}
