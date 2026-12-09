import { useMemo, useState, type Dispatch, type SetStateAction } from 'react';
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, CircuitBoard, Clock3, Cpu, Gauge, HardDrive, ListTree, MemoryStick,
  Monitor, Network, Search, Settings2, SlidersHorizontal } from 'lucide-react';
import { Bar, Intro, Panel, WindowSelect, ceiling, rateSteps } from './ui';
import { Chart, type Series } from './chart';
import { bytes, defaults, intervals, number, percent, period, rate, share, uptime, usage, windows,
  type History, type Preferences, type Snapshot } from './metrics';

type Sample = Snapshot | null;
type Props = { metric: Metric; sample: Sample; history: History; preferences: Preferences; setWindow: (window: Preferences['window']) => void };

const percentAxis = (n: number) => `${Number(n.toFixed(1))}%`;
const lavender = 'var(--accent)';
const teal = 'var(--secondary)';

function Facts({ items }: { items: [string, string][] }) {
  return <dl className="facts">{items.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>;
}

type Option = { value: string; label: string };
function Select({ label, options, value, onChange }: { label: string; options: Option[]; value: string; onChange: (value: string) => void }) {
  return <select className="field-select" aria-label={label} value={value} onChange={(event) => onChange(event.target.value)}>
    {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
  </select>;
}

export function Details({ metric, sample, history, preferences, setWindow }: Props) {
  const [selection, setSelection] = useState('');
  const { title, subtitle, icon: Icon } = metricInfo[metric];
  const options: Option[] = metric === 'gpu' ? sample?.gpus.map((g) => ({ value: g.id, label: g.name })) ?? [] :
    metric === 'disk' ? sample?.volumes.map((d) => ({ value: d.mount, label: d.name ? `${d.mount} · ${d.name}` : d.mount })) ?? [] :
    metric === 'network' ? sample?.networks.map((n) => ({ value: n.name, label: n.name })) ?? [] : [];
  const selected = options.find(({ value }) => value === selection)?.value ?? options[0]?.value ?? '';
  const { window: seconds } = preferences;
  let graphTitle = 'Utilization history';
  let graphSub = '';
  let chartEmpty: string | undefined;
  let facts: [string, string][] = [];
  let summary: number | null = null;
  let series: Series[];
  let isRate = false;

  if (metric === 'cpu') {
    summary = sample?.cpu.percent ?? null;
    graphSub = sample?.system.cpuName ?? 'Whole system';
    series = [{ label: 'Processor', color: lavender, read: (p) => p.cpu }];
    facts = [
      ['Processor', sample?.system.cpuName ?? '—'], ['Physical cores', sample?.system.physicalCores?.toString() ?? '—'],
      ['Logical processors', sample?.system.logicalCores.toString() ?? '—'],
    ];
  } else if (metric === 'memory') {
    const mem = sample?.memory;
    summary = mem ? share(usage(mem.available, mem.total), mem.total) : null;
    graphTitle = 'Memory usage';
    graphSub = 'Physical RAM in use';
    series = [{ label: 'Memory in use', color: lavender, read: (p) => p.memory }];
    facts = [['Installed capacity', bytes(mem?.total)], ['In use', bytes(mem ? usage(mem.available, mem.total) : null)],
      ['Available', bytes(mem?.available)], ['Swap used', bytes(mem?.swapUsed)], ['Swap capacity', bytes(mem?.swapTotal)]];
  } else if (metric === 'gpu') {
    const adapter = sample?.gpus.find((g) => g.id === selected);
    summary = adapter?.percent ?? null;
    graphTitle = 'Graphics activity';
    graphSub = adapter?.name ?? 'No graphics adapter readings';
    chartEmpty = sample ? 'GPU utilization is unavailable on this machine' : undefined;
    series = [{ label: 'Busiest GPU engine', color: lavender, read: (p) => p.gpu[selected] }];
    facts = [['Adapter', adapter?.name ?? '—'], ['Dedicated memory in use', bytes(adapter?.dedicatedUsed)],
      ['Dedicated memory capacity', bytes(adapter?.dedicatedTotal)], ['Shared memory in use', bytes(adapter?.sharedUsed)]];
  } else if (metric === 'disk') {
    const disk = sample?.volumes.find((d) => d.mount === selected);
    graphTitle = 'Disk throughput';
    graphSub = disk ? `Volume ${disk.mount}` : 'No mounted volume';
    chartEmpty = sample ? 'Waiting for supported disk throughput readings' : undefined;
    isRate = true;
    series = [{ label: 'Read', color: teal, read: (p) => p.volumes[selected]?.down }, { label: 'Write', color: lavender, read: (p) => p.volumes[selected]?.up }];
    summary = disk ? share(usage(disk.available, disk.total), disk.total) : null;
    facts = [['Volume', disk?.mount ?? '—'], ['File system', disk?.filesystem || '—'], ['Capacity', bytes(disk?.total)],
      ['Available', bytes(disk?.available)], ['In use', percent(summary)], ['Read rate', rate(disk?.readRate)], ['Write rate', rate(disk?.writeRate)]];
  } else {
    const nic = sample?.networks.find((n) => n.name === selected);
    graphTitle = 'Network throughput';
    graphSub = nic?.name ?? 'No network interface readings';
    isRate = true;
    series = [{ label: 'Receive', color: teal, read: (p) => p.networks[selected]?.down }, { label: 'Send', color: lavender, read: (p) => p.networks[selected]?.up }];
    facts = [['Interface', nic?.name ?? '—'], ['Receive rate', rate(nic?.receiveRate)], ['Send rate', rate(nic?.transmitRate)],
      ['Bytes received', bytes(nic?.received)], ['Bytes sent', bytes(nic?.transmitted)]];
  }

  return <>
    <Intro eyebrow="PERFORMANCE" title={title} subtitle={subtitle}
      action={options.length > 0 && <Select label={`Select ${title.toLowerCase()} device`} options={options} value={selected} onChange={setSelection} />} />
    <div className="detail-grid">
      <Panel className="detail-chart" title={graphTitle} subtitle={graphSub} trace
        action={<WindowSelect value={seconds} onChange={setWindow} />}>
        <div className="reading">
          {!isRate && <strong>{percent(summary)}</strong>}
          {series.map((s) => <span key={s.label}><i style={{ backgroundColor: s.color }} />{s.label}
            {isRate && <b>{rate(history.length ? s.read(history[history.length - 1]) : null)}</b>}</span>)}
        </div>
        <Chart history={history} seconds={seconds} series={series}
          ceiling={isRate ? ceiling(history, seconds, series, rateSteps) : 100}
          format={isRate ? rate : percentAxis} empty={chartEmpty} />
      </Panel>
      <Panel title={metric === 'disk' ? 'Volume details' : 'At a glance'} icon={<Icon size={17} />}>
        <Facts items={facts} />
        {metric === 'disk' && <Bar value={summary} color="var(--accent)" />}
        {metric === 'gpu' && <p className="hint">Utilization shows the busiest reported GPU engine. It depends on driver and Windows counter support.</p>}
      </Panel>
    </div>
    {metric === 'cpu' && <Panel className="below" title="Logical processors" subtitle="Utilization by processor" icon={<CircuitBoard size={17} />}>
      <div className="core-grid">{sample?.cpu.cores.map((core, index) => <div className="core-card" key={index}>
        <div><span>CPU {index}</span><b>{percent(core)}</b></div><Bar value={core} />
      </div>)}</div>
      {!sample?.cpu.cores.length && <p className="hint">Waiting for processor readings.</p>}
    </Panel>}
  </>;
}

type Process = Snapshot['processes'][number];
const sortColumns = [{ field: 'name', label: 'Process' }, { field: 'pid', label: 'PID' },
  { field: 'cpu', label: 'CPU' }, { field: 'memory', label: 'Memory' }] as const;
type SortField = typeof sortColumns[number]['field'];
const PAGE_SIZE = 18;

export function ProcessTable({ items }: { items: Process[] | undefined }) {
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<{ field: SortField; asc: boolean }>({ field: 'cpu', asc: false });
  const [index, setIndex] = useState(0);
  const rows = useMemo(() => {
    const term = search.trim().toLowerCase();
    return (items ?? []).filter((row) => !term || row.name.toLowerCase().includes(term) || String(row.pid).includes(term))
      .sort((a, b) => {
        const x = a[sort.field], y = b[sort.field];
        if (x == null || y == null) return x == y ? a.pid - b.pid : x == null ? 1 : -1;
        const diff = typeof x === 'string' ? x.localeCompare(String(y)) : x - Number(y);
        return (sort.asc ? diff : -diff) || a.pid - b.pid;
      });
  }, [items, search, sort]);
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const current = Math.min(index, pages - 1);

  return <Panel className="process-panel" title="Running processes" subtitle="CPU usage is relative to the whole system" icon={<ListTree size={17} />}
    action={<label className="search"><Search size={15} /><input aria-label="Search processes" placeholder="Filter by name or PID"
      value={search} onChange={(event) => { setSearch(event.target.value); setIndex(0); }} /></label>}>
    <div className="table-wrap"><table aria-label="Running processes">
      <thead><tr>{sortColumns.map(({ field, label }) => <th key={field} scope="col" aria-sort={sort.field === field ? (sort.asc ? 'ascending' : 'descending') : undefined}>
        <button onClick={() => { setSort({ field, asc: sort.field === field ? !sort.asc : field === 'name' || field === 'pid' }); setIndex(0); }}>
          {label}{sort.field === field && (sort.asc ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}</button>
      </th>)}</tr></thead>
      <tbody>{rows.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE).map((row) => <tr key={`${row.pid}:${row.startedAt}`}>
        <td title={row.name}>{row.name || 'Unnamed process'}</td><td>{row.pid}</td><td>{percent(row.cpu)}</td><td>{bytes(row.memory)}</td>
      </tr>)}
      {!rows.length && <tr><td colSpan={4} className="muted">{items ? 'No matching processes.' : 'Waiting for process readings.'}</td></tr>}</tbody>
    </table></div>
    <div className="pagination"><span>{number.format(rows.length)} {rows.length === 1 ? 'process' : 'processes'}</span>
      <div><button className="icon-button" aria-label="Previous page" disabled={current === 0} onClick={() => setIndex(current - 1)}><ChevronLeft size={16} /></button>
        <span>{current + 1} / {pages}</span>
        <button className="icon-button" aria-label="Next page" disabled={current >= pages - 1} onClick={() => setIndex(current + 1)}><ChevronRight size={16} /></button></div></div>
  </Panel>;
}

export function SystemView({ sample }: { sample: Sample }) {
  return <>
    <Intro eyebrow="LOCAL SYSTEM" title="System info" subtitle="Hardware and operating system details from the local collector." />
    <div className="info-grid">
      <Panel title="Operating system" icon={<Monitor size={17} />}>
        <Facts items={[[ 'System', sample?.system.os ?? '—' ], ['Architecture', sample?.system.arch ?? '—'], ['Uptime', sample ? uptime(sample.system.uptime) : '—']]} />
      </Panel>
      <Panel title="Hardware" icon={<CircuitBoard size={17} />}>
        <Facts items={[[ 'Processor', sample?.system.cpuName ?? '—' ], ['Physical cores', sample?.system.physicalCores?.toString() ?? '—'],
          ['Logical processors', sample?.system.logicalCores.toString() ?? '—'], ['Physical memory', bytes(sample?.memory.total)]]} />
      </Panel>
      <Panel title="Device inventory" icon={<HardDrive size={17} />}>
        <Facts items={[[ 'Graphics adapters', sample?.gpus.map((g) => g.name).join(', ') || 'Unavailable' ],
          ['Mounted volumes', sample?.volumes.map((d) => d.mount).join(', ') || '—'],
          ['Network interfaces', sample?.networks.map((n) => n.name).join(', ') || '—']]} />
      </Panel>
    </div>
  </>;
}

export function SettingsView({ value, change }: { value: Preferences; change: Dispatch<SetStateAction<Preferences>> }) {
  return <>
    <Intro eyebrow="PREFERENCES" title="Settings" subtitle="Choose how often PULSE samples and how much history it shows." />
    <div className="settings-list">
      <Panel title="Monitoring" subtitle="Changes apply immediately" icon={<SlidersHorizontal size={17} />}>
        <div className="settings-row"><div><b>Sample interval</b><p>Longer intervals reduce background work.</p></div>
          <Select label="Sample interval" options={intervals.map((n) => ({ value: String(n), label: `${n / 1000} second${n === 1000 ? '' : 's'}` }))}
            value={String(value.interval)} onChange={(raw) => { const interval = intervals.find((n) => String(n) === raw); if (interval) change((old) => ({ ...old, interval })); }} /></div>
        <div className="settings-row"><div><b>Default history range</b><p>History stays in memory and clears when PULSE closes.</p></div>
          <Select label="Default history range" options={windows.map((n) => ({ value: String(n), label: period(n) }))}
            value={String(value.window)} onChange={(raw) => { const window = windows.find((n) => String(n) === raw); if (window) change((old) => ({ ...old, window })); }} /></div>
      </Panel>
      <Panel title="Appearance" subtitle="Tune the interface to your preference" icon={<Settings2 size={17} />}>
        <div className="settings-row"><div><b>Interface animations</b><p>PULSE also follows your operating system’s reduced motion setting.</p></div>
          <label className="switch"><input type="checkbox" aria-label="Interface animations" checked={value.motion}
            onChange={(event) => { const motion = event.target.checked; change((old) => ({ ...old, motion })); }} /><span /></label></div>
      </Panel>
      <div className="settings-end"><span><Clock3 size={14} /> Preferences are saved on this device.</span>
        <button className="text-button" onClick={() => change(defaults)}>Restore defaults</button></div>
    </div>
    <div className="settings-note"><Network size={16} /><p>System readings stay on your machine in the desktop app.</p></div>
  </>;
}

export const metricInfo = {
  cpu: { title: 'Processor', subtitle: 'Overall utilization and activity by logical processor.', icon: Cpu },
  memory: { title: 'Memory', subtitle: 'Physical RAM and swap reported by the operating system.', icon: MemoryStick },
  gpu: { title: 'Graphics', subtitle: 'Adapter load and graphics memory, when reported by the driver.', icon: Gauge },
  disk: { title: 'Storage', subtitle: 'Capacity and transfer rates for mounted volumes.', icon: HardDrive },
  network: { title: 'Network', subtitle: 'Live transfer rates and byte totals by interface.', icon: Network },
};

export type Metric = keyof typeof metricInfo;
