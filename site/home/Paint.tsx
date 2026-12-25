import { useEffect, useRef } from 'react';
import { parts } from './parts';

type Look = { ramp: [string, string, string, string]; seed: number; across: number; calm?: number; heat?: number };

const NOTE = true;
const HERO: Look = { ramp: ['#0b1426', '#24507c', '#e0289e', '#f7e6c4'], seed: 7.4, across: 12, calm: 1, heat: 0.13 };

const VERTEX = 'attribute vec2 at; void main() { gl_Position = vec4(at, 0.0, 1.0); }';
const FRAGMENT = `
precision highp float;
uniform vec2 size;
uniform vec2 tiles;
uniform vec4 room;
uniform vec3 across, down;
uniform vec3 ramp[4];
uniform float seed, time, gap, calm, heat, note, grain;

float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
vec2 lean(vec2 p) {
  float a = 6.2831853 * hash(p);
  return vec2(cos(a), sin(a));
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = dot(lean(i), f), b = dot(lean(i + vec2(1.0, 0.0)), f - vec2(1.0, 0.0));
  float c = dot(lean(i + vec2(0.0, 1.0)), f - vec2(0.0, 1.0)), d = dot(lean(i + 1.0), f - 1.0);
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
float field(vec2 p) {
  vec2 drift = vec2(time * 0.5, -time * 0.35);
  vec2 bend = vec2(noise(p * 0.9 + drift), noise(p * 0.9 + 7.3 - drift));
  vec2 q = p + bend * 1.7;
  return 0.5 + 0.95 * noise(q + drift * 0.6) + 0.32 * noise(q * 2.1 - drift);
}
vec3 tone(float t) {
  t = clamp(t, 0.0, 1.0);
  vec3 c = mix(ramp[0], ramp[1], smoothstep(0.0, 0.36, t));
  c = mix(c, ramp[2], smoothstep(0.34, 0.66, t));
  return mix(c, ramp[3], smoothstep(0.66, 0.92, t));
}
float band(float i, vec3 many) {
  return step(many.x, i) + step(many.x + many.y, i) + step(many.x + many.y + many.z, i);
}
bool whole(float i, vec3 many) {
  return band(i, many) == band(i + 1.0, many);
}
vec3 line(float p, float from, float to, float end, vec3 many) {
  if (p < from) return vec3(0.0, from / many.x, 0.0);
  if (p < to) return vec3(from, (to - from) / many.y, many.x);
  return vec3(to, (end - to) / many.z, many.x + many.y);
}
void main() {
  vec2 px = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y);
  vec3 col = line(px.x, room.x, room.z, size.x, across);
  vec3 row = line(px.y, room.y, room.w, size.y, down);
  vec2 cell = vec2(col.y, row.y);
  vec2 origin = vec2(col.x, row.x);
  vec2 first = vec2(col.z, row.z);
  vec2 at = first + (px - origin) / cell;
  vec2 pair = floor(at / 2.0) * 2.0;
  float side = 2.0;
  vec2 corner = pair;
  if (!whole(pair.x, across) || !whole(pair.y, down) || hash(pair + seed * 3.1) > 0.2) {
    corner = floor(at);
    side = 1.0;
    if (hash(corner + seed * 5.7 + 40.0) < 0.34) {
      side = 0.5;
      corner = floor(at * 2.0) * 0.5;
    }
  }
  vec2 box = cell * side;
  vec2 mid = origin + (corner - first + side * 0.5) * cell;
  bool inside = all(greaterThanEqual(px, room.xy)) && all(lessThan(px, room.zw));
  if (inside) {
    corner = first;
    box = room.zw - room.xy;
    mid = (room.xy + room.zw) * 0.5;
    cell = size / tiles;
  }
  vec2 half_ = box * 0.5 - gap * 0.5;
  float turn = min(min(cell.x, cell.y) * 0.13, min(half_.x, half_.y) * 0.45);
  float fold = inside ? min(cell.x, cell.y) * 0.31 : min(half_.x, half_.y) * 0.62;
  vec2 from = px - mid;
  vec2 q = abs(from) - half_ + turn;
  float edge = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - turn;
  if (note > 0.5) edge = max(edge, (from.x - from.y - (half_.x + half_.y) + fold) * 0.7071);

  vec2 flat_ = px / size.y * 1.35 + seed * 11.0;
  if (note > 0.5) flat_ += (hash(corner + seed) - 0.5) * 0.16;
  float t = field(flat_) + heat;
  vec2 far = (px / size - vec2(0.5, 0.47)) / vec2(size.x > size.y ? 0.36 : 0.62, size.x > size.y ? 0.25 : 0.2);
  t = mix(t, min(t, 0.2) * 0.8, calm * exp(-pow(dot(far, far), 1.5) * 0.55));
  vec3 color = tone(t);
  color *= mix(0.8, 1.0, smoothstep(0.0, min(min(half_.x, half_.y), min(cell.x, cell.y)) * 0.32, -edge));
  color += (hash(gl_FragCoord.xy + 0.5) - 0.5) * grain;
  vec3 seam = ramp[0] * 0.35;
  gl_FragColor = vec4(mix(color, seam, smoothstep(-0.75, 0.75, edge)), 1.0);
}`;

