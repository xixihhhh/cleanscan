import React, { useEffect, useRef } from 'react';
import { ShieldCheck, Wifi, WifiOff, X } from 'lucide-react';
import { Translations } from '../i18n.js';
import { PrivacyAuditSnapshot, formatBytes } from '../privacyAudit.js';

interface PrivacyAuditPopoverProps {
  t: Translations;
  snapshot: PrivacyAuditSnapshot;
  swReady: boolean;
  onClose: () => void;
}

export const PrivacyAuditPopover: React.FC<PrivacyAuditPopoverProps> = ({
  t,
  snapshot,
  swReady,
  onClose
}) => {
  const cardRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (cardRef.current?.contains(target)) return;
      if (target.closest('[data-testid="privacy-audit-btn"]')) return;
      onClose();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [onClose]);

  const isZeroLeak =
    snapshot.uploadedBytes === 0 && snapshot.externalRequests === 0;

  return (
    <div
      ref={cardRef}
      className="privacy-popover"
      role="dialog"
      aria-label={t.privacyPopoverTitle}
      data-testid="privacy-audit-popover"
    >
      <div className="privacy-popover-head">
        <div className="privacy-popover-title-wrap">
          <span
            className="offline-dot"
            style={{ background: isZeroLeak ? '#16a34a' : 'var(--accent)' }}
          />
          <span className="privacy-popover-title">{t.privacyPopoverTitle}</span>
        </div>
        <button
          type="button"
          className="mini-icon-btn"
          onClick={onClose}
          aria-label={t.closeLabel}
        >
          <X size={13} />
        </button>
      </div>

      <div className="privacy-summary-line mono" data-testid="privacy-audit-summary">
        <span>
          {t.privacyUploadedLabel}:{' '}
          <strong>{formatBytes(snapshot.uploadedBytes)}</strong>
        </span>
        <span className="privacy-dot-sep">·</span>
        <span>
          {t.privacyExternalLabel}:{' '}
          <strong>{snapshot.externalRequests}</strong>
        </span>
      </div>

      <div className="privacy-metrics-grid">
        <div className="privacy-metric-cell">
          <div className="privacy-metric-label">{t.privacyUploadedLabel}</div>
          <div className="privacy-metric-value mono">
            {formatBytes(snapshot.uploadedBytes)}
          </div>
        </div>
        <div className="privacy-metric-cell">
          <div className="privacy-metric-label">{t.privacyExternalLabel}</div>
          <div className="privacy-metric-value mono">
            {snapshot.externalRequests}
          </div>
        </div>
      </div>

      <div className="privacy-meta-row">
        <span className="privacy-meta-chip">
          <ShieldCheck size={12} style={{ color: '#16a34a', flexShrink: 0 }} />
          <span>
            {t.privacyLocalAssetsLabel}:{' '}
            <span className="mono">{snapshot.sameOriginAssets}</span>
          </span>
        </span>
        <span className="privacy-meta-chip">
          {snapshot.isOnline ? (
            <>
              <Wifi size={12} />
              <span>{t.privacyNetOnline}</span>
            </>
          ) : (
            <>
              <WifiOff size={12} style={{ color: '#16a34a' }} />
              <span style={{ color: '#16a34a', fontWeight: 600 }}>
                {t.privacyNetOffline}
              </span>
            </>
          )}
        </span>
      </div>

      <div className="privacy-tip-box" data-testid="privacy-audit-tip">
        <div className="privacy-tip-text">{t.privacyAirplaneTip}</div>
      </div>

      <div className="privacy-foot mono">
        <span>
          {snapshot.observerActive ? 'PerformanceObserver · Live' : 'Runtime Audit'}
        </span>
        <span>{swReady ? 'PWA Cache Ready' : 'Local RAM'}</span>
      </div>
    </div>
  );
};
