import React, { useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Copy,
  FilePlus2,
  FolderOpen,
  Layers,
  RotateCw,
  ShieldCheck,
  Sparkles,
  Trash2
} from 'lucide-react';
import { DemoDocumentKind } from '../../engine/samples.js';
import { PdfImportProgress } from '../../engine/pdf-import.js';
import { Translations } from '../i18n.js';

export interface FilmstripPageItem {
  id: string;
  name: string;
  width: number;
  height: number;
  thumbUrl: string;
  sealCount: number;
  elapsedMs: number;
}

interface FilmstripProps {
  t: Translations;
  pages: FilmstripPageItem[];
  activePageId: string | null;
  pdfImportProgress?: PdfImportProgress | null;
  heicDecodingFile?: string | null;
  onSelectPage: (id: string) => void;
  onUploadFiles: (files: FileList | File[]) => void;
  onLoadDemo: (kind: DemoDocumentKind) => void;
  onMovePage: (id: string, dir: number) => void;
  onRotatePage: (id: string) => void;
  onDuplicatePage: (id: string) => void;
  onDeletePage: (id: string) => void;
  onSyncSettingsAll: () => void;
}

export const Filmstrip: React.FC<FilmstripProps> = ({
  t,
  pages,
  activePageId,
  pdfImportProgress,
  heicDecodingFile,
  onSelectPage,
  onUploadFiles,
  onLoadDemo,
  onMovePage,
  onRotatePage,
  onDuplicatePage,
  onDeletePage,
  onSyncSettingsAll
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderRef = useRef<HTMLInputElement | null>(null);
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);

  return (
    <aside className="filmstrip-panel">
      <div className="panel-header">
        <span className="panel-title">{t.pagesHeading}</span>
        <span className="panel-count mono">{pages.length}</span>
      </div>

      <div
        className={`drop-zone ${dragOver ? 'drag-over' : ''}`}
        onClick={() => fileInputRef.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={() => setDragOver(false)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            fileInputRef.current?.click();
          }
        }}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/heic,image/heif,.heic,.heif,application/pdf,.pdf"
          multiple
          hidden
          data-testid="file-upload-input"
          onChange={(e) => {
            if (e.target.files && e.target.files.length > 0) {
              onUploadFiles(e.target.files);
              e.target.value = '';
            }
          }}
        />
        <div className="drop-zone-main">
          <FilePlus2 size={14} />
          <span>{t.dropOrUpload}</span>
        </div>
        <div className="drop-zone-sub">{t.dropHint}</div>
      </div>

      <input type="file" {...{ webkitdirectory: '' }} multiple hidden ref={folderRef}
        data-testid="folder-upload-input" onChange={e => {
          if (e.currentTarget.files?.length) onUploadFiles(Array.from(e.currentTarget.files));
          e.currentTarget.value = '';
        }} />
      <button type="button" className="secondary-btn folder-picker" onClick={() => folderRef.current?.click()}>
        <FolderOpen size={13} />{t.openFolder}
      </button>
      {pdfImportProgress && (
        <div className="pdf-progress-card" data-testid="pdf-import-progress">
          <div className="pdf-progress-head">
            <span className="pdf-progress-label">
              {t.pdfImportingLabel
                .replace('{cur}', String(pdfImportProgress.currentPage))
                .replace('{total}', String(pdfImportProgress.totalPages))}
            </span>
            <span className="mono pdf-progress-pct">
              {Math.round(
                (pdfImportProgress.currentPage /
                  Math.max(1, pdfImportProgress.totalPages)) *
                  100
              )}
              %
            </span>
          </div>
          <div className="pdf-progress-track">
            <div
              className="pdf-progress-fill"
              style={{
                width: `${Math.min(
                  100,
                  Math.round(
                    (pdfImportProgress.currentPage /
                      Math.max(1, pdfImportProgress.totalPages)) *
                      100
                  )
                )}%`
              }}
            />
          </div>
        </div>
      )}

      {heicDecodingFile && (
        <div className="pdf-progress-card" data-testid="heic-decode-progress">
          <div className="pdf-progress-head">
            <span className="pdf-progress-label">
              {t.heicDecodingLabel.replace('{name}', heicDecodingFile)}
            </span>
            <span className="mono pdf-progress-pct">WASM</span>
          </div>
          <div className="pdf-progress-track">
            <div className="pdf-progress-fill" style={{ width: '100%' }} />
          </div>
        </div>
      )}

      <div className="demo-strip">
        <div className="demo-strip-label">{t.demosHeading}</div>
        <div className="demo-btns">
          <button
            type="button"
            className="demo-chip"
            onClick={() => onLoadDemo('math-exam')}
          >
            <span>{t.demoExam}</span>
            <Sparkles size={12} />
          </button>
          <button
            type="button"
            className="demo-chip"
            onClick={() => onLoadDemo('stamped-contract')}
          >
            <span>{t.demoContract}</span>
            <ShieldCheck size={12} style={{ color: 'var(--accent)' }} />
          </button>
          <button
            type="button"
            className="demo-chip"
            onClick={() => onLoadDemo('physics-notes')}
          >
            <span>{t.demoNotes}</span>
            <Sparkles size={12} />
          </button>
        </div>
      </div>

      {pages.length > 1 && <div className="reorder-hint">{t.reorderHint}</div>}
      <div className="filmstrip-list">
        {pages.map((page, idx) => {
          const isActive = page.id === activePageId;
          return (
            <div
              key={page.id}
              className={`page-card ${isActive ? 'active' : ''} ${dropTarget === page.id ? 'drop-target' : ''}`}
              draggable
              onDragStart={e => {
                e.dataTransfer.effectAllowed = 'move';
                e.dataTransfer.setData('application/x-cleanscan-page', page.id);
              }}
              onDragOver={e => {
                if (!e.dataTransfer.types.includes('application/x-cleanscan-page')) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
                setDropTarget(page.id);
              }}
              onDragEnd={() => setDropTarget(null)}
              onDragLeave={() => setDropTarget(null)}
              onDrop={e => {
                const id = e.dataTransfer.getData('application/x-cleanscan-page');
                const from = pages.findIndex(p => p.id === id);
                if (from === -1) return;
                e.preventDefault();
                e.stopPropagation();
                setDropTarget(null);
                onMovePage(id, idx - from);
              }}
              onClick={() => onSelectPage(page.id)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.target !== e.currentTarget) return;
                if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
                  e.preventDefault();
                  e.stopPropagation();
                  onMovePage(page.id, e.key === 'ArrowUp' ? -1 : 1);
                } else if (e.key === 'Delete') {
                  e.preventDefault();
                  onDeletePage(page.id);
                } else if (e.key === 'Enter' || e.key === ' ') {
                  e.stopPropagation();
                  e.preventDefault();
                  onSelectPage(page.id);
                }
              }}
            >
              <div className="page-thumb-frame">
                {page.thumbUrl ? (
                  <img src={page.thumbUrl} alt={page.name} draggable={false} />
                ) : null}
              </div>
              <div className="page-card-meta">
                <span className="page-card-name" title={page.name}>
                  {String(idx + 1).padStart(2, '0')} · {page.name}
                </span>
              </div>
              <div className="page-card-sub mono">
                <span>
                  {page.width}×{page.height}
                </span>
                <span>
                  {page.sealCount > 0 ? (
                    <span style={{ color: 'var(--accent)', fontWeight: 600 }}>
                      ● {page.sealCount}
                    </span>
                  ) : (
                    `${page.elapsedMs}ms`
                  )}
                </span>
              </div>

              <div
                className="page-card-tools"
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  className="mini-icon-btn"
                  title={t.moveUp}
                  disabled={idx === 0}
                  onClick={() => onMovePage(page.id, -1)}
                >
                  <ArrowUp size={12} />
                </button>
                <button
                  type="button"
                  className="mini-icon-btn"
                  title={t.moveDown}
                  disabled={idx === pages.length - 1}
                  onClick={() => onMovePage(page.id, 1)}
                >
                  <ArrowDown size={12} />
                </button>
                <button
                  type="button"
                  className="mini-icon-btn"
                  title={t.rotate90}
                  onClick={() => onRotatePage(page.id)}
                >
                  <RotateCw size={12} />
                </button>
                <button
                  type="button"
                  className="mini-icon-btn"
                  title={t.duplicatePage}
                  onClick={() => onDuplicatePage(page.id)}
                >
                  <Copy size={12} />
                </button>
                <button
                  type="button"
                  className="mini-icon-btn danger"
                  style={{ marginLeft: 'auto' }}
                  title={t.deletePage}
                  onClick={() => onDeletePage(page.id)}
                >
                  <Trash2 size={12} />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      <div className="filmstrip-footer">
        <button
          type="button"
          className="secondary-btn"
          style={{ width: '100%' }}
          disabled={pages.length < 2}
          onClick={onSyncSettingsAll}
        >
          <Layers size={13} />
          <span>{t.batchApplyAll}</span>
        </button>
      </div>
    </aside>
  );
};