const NAMES = ['size', 'tiles', 'room', 'across', 'down', 'ramp', 'seed', 'time', 'gap', 'calm', 'heat', 'note', 'grain'] as const;
type Press = { sheet: HTMLCanvasElement; gl: WebGLRenderingContext; at: Record<(typeof NAMES)[number], WebGLUniformLocation | null> };
let press: Press | null = null;

function start(page: Document): Press | null {
  if (press && !press.gl.isContextLost()) return press;
  const sheet = page.createElement('canvas');
  const gl = sheet.getContext('webgl', { antialias: false, alpha: false });
  if (!gl) return null;
  const program = gl.createProgram()!;
  for (const [kind, text] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
    const part = gl.createShader(kind)!;
    gl.shaderSource(part, text);
    gl.compileShader(part);
    if (!gl.getShaderParameter(part, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(part));
    gl.attachShader(program, part);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(gl.getAttribLocation(program, 'at'), 2, gl.FLOAT, false, 0, 0);
  press = { sheet, gl, at: Object.fromEntries(NAMES.map((name) => [name, gl.getUniformLocation(program, name)])) as Press['at'] };
  return press;
}

const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

type Words = [number, number, number, number];

function print(onto: HTMLCanvasElement, look: Look, scale: number, time: number, words: Words) {
  const on = start(onto.ownerDocument);
  if (!on) return;
  const { sheet, gl, at } = on;
  const { width: w, height: h } = onto;
  if (sheet.width < w) sheet.width = w;
  if (sheet.height < h) sheet.height = h;
  gl.viewport(0, 0, w, h);
  const cols = even(w > h ? look.across : 4);
  gl.uniform2f(at.size, w, h);
  const rows = even((cols * h) / w);
  const [left, top, right, bottom] = words.map((n) => n * scale);
  const x = parts(left - w * 0.035, right + w * 0.035, w, cols);
  const y = parts(top - Math.max(20 * scale, w * 0.024), bottom + Math.max(20 * scale, w * 0.024), h, rows);
  gl.uniform2f(at.tiles, cols, rows);
  gl.uniform4f(at.room, x.from, y.from, x.to, y.to);
  gl.uniform3fv(at.across, x.many);
  gl.uniform3fv(at.down, y.many);
  gl.uniform3fv(at.ramp, look.ramp.flatMap(rgb));
  gl.uniform1f(at.seed, look.seed);
  gl.uniform1f(at.time, time);
  gl.uniform1f(at.gap, Math.max(2, Math.min(6, w / scale / 160)) * scale);
  gl.uniform1f(at.calm, look.calm ?? 0);
  gl.uniform1f(at.heat, look.heat ?? 0);
  gl.uniform1f(at.note, NOTE ? 1 : 0);
  gl.uniform1f(at.grain, 0.07);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  onto.getContext('2d')!.drawImage(sheet, 0, sheet.height - h, w, h, 0, 0, w, h);
}

export function Paint() {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = canvas.current!;
    const view = el.ownerDocument.defaultView! as Window & typeof globalThis;
    const look = HERO;
    const quiet = view.matchMedia('(prefers-reduced-motion: reduce)');
    let frame = 0;
    let time = 0;
    let last = 0;
    let seen = false;
    let scale = 1;
    let words: Words = [0, 0, 0, 0];
    const [title, under] = el.parentElement!.querySelectorAll<HTMLElement>('h1, h1 + p');
    const fit = () => {
      const [w, h] = [el.clientWidth, el.clientHeight];
      if (!w || !h) return;
      scale = Math.min(1.5, view.devicePixelRatio || 1);
      words = [
        Math.min(title.offsetLeft, under.offsetLeft),
        title.offsetTop,
        Math.max(title.offsetLeft + title.offsetWidth, under.offsetLeft + under.offsetWidth),
        under.offsetTop + under.offsetHeight,
      ];
      el.width = Math.round(w * scale);
      el.height = Math.round(h * scale);
      print(el, look, scale, time, words);
    };
    const tick = (now: number) => {
      frame = view.requestAnimationFrame(tick);
      if (now - last < 32) return;
      time += Math.min(0.1, (now - last) / 1000) * 0.12;
      last = now;
      print(el, look, scale, time, words);
    };
    const run = () => {
      view.cancelAnimationFrame(frame);
      if (seen && !quiet.matches) frame = view.requestAnimationFrame(tick);
    };
    const sizes = new view.ResizeObserver(fit);
    const sight = new view.IntersectionObserver(([entry]) => {
      seen = entry.isIntersecting;
      run();
    });
    [el, title, under].forEach((box) => sizes.observe(box));
    sight.observe(el);
    quiet.addEventListener('change', run);
    return () => {
      sizes.disconnect();
      sight.disconnect();
      quiet.removeEventListener('change', run);
      view.cancelAnimationFrame(frame);
    };
  }, []);
  return <canvas className="site-paint" ref={canvas} aria-hidden="true" />;
}
