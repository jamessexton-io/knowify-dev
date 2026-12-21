/**
 * Single-pass raw WebGL2 renderer (~5KB) powering:
 *  1. Receding dark dotted matrix with smooth horizon falloff & fwidth() antialiasing
 *  2. Analytical capsule SDF (sdRoundedBox) thermal ignition auras synced 1:1 with DOM pills
 *  3. Highp Interleaved Gradient Noise (IGN) film grain & dark-mode anti-banding dither
 */

export const MAX_HOT_PILLS = 16;

export interface HotPillUniform {
  cx: number; // screen-space center X (CSS px)
  cy: number; // screen-space center Y (CSS px)
  hw: number; // half width (CSS px)
  hh: number; // half height (CSS px)
  heat: number; // 0..1 thermal intensity
}

export type ThermalPaletteId = 'thermal' | 'mineral' | 'trends';

const PALETTE_INDEX: Record<ThermalPaletteId, number> = {
  thermal: 0,
  mineral: 1,
  trends: 2,
};

const VERT_SRC = `#version 300 es
in vec2 a_pos;
out vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}`;

const FRAG_SRC = `#version 300 es
precision highp float;

in vec2 v_uv;
out vec4 fragColor;

uniform vec2 u_res;        // CSS pixel resolution
uniform float u_time;
uniform vec2 u_cam;        // camera pan offset (CSS px)
uniform vec2 u_mouse;      // pointer (CSS px), negative when inactive
uniform float u_mouseHeat; // 0..1
uniform int u_palette;     // 0=thermal, 1=mineral, 2=trends
uniform int u_pillCount;
uniform vec4 u_pillRects[${MAX_HOT_PILLS}]; // (cx, cy, hw, hh)
uniform float u_pillHeats[${MAX_HOT_PILLS}];

// Highp sine-free Interleaved Gradient Noise (no iOS FP16 hash blocking)
float ign(vec2 p) {
  vec3 magic = vec3(0.06711056, 0.00583715, 52.9829189);
  return fract(magic.z * fract(dot(p, magic.xy)));
}

float hash21(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float valueNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float sdCapsuleBox(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + vec2(r);
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

vec3 heatRamp(float t) {
  vec3 c0 = vec3(0.02, 0.025, 0.035);
  vec3 c1 = vec3(0.05, 0.15, 0.44);
  vec3 c2 = vec3(0.32, 0.12, 0.56);
  vec3 c3 = vec3(0.84, 0.16, 0.30);
  vec3 c4 = vec3(0.98, 0.50, 0.14);
  vec3 c5 = vec3(1.00, 0.86, 0.52);

  if (u_palette == 1) { // Mineral (cyan / jade / ochre)
    c1 = vec3(0.04, 0.16, 0.24);
    c2 = vec3(0.08, 0.34, 0.36);
    c3 = vec3(0.24, 0.62, 0.56);
    c4 = vec3(0.82, 0.54, 0.30);
    c5 = vec3(0.96, 0.89, 0.74);
  } else if (u_palette == 2) { // Dark Trends (cobalt / emerald / gold)
    c1 = vec3(0.06, 0.18, 0.46);
    c2 = vec3(0.08, 0.40, 0.34);
    c3 = vec3(0.18, 0.62, 0.90);
    c4 = vec3(0.92, 0.68, 0.18);
    c5 = vec3(0.98, 0.95, 0.86);
  }

  vec3 col = mix(c0, c1, smoothstep(0.02, 0.20, t));
  col = mix(col, c2, smoothstep(0.20, 0.40, t));
  col = mix(col, c3, smoothstep(0.40, 0.62, t));
  col = mix(col, c4, smoothstep(0.62, 0.82, t));
  col = mix(col, c5, smoothstep(0.82, 1.00, t));
  return col;
}

void main() {
  // Top-down CSS pixel coordinates matching DOM Pills exactly
  vec2 px = vec2(v_uv.x * u_res.x, (1.0 - v_uv.y) * u_res.y);
  vec2 center = u_res * 0.5;
  vec2 rel = (px - center) / max(u_res.x, u_res.y);
  float radialDist = length(rel);

  // Calibrated deep obsidian void
  vec3 baseVoid = mix(vec3(0.042, 0.049, 0.064), vec3(0.014, 0.017, 0.022), smoothstep(0.0, 0.68, radialDist));

  // Analytical thermal heat accumulation from hot pills + gentle pointer warmth
  float noiseDrift = valueNoise(px * 0.011 + vec2(u_time * 0.22, -u_time * 0.16));
  float heat = 0.0;

  for (int i = 0; i < ${MAX_HOT_PILLS}; i++) {
    if (i >= u_pillCount) break;
    vec4 rect = u_pillRects[i];
    float h = u_pillHeats[i];
    if (h <= 0.005) continue;

    float radius = min(rect.z, rect.w);
    float d = sdCapsuleBox(px - rect.xy, rect.zw, radius);
    // Rich luminous Cavalry-style outer thermal halo + crisp contour catch
    float outerHalo = exp(-max(d, 0.0) * 0.017) * h;
    float tightRim = exp(-abs(d) * 0.11) * h * 0.72;
    heat = max(heat, outerHalo * (0.85 + 0.34 * noiseDrift) + tightRim);
  }

  if (u_mouseHeat > 0.01 && u_mouse.x >= 0.0) {
    float md = length(px - u_mouse);
    float ptrHeat = exp(-md * md * 0.000032) * 0.38 * u_mouseHeat;
    heat = max(heat, ptrHeat);
  }

  heat = clamp(heat, 0.0, 1.0);

  // Gently curved studio dot matrix fading smoothly into the horizon
  float bend = 1.0 + dot(rel, rel) * 0.16;
  vec2 gridPos = (px - center) * bend + center + u_cam * 0.45;
  float spacing = 30.0;
  vec2 cell = fract(gridPos / spacing) - 0.5;
  float dotDist = length(cell) * spacing;
  float aa = max(fwidth(dotDist), 0.75);
  float dotRadius = 1.08 + heat * 0.95;
  float dotMask = 1.0 - smoothstep(dotRadius - aa, dotRadius + aa, dotDist);
  float horizonFade = 1.0 - smoothstep(0.28, 0.68, radialDist);

  vec3 dotIdleCol = vec3(0.45, 0.52, 0.64);
  vec3 thermalCol = heatRamp(heat);
  vec3 dotCol = mix(dotIdleCol, thermalCol * 1.35, smoothstep(0.06, 0.58, heat));

  vec3 color = baseVoid;
  // Blend thermal aura vividly onto the dark matrix stage
  color += thermalCol * smoothstep(0.03, 0.88, heat) * 0.68;
  // Composite antialiased dot matrix
  color = mix(color, dotCol, dotMask * horizonFade * (0.34 + heat * 0.66));

  // Analog film grain + 8-bit anti-banding dither (zero banding on OLED dark screens)
  float grain = (ign(gl_FragCoord.xy + fract(u_time * 13.7) * 64.0) - 0.5);
  color += grain * (0.012 + smoothstep(0.08, 0.6, heat) * 0.022);

  fragColor = vec4(max(color, 0.0), 1.0);
}`;

