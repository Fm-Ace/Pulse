use super::{Process, percent};
use std::{
    collections::HashMap,
    sync::Arc,
    time::{Duration, Instant},
};
use sysinfo::{ProcessRefreshKind, ProcessesToUpdate, System};
#[derive(Default)]
pub(super) struct ProcessCache {
    system: System,
    process_starts: HashMap<usize, u64>,
    last: Option<Instant>,
    rows: Arc<Vec<Process>>,
}
impl ProcessCache {
    pub(super) fn read(&mut self, now: Instant, logical_cores: usize) -> Arc<Vec<Process>> {
        let elapsed = self.last.map(|last| now.duration_since(last));
        if elapsed.is_some_and(|d| d < Duration::from_secs(3)) {
            return self.rows.clone();
        }
        let cpu_ready = elapsed.is_some_and(|d| d <= Duration::from_secs(12));
        self.last = Some(now);
        self.system.refresh_cpu_usage();
        self.system.refresh_processes_specifics(
            ProcessesToUpdate::All,
            true,
            ProcessRefreshKind::nothing()
                .without_tasks()
                .with_cpu()
                .with_memory(),
        );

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

        self.rows = Arc::new(processes);
        self.rows.clone()
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn reuses_rows_until_refresh_and_discards_cpu_after_a_gap() {
        let mut cache = ProcessCache::default();
        let now = Instant::now();
        let first = cache.read(now, 1);
        assert!(Arc::ptr_eq(
            &first,
            &cache.read(now + Duration::from_secs(2), 1)
        ));
        assert!(!Arc::ptr_eq(
            &first,
            &cache.read(now + Duration::from_secs(3), 1)
        ));
        assert!(
            cache
                .read(now + Duration::from_secs(20), 1)
                .iter()
                .all(|p| p.cpu.is_none())
        );
    }
}
