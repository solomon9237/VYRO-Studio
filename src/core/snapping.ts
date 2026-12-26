import type { Project } from '../types/project.ts';

/** Places worth lining up with: the start, the playhead, and the edges of every other clip. */
export function snapTargets(project: Project, playhead: number, ignoreClipId: string | null): number[] {
  const edges = project.clips
    .filter((clip) => clip.id !== ignoreClipId)
    .flatMap((clip) => [clip.start, clip.start + clip.duration]);
  return [0, playhead, ...edges];
}

/** The smallest shift that lines up any of these edges with a target, or no shift when none is close. */
export function snap(edges: number[], targets: number[], threshold: number): { shift: number; at: number | null } {
  let best: { shift: number; at: number | null } = { shift: 0, at: null };
  let distance = threshold;
  for (const edge of edges) {
    for (const target of targets) {
      const gap = Math.abs(target - edge);
      if (gap > distance || (gap === distance && best.at !== null)) continue;
      best = { shift: target - edge, at: target };
      distance = gap;
    }
  }
  return best;
}
