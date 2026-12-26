import React, { useState } from 'react';
import { Check, Compass, Copy, X } from 'lucide-react';
import { Translations } from '../i18n.js';
import { InAppWebViewKind } from '../webviewGuard.js';

interface WebViewGuardBannerProps {
  t: Translations;
  appKind: InAppWebViewKind;
  onDismiss: () => void;
  onCopied?: () => void;
}

async function copyCurrentUrl(): Promise<boolean> {
  const url = window.location.href;
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(url);
      return true;
    }
  } catch {
    // Fall through to execCommand fallback for restrictive in-app WebViews
  }
  try {
    const el = document.createElement('textarea');
    el.value = url;
    el.setAttribute('readonly', '');
    el.style.position = 'fixed';
    el.style.opacity = '0';
    el.style.pointerEvents = 'none';
    document.body.appendChild(el);
    el.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(el);
    return ok;
  } catch {
    return false;
  }
}

export const WebViewGuardBanner: React.FC<WebViewGuardBannerProps> = ({
  t,
  appKind,
  onDismiss,
  onCopied
}) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    const ok = await copyCurrentUrl();
    if (ok) {
      setCopied(true);
      onCopied?.();
      window.setTimeout(() => setCopied(false), 2200);
    }
  };

  return (
    <div
      className="webview-guard-banner"
      role="region"
      aria-label={t.webviewGuardTitle}
      data-testid="webview-guard-banner"
      data-webview-kind={appKind ?? 'generic'}
    >
      <div className="webview-guard-content">
        <span className="webview-guard-badge">
          <Compass size={12} />
          <span>{t.webviewGuardTitle}</span>
        </span>
        <span className="webview-guard-text">{t.webviewGuardMessage}</span>
      </div>

      <div className="webview-guard-actions">
        <button
          type="button"
          className={`webview-copy-btn ${copied ? 'copied' : ''}`}
          onClick={() => void handleCopy()}
          data-testid="webview-copy-link-btn"
        >
          {copied ? <Check size={12} /> : <Copy size={12} />}
          <span>{copied ? t.webviewCopied : t.webviewCopyLink}</span>
        </button>
        <button
          type="button"
          className="webview-dismiss-btn"
          onClick={onDismiss}
          aria-label={t.closeLabel}
          title={t.closeLabel}
          data-testid="webview-dismiss-btn"
        >
          <X size={13} />
        </button>
      </div>
    </div>
  );
};
