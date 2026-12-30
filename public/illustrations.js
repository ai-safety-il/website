import { scenes } from './scenes.js';

// All three drawings use the same point sprites, sized in world units, not screen pixels.
const vertex = `#version 300 es
  uniform float time, scale;
  uniform vec2 pointer, frame;
  out vec4 tint;
  out float diameter;
  flat out int glyph;
  const float PI = 3.14159265;
  const float TAU = 2.0 * PI;

  mat2 rotate(float angle) {
    float c = cos(angle), s = sin(angle);
    return mat2(c, s, -s, c);
  }

  vec3 random(float id) {
    vec3 p = fract(id * vec3(.1031, .1030, .0973));
    p += dot(p, p.yzx + 33.33);
    return fract((p.xxy + p.yzz) * p.zyx);
  }

  void plot(vec2 p, float size, vec3 color, float opacity, int character) {
    gl_Position = vec4(p / frame, 0., 1.);
    diameter = size * scale;
    gl_PointSize = diameter + 1.;
    tint = vec4(color, opacity);
    glyph = character;
  }
`;

const fragment = `#version 300 es
  precision highp float;
  in vec4 tint;
  in float diameter;
  flat in int glyph;
  out vec4 pixel;

  void main() {
    vec2 p = (gl_PointCoord - .5) * (diameter + 1.);
    float d = length(p) - diameter * .5;
    if (glyph < 0) {
      pixel = tint * vec4(1., 1., 1., pow(max(0., -2.*d/diameter), 2.));
      return;
    }
    // Signed distances to a monospaced 0, 1, + and ×, including subpixel strokes.
    if (glyph > 0) {
      float w = diameter * .055;
      if (glyph == 1) {
        d = abs(length(p * vec2(1.48, 1.)) - diameter * .37) - 1.2*w;
      } else if (glyph == 2) {
        vec2 serif = p + vec2(.09, .29) * diameter;
        d = min(max(abs(p.x)-w, abs(p.y)-.42*diameter),
                max(abs(serif.x+serif.y)*.707-w, abs(serif.x)-.12*diameter));
      } else {
        if (glyph == 4) p = vec2(p.x+p.y, p.x-p.y) * .707;
        p = abs(p);
        d = max(min(p.x,p.y)-w, max(p.x,p.y)-.4*diameter);
      }
    }
    pixel = vec4(tint.rgb, tint.a * clamp(.5 - d, 0., 1.) * min(1., diameter));
  }`;

async function createRenderer({ figure, scene }) {
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2', { antialias: false, depth: false });
  if (!gl) return;

  const program = gl.createProgram();
  function attach(type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  attach(gl.VERTEX_SHADER, vertex + scene.source);
  attach(gl.FRAGMENT_SHADER, fragment);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  gl.enable(gl.BLEND);
  gl.blendFuncSeparate(gl.SRC_ALPHA, scene.additive ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  if (scene.map) {
    const image = new Image();
    image.src = scene.map;
    await image.decode();
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, image);
    if (gl.getError() !== gl.NO_ERROR) return;
  }

  const uniform = name => gl.getUniformLocation(program, name);
  const time = uniform('time'), pointer = uniform('pointer'), scale = uniform('scale');
  const frame = uniform('frame');
  let resize = true;
  const observer = new ResizeObserver(() => { resize = true; });
  observer.observe(figure);
  canvas.addEventListener('webglcontextlost', () => {
    observer.disconnect();
    canvas.remove();
    drawings.get(figure).render = null;
    schedule();
  });

  return (seconds, x, y) => {
    if (resize) {
      // Supersample fine dots on low-density displays; cap the GPU cost on larger ones.
      canvas.width = Math.min(1800, Math.round(figure.clientWidth * Math.max(1.5, devicePixelRatio)));
      canvas.height = Math.round(canvas.width * figure.clientHeight / figure.clientWidth);
      gl.uniform2f(frame, scene.span / 2, scene.span * canvas.height / canvas.width / 2);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform1f(scale, canvas.width / scene.span);
      resize = false;
    }
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform1f(time, seconds);
    gl.uniform2f(pointer, x, y);
    gl.drawArrays(gl.POINTS, 0, scene.count);
    if (!canvas.isConnected) figure.append(canvas);
  };
}

const motion = document.querySelector('#motion');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const drawings = new Map();
let active = [];
let paused = reduced.matches;
let frame, last = 0, seconds = 0;
let x = 0, y = 0, targetX = 0, targetY = 0;

document.addEventListener('pointermove', event => {
  if (event.pointerType !== 'mouse' || paused) return;
  targetX = event.clientX / innerWidth - .5;
  targetY = .5 - event.clientY / innerHeight;
});
document.addEventListener('pointerleave', () => { targetX = targetY = 0; });

function draw(now) {
  frame = requestAnimationFrame(draw);
  if (now - last < 32) return;
  seconds += Math.min(now - last, 60) / 1000;
  last = now;
  x += (targetX - x) * .08;
  y += (targetY - y) * .08;
  for (const render of active) render(seconds, x, y);
}

function schedule() {
  cancelAnimationFrame(frame);
  if (paused || document.hidden) return;
  active = [];
  for (const drawing of drawings.values()) {
    if (!drawing.visible) continue;
    if (drawing.render) active.push(drawing.render);
    if (drawing.started) continue;
    drawing.started = true;
    createRenderer(drawing).catch(error => {
      console.warn('Using the static illustration:', error);
    }).then(render => {
      drawing.render = render;
      motion.hidden = ![...drawings.values()].some(item => item.render);
      schedule();
    });
  }
  if (active.length) frame = requestAnimationFrame(draw);
}

function setPaused(value) {
  paused = value;
  document.body.classList.toggle('paused', paused);
  motion.title = paused ? 'הפעלת התנועה' : 'השהיית התנועה';
  motion.setAttribute('aria-label', motion.title);
  schedule();
}

const observer = new IntersectionObserver(entries => {
  for (const entry of entries) drawings.get(entry.target).visible = entry.isIntersecting;
  schedule();
});
for (const [name, scene] of Object.entries(scenes)) {
  const figure = document.querySelector(`.${name}`);
  drawings.set(figure, { figure, scene });
  observer.observe(figure);
}
motion.addEventListener('click', () => setPaused(!paused));
reduced.addEventListener('change', () => setPaused(reduced.matches));
document.addEventListener('visibilitychange', schedule);
setPaused(paused);
document.querySelector('.controls').hidden = false;
