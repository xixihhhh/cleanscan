import React from 'react';
import { CheckCircle2, Download, HardDrive, X } from 'lucide-react';
import { Translations } from '../i18n.js';

interface PwaInstallModalProps {
  t: Translations;
  canNativeInstall: boolean;
  isInstalled: boolean;
  swReady: boolean;
  onNativeInstall: () => void;
  onClose: () => void;
}

export const PwaInstallModal: React.FC<PwaInstallModalProps> = ({
  t,
  canNativeInstall,
  isInstalled,
  swReady,
  onNativeInstall,
  onClose
}) => {
  return (
    <div
      className="modal-backdrop"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={t.pwaModalTitle}
    >
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
            <HardDrive size={15} />
            {t.pwaModalTitle}
          </span>
          <button
            type="button"
            className="mini-icon-btn"
            onClick={onClose}
            aria-label={t.closeLabel}
          >
            <X size={15} />
          </button>
        </div>

        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <p style={{ margin: 0, fontSize: 12.5, color: 'var(--ink-secondary)', lineHeight: 1.55 }}>
            {t.pwaModalDesc}
          </p>

          <div className="pwa-status-row">
            <span className="status-chip" style={{ fontSize: 12 }}>
              <span
                className="offline-dot"
                style={{ background: swReady ? '#16a34a' : '#a8a69e' }}
              />
              <span>{swReady ? t.pwaSwActive : t.pwaSwPending}</span>
            </span>
            {isInstalled && (
              <span
                className="status-chip"
                style={{ fontSize: 11.5, color: '#16a34a', fontWeight: 600 }}
              >
                <CheckCircle2 size={13} />
                {t.pwaInstalledBadge}
              </span>
            )}
          </div>

          {canNativeInstall && !isInstalled && (
            <button
              type="button"
              className="primary-cta"
              style={{ width: '100%', height: 34 }}
              onClick={onNativeInstall}
            >
              <Download size={14} />
              <span>{t.pwaInstallNow}</span>
            </button>
          )}

          <div className="pwa-steps">
            <div className="pwa-step-item">
              <div className="pwa-step-title">{t.pwaGuideChromeTitle}</div>
              <div className="pwa-step-desc">{t.pwaGuideChromeDesc}</div>
            </div>
            <div className="pwa-step-item">
              <div className="pwa-step-title">{t.pwaGuideSafariTitle}</div>
              <div className="pwa-step-desc">{t.pwaGuideSafariDesc}</div>
            </div>
            <div className="pwa-step-item">
              <div className="pwa-step-title">{t.pwaGuideZipTitle}</div>
              <div className="pwa-step-desc">{t.pwaGuideZipDesc}</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
