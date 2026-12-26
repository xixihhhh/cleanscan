import React, { useEffect, useRef, useState } from 'react';
import {
  Eraser,
  MoveHorizontal,
  Paintbrush,
  RotateCcw,
  RotateCw,
  ShieldCheck,
  Trash2,
  ZoomIn,
  ZoomOut
} from 'lucide-react';
import { BrushStroke, Point2D, RGBAImage, SealRegion } from '../../engine/types.js';
import { drawRgbaToCanvas } from '../canvasUtils.js';
import { Translations } from '../i18n.js';

export type CompareViewMode = 'split' | 'side-by-side' | 'cleaned' | 'original';
export type ActiveBrushMode = 'none' | 'seal-keep' | 'erase' | 'restore';

interface CurtainViewerProps {
  t: Translations;
  original: RGBAImage;
  cleaned: RGBAImage;
  sealRegions: SealRegion[];
  splitPos: number;
  onSplitPosChange: (pos: number) => void;
  viewMode: CompareViewMode;
  onViewModeChange: (mode: CompareViewMode) => void;
  brushMode: ActiveBrushMode;
  onBrushModeChange: (mode: ActiveBrushMode) => void;
  brushRadius: number;
  onBrushRadiusChange: (r: number) => void;
  brushStrokesCount: number;
  canRedoBrush: boolean;
  onAddBrushStroke: (stroke: BrushStroke) => void;
  onUndoBrush: () => void;
  onRedoBrush: () => void;
  onClearBrush: () => void;
  holdingOriginalPeek: boolean;
}

