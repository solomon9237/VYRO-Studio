/**
 * The saved project document. Everything here is plain JSON: no File objects,
 * no DOM nodes, no object URLs. Media files are referenced by id only.
 *
 * All times are whole "ticks" (see core/time.ts), never floating-point seconds.
 */
export const SCHEMA_VERSION = 1;

export type AspectId = '9:16' | '16:9' | '1:1' | '4:5' | 'custom';
export type FrameRate = 24 | 25 | 30 | 60;
export type TrackKind = 'text' | 'overlay' | 'video' | 'audio';
export type TextAlign = 'left' | 'center' | 'right';

export interface CanvasSettings {
  aspect: AspectId;
  width: number;
  height: number;
  background: string;
}

export interface Track {
  id: string;
  kind: TrackKind;
  name: string;
  hidden: boolean;
  locked: boolean;
}

/** x and y are offsets from the centre, as a fraction of canvas width and height. */
export interface Transform {
  x: number;
  y: number;
  scale: number;
  rotation: number;
  opacity: number;
}

interface ClipBase {
  id: string;
  trackId: string;
  start: number;
  duration: number;
  transform: Transform;
}

export interface TextClip extends ClipBase {
  kind: 'text';
  text: string;
  /** Size in pixels on a canvas whose shorter side is 1080. */
  fontSize: number;
  color: string;
  bold: boolean;
  italic: boolean;
  align: TextAlign;
}

/** Later phases add video, image and audio clips to this union. */
export type Clip = TextClip;

export interface Project {
  schemaVersion: number;
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  frameRate: FrameRate;
  canvas: CanvasSettings;
  /** First track is drawn in front. */
  tracks: Track[];
  clips: Clip[];
}
