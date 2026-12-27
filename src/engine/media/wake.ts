/**
 * iPhones often load only the facts about a video, and hold back its pictures until it
 * plays. Playing it for a moment without sound makes them arrive.
 */
const NATURAL_MS = 700;
const WAKE_MS = 3000;

export const hasPicture = (video: HTMLVideoElement): boolean => video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA;

/** Waits for one of these events, or until the time is up. Never fails. */
export function oneOf(element: HTMLMediaElement, events: string[], ms: number): Promise<void> {
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      for (const event of events) element.removeEventListener(event, done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    for (const event of events) element.addEventListener(event, done);
  });
}

/** True once the video has a picture to draw. The video must be silent and its length known. `isTaken` says that it is really playing by now. */
export async function wake(video: HTMLVideoElement, naturalMs = NATURAL_MS, isTaken = () => false): Promise<boolean> {
  if (!hasPicture(video) && naturalMs > 0) await oneOf(video, ['loadeddata', 'canplay', 'error'], naturalMs);
  if (hasPicture(video) || video.error) return hasPicture(video);
  const shown = oneOf(video, ['loadeddata', 'canplay', 'timeupdate', 'error'], WAKE_MS);
  // Refused in Low Power Mode, so there is nothing to wait for. The picture may still come by moving through the video.
  const refused = new Promise<void>((resolve) => { video.play().catch(() => resolve()); });
  await Promise.race([shown, refused]);
  if (!isTaken()) video.pause();
  return hasPicture(video);
}

/** Moves a paused video and waits for the picture there. */
export async function showAt(video: HTMLVideoElement, seconds: number, ms: number): Promise<boolean> {
  const moved = oneOf(video, ['seeked', 'error'], ms);
  video.currentTime = seconds;
  await moved;
  if (!hasPicture(video)) await oneOf(video, ['loadeddata', 'canplay', 'error'], 1000);
  return hasPicture(video) && !video.seeking;
}

/** Opens a video for reading pictures from it. */
export async function openVideo(video: HTMLVideoElement, url: string, ms: number): Promise<void> {
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  const known = oneOf(video, ['loadedmetadata', 'error'], ms);
  video.src = url;
  video.load();
  await known;
  if (video.error || video.readyState < HTMLMediaElement.HAVE_METADATA) throw new Error('A video could not be read.');
  await wake(video);
}
