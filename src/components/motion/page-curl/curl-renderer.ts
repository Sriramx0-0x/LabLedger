/**
 * WebGL page curl.
 *
 * The page is a finely subdivided plane textured with a snapshot of the screen.
 * A fold line sweeps from the bottom-right corner to the left. Every vertex
 * past the fold is wrapped around a cylinder of radius R (the bend), and once it
 * has gone half way round it lies flat again, face down, on top of the page.
 * So text, cards and doodles bend with the paper instead of vanishing.
 *
 * Two draws per frame:
 *   1. shadow cast on the newly revealed page next to the fold
 *   2. the page mesh (front = snapshot, back = paper with faint ink show-through)
 */

const PAGE_VS = `
attribute vec2 aUv;
uniform vec2 uSize;     // viewport in CSS px
uniform vec2 uN;        // unit normal of the fold line, pointing to the free edge
uniform float uFold;    // fold line offset along uN
uniform float uR;       // cylinder radius
varying vec2 vUv;
varying float vA;       // angle travelled around the cylinder
varying float vD;       // signed distance from the fold (before bending)
const float PI = 3.14159265;
void main() {
  vec2 p = aUv * uSize;
  float d = dot(p, uN) - uFold;
  vec3 q = vec3(p, 0.0);
  float a = 0.0;
  if (d > 0.0) {
    a = d / uR;
    float along;
    float z;
    if (a < PI) {
      along = uR * sin(a);
      z = uR * (1.0 - cos(a));
    } else {
      along = -(d - PI * uR);
      z = 2.0 * uR;
    }
    q.xy = p - uN * d + uN * along;
    q.z = z;
  }
  vUv = aUv;
  vA = a;
  vD = d;
  // gentle perspective: lifted paper comes toward the viewer
  float cam = 2600.0;
  vec2 c = q.xy - uSize * 0.5;
  vec2 s = c * (cam / (cam - q.z));
  gl_Position = vec4(s.x / (uSize.x * 0.5), -s.y / (uSize.y * 0.5), -q.z / 4000.0, 1.0);
}`;

const PAGE_FS = `
precision highp float;
uniform sampler2D uTex;
uniform vec3 uPaper;
uniform float uR;
varying vec2 vUv;
varying float vA;
varying float vD;
const float PI = 3.14159265;
void main() {
  vec3 ink = texture2D(uTex, vUv).rgb;
  float a = min(vA, PI);
  vec3 col;
  if (gl_FrontFacing) {
    // printed side: darkens as it turns away from the light
    float light = 0.72 + 0.28 * cos(min(a, PI * 0.5));
    // a glint where the paper rolls over
    float glint = 0.10 * exp(-pow((a - 0.9) * 2.6, 2.0)) * step(0.001, vA);
    col = ink * light + glint;
    // contact shadow on the flat page right in front of the curl
    if (vD <= 0.0) col *= 1.0 - 0.16 * exp(vD / (uR * 0.55));
  } else {
    // underside: blank paper, a little of the print bleeding through
    float light = 0.80 + 0.20 * clamp(-cos(a), 0.0, 1.0);
    vec3 paper = mix(uPaper, ink, 0.07);
    col = paper * light;
    // roll shading near the edge of the curl
    col *= 1.0 - 0.18 * exp(-pow((a - PI * 0.55) * 1.8, 2.0));
  }
  gl_FragColor = vec4(col, 1.0);
}`;

const SHADOW_VS = `
attribute vec2 aUv;
varying vec2 vUv;
void main() {
  vUv = aUv;
  gl_Position = vec4(aUv.x * 2.0 - 1.0, 1.0 - aUv.y * 2.0, 0.999, 1.0);
}`;

const SHADOW_FS = `
precision highp float;
uniform vec2 uSize;
uniform vec2 uN;
uniform float uFold;
uniform float uR;
uniform float uStrength;
varying vec2 vUv;
void main() {
  float d = dot(vUv * uSize, uN) - uFold;
  float s = d > 0.0 ? 0.38 * exp(-d / (uR * 1.5)) : 0.0;
  s *= uStrength;
  gl_FragColor = vec4(vec3(0.16, 0.11, 0.05) * s, s); // premultiplied
}`;

function compile(gl: WebGLRenderingContext, type: number, src: string) {
  const s = gl.createShader(type);
  if (!s) throw new Error("shader");
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? "compile");
  return s;
}

function program(gl: WebGLRenderingContext, vs: string, fs: string) {
  const p = gl.createProgram();
  if (!p) throw new Error("program");
  gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vs));
  gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? "link");
  return p;
}

export class CurlRenderer {
  private gl: WebGLRenderingContext;
  private page: WebGLProgram;
  private shadow: WebGLProgram;
  private meshBuf: WebGLBuffer;
  private idxBuf: WebGLBuffer;
  private quadBuf: WebGLBuffer;
  private count: number;
  private tex: WebGLTexture;
  private w: number;
  private h: number;
  private canvas: HTMLCanvasElement | OffscreenCanvas;