export const CurtainViewer: React.FC<CurtainViewerProps> = ({
  t,
  original,
  cleaned,
  sealRegions,
  splitPos,
  onSplitPosChange,
  viewMode,
  onViewModeChange,
  brushMode,
  onBrushModeChange,
  brushRadius,
  onBrushRadiusChange,
  brushStrokesCount,
  canRedoBrush,
  onAddBrushStroke,
  onUndoBrush,
  onRedoBrush,
  onClearBrush,
  holdingOriginalPeek
}) => {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const frameRef = useRef<HTMLDivElement | null>(null);
  const origCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const cleanCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const sideOrigRef = useRef<HTMLCanvasElement | null>(null);
  const sideCleanRef = useRef<HTMLCanvasElement | null>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const [zoom, setZoom] = useState<number>(1);
  const [fitDims, setFitDims] = useState<{ w: number; h: number }>({ w: 560, h: 790 });
  const [draggingSplit, setDraggingSplit] = useState(false);
  const [hoverPoint, setHoverPoint] = useState<Point2D | null>(null);
  const activeStrokeRef = useRef<Point2D[] | null>(null);

  // Measure viewport to fit sheet crisply inside the lightbox frame
  useEffect(() => {
    const updateFit = () => {
      const vp = viewportRef.current;
      if (!vp || vp.clientWidth === 0 || vp.clientHeight === 0) return;
      const isCompact = vp.clientWidth <= 500;
      const padX = isCompact ? 20 : 48;
      const padY = isCompact ? 20 : 44;
      const availW = Math.max(200, vp.clientWidth - padX);
      const availH = Math.max(200, vp.clientHeight - padY);
      const scale = Math.min(availW / cleaned.width, availH / cleaned.height);
      setFitDims({
        w: Math.round(cleaned.width * scale),
        h: Math.round(cleaned.height * scale)
      });
    };
    updateFit();
    const ro = new ResizeObserver(updateFit);
    if (viewportRef.current) ro.observe(viewportRef.current);
    return () => ro.disconnect();
  }, [cleaned.width, cleaned.height]);

  // Paint main canvases whenever image data changes
  useEffect(() => {
    if (origCanvasRef.current) drawRgbaToCanvas(origCanvasRef.current, original);
    if (cleanCanvasRef.current) drawRgbaToCanvas(cleanCanvasRef.current, cleaned);
    if (sideOrigRef.current) drawRgbaToCanvas(sideOrigRef.current, original);
    if (sideCleanRef.current) drawRgbaToCanvas(sideCleanRef.current, cleaned);
  }, [original, cleaned, viewMode]);

  const effectiveView: CompareViewMode = holdingOriginalPeek ? 'original' : viewMode;
  const dispW = Math.round(fitDims.w * zoom);
  const dispH = Math.round(fitDims.h * zoom);

  const getNormalizedPoint = (e: React.PointerEvent): Point2D | null => {
    const rect = frameRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return null;
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height))
    };
  };

  const renderLiveBrushOverlay = (pts: Point2D[]) => {
    const ov = overlayCanvasRef.current;
    if (!ov) return;
    if (ov.width !== dispW) ov.width = dispW;
    if (ov.height !== dispH) ov.height = dispH;
    const ctx = ov.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, ov.width, ov.height);
    if (pts.length === 0) return;

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(6, brushRadius * 2 * dispW);
    ctx.strokeStyle =
      brushMode === 'seal-keep'
        ? 'rgba(220, 38, 38, 0.36)'
        : brushMode === 'erase'
          ? 'rgba(255, 255, 255, 0.72)'
          : 'rgba(12, 12, 14, 0.32)';
    ctx.beginPath();
    ctx.moveTo(pts[0].x * dispW, pts[0].y * dispH);
    for (let i = 1; i < pts.length; i++) {
      ctx.lineTo(pts[i].x * dispW, pts[i].y * dispH);
    }
    ctx.stroke();
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    const pt = getNormalizedPoint(e);
    if (!pt) return;
    try {
      (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    } catch {
      // Ignore synthetic or non-active pointer capture errors cleanly
    }

    if (brushMode !== 'none') {
      activeStrokeRef.current = [pt];
      renderLiveBrushOverlay([pt]);
      return;
    }

    if (effectiveView === 'split') {
      setDraggingSplit(true);
      onSplitPosChange(pt.x);
    }
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    const pt = getNormalizedPoint(e);
    if (!pt) return;
    if (brushMode !== 'none') {
      setHoverPoint(pt);
    }

    if (activeStrokeRef.current) {
      activeStrokeRef.current.push(pt);
      renderLiveBrushOverlay(activeStrokeRef.current);
      return;
    }

    if (draggingSplit) {
      onSplitPosChange(pt.x);
    }
  };

  const handlePointerUp = () => {
    if (activeStrokeRef.current && brushMode !== 'none') {
      const pts = activeStrokeRef.current;
      activeStrokeRef.current = null;
      const ov = overlayCanvasRef.current;
      if (ov) ov.getContext('2d')?.clearRect(0, 0, ov.width, ov.height);

      onAddBrushStroke({
        id: `stroke-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        mode: brushMode,
        radius: brushRadius,
        points: pts
      });
    }
    setDraggingSplit(false);
  };

  const brushHelperText =
    brushMode === 'seal-keep'
      ? t.brushHelpSeal
      : brushMode === 'erase'
        ? t.brushHelpErase
        : brushMode === 'restore'
          ? t.brushHelpRestore
          : null;

  return (
    <>
      <div className="stage-toolbar">
        <div className="toolbar-group">
          <div className="segmented">
            <button
              type="button"
              className={`seg-btn ${viewMode === 'split' ? 'active' : ''}`}
              onClick={() => onViewModeChange('split')}
            >
              {t.viewSplit}
            </button>
            <button
              type="button"
              className={`seg-btn ${viewMode === 'side-by-side' ? 'active' : ''}`}
              onClick={() => onViewModeChange('side-by-side')}
            >
              {t.viewSideBySide}
            </button>
            <button
              type="button"
              className={`seg-btn ${viewMode === 'cleaned' ? 'active' : ''}`}
              onClick={() => onViewModeChange('cleaned')}
            >
              {t.viewCleaned}
            </button>
            <button
              type="button"
              className={`seg-btn ${viewMode === 'original' ? 'active' : ''}`}
              onClick={() => onViewModeChange('original')}
            >
              {t.viewOriginal}
            </button>
          </div>

          <div className="segmented">
            <button
              type="button"
              className={`seg-btn ${brushMode === 'none' ? 'active' : ''}`}
              onClick={() => onBrushModeChange('none')}
              title={t.brushNone}
            >
              <MoveHorizontal size={12} />
            </button>
            <button
              type="button"
              className={`seg-btn ${brushMode === 'erase' ? 'active' : ''}`}
              onClick={() => onBrushModeChange(brushMode === 'erase' ? 'none' : 'erase')}
              title={t.brushErase}
              data-testid="brush-erase-btn"
            >
              <Eraser size={12} />
              <span>{t.brushErase}</span>
            </button>
            <button
              type="button"
              className={`seg-btn brush-seal ${brushMode === 'seal-keep' ? 'active' : ''}`}
              onClick={() => onBrushModeChange(brushMode === 'seal-keep' ? 'none' : 'seal-keep')}
              title={t.brushSealKeep}
              data-testid="brush-protect-btn"
            >
              <ShieldCheck size={12} />
              <span>{t.brushSealKeep}</span>
            </button>
            <button
              type="button"
              className={`seg-btn ${brushMode === 'restore' ? 'active' : ''}`}
              onClick={() => onBrushModeChange(brushMode === 'restore' ? 'none' : 'restore')}
              title={t.brushRestore}
            >
              <Paintbrush size={12} />
            </button>
          </div>

          {brushMode !== 'none' && (
            <div className="toolbar-group" style={{ gap: 6 }}>
              <input
                type="range"
                className="archival-range"
                style={{ width: 64 }}
                min={0.01}
                max={0.07}
                step={0.005}
                value={brushRadius}
                onChange={(e) => onBrushRadiusChange(Number(e.target.value))}
                title={t.brushSize}
              />
            </div>
          )}

          {(brushStrokesCount > 0 || canRedoBrush) && (
            <div className="toolbar-group" style={{ gap: 4 }}>
              <button
                type="button"
                className="icon-btn"
                style={{ height: 26, padding: '0 7px' }}
                disabled={brushStrokesCount === 0}
                onClick={onUndoBrush}
                title={t.brushUndo}
                data-testid="brush-undo-btn"
              >
                <RotateCcw size={12} />
              </button>
              <button
                type="button"
                className="icon-btn"
                style={{ height: 26, padding: '0 7px' }}
                disabled={!canRedoBrush}
                onClick={onRedoBrush}
                title={t.brushRedo}
                data-testid="brush-redo-btn"
              >
                <RotateCw size={12} />
              </button>
              {brushStrokesCount > 0 && (
                <>
                  <span className="brush-count-badge mono">{brushStrokesCount}</span>
                  <button
                    type="button"
                    className="icon-btn"
                    style={{ height: 26, padding: '0 7px' }}
                    onClick={onClearBrush}
                    title={t.brushClear}
                  >
                    <Trash2 size={12} />
                  </button>
                </>
              )}
            </div>
          )}
        </div>

        <div className="toolbar-group">
          {viewMode === 'split' && (
            <button
              type="button"
              className="icon-btn"
              style={{ height: 26, fontSize: 11.5 }}
              onClick={() => onSplitPosChange(0.5)}
            >
              {t.resetSplit}
            </button>
          )}
          <div className="segmented">
            <button
              type="button"
              className="seg-btn"
              onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
              aria-label="Zoom out"
            >
              <ZoomOut size={12} />
            </button>
            <button
              type="button"
              className="seg-btn mono"
              onClick={() => setZoom(1)}
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              type="button"
              className="seg-btn"
              onClick={() => setZoom((z) => Math.min(2.5, Number((z + 0.25).toFixed(2))))}
              aria-label="Zoom in"
            >
              <ZoomIn size={12} />
            </button>
          </div>
        </div>
      </div>

      {brushHelperText && (
        <div
          style={{
            padding: '5px 14px',
            fontSize: 11.5,
            background: 'var(--accent-soft)',
            borderBottom: '1px solid var(--hairline)',
            color: 'var(--ink)'
          }}
        >
          {brushHelperText}
        </div>
      )}

      <div className="stage-viewport" ref={viewportRef}>
        {effectiveView === 'side-by-side' ? (
          <div className="side-by-side-wrap">
            <div
              className="side-pane"
              style={{
                width: Math.round(fitDims.w * 0.72),
                height: Math.round(fitDims.h * 0.72)
              }}
            >
              <canvas ref={sideOrigRef} className="curtain-canvas" />
              <div className="curtain-tag left">{t.labelOriginal}</div>
            </div>
            <div
              className="side-pane"
              style={{
                width: Math.round(fitDims.w * 0.72),
                height: Math.round(fitDims.h * 0.72)
              }}
            >
              <canvas ref={sideCleanRef} className="curtain-canvas" />
              <div className="curtain-tag right">{t.labelCleaned}</div>
            </div>
          </div>
        ) : (
          <div
            ref={frameRef}
            className="curtain-frame"
            style={{
              width: dispW,
              height: dispH,
              cursor:
                brushMode !== 'none'
                  ? 'crosshair'
                  : effectiveView === 'split'
                    ? 'ew-resize'
                    : 'default'
            }}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onPointerLeave={() => setHoverPoint(null)}
          >
            {/* Base layer: Cleaned archival document */}
            <canvas
              ref={cleanCanvasRef}
              className="curtain-canvas"
              style={{
                display: effectiveView === 'original' ? 'none' : 'block'
              }}
            />

            {/* Top clipped layer: Original shadowed handwritten capture */}
            <div
              className="curtain-before-clip"
              style={{
                width:
                  effectiveView === 'original'
                    ? '100%'
                    : effectiveView === 'cleaned'
                      ? '0%'
                      : `${splitPos * 100}%`
              }}
            >
              <canvas
                ref={origCanvasRef}
                style={{
                  width: dispW,
                  height: dispH,
                  display: 'block'
                }}
              />
            </div>

            {/* Subtle detected red official seal registration ring indicator on Cleaned side */}
            {effectiveView !== 'original' &&
              sealRegions.map((reg, idx) => (
                <div
                  key={idx}
                  style={{
                    position: 'absolute',
                    left: `${(reg.x / cleaned.width) * 100}%`,
                    top: `${(reg.y / cleaned.height) * 100}%`,
                    width: `${(reg.width / cleaned.width) * 100}%`,
                    height: `${(reg.height / cleaned.height) * 100}%`,
                    border: '1px dashed rgba(220, 38, 38, 0.55)',
                    borderRadius: '50%',
                    pointerEvents: 'none',
                    zIndex: 4
                  }}
                />
              ))}

            {/* Live brush preview canvas */}
            <canvas
              ref={overlayCanvasRef}
              style={{
                position: 'absolute',
                inset: 0,
                width: dispW,
                height: dispH,
                pointerEvents: 'none',
                zIndex: 7
              }}
            />

            {/* Precision circular brush cursor indicator */}
            {brushMode !== 'none' && hoverPoint && (
              <div
                style={{
                  position: 'absolute',
                  left: hoverPoint.x * dispW,
                  top: hoverPoint.y * dispH,
                  width: Math.max(10, brushRadius * 2 * dispW),
                  height: Math.max(10, brushRadius * 2 * dispW),
                  transform: 'translate(-50%, -50%)',
                  borderRadius: '50%',
                  border:
                    brushMode === 'seal-keep'
                      ? '1.5px solid #DC2626'
                      : brushMode === 'erase'
                        ? '1.5px solid #0C0C0E'
                        : '1.5px dashed #0C0C0E',
                  background:
                    brushMode === 'seal-keep'
                      ? 'rgba(220, 38, 38, 0.14)'
                      : brushMode === 'erase'
                        ? 'rgba(255, 255, 255, 0.48)'
                        : 'rgba(12, 12, 14, 0.12)',
                  pointerEvents: 'none',
                  zIndex: 8
                }}
              />
            )}

            {/* Curtain Labels & Draggable Archival Handle */}
            {effectiveView === 'split' && (
              <>
                <div className="curtain-tag left">{t.labelOriginal}</div>
                <div className="curtain-tag right">{t.labelCleaned}</div>
                <div
                  className="curtain-divider"
                  style={{ left: `${splitPos * 100}%` }}
                >
                  <div className="curtain-knob">
                    <MoveHorizontal size={15} />
                  </div>
                </div>
              </>
            )}
            {effectiveView === 'original' && (
              <div className="curtain-tag left">{t.labelOriginal}</div>
            )}
            {effectiveView === 'cleaned' && (
              <div className="curtain-tag right">{t.labelCleaned}</div>
            )}
          </div>
        )}
      </div>
    </>
  );
};
