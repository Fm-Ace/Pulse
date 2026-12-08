use std::{
    collections::HashMap,
    mem::size_of,
    time::{Duration, Instant},
};

use windows::{
    Win32::{
        Graphics::Dxgi::{CreateDXGIFactory1, DXGI_ADAPTER_FLAG_SOFTWARE, IDXGIFactory1},
        System::Performance::*,
    },
    core::{PCWSTR, w},
};

use super::Gpu;

type Luid = (u32, u32);
type Rates = HashMap<String, (Option<f64>, Option<f64>)>;

pub(super) struct Counters {
    query: Option<Query>,
    failures: u8,
    adapters: Vec<Adapter>,
    last_refresh: Option<Instant>,
}

struct Adapter {
    luid: Luid,
    name: String,
    dedicated_total: u64,
}

struct Query {
    handle: PDH_HQUERY,
    engines: Option<PDH_HCOUNTER>,
    dedicated: Option<PDH_HCOUNTER>,
    shared: Option<PDH_HCOUNTER>,
    reads: Option<PDH_HCOUNTER>,
    writes: Option<PDH_HCOUNTER>,
}

// PDH queries have no thread affinity. Each handle is owned by one Query and
// collection and destruction are serialized by the collector's exclusive access.
unsafe impl Send for Query {}

impl Drop for Query {
    fn drop(&mut self) {
        // SAFETY: the handle was obtained from PdhOpenQueryW and is owned here.
        unsafe { PdhCloseQuery(self.handle) };
    }
}

impl Query {
    fn open() -> Option<Self> {
        let mut handle = PDH_HQUERY::default();
        // SAFETY: a null source selects local counters; the output slot is writable.
        if unsafe { PdhOpenQueryW(PCWSTR::null(), 0, &mut handle) } != 0 {
            return None;
        }
        Some(Self {
            handle,
            engines: None,
            dedicated: None,
            shared: None,
            reads: None,
            writes: None,
        })
    }

    fn register_missing(&mut self) {
        super::registration::register_missing(
            [
                (
                    &mut self.engines,
                    w!(r"\GPU Engine(*)\Utilization Percentage"),
                ),
                (
                    &mut self.dedicated,
                    w!(r"\GPU Adapter Memory(*)\Dedicated Usage"),
                ),
                (&mut self.shared, w!(r"\GPU Adapter Memory(*)\Shared Usage")),
                (&mut self.reads, w!(r"\LogicalDisk(*)\Disk Read Bytes/sec")),
                (
                    &mut self.writes,
                    w!(r"\LogicalDisk(*)\Disk Write Bytes/sec"),
                ),
            ],
            |path| {
                let mut counter = PDH_HCOUNTER::default();
                // SAFETY: the query owns each new counter; path is a static wide string.
                (unsafe { PdhAddEnglishCounterW(self.handle, path, 0, &mut counter) } == 0)
                    .then_some(counter)
            },
        );
    }
}

impl Counters {
    pub(super) fn new() -> Self {
        Self {
            query: None,
            failures: 0,
            adapters: vec![],
            last_refresh: None,
        }
    }

    pub(super) fn sample(&mut self, continuous: bool, now: Instant) -> (Vec<Gpu>, Rates) {
        // Newly registered rate counters need a successful baseline before reporting.
        let previous = self.query.as_ref();
        let warm = [
            previous.is_some_and(|q| q.engines.is_some()),
            previous.is_some_and(|q| q.reads.is_some()),
            previous.is_some_and(|q| q.writes.is_some()),
        ];
        if self
            .last_refresh
            .is_none_or(|last| now.duration_since(last) >= Duration::from_secs(30))
        {
            self.adapters = adapters();
            self.last_refresh = Some(now);
            if self.query.is_none() {
                self.query = Query::open();
            }
            if let Some(query) = &mut self.query {
                query.register_missing();
            }
        }

        // SAFETY: the query stays alive for collection and all reads.
        let collected = self
            .query
            .as_ref()
            .is_some_and(|q| unsafe { PdhCollectQueryData(q.handle) } == 0);
        let continuous = continuous && self.failures == 0;
        if collected {
            self.failures = 0;
        } else if self.query.is_some() {
            self.failures += 1;
            if self.failures >= 3 {
                self.query = None;
                self.failures = 0;
            }
        }
        let query = self.query.as_ref().filter(|_| collected);
        let mut busiest = HashMap::<Luid, f64>::new();
        let mut dedicated = HashMap::new();
        let mut shared = HashMap::new();
        let mut rates = Rates::new();

        if let Some(query) = query {
            if continuous {
                // WDDM reports one row per process/engine pair. Combine rows for
                // the same hardware engine, then report the busiest engine.
                let mut sums = HashMap::new();
                for (name, value) in values(query.engines.filter(|_| warm[0])) {
                    if let Some((luid, physical, tail)) = parse_instance(&name)
                        && let Some(engine) = tail
                            .strip_prefix("eng_")
                            .and_then(|s| s.split('_').next()?.parse::<u32>().ok())
                    {
                        *sums.entry((luid, physical, engine)).or_insert(0.0) += value;
                    }
                }
                for ((luid, _, _), total) in sums {
                    let peak = busiest.entry(luid).or_default();
                    *peak = peak.max(total.min(100.0));
                }

                for (name, value) in values(query.reads.filter(|_| warm[1])) {
                    if name != "_Total" {
                        rates.entry(name.to_ascii_uppercase()).or_default().0 = Some(value);
                    }
                }
                for (name, value) in values(query.writes.filter(|_| warm[2])) {
                    if name != "_Total" {
                        rates.entry(name.to_ascii_uppercase()).or_default().1 = Some(value);
                    }
                }
            }

            for (counter, target) in [
                (query.dedicated, &mut dedicated),
                (query.shared, &mut shared),
            ] {
                for (name, value) in values(counter) {
                    if let Some((luid, _, _)) = parse_instance(&name) {
                        let total = target.entry(luid).or_insert(0u64);
                        *total = total.saturating_add(value as u64);
                    }
                }
            }
        }

        let gpus = self
            .adapters
            .iter()
            .map(|adapter| Gpu {
                id: format!("{:08x}:{:08x}", adapter.luid.0, adapter.luid.1),
                name: adapter.name.clone(),
                percent: busiest.get(&adapter.luid).copied(),
                dedicated_used: dedicated.get(&adapter.luid).copied(),
                dedicated_total: adapter.dedicated_total,
                shared_used: shared.get(&adapter.luid).copied(),
            })
            .collect();
        (gpus, rates)
    }
}