  constructor(
    canvas: HTMLCanvasElement | OffscreenCanvas,
    snapshot: TexImageSource | null,
    w: number,
    h: number,
    paper: [number, number, number],
  ) {
    const gl = canvas.getContext("webgl", {
      alpha: true,
      premultipliedAlpha: true,
      antialias: true,
      depth: true,
    }) as WebGLRenderingContext | null;
    if (!gl) throw new Error("no webgl");
    this.gl = gl;
    this.canvas = canvas;
    this.w = w;
    this.h = h;
    this.page = program(gl, PAGE_VS, PAGE_FS);
    this.shadow = program(gl, SHADOW_VS, SHADOW_FS);

    // subdivided plane, CCW triangles
    const cols = 90;
    const rows = Math.max(30, Math.round((cols * h) / w));
    const verts = new Float32Array((cols + 1) * (rows + 1) * 2);
    let k = 0;
    for (let y = 0; y <= rows; y++)
      for (let x = 0; x <= cols; x++) {
        verts[k++] = x / cols;
        verts[k++] = y / rows;
      }
    const idx = new Uint16Array(cols * rows * 6);
    k = 0;
    for (let y = 0; y < rows; y++)
      for (let x = 0; x < cols; x++) {
        const i00 = y * (cols + 1) + x;
        const i10 = i00 + 1;
        const i01 = i00 + cols + 1;
        const i11 = i01 + 1;
        idx.set([i00, i01, i10, i10, i01, i11], k);
        k += 6;
      }
    this.count = idx.length;
    this.meshBuf = gl.createBuffer() as WebGLBuffer;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.meshBuf);
    gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);
    this.idxBuf = gl.createBuffer() as WebGLBuffer;
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.idxBuf);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
    this.quadBuf = gl.createBuffer() as WebGLBuffer;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 0, 1, 1, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);

    this.tex = gl.createTexture() as WebGLTexture;
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    if (snapshot) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, snapshot);

    gl.useProgram(this.page);
    gl.uniform3fv(gl.getUniformLocation(this.page, "uPaper"), paper);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0);
  }

  /** Load a new page photo (and viewport size) for the next turn. Used by the long-lived worker. */
  setPage(snapshot: TexImageSource, w: number, h: number, pxW: number, pxH: number) {
    const { gl } = this;
    this.w = w;
    this.h = h;
    if (this.canvas.width !== pxW || this.canvas.height !== pxH) {
      this.canvas.width = pxW;
      this.canvas.height = pxH;
    }
    gl.viewport(0, 0, pxW, pxH);
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, snapshot);
  }

  /** Fully transparent: the idle state of the always-present overlay canvas. */
  clear() {
    this.gl.clear(this.gl.COLOR_BUFFER_BIT | this.gl.DEPTH_BUFFER_BIT);
  }

  /** t: 0 = page flat (identical to the old screen), 1 = page turned away. */
  render(t: number) {
    const { gl, w, h } = this;
    const R = (Math.min(w, h) * 0.09 + 50) * (1 + 0.55 * Math.sin(Math.PI * t));
    const phi = ((16 - 12 * t) * Math.PI) / 180; // fold starts tilted, peeling from the corner
    const n: [number, number] = [Math.cos(phi), Math.sin(phi)];
    // Start with the corner already peeled by the dog-ear's amount, so the
    // hand-off from the lifted corner to the turn is one continuous motion.
    const start = w * n[0] + h * n[1] - 70;
    const end = -Math.PI * R * 0.5 - R - 40; // everything flipped past the left edge
    const fold = start + (end - start) * t;

    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    // 1. shadow on the revealed page
    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(this.shadow);
    gl.uniform2f(gl.getUniformLocation(this.shadow, "uSize"), w, h);
    gl.uniform2f(gl.getUniformLocation(this.shadow, "uN"), n[0], n[1]);
    gl.uniform1f(gl.getUniformLocation(this.shadow, "uFold"), fold);
    gl.uniform1f(gl.getUniformLocation(this.shadow, "uR"), R);
    gl.uniform1f(gl.getUniformLocation(this.shadow, "uStrength"), Math.min(1, (1 - t) * 3));
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuf);
    const sa = gl.getAttribLocation(this.shadow, "aUv");
    gl.enableVertexAttribArray(sa);
    gl.vertexAttribPointer(sa, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 6);

    // 2. the page itself
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.useProgram(this.page);
    gl.uniform2f(gl.getUniformLocation(this.page, "uSize"), w, h);
    gl.uniform2f(gl.getUniformLocation(this.page, "uN"), n[0], n[1]);
    gl.uniform1f(gl.getUniformLocation(this.page, "uFold"), fold);
    gl.uniform1f(gl.getUniformLocation(this.page, "uR"), R);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.uniform1i(gl.getUniformLocation(this.page, "uTex"), 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.meshBuf);
    const pa = gl.getAttribLocation(this.page, "aUv");
    gl.enableVertexAttribArray(pa);
    gl.vertexAttribPointer(pa, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.idxBuf);
    gl.drawElements(gl.TRIANGLES, this.count, gl.UNSIGNED_SHORT, 0);
  }

  dispose() {
    const { gl } = this;
    gl.deleteTexture(this.tex);
    gl.deleteBuffer(this.meshBuf);
    gl.deleteBuffer(this.idxBuf);
    gl.deleteBuffer(this.quadBuf);
    gl.deleteProgram(this.page);
    gl.deleteProgram(this.shadow);
  }
}
