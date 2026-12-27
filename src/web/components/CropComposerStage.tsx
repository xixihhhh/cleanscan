import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  FileDown,
  Sparkles,
  Trash2,
  X
} from 'lucide-react';
import {
  AnswerSpaceRatio,
  ComposeA4Options,
  ComposedSheet,
  PAPER_SIZES_MM,
  PaperSizePreset,
  composeA4Worksheets,
  cropImage
} from '../../engine/composer.js';
import { CropBox, RGBAImage } from '../../engine/types.js';
import { drawRgbaToCanvas } from '../canvasUtils.js';
import { Translations } from '../i18n.js';

interface CropComposerStageProps {
  t: Translations;
  activePageId: string;
  cleanedPagesMap: Record<string, RGBAImage>;
  crops: CropBox[];
  composerOpts: Required<ComposeA4Options>;
  onComposerOptsChange: (patch: Partial<ComposeA4Options>) => void;
  onAddCrop: (crop: CropBox) => void;
  onRemoveCrop: (id: string) => void;
  onClearCrops: () => void;
  onAutoSampleCrops: () => void;
  onExportWorksheetPdf: (sheets: ComposedSheet[]) => void;
  onExportWorksheetPng: (sheet: ComposedSheet) => void;
}

export const CropComposerStage: React.FC<CropComposerStageProps> = ({
  t,
  activePageId,
  cleanedPagesMap,
  crops,
  composerOpts,
  onComposerOptsChange,
  onAddCrop,
  onRemoveCrop,
  onClearCrops,
  onAutoSampleCrops,
  onExportWorksheetPdf,
  onExportWorksheetPng
}) => {
  const activeImage = cleanedPagesMap[activePageId];
  const srcCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const sheetCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const srcFrameRef = useRef<HTMLDivElement | null>(null);
  const srcContainerRef = useRef<HTMLDivElement | null>(null);
  const previewContainerRef = useRef<HTMLDivElement | null>(null);

  const [srcFit, setSrcFit] = useState<{ w: number; h: number }>({ w: 380, h: 530 });
  const [sheetFit, setSheetFit] = useState<{ w: number; h: number }>({ w: 380, h: 530 });
  const [sheetPageIdx, setSheetPageIdx] = useState(0);
  const [draftRect, setDraftRect] = useState<{
    x0: number;
    y0: number;
    x1: number;
    y1: number;
  } | null>(null);

  // Preview, PDF and PNG share the exact same raster and page breaks.
  const composedSheets = useMemo(() => {
    const valid = crops
      .map((c) => {
        const img = cleanedPagesMap[c.pageId];
        if (!img) return null;
        return {
          id: c.id,
          label: c.label,
          image: cropImage(img, {
            x: c.x * img.width,
            y: c.y * img.height,
            width: c.width * img.width,
            height: c.height * img.height
          })
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    if (valid.length === 0) return [];
    return composeA4Worksheets(valid, composerOpts);
  }, [crops, cleanedPagesMap, composerOpts]);

  const safeSheetIdx = Math.min(sheetPageIdx, Math.max(0, composedSheets.length - 1));
  const currentSheet = composedSheets[safeSheetIdx] ?? null;

  useEffect(() => {
    if (sheetPageIdx !== safeSheetIdx) setSheetPageIdx(safeSheetIdx);
  }, [safeSheetIdx, sheetPageIdx]);

  // Fit both panes responsively (adapts cleanly to A4 / B5 / 16K aspect ratio)
  useEffect(() => {
    const paperDim = PAPER_SIZES_MM[composerOpts.paperSize] ?? PAPER_SIZES_MM.A4;
    const sheetW = currentSheet?.image.width ?? Math.round((paperDim.widthMm * 150) / 25.4);
    const sheetH = currentSheet?.image.height ?? Math.round((paperDim.heightMm * 150) / 25.4);
    const updateSizes = () => {
      if (srcContainerRef.current && activeImage) {
        const aw = Math.max(180, srcContainerRef.current.clientWidth - 28);
        const ah = Math.max(180, srcContainerRef.current.clientHeight - 28);
        const sc = Math.min(aw / activeImage.width, ah / activeImage.height);
        setSrcFit({
          w: Math.round(activeImage.width * sc),
          h: Math.round(activeImage.height * sc)
        });
      }
      if (previewContainerRef.current) {
        const aw = Math.max(180, previewContainerRef.current.clientWidth - 28);
        const ah = Math.max(180, previewContainerRef.current.clientHeight - 28);
        const sc = Math.min(aw / sheetW, ah / sheetH);
        setSheetFit({
          w: Math.round(sheetW * sc),
          h: Math.round(sheetH * sc)
        });
      }
    };
    updateSizes();
    const ro = new ResizeObserver(updateSizes);
    if (srcContainerRef.current) ro.observe(srcContainerRef.current);
    if (previewContainerRef.current) ro.observe(previewContainerRef.current);
    return () => ro.disconnect();
  }, [activeImage, composerOpts.paperSize, currentSheet]);

  useEffect(() => {
    if (srcCanvasRef.current && activeImage) {
      drawRgbaToCanvas(srcCanvasRef.current, activeImage);
    }
  }, [activeImage]);

  useEffect(() => {
    if (sheetCanvasRef.current && currentSheet) {
      drawRgbaToCanvas(sheetCanvasRef.current, currentSheet.image);
    }
  }, [currentSheet]);

  const getNormPt = (e: React.PointerEvent) => {
    const rect = srcFrameRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return null;
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height))
    };
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    const pt = getNormPt(e);
    if (!pt) return;
    try {
      (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    } catch {
      // Ignore non-active pointer capture cleanly
    }
    setDraftRect({ x0: pt.x, y0: pt.y, x1: pt.x, y1: pt.y });
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!draftRect) return;
    const pt = getNormPt(e);
    if (!pt) return;
    setDraftRect({ ...draftRect, x1: pt.x, y1: pt.y });
  };

  const handlePointerUp = () => {
    if (!draftRect) return;
    const x = Math.min(draftRect.x0, draftRect.x1);
    const y = Math.min(draftRect.y0, draftRect.y1);
    const w = Math.abs(draftRect.x1 - draftRect.x0);
    const h = Math.abs(draftRect.y1 - draftRect.y0);
    setDraftRect(null);

    if (w >= 0.04 && h >= 0.03) {
      onAddCrop({
        id: `crop-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        pageId: activePageId,
        x,
        y,
        width: w,
        height: h
      });
    }
  };

  const activePageCrops = crops
    .map((crop, globalIndex) => ({ crop, globalIndex }))
    .filter((entry) => entry.crop.pageId === activePageId);

  return (
    <>
      <div className="stage-toolbar composer-toolbar">
        <div className="toolbar-group">
          <button
            type="button"
            className="secondary-btn"
            style={{ height: 28, padding: '0 8px' }}
            onClick={onAutoSampleCrops}
          >
            <Sparkles size={12} />
            <span>{t.composerAutoSampleCrops}</span>
          </button>
          <button
            type="button"
            className="icon-btn"
            style={{ height: 28, padding: '0 8px', whiteSpace: 'nowrap' }}
            disabled={crops.length === 0}
            onClick={onClearCrops}
          >
            <Trash2 size={12} />
            <span>{t.composerClearCrops}</span>
          </button>

          <div className="segmented" aria-label={t.composerPaperSize} data-testid="paper-size-selector">
            {(['A4', 'B5', '16K'] as PaperSizePreset[]).map((sz) => (
              <button
                key={sz}
                type="button"
                className={`seg-btn mono ${composerOpts.paperSize === sz ? 'active' : ''}`}
                onClick={() => onComposerOptsChange({ paperSize: sz })}
                data-testid={`paper-size-${sz.toLowerCase()}`}
              >
                {sz}
              </button>
            ))}
          </div>

          <div className="segmented">
            <button
              type="button"
              className={`seg-btn ${composerOpts.columns === 1 ? 'active' : ''}`}
              onClick={() => onComposerOptsChange({ columns: 1 })}
            >
              {t.composerCol1}
            </button>
            <button
              type="button"
              className={`seg-btn ${composerOpts.columns === 2 ? 'active' : ''}`}
              onClick={() => onComposerOptsChange({ columns: 2 })}
            >
              {t.composerCol2}
            </button>
          </div>
        </div>

        <div className="toolbar-group">
          <button
            type="button"
            className="secondary-btn"
            style={{ height: 28, padding: '0 9px' }}
            disabled={!currentSheet}
            onClick={() => currentSheet && onExportWorksheetPng(currentSheet)}
            data-testid="worksheet-png"
          >
            <Download size={12} />
            <span>{t.composerExportPng}</span>
          </button>
          <button
            type="button"
            className="primary-cta"
            style={{ height: 28, padding: '0 10px' }}
            disabled={crops.length === 0}
            onClick={() => onExportWorksheetPdf(composedSheets)}
            data-testid="worksheet-pdf"
          >
            <FileDown size={13} />
            <span>{t.composerExportPdf}</span>
          </button>
        </div>
      </div>

      <div className="composer-practice-bar" data-testid="practice-sheet-options">
        <div className="composer-practice-group">
          <span className="composer-practice-label">{t.composerAnswerGap}</span>
          <div className="segmented">
            {([0, 0.3, 0.5] as AnswerSpaceRatio[]).map((ratio) => (
              <button
                key={ratio}
                type="button"
                className={`seg-btn mono ${composerOpts.answerSpaceRatio === ratio ? 'active' : ''}`}
                onClick={() => onComposerOptsChange({ answerSpaceRatio: ratio })}
                data-testid={`answer-space-${Math.round(ratio * 100)}`}
              >
                {Math.round(ratio * 100)}%
              </button>
            ))}
          </div>
          {composerOpts.answerSpaceRatio > 0 && (
            <>
              <div className="segmented">
                {(['blank', 'dot-grid', 'ruled'] as const).map(style => (
                  <button
                    key={style}
                    type="button"
                    className={`seg-btn ${composerOpts.answerSpaceStyle === style ? 'active' : ''}`}
                    aria-pressed={composerOpts.answerSpaceStyle === style}
                    onClick={() => onComposerOptsChange({
                      answerSpaceStyle: style,
                      answerSpacingMm: style === 'dot-grid' ? 5 : 8
                    })}
                    data-testid={`answer-style-${style}`}
                  >
                    {style === 'blank' ? t.composerAnswerBlank : style === 'dot-grid' ? t.composerDots : t.composerAnswerLined}
                  </button>
                ))}
              </div>
              {composerOpts.answerSpaceStyle !== 'blank' && (
                <label className="answer-spacing">
                  {t.composerSpacing}
                  <select data-testid="answer-spacing" value={composerOpts.answerSpacingMm}
                    onChange={e => onComposerOptsChange({ answerSpacingMm: Number(e.currentTarget.value) })}>
                    {Array.from({ length: 11 }, (_, i) => i + 2).map(mm =>
                      <option key={mm} value={mm}>{mm} mm</option>
                    )}
                  </select>
                </label>
              )}
            </>
          )}

          <div className="segmented">
            <button
              type="button"
              className={`seg-btn mono ${composerOpts.dpi === 150 ? 'active' : ''}`}
              onClick={() => onComposerOptsChange({ dpi: 150 })}
            >
              150 DPI
            </button>
            <button
              type="button"
              className={`seg-btn mono ${composerOpts.dpi === 300 ? 'active' : ''}`}
              onClick={() => onComposerOptsChange({ dpi: 300 })}
            >
              300 DPI
            </button>
          </div>
        </div>

        <div className="composer-practice-group">
          <label className="composer-check-label">
            <input
              type="checkbox"
              checked={composerOpts.showHeaderBar}
              onChange={(e) => onComposerOptsChange({ showHeaderBar: e.target.checked })}
              data-testid="header-bar-toggle"
            />
            <span>{t.composerHeaderBar}</span>
          </label>
          <label className="composer-check-label">
            <input
              type="checkbox"
              checked={composerOpts.showNumbers}
              onChange={(e) => onComposerOptsChange({ showNumbers: e.target.checked })}
            />
            <span>{t.composerShowNumbers}</span>
          </label>
          <input
            type="text"
            className="archival-input mono"
            style={{ width: 162, height: 24, fontSize: 11 }}
            value={composerOpts.headerTitle}
            onChange={(e) => onComposerOptsChange({ headerTitle: e.target.value })}
            placeholder={t.composerSheetTitle}
          />
        </div>
      </div>

      <div className="stage-viewport" style={{ padding: 14 }}>
        <div className="composer-stage">
          {/* Left Pane: Draw Mistake Boxes on Cleaned Page */}
          <div className="composer-pane">
            <div className="composer-pane-head">
              <span>{t.labelCleaned}</span>
              <span className="mono" style={{ color: 'var(--ink-muted)', fontSize: 11 }}>
                {t.composerCropsCount}: {crops.length}
              </span>
            </div>
            <div className="composer-pane-body" ref={srcContainerRef}>
              {activeImage && (
                <div
                  ref={srcFrameRef}
                  className="curtain-frame"
                  style={{
                    width: srcFit.w,
                    height: srcFit.h,
                    cursor: 'crosshair'
                  }}
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  onPointerCancel={() => setDraftRect(null)}
                >
                  <canvas ref={srcCanvasRef} className="curtain-canvas" />

                  {activePageCrops.map(({ crop, globalIndex }) => (
                    <div
                      key={crop.id}
                      style={{
                        position: 'absolute',
                        left: `${crop.x * 100}%`,
                        top: `${crop.y * 100}%`,
                        width: `${crop.width * 100}%`,
                        height: `${crop.height * 100}%`,
                        border: '1.5px solid #DC2626',
                        background: 'rgba(220, 38, 38, 0.08)',
                        boxSizing: 'border-box',
                        zIndex: 5
                      }}
                    >
                      <span
                        className="mono"
                        style={{
                          position: 'absolute',
                          top: -17,
                          left: -1,
                          background: '#0C0C0E',
                          color: '#FFFFFF',
                          fontSize: 10,
                          fontWeight: 700,
                          padding: '1px 5px'
                        }}
                      >
                        {String(globalIndex + 1).padStart(2, '0')}
                      </span>
                      <button
                        type="button"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          onRemoveCrop(crop.id);
                        }}
                        style={{
                          position: 'absolute',
                          top: -17,
                          right: -1,
                          width: 17,
                          height: 17,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          background: '#DC2626',
                          color: '#FFFFFF'
                        }}
                        aria-label="Remove crop"
                      >
                        <X size={11} />
                      </button>
                    </div>
                  ))}

                  {draftRect && (
                    <div
                      style={{
                        position: 'absolute',
                        left: `${Math.min(draftRect.x0, draftRect.x1) * 100}%`,
                        top: `${Math.min(draftRect.y0, draftRect.y1) * 100}%`,
                        width: `${Math.abs(draftRect.x1 - draftRect.x0) * 100}%`,
                        height: `${Math.abs(draftRect.y1 - draftRect.y0) * 100}%`,
                        border: '1.5px dashed #DC2626',
                        background: 'rgba(220, 38, 38, 0.14)',
                        pointerEvents: 'none',
                        zIndex: 6
                      }}
                    />
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Right Pane: Live Paginated A4 / B5 / 16K Printable Worksheet */}
          <div className="composer-pane">
            <div className="composer-pane-head">
              <span className="mono">
                {composerOpts.paperSize} · {composerOpts.dpi} DPI
                {composerOpts.answerSpaceRatio > 0
                  ? ` · +${Math.round(composerOpts.answerSpaceRatio * 100)}%`
                  : ''}
              </span>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                {composedSheets.length > 1 && (
                  <>
                    <button
                      type="button"
                      className="mini-icon-btn"
                      disabled={safeSheetIdx === 0}
                      onClick={() => setSheetPageIdx((i) => Math.max(0, i - 1))}
                    >
                      <ChevronLeft size={13} />
                    </button>
                    <span className="mono" style={{ fontSize: 11 }}>
                      {t.composerPageOf
                        .replace('{cur}', String(safeSheetIdx + 1))
                        .replace('{total}', String(composedSheets.length))}
                    </span>
                    <button
                      type="button"
                      className="mini-icon-btn"
                      disabled={safeSheetIdx >= composedSheets.length - 1}
                      onClick={() =>
                        setSheetPageIdx((i) =>
                          Math.min(composedSheets.length - 1, i + 1)
                        )
                      }
                    >
                      <ChevronRight size={13} />
                    </button>
                  </>
                )}
              </div>
            </div>
            <div className="composer-pane-body" ref={previewContainerRef}>
              {currentSheet ? (
                <div
                  className="curtain-frame"
                  style={{ width: sheetFit.w, height: sheetFit.h }}
                >
                  <canvas ref={sheetCanvasRef} className="curtain-canvas" data-testid="worksheet-preview" />
                </div>
              ) : (
                <div
                  style={{
                    maxWidth: 260,
                    textAlign: 'center',
                    color: 'var(--ink-muted)',
                    fontSize: 12.5,
                    lineHeight: 1.6
                  }}
                >
                  {t.composerEmptyPreview}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </>
  );
};
