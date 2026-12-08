use std::{
    collections::HashMap,
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};

use serde::Serialize;
use sysinfo::{
    DiskRefreshKind, Disks, MemoryRefreshKind, Networks, ProcessRefreshKind, ProcessesToUpdate,
    System,
};

#[cfg(windows)]
mod windows_counters;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Snapshot {
    timestamp: u64,
    system: SystemInfo,
    cpu: Cpu,
    memory: Memory,
    gpus: Vec<Gpu>,
    volumes: Vec<Volume>,
    networks: Vec<Network>,
    processes: Vec<Process>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct SystemInfo {
    os: Option<String>,
    arch: String,
    uptime: u64,
    physical_cores: Option<usize>,
    logical_cores: usize,
    cpu_name: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Cpu {
    percent: Option<f32>,
    cores: Vec<f32>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Memory {
    total: u64,
    available: u64,
    swap_used: u64,
    swap_total: u64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Gpu {
    id: String,
    name: String,
    percent: Option<f64>,
    dedicated_used: Option<u64>,
    dedicated_total: u64,
    shared_used: Option<u64>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Volume {
    mount: String,
    name: String,
    filesystem: String,
    total: u64,
    available: u64,
    read_rate: Option<f64>,
    write_rate: Option<f64>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Network {
    name: String,
    received: u64,
    transmitted: u64,
    receive_rate: Option<f64>,
    transmit_rate: Option<f64>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Process {
    pid: usize,
    started_at: u64,
    name: String,
    cpu: Option<f32>,
    memory: u64,
}

#[derive(Default)]
pub struct Monitor {
    system: System,
    disks: Disks,
    networks: Networks,
    last_sample: Option<Instant>,
    last_storage_refresh: Option<Instant>,
    last_network: HashMap<String, (u64, u64)>,
    process_starts: HashMap<usize, u64>,
    machine: Option<Machine>,
    #[cfg(windows)]
    windows: Option<windows_counters::Counters>,
}

struct Machine {
    os: Option<String>,
    arch: String,
    physical_cores: Option<usize>,
    cpu_name: Option<String>,
}

impl Monitor {
    /// A cold sample has no CPU or throughput delta. Calls less than 500 ms
    /// apart are ignored so two callers cannot disturb the collector baseline.
    pub fn sample(&mut self) -> Option<Snapshot> {
        let now = Instant::now();
        let elapsed = self.last_sample.map(|last| now.duration_since(last));
        if elapsed.is_some_and(|d| {
            d < sysinfo::MINIMUM_CPU_UPDATE_INTERVAL.max(Duration::from_millis(500))
        }) {
            return None;
        }
        self.last_sample = Some(now);
        // Avoid plotting a sleep, long pause, or suspended webview as a live rate.
        let continuous = elapsed.filter(|d| *d <= Duration::from_secs(12));
        let cpu_ready = continuous.is_some();

        self.system.refresh_cpu_usage();
        self.system
            .refresh_memory_specifics(MemoryRefreshKind::everything());
        self.system.refresh_processes_specifics(
            ProcessesToUpdate::All,
            true,
            ProcessRefreshKind::nothing().with_cpu().with_memory(),
        );

        let cpus = self.system.cpus();
        let machine = self.machine.get_or_insert_with(|| Machine {
            os: System::long_os_version(),
            arch: System::cpu_arch(),
            physical_cores: System::physical_core_count(),
            cpu_name: cpus
                .first()
                .map(|cpu| cpu.brand().trim().to_owned())
                .filter(|s| !s.is_empty()),
        });

        let inventory_due = self
            .last_storage_refresh
            .is_none_or(|last| now.duration_since(last) >= Duration::from_secs(5));
        if inventory_due {
            self.disks
                .refresh_specifics(true, DiskRefreshKind::nothing().with_storage());
            self.last_storage_refresh = Some(now);
        }

        #[cfg(windows)]
        let (gpus, disk_rates) = {
            let counters = self
                .windows
                .get_or_insert_with(windows_counters::Counters::new);
            counters.sample(cpu_ready, now)
        };
        #[cfg(not(windows))]
        let (gpus, disk_rates) = (vec![], HashMap::<String, (Option<f64>, Option<f64>)>::new());

        let mut volumes: Vec<_> = self
            .disks
            .iter()
            .filter(|disk| disk.total_space() > 0)
            .map(|disk| {
                let mount = disk.mount_point().to_string_lossy().into_owned();
                let key = mount.trim_end_matches('\\').to_ascii_uppercase();
                let (read_rate, write_rate) = disk_rates.get(&key).copied().unwrap_or_default();
                Volume {
                    mount,
                    name: disk.name().to_string_lossy().into_owned(),
                    filesystem: disk.file_system().to_string_lossy().into_owned(),
                    total: disk.total_space(),
                    available: disk.available_space(),
                    read_rate,
                    write_rate,
                }
            })
            .collect();
        volumes.sort_unstable_by(|a, b| a.mount.cmp(&b.mount));

        self.networks.refresh(true);
        let mut next_network = HashMap::new();
        let mut networks: Vec<_> = self
            .networks
            .iter()
            .filter(|(name, _)| name.as_str() != "lo")
            .map(|(name, data)| {
                let (received, transmitted) = (data.total_received(), data.total_transmitted());
                let rates = self
                    .last_network
                    .get(name)
                    .zip(continuous)
                    .map(|(&(rx, tx), elapsed)| {
                        (rate(received, rx, elapsed), rate(transmitted, tx, elapsed))
                    })
                    .unwrap_or_default();
                next_network.insert(name.clone(), (received, transmitted));
                Network {
                    name: name.clone(),
                    received,
                    transmitted,
                    receive_rate: rates.0,
                    transmit_rate: rates.1,
                }
            })
            .collect();
        self.last_network = next_network;
        networks.sort_unstable_by(|a, b| a.name.cmp(&b.name));

        let logical_cores = cpus.len();
        let mut next_starts = HashMap::new();
        let processes = self
            .system
            .processes()
            .values()
            .map(|process| {
                let pid = process.pid().as_u32() as usize;
                let started_at = process.start_time();
                next_starts.insert(pid, started_at);
                Process {
                    pid,
                    started_at,
                    name: process.name().to_string_lossy().into_owned(),
                    cpu: (cpu_ready
                        && logical_cores > 0
                        && self.process_starts.get(&pid) == Some(&started_at))
                    .then(|| percent(process.cpu_usage() / logical_cores as f32))
                    .flatten(),
                    memory: process.memory(),
                }
            })
            .collect();
        self.process_starts = next_starts;

        Some(Snapshot {
            timestamp: SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap_or_default()
                .as_millis() as u64,
            system: SystemInfo {
                os: machine.os.clone(),
                arch: machine.arch.clone(),
                uptime: System::uptime(),
                physical_cores: machine.physical_cores,
                logical_cores,
                cpu_name: machine.cpu_name.clone(),
            },
            cpu: Cpu {
                percent: cpu_ready
                    .then(|| percent(self.system.global_cpu_usage()))
                    .flatten(),
                cores: if cpu_ready {
                    cpus.iter()
                        .map(|cpu| cpu.cpu_usage().clamp(0.0, 100.0))
                        .collect()
                } else {
                    vec![]
                },
            },
            memory: Memory {
                total: self.system.total_memory(),
                available: self.system.available_memory(),
                swap_used: self.system.used_swap(),
                swap_total: self.system.total_swap(),
            },
            gpus,
            volumes,
            networks,
            processes,
        })
    }
}

fn percent(value: f32) -> Option<f32> {
    value.is_finite().then(|| value.clamp(0.0, 100.0))
}

fn rate(current: u64, previous: u64, elapsed: Duration) -> Option<f64> {
    current
        .checked_sub(previous)
        .map(|delta| delta as f64 / elapsed.as_secs_f64())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn throughput_uses_elapsed_time_and_ignores_counter_resets() {
        let elapsed = Duration::from_millis(2000);
        assert_eq!(rate(350, 100, elapsed), Some(125.0));
        assert_eq!(rate(100, 100, elapsed), Some(0.0));
        assert_eq!(rate(50, 100, elapsed), None);
    }

    #[test]
    fn live_snapshot_keeps_cold_deltas_unavailable_and_throttles_calls() {
        let mut monitor = Monitor::default();
        let sample = monitor.sample().unwrap();
        assert!(sample.cpu.percent.is_none());
        assert!(sample.memory.total > 0);
        assert!(sample.networks.iter().all(|nic| nic.receive_rate.is_none()));
        monitor.last_sample = Some(Instant::now());
        assert!(monitor.sample().is_none());
        std::thread::sleep(Duration::from_millis(550));
        let next = monitor.sample().unwrap();
        assert!(next.cpu.percent.is_some());
        assert_eq!(next.cpu.cores.len(), next.system.logical_cores);
        assert!(next.timestamp >= sample.timestamp);
    }
}
