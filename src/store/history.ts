/** Undo history. Projects are immutable and share structure, so keeping old ones is cheap. */
export interface History<T> {
  past: T[];
  present: T;
  future: T[];
  /** Identifies a continuous gesture, such as one slider drag. */
  gesture: string | null;
  gestureAt: number;
}

const LIMIT = 100;
const GESTURE_WINDOW_MS = 700;

export const startHistory = <T>(present: T): History<T> => ({ past: [], present, future: [], gesture: null, gestureAt: 0 });

/** Records a change. Rapid changes with the same gesture name become a single undo step. */
export function record<T>(history: History<T>, next: T, gesture: string | null, now: number, window = GESTURE_WINDOW_MS): History<T> {
  if (next === history.present) return history;
  const continues = gesture !== null && gesture === history.gesture && now - history.gestureAt < window;
  return {
    past: continues ? history.past : [...history.past, history.present].slice(-LIMIT),
    present: next,
    future: [],
    gesture,
    gestureAt: now,
  };
}

/** Ends a drag. One that finished where it began leaves nothing to undo. */
export function closeGesture<T>(history: History<T>): History<T> {
  const past = history.past.at(-1) === history.present ? history.past.slice(0, -1) : history.past;
  return { ...history, past, gesture: null, gestureAt: 0 };
}

export function undo<T>(history: History<T>): History<T> {
  const previous = history.past.at(-1);
  if (previous === undefined) return history;
  return { past: history.past.slice(0, -1), present: previous, future: [history.present, ...history.future], gesture: null, gestureAt: 0 };
}

export function redo<T>(history: History<T>): History<T> {
  const [next, ...rest] = history.future;
  if (next === undefined) return history;
  return { past: [...history.past, history.present], present: next, future: rest, gesture: null, gestureAt: 0 };
}

/** Applies a change to every step, for things undo should not take back, such as importing a file. */
export function amend<T>(history: History<T>, change: (value: T) => T): History<T> {
  return { ...history, past: history.past.map(change), present: change(history.present), future: history.future.map(change) };
}
