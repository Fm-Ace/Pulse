import { useEffect, useState } from 'react';
import {
  Activity,
  ChevronRight, CircleHelp, Cpu, HardDrive, LayoutGrid, ListTree,
  MemoryStick, Monitor, Network, Pause, Play, Settings2,
} from 'lucide-react';
import { version } from '../package.json';
import { Overview } from './overview';
import { type Preferences } from './metrics';
import { desktop, useMonitor } from './use-monitor';
import { Details, ProcessTable, SettingsView, SystemView } from './details';
import { Intro } from './ui';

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
    <a className="skip-link" href="#main-content">Skip to content</a>
    <aside className="sidebar">
      <button className="brand" aria-label="PULSE overview" onClick={() => setPage('overview')}>
        <img src="/pulse.svg" alt="" width="42" height="42" /><span><b>PULSE</b><small>SYSTEM MONITOR</small></span>
      </button>
      <nav aria-label="Main navigation">
        <div className="nav-group"><p>Monitoring</p>{nav(['overview', 'cpu', 'memory', 'gpu', 'disk', 'network', 'processes'])}</div>
        <div className="nav-group"><p>Workspace</p>{nav(['system', 'settings'])}</div>
      </nav>
      <div className="sidebar-bottom"><div className="device-icon"><Monitor size={16} /></div><div><b>{desktop ? 'Local machine' : 'Preview host'}</b>
        <small>{desktop ? 'Windows desktop' : 'Live host metrics'}</small></div></div>
    </aside>
    <div className="workspace">
      <header className="topbar">
        <div className="topbar-left">
          <span className="dots topbar-dots" aria-hidden="true"><i /><i /><i /></span>
          <div className="crumb"><span>PULSE</span><ChevronRight size={13} /><b>{tabs[page].label}</b></div>
        </div>
        <div className="top-actions"><span className="live-badge" data-status={status} role="status"><i />{statusLabel}</span>
          <button className="icon-button" title={paused ? 'Resume monitoring' : 'Pause monitoring'} aria-label={paused ? 'Resume monitoring' : 'Pause monitoring'}
            onClick={() => state.setPaused(!paused)}>{paused ? <Play size={15} /> : <Pause size={15} />}</button></div>
      </header>
      <main className="content" id="main-content" tabIndex={-1} key={page}>
        {status === 'lost' && <div className="notice" role="status">{sample ? 'Collector offline. Showing the last available reading.' : 'Collector offline. Start PULSE on Windows or run the development preview with npm run dev:preview.'}</div>}
        {page === 'overview' ? <Overview state={state} change={setPage} setWindow={setWindow} /> :
          page === 'processes' ? <><Intro eyebrow="SYSTEM ACTIVITY" title="Processes" subtitle="Filter and sort the programs running on this machine." />
            <ProcessTable items={sample?.processes} /></> :
          page === 'system' ? <SystemView sample={sample} /> :
          page === 'settings' ? <SettingsView value={preferences} change={setPreferences} /> :
          <Details metric={page} sample={sample} history={state.history} preferences={preferences} setWindow={setWindow} />}
        <footer className="footer"><span><Activity size={13} /> PULSE <span>·</span> v{version}</span>
          <span>{sample && <>Last sample {new Date(sample.timestamp).toLocaleTimeString([], { hour12: false })}</>}</span></footer>
      </main>
    </div>
  </div>;
}
