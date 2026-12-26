import { BrushStroke } from './types.js';

export interface BrushHistoryState {
  strokes: BrushStroke[];
  redoStack: BrushStroke[];
}

export function createBrushHistory(
  initialStrokes: BrushStroke[] = []
): BrushHistoryState {
  return {
    strokes: [...initialStrokes],
    redoStack: []
  };
}

/** Push a new manual brush stroke and clear any invalidated redo branch. */
export function pushBrushStroke(
  state: BrushHistoryState,
  stroke: BrushStroke
): BrushHistoryState {
  return {
    strokes: [...state.strokes, stroke],
    redoStack: []
  };
}

/** Undo the most recent brush stroke, moving it onto the redo stack. */
export function undoBrushStroke(state: BrushHistoryState): BrushHistoryState {
  if (state.strokes.length === 0) return state;
  const popped = state.strokes[state.strokes.length - 1];
  return {
    strokes: state.strokes.slice(0, -1),
    redoStack: [...state.redoStack, popped]
  };
}

/** Redo the most recently undone brush stroke. */
export function redoBrushStroke(state: BrushHistoryState): BrushHistoryState {
  if (state.redoStack.length === 0) return state;
  const restored = state.redoStack[state.redoStack.length - 1];
  return {
    strokes: [...state.strokes, restored],
    redoStack: state.redoStack.slice(0, -1)
  };
}

/** Clear all manual brush strokes and redo history. */
export function clearBrushHistory(): BrushHistoryState {
  return { strokes: [], redoStack: [] };
}

export function canUndoBrush(state: BrushHistoryState): boolean {
  return state.strokes.length > 0;
}

export function canRedoBrush(state: BrushHistoryState): boolean {
  return state.redoStack.length > 0;
}
