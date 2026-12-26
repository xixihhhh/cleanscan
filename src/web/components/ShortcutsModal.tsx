import React from 'react';
import { X } from 'lucide-react';
import { Translations } from '../i18n.js';

interface ShortcutsModalProps {
  t: Translations;
  onClose: () => void;
}

export const ShortcutsModal: React.FC<ShortcutsModalProps> = ({ t, onClose }) => {
  const rows: Array<[string, string]> = [
    ['Space', t.shortcutHoldSpace],
    ['1 / 2 / 3', t.shortcutModes],
    ['[ / ]', t.shortcutBrushSize],
    ['Ctrl / ⌘ + Z', t.shortcutUndo],
    ['Ctrl / ⌘ + Shift + Z', t.shortcutRedo],
    ['↑ / ↓', t.shortcutPages],
    ['Ctrl / ⌘ + E', t.shortcutExport],
    ['T', t.shortcutTheme],
    ['L', t.shortcutLang],
    ['?', t.shortcutModal]
  ];

  return (
    <div
      className="modal-backdrop"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={t.shortcutsTitle}
    >
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <span>{t.shortcutsTitle}</span>
          <button
            type="button"
            className="mini-icon-btn"
            onClick={onClose}
            aria-label={t.closeLabel}
          >
            <X size={15} />
          </button>
        </div>
        <div className="modal-body">
          {rows.map(([key, desc]) => (
            <div key={key} className="shortcut-row">
              <span style={{ color: 'var(--ink-secondary)' }}>{desc}</span>
              <kbd className="kbd">{key}</kbd>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
