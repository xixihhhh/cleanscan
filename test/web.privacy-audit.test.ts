import { describe, expect, it } from 'vitest';
import {
  PrivacyResourceEntry,
  classifyResourceUrl,
  createPrivacyAuditCollector,
  evaluatePrivacyEntries,
  formatBytes
} from '../src/web/privacyAudit.js';

describe('Live Zero-Upload Privacy Audit Collector', () => {
  it('formats byte counts cleanly', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(-50)).toBe('0 B');
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(1536)).toBe('1.5 KB');
    expect(formatBytes(2 * 1024 * 1024)).toBe('2.00 MB');
  });

  it('classifies local, same-origin, and external URLs accurately', () => {
    const origin = 'https://xixihhhh.github.io';
    expect(
      classifyResourceUrl(
        'https://xixihhhh.github.io/cleanscan/studio-assets/pdf.worker.min.mjs',
        origin
      )
    ).toBe('same-origin');
    expect(classifyResourceUrl('./studio-assets/index.js', origin)).toBe(
      'same-origin'
    );
    expect(classifyResourceUrl('blob:https://xixihhhh.github.io/abc', origin)).toBe(
      'local'
    );
    expect(classifyResourceUrl('data:image/png;base64,AAAA', origin)).toBe('local');
    expect(
      classifyResourceUrl('https://cdn.jsdelivr.net/npm/pdfjs-dist/worker.js', origin)
    ).toBe('external');
    expect(
      classifyResourceUrl('https://fonts.googleapis.com/css2?family=Inter', origin)
    ).toBe('external');
  });

  it('reports 0 B uploaded and 0 external requests when only local & same-origin assets load', () => {
    const entries: PrivacyResourceEntry[] = [
      { name: 'https://xixihhhh.github.io/cleanscan/studio-assets/index.js' },
      { name: 'https://xixihhhh.github.io/cleanscan/studio-assets/index.css' },
      { name: 'https://xixihhhh.github.io/cleanscan/studio-assets/pdf.worker.min.mjs' },
      { name: 'blob:https://xixihhhh.github.io/12345' },
      { name: 'data:image/jpeg;base64,xyz' }
    ];

    const res = evaluatePrivacyEntries(entries, 'https://xixihhhh.github.io', 0);
    expect(res.uploadedBytes).toBe(0);
    expect(res.externalRequests).toBe(0);
    expect(res.sameOriginAssets).toBe(3);
    expect(res.externalUrls).toEqual([]);
  });

  it('flags any external resource request if one were ever introduced', () => {
    const entries: PrivacyResourceEntry[] = [
      { name: 'http://127.0.0.1:4173/studio-assets/app.js' },
      { name: 'https://analytics.example.com/collect' }
    ];
    const res = evaluatePrivacyEntries(entries, 'http://127.0.0.1:4173', 0);
    expect(res.externalRequests).toBe(1);
    expect(res.sameOriginAssets).toBe(1);
    expect(res.externalUrls).toEqual(['https://analytics.example.com/collect']);
  });

  it('subscribes to PerformanceObserver updates and cleans up on destroy', () => {
    const entries: PrivacyResourceEntry[] = [
      { name: 'http://127.0.0.1:4173/studio-assets/app.js' }
    ];
    const triggerRef: { fn: (() => void) | null } = { fn: null };
    let disconnected = false;

    class FakePerformanceObserver {
      constructor(cb: PerformanceObserverCallback) {
        triggerRef.fn = () =>
          cb(
            {} as PerformanceObserverEntryList,
            this as unknown as PerformanceObserver
          );
      }
      observe(_opts: PerformanceObserverInit) {
        // registered
      }
      disconnect() {
        disconnected = true;
      }
    }

    const collector = createPrivacyAuditCollector({
      currentOrigin: 'http://127.0.0.1:4173',
      getEntries: () => entries,
      getOnline: () => false,
      PerformanceObserverCtor: FakePerformanceObserver as unknown as typeof PerformanceObserver
    });

    const initial = collector.getSnapshot();
    expect(initial.uploadedBytes).toBe(0);
    expect(initial.externalRequests).toBe(0);
    expect(initial.sameOriginAssets).toBe(1);
    expect(initial.isOnline).toBe(false);
    expect(initial.observerActive).toBe(true);

    const observed: number[] = [];
    const unsub = collector.subscribe((snap) => observed.push(snap.sameOriginAssets));

    entries.push({
      name: 'http://127.0.0.1:4173/studio-assets/pdf.worker.min.mjs'
    });
    triggerRef.fn?.();

    expect(observed).toEqual([2]);
    expect(collector.getSnapshot().externalRequests).toBe(0);

    unsub();
    collector.destroy();
    expect(disconnected).toBe(true);
  });
});
