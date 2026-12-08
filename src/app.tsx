import { useEffect, useState, type CSSProperties } from 'react';
import {
  Activity, ArrowDown, ArrowDownLeft, ArrowLeftRight, ArrowRight, ArrowUpRight, AudioLines,
  ChevronRight, CircleHelp, Clock3, Cpu, HardDrive, LayoutGrid, ListTree,
  MemoryStick, Monitor, Network, Pause, Play, Settings2,
} from 'lucide-react';
import { Chart, type Series } from './chart';
import { bytes, number, percent, rate, share, uptime, usage, type Preferences, type Snapshot } from './metrics';
import { desktop, useMonitor } from './use-monitor';
import { Details, ProcessTable, SettingsView, SystemView } from './details';
import { Bar, Intro, Panel, WindowSelect, ceiling, rateSteps } from './ui';

export const tabs = {
  overview: { label: 'Overview', icon: LayoutGrid },
  cpu: { label: 'Processor', icon: Cpu },
  memory: { label: 'Memory', icon: MemoryStick },
  gpu: { label: 'Graphics', icon: Monitor },
  disk: { label: 'Storage', icon: HardDrive },
  network: { label: 'Network', icon: Network },
  processes: { label: 'Processes', icon: ListTree },
  system: { label: 'System info', icon: CircleHelp },
  settings: { label: 'Settings', icon: Settings2 },
};
export type Page = keyof typeof tabs;
type MonitorState = ReturnType<typeof useMonitor>;

const purple = '#bc9afa';
const aqua = '#79cdc8';

export function App() {
  const state = useMonitor();
  const [page, setPage] = useState<Page>('overview');
  useEffect(() => { window.scrollTo(0, 0); }, [page]);
  const { sample, status, paused, preferences, setPreferences } = state;
  const setWindow = (window: Preferences['window']) => setPreferences((old) => ({ ...old, window }));
  const nav = (pages: Page[]) => pages.map((id) => {
    const { icon: Icon, label } = tabs[id];
    return <button className={`nav-button ${page === id ? 'selected' : ''}`} key={id} title={label}
      aria-current={page === id ? 'page' : undefined} onClick={() => setPage(id)}><Icon size={17} /><span>{label}</span></button>;
  });
  const statusLabel = { live: 'Live monitoring', paused: 'Monitoring paused', lost: 'Collector offline', connecting: 'Connecting' }[status];

  return <div className="shell" data-motion={preferences.motion}>
    <aside className="sidebar">
      <button className="brand" aria-label="PULSE overview" onClick={() => setPage('overview')}>
        <img src="/pulse.svg" alt="" width="42" height="42" /><span><b>PULSE</b><small>SYSTEM MONITOR</small></span>
      </button>
      <nav aria-label="Main navigation">
        <div className="nav-group"><p>WORKSPACE</p>{nav(['overview', 'cpu', 'memory', 'gpu', 'disk', 'network', 'processes'])}</div>
        <div className="nav-group"><p>PREFERENCES</p>{nav(['system', 'settings'])}</div>
      </nav>
      <div className="sidebar-bottom"><div className="device-icon"><Monitor size={16} /></div><div><b>{desktop ? 'Local machine' : 'Preview host'}</b>
        <small>{desktop ? 'Windows desktop' : 'Live host metrics'}</small></div></div>
    </aside>
    <div className="workspace">
      <header className="topbar">
        <div className="crumb"><span>Workspace</span><ChevronRight size={13} /><b>{tabs[page].label}</b></div>
        <div className="top-actions"><span className="live-badge" data-status={status}><i />{statusLabel}</span>
          <button className="icon-button" title={paused ? 'Resume monitoring' : 'Pause monitoring'} aria-label={paused ? 'Resume monitoring' : 'Pause monitoring'}
            onClick={() => state.setPaused(!paused)}>{paused ? <Play size={15} /> : <Pause size={15} />}</button></div>
      </header>
      <main className="content" key={page}>
        {status === 'lost' && <div className="notice" role="status">{sample ? 'Collector offline. Showing the last available reading.' : 'Collector offline. Start PULSE on Windows or run the development preview with npm run dev:preview.'}</div>}
        {page === 'overview' ? <Overview state={state} change={setPage} setWindow={setWindow} /> :
          page === 'processes' ? <><Intro eyebrow="SYSTEM ACTIVITY" title="Processes" subtitle="Filter and sort the programs running on this machine." />
            <ProcessTable items={sample?.processes} /></> :
          page === 'system' ? <SystemView sample={sample} /> :
          page === 'settings' ? <SettingsView value={preferences} change={setPreferences} /> :
          <Details metric={page} sample={sample} history={state.history} preferences={preferences} setWindow={setWindow} />}
        <footer className="footer"><span><Activity size={13} /> PULSE <span>·</span> v0.1.0</span>
          <span>{sample && <>Last sample {new Date(sample.timestamp).toLocaleTimeString([], { hour12: false })}</>}</span></footer>
      </main>
    </div>
  </div>;
}