export class ThermalMatrixRenderer {
  private gl: WebGL2RenderingContext | null = null;
  private prog: WebGLProgram | null = null;
  private uniforms: {
    res: WebGLUniformLocation | null;
    time: WebGLUniformLocation | null;
    cam: WebGLUniformLocation | null;
    mouse: WebGLUniformLocation | null;
    mouseHeat: WebGLUniformLocation | null;
    palette: WebGLUniformLocation | null;
    pillCount: WebGLUniformLocation | null;
    pillRects: WebGLUniformLocation | null;
    pillHeats: WebGLUniformLocation | null;
  } | null = null;

  private readonly rectBuffer = new Float32Array(MAX_HOT_PILLS * 4);
  private readonly heatBuffer = new Float32Array(MAX_HOT_PILLS);
  private lost = false;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.init();
    this.canvas.addEventListener('webglcontextlost', this.onLost);
    this.canvas.addEventListener('webglcontextrestored', this.onRestored);
  }

  private onLost = (e: Event) => {
    e.preventDefault();
    this.lost = true;
  };

  private onRestored = () => {
    this.lost = false;
    this.init();
  };

  private init(): void {
    const gl = this.canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: 'default',
    });
    if (!gl) {
      this.gl = null;
      return;
    }

    const compile = (type: number, src: string): WebGLShader | null => {
      const sh = gl.createShader(type);
      if (!sh) return null;
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        gl.deleteShader(sh);
        return null;
      }
      return sh;
    };

    const vs = compile(gl.VERTEX_SHADER, VERT_SRC);
    const fs = compile(gl.FRAGMENT_SHADER, FRAG_SRC);
    if (!vs || !fs) {
      this.gl = null;
      return;
    }

    const prog = gl.createProgram();
    if (!prog) return;
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      gl.deleteProgram(prog);
      this.gl = null;
      return;
    }

    gl.useProgram(prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW
    );
    const posLoc = gl.getAttribLocation(prog, 'a_pos');
    gl.enableVertexAttribArray(posLoc);
    gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

    this.gl = gl;
    this.prog = prog;
    this.uniforms = {
      res: gl.getUniformLocation(prog, 'u_res'),
      time: gl.getUniformLocation(prog, 'u_time'),
      cam: gl.getUniformLocation(prog, 'u_cam'),
      mouse: gl.getUniformLocation(prog, 'u_mouse'),
      mouseHeat: gl.getUniformLocation(prog, 'u_mouseHeat'),
      palette: gl.getUniformLocation(prog, 'u_palette'),
      pillCount: gl.getUniformLocation(prog, 'u_pillCount'),
      pillRects: gl.getUniformLocation(prog, 'u_pillRects'),
      pillHeats: gl.getUniformLocation(prog, 'u_pillHeats'),
    };
  }

  isAvailable(): boolean {
    return this.gl !== null && !this.lost;
  }

  render(params: {
    width: number;
    height: number;
    isTouch: boolean;
    timeSec: number;
    camX: number;
    camY: number;
    mouseX: number;
    mouseY: number;
    mouseHeat: number;
    palette: ThermalPaletteId;
    hotPills: HotPillUniform[];
  }): void {
    const gl = this.gl;
    const u = this.uniforms;
    if (!gl || !u || !this.prog || this.lost) return;

    // Mobile DPR capped at 1.5, desktop at 2.0
    const dprCap = params.isTouch ? 1.5 : 2.0;
    const dpr = Math.min(window.devicePixelRatio || 1, dprCap);
    const bw = Math.max(2, Math.floor(params.width * dpr));
    const bh = Math.max(2, Math.floor(params.height * dpr));
    if (this.canvas.width !== bw || this.canvas.height !== bh) {
      this.canvas.width = bw;
      this.canvas.height = bh;
      gl.viewport(0, 0, bw, bh);
    }

    const count = Math.min(params.hotPills.length, MAX_HOT_PILLS);
    for (let i = 0; i < count; i++) {
      const p = params.hotPills[i]!;
      this.rectBuffer[i * 4] = p.cx;
      this.rectBuffer[i * 4 + 1] = p.cy;
      this.rectBuffer[i * 4 + 2] = p.hw;
      this.rectBuffer[i * 4 + 3] = p.hh;
      this.heatBuffer[i] = p.heat;
    }

    gl.useProgram(this.prog);
    gl.uniform2f(u.res, params.width, params.height);
    gl.uniform1f(u.time, params.timeSec);
    gl.uniform2f(u.cam, params.camX, params.camY);
    gl.uniform2f(u.mouse, params.mouseX, params.mouseY);
    gl.uniform1f(u.mouseHeat, params.mouseHeat);
    gl.uniform1i(u.palette, PALETTE_INDEX[params.palette]);
    gl.uniform1i(u.pillCount, count);
    if (count > 0) {
      gl.uniform4fv(u.pillRects, this.rectBuffer);
      gl.uniform1fv(u.pillHeats, this.heatBuffer);
    }

    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }

  dispose(): void {
    this.canvas.removeEventListener('webglcontextlost', this.onLost);
    this.canvas.removeEventListener('webglcontextrestored', this.onRestored);
    if (this.gl && this.prog) {
      this.gl.deleteProgram(this.prog);
    }
    this.gl = null;
    this.prog = null;
  }
}
