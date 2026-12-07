import { useEffect, useRef, useState } from 'react';

export type SyncDomain = 'config' | 'students' | 'submissions' | 'logs';

export interface SyncSnapshot {
  realtimeMode?: 'sse' | 'poll';
  config: string;
  students: string;
  submissions: string;
  logs: string;
  updatedAt: string;
}

export interface SyncConnectionStatus {
  connected: boolean;
  mode: 'connecting' | 'sse' | 'poll';
  lastSyncAt: string | null;
}

interface Subscriber {
  domains: SyncDomain[];
  onChange: (changedDomains: SyncDomain[], snapshot: SyncSnapshot) => void;
}

const ALL_DOMAINS: SyncDomain[] = ['config', 'students', 'submissions', 'logs'];
const subscribers = new Set<Subscriber>();
const statusListeners = new Set<(status: SyncConnectionStatus) => void>();

let currentStatus: SyncConnectionStatus = {
  connected: false,
  mode: 'connecting',
  lastSyncAt: null,
};
let lastSnapshot: SyncSnapshot | null = null;
let eventSource: EventSource | null = null;
let pollTimer: number | null = null;
let started = false;
let checkInFlight = false;
let broadcastChannel: BroadcastChannel | null = null;

function emitStatus(next: Partial<SyncConnectionStatus>) {
  currentStatus = { ...currentStatus, ...next };
  for (const listener of statusListeners) {
    try {
      listener(currentStatus);
    } catch {
      // Ignore listener errors
    }
  }
}

function applySnapshot(next: SyncSnapshot) {
  if (!next || !next.config || !next.students || !next.submissions || !next.logs) {
    return;
  }

  emitStatus({
    connected: true,
    mode: next.realtimeMode === 'poll' ? 'poll' : currentStatus.mode === 'sse' ? 'sse' : next.realtimeMode ?? 'poll',
    lastSyncAt: next.updatedAt || new Date().toISOString(),
  });

  if (!lastSnapshot) {
    lastSnapshot = next;
    return;
  }

  const changed = ALL_DOMAINS.filter((domain) => lastSnapshot![domain] !== next[domain]);
  lastSnapshot = next;

  if (changed.length === 0) return;

  for (const sub of subscribers) {
    const matched = changed.filter((domain) => sub.domains.includes(domain));
    if (matched.length > 0) {
      try {
        sub.onChange(matched, next);
      } catch {
        // Ignore individual subscriber errors
      }
    }
  }
}

async function fetchVersionOnce(): Promise<SyncSnapshot | null> {
  if (checkInFlight) return null;
  checkInFlight = true;
  try {
    const resp = await fetch(`/api/sync/version?_t=${Date.now()}`, {
      cache: 'no-store',
    });
    if (!resp.ok) return null;
    const data = (await resp.json()) as SyncSnapshot;
    applySnapshot(data);
    return data;
  } catch {
    emitStatus({ connected: false });
    return null;
  } finally {
    checkInFlight = false;
  }
}

function startPolling(intervalMs: number) {
  if (pollTimer !== null) {
    window.clearInterval(pollTimer);
    pollTimer = null;
  }
  pollTimer = window.setInterval(() => {
    if (document.visibilityState === 'visible') {
      void fetchVersionOnce();
    }
  }, intervalMs);
}

function openSseStream() {
  if (eventSource || typeof EventSource === 'undefined') return;
  try {
    const es = new EventSource('/api/sync/stream');
    eventSource = es;

    es.addEventListener('sync', (evt) => {
      try {
        const parsed = JSON.parse((evt as MessageEvent).data) as SyncSnapshot;
        emitStatus({ connected: true, mode: 'sse' });
        applySnapshot(parsed);
      } catch {
        // Ignore malformed SSE payload
      }
    });

    es.addEventListener('mode', (evt) => {
      try {
        const parsed = JSON.parse((evt as MessageEvent).data) as SyncSnapshot;
        applySnapshot(parsed);
        if (parsed.realtimeMode === 'poll') {
          es.close();
          if (eventSource === es) eventSource = null;
          emitStatus({ connected: true, mode: 'poll' });
          startPolling(15_000);
        }
      } catch {
        // Ignore malformed mode payload
      }
    });

    es.onerror = () => {
      emitStatus({ connected: false });
    };
  } catch {
    emitStatus({ mode: 'poll' });
    startPolling(15_000);
  }
}

const handleVisibilityOrOnline = () => {
  if (document.visibilityState === 'visible') {
    void fetchVersionOnce();
  }
};

async function startRealtimeManager() {
  if (started || typeof window === 'undefined') return;
  started = true;

  window.addEventListener('focus', handleVisibilityOrOnline);
  window.addEventListener('online', handleVisibilityOrOnline);
  document.addEventListener('visibilitychange', handleVisibilityOrOnline);

  if (typeof BroadcastChannel !== 'undefined') {
    try {
      broadcastChannel = new BroadcastChannel('kangkoding-sync');
      broadcastChannel.onmessage = () => {
        void fetchVersionOnce();
      };
    } catch {
      broadcastChannel = null;
    }
  }

  const initial = await fetchVersionOnce();
  if (!started) return;

  if (initial?.realtimeMode === 'poll' || typeof EventSource === 'undefined') {
    emitStatus({ mode: 'poll' });
    startPolling(15_000);
  } else {
    openSseStream();
    // Lightweight background safety check in case mobile Wi-Fi suspends SSE silently
    startPolling(12000);
  }
}

function stopRealtimeManagerIfIdle() {
  if (!started || subscribers.size > 0 || statusListeners.size > 0) return;
  started = false;

  if (eventSource) {
    eventSource.close();
    eventSource = null;
  }
  if (pollTimer !== null) {
    window.clearInterval(pollTimer);
    pollTimer = null;
  }
  if (broadcastChannel) {
    broadcastChannel.close();
    broadcastChannel = null;
  }
  window.removeEventListener('focus', handleVisibilityOrOnline);
  window.removeEventListener('online', handleVisibilityOrOnline);
  document.removeEventListener('visibilitychange', handleVisibilityOrOnline);
}

export function triggerCrossTabSyncNotice() {
  try {
    broadcastChannel?.postMessage({ type: 'sync', ts: Date.now() });
  } catch {
    // Ignore channel errors
  }
  if (started) {
    void fetchVersionOnce();
  }
}

export function useRealtimeSync(
  domains: SyncDomain[],
  onChange: (changedDomains: SyncDomain[], snapshot: SyncSnapshot) => void,
  enabled = true,
) {
  const onChangeRef = useRef(onChange);
  const domainsKey = domains.join(',');

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    if (!enabled) return;
    const domainList = domainsKey.split(',').filter(Boolean) as SyncDomain[];
    const sub: Subscriber = {
      domains: domainList,
      onChange: (changed, snap) => onChangeRef.current(changed, snap),
    };
    subscribers.add(sub);
    void startRealtimeManager();
    return () => {
      subscribers.delete(sub);
      stopRealtimeManagerIfIdle();
    };
  }, [domainsKey, enabled]);
}

export function useRealtimeSyncStatus(enabled = true): SyncConnectionStatus {
  const [status, setStatus] = useState<SyncConnectionStatus>(currentStatus);

  useEffect(() => {
    if (!enabled) return;
    const listener = (next: SyncConnectionStatus) => {
      setStatus(next);
    };
    statusListeners.add(listener);
    void startRealtimeManager();
    return () => {
      statusListeners.delete(listener);
      stopRealtimeManagerIfIdle();
    };
  }, [enabled]);

  return status;
}
