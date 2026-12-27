import type { ColorAdjust, Crop, Cutout, Effects, Filter } from '../../types/project.ts';
import { FILTERS } from './filters.ts';

/**
 * Colour, filters, blur, sharpen and vignette on the graphics chip. The canvas
 * `filter` property would be simpler, but Safari does not support it.
 */
export interface Look {
  color: ColorAdjust;
  filter: Filter;
  effects: Effects;
  crop: Crop;
  cutout?: Cutout | null;
}

type Size = { width: number; height: number };

const VERTEX = `
attribute vec2 corner;
uniform float flip;
varying vec2 place;
void main() {
  place = vec2(corner.x, mix(corner.y, 1.0 - corner.y, flip));
  gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0);
}`;

/** One direction of a Gaussian blur. Run twice, across and then down. */
const BLUR = `
precision mediump float;
uniform sampler2D picture;
uniform vec2 reach;
varying vec2 place;
void main() {
  vec4 sum = vec4(0.0);
  float total = 0.0;
  for (int i = -8; i <= 8; i++) {
    float offset = float(i) / 8.0;
    float weight = exp(-3.0 * offset * offset);
    sum += texture2D(picture, clamp(place + reach * offset, 0.0, 1.0)) * weight;
    total += weight;
  }
  gl_FragColor = sum / total;
}`;

const FINISH = `
precision mediump float;
uniform sampler2D picture;
uniform vec2 texel;
uniform float sharpen;
uniform vec3 adjust;
uniform vec3 tone;
uniform vec3 shadows;
uniform vec3 highlights;
uniform float strength;
uniform float vignette;
uniform vec4 frame;
uniform float smoothing;
uniform vec2 pore;
uniform vec3 key;
uniform vec2 cut;
varying vec2 place;

float grey(vec3 color) { return dot(color, vec3(0.2126, 0.7152, 0.0722)); }

vec2 hue(vec3 color) {
  return vec2(dot(color, vec3(-0.1146, -0.3854, 0.5)), dot(color, vec3(0.5, -0.4542, -0.0458)));
}

/** Averages nearby points of a similar colour, so blemishes go and edges stay. */
vec3 soften(vec3 color) {
  vec2 tint = hue(color);
  // The lower limit takes in deep skin tones, which carry less red.
  float skin = smoothstep(0.012, 0.032, tint.y) * (1.0 - smoothstep(0.2, 0.26, tint.y)) * (1.0 - smoothstep(-0.02, 0.03, tint.x));
  if (skin <= 0.0) return color;
  vec3 sum = color;
  float total = 1.0;
  for (int i = 1; i <= 28; i++) {
    float n = float(i);
    float angle = n * 2.39996;
    vec3 near = texture2D(picture, place + pore * sqrt(n / 28.0) * vec2(cos(angle), sin(angle))).rgb;
    vec3 gap = near - color;
    float weight = exp(-dot(gap, gap) * 35.0);
    sum += near * weight;
    total += weight;
  }
  return mix(color, sum / total, skin * smoothing);
}

void main() {
  vec4 pixel = texture2D(picture, place);
  if (smoothing > 0.0) pixel.rgb = soften(pixel.rgb);
  if (sharpen > 0.0) {
    vec4 around = texture2D(picture, place + vec2(texel.x, 0.0)) + texture2D(picture, place - vec2(texel.x, 0.0))
      + texture2D(picture, place + vec2(0.0, texel.y)) + texture2D(picture, place - vec2(0.0, texel.y));
    pixel.rgb = clamp(pixel.rgb + (pixel.rgb - around.rgb * 0.25) * sharpen, 0.0, pixel.a);
  }
  vec3 color = pixel.a > 0.0 ? pixel.rgb / pixel.a : pixel.rgb;

  if (cut.y > 0.0) {
    vec3 gap = vec3((grey(color) - grey(key)) * 0.45, hue(color) - hue(key));
    float away = length(gap);
    float kept = smoothstep(cut.x, cut.x + 0.07, away);
    // Light from the background tints the edges, so colour fades there first.
    color = mix(vec3(grey(color)), color, smoothstep(cut.x, cut.x + 0.18, away));
    pixel.a *= kept;
  }
  color *= adjust.x;
  color = (color - 0.5) * adjust.y + 0.5;
  color = clamp(mix(vec3(grey(color)), color, adjust.z), 0.0, 1.0);

  vec3 styled = (color - 0.5) * tone.x + 0.5;
  styled = mix(vec3(grey(styled)), styled, tone.y);
  styled += mix(shadows, highlights, clamp(grey(styled), 0.0, 1.0));
  styled = tone.z + styled * (1.0 - tone.z);
  color = clamp(mix(color, styled, strength), 0.0, 1.0);

  vec2 centred = (place - frame.xy) / frame.zw * 2.0 - 1.0;
  color *= 1.0 - vignette * smoothstep(0.35, 1.5, length(centred));
  gl_FragColor = vec4(color * pixel.a, pixel.a);
}`;

interface Program {
  use: () => void;
  set: (name: string, ...values: number[]) => void;
}

interface Target {
  texture: WebGLTexture;
  buffer: WebGLFramebuffer;
  size: string;
}

interface Pass {
  canvas: HTMLCanvasElement;
  gl: WebGLRenderingContext;
  blur: Program;
  finish: Program;
  source: WebGLTexture;
  targets: [Target, Target];
}

let pass: Pass | null = null;

