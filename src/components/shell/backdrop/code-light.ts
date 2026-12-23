/**
 * The desk's background: real C programs from the labs, printed small all over the leather and nearly invisible
 * until light falls on them. The lamp follows the pointer, and a figure (figures.ts) stands in each corner.
 *
 * Two passes, so it stays cheap: FIELD works out the light once per letter (a picture of about 240 x 80 dots),
 * PRINT then paints each screen pixel by looking up its letter and that light.
 */
import type { Hand, Spin } from "./demos";
import { type Figure, LAND, TOOLS } from "./figures";

const PROGRAMS = `#include <stdio.h> int main(void) { int n; scanf("%d", &n); for (int i = 1; i <= 10; i++) printf("%d x %d = %d\\n", n, i, n * i); return 0; } void sort(int a[], int n) { for (int i = 0; i < n - 1; i++) for (int j = 0; j < n - 1 - i; j++) if (a[j] > a[j + 1]) { int t = a[j]; a[j] = a[j + 1]; a[j + 1] = t; } } int search(int a[], int n, int key) { int lo = 0, hi = n - 1; while (lo <= hi) { int mid = (lo + hi) / 2; if (a[mid] == key) return mid; if (a[mid] < key) lo = mid + 1; else hi = mid - 1; } return -1; } struct node { int key; struct node *left, *right; }; struct node *find(struct node *t, int key) { while (t && t->key != key) t = key < t->key ? t->left : t->right; return t; } double mean(double x[], int n) { double s = 0; for (int i = 0; i < n; i++) s += x[i]; return s / n; } double step(double w, double g) { return w - 0.01 * g; } double sigmoid(double z) { return 1 / (1 + exp(-z)); } `;
const TEXT = 1024; // letters per row of the text picture: the programs, then the programs without their spaces
const QUIET = 10;
const [CW, CH] = [6, 11]; // one letter, in CSS pixels

const VERT = "#version 300 es\nin vec2 p;void main(){gl_Position=vec4(p,0,1);}";
const HEAD = "#version 300 es\nprecision highp float;out vec4 O;";
/** The first pass, with only the figures this page needs. `at` is where a figure's numbers start in `data`. */
const fieldShader = (figures: (Figure & { at: number })[]) => `${HEAD}
uniform highp sampler2D data;uniform sampler2D map;
uniform vec2 view,lamp;uniform float t,calm,glare;uniform vec3 pose[4];uniform vec4 show,turning,age,nextAge;uniform ivec4 now,next;uniform vec2 spin[4];uniform vec3 hand[4],from[4];uniform vec4 quiet[${QUIET}];
${TOOLS}
float silk(vec2 p){p+=.55*vec2(sin(p.y*.9+t*.21),cos(p.x*.75-t*.17));return .62*sin(p.x*.85+p.y*.55+t*.26)+.36*sin(p.y*1.35-p.x*.5-t*.2);}
float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
${figures.map((f, i) => `vec3 f${i}(vec2 u,vec3 l,float fall,float t,vec2 spin,vec3 hand){${f.glsl(f.at)}}`).join("\n")}
vec3 figure(int k,vec2 u,vec3 l,float fall,float t,vec2 spin,vec3 hand){${figures.map((_, i) => `if(k==${i})return f${i}(u,l,fall,t,spin,hand);`).join("")}return vec3(0);}
void main(){vec2 cell=vec2(${CW}.,${CH}.),px=(floor(gl_FragCoord.xy)+.5)*cell;px.y=view.y-px.y;vec2 p=px/130.,to=(lamp-px)/130.;float e=.05,h=silk(p),fall=exp(-dot(to,to)*.24);
 vec3 n=normalize(vec3(h-silk(p+vec2(e,0)),h-silk(p+vec2(0,e)),e*1.15));float flow=pow(max(0.,dot(n,normalize(vec3(-.55,-.6,.62)))),3.);
 float room=1.;for(int i=0;i<${QUIET};i++){vec2 o=max(quiet[i].xy-px,px-quiet[i].zw);room=min(room,smoothstep(0.,46.,length(max(o,0.))));}
 float luck=hash(px),b=(.035+.15*flow+.32*fall)*glare,gold=smoothstep(.06,.75,fall),on=0.;vec3 l=normalize(vec3(to.x,-to.y,.9));
 for(int k=0;k<4;k++){vec2 u=(px-pose[k].xy)/pose[k].z;u.y=-u.y;float far=dot(u,u);if(far>4.4||show[k]<.01)continue;b*=1.-.8*show[k]*smoothstep(4.4,2.4,far)*(1.-.5*fall);
  // a figure turns into the next one letter by letter, in random order or outwards from a click; each flashes gold as it goes
  float away=(length(u-from[k].xy)-max(0.,length(from[k].xy)-1.6))/3.2,own=mix(luck,.25*luck+.75*clamp(away,0.,1.),from[k].z);
  bool gone=own<turning[k];vec3 f=figure(gone?next[k]:now[k],u,l,fall,gone?nextAge[k]:age[k],spin[k],hand[k]);if(f.z>0.){b=mix(b,f.x*(1.-.45*calm)*glare,show[k]);gold=max(gold*.8,f.y*show[k]);on=step(.5,show[k]);}
  float flash=step(.001,turning[k])*smoothstep(.08,.0,abs(own-turning[k]))*smoothstep(3.,1.,far)*show[k];b+=.4*flash*glare;gold=max(gold,flash);}
 O=vec4(clamp(b*mix(.06,1.,room),0.,1.),gold,on,clamp(.8*fall+.22*flow,0.,1.));}`;
