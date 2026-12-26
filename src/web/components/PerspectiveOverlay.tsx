import React, { useEffect, useRef, useState } from 'react';
import { Check, RotateCcw, Scan, Undo2 } from 'lucide-react';
import { AspectPreset, QuadPoints, RGBAImage } from '../../engine/types.js';
import { QuadDetectionResult } from '../../engine/quad-detect.js';
import { drawRgbaToCanvas } from '../canvasUtils.js';
import { Translations } from '../i18n.js';

interface PerspectiveOverlayProps {
  t: Translations;
  rawImage: RGBAImage;
  quad: QuadPoints;
  quadDetection: QuadDetectionResult | null;
  aspectPreset: AspectPreset;
  hasAppliedUnwarp: boolean;
  onQuadChange: (quad: QuadPoints) => void;
  onAspectChange: (aspect: AspectPreset) => void;
  onAutoDetect: () => void;
  onResetCorners: () => void;
  onApplyUnwarp: () => void;
  onRevertUnwarp: () => void;
}

const CORNER_LABELS = ['TL', 'TR', 'BR', 'BL'] as const;

export const PerspectiveOverlay: React.FC<PerspectiveOverlayProps> = ({
  t,
  rawImage,
  quad,
  quadDetection,
  aspectPreset,
  hasAppliedUnwarp,
  onQuadChange,
  onAspectChange,
  onAutoDetect,
  onResetCorners,
  onApplyUnwarp,
  onRevertUnwarp
}) => {
  const vpRef = useRef<HTMLDivElement | null>(null);
  const frameRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [fitDims, setFitDims] = useState<{ w: number; h: number }>({ w: 540, h: 760 });
  const [dragIdx, setDragIdx] = useState<number | null>(null);

  useEffect(() => {
    const updateFit = () => {
      const vp = vpRef.current;
      if (!vp || vp.clientWidth === 0 || vp.clientHeight === 0) return;
      const isCompact = vp.clientWidth <= 500;
      const availW = Math.max(200, vp.clientWidth - (isCompact ? 32 : 64));
      const availH = Math.max(200, vp.clientHeight - (isCompact ? 32 : 56));
      const scale = Math.min(availW / rawImage.width, availH / rawImage.height);
      setFitDims({
        w: Math.round(rawImage.width * scale),
        h: Math.round(rawImage.height * scale)
      });
    };
    updateFit();
    const ro = new ResizeObserver(updateFit);
    if (vpRef.current) ro.observe(vpRef.current);
    return () => ro.disconnect();
  }, [rawImage.width, rawImage.height]);

  useEffect(() => {
    if (canvasRef.current) {
      drawRgbaToCanvas(canvasRef.current, rawImage);
    }
  }, [rawImage]);

  const toDisp = (p: { x: number; y: number }) => ({
    x: (p.x / Math.max(1, rawImage.width - 1)) * fitDims.w,
    y: (p.y / Math.max(1, rawImage.height - 1)) * fitDims.h
  });

  const handlePointerMove = (e: React.PointerEvent) => {
    if (dragIdx === null) return;
    const rect = frameRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return;
    const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    const next: QuadPoints = [
      { ...quad[0] },
      { ...quad[1] },
      { ...quad[2] },
      { ...quad[3] }
    ];
    next[dragIdx] = {
      x: Math.round(nx * (rawImage.width - 1)),
      y: Math.round(ny * (rawImage.height - 1))
    };
    onQuadChange(next);
  };

  const dispPts = quad.map(toDisp);
  const polyString = dispPts.map((p) => `${p.x},${p.y}`).join(' ');

  // Rule-of-thirds interior perspective grid lines
  const lerp = (a: { x: number; y: number }, b: { x: number; y: number }, u: number) => ({
    x: a.x + (b.x - a.x) * u,
    y: a.y + (b.y - a.y) * u
  });
  const gridLines: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
  for (const frac of [1 / 3, 2 / 3]) {
    const top = lerp(dispPts[0], dispPts[1], frac);
    const bot = lerp(dispPts[3], dispPts[2], frac);
    gridLines.push({ x1: top.x, y1: top.y, x2: bot.x, y2: bot.y });
    const left = lerp(dispPts[0], dispPts[3], frac);
    const right = lerp(dispPts[1], dispPts[2], frac);
    gridLines.push({ x1: left.x, y1: left.y, x2: right.x, y2: right.y });
  }

  return (
    <>
      <div className="stage-toolbar">
        <div className="toolbar-group">
          <button
            type="button"
            className="secondary-btn"
            style={{ height: 28 }}
            onClick={onAutoDetect}
            data-testid="auto-detect-corners-btn"
          >
            <Scan size={13} />
            <span>{t.perspAutoDetect}</span>
          </button>
          <button
            type="button"
            className="icon-btn"
            style={{ height: 28 }}
            onClick={onResetCorners}
          >
            <RotateCcw size={12} />
            <span>{t.perspReset}</span>
          </button>

          <div className="segmented">
            {(
              [
                ['auto', t.aspectAuto],
                ['a4-portrait', t.aspectA4P],
                ['a4-landscape', t.aspectA4L],
                ['letter', t.aspectLetter]
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                className={`seg-btn ${aspectPreset === val ? 'active' : ''}`}
                onClick={() => onAspectChange(val)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="toolbar-group">
          {hasAppliedUnwarp && (
            <button
              type="button"
              className="secondary-btn"
              style={{ height: 28 }}
              onClick={onRevertUnwarp}
            >
              <Undo2 size={12} />
              <span>{t.perspRevert}</span>
            </button>
          )}
          <button
            type="button"
            className="primary-cta"
            style={{ height: 28 }}
            onClick={onApplyUnwarp}
          >
            <Check size={13} />
            <span>{t.perspApply}</span>
          </button>
        </div>
      </div>

      <div
        style={{
          padding: '6px 14px',
          fontSize: 11.5,
          color: 'var(--ink-secondary)',
          background: 'var(--surface)',
          borderBottom: '1px solid var(--hairline)',
          display: 'flex',
          flexWrap: 'wrap',
          gap: 6,
          justifyContent: 'space-between',
          alignItems: 'center'
        }}
      >
        <span>{t.perspHint}</span>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
          {quadDetection && (
            <span className="quad-badge mono">
              {quadDetection.method === 'sobel-contour'
                ? t.perspMethodSobel
                : quadDetection.method === 'luminance-contour'
                  ? t.perspMethodLum
                  : t.perspMethodFull}
              {quadDetection.confidence > 0 &&
                ` · ${Math.round(quadDetection.confidence * 100)}%`}
            </span>
          )}
          <span className="mono" style={{ fontSize: 11, color: 'var(--ink-muted)' }}>
            TL({quad[0].x},{quad[0].y}) · BR({quad[2].x},{quad[2].y})
          </span>
        </div>
      </div>

      <div
        className="stage-viewport"
        ref={vpRef}
        onPointerMove={handlePointerMove}
        onPointerUp={() => setDragIdx(null)}
        onPointerCancel={() => setDragIdx(null)}
      >
        <div
          ref={frameRef}
          className="curtain-frame"
          style={{ width: fitDims.w, height: fitDims.h, overflow: 'visible' }}
        >
          <canvas ref={canvasRef} className="curtain-canvas" />
          <svg className="perspective-svg" viewBox={`0 0 ${fitDims.w} ${fitDims.h}`}>
            {/* Dim mask outside selected quad */}
            <defs>
              <mask id="cleanscan-quad-hole">
                <rect x="0" y="0" width={fitDims.w} height={fitDims.h} fill="white" />
                <polygon points={polyString} fill="black" />
              </mask>
            </defs>
            <rect
              x="0"
              y="0"
              width={fitDims.w}
              height={fitDims.h}
              fill="rgba(9, 9, 11, 0.42)"
              mask="url(#cleanscan-quad-hole)"
            />

            {/* Rule-of-thirds perspective guides */}
            {gridLines.map((ln, idx) => (
              <line
                key={idx}
                x1={ln.x1}
                y1={ln.y1}
                x2={ln.x2}
                y2={ln.y2}
                stroke="rgba(255, 255, 255, 0.52)"
                strokeWidth="1"
                strokeDasharray="4 4"
              />
            ))}

            {/* Crisp Archival Vermilion boundary polygon */}
            <polygon
              points={polyString}
              fill="none"
              stroke="#DC2626"
              strokeWidth="2"
            />

            {/* 4 Draggable Vermilion Corner Handles */}
            {dispPts.map((pt, idx) => (
              <g
                key={idx}
                className="corner-handle"
                transform={`translate(${pt.x}, ${pt.y})`}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  try {
                    (e.currentTarget as unknown as HTMLElement).setPointerCapture?.(e.pointerId);
                  } catch {
                    // Ignore non-active pointer capture cleanly
                  }
                  setDragIdx(idx);
                }}
              >
                <circle r="15" fill="rgba(220, 38, 38, 0.16)" />
                <circle r="7.5" fill="#DC2626" stroke="#FFFFFF" strokeWidth="2" />
                <text
                  x={idx === 0 || idx === 3 ? -12 : 12}
                  y={idx < 2 ? -12 : 18}
                  textAnchor={idx === 0 || idx === 3 ? 'end' : 'start'}
                  fill="#FFFFFF"
                  stroke="#0C0C0E"
                  strokeWidth="2.5"
                  paintOrder="stroke"
                  fontSize="10.5"
                  fontWeight="700"
                  fontFamily="ui-monospace, monospace"
                >
                  {CORNER_LABELS[idx]}
                </text>
              </g>
            ))}
          </svg>
        </div>
      </div>
    </>
  );
};
