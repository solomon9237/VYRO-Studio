/**
 * Lets background work, such as making pictures for the timeline, stand aside while
 * someone is playing or editing. Phones have few video decoders and little to spare.
 */
const REST_MS = 1200;
const CHECK_MS = 200;

let busyUntil = 0;

export function markBusy(): void {
  busyUntil = performance.now() + REST_MS;
}

export async function whenIdle(): Promise<void> {
  while (performance.now() < busyUntil) await new Promise((resolve) => setTimeout(resolve, CHECK_MS));
}