/** How fast a ring crosses the desk, in pixels a second. */
export const RING = 620;
const PRINT = `${HEAD}
uniform sampler2D field,letters,text;uniform vec2 grid;uniform vec3 ink,gold,shine,waveColor;uniform vec4 wave;uniform float height,dpr,dark;
void main(){vec2 cell=vec2(${CW}.,${CH}.),px=vec2(gl_FragCoord.x,height-gl_FragCoord.y)/dpr,id=floor(px/cell),at=px/cell-id;
 vec4 s=texture(field,vec2((id.x+.5)/grid.x,1.-(id.y+.5)/grid.y));
 float code=floor(texture(text,vec2((mod(id.x+id.y*137.,${TEXT}.)+.5)/${TEXT}.,s.b>.5?.75:.25)).r*255.+.5)-32.;
 float letter=texture(letters,(vec2(mod(code,16.),floor(code/16.))+at)/vec2(16.,6.)).r;
 float ring=(length((id+.5)*cell-wave.xy)-wave.z*${RING}.)/90.;ring=wave.w*exp(-ring*ring-wave.z*1.6);
 vec3 color=mix(mix(ink,mix(gold,shine,smoothstep(.4,.95,s.r)),s.g),waveColor,clamp(ring*1.5,0.,1.));
 float a=letter*min(1.,s.r+ring*.8),shadow=dark*(1.-max(s.a,ring*.6));O=vec4(color*a,a+shadow*(1.-a));}`;

export type Look = { ink: string; gold: string; shine: string; dark: number; glare: number };
/** What a corner shows: figure `now`, `turning` (0 to 1) into figure `next`; each has been there for so many seconds. */
export type Corner = {
  now: number;
  next: number;
  turning: number;
  age: number;
  nextAge: number;
  spin: Spin;
  grow: number;
  hand: Hand;
  /** Where the change spreads from: x, y in the figure's own units, and 1; or 0 for letters in random order. */
  from: [x: number, y: number, on: number];
};
export type Frame = {
  time: number;
  lamp: [number, number];
  calm: number;
  corners: Corner[];
  quiet: DOMRect[];
  /** Cards and books: a figure they would cover steps back, so no half-hidden pieces stick out. */
  cards: DOMRect[];
  wave?: { x: number; y: number; age: number; color: string };
};

const rgb = (hex: string) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255);

