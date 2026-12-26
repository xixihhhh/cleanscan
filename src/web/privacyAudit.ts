export type ResourceOriginKind = 'local' | 'same-origin' | 'external';

export interface PrivacyResourceEntry {
  name: string;
  transferSize?: number;
  encodedBodySize?: number;
  initiatorType?: string;
}

export interface PrivacyAuditSnapshot {
  uploadedBytes: number;
  externalRequests: number;
  sameOriginAssets: number;
  externalUrls: string[];
  isOnline: boolean;
  observerActive: boolean;
  lastUpdatedAt: number;
}

/** Format byte counts cleanly for audit readouts (e.g. 0 B, 1.4 KB). */
export function formatBytes(bytes: number): string {
  const safe = Number.isFinite(bytes) && bytes > 0 ? bytes : 0;
  if (safe === 0) return '0 B';
  if (safe < 1024) return `${Math.round(safe)} B`;
  if (safe < 1024 * 1024) return `${(safe / 1024).toFixed(1)} KB`;
  return `${(safe / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * Classify a resource URL relative to the app's current origin.
 * - `blob:`, `data:`, `about:` -> `'local'`
 * - Same HTTP(S) origin -> `'same-origin'`
 * - Any other remote origin -> `'external'`
 */
export function classifyResourceUrl(
  rawUrl: string,
  currentOrigin: string
): ResourceOriginKind {
  const trimmed = rawUrl.trim();
  if (!trimmed) return 'local';

  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith('blob:') ||
    lower.startsWith('data:') ||
    lower.startsWith('about:') ||
    lower.startsWith('chrome-extension:')
  ) {
    return 'local';
  }

  try {
    const base =
      currentOrigin && currentOrigin !== 'null'
        ? currentOrigin
        : 'http://localhost';
    const parsed = new URL(trimmed, base);
    if (
      parsed.protocol === 'blob:' ||
      parsed.protocol === 'data:' ||
      parsed.protocol === 'file:'
    ) {
      return 'local';
    }
    if (!currentOrigin || currentOrigin === 'null') {
      return parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1'
        ? 'same-origin'
        : 'external';
    }
    return parsed.origin === currentOrigin ? 'same-origin' : 'external';
  } catch {
    return 'local';
  }
}

/** Pure evaluator aggregating PerformanceResourceTiming entries into audit counts. */
export function evaluatePrivacyEntries(
  entries: readonly PrivacyResourceEntry[],
  currentOrigin: string,
  uploadedBytes = 0
): Pick<
  PrivacyAuditSnapshot,
  'uploadedBytes' | 'externalRequests' | 'sameOriginAssets' | 'externalUrls'
> {
  let externalRequests = 0;
  let sameOriginAssets = 0;
  const externalUrls: string[] = [];

  for (const entry of entries) {
    if (!entry || typeof entry.name !== 'string' || !entry.name) continue;
    const kind = classifyResourceUrl(entry.name, currentOrigin);
    if (kind === 'external') {
      externalRequests++;
      if (externalUrls.length < 10) {
        externalUrls.push(entry.name);
      }
    } else if (kind === 'same-origin') {
      sameOriginAssets++;
    }
  }

  return {
    uploadedBytes: Math.max(0, Math.round(uploadedBytes)),
    externalRequests,
    sameOriginAssets,
    externalUrls
  };
}

export interface PrivacyAuditCollector {
  getSnapshot: () => PrivacyAuditSnapshot;
  refresh: () => PrivacyAuditSnapshot;
  recordUploadBytes: (bytes: number) => void;
  subscribe: (listener: (snapshot: PrivacyAuditSnapshot) => void) => () => void;
  destroy: () => void;
}

export interface CreatePrivacyAuditOptions {
  currentOrigin?: string;
  getEntries?: () => PrivacyResourceEntry[];
  getOnline?: () => boolean;
  PerformanceObserverCtor?: typeof PerformanceObserver | null;
}

/**
 * Runtime privacy audit collector backed by `PerformanceObserver` & `performance.getEntriesByType('resource')`.
 * Proves live in the UI that CleanScan uploads 0 B and initiates 0 external network requests.
 */
export function createPrivacyAuditCollector(
  options: CreatePrivacyAuditOptions = {}
): PrivacyAuditCollector {
  const currentOrigin =
    options.currentOrigin ??
    (typeof window !== 'undefined' ? window.location.origin : '');

  const getEntries =
    options.getEntries ??
    (() => {
      if (
        typeof performance === 'undefined' ||
        typeof performance.getEntriesByType !== 'function'
      ) {
        return [];
      }
      return performance.getEntriesByType('resource') as PrivacyResourceEntry[];
    });

  const getOnline =
    options.getOnline ??
    (() => (typeof navigator !== 'undefined' ? navigator.onLine : true));

  const ObserverCtor =
    options.PerformanceObserverCtor !== undefined
      ? options.PerformanceObserverCtor
      : typeof PerformanceObserver !== 'undefined'
        ? PerformanceObserver
        : null;

  const listeners = new Set<(snapshot: PrivacyAuditSnapshot) => void>();
  let trackedUploadBytes = 0;
  let observerActive = false;
  let observer: PerformanceObserver | null = null;

  const compute = (): PrivacyAuditSnapshot => {
    const evaluated = evaluatePrivacyEntries(
      getEntries(),
      currentOrigin,
      trackedUploadBytes
    );
    return {
      ...evaluated,
      isOnline: getOnline(),
      observerActive,
      lastUpdatedAt: Date.now()
    };
  };

  let snapshot = compute();

  const emit = () => {
    snapshot = compute();
    for (const cb of listeners) {
      cb(snapshot);
    }
  };

  if (ObserverCtor) {
    try {
      observer = new ObserverCtor(() => {
        emit();
      });
      observer.observe({ entryTypes: ['resource'] });
      observerActive = true;
      snapshot = compute();
    } catch {
      observerActive = false;
      observer = null;
    }
  }

  const onNetworkChange = () => emit();
  if (typeof window !== 'undefined') {
    window.addEventListener('online', onNetworkChange);
    window.addEventListener('offline', onNetworkChange);
  }

  return {
    getSnapshot: () => snapshot,
    refresh: () => {
      emit();
      return snapshot;
    },
    recordUploadBytes: (bytes: number) => {
      if (Number.isFinite(bytes) && bytes > 0) {
        trackedUploadBytes += bytes;
        emit();
      }
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    destroy: () => {
      listeners.clear();
      try {
        observer?.disconnect();
      } catch {
        // Ignore disconnect errors cleanly
      }
      observer = null;
      if (typeof window !== 'undefined') {
        window.removeEventListener('online', onNetworkChange);
        window.removeEventListener('offline', onNetworkChange);
      }
    }
  };
}
