/**
 * Sends a media element through Web Audio so its level can be controlled.
 * iPhones ignore an element's own volume, and only this can go above 100%.
 */
export interface Output {
  setGain: (level: number) => void;
  /** Fades to nothing within `FADE_MS`, because sound that stops at once makes a click. */
  silence: () => void;
}

/** Long enough to hide steps between frames, short enough to follow a fade. */
const SMOOTHING_S = 0.015;
const SILENCE_S = 0.008;
export const FADE_MS = 45;

let context: AudioContext | null = null;

/** Must be called from a tap. Phones also suspend sound after calls and alarms, so this runs on every play. */
export function resumeSound(): void {
  try {
    context ??= new AudioContext();
    // Lets iPhones play with the ring switch on silent, as other video apps do.
    const session = (navigator as { audioSession?: { type: string } }).audioSession;
    if (session) session.type = 'playback';
    if (context.state !== 'running') void context.resume().catch(() => undefined);
  } catch (error) {
    console.error('Web Audio is not available', error);
  }
}

/** An element can be connected only once, so the result must be kept with it. */
export function connectSound(element: HTMLMediaElement): Output {
  if (context) {
    try {
      const { currentTime, destination } = context;
      const gain = context.createGain();
      gain.gain.setValueAtTime(0, currentTime);
      context.createMediaElementSource(element).connect(gain).connect(destination);
      const audio = context;
      let last = -1;
      const setLevel = (level: number, smoothing: number) => {
        if (level === last) return;
        last = level;
        gain.gain.setTargetAtTime(level, audio.currentTime, smoothing);
      };
      return { setGain: (level) => setLevel(level, SMOOTHING_S), silence: () => setLevel(0, SILENCE_S) };
    } catch (error) {
      console.error('Sound could not be connected', error);
    }
  }
  return { setGain: (level) => { element.volume = Math.min(1, level); }, silence: () => { element.volume = 0; } };
}
