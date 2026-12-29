import { useEffect, useRef } from 'react';
import { unit } from './unit';

const VERTEX = 'attribute vec2 at; void main() { gl_Position = vec4(at, 0.0, 1.0); }';
const FRAGMENT = `
precision highp float;
uniform vec2 size;
uniform vec4 room;
uniform float time, unit;

float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float soft(vec2 p) {
  vec2 i = floor(p);
  vec2 f = p - i;
  f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float clear(vec2 px) {
  vec2 half_ = (room.zw - room.xy) * 0.5;
  vec2 q = abs(px - (room.xy + room.zw) * 0.5) - half_;
  return smoothstep(-60.0 * unit, 170.0 * unit, length(max(q, 0.0)) + min(max(q.x, q.y), 0.0));
}
void main() {
  vec2 px = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y);
  float side = 118.0 * unit;
  vec2 cell = floor(px / side);
  vec2 from = px - (cell + 0.5) * side;
  float half_ = side * 0.5 - 2.5 * unit;
  float turn = side * 0.1;
  vec2 q = abs(from) - half_ + turn;
  float edge = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - turn;
  edge = max(edge, (from.x - from.y - half_ * 2.0 + side * 0.24) * 0.7071);
  float own = hash(cell + 4.0);
  float lit = pow(0.5 + 0.5 * sin(time * (0.16 + own * 0.14) + own * 40.0), 3.0);
  float show = clear((cell + 0.5) * side);
  vec3 base = vec3(0.055, 0.125, 0.235);
  vec3 tile = mix(base, mix(vec3(0.066, 0.153, 0.282), vec3(0.094, 0.243, 0.42), lit), show);
  vec3 color = mix(tile, base, smoothstep(-0.7, 0.7, edge));
  color += (hash(gl_FragCoord.xy + 0.5) - 0.5) * 0.012;
  gl_FragColor = vec4(color, 1.0);
}`;
const EVERY = 60;
const NAMES = ['size', 'room', 'time', 'unit'] as const;

export function Stack() {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = canvas.current!;
    const hero = el.parentElement!;
    const room = hero.querySelector<HTMLElement>('[data-room]')!;
    const gl = el.getContext('webgl', { antialias: false, alpha: false });
    if (!gl) return;
    const program = gl.createProgram()!;
    for (const [kind, text] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
      const part = gl.createShader(kind)!;
      gl.shaderSource(part, text);
      gl.compileShader(part);
      if (!gl.getShaderParameter(part, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(part));
      gl.attachShader(program, part);
    }
    gl.linkProgram(program);
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(gl.getAttribLocation(program, 'at'), 2, gl.FLOAT, false, 0, 0);
    const at = Object.fromEntries(NAMES.map((name) => [name, gl.getUniformLocation(program, name)])) as Record<(typeof NAMES)[number], WebGLUniformLocation | null>;
    const quiet = matchMedia('(prefers-reduced-motion: reduce)');
    let [frame, time, last, scale] = [0, 1.2, 0, 1];
    const draw = () => {
      const [w, h] = [el.width, el.height];
      const pad = Math.min(56 * unit(), hero.clientWidth / 24);
      gl.viewport(0, 0, w, h);
      gl.uniform2f(at.size, w, h);
      gl.uniform4f(at.room, (room.offsetLeft - pad) * scale, (room.offsetTop - pad * 0.8) * scale, (room.offsetLeft + room.offsetWidth + pad) * scale, (room.offsetTop + room.offsetHeight + pad * 0.8) * scale);
      gl.uniform1f(at.time, time);
      gl.uniform1f(at.unit, Math.max(0.45 * unit(), Math.min(1.25 * unit(), hero.clientWidth / 1440)) * scale);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    const fit = () => {
      scale = Math.min(1.5, devicePixelRatio || 1);
      el.width = Math.round(el.clientWidth * scale);
      el.height = Math.round(el.clientHeight * scale);
      draw();
    };
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      if (now - last < EVERY) return;
      const past = Math.min(0.1, (now - last) / 1000);
      last = now;
      if (hero.hasAttribute('data-covered')) return;
      time += past;
      draw();
    };
    let seen = false;
    const run = () => {
      cancelAnimationFrame(frame);
      last = performance.now();
      if (seen && !quiet.matches) frame = requestAnimationFrame(tick);
    };
    const sizes = new ResizeObserver(fit);
    const sight = new IntersectionObserver(([entry]) => {
      seen = entry.isIntersecting;
      run();
    });
    [el, room].forEach((box) => sizes.observe(box));
    sight.observe(el);
    quiet.addEventListener('change', run);
    return () => {
      sizes.disconnect();
      sight.disconnect();
      quiet.removeEventListener('change', run);
      cancelAnimationFrame(frame);
    };
  }, []);
  return <canvas className="site-paint" ref={canvas} aria-hidden="true" />;
}