function Overview({ state, change, setWindow }: { state: MonitorState; change: (tab: Page) => void; setWindow: (window: Preferences['window']) => void }) {
  const { sample, history, preferences } = state;
  const { window: seconds } = preferences;
  const point = history.at(-1);
  const memory = sample?.memory;
  const usedMemory = memory ? usage(memory.available, memory.total) : null;
  const memPercent = point?.memory ?? null;
  const gpu = sample?.gpus.reduce<Snapshot['gpus'][number] | undefined>((best, adapter) =>
    !best || (adapter.percent ?? -1) > (best.percent ?? -1) ? adapter : best, undefined);
  const disk = sample?.volumes.find(({ mount }) => mount === '/' || /^c:\\?$/i.test(mount)) ?? sample?.volumes[0];
  const diskUsage = disk ? share(usage(disk.available, disk.total), disk.total) : null;
  const cards = [
    { id: 'cpu', title: 'CPU', value: sample?.cpu.percent ?? null, line: sample?.system.logicalCores ? `${sample.system.logicalCores} logical processors` : 'Processor utilization', color: purple, icon: Cpu },
    { id: 'memory', title: 'Memory', value: memPercent, line: memory ? `${bytes(usedMemory)} / ${bytes(memory.total)}` : 'Physical memory', color: '#a9a6f5', icon: MemoryStick },
    { id: 'gpu', title: 'GPU', value: gpu?.percent ?? null, line: gpu?.name ?? (sample ? 'Adapter data unavailable' : 'Graphics utilization'), color: aqua, icon: Monitor },
    { id: 'disk', title: 'Storage', value: diskUsage, line: disk ? `${disk.mount}  ·  ${bytes(disk.available)} available` : 'Mounted capacity', color: '#e3b77d', icon: HardDrive },
  ] as const;
  const cpu: Series[] = [{ label: 'Utilization', color: purple, read: (p) => p.cpu }];
  const traffic: Series[] = [
    { label: 'Download', color: aqua, read: (p) => p.traffic.down },
    { label: 'Upload', color: purple, read: (p) => p.traffic.up },
  ];
  const top = sample?.processes.slice().sort((a, b) => (b.cpu ?? -1) - (a.cpu ?? -1) || b.memory - a.memory).slice(0, 4);

  return <>
    <Intro eyebrow="PERFORMANCE" title="System overview" subtitle="A live view of how your machine is running."
      action={<div className="uptime"><Clock3 size={15} /><div><small>SYSTEM UPTIME</small><b>{sample ? uptime(sample.system.uptime) : '—'}</b></div></div>} />
    <div className="metrics-grid">
      {cards.map(({ id, icon: Icon, title, value, line, color }) => <button className="metric-card" key={id} onClick={() => change(id)} style={{ '--metric': color } as CSSProperties}>
        <span className="metric-head"><span className="metric-icon"><Icon size={17} /></span><span>{title}</span><ArrowUpRight className="metric-link" size={16} /></span>
        <strong>{percent(value)}</strong><span className="metric-description" title={line}>{line}</span>
        <Bar value={value} color={color} />
      </button>)}
    </div>
    <div className="dashboard-grid">
      <Panel className="cpu-panel" title="CPU activity" subtitle={sample?.system.cpuName ?? 'Total processor utilization'} icon={<Activity size={17} />}
        action={<WindowSelect value={seconds} onChange={setWindow} />}>
        <div className="reading"><strong>{percent(sample?.cpu.percent)}</strong><span><i /> Utilization</span></div>
        <Chart history={history} series={cpu} seconds={seconds} ceiling={ceiling(history, seconds, cpu, [10, 20, 40, 60, 80, 100])}
          format={(n) => `${Number(n.toFixed(1))}%`} />
      </Panel>
      <Panel className="memory-panel" title="Memory allocation" subtitle="Physical RAM" icon={<MemoryStick size={17} />}>
        <div className="donut">
          <svg viewBox="0 0 132 132" aria-hidden="true"><circle cx="66" cy="66" r="57" className="donut-track" />
            {memPercent != null && <circle cx="66" cy="66" r="57" pathLength="100" strokeDasharray={`${memPercent} 100`} className="donut-value" />}</svg>
          <div><strong>{percent(memPercent, 0)}</strong><span>IN USE</span></div>
        </div>
        <div className="memory-legend">
          <div><span><i /> In use</span><b>{bytes(usedMemory)}</b></div>
          <div><span><i /> Available</span><b>{bytes(memory?.available)}</b></div>
          <div className="memory-total"><span>Total memory</span><b>{bytes(memory?.total)}</b></div>
        </div>
      </Panel>
      <Panel title="Network activity" subtitle="Throughput across interfaces" icon={<ArrowLeftRight size={17} />}
        action={<button className="text-button" onClick={() => change('network')}>Details <ArrowRight size={13} /></button>}>
        <div className="traffic-readings"><span><ArrowDownLeft size={15} />{rate(point?.traffic.down)} <small>Download</small></span>
          <span><ArrowUpRight size={15} />{rate(point?.traffic.up)} <small>Upload</small></span></div>
        <Chart history={history} series={traffic} seconds={seconds} ceiling={ceiling(history, seconds, traffic, rateSteps)} format={rate} />
      </Panel>
      <Panel title="Top processes" subtitle={sample ? `${number.format(sample.processes.length)} running` : 'Running processes'} icon={<ListTree size={17} />}
        action={<button className="text-button" onClick={() => change('processes')}>View all <ArrowRight size={13} /></button>}>
        <div className="top-processes"><div className="top-column-label"><span>PROCESS</span><span>CPU <ArrowDown size={10} /></span></div>
          {top?.map((item) => <div className="top-process" key={`${item.pid}:${item.startedAt}`}>
            <span><span className="process-icon"><AudioLines size={13} /></span><b title={item.name}>{item.name || `PID ${item.pid}`}</b></span>
            <span>{percent(item.cpu)}</span></div>)}
          {!top?.length && <p className="muted">No process readings available.</p>}
        </div>
      </Panel>
    </div>
  </>;
}