function createProgram(gl: WebGLRenderingContext, fragment: string): Program {
  const program = gl.createProgram();
  for (const [type, code] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const shader = gl.createShader(type);
    if (!shader) throw new Error('No shader');
    gl.shaderSource(shader, code);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? 'Shader failed');
    gl.attachShader(program, shader);
  }
  // The same slot in every program, so the corner data is set up only once.
  gl.bindAttribLocation(program, 0, 'corner');
  gl.linkProgram(program);
  const places = new Map<string, WebGLUniformLocation | null>();
  return {
    use: () => gl.useProgram(program),
    set: (name, ...values) => {
      if (!places.has(name)) places.set(name, gl.getUniformLocation(program, name));
      const place = places.get(name) ?? null;
      const [a = 0, b = 0, c = 0, d = 0] = values;
      if (values.length === 1) gl.uniform1f(place, a);
      else if (values.length === 2) gl.uniform2f(place, a, b);
      else if (values.length === 3) gl.uniform3f(place, a, b, c);
      else gl.uniform4f(place, a, b, c, d);
    },
  };
}

function createTexture(gl: WebGLRenderingContext): WebGLTexture {
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  for (const [name, value] of [
    [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
  ] as const) gl.texParameteri(gl.TEXTURE_2D, name, value);
  return texture;
}

function createPass(): Pass | null {
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl', { antialias: false, depth: false });
  if (!gl) return null;
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const target = (): Target => ({ texture: createTexture(gl), buffer: gl.createFramebuffer(), size: '' });
  return { canvas, gl, blur: createProgram(gl, BLUR), finish: createProgram(gl, FINISH), source: createTexture(gl), targets: [target(), target()] };
}

function drawInto({ gl }: Pass, target: Target, width: number, height: number): void {
  if (target.size !== `${width}x${height}`) {
    gl.bindTexture(gl.TEXTURE_2D, target.texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.buffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, target.texture, 0);
    target.size = `${width}x${height}`;
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, target.buffer);
  gl.viewport(0, 0, width, height);
}

/** Full blur reaches this fraction of the shorter side. */
const MAX_BLUR = 0.12;
/** How far skin smoothing looks around each point, as a fraction of the shorter side. */
const PORE = 0.012;
/** Wide blurs are worked out on a smaller picture, where they cost no more than narrow ones. */
const BLUR_STEPS = 12;

/** False on the few devices without WebGL, where filters and effects cannot be drawn. */
export function canApplyLooks(): boolean {
  pass ??= createPass();
  return pass !== null;
}

export const isPlain = ({ color, filter, effects, cutout }: Look): boolean =>
  !cutout && !effects.smooth &&
  !color.brightness && !color.contrast && !color.saturation && (filter.id === 'none' || filter.strength === 0) &&
  !effects.blur && !effects.sharpen && !effects.vignette;

/**
 * Returns the finished picture at `detail` times its size. The result is reused by the
 * next call, so draw it straight away. Falls back to the original without WebGL.
 */
export function applyLook(picture: CanvasImageSource, size: Size, detail: number, look: Look): CanvasImageSource {
  // Phones can take the graphics context away. Start again when that happens.
  if (pass?.gl.isContextLost()) pass = null;
  pass ??= createPass();
  if (!pass) return picture;
  const { canvas, gl, blur, finish, source, targets } = pass;
  const width = Math.max(1, Math.round(size.width * detail));
  const height = Math.max(1, Math.round(size.height * detail));
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  gl.bindTexture(gl.TEXTURE_2D, source);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture as TexImageSource);

  const reach = (look.effects.blur / 100) * MAX_BLUR * Math.min(width, height);
  if (reach > 0.5) {
    const shrink = Math.min(1, BLUR_STEPS / reach);
    const small = { width: Math.max(1, Math.round(width * shrink)), height: Math.max(1, Math.round(height * shrink)) };
    blur.use();
    blur.set('flip', 0);
    drawInto(pass, targets[0], small.width, small.height);
    gl.bindTexture(gl.TEXTURE_2D, source);
    blur.set('reach', reach / width, 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    drawInto(pass, targets[1], small.width, small.height);
    gl.bindTexture(gl.TEXTURE_2D, targets[0].texture);
    blur.set('reach', 0, reach / height);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindTexture(gl.TEXTURE_2D, targets[1].texture);
  }

  const { color, crop, effects, filter } = look;
  const style = FILTERS[filter.id];
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.viewport(0, 0, width, height);
  finish.use();
  finish.set('flip', 1);
  finish.set('texel', 1 / width, 1 / height);
  finish.set('sharpen', (effects.sharpen / 100) * 2.5);
  finish.set('adjust', 1 + color.brightness / 100, 1 + color.contrast / 100, 1 + color.saturation / 100);
  finish.set('tone', style.contrast, style.saturation, style.lift);
  finish.set('shadows', ...style.shadows);
  finish.set('highlights', ...style.highlights);
  finish.set('strength', filter.id === 'none' ? 0 : filter.strength / 100);
  finish.set('vignette', effects.vignette / 100);
  finish.set('frame', crop.left, crop.top, 1 - crop.left - crop.right, 1 - crop.top - crop.bottom);
  finish.set('smoothing', effects.smooth / 100);
  const pore = Math.min(width, height) * PORE;
  finish.set('pore', pore / width, pore / height);
  const { cutout } = look;
  const [red = 0, green = 0, blue = 0] = cutout ? [1, 3, 5].map((at) => parseInt(cutout.color.slice(at, at + 2), 16) / 255) : [];
  finish.set('key', red, green, blue);
  finish.set('cut', ((cutout?.amount ?? 0) / 100) * 0.35, cutout ? 1 : 0);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  return canvas;
}
