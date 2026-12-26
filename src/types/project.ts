/**
 * The saved project document. Everything here is plain JSON: no File objects,
 * no DOM nodes, no object URLs. Media files are referenced by id only.
 *
 * All times are whole "ticks" (see core/time.ts), never floating-point seconds.
 */
export const SCHEMA_VERSION = 3;

export type AspectId = '9:16' | '16:9' | '1:1' | '4:5' | 'custom';
export type FrameRate = 24 | 25 | 30 | 60;
export type TrackKind = 'text' | 'overlay' | 'video' | 'audio';
export type MediaKind = 'video' | 'image' | 'audio';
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
  /** Affects the picture only. */
  hidden: boolean;
  /** Affects the sound only. */
  muted: boolean;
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
}

interface VisualClip extends ClipBase {
  transform: Transform;
}

export interface TextClip extends VisualClip {
  kind: 'text';
  text: string;
  /** Size in pixels on a canvas whose shorter side is 1080. */
  fontSize: number;
  color: string;
  bold: boolean;
  italic: boolean;
  align: TextAlign;
}

/** Amounts cut from each side, as a fraction of the picture. */
export interface Crop {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** Each from -100 to 100. Zero leaves the picture as it was filmed. */
export interface ColorAdjust {
  brightness: number;
  contrast: number;
  saturation: number;
}

interface PictureClip extends VisualClip {
  mediaId: string;
  crop: Crop;
  color: ColorAdjust;
}

/** A clip that plays part of a file, from sourceStart for duration × speed. */
interface TimedSource {
  mediaId: string;
  sourceStart: number;
  /** 1 is normal, 2 is twice as fast. */
  speed: number;
  /** 1 is the original level, up to 2. */
  volume: number;
  fadeIn: number;
  fadeOut: number;
}

export interface VideoClip extends PictureClip, TimedSource {
  kind: 'video';
  /** Plays the same part of the file backwards, without sound. */
  reversed: boolean;
}

export interface ImageClip extends PictureClip {
  kind: 'image';
}

/** Its file can also be a video, when the sound was separated from the picture. */
export interface AudioClip extends ClipBase, TimedSource {
  kind: 'audio';
}

export type MediaClip = VideoClip | ImageClip | AudioClip;
export type Clip = TextClip | MediaClip;

/** Facts about an imported file. The file itself is stored separately under the same id. */
export interface MediaAsset {
  id: string;
  kind: MediaKind;
  name: string;
  size: number;
  /** Length in ticks. Zero for images. */
  duration: number;
  /** Zero for audio. */
  width: number;
  height: number;
}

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
  media: MediaAsset[];
}