fn parse_instance(name: &str) -> Option<(Luid, u32, &str)> {
    let (_, tail) = name.split_once("luid_0x")?;
    let (high, tail) = tail.split_once("_0x")?;
    let (low, tail) = tail.split_once("_phys_")?;
    let (index, rest) = tail.split_once('_').unwrap_or((tail, ""));
    Some((
        (
            u32::from_str_radix(high, 16).ok()?,
            u32::from_str_radix(low, 16).ok()?,
        ),
        index.parse().ok()?,
        rest,
    ))
}

fn adapters() -> Vec<Adapter> {
    // SAFETY: DXGI returns owned interfaces and fills typed adapter descriptors.
    unsafe {
        let Ok(factory) = CreateDXGIFactory1::<IDXGIFactory1>() else {
            return vec![];
        };
        (0..)
            .map_while(|index| factory.EnumAdapters1(index).ok())
            .filter_map(|adapter| adapter.GetDesc1().ok())
            .filter(|desc| desc.Flags & DXGI_ADAPTER_FLAG_SOFTWARE.0 as u32 == 0)
            .map(|desc| Adapter {
                luid: (desc.AdapterLuid.HighPart as u32, desc.AdapterLuid.LowPart),
                name: String::from_utf16_lossy(
                    desc.Description.split(|&c| c == 0).next().unwrap_or(&[]),
                ),
                dedicated_total: desc.DedicatedVideoMemory as u64,
            })
            .collect()
    }
}

fn values(counter: Option<PDH_HCOUNTER>) -> Vec<(String, f64)> {
    let Some(counter) = counter else {
        return vec![];
    };
    let mut bytes = 0;
    let mut count = 0;
    // SAFETY: the counter is owned by the live query. PDH accepts a null buffer
    // to return the required size and writes only within the provided buffer.
    unsafe {
        if PdhGetFormattedCounterArrayW(counter, PDH_FMT_DOUBLE, &mut bytes, &mut count, None)
            != PDH_MORE_DATA
            || !(1..=16 * 1024 * 1024).contains(&bytes)
        {
            return vec![];
        }
        let mut items = vec![
            PDH_FMT_COUNTERVALUE_ITEM_W::default();
            (bytes as usize).div_ceil(size_of::<PDH_FMT_COUNTERVALUE_ITEM_W>())
        ];
        if PdhGetFormattedCounterArrayW(
            counter,
            PDH_FMT_DOUBLE,
            &mut bytes,
            &mut count,
            Some(items.as_mut_ptr()),
        ) != 0
        {
            return vec![];
        }
        // Returned names are null-terminated strings owned by the buffer.
        items
            .iter()
            .take(count as usize)
            .filter_map(|row| {
                let status = row.FmtValue.CStatus;
                if !matches!(status, PDH_CSTATUS_VALID_DATA | PDH_CSTATUS_NEW_DATA)
                    || row.szName.is_null()
                {
                    return None;
                }
                let value = row.FmtValue.Anonymous.doubleValue;
                if !value.is_finite() || value < 0.0 {
                    return None;
                }
                Some((row.szName.to_string().ok()?, value))
            })
            .collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn matches_process_engines_to_adapter_memory_instances() {
        assert_eq!(
            parse_instance("pid_42_luid_0x00000000_0x32203a20_phys_0_eng_1_engtype_Copy"),
            Some(((0, 0x32203a20), 0, "eng_1_engtype_Copy"))
        );
        assert_eq!(
            parse_instance("luid_0x00000000_0x32203a20_phys_0"),
            Some(((0, 0x32203a20), 0, ""))
        );
        assert!(parse_instance("_Total").is_none());
    }
}
