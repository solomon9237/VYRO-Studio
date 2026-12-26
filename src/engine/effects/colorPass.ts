import type { ColorAdjust } from '../../types/project.ts';

/**
 * Colour adjustment on the graphics chip. The canvas `filter` property would be
 * simpler, but Safari does not support it.
 */
const VERTEX = `
attribute vec2 corner;
varying vec2 place;
void main() {
  place = vec2(corner.x, 1.0 - corner.y);
  gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0);
}`;

const FRAGMENT = `
precision mediump float;
uniform sampler2D picture;
uniform vec3 adjust;
varying vec2 place;
void main() {
  vec4 pixel = texture2D(picture, place);
  vec3 color = pixel.a > 0.0 ? pixel.rgb / pixel.a : pixel.rgb;
  color *= adjust.x;
  color = (color - 0.5) * adjust.y + 0.5;
  float grey = dot(color, vec3(0.2126, 0.7152, 0.0722));
  color = clamp(mix(vec3(grey), color, adjust.z), 0.0, 1.0);
  gl_FragColor = vec4(color * pixel.a, pixel.a);
}`;

interface Pass {
  canvas: HTMLCanvasElement;
  gl: WebGLRenderingContext;
  adjust: WebGLUniformLocation | null;
}

let pass: Pass | null = null;

function compile(gl: WebGLRenderingContext, type: number, source: string): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) throw new Error('No shader');
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? 'Shader failed');
  return shader;
}

function createPass(): Pass | null {
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl', { antialias: false, depth: false });
  if (!gl) return null;
  const program = gl.createProgram();
  gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, VERTEX));
  gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, FRAGMENT));
  gl.linkProgram(program);
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
  const corner = gl.getAttribLocation(program, 'corner');
  gl.enableVertexAttribArray(corner);
  gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  for (const [name, value] of [
    [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
  ] as const) gl.texParameteri(gl.TEXTURE_2D, name, value);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  return { canvas, gl, adjust: gl.getUniformLocation(program, 'adjust') };
}

/**
 * Returns the adjusted picture at `detail` times its size. The result is reused by the
 * next call, so draw it straight away. Falls back to the original without WebGL.
 */
export function adjustColor(source: CanvasImageSource, size: { width: number; height: number }, detail: number, color: ColorAdjust): CanvasImageSource {
  // Phones can take the graphics context away. Start again when that happens.
  if (pass?.gl.isContextLost()) pass = null;
  pass ??= createPass();
  if (!pass) return source;
  const { canvas, gl, adjust } = pass;
  const width = Math.max(1, Math.round(size.width * detail));
  const height = Math.max(1, Math.round(size.height * detail));
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  gl.viewport(0, 0, width, height);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source as TexImageSource);
  gl.uniform3f(adjust, 1 + color.brightness / 100, 1 + color.contrast / 100, 1 + color.saturation / 100);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  return canvas;
}