/** Prepares the canvas for its current size and look; null without WebGL 2 (the leather alone is fine too). */
export function codeLight(canvas: HTMLCanvasElement, font: string, look: Look, dpr: number, cast: Figure[], dashboard = false) {
  const gl = canvas.getContext("webgl2", { antialias: false, depth: false, powerPreference: "low-power" });
  if (!gl) return null;
  let texels = 0;
  const figures = cast.map((f) => {
    const at = texels;
    texels += (f.data?.(0, [0, 0], [0, 0, 0, 0]).length ?? 0) / 4;
    return { ...f, at };
  });
  const program = (fragment: string) => {
    const p = gl.createProgram();
    for (const [type, source] of [
      [gl.VERTEX_SHADER, VERT],
      [gl.FRAGMENT_SHADER, fragment],
    ] as const) {
      const shader = gl.createShader(type) as WebGLShader;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(p, shader);
    }
    gl.bindAttribLocation(p, 0, "p");
    gl.linkProgram(p);
    const seen = new Map<string, WebGLUniformLocation | null>();
    const at = (name: string) => {
      if (!seen.has(name)) seen.set(name, gl.getUniformLocation(p, name));
      return seen.get(name) ?? null;
    };
    return { p, at };
  };
  const [field, print] = [program(fieldShader(figures)), program(PRINT)];
  if (![field, print].every(({ p }) => gl.getProgramParameter(p, gl.LINK_STATUS))) return null;

  const enter = gl.useProgram.bind(gl);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const texture = (unit: number, filter: number) => {
    const made = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, made);
    for (const [key, value] of [
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_MIN_FILTER, filter],
      [gl.TEXTURE_MAG_FILTER, filter],
    ] as const)
      gl.texParameteri(gl.TEXTURE_2D, key, value);
    return made;
  };

  const [width, height] = [canvas.clientWidth, canvas.clientHeight];
  const [cols, rows] = [Math.ceil(width / CW), Math.ceil(height / CH)];
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);

  const light = texture(0, gl.NEAREST);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, cols, rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  const target = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, target);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, light, 0);

  // the letters, drawn four times too big and shrunk: smoother than letting the browser draw them this small
  const [w, h] = [16 * CW * dpr, 6 * CH * dpr];
  const big = Object.assign(document.createElement("canvas"), { width: w * 4, height: h * 4 });
  const pen = big.getContext("2d") as CanvasRenderingContext2D;
  pen.fillRect(0, 0, big.width, big.height); // black first: on a see-through sheet every soft edge would turn solid white
  pen.fillStyle = "#fff";
  pen.font = `700 ${9.8 * dpr * 4}px ${font}`;
  pen.textAlign = "center";
  pen.textBaseline = "middle";
  for (let i = 0; i < 95; i++)
    pen.fillText(String.fromCharCode(32 + i), ((i % 16) + 0.5) * CW * dpr * 4, (Math.floor(i / 16) + 0.53) * CH * dpr * 4);
  const small = Object.assign(document.createElement("canvas"), { width: w, height: h });
  const shrink = small.getContext("2d") as CanvasRenderingContext2D;
  shrink.imageSmoothingQuality = "high";
  shrink.drawImage(big, 0, 0, w, h);
  texture(1, gl.LINEAR);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, gl.LUMINANCE, gl.UNSIGNED_BYTE, small);

  const packed = PROGRAMS.replaceAll(" ", "");
  const codes = Uint8Array.from({ length: TEXT * 2 }, (_, i) =>
    (i < TEXT ? PROGRAMS : packed).charCodeAt((i % TEXT) % (i < TEXT ? PROGRAMS : packed).length),
  );
  texture(2, gl.NEAREST);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, TEXT, 2, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, codes);

  const land = Uint8Array.from(atob(LAND), (c) => c.charCodeAt(0));
  texture(3, gl.LINEAR);
  const dots = Uint8Array.from({ length: 120 * 60 }, (_, i) => ((land[i >> 3] ?? 0) & (128 >> (i & 7)) ? 255 : 0));
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, 120, 60, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, dots);
  const data = new Float32Array(texels * 4);
  texture(4, gl.NEAREST); // stays the active one: each frame refills it

  // where the figures stand, and how big: the four corners, or on a phone above and below the books
  const size = Math.min(height * 0.142, width * 0.088);
  // The dashboard's cards take the corners on all but wide screens. There, one figure stands beside the greeting.
  const edge = Math.max(0, (width - 1152) / 2) + 32; // where the cards begin
  const beside = dashboard && width > 900 && width * 0.13 + size * 0.96 > edge;
  const pose = beside
    ? [-999, 0, 1, -999, 0, 1, (width + 555) / 2, 190, Math.min(size, 100), -999, 0, 1]
    : width > 900
      ? [
          [0.13, 0.27, 0.8],
          [0.125, 0.765, 1.05],
          [0.88, 0.25, 1],
          [0.885, 0.79, 0.95],
        ].flatMap(([x = 0, y = 0, s = 1]) => [width * x, height * y, size * s])
      : [-999, 0, 1, width * 0.5, height * 0.885, width * 0.18, -999, 0, 1, width * 0.5, height * 0.155, width * 0.2];

  enter(field.p);
  gl.uniform2f(field.at("view"), width, height);
  gl.uniform1i(field.at("map"), 3);
  gl.uniform1i(field.at("data"), 4);
  gl.uniform1f(field.at("glare"), look.glare);
  enter(print.p);
  gl.uniform1i(print.at("letters"), 1);
  gl.uniform1i(print.at("text"), 2);
  gl.uniform2f(print.at("grid"), cols, rows);
  gl.uniform1f(print.at("height"), canvas.height);
  gl.uniform1f(print.at("dpr"), dpr);
  gl.uniform1f(print.at("dark"), look.dark);
  for (const name of ["ink", "gold", "shine"] as const) gl.uniform3fv(print.at(name), rgb(look[name]));

  const zones = new Float32Array(QUIET * 4);
  const show = [0, 0, 0, 0];
  let before: number | undefined;
  /** How much of figure k the cards cover, 0 to 1. */
  const covered = (k: number, cards: DOMRect[]) => {
    const [x = 0, y = 0, s = 1] = pose.slice(k * 3);
    const half = s * 1.2;
    const share = (r: DOMRect) =>
      Math.max(0, Math.min(r.right, x + half) - Math.max(r.left, x - half)) *
      Math.max(0, Math.min(r.bottom, y + half) - Math.max(r.top, y - half));
    return cards.reduce((sum, r) => sum + share(r), 0) / (4 * half * half);
  };
  /** Every figure on show, measured from a point of the page: how far away the point is in the figure's own units (up is plus). */
  const around = (px: number, py: number) =>
    show.flatMap((seen, corner) => {
      const [x = 0, y = 0, size = 1] = pose.slice(corner * 3);
      return seen > 0.5 ? [{ corner, x, y, size, at: [(px - x) / size, (y - py) / size] as [number, number] }] : [];
    });
  const draw = ({ time, lamp, calm, corners, quiet, cards, wave }: Frame) => {
    const ease = before === undefined || before === time ? 1 : 0.1; // a picture that stands still can't fade: it switches
    before = time;
    for (const k of show.keys()) show[k] = (show[k] ?? 0) + ((covered(k, cards) < 0.04 ? 1 : 0) - (show[k] ?? 0)) * ease;
    const each = <T>(pick: (c: Corner) => T) => corners.map(pick);
    for (const c of corners)
      for (const [id, age] of c.turning
        ? ([
            [c.now, c.age],
            [c.next, c.nextAge],
          ] as const)
        : ([[c.now, c.age]] as const)) {
        const f = figures[id];
        if (f?.data) data.set(f.data(Math.max(0, age), c.spin, c.hand), f.at * 4);
      }
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, texels, 1, 0, gl.RGBA, gl.FLOAT, data);
    zones.fill(-9999);
    for (const [i, r] of quiet.slice(0, QUIET).entries()) zones.set([r.left, r.top, r.right, r.bottom], i * 4);
    enter(field.p);
    gl.bindFramebuffer(gl.FRAMEBUFFER, target);
    gl.viewport(0, 0, cols, rows);
    gl.uniform1f(field.at("t"), time);
    gl.uniform1f(field.at("calm"), calm);
    gl.uniform4fv(field.at("show"), show);
    gl.uniform2f(field.at("lamp"), ...lamp);
    gl.uniform4fv(field.at("quiet"), zones);
    gl.uniform3fv(
      field.at("pose"),
      pose.map((n, i) => (i % 3 === 2 ? n * (corners[(i - 2) / 3]?.grow ?? 1) : n)),
    );
    gl.uniform4iv(
      field.at("now"),
      each((c) => c.now),
    );
    gl.uniform4iv(
      field.at("next"),
      each((c) => c.next),
    );
    gl.uniform4fv(
      field.at("turning"),
      each((c) => c.turning * 1.08),
    ); // past 1, so the last letter's flash dies out too
    gl.uniform4fv(
      field.at("age"),
      each((c) => c.age),
    );
    gl.uniform4fv(
      field.at("nextAge"),
      each((c) => c.nextAge),
    );
    gl.uniform2fv(
      field.at("spin"),
      corners.flatMap((c) => c.spin),
    );
    gl.uniform3fv(
      field.at("hand"),
      corners.flatMap((c) => c.hand.slice(0, 3)),
    );
    gl.uniform3fv(
      field.at("from"),
      corners.flatMap((c) => c.from),
    );
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    enter(print.p);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform4f(print.at("wave"), wave?.x ?? 0, wave?.y ?? 0, wave?.age ?? 0, wave ? 1 : 0);
    gl.uniform3fv(print.at("waveColor"), rgb(wave?.color ?? "#000000"));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  return { draw, around, beside };
}
