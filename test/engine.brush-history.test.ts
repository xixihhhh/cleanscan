import { describe, expect, it } from 'vitest';
import {
  BrushStroke,
  canRedoBrush,
  canUndoBrush,
  clearBrushHistory,
  createBrushHistory,
  pushBrushStroke,
  redoBrushStroke,
  undoBrushStroke
} from '../src/engine/index.js';

const strokeA: BrushStroke = {
  id: 's1',
  mode: 'erase',
  radius: 0.03,
  points: [{ x: 0.2, y: 0.2 }, { x: 0.3, y: 0.25 }]
};

const strokeB: BrushStroke = {
  id: 's2',
  mode: 'seal-keep',
  radius: 0.04,
  points: [{ x: 0.6, y: 0.7 }]
};

const strokeC: BrushStroke = {
  id: 's3',
  mode: 'erase',
  radius: 0.02,
  points: [{ x: 0.5, y: 0.5 }]
};

describe('Manual Brush Undo / Redo History Stack (src/engine/brush-history.ts)', () => {
  it('tracks push, undo, and redo deterministically without mutating prior snapshots', () => {
    const h0 = createBrushHistory();
    expect(canUndoBrush(h0)).toBe(false);
    expect(canRedoBrush(h0)).toBe(false);

    const h1 = pushBrushStroke(h0, strokeA);
    const h2 = pushBrushStroke(h1, strokeB);
    expect(h2.strokes.map((s) => s.id)).toEqual(['s1', 's2']);
    expect(canUndoBrush(h2)).toBe(true);
    expect(canRedoBrush(h2)).toBe(false);

    const hUndo1 = undoBrushStroke(h2);
    expect(hUndo1.strokes.map((s) => s.id)).toEqual(['s1']);
    expect(hUndo1.redoStack.map((s) => s.id)).toEqual(['s2']);
    expect(canRedoBrush(hUndo1)).toBe(true);

    const hUndo2 = undoBrushStroke(hUndo1);
    expect(hUndo2.strokes).toEqual([]);
    expect(hUndo2.redoStack.map((s) => s.id)).toEqual(['s2', 's1']);
    expect(canUndoBrush(hUndo2)).toBe(false);

    const hRedo1 = redoBrushStroke(hUndo2);
    expect(hRedo1.strokes.map((s) => s.id)).toEqual(['s1']);
    expect(hRedo1.redoStack.map((s) => s.id)).toEqual(['s2']);

    const hRedo2 = redoBrushStroke(hRedo1);
    expect(hRedo2.strokes.map((s) => s.id)).toEqual(['s1', 's2']);
    expect(canRedoBrush(hRedo2)).toBe(false);
  });

  it('clears the redo branch when a new stroke is painted after undo', () => {
    let h = createBrushHistory([strokeA, strokeB]);
    h = undoBrushStroke(h);
    expect(canRedoBrush(h)).toBe(true);

    h = pushBrushStroke(h, strokeC);
    expect(h.strokes.map((s) => s.id)).toEqual(['s1', 's3']);
    expect(h.redoStack).toEqual([]);
    expect(canRedoBrush(h)).toBe(false);
  });

  it('handles no-op undo/redo on empty stacks and full clear cleanly', () => {
    const empty = createBrushHistory();
    expect(undoBrushStroke(empty)).toBe(empty);
    expect(redoBrushStroke(empty)).toBe(empty);

    const filled = undoBrushStroke(createBrushHistory([strokeA, strokeB]));
    const cleared = clearBrushHistory();
    expect(filled.strokes.length).toBe(1);
    expect(cleared.strokes).toEqual([]);
    expect(cleared.redoStack).toEqual([]);
  });
});
