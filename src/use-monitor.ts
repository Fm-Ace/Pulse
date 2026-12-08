import { useEffect, useState } from 'react';
import { invoke, isTauri } from '@tauri-apps/api/core';
import { pushHistory, readPreferences, type History, type Snapshot } from './metrics';

export const desktop = isTauri();
type Status = 'connecting' | 'live' | 'paused' | 'lost';

async function readSample(signal: AbortSignal): Promise<Snapshot | null> {
  if (desktop) return invoke<Snapshot | null>('sample');
  if (import.meta.env.DEV) {
    const response = await fetch('/__pulse/sample', { signal });
    if (response.ok && response.headers.get('content-type')?.startsWith('application/json')) {
      return response.json() as Promise<Snapshot | null>;
    }
  }
  throw new Error('Collector unavailable');
}

export function useMonitor() {
  const [preferences, setPreferences] = useState(readPreferences);
  const [paused, setPaused] = useState(false);
  const [status, setStatus] = useState<Exclude<Status, 'paused'>>('connecting');
  const [data, setData] = useState<{ sample: Snapshot | null; history: History }>({ sample: null, history: [] });

  useEffect(() => {
    try { localStorage.setItem('pulse.preferences.v1', JSON.stringify(preferences)); }
    catch { /* Monitoring still works if preferences cannot be saved. */ }
  }, [preferences]);

  useEffect(() => {
    if (paused) return;
    let timer: ReturnType<typeof setTimeout>;
    const abort = new AbortController();

    async function poll() {
      const started = performance.now();
      try {
        const next = await readSample(abort.signal);
        if (abort.signal.aborted) return;
        if (next) {
          setData(({ history }) => ({ sample: next, history: pushHistory(history, next, preferences.interval) }));
          setStatus('live');
        }
      } catch {
        if (!abort.signal.aborted) setStatus('lost');
      } finally {
        if (!abort.signal.aborted) timer = setTimeout(poll, Math.max(100, preferences.interval - (performance.now() - started)));
      }
    }

    void poll();
    return () => {
      abort.abort();
      clearTimeout(timer);
    };
  }, [paused, preferences.interval]);

  return { ...data, preferences, setPreferences, paused, setPaused, status: (paused ? 'paused' : status) as Status };
}
